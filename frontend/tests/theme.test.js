import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * 深色模式的回归守卫。
 *
 * `src/style/main.css` 是**普通 CSS**（main.ts 直接 import，由 Vite 输出），
 * 不是 Svelte `<style>` —— 在这里写 `:global(...)` 会原样进产物，浏览器当作未知伪类，
 * 整个选择器块被丢弃：深色默认值（白字 / 深色边框）曾经因此从未生效。
 */
const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
/** 去掉注释再断言，避免「注释里提到 :global(」也被判成违规 */
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const rawCss = read('../src/style/main.css');
const css = stripComments(rawCss);
const picker = read('../src/emoji/EmojiPicker.svelte');

describe('主题样式 —— 深色模式', () => {
	it('普通 CSS 里不出现 Svelte 的 :global(...)（否则整条规则会被浏览器丢弃）', () => {
		expect(css).not.toContain(':global(');
		expect(css).toMatch(/\[data-theme="dark"\]\s+\.comment-container\s*\{/);
	});

	it('深色默认值给出可读的浅色文字、深色边框与亮色链接', () => {
		const dark = css.slice(css.indexOf('[data-theme="dark"]'));
		expect(dark).toContain('--text-color: var(--momo-text-color, #ffffff)');
		expect(dark).toContain('--button-border-color: var(--momo-button-border-color, #3d3d3d)');
		expect(dark).toContain('--button-hover-bg-color: var(--momo-button-hover-bg-color, #262626)');
		expect(dark).toContain('--link-color: var(--momo-link-color, #57ace7)');
	});

	it('浅色默认值仍是深色文字（深色规则不能反过来污染浅色）', () => {
		expect(css).toContain('--text-color: var(--momo-text-color, #000000)');
	});
});

describe('主题样式 —— 无感验证配色（成功=博主徽章绿，失败=低饱和灰玫瑰红）', () => {
	it('浅色与深色各给一套颜色，宿主可用 --momo-verify-* 覆盖', () => {
		expect(css).toContain('--verify-success-color: var(--momo-verify-success-color, #047857)');
		expect(css).toContain(
			'--verify-success-border-color: var(--momo-verify-success-border-color, rgba(4, 120, 87, 0.45))',
		);
		expect(css).toContain('--verify-error-color: var(--momo-verify-error-color, #a85757)');
		expect(css).toContain(
			'--verify-error-border-color: var(--momo-verify-error-border-color, rgba(168, 87, 87, 0.55))',
		);
		const dark = css.slice(css.indexOf('[data-theme="dark"]'));
		expect(dark).toContain('--verify-success-color: var(--momo-verify-success-color, #33da98)');
		expect(dark).toContain(
			'--verify-success-border-color: var(--momo-verify-success-border-color, rgba(51, 218, 152, 0.45))',
		);
		expect(dark).toContain('--verify-error-color: var(--momo-verify-error-color, #e09a9a)');
		expect(dark).toContain(
			'--verify-error-border-color: var(--momo-verify-error-border-color, rgba(224, 154, 154, 0.45))',
		);
	});

	it('成功绿与博主徽章同色（浅色 #047857 / 深色 #33da98）', () => {
		const item = read('../src/comment/CommentItem.svelte');
		expect(item).toContain('color: #047857');
		expect(item).toContain('color: #33da98');
		expect(css).toContain('#047857');
		expect(css).toContain('#33da98');
	});

	it('置顶 / 精选 / 博主赞徽标沿用现有主题变量（深色主题自动跟随）', () => {
		const item = read('../src/comment/CommentItem.svelte');
		expect(item).toMatch(/\.comment-badge\s*\{[\s\S]*?background-color:\s*var\(--accent-soft\)/);
		expect(item).toMatch(/\.comment-badge\s*\{[\s\S]*?color:\s*var\(--link-color\)/);
		expect(item).toMatch(/\.comment-badge\s*\{[\s\S]*?border-radius:\s*var\(--momo-radius-xs\)/);
	});

	it('没有主题标记时跟随系统深色，且 data-theme="light" 能锁回浅色', () => {
		const media = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
		expect(media).not.toBe('');
		expect(media).toMatch(/\.comment-container\s*\{[\s\S]*?--verify-success-color/);
		expect(media).toMatch(/\.comment-container\s*\{[\s\S]*?--verify-error-color/);
		expect(media).toContain('[data-theme="light"] .comment-container');
	});

	it('组件改用主题变量上色，不再写死单一 tailwind 红/绿', () => {
		const verify = read('../src/verify/SilentVerify.svelte');
		expect(verify).toContain('.verify-success');
		expect(verify).toContain('color: var(--verify-success-color, #047857)');
		expect(verify).toContain('border-color: var(--verify-success-border-color, rgba(4, 120, 87, 0.45))');
		expect(verify).toContain('.verify-error');
		expect(verify).toContain('color: var(--verify-error-color, #a85757)');
		expect(verify).toContain('border-color: var(--verify-error-border-color, rgba(168, 87, 87, 0.55))');
		// 用正则而不是字面量：Tailwind 会扫描源码里的类名候选，字面量会把废弃的颜色类打进产物
		expect(verify).not.toMatch(/text-green-6\d\d/);
		expect(verify).not.toMatch(/dark:text-green-4\d\d/);
		expect(verify).not.toMatch(/border-red-400/);
		expect(verify).not.toMatch(/text-red-500/);
		expect(verify).not.toMatch(/hover:bg-red-500/);
	});
});

describe('主题样式 —— 设计 token（与 Momo 同名同值）', () => {
	it('圆角 / 动效 token 挂在 :where(:root) 上：表情面板 portal 到 body 后仍继承得到，宿主也能覆盖', () => {
		expect(css).toMatch(/:where\(:root\)\s*\{/);
		expect(css).toContain('--momo-radius-xs: 4px');
		expect(css).toContain('--momo-radius-sm: 6px');
		expect(css).toContain('--momo-t-reveal:');
		expect(css).toContain('--momo-t-fast: 140ms');
		expect(css).toContain('--momo-t-press: 90ms');
		expect(css).toContain('--momo-rise-prose:');
	});

	it('评论按压反馈类与 Momo 同步：hover / active 分档，关闭时由 is-press-off 闸门禁用', () => {
		expect(css).toContain('.comment-press-btn:not(:disabled):hover');
		expect(css).toContain('.comment-container:not(.is-press-off) .comment-press-btn:not(:disabled):active');
		expect(css).toContain('.comment-container:not(.is-press-off) .comment-action-link:not(:disabled):active');
		expect(css).toContain('.comment-container:not(.is-press-off) .comment-sort-btn:active');
		expect(css).toContain('.comment-container:not(.is-press-off) .comment-avatar-btn:active');
		expect(css).toContain('.momo-toast:not(.is-press-off) .momo-toast-close:active');
	});

	it('组件内 scoped 的 :active 规则同样受 is-press-off 控制（表情面板 / 无感验证）', () => {
		expect(picker).toContain('.emoji-panel:not(.is-press-off) .emoji-tab-active:active');
		expect(picker).toContain('.emoji-panel:not(.is-press-off) .emoji-hoverable:active');
		expect(picker).toContain('.emoji-trigger:not(.is-press-off):active');
		expect(picker).toContain('.emoji-panel:not(.is-press-off) .emoji-refresh:active');
		expect(picker).toContain('.emoji-panel:not(.is-press-off) .emoji-action:active');
		const verify = read('../src/verify/SilentVerify.svelte');
		expect(verify).toContain(
			':global(.comment-container:not(.is-press-off)) .verify-error.verify-retryable:active'
		);
	});

	it('次要文字色 --text-color-70 由正文色推导（宿主换 --momo-text-color 时一起变）', () => {
		expect(css).toContain('--text-color-70:');
		expect(css).toContain('color-mix(in srgb, var(--text-color) 70%, transparent)');
	});

	it('--button-hover-color 是 --button-hover-bg-color 的同义别名（Momo 的历史命名）', () => {
		expect(css).toMatch(
			/--button-hover-color:\s*var\(--momo-button-hover-color,\s*var\(--button-hover-bg-color\)\)/
		);
	});
});

describe('主题样式 —— 入场动画（自研 data-reveal，不再依赖 AOS）', () => {
	const comments = read('../src/comment/Comments.svelte');
	const item = read('../src/comment/CommentItem.svelte');

	it('模板与样式里都不再有 AOS 的痕迹', () => {
		expect(css).not.toContain('aos');
		expect(comments).not.toContain('data-aos');
		expect(item).not.toContain('data-aos');
		expect(comments).not.toContain("from 'svelte/transition'");
	});

	it('闸门 .is-reveal-on 由脚本加：脚本没跑起来时评论照常可见，不会被藏死', () => {
		expect(css).toContain('.comment-container.is-reveal-on [data-reveal]');
		expect(css).toMatch(/\.is-reveal-on \[data-reveal\]:not\(\.is-revealed\)\s*\{\s*opacity: 0/);
		// 闸门只在带 .comment-container 的容器上，隐藏选择器不能脱离它裸写
		expect(css).not.toMatch(/^\s*\[data-reveal\]:not\(\.is-revealed\)/m);
	});

	it('rise 用正文行程与减速曲线；减少动效时直接落位', () => {
		expect(css).toMatch(/\[data-reveal="rise"\]:not\(\.is-revealed\)\s*\{[\s\S]*?--momo-rise-prose/);
		expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*opacity: 1 !important/);
	});

	it('Comments 挂载时启动 reveal（容器此时已存在，隐藏态能赶在首帧前生效）', () => {
		expect(comments).toContain("import { initReveal } from '../utils/reveal'");
		expect(comments).toMatch(/onMount\(\(\) => \{[\s\S]*initReveal\(\)/);
	});
});

describe('主题样式 —— 表情面板（portal 到 body 后的文字颜色）', () => {
	it('面板根节点显式落 color：自定义属性会随内联样式搬走，继承的 color 不会', () => {
		expect(picker).toMatch(/\.emoji-panel\s*\{[\s\S]*?color:\s*var\(--text-color\)/);
	});

	it('颜文字（文本表情）与兜底文本自己带文字色，不依赖宿主 body 的 color', () => {
		// 颜文字按钮
		expect(picker).toMatch(/emoji-text-item[^"]*text-\[var\(--text-color\)\]/);
		// 图片包里的兜底字符（没有 shortcode 的分支）
		expect(picker).toMatch(/<span class="text-base leading-none text-\[var\(--text-color\)\]">/);
	});

	it('面板 portal 后仍能拿到 --accent-soft（表情重试 / 部分失败按钮的 hover 底色）', () => {
		expect(picker).toContain("'--accent-soft'");
	});
});

describe('主题样式 —— 第三方人机验证容器', () => {
	const captcha = read('../src/verify/CaptchaVerify.svelte');

	it('第三方 widget 容器限制 max-width 不撑破表单，并适配 776px 断点', () => {
		expect(captcha).toContain('max-width: 100%');
		expect(captcha).toContain('overflow: hidden');
		expect(captcha).toContain('@media (max-width: 776px)');
	});

	it('不在组件里写死浅色/深色，而是交给主题变量与 widget theme 参数', () => {
		expect(captcha).toContain('resolveCaptchaTheme');
		expect(captcha).not.toMatch(/#[0-9a-fA-F]{3,6}/);
	});
});
