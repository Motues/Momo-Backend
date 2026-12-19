/**
 * src/utils/comment/commentFeatures.ts —— 评论功能设置（点赞 / 排序 / 登录有效期）的归一化与校验。
 *
 * 覆盖：4 个键常量、生效默认值、写入校验文案（三端逐字一致）、写入归一化、读取宽容口径。
 */
import { describe, it, expect } from 'vitest';
import {
	ADMIN_TOKEN_TTL_MINUTES_KEY,
	COMMENT_FEATURE_ERRORS,
	COMMENT_LIKES_ENABLED_KEY,
	COMMENT_SORT_OPTIONS_KEY,
	COMMENT_SORT_ORDER_KEY,
	COMMENT_SORT_SWITCHABLE_KEY,
	COMMENT_PIN_ENABLED_KEY,
	COMMENT_FEATURED_ENABLED_KEY,
	BLOGGER_LIKE_ENABLED_KEY,
	COMMENT_SWITCH_KEYS,
	DEFAULT_ADMIN_TOKEN_TTL_MINUTES,
	DEFAULT_COMMENT_LIKES_ENABLED,
	DEFAULT_COMMENT_SORT_OPTIONS,
	DEFAULT_COMMENT_SORT_ORDER,
	DEFAULT_COMMENT_SORT_SWITCHABLE,
	MAX_ADMIN_TOKEN_TTL_MINUTES,
	MIN_ADMIN_TOKEN_TTL_MINUTES,
	isCommentLikesEnabled,
	isCommentSortSwitchable,
	normalizeAdminTokenTtl,
	normalizeCommentSortOptions,
	normalizeCommentSortOrder,
	normalizeCommentSwitch,
	parseCommentSortParam,
	resolveAdminTokenTtlMinutes,
	resolveAdminTokenTtlSeconds,
	resolveCommentFeatureConfig,
	resolveCommentSortOptions,
	resolveCommentSortOrder,
	resolveEffectiveCommentSortOrder,
	validateAdminTokenTtlMinutes,
	validateCommentFeatureSettings,
	validateCommentSortOptions,
	validateCommentSortOrder,
	validateCommentSwitch,
} from '../../src/utils/comment/commentFeatures';

describe('commentFeatures —— 键与默认值', () => {
	it('五个设置键的 key 与规格逐字一致', () => {
		expect(COMMENT_LIKES_ENABLED_KEY).toBe('comment_likes_enabled');
		expect(COMMENT_SORT_ORDER_KEY).toBe('comment_sort_order');
		expect(COMMENT_SORT_SWITCHABLE_KEY).toBe('comment_sort_switchable');
		expect(COMMENT_SORT_OPTIONS_KEY).toBe('comment_sort_options');
		expect(ADMIN_TOKEN_TTL_MINUTES_KEY).toBe('admin_token_ttl_minutes');
	});

	it('生效默认值与规格 / 导出向量一致', () => {
		expect(DEFAULT_COMMENT_LIKES_ENABLED).toBe('false');
		expect(DEFAULT_COMMENT_SORT_ORDER).toBe('oldest');
		expect(DEFAULT_COMMENT_SORT_SWITCHABLE).toBe('true');
		expect(DEFAULT_COMMENT_SORT_OPTIONS).toBe('newest,oldest');
		expect(DEFAULT_ADMIN_TOKEN_TTL_MINUTES).toBe(60);
		expect(MIN_ADMIN_TOKEN_TTL_MINUTES).toBe(1);
		expect(MAX_ADMIN_TOKEN_TTL_MINUTES).toBe(43200);
	});

	it('两个布尔开关键清单', () => {
		expect([...COMMENT_SWITCH_KEYS]).toEqual([
			COMMENT_LIKES_ENABLED_KEY,
			COMMENT_SORT_SWITCHABLE_KEY,
			COMMENT_PIN_ENABLED_KEY,
			COMMENT_FEATURED_ENABLED_KEY,
			BLOGGER_LIKE_ENABLED_KEY,
		]);
	});

	it('错误文案逐字一致', () => {
		expect(COMMENT_FEATURE_ERRORS).toEqual({
			likesEnabled: 'comment_likes_enabled 只能是 true 或 false',
			sortOrder: 'comment_sort_order 只能是 newest、oldest 或 hottest',
			sortOptions: 'comment_sort_options 只能是 newest、oldest 或 hottest 的组合',
			sortSwitchable: 'comment_sort_switchable 只能是 true 或 false',
			adminTokenTtl: 'admin_token_ttl_minutes 必须是 1-43200 之间的整数',
		});
	});
});

describe('commentFeatures —— 写入校验', () => {
	it('开关："" / true / false 合法（大小写与空白归一化），其它非法', () => {
		for (const raw of ['', ' true ', 'FALSE', 'True']) {
			expect(validateCommentSwitch(raw, COMMENT_LIKES_ENABLED_KEY), String(raw)).toBeNull();
		}
		for (const raw of ['yes', '1', 'on', 'truefalse']) {
			expect(validateCommentSwitch(raw, COMMENT_LIKES_ENABLED_KEY), String(raw)).toBe(
				'comment_likes_enabled 只能是 true 或 false'
			);
			expect(validateCommentSwitch(raw, COMMENT_SORT_SWITCHABLE_KEY), String(raw)).toBe(
				'comment_sort_switchable 只能是 true 或 false'
			);
		}
		// null / undefined 视为未提供
		expect(validateCommentSwitch(null, COMMENT_LIKES_ENABLED_KEY)).toBeNull();
		expect(validateCommentSwitch(undefined, COMMENT_SORT_SWITCHABLE_KEY)).toBeNull();
	});

	it('排序："" / oldest / newest / hottest 合法（大小写与空白归一化），其它非法', () => {
		for (const raw of ['', ' oldest ', 'NEWEST', 'hottest', ' HOTTEST ']) {
			expect(validateCommentSortOrder(raw), String(raw)).toBeNull();
		}
		for (const raw of ['latest', 'asc', 'DESC', 'oldest,newest']) {
			expect(validateCommentSortOrder(raw), String(raw)).toBe(
				'comment_sort_order 只能是 newest、oldest 或 hottest'
			);
		}
	});

	it('排序选项：逗号组合，token 只能是 newest / oldest / hottest', () => {
		for (const raw of ['', 'newest', 'newest,oldest', ' hottest , NEWEST ', 'oldest,,newest,']) {
			expect(validateCommentSortOptions(raw), String(raw)).toBeNull();
		}
		for (const raw of ['new', 'newest,foo', 'hottest;oldest']) {
			expect(validateCommentSortOptions(raw), String(raw)).toBe(
				'comment_sort_options 只能是 newest、oldest 或 hottest 的组合'
			);
		}
	});

	it('TTL：1–43200 的十进制整数合法，其它非法', () => {
		for (const raw of [1, 60, 43200, '1', ' 0060 ', '43200']) {
			expect(validateAdminTokenTtlMinutes(raw), String(raw)).toBeNull();
		}
		for (const raw of ['', '0', '-1', '43201', '1.5', '60m', 'abc', '  ']) {
			expect(validateAdminTokenTtlMinutes(raw), String(raw)).toBe(
				'admin_token_ttl_minutes 必须是 1-43200 之间的整数'
			);
		}
	});

	it('联合校验：返回第一条错误（先开关、再排序、最后 TTL）', () => {
		expect(validateCommentFeatureSettings({})).toBeNull();
		expect(
			validateCommentFeatureSettings({
				comment_likes_enabled: 'true',
				comment_sort_order: 'newest',
				comment_sort_switchable: 'false',
				comment_sort_options: 'newest,oldest,hottest',
				admin_token_ttl_minutes: '120',
			})
		).toBeNull();
		expect(
			validateCommentFeatureSettings({
				comment_sort_order: 'nope',
				admin_token_ttl_minutes: '0',
			})
		).toBe('comment_sort_order 只能是 newest、oldest 或 hottest');
		expect(
			validateCommentFeatureSettings({ comment_sort_options: 'newest,sideways' })
		).toBe('comment_sort_options 只能是 newest、oldest 或 hottest 的组合');
		expect(
			validateCommentFeatureSettings({
				comment_sort_switchable: 'on',
				admin_token_ttl_minutes: '0',
			})
		).toBe('comment_sort_switchable 只能是 true 或 false');
		expect(validateCommentFeatureSettings({ admin_token_ttl_minutes: '0' })).toBe(
			'admin_token_ttl_minutes 必须是 1-43200 之间的整数'
		);
	});

	it('写入归一化：开关 / 排序 trim + lower，TTL 存规范化十进制', () => {
		expect(normalizeCommentSwitch(' TRUE ')).toBe('true');
		expect(normalizeCommentSwitch(undefined)).toBe('');
		expect(normalizeCommentSortOrder(' NeWeSt ')).toBe('newest');
		expect(normalizeCommentSortOptions(' oldest, NEWEST ')).toBe('newest,oldest');
		expect(normalizeAdminTokenTtl(' 060 ')).toBe('60');
		expect(normalizeAdminTokenTtl(43200)).toBe('43200');
	});
});

describe('commentFeatures —— 读取口径（宽容）', () => {
	it('点赞开关 fail-closed：只有 "true" 开启', () => {
		expect(isCommentLikesEnabled('true')).toBe(true);
		expect(isCommentLikesEnabled(' TRUE ')).toBe(true);
		for (const raw of [null, undefined, '', 'false', 'yes', '1']) {
			expect(isCommentLikesEnabled(raw), String(raw)).toBe(false);
		}
	});

	it('排序未知值回落 oldest，支持 hottest', () => {
		expect(resolveCommentSortOrder('newest')).toBe('newest');
		expect(resolveCommentSortOrder(' NEWEST ')).toBe('newest');
		expect(resolveCommentSortOrder(' HOTTEST ')).toBe('hottest');
		for (const raw of [null, undefined, '', 'oldest', 'latest', 'desc']) {
			expect(resolveCommentSortOrder(raw), String(raw)).toBe('oldest');
		}
	});

	it('排序选项：固定顺序、去重、点赞关闭移除 hottest', () => {
		expect(resolveCommentSortOptions(undefined, true)).toEqual(['newest', 'oldest']);
		expect(resolveCommentSortOptions('oldest,newest,hottest', true)).toEqual([
			'newest',
			'oldest',
			'hottest',
		]);
		expect(resolveCommentSortOptions('newest,hottest', false)).toEqual(['newest']);
		expect(resolveCommentSortOptions('hottest', false)).toEqual(['oldest']);
	});

	it('生效默认排序：不命中选项时回落第一项', () => {
		expect(resolveEffectiveCommentSortOrder('newest', ['newest', 'oldest'])).toBe('newest');
		expect(resolveEffectiveCommentSortOrder('hottest', ['newest', 'oldest'])).toBe('newest');
	});

	it('请求 sort 参数：三种合法值，其余返回 null', () => {
		expect(parseCommentSortParam('oldest')).toBe('oldest');
		expect(parseCommentSortParam(' NEWEST ')).toBe('newest');
		expect(parseCommentSortParam('hottest')).toBe('hottest');
		expect(parseCommentSortParam('random')).toBeNull();
	});

	it('访客切换排序 fail-open：只有明确 "false" 关闭', () => {
		expect(isCommentSortSwitchable('false')).toBe(false);
		expect(isCommentSortSwitchable(' FALSE ')).toBe(false);
		for (const raw of [null, undefined, '', 'true', 'nope', '0']) {
			expect(isCommentSortSwitchable(raw), String(raw)).toBe(true);
		}
	});

	it('TTL：脏值回落 60，越界夹取 1–43200', () => {
		expect(resolveAdminTokenTtlMinutes(null)).toBe(60);
		expect(resolveAdminTokenTtlMinutes(undefined)).toBe(60);
		expect(resolveAdminTokenTtlMinutes('')).toBe(60);
		expect(resolveAdminTokenTtlMinutes('abc')).toBe(60);
		expect(resolveAdminTokenTtlMinutes('1.5')).toBe(60);
		expect(resolveAdminTokenTtlMinutes(' 0060 ')).toBe(60);
		expect(resolveAdminTokenTtlMinutes('5')).toBe(5);
		expect(resolveAdminTokenTtlMinutes('0')).toBe(1);
		expect(resolveAdminTokenTtlMinutes('-30')).toBe(1);
		expect(resolveAdminTokenTtlMinutes('99999')).toBe(43200);
		// KV expirationTtl 单位是秒：分钟下限 1 恰好等于 KV 的 60 秒下限
		expect(resolveAdminTokenTtlSeconds(null)).toBe(3600);
		expect(resolveAdminTokenTtlSeconds('1')).toBe(60);
		expect(resolveAdminTokenTtlSeconds('43200')).toBe(43200 * 60);
	});

	it('resolveCommentFeatureConfig 从设置快照解析生效值', () => {
		expect(resolveCommentFeatureConfig({})).toEqual({
			likesEnabled: false,
			sortOrder: 'oldest',
			sortSwitchable: true,
			sortOptions: ['newest', 'oldest'],
		});
		expect(
			resolveCommentFeatureConfig({
				comment_likes_enabled: ' TRUE ',
				comment_sort_order: 'NEWEST',
				comment_sort_switchable: 'False',
				comment_sort_options: 'oldest,hottest',
			})
		).toEqual({
			likesEnabled: true,
			// 设置默认 newest 不在前台选项 [oldest,hottest] 内 → 回落第一项 oldest
			sortOrder: 'oldest',
			sortSwitchable: false,
			sortOptions: ['oldest', 'hottest'],
		});
	});
});
