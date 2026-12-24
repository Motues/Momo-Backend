import { describe, it, expect, vi, afterEach } from 'vitest';
import { notify, showToast, clearToasts, confirmNotify } from '../src/utils/notify';

// 说明：notify 只是 alert 的一层「防宿主拦截」包装，不做 DOM 渲染、不区分类型、
// 也不存在「清理上一次插入的节点」的逻辑（详见最终报告中的说明）。
afterEach(() => {
	clearToasts();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('notify —— 正常路径', () => {
	it('调用全局 alert 且只传一条消息', () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);

		notify('hello');

		expect(alertSpy).toHaveBeenCalledTimes(1);
		expect(alertSpy).toHaveBeenCalledWith('hello');
	});

	it('返回 undefined（调用方无法感知是否弹出）', () => {
		vi.stubGlobal('alert', vi.fn());
		expect(notify('x')).toBeUndefined();
	});

	it('连续调用会重复弹窗，没有去重或节流', () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);

		notify('a');
		notify('b');

		expect(alertSpy.mock.calls).toEqual([['a'], ['b']]);
	});

	it('空字符串也会原样传给 alert', () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);

		notify('');

		expect(alertSpy).toHaveBeenCalledWith('');
	});

	it('不修改传入的字符串，也不写 DOM', () => {
		vi.stubGlobal('alert', vi.fn());
		const before = document.body.innerHTML;

		notify('中文提示 🎉');

		expect(document.body.innerHTML).toBe(before);
	});
});

describe('notify —— alert 不可用时的降级', () => {
	it('alert 抛错时被吞掉，并输出 console.warn', () => {
		const error = new Error('alert blocked');
		vi.stubGlobal('alert', () => {
			throw error;
		});
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		expect(() => notify('boom')).not.toThrow();

		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0][0]).toBe('[momo-comment] alert is unavailable:');
		expect(warn.mock.calls[0][1]).toBe('boom');
		expect(warn.mock.calls[0][2]).toBe(error);
	});

	it('alert 不是函数（宿主页面删掉了它）时不抛错', () => {
		vi.stubGlobal('alert', undefined);
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		expect(() => notify('still fine')).not.toThrow();

		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0][1]).toBe('still fine');
	});

	it('alert 抛非 Error 值也能被吞掉', () => {
		vi.stubGlobal('alert', () => {
			throw 'string-error';
		});
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		expect(() => notify('weird')).not.toThrow();
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it('宿主 alert 抛错后，后续逻辑仍可继续（返回值 undefined）', () => {
		vi.stubGlobal('alert', () => {
			throw new Error('nope');
		});
		vi.spyOn(console, 'warn').mockImplementation(() => {});

		let reached = false;
		notify('x');
		reached = true;

		expect(reached).toBe(true);
	});
});

describe("notify —— 'toast' 模式", () => {
	it('创建带 aria-live 的 toast 容器，不调用 alert', () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);
		notify('已提交', 'toast', 'success');
		const host = document.querySelector('[data-momo-toast-host]');
		expect(host).toBeTruthy();
		expect(host.getAttribute('role')).toBe('region');
		expect(host.getAttribute('aria-live')).toBe('polite');
		const toast = host.querySelector('[data-test="momo-toast"]');
		expect(toast.textContent).toContain('已提交');
		expect(toast.getAttribute('role')).toBe('status');
		expect(toast.className).toContain('momo-toast-success');
		expect(alertSpy).not.toHaveBeenCalled();
	});

	it('错误类型使用 role=alert，文本按 textContent 安全写入', () => {
		showToast('<img src=x onerror=alert(1)>', 'error');
		const toast = document.querySelector('[data-test="momo-toast"]');
		expect(toast.getAttribute('role')).toBe('alert');
		expect(toast.querySelector('img')).toBeNull();
		expect(toast.textContent).toContain('<img src=x onerror=alert(1)>');
	});

	it('关闭按钮和 Escape 都能移除 toast，多条 toast 复用同一容器', async () => {
		notify('one', 'toast');
		notify('two', 'toast');
		expect(document.querySelectorAll('[data-test="momo-toast"]').length).toBe(2);
		expect(document.querySelectorAll('[data-momo-toast-host]').length).toBe(1);

		const first = document.querySelector('[data-test="momo-toast"]');
		first.querySelector('.momo-toast-close').click();
		expect(first.isConnected).toBe(false);

		const second = document.querySelector('[data-test="momo-toast"]');
		second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(second.isConnected).toBe(false);
	});

	it('clearToasts 清理容器与所有 toast', () => {
		showToast('one');
		showToast('two');
		clearToasts();
		expect(document.querySelector('[data-momo-toast-host]')).toBeNull();
		expect(document.querySelectorAll('[data-test="momo-toast"]').length).toBe(0);
	});

	it('press=false 时 toast 带 is-press-off（notify 第四参 / showToast 第三参），默认不带', () => {
		notify('关闭按压', 'toast', 'info', false);
		const toast = document.querySelector('[data-test="momo-toast"]');
		expect(toast.classList.contains('is-press-off')).toBe(true);

		showToast('默认开启', 'info');
		const toasts = document.querySelectorAll('[data-test="momo-toast"]');
		expect(toasts[1].classList.contains('is-press-off')).toBe(false);
	});
});

describe('notify —— 自定义函数与确认框', () => {
	it('自定义函数接收消息与类型，不调用 alert', () => {
		const alertSpy = vi.fn();
		vi.stubGlobal('alert', alertSpy);
		const handler = vi.fn((_message, _kind) => {});
		notify('自定义提示', handler, 'warning');
		expect(handler).toHaveBeenCalledWith('自定义提示', 'warning');
		expect(alertSpy).not.toHaveBeenCalled();
	});

	it('自定义函数抛错时被吞掉并输出告警', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const handler = () => {
			throw new Error('host handler failed');
		};
		expect(() => notify('x', handler, 'error')).not.toThrow();
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0][0]).toBe('[momo-comment] notify handler failed:');
	});

	it('confirmNotify 默认保持 window.confirm 行为', () => {
		const confirmSpy = vi.fn(() => true);
		vi.stubGlobal('confirm', confirmSpy);
		expect(confirmNotify('确认？')).toBe(true);
		expect(confirmSpy).toHaveBeenCalledWith('确认？');
	});

	it('confirmNotify 对自定义函数把问题交给宿主并返回 false；confirm 抛错时降级为 false', () => {
		const handler = vi.fn((_message, _kind) => {});
		expect(confirmNotify('确认？', handler)).toBe(false);
		expect(handler).toHaveBeenCalledWith('确认？', 'warning');

		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.stubGlobal('confirm', () => {
			throw new Error('blocked');
		});
		expect(confirmNotify('确认？')).toBe(false);
		expect(warn).toHaveBeenCalledTimes(1);
	});
});
