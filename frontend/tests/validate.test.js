import { describe, it, expect } from 'vitest';
import {
	NAME_MAX_LENGTH,
	EMAIL_MAX_LENGTH,
	URL_MAX_LENGTH,
	CONTENT_MAX_CHARS,
	CONTENT_MAX_WORDS,
	EMAIL_PATTERN,
	URL_PATTERN,
	trimField,
	trimCommentForm,
	validateAuthor,
	validateEmail,
	validateUrl,
	validateContent,
	getWordCount,
	isContentWithinLimit,
	validateCommentForm,
} from '../src/utils/validate';

/** 生成一个「格式合法、长度为 len」的邮箱（本地部分用 a 填充） */
function emailOfLength(len) {
	const suffix = '@example.com';
	return 'a'.repeat(Math.max(1, len - suffix.length)) + suffix;
}

describe('validate —— 常量与 trim', () => {
	it('上限与规格一致', () => {
		expect(NAME_MAX_LENGTH).toBe(100);
		expect(EMAIL_MAX_LENGTH).toBe(254);
		expect(URL_MAX_LENGTH).toBe(500);
		expect(CONTENT_MAX_CHARS).toBe(2000);
		expect(CONTENT_MAX_WORDS).toBe(1000);
	});

	it('EMAIL_PATTERN / URL_PATTERN 与规格正则一致并带 i 标记', () => {
		expect(EMAIL_PATTERN.source).toBe('^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$');
		expect(URL_PATTERN.source).toBe('^https?:\\/\\/\\S+$');
		expect(URL_PATTERN.flags).toContain('i');
	});

	it('trimField 对字符串 trim，对非字符串返回空串', () => {
		expect(trimField('  x  ')).toBe('x');
		expect(trimField('')).toBe('');
		expect(trimField(null)).toBe('');
		expect(trimField(undefined)).toBe('');
		expect(trimField(123)).toBe('');
	});

	it('trimCommentForm 一次 trim 四个字段（缺失字段按空串）', () => {
		expect(
			trimCommentForm({ author: ' A ', email: ' B ', url: ' C ', content: ' D ' })
		).toEqual({ author: 'A', email: 'B', url: 'C', content: 'D' });
		expect(trimCommentForm({})).toEqual({ author: '', email: '', url: '', content: '' });
	});
});

describe('validate —— author（昵称）', () => {
	it('必填：空串/纯空白/缺失都返回 nameRequired', () => {
		expect(validateAuthor('')).toBe('nameRequired');
		expect(validateAuthor('   ')).toBe('nameRequired');
		expect(validateAuthor(undefined)).toBe('nameRequired');
	});

	it('trim 后长度在上限内通过（100 个字符是边界）', () => {
		expect(validateAuthor('A')).toBe('');
		expect(validateAuthor('  Alice  ')).toBe('');
		expect(validateAuthor('名'.repeat(100))).toBe('');
	});

	it('超过 100 个字符返回 nameTooLong（按 UTF-16 长度，emoji 算 2）', () => {
		expect(validateAuthor('名'.repeat(101))).toBe('nameTooLong');
		// 😀 的 UTF-16 长度是 2，51 个就是 102
		expect(validateAuthor('😀'.repeat(51))).toBe('nameTooLong');
		// 50 个 emoji = 100，刚好卡在边界内
		expect(validateAuthor('😀'.repeat(50))).toBe('');
	});
});

describe('validate —— email（邮箱）', () => {
	it('必填：空串/纯空白返回 emailRequired', () => {
		expect(validateEmail('')).toBe('emailRequired');
		expect(validateEmail('  ')).toBe('emailRequired');
	});

	it('合法邮箱通过（大小写、子域名、加号都允许）', () => {
		for (const email of [
			'a@b.co',
			'A@B.COM',
			'x.y+z@sub.domain.io',
			' me@example.com ',
			emailOfLength(EMAIL_MAX_LENGTH),
		]) {
			expect(validateEmail(email), email).toBe('');
		}
	});

	it('格式非法返回 invalidEmail', () => {
		for (const email of [
			'a@b',
			'a@b.c',
			'a b@c.com',
			'@b.com',
			'a@.com',
			'a@@b.com',
			'not-an-email',
		]) {
			expect(validateEmail(email), email).toBe('invalidEmail');
		}
	});

	it('超过 254 个字符返回 emailTooLong', () => {
		expect(validateEmail(emailOfLength(EMAIL_MAX_LENGTH + 1))).toBe('emailTooLong');
	});
});

describe('validate —— url（网站）', () => {
	it('可空：空串/纯空白/缺失都通过', () => {
		for (const url of ['', '   ', undefined, null]) {
			expect(validateUrl(url), String(url)).toBe('');
		}
	});

	it('http / https 通过（协议大小写不敏感），自动 trim', () => {
		for (const url of [
			'https://example.com',
			'http://example.com',
			'HTTPS://EXAMPLE.COM',
			'  https://example.com/path?a=1  ',
			'https://' + 'a'.repeat(URL_MAX_LENGTH - 8),
		]) {
			expect(validateUrl(url), url).toBe('');
		}
	});

	it('格式非法（缺协议 / 其它协议 / 含空格）返回 invalidUrl', () => {
		for (const url of ['example.com', 'www.example.com', 'ftp://example.com', 'javascript:alert(1)', 'https://a b.com', 'https:/a.com']) {
			expect(validateUrl(url), url).toBe('invalidUrl');
		}
	});

	it('超过 500 个字符返回 urlTooLong（先判长度，再看格式）', () => {
		expect(validateUrl(`https://${'a'.repeat(500)}.com`)).toBe('urlTooLong');
		expect(validateUrl('a'.repeat(501))).toBe('urlTooLong');
	});
});

describe('validate —— content（正文）', () => {
	it('trim 后必填：空串/纯空白返回 contentRequired', () => {
		expect(validateContent('')).toBe('contentRequired');
		expect(validateContent('   \n ')).toBe('contentRequired');
	});

	it('2000 字符 / 1000 单词是边界，边界内通过', () => {
		expect(validateContent('x'.repeat(CONTENT_MAX_CHARS))).toBe('');
		// 1000 个单词且总字符数恰好 2000（'a ' 重复 1000 次）
		expect(validateContent('a '.repeat(CONTENT_MAX_WORDS))).toBe('');
	});

	it('超过字符或单词上限返回 contentTooLong', () => {
		expect(validateContent('x'.repeat(CONTENT_MAX_CHARS + 1))).toBe('contentTooLong');
		expect(validateContent('a '.repeat(CONTENT_MAX_WORDS + 1))).toBe('contentTooLong');
	});
});

describe('validate —— 字数统计', () => {
	it('getWordCount：字符数按原文长度，单词数按 trim 后空白切分', () => {
		expect(getWordCount('')).toEqual({ chars: 0, words: 0 });
		expect(getWordCount('   ')).toEqual({ chars: 3, words: 0 });
		expect(getWordCount('  a b  ')).toEqual({ chars: 7, words: 2 });
		expect(getWordCount('你好 世界')).toEqual({ chars: 5, words: 2 });
		expect(getWordCount(null)).toEqual({ chars: 0, words: 0 });
	});

	it('isContentWithinLimit 两个维度任一超限都为 false', () => {
		expect(isContentWithinLimit('')).toBe(true);
		expect(isContentWithinLimit('x'.repeat(2000))).toBe(true);
		expect(isContentWithinLimit('x'.repeat(2001))).toBe(false);
		expect(isContentWithinLimit('a '.repeat(1000))).toBe(true);
		expect(isContentWithinLimit('a '.repeat(1001))).toBe(false);
	});
});

describe('validate —— validateCommentForm（整表）', () => {
	const valid = {
		author: 'Alice',
		email: 'alice@example.com',
		url: 'https://alice.example.com',
		content: '你好',
	};

	it('全部合法时 valid=true，且 values 是 trim 后的值', () => {
		const result = validateCommentForm({
			author: ' Alice ',
			email: ' alice@example.com ',
			url: ' https://alice.example.com ',
			content: ' 你好 ',
		});
		expect(result.valid).toBe(true);
		expect(result.firstInvalidField).toBeNull();
		expect(result.values).toEqual(valid);
		expect(result.errors).toEqual({ author: '', email: '', url: '', content: '' });
	});

	it('空必填项返回各自的必填错误码，并按 author → email → url → content 找出第一个非法字段', () => {
		const result = validateCommentForm({ author: '', email: '', url: '', content: '' });
		expect(result.valid).toBe(false);
		expect(result.errors).toEqual({
			author: 'nameRequired',
			email: 'emailRequired',
			url: '',
			content: 'contentRequired',
		});
		expect(result.firstInvalidField).toBe('author');
	});

	it('只有可选字段 url 非法时也能定位到 url', () => {
		const result = validateCommentForm({ ...valid, url: 'example.com' });
		expect(result.valid).toBe(false);
		expect(result.errors.url).toBe('invalidUrl');
		expect(result.firstInvalidField).toBe('url');
	});

	it('每个字段的错误码都能独立命中', () => {
		const result = validateCommentForm({
			author: '名'.repeat(101),
			email: 'bad',
			url: `https://${'a'.repeat(500)}.com`,
			content: 'x'.repeat(2001),
		});
		expect(result.errors).toEqual({
			author: 'nameTooLong',
			email: 'invalidEmail',
			url: 'urlTooLong',
			content: 'contentTooLong',
		});
		expect(result.firstInvalidField).toBe('author');
	});
});
