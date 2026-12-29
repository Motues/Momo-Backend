#!/usr/bin/env node
/**
 * 三端离线契约冒烟（Node / Go / Worker）。
 *
 * 启动三端各自的临时实例（独立端口与临时 SQLite / D1 状态），按同一顺序发送
 * 一组公开 + 管理接口请求，归一化时间戳、登录 token、UUID 以及 /health 的
 * runtime/os/arch、Worker 专属的 trust_proxy_override 等已知运行时差异后，对状态码、
 * 安全响应头与 JSON 响应逐字段 diff。
 * 任一后端字段名、默认值或错误文案漂移都会让脚本以非零状态退出。
 *
 * 用法：
 *   node scripts/contract-smoke.mjs                 # 跑 Node + Go + Worker 并比较
 *   node scripts/contract-smoke.mjs --only=node,go  # 只跑部分后端并互相比较
 *   node scripts/contract-smoke.mjs --keep-tmp      # 保留临时目录便于排障
 *
 * 依赖：
 *   - nodejs / worker 已安装本地依赖；Go 工具链可用（脚本会 go build 到临时目录）；
 *   - Worker 使用 `wrangler.e2e.jsonc` 的本地 D1/KV 占位绑定，无需登录 Cloudflare；
 *   - 全程离线：不访问真实 SMTP、GitHub 或 Cloudflare 网络。
 *
 * 说明：`--only` 只跑一个后端时仍会输出全部请求结果，但没有可比对对象，因此
 * 适合排查启动/请求失败，不能替代至少两个后端的比较。
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BACKENDS = ['node', 'go', 'worker'];
const SLUG = '/posts/contract';
const SLUG_QUERY = encodeURIComponent(SLUG);
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const argv = process.argv.slice(2);
const keepTmp = argv.includes('--keep-tmp');
const onlyArg = argv.find((arg) => arg.startsWith('--only='));
const selected = onlyArg ? onlyArg.slice('--only='.length).split(',').filter(Boolean) : BACKENDS;
if (selected.length === 0 || selected.some((name) => !BACKENDS.includes(name))) {
  console.error(`--only 只接受 ${BACKENDS.join('、')}，实际：${selected.join('、') || '（空）'}`);
  process.exit(2);
}
for (const flag of argv) {
  if (!flag.startsWith('--only=') && flag !== '--keep-tmp') {
    console.error(`未知参数：${flag}`);
    process.exit(2);
  }
}

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

async function allocatePorts(count) {
  const used = new Set();
  const ports = [];
  while (ports.length < count) {
    const port = await freePort();
    if (used.has(port)) continue;
    used.add(port);
    ports.push(port);
  }
  return ports;
}

const children = [];

function startProcess(name, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: options.cwd ?? ROOT,
    env: options.env ?? process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  const logs = [];
  const append = (chunk) => {
    logs.push(chunk.toString());
    if (logs.join('').length > 20000) logs.splice(0, logs.length - 20);
  };
  child.stdout?.on('data', append);
  child.stderr?.on('data', append);
  const handle = {
    name,
    child,
    exited: false,
    exitInfo: null,
    logs: () => logs.join('').slice(-8000),
  };
  child.on('exit', (code, signal) => {
    handle.exited = true;
    handle.exitInfo = { code, signal };
  });
  children.push(handle);
  return handle;
}

function signalProcess(handle, signal) {
  if (!handle || handle.exited) return;
  try {
    process.kill(-handle.child.pid, signal);
  } catch {
    try {
      handle.child.kill(signal);
    } catch {
      /* 已退出 */
    }
  }
}

async function stopProcess(handle) {
  if (!handle || handle.exited) return;
  signalProcess(handle, 'SIGTERM');
  for (let i = 0; i < 20 && !handle.exited; i++) await sleep(100);
  if (!handle.exited) {
    signalProcess(handle, 'SIGKILL');
    await sleep(200);
  }
}

async function waitForHealth(name, base, handle, timeoutMs = 90000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (handle.exited) {
      throw new Error(`${name} 启动失败（exit=${JSON.stringify(handle.exitInfo)}）\n${handle.logs()}`);
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(`${base}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.status === 200) return;
    } catch {
      /* 尚未监听，继续轮询 */
    }
    await sleep(250);
  }
  throw new Error(`${name} 在 ${timeoutMs}ms 内未就绪\n${handle.logs()}`);
}

/** Worker 专用环境：把 wrangler 的配置/日志/缓存目录全部指向临时目录，避免写入用户 HOME。 */
function workerEnv(tmpDir) {
  const xdg = join(tmpDir, 'worker-xdg');
  const env = {
    ...process.env,
    CI: '1',
    HOME: join(tmpDir, 'worker-home'),
    XDG_CONFIG_HOME: join(xdg, 'config'),
    XDG_CACHE_HOME: join(xdg, 'cache'),
    XDG_DATA_HOME: join(xdg, 'data'),
    XDG_STATE_HOME: join(xdg, 'state'),
    WRANGLER_LOG_PATH: join(tmpDir, 'wrangler-logs'),
    WRANGLER_HIDE_BANNER: 'true',
    WRANGLER_NO_SKILLS_UPDATE_PROMPTS: 'true',
    WRANGLER_SEND_METRICS: 'false',
  };
  for (const dir of [
    env.HOME,
    env.XDG_CONFIG_HOME,
    env.XDG_CACHE_HOME,
    env.XDG_DATA_HOME,
    env.XDG_STATE_HOME,
    env.WRANGLER_LOG_PATH,
  ]) {
    mkdirSync(dir, { recursive: true });
  }
  return env;
}

function prepareWorkerD1(stateDir, env) {
  const wrangler = join(ROOT, 'worker', 'node_modules', '.bin', 'wrangler');
  const result = spawnSync(
    wrangler,
    [
      'd1',
      'execute',
      'MOMO_DB',
      '--local',
      '--persist-to',
      stateDir,
      '--config',
      'wrangler.e2e.jsonc',
      '--file',
      'schemas/comment.sql',
    ],
    {
      cwd: join(ROOT, 'worker'),
      env,
      encoding: 'utf8',
    }
  );
  if (result.status !== 0) {
    throw new Error(
      `初始化 Worker 本地 D1 失败（exit=${result.status}）\n${result.stdout ?? ''}${result.stderr ?? ''}`
    );
  }
}

function normalizeString(value, key) {
  if (key === 'token' || key === 'ticket') return '<token>';
  if (key === 'runtime' || key === 'os' || key === 'arch') return `<${key}>`;
  if (ISO_RE.test(value)) return '<timestamp>';
  if (DATE_RE.test(value)) return '<date>';
  if (UUID_RE.test(value)) return '<uuid>';
  return value;
}

function normalize(value, key = '') {
  if (typeof value === 'string') return normalizeString(value, key);
  if (Array.isArray(value)) return value.map((item) => normalize(item));
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value).sort()) {
      // Worker 不存在反向代理信任开关，固定下发 trust_proxy_override="worker"；
      // Node / Go 在未强制指定时不带该字段，属于文档约定的运行时差异。
      if (k === 'trust_proxy_override' && value[k] === 'worker') continue;
      out[k] = normalize(value[k], k);
    }
    return out;
  }
  return value;
}

function captureHeaders(res) {
  const contentType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  return {
    'content-type': contentType,
    'x-content-type-options': res.headers.get('x-content-type-options'),
    'referrer-policy': res.headers.get('referrer-policy'),
    'x-frame-options': res.headers.get('x-frame-options'),
    'content-security-policy': res.headers.get('content-security-policy'),
  };
}

async function runScenario(base) {
  const outputs = [];
  let token = '';

  async function request(name, method, path, options = {}) {
    const headers = { ...(options.headers ?? {}) };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    let body;
    if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.json);
    } else if (options.raw !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = options.raw;
    }
    const res = await fetch(`${base}${path}`, { method, headers, body });
    const text = await res.text();
    const contentType = res.headers.get('content-type') ?? '';
    let rawJson = null;
    let normalizedBody;
    if (contentType.includes('application/json')) {
      try {
        rawJson = JSON.parse(text);
        normalizedBody = normalize(rawJson);
      } catch {
        normalizedBody = { unparsableJson: text.slice(0, 200) };
      }
    } else if (contentType.includes('text/html')) {
      normalizedBody = '<html>';
    } else {
      normalizedBody = normalizeString(text, '');
    }
    outputs.push({
      name,
      status: res.status,
      headers: captureHeaders(res),
      body: normalizedBody,
    });
    return { status: res.status, rawJson, text };
  }

  const health = await request('health', 'GET', '/health');
  if (health.status !== 200 || health.rawJson?.data?.status !== 'ok') {
    throw new Error(`/health 返回异常：status=${health.status} body=${health.text.slice(0, 200)}`);
  }

  await request('api-unknown-404', 'GET', '/api/contract-unknown');
  await request('api-emoji-404', 'GET', '/api/emoji');
  await request('admin-unknown-no-token', 'GET', '/admin/contract-unknown');
  await request('admin-unknown-bad-token', 'GET', '/admin/contract-unknown', {
    headers: { Authorization: 'Bearer not-a-valid-token' },
  });

  const login = await request('admin-login', 'POST', '/admin/login', {
    json: { name: 'momo', password: 'momo' },
  });
  if (login.status !== 200 || typeof login.rawJson?.token !== 'string' || !login.rawJson.token) {
    throw new Error(`/admin/login 未返回 token：status=${login.status} body=${login.text.slice(0, 200)}`);
  }
  token = login.rawJson.token;

  await request('admin-unknown-valid-token', 'GET', '/admin/contract-unknown', { token });
  await request('settings-security-defaults', 'GET', '/admin/settings?type=security', { token });
  await request('settings-defaults', 'GET', '/admin/settings', { token });
  await request('settings-invalid-rate-limit', 'PUT', '/admin/settings', {
    token,
    json: { verify_challenge_rate_limit: 'abc' },
  });
  await request('settings-invalid-key', 'PUT', '/admin/settings', {
    token,
    json: { contract_unknown_key: 'x' },
  });
  await request('settings-update', 'PUT', '/admin/settings', {
    token,
    json: {
      allow_origin: 'https://example.com',
      site_name: 'Contract Blog',
      verify_challenge_rate_limit: '2',
      verify_challenge_rate_window_seconds: '60',
      verify_solution_rate_limit: '1',
      verify_solution_rate_window_seconds: '60',
    },
  });
  await request('settings-after-update', 'GET', '/admin/settings', { token });

  const verifyBody = { post_slug: SLUG };
  await request('verify-challenge-1', 'POST', '/api/verify/challenge', { json: verifyBody });
  await request('verify-challenge-2', 'POST', '/api/verify/challenge', { json: verifyBody });
  await request('verify-challenge-rate-limited', 'POST', '/api/verify/challenge', { json: verifyBody });
  await request('verify-solution-1', 'POST', '/api/verify/solution', { json: {} });
  await request('verify-solution-rate-limited', 'POST', '/api/verify/solution', { json: {} });

  await request('import-comments-invalid', 'POST', '/admin/data/import/comments', {
    token,
    json: {},
  });
  await request('import-comments', 'POST', '/admin/data/import/comments', {
    token,
    json: {
      comments: [
        {
          id: 10,
          postSlug: SLUG,
          author: 'Alice',
          email: 'alice@example.com',
          contentText: 'Root **bold**',
          pubDate: 1700000000000,
          status: 'approved',
        },
        {
          id: 11,
          postSlug: SLUG,
          author: 'Bob',
          email: 'bob@example.com',
          contentText: 'Reply **bold**',
          parentId: 10,
          pubDate: 1700000005000,
          status: 'approved',
        },
        {
          id: 12,
          postSlug: SLUG,
          author: 'Carol',
          email: 'carol@example.com',
          contentText: 'Second root',
          pubDate: 1700000010000,
          status: 'approved',
        },
      ],
    },
  });

  await request('admin-export-comments', 'GET', '/admin/data/export/comments', { token });

  await request('comments-nested', 'GET', `/api/comments?post_slug=${SLUG_QUERY}`);
  await request('comments-flat', 'GET', `/api/comments?post_slug=${SLUG_QUERY}&nested=false&sort=oldest`);
  await request(
    'comments-clamped-pagination',
    'GET',
    `/api/comments?post_slug=${SLUG_QUERY}&page=999999999&limit=0`
  );
  await request('comments-count', 'GET', `/api/comments/count?post_slug=${SLUG_QUERY}`);
  await request('admin-comments-list', 'GET', '/admin/comments/list?page=1&limit=10', { token });
  await request('admin-stats-overview', 'GET', '/admin/stats/overview?range=7d', { token });

  await request('verify-email-result-page', 'GET', '/api/verify-email/verify');

  const oversizedBody = JSON.stringify({
    post_slug: SLUG,
    author: 'Large',
    email: 'large@example.com',
    contentText: 'a'.repeat(1024 * 1024),
  });
  await request('body-limit-1mib', 'POST', '/api/comments', { raw: oversizedBody });

  const largeImportBody = JSON.stringify({
    comments: [
      {
        postSlug: '/posts/contract-large',
        author: 'Large',
        email: 'large@example.com',
        contentText: 'Large import',
        pubDate: 1700000020000,
        status: 'approved',
      },
    ],
    padding: 'x'.repeat(1200000),
  });
  await request('import-large-body', 'POST', '/admin/data/import/comments', {
    token,
    raw: largeImportBody,
  });

  return outputs;
}

function diffValues(a, b, path, out) {
  if (out.length >= 40) return;
  if (a === b) return;
  const aIsArray = Array.isArray(a);
  const bIsArray = Array.isArray(b);
  if (aIsArray || bIsArray) {
    if (!aIsArray || !bIsArray) {
      out.push(`${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
      return;
    }
    if (a.length !== b.length) out.push(`${path}.length: ${a.length} != ${b.length}`);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      diffValues(a[i], b[i], `${path}[${i}]`, out);
    }
    return;
  }
  const aIsObject = a && typeof a === 'object';
  const bIsObject = b && typeof b === 'object';
  if (aIsObject && bIsObject) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of [...keys].sort()) {
      if (!(key in a)) out.push(`${path}.${key}: <缺少> != ${JSON.stringify(b[key])}`);
      else if (!(key in b)) out.push(`${path}.${key}: ${JSON.stringify(a[key])} != <缺少>`);
      else diffValues(a[key], b[key], `${path}.${key}`, out);
    }
    return;
  }
  out.push(`${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
}

async function main() {
  let tmpDir = '';
  try {
    tmpDir = mkdtempSync(join(tmpdir(), 'momo-contract-'));
    console.log(`契约冒烟临时目录：${tmpDir}`);

    let goBinary = '';
    if (selected.includes('go')) {
      goBinary = join(tmpDir, 'momo-go');
      console.log('构建 Go 临时二进制…');
      const build = spawnSync('go', ['build', '-o', goBinary, '.'], {
        cwd: join(ROOT, 'go'),
        env: process.env,
        stdio: 'inherit',
      });
      if (build.status !== 0) {
        throw new Error(`go build 失败（exit=${build.status}）`);
      }
    }

    let workerStateDir = '';
    if (selected.includes('worker')) {
      workerStateDir = join(tmpDir, 'worker-state');
      mkdirSync(workerStateDir, { recursive: true });
      const workerHome = join(tmpDir, 'worker-home');
      mkdirSync(workerHome, { recursive: true });
      console.log('初始化 Worker 本地 D1 schema…');
      prepareWorkerD1(workerStateDir, workerEnv(tmpDir));
    }

    const ports = await allocatePorts(selected.length + (selected.includes('worker') ? 1 : 0));
    const baseUrls = {};

    if (selected.includes('node')) {
      const port = ports.shift();
      baseUrls.node = `http://127.0.0.1:${port}`;
      const handle = startProcess(
        'node',
        join(ROOT, 'nodejs', 'node_modules', '.bin', 'ts-node'),
        ['src/app.ts'],
        {
          cwd: join(ROOT, 'nodejs'),
          env: {
            ...process.env,
            PORT: String(port),
            DATABASE_URL: `file:${join(tmpDir, 'node-contract.db')}`,
          },
        }
      );
      await waitForHealth('Node', baseUrls.node, handle);
    }

    if (selected.includes('go')) {
      const port = ports.shift();
      baseUrls.go = `http://127.0.0.1:${port}`;
      const goRunDir = join(tmpDir, 'go-run');
      mkdirSync(goRunDir, { recursive: true });
      const handle = startProcess('go', goBinary, [], {
        cwd: goRunDir,
        env: { ...process.env, PORT: String(port) },
      });
      await waitForHealth('Go', baseUrls.go, handle);
    }

    if (selected.includes('worker')) {
      const port = ports.shift();
      const inspectorPort = ports.shift();
      baseUrls.worker = `http://127.0.0.1:${port}`;
      const handle = startProcess(
        'worker',
        join(ROOT, 'worker', 'node_modules', '.bin', 'wrangler'),
        [
          'dev',
          '--config',
          'wrangler.e2e.jsonc',
          '--local',
          '--ip',
          '127.0.0.1',
          '--port',
          String(port),
          '--inspector-port',
          String(inspectorPort),
          '--persist-to',
          workerStateDir,
          '--log-level',
          'error',
          '--show-interactive-dev-session=false',
        ],
        {
          cwd: join(ROOT, 'worker'),
          env: workerEnv(tmpDir),
        }
      );
      await waitForHealth('Worker', baseUrls.worker, handle);
    }

    const results = {};
    for (const name of selected) {
      results[name] = await runScenario(baseUrls[name]);
      console.log(`[${name}] ${results[name].length} 个契约请求完成`);
    }

    let failures = 0;
    if (selected.length > 1) {
      const baselineName = selected[0];
      const baseline = results[baselineName];
      for (const otherName of selected.slice(1)) {
        const other = results[otherName];
        const diffs = [];
        diffValues(baseline, other, otherName, diffs);
        if (diffs.length > 0) {
          failures += diffs.length;
          console.error(`\n✗ ${baselineName} vs ${otherName} 存在契约差异：`);
          for (const line of diffs) console.error(`  ${line}`);
        }
      }
    }

    if (failures > 0) {
      console.error(`\n契约冒烟失败：发现 ${failures} 处差异`);
      process.exitCode = 1;
    } else if (selected.length > 1) {
      console.log(
        `\n✓ 契约冒烟通过：${selected.join(' / ')} 的 ${results[selected[0]].length} 个请求逐字段一致`
      );
    } else {
      console.log(`\n仅运行 ${selected[0]}：未进行跨端比较`);
    }
  } catch (error) {
    console.error(`\n契约冒烟执行失败：${error instanceof Error ? error.stack ?? error.message : error}`);
    if (children.length > 0) {
      for (const handle of children) {
        if (!handle.exited) console.error(`\n[${handle.name}] 进程日志：\n${handle.logs()}`);
      }
    }
    process.exitCode = 1;
  } finally {
    await Promise.all(children.map((handle) => stopProcess(handle)));
    if (tmpDir && !keepTmp) {
      rmSync(tmpDir, { recursive: true, force: true });
    } else if (tmpDir) {
      console.log(`临时目录已保留：${tmpDir}`);
    }
  }
}

await main();
