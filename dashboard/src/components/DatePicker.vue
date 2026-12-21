<template>
  <div ref="rootRef" class="relative inline-block" :class="attrs.class">
    <!-- 触发器：外观与站内 input 一致，不使用浏览器原生日期控件 -->
    <button
      type="button"
      v-bind="triggerAttrs"
      :aria-expanded="isOpen"
      aria-haspopup="dialog"
      :disabled="disabled"
      :class="[
        'w-full h-[38px] inline-flex items-center justify-between gap-2 px-3 text-sm border rounded-lg bg-white text-left transition-colors',
        'border-gray-200 text-gray-700 hover:border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
      ]"
      @click="toggle"
      @keydown.esc.stop="close"
    >
      <span :class="modelValue ? 'tabular-nums' : 'text-gray-400'">{{ modelValue || placeholder }}</span>
      <i class="fa-solid fa-calendar-days text-[11px] text-gray-400 shrink-0"></i>
    </button>

    <Transition name="date-picker">
      <div
        v-if="isOpen"
        role="dialog"
        :aria-label="t('common.datePicker.selectDate')"
        class="absolute left-0 top-full z-50 mt-1 w-64 rounded-lg border border-gray-200 bg-white p-3 shadow-lg"
        @keydown.esc.stop="close"
      >
        <div class="flex items-center justify-between gap-1 mb-2">
          <button type="button" :aria-label="t('common.datePicker.prevMonth')"
            class="w-7 h-7 flex items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 transition-colors"
            @click="shiftMonth(-1)">
            <i class="fa-solid fa-chevron-left text-[10px]"></i>
          </button>
          <div class="flex items-center gap-1 text-sm font-semibold text-gray-700 tabular-nums">
            <button type="button" :aria-label="t('common.datePicker.prevYear')" class="px-1 text-gray-400 hover:text-gray-700" @click="shiftYear(-1)">&laquo;</button>
            <span data-test="date-picker-title">{{ t('common.datePicker.monthTitle', { year: viewYear, month: viewMonth + 1 }) }}</span>
            <button type="button" :aria-label="t('common.datePicker.nextYear')" class="px-1 text-gray-400 hover:text-gray-700" @click="shiftYear(1)">&raquo;</button>
          </div>
          <button type="button" :aria-label="t('common.datePicker.nextMonth')"
            class="w-7 h-7 flex items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 transition-colors"
            @click="shiftMonth(1)">
            <i class="fa-solid fa-chevron-right text-[10px]"></i>
          </button>
        </div>

        <div class="grid grid-cols-7 gap-0.5 mb-1 text-center text-[10px] text-gray-400">
          <span v-for="weekday in weekdays" :key="weekday" class="py-1">{{ weekday }}</span>
        </div>

        <div class="grid grid-cols-7 gap-0.5">
          <button
            v-for="cell in cells"
            :key="cell.date"
            type="button"
            :data-date="cell.date"
            :aria-label="cell.date"
            :aria-pressed="cell.date === modelValue"
            :disabled="cell.disabled"
            :class="[
              'h-8 rounded-md text-xs tabular-nums transition-colors',
              cell.date === modelValue
                ? 'bg-blue-600 text-white font-semibold hover:bg-blue-700'
                : 'hover:bg-gray-100',
              cell.outside ? (cell.date === modelValue ? '' : 'text-gray-300') : 'text-gray-700',
              cell.today && cell.date !== modelValue ? 'ring-1 ring-inset ring-blue-300 text-blue-600 font-medium' : '',
              cell.disabled ? 'opacity-30 cursor-not-allowed hover:bg-transparent' : '',
            ]"
            @click="choose(cell)"
          >
            {{ cell.day }}
          </button>
        </div>

        <div class="mt-2 pt-2 border-t border-gray-100 flex items-center justify-between">
          <button type="button" data-test="date-picker-today"
            class="px-2 py-1 text-xs text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
            @click="chooseToday">{{ t('common.datePicker.today') }}</button>
          <button v-if="clearable" type="button" data-test="date-picker-clear"
            class="px-2 py-1 text-xs text-gray-500 hover:bg-gray-100 rounded-md transition-colors"
            @click="clear">{{ t('common.datePicker.clear') }}</button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
/**
 * 自研日期选择器（替代浏览器原生 <input type="date">）。
 *
 * 原生日期控件的弹出面板由系统绘制，无法跟随站内深浅主题，也容易叠加浏览器默认焦点框。
 * 这里用 button + 绝对定位日历面板自绘，只读写 YYYY-MM-DD 字符串。
 */
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, watch } from 'vue';
import { t } from '../i18n';

defineOptions({ inheritAttrs: false });

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: () => t('common.datePicker.selectDate') },
  min: { type: String, default: '' },
  max: { type: String, default: '' },
  clearable: { type: Boolean, default: true },
  disabled: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'change']);
const attrs = useAttrs();
const triggerAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const weekdays = computed(() => [
  t('common.datePicker.weekday.mon'),
  t('common.datePicker.weekday.tue'),
  t('common.datePicker.weekday.wed'),
  t('common.datePicker.weekday.thu'),
  t('common.datePicker.weekday.fri'),
  t('common.datePicker.weekday.sat'),
  t('common.datePicker.weekday.sun'),
]);

const pad = (n) => String(n).padStart(2, '0');
const formatDate = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
const parseDate = (value) => {
  if (!DATE_RE.test(String(value || ''))) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return { year, month: month - 1, day };
};
const todayString = () => {
  const now = new Date();
  return formatDate(now.getFullYear(), now.getMonth(), now.getDate());
};

const rootRef = ref(null);
const isOpen = ref(false);
const viewYear = ref(new Date().getFullYear());
const viewMonth = ref(new Date().getMonth());
const today = ref(todayString());

const syncView = () => {
  const parsed = parseDate(props.modelValue);
  const now = new Date();
  viewYear.value = parsed ? parsed.year : now.getFullYear();
  viewMonth.value = parsed ? parsed.month : now.getMonth();
  today.value = todayString();
};

const open = () => {
  if (props.disabled) return;
  syncView();
  isOpen.value = true;
};

const close = () => {
  isOpen.value = false;
};

const toggle = () => (isOpen.value ? close() : open());

const inRange = (value) => {
  if (props.min && value < props.min) return false;
  if (props.max && value > props.max) return false;
  return true;
};

const cells = computed(() => {
  const first = new Date(viewYear.value, viewMonth.value, 1);
  const offset = (first.getDay() + 6) % 7; // 周一为一周第一天
  const start = new Date(viewYear.value, viewMonth.value, 1 - offset);
  const result = [];
  for (let i = 0; i < 42; i++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const dateString = formatDate(date.getFullYear(), date.getMonth(), date.getDate());
    result.push({
      date: dateString,
      day: date.getDate(),
      outside: date.getMonth() !== viewMonth.value || date.getFullYear() !== viewYear.value,
      today: dateString === today.value,
      disabled: !inRange(dateString),
    });
  }
  return result;
});

const commit = (value) => {
  if (value === props.modelValue) {
    close();
    return;
  }
  emit('update:modelValue', value);
  emit('change', value);
  close();
};

const choose = (cell) => {
  if (cell.disabled) return;
  commit(cell.date);
};

const chooseToday = () => {
  const value = todayString();
  if (!inRange(value)) return;
  viewYear.value = Number(value.slice(0, 4));
  viewMonth.value = Number(value.slice(5, 7)) - 1;
  commit(value);
};

const clear = () => commit('');

const shiftMonth = (delta) => {
  const next = new Date(viewYear.value, viewMonth.value + delta, 1);
  viewYear.value = next.getFullYear();
  viewMonth.value = next.getMonth();
};

const shiftYear = (delta) => {
  viewYear.value += delta;
};

const onDocumentPointerDown = (event) => {
  if (!isOpen.value) return;
  if (rootRef.value && !rootRef.value.contains(event.target)) close();
};

watch(
  () => props.disabled,
  (value) => {
    if (value) close();
  },
);

watch(
  () => props.modelValue,
  () => {
    if (isOpen.value) syncView();
  },
);

onMounted(() => document.addEventListener('mousedown', onDocumentPointerDown));
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocumentPointerDown));
</script>

<style scoped>
.date-picker-enter-active,
.date-picker-leave-active {
  transition: opacity 0.12s ease, transform 0.12s ease;
}
.date-picker-enter-from,
.date-picker-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
