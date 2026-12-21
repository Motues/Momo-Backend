/**
 * @cloudflare/vitest-plugin 默认按「测试文件」隔离存储，而本套件按旧的
 * 「每个测试用例」隔离语义编写（每个 it 都从空 D1/KV 开始）。这里在
 * 每个用例前清空 D1 表与 KV，保持用例之间互不影响。
 */
import { beforeEach } from 'vitest';
import { env } from 'cloudflare:test';

type TestStorage = {
	MOMO_DB: D1Database;
	MOMO_AUTH_KV: KVNamespace;
};

const bindings = env as unknown as TestStorage;

beforeEach(async () => {
	const { results } = await bindings.MOMO_DB.prepare(
		"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
	).all<{ name: string }>();

	for (const row of results ?? []) {
		const name = row.name.replace(/"/g, '""');
		await bindings.MOMO_DB.prepare(`DROP TABLE IF EXISTS "${name}"`).run();
	}

	let cursor: string | undefined;
	do {
		const listed = await bindings.MOMO_AUTH_KV.list(cursor ? { cursor } : undefined);
		await Promise.all(listed.keys.map((key) => bindings.MOMO_AUTH_KV.delete(key.name)));
		cursor = listed.list_complete ? undefined : listed.cursor;
	} while (cursor);
});
