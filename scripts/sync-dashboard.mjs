#!/usr/bin/env node
/**
 * 一键构建管理面板并同步到三端静态目录（nodejs/public、go/public、worker/public）。
 *
 * 用法：
 *   node scripts/sync-dashboard.mjs            # pnpm build + 同步三端
 *   node scripts/sync-dashboard.mjs --no-build # 直接同步现有 dashboard/dist
 */
import { cpSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const dashboardDir = resolve(root, 'dashboard');
const distDir = resolve(dashboardDir, 'dist');
const targets = [
  resolve(root, 'nodejs', 'public'),
  resolve(root, 'go', 'public'),
  resolve(root, 'worker', 'public'),
];
const noBuild = process.argv.includes('--no-build');

if (!noBuild) {
  console.log('🚀 构建 dashboard...');
  const result = spawnSync('pnpm', ['build'], {
    cwd: dashboardDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    console.error('❌ dashboard 构建失败');
    process.exit(result.status ?? 1);
  }
}

if (!existsSync(resolve(distDir, 'index.html'))) {
  console.error(`❌ 找不到构建产物：${distDir}/index.html，请先运行 pnpm build`);
  process.exit(1);
}

for (const target of targets) {
  console.log(`📦 同步 dashboard/dist -> ${target}`);
  rmSync(target, { recursive: true, force: true });
  cpSync(distDir, target, { recursive: true });
}

console.log('✨ 已同步到 nodejs/public、go/public、worker/public');
