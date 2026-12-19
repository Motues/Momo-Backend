import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const indexHtml = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
const mainJs = readFileSync(resolve(ROOT, 'src/main.js'), 'utf8');
const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));

describe('dashboard 入口与离线资源', () => {
	it('index.html 声明简体中文', () => {
		expect(indexHtml).toContain('<html lang="zh-CN">');
	});

	it('不再从 CDN 加载 Font Awesome', () => {
		expect(indexHtml).not.toContain('cdn.jsdelivr.net');
		expect(indexHtml).not.toContain('fontawesome');
	});

	it('Font Awesome 通过本地依赖打包', () => {
		expect(pkg.dependencies['@fortawesome/fontawesome-free']).toBeTruthy();
		expect(mainJs).toContain("@fortawesome/fontawesome-free/css/all.min.css");
	});
});
