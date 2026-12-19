import { describe, it, expect } from 'vitest';
import {
	buildCommentsCsv,
	buildCommentsJson,
	buildCommentExportFile,
} from '../src/utils/commentExport.js';

const sample = [
	{
		id: 1,
		pubDate: '2026-01-01T00:00:00.000Z',
		postSlug: '/posts/a',
		author: 'A, "quote"',
		email: 'a@example.com',
		contentText: 'line1\nline2',
		status: 'approved',
		likeCount: 2,
	},
];

describe('commentExport', () => {
	it('CSV 按 RFC 4180 转义逗号、引号与换行', () => {
		const csv = buildCommentsCsv(sample);
		const lines = csv.split('\n');
		expect(lines[0]).toContain('id,pubDate,postSlug,author,email');
		expect(csv).toContain('"A, ""quote"""');
		expect(csv).toContain('"line1\nline2"');
	});

	it('JSON 导出包含元信息与评论字段', () => {
		const data = buildCommentsJson(sample, new Date('2026-01-02T00:00:00.000Z'));
		expect(data.exportedAt).toBe('2026-01-02T00:00:00.000Z');
		expect(data.total).toBe(1);
		expect(data.comments[0]).toMatchObject({ id: 1, author: 'A, "quote"', likeCount: 2 });
	});

	it('按格式返回文件扩展名与 MIME', () => {
		expect(buildCommentExportFile('csv', []).extension).toBe('csv');
		expect(buildCommentExportFile('json', []).extension).toBe('json');
	});
});
