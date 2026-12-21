import { reactive } from 'vue';
import request from '../utils/request';
import { DEFAULT_FEATURE_FLAGS, readFeatureFlags } from '../utils/featureSettings';

/**
 * 读取管理端设置中的功能开关，供评论 / 用户页面按需隐藏列和按钮。
 * 读取失败时保留默认值（全部显示），不阻断页面主数据加载。
 */
export function useFeatureSettings() {
  const features = reactive({ ...DEFAULT_FEATURE_FLAGS });

  const loadFeatures = async () => {
    try {
      const res = await request.get('/admin/settings');
      if (res?.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
        Object.assign(features, readFeatureFlags(res.data));
      }
    } catch {
      // 保留默认值：设置读取失败时不隐藏任何既有功能
    }
  };

  return { features, loadFeatures };
}
