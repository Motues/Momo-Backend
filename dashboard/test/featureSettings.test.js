import { describe, it, expect } from 'vitest';
import { DEFAULT_FEATURE_FLAGS, readFeatureFlags } from '../src/utils/featureSettings.js';

describe('featureSettings - 功能开关读取', () => {
	it('默认值全部为显示，设置读取失败时不隐藏功能', () => {
		expect(DEFAULT_FEATURE_FLAGS).toEqual({
			commentLikesEnabled: true,
			commentPinEnabled: true,
			commentFeaturedEnabled: true,
			bloggerLikeEnabled: true,
			emailVerifyEnabled: true,
			linkSecurityEnabled: true,
		});
	});

	it('只有严格等于 true 才算开启，缺省或脏值按关闭处理', () => {
		expect(
			readFeatureFlags({
				comment_likes_enabled: 'true',
				comment_pin_enabled: '1',
				comment_featured_enabled: 'TRUE',
				blogger_like_enabled: 'true',
				email_verify_enabled: '',
				link_security_enabled: 'true',
			}),
		).toEqual({
			commentLikesEnabled: true,
			commentPinEnabled: false,
			commentFeaturedEnabled: false,
			bloggerLikeEnabled: true,
			emailVerifyEnabled: false,
			linkSecurityEnabled: true,
		});
	});

	it('缺少设置对象时全部按关闭处理', () => {
		expect(Object.values(readFeatureFlags())).toEqual([false, false, false, false, false, false]);
	});
});
