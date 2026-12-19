import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import DatePicker from '../src/components/DatePicker.vue';

describe('DatePicker - 自研日期选择器', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 10, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('点击触发器展开当前月份，选择日期后回传 YYYY-MM-DD 并触发 change', async () => {
    const wrapper = mount(DatePicker, {
      props: { modelValue: '' },
      attrs: { 'aria-label': '开始日期', 'data-test': 'date' },
    });
    const trigger = wrapper.get('[data-test="date"]');
    expect(trigger.attributes('aria-label')).toBe('开始日期');
    expect(trigger.text()).toContain('选择日期');

    await trigger.trigger('click');
    expect(wrapper.get('[data-test="date-picker-title"]').text()).toBe('2026年12月');

    await wrapper.get('[data-date="2026-12-25"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([['2026-12-25']]);
    expect(wrapper.emitted('change')).toEqual([['2026-12-25']]);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it('支持上/下个月与「今天」「清除」', async () => {
    const wrapper = mount(DatePicker, { props: { modelValue: '2026-12-01' } });
    await wrapper.get('button[aria-haspopup="dialog"]').trigger('click');
    await wrapper.get('button[aria-label="下个月"]').trigger('click');
    expect(wrapper.get('[data-test="date-picker-title"]').text()).toBe('2027年1月');

    await wrapper.get('[data-test="date-picker-today"]').trigger('click');
    expect(wrapper.emitted('update:modelValue').at(-1)).toEqual(['2026-12-18']);

    await wrapper.get('button[aria-haspopup="dialog"]').trigger('click');
    await wrapper.get('[data-test="date-picker-clear"]').trigger('click');
    expect(wrapper.emitted('update:modelValue').at(-1)).toEqual(['']);
  });

  it('超出 min / max 的日期不可选', async () => {
    const wrapper = mount(DatePicker, { props: { modelValue: '', min: '2026-12-10', max: '2026-12-20' } });
    await wrapper.get('button[aria-haspopup="dialog"]').trigger('click');
    expect(wrapper.get('[data-date="2026-12-09"]').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[data-date="2026-12-15"]').attributes('disabled')).toBeUndefined();
    expect(wrapper.get('[data-date="2026-12-21"]').attributes('disabled')).toBeDefined();
  });

  it('点击外部和按 Esc 关闭面板', async () => {
    const wrapper = mount(DatePicker, { props: { modelValue: '' }, attachTo: document.body });
    await wrapper.get('button[aria-haspopup="dialog"]').trigger('click');
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    await wrapper.get('[role="dialog"]').trigger('keydown', { key: 'Escape' });
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);

    await wrapper.get('button[aria-haspopup="dialog"]').trigger('click');
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    wrapper.unmount();
  });
});
