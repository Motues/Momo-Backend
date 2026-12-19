import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { adminToken, api, bearer } from '../helpers/http';
import { allVerifyRecords, createSchema, rawSetting, seedSettings } from '../helpers/db';
import { setVerifyProviderFetchForTest } from '../../src/utils/verify/verifyProvider';

const SECRET = 'a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f801';
const SITE_KEY = '0x4AAAAAAA_test_site';
const SECRET_KEY = 'turnstile-test-secret';
const HC_SITE_KEY = '10000000-ffff-ffff-ffff-000000000001';
const HC_SECRET_KEY = 'hcaptcha-test-secret';
const CAP_INSTANCE_URL = 'https://cap.example.com';
const CAP_SITE_KEY = 'cap-site-key';
const CAP_SECRET_KEY = 'cap-test-secret';
const IP = '203.0.113.140';
const SLUG = '/posts/provider';

function mockProviderFetch(payload: any, status = 200) {
  const calls: any[] = [];
  setVerifyProviderFetchForTest(async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return { calls };
}

async function enableProvider(provider: 'turnstile' | 'hcaptcha' | 'cap', extra: Record<string, string> = {}) {
  const values: Record<string, string> = { comment_verify_enabled: 'true', comment_verify_provider: provider, ...extra };
  if (provider === 'turnstile') {
    values.comment_verify_turnstile_site_key = SITE_KEY;
    values.comment_verify_turnstile_secret_key = SECRET_KEY;
  } else if (provider === 'hcaptcha') {
    values.comment_verify_hcaptcha_site_key = HC_SITE_KEY;
    values.comment_verify_hcaptcha_secret_key = HC_SECRET_KEY;
  } else {
    values.comment_verify_cap_instance_url = CAP_INSTANCE_URL;
    values.comment_verify_cap_site_key = CAP_SITE_KEY;
    values.comment_verify_cap_secret_key = CAP_SECRET_KEY;
  }
  await seedSettings(values);
}

async function challenge(provider: 'turnstile' | 'hcaptcha' | 'cap', body: any = { post_slug: SLUG }) {
  await enableProvider(provider);
  const res = await api('/api/verify/challenge', {
    method: 'POST',
    ip: IP,
    headers: { origin: 'https://blog.example.com' },
    body: { post_slug: SLUG, post_url: 'https://blog.example.com/posts/provider', ...body },
  });
  expect(res.status).toBe(200);
  return res.body.data;
}

beforeEach(async () => {
  await createSchema();
  await seedSettings({ comment_verify_secret: SECRET, comment_verify_difficulty: '1000' });
});

afterEach(() => {
  setVerifyProviderFetchForTest(null);
});

describe('第三方人机验证 — challenge', () => {
  it('pow 模式保持原有字段并带 provider=pow', async () => {
    await seedSettings({ comment_verify_enabled: 'true' });
    const res = await api('/api/verify/challenge', { method: 'POST', ip: IP, body: { post_slug: SLUG } });
    expect(res.status).toBe(200);
    expect(res.body.data.provider).toBe('pow');
    expect(res.body.data.pow).toBeTruthy();
  });

  it('turnstile 模式只下发 provider/site_key/challenge_id', async () => {
    const data = await challenge('turnstile');
    expect(data).toMatchObject({
      enabled: true,
      version: 2,
      provider: 'turnstile',
      site_key: SITE_KEY,
      post_slug: SLUG,
    });
    expect(data.challenge_id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    for (const key of ['pow', 'prefix', 'sig', 'instr', 'expires_in']) {
      expect(data[key], key).toBeUndefined();
    }
    const records = (await allVerifyRecords()).filter((r) => r.challenge_id === data.challenge_id);
    expect(records).toHaveLength(1);
    expect(records[0].event).toBe('challenge');
    expect(records[0].difficulty).toBeNull();
  });

  it('hcaptcha 模式返回自己的 site_key', async () => {
    const data = await challenge('hcaptcha');
    expect(data.provider).toBe('hcaptcha');
    expect(data.site_key).toBe(HC_SITE_KEY);
    expect(data.pow).toBeUndefined();
  });

  it('cap 模式返回站点端点与组件脚本地址', async () => {
    await seedSettings({ comment_verify_cap_widget_url: 'https://cap.example.com/assets/widget.js' });
    const data = await challenge('cap');
    expect(data).toMatchObject({
      enabled: true,
      version: 2,
      provider: 'cap',
      site_key: CAP_SITE_KEY,
      cap_api_endpoint: `${CAP_INSTANCE_URL}/${CAP_SITE_KEY}/`,
      cap_widget_url: 'https://cap.example.com/assets/widget.js',
      post_slug: SLUG,
    });
    for (const key of ['pow', 'prefix', 'sig', 'instr', 'expires_in']) {
      expect(data[key], key).toBeUndefined();
    }
  });

  it('cap 组件脚本地址留空时返回默认 CDN 地址', async () => {
    const data = await challenge('cap');
    expect(data.cap_widget_url).toBe('https://cdn.jsdelivr.net/npm/cap-widget@0.1.69');
  });

  it('已启用第三方但 key 缺失时 fail-closed 返回 500', async () => {
    await seedSettings({ comment_verify_enabled: 'true', comment_verify_provider: 'turnstile' });
    const res = await api('/api/verify/challenge', { method: 'POST', ip: IP, body: { post_slug: SLUG } });
    expect(res.status).toBe(500);
    expect(res.body.message).toBe('Internal server error');
  });
});

describe('第三方人机验证 — solution', () => {
  it('Turnstile 成功兑换票据并可提交评论；difficulty=NULL', async () => {
    const data = await challenge('turnstile');
    const { calls } = mockProviderFetch({ success: true, hostname: 'blog.example.com', action: 'momo_comment' });
    const res = await api('/api/verify/solution', {
      method: 'POST',
      ip: IP,
      headers: { origin: 'https://blog.example.com' },
      body: {
        post_slug: SLUG,
        post_url: 'https://blog.example.com/posts/provider',
        provider_token: ' turnstile-token ',
        challenge_id: data.challenge_id,
        elapsed_ms: 1200,
        hp: '',
      },
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ enabled: true, version: 2 });
    expect(typeof res.body.data.ticket).toBe('string');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const form = new URLSearchParams(calls[0].init.body);
    expect(form.get('secret')).toBe(SECRET_KEY);
    expect(form.get('response')).toBe('turnstile-token');
    expect(form.get('action')).toBe('momo_comment');
    expect(form.get('remoteip')).toBe(IP);

    const records = (await allVerifyRecords()).filter((r) => r.challenge_id === data.challenge_id);
    expect(records.map((r) => r.event)).toEqual(['challenge', 'pass']);
    expect(records.every((r) => r.difficulty === null)).toBe(true);

    const comment = await api('/api/comments', {
      method: 'POST',
      ip: IP,
      body: {
        post_slug: SLUG,
        author: '测试',
        email: 'tester@example.com',
        content: '验证通过的评论',
        verify_ticket: res.body.data.ticket,
      },
    });
    expect(comment.status).toBe(200);
  });

  it('hCaptcha 请求包含 sitekey 并成功兑换', async () => {
    const data = await challenge('hcaptcha');
    const { calls } = mockProviderFetch({ success: true, hostname: 'blog.example.com' });
    const res = await api('/api/verify/solution', {
      method: 'POST',
      ip: IP,
      headers: { origin: 'https://blog.example.com' },
      body: { post_slug: SLUG, provider_token: 'hc-token', challenge_id: data.challenge_id },
    });
    expect(res.status).toBe(200);
    expect(calls[0].url).toBe('https://api.hcaptcha.com/siteverify');
    const form = new URLSearchParams(calls[0].init.body);
    expect(form.get('sitekey')).toBe(HC_SITE_KEY);
    expect(form.get('response')).toBe('hc-token');
  });

  it('Cap 向自部署实例的 siteverify 发送 JSON secret/response 并成功兑换', async () => {
    const data = await challenge('cap');
    const { calls } = mockProviderFetch({ success: true });
    const res = await api('/api/verify/solution', {
      method: 'POST',
      ip: IP,
      headers: { origin: 'https://blog.example.com' },
      body: {
        post_slug: SLUG,
        post_url: 'https://blog.example.com/posts/provider',
        provider_token: ' cap-token ',
        challenge_id: data.challenge_id,
      },
    });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${CAP_INSTANCE_URL}/${CAP_SITE_KEY}/siteverify`);
    expect(calls[0].init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(calls[0].init.body)).toEqual({ secret: CAP_SECRET_KEY, response: 'cap-token' });
  });

  it('缺少/畸形 provider_token 返回对应 reason', async () => {
    await challenge('turnstile');
    mockProviderFetch({ success: true });
    const base = { post_slug: SLUG, post_url: 'https://blog.example.com/posts/provider' };
    const call = (body: any) => api('/api/verify/solution', {
      method: 'POST',
      ip: IP,
      headers: { origin: 'https://blog.example.com' },
      body,
    });
    let res = await call(base);
    expect(res.status).toBe(403);
    expect(res.body.reason).toBe('missing provider token');
    res = await call({ ...base, provider_token: 123 });
    expect(res.status).toBe(403);
    expect(res.body.reason).toBe('malformed provider token');
    res = await call({ ...base, provider_token: 'x'.repeat(8193) });
    expect(res.status).toBe(403);
    expect(res.body.reason).toBe('malformed provider token');
  });

  it('provider 拒绝、hostname mismatch、unavailable 均返回 403 并记录 reason', async () => {
    const data = await challenge('turnstile');
    const base = {
      post_slug: SLUG,
      post_url: 'https://blog.example.com/posts/provider',
      provider_token: 'tok',
      challenge_id: data.challenge_id,
    };
    const call = () => api('/api/verify/solution', {
      method: 'POST',
      ip: IP,
      headers: { origin: 'https://blog.example.com' },
      body: base,
    });

    mockProviderFetch({ success: false, 'error-codes': ['invalid-input-response'] });
    let res = await call();
    expect(res.status).toBe(403);
    expect(res.body.reason).toBe('provider verification failed');

    mockProviderFetch({ success: true, hostname: 'evil.example.com', action: 'momo_comment' });
    res = await call();
    expect(res.status).toBe(403);
    expect(res.body.reason).toBe('provider hostname mismatch');

    setVerifyProviderFetchForTest(async () => { throw new Error('network down'); });
    res = await call();
    expect(res.status).toBe(403);
    expect(res.body.reason).toBe('provider unavailable');

    mockProviderFetch({}, 500);
    res = await call();
    expect(res.status).toBe(403);
    expect(res.body.reason).toBe('provider unavailable');
    const records = (await allVerifyRecords()).filter((r) => r.event === 'fail');
    expect(records.map((r) => r.reason)).toEqual([
      'provider verification failed',
      'provider hostname mismatch',
      'provider unavailable',
      'provider unavailable',
    ]);
  });

  it('请求体 provider 被忽略，以服务端设置为准', async () => {
    await challenge('turnstile');
    const { calls } = mockProviderFetch({ success: true, hostname: 'blog.example.com', action: 'momo_comment' });
    const res = await api('/api/verify/solution', {
      method: 'POST',
      ip: IP,
      headers: { origin: 'https://blog.example.com' },
      body: { post_slug: SLUG, provider: 'hcaptcha', provider_token: 'tok' },
    });
    expect(res.status).toBe(200);
    expect(calls[0].url).toContain('turnstile');
  });
});

describe('第三方人机验证 — 设置', () => {
  it('provider 非法值返回 400', async () => {
    const token = await adminToken();
    const res = await api('/admin/settings', {
      method: 'PUT',
      headers: bearer(token),
      body: { comment_verify_provider: 'recaptcha' },
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('comment_verify_provider 只能是 pow、turnstile、hcaptcha 或 cap');
  });

  it('provider 写入 trim + 转小写，空串归一为 pow', async () => {
    const token = await adminToken();
    const authed = () => bearer(token);
    let res = await api('/admin/settings', {
      method: 'PUT',
      headers: authed(),
      body: { comment_verify_provider: '  TURNSTILE  ' },
    });
    expect(res.status).toBe(200);
    expect(await rawSetting('comment_verify_provider')).toBe('turnstile');

    res = await api('/admin/settings', {
      method: 'PUT',
      headers: authed(),
      body: { comment_verify_provider: '' },
    });
    expect(res.status).toBe(200);
    expect(await rawSetting('comment_verify_provider')).toBe('pow');
  });

  it('跨键校验与 secret 不回显', async () => {
    const token = await adminToken();
    const authed = () => bearer(token);
    let res = await api('/admin/settings', {
      method: 'PUT',
      headers: authed(),
      body: { comment_verify_enabled: 'true', comment_verify_provider: 'turnstile' },
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Turnstile 验证开启时必须填写 Site Key 和 Secret Key');

    res = await api('/admin/settings', {
      method: 'PUT',
      headers: authed(),
      body: {
        comment_verify_enabled: 'true',
        comment_verify_provider: 'turnstile',
        comment_verify_turnstile_site_key: SITE_KEY,
        comment_verify_turnstile_secret_key: SECRET_KEY,
      },
    });
    expect(res.status).toBe(200);

    const fetched = await api('/admin/settings?type=security', { headers: authed() });
    expect(fetched.body.data.comment_verify_turnstile_site_key).toBe(SITE_KEY);
    expect(fetched.body.data.comment_verify_turnstile_secret_key).toBe('');

    res = await api('/admin/settings', {
      method: 'PUT',
      headers: authed(),
      body: { comment_verify_turnstile_secret_key: '' },
    });
    expect(res.status).toBe(200);
    expect(await rawSetting('comment_verify_turnstile_secret_key')).toBe(SECRET_KEY);

    res = await api('/admin/settings', {
      method: 'PUT',
      headers: authed(),
      body: { comment_verify_provider: 'hcaptcha' },
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('hCaptcha 验证开启时必须填写 Site Key 和 Secret Key');

    res = await api('/admin/settings', {
      method: 'PUT',
      headers: authed(),
      body: { comment_verify_enabled: 'false', comment_verify_provider: 'hcaptcha' },
    });
    expect(res.status).toBe(200);
  });

  it('导出置空新 secret 并登记 sensitiveOmitted；导入空 secret 不覆盖', async () => {
    const token = await adminToken();
    const authed = () => bearer(token);
    await api('/admin/settings', {
      method: 'PUT',
      headers: authed(),
      body: {
        comment_verify_provider: 'turnstile',
        comment_verify_turnstile_site_key: SITE_KEY,
        comment_verify_turnstile_secret_key: SECRET_KEY,
      },
    });
    const exported = await api('/admin/data/export/settings', { headers: authed() });
    expect(exported.body.data.settings.comment_verify_turnstile_site_key).toBe(SITE_KEY);
    expect(exported.body.data.settings.comment_verify_turnstile_secret_key).toBe('');
    expect(exported.body.data.settings.comment_verify_hcaptcha_secret_key).toBe('');
    expect(exported.body.data.sensitiveOmitted).toContain('comment_verify_turnstile_secret_key');

    const imported = await api('/admin/data/import/settings', {
      method: 'POST',
      headers: authed(),
      body: {
        comment_verify_provider: 'turnstile',
        comment_verify_turnstile_site_key: 'new-site',
        comment_verify_turnstile_secret_key: '',
      },
    });
    expect(imported.status).toBe(200);
    expect(await rawSetting('comment_verify_turnstile_site_key')).toBe('new-site');
    expect(await rawSetting('comment_verify_turnstile_secret_key')).toBe(SECRET_KEY);
  });

  it('Cap 配置校验、跨键必填与敏感 secret 处理', async () => {
    const token = await adminToken();
    const authed = () => bearer(token);
    const put = (body: Record<string, string>) => api('/admin/settings', { method: 'PUT', headers: authed(), body });

    let res = await put({ comment_verify_cap_instance_url: 'ftp://cap.example.com' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('comment_verify_cap_instance_url 必须是 http(s) 开头的完整地址');
    res = await put({ comment_verify_cap_widget_url: 'not-a-url' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('comment_verify_cap_widget_url 必须是 http(s) 开头的完整地址');

    res = await put({ comment_verify_enabled: 'true', comment_verify_provider: 'cap' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Cap 验证开启时必须填写实例地址、Site Key 和 Secret Key');

    res = await put({
      comment_verify_enabled: 'true',
      comment_verify_provider: 'cap',
      comment_verify_cap_instance_url: `${CAP_INSTANCE_URL}/`,
      comment_verify_cap_site_key: CAP_SITE_KEY,
      comment_verify_cap_secret_key: CAP_SECRET_KEY,
      comment_verify_cap_widget_url: 'https://cap.example.com/assets/widget.js',
    });
    expect(res.status).toBe(200);
    expect(await rawSetting('comment_verify_cap_instance_url')).toBe(CAP_INSTANCE_URL);
    expect(await rawSetting('comment_verify_cap_secret_key')).toBe(CAP_SECRET_KEY);

    const fetched = await api('/admin/settings?type=security', { headers: authed() });
    expect(fetched.body.data.comment_verify_cap_instance_url).toBe(CAP_INSTANCE_URL);
    expect(fetched.body.data.comment_verify_cap_site_key).toBe(CAP_SITE_KEY);
    expect(fetched.body.data.comment_verify_cap_secret_key).toBe('');
    expect(fetched.body.data.comment_verify_cap_widget_url).toBe('https://cap.example.com/assets/widget.js');

    const exported = await api('/admin/data/export/settings', { headers: authed() });
    expect(exported.body.data.settings.comment_verify_cap_secret_key).toBe('');
    expect(exported.body.data.sensitiveOmitted).toContain('comment_verify_cap_secret_key');

    const imported = await api('/admin/data/import/settings', {
      method: 'POST',
      headers: authed(),
      body: {
        comment_verify_cap_secret_key: '',
        comment_verify_cap_site_key: 'new-cap-site',
      },
    });
    expect(imported.status).toBe(200);
    expect(await rawSetting('comment_verify_cap_site_key')).toBe('new-cap-site');
    expect(await rawSetting('comment_verify_cap_secret_key')).toBe(CAP_SECRET_KEY);
  });
});
