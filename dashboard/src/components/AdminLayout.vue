<template>
  <div class="admin-shell flex overflow-hidden font-sans bg-gray-50">
    <!-- Mobile overlay -->
    <div v-if="isMobileMenuOpen" class="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden" aria-hidden="true" @click="closeMobileMenu"></div>

    <!-- Sidebar -->
    <aside :class="[
      'fixed md:static top-0 left-0 z-50 h-full flex flex-col flex-shrink-0 transition-all duration-300 ease-in-out border-r',
      'w-72 max-w-[85vw] md:w-64',
      isMobileMenuOpen ? 'translate-x-0 shadow-2xl md:shadow-none' : '-translate-x-full md:translate-x-0',
      'bg-white text-gray-700 border-gray-200'
    ]">
      <div class="h-16 flex items-center justify-between gap-2 px-4 sm:px-6 border-b bg-gray-50 border-gray-200 shrink-0">
        <div class="flex items-center min-w-0">
          <img src="../assets/logo.svg" class="w-8 h-8 shrink-0" alt="Logo" />
          <span class="ml-2 font-bold tracking-wide text-gray-800 truncate">{{ t('shell.layout.brand') }}</span>
        </div>
        <button @click="closeMobileMenu" :aria-label="t('shell.layout.closeMenu')" class="md:hidden w-8 h-8 shrink-0 flex items-center justify-center rounded-lg transition-colors hover:bg-gray-200">
          <i class="fa-solid fa-xmark text-lg text-gray-600"></i>
        </button>
      </div>

      <nav class="flex-1 mt-4 px-3 space-y-1 overflow-y-auto overscroll-contain">
        <router-link to="/" @click="closeMobileMenu"
          :class="['flex items-center px-3 py-2.5 rounded-lg group transition-colors',
            isActive('/') ? 'bg-blue-50 text-blue-600' : 'text-gray-600 hover:bg-gray-100']">
          <i class="fa-solid fa-chart-simple w-5 mr-3"></i>
          <span class="font-medium">{{ t('shell.nav.stats') }}</span>
        </router-link>
        <router-link to="/comments" @click="closeMobileMenu"
          :class="['flex items-center px-3 py-2.5 rounded-lg group transition-colors',
            isActive('/comments') ? 'bg-blue-50 text-blue-600' : 'text-gray-600 hover:bg-gray-100']">
          <i class="fa-solid fa-table-list w-5 mr-3"></i>
          <span class="font-medium">{{ t('shell.nav.comments') }}</span>
        </router-link>
        <router-link to="/users" @click="closeMobileMenu"
          :class="['flex items-center px-3 py-2.5 rounded-lg group transition-colors',
            isActive('/users') ? 'bg-blue-50 text-blue-600' : 'text-gray-600 hover:bg-gray-100']">
          <i class="fa-solid fa-users w-5 mr-3"></i>
          <span class="font-medium">{{ t('shell.nav.users') }}</span>
        </router-link>
        <router-link to="/verify-records" @click="closeMobileMenu"
          :class="['flex items-center px-3 py-2.5 rounded-lg group transition-colors',
            isActive('/verify-records') ? 'bg-blue-50 text-blue-600' : 'text-gray-600 hover:bg-gray-100']">
          <i class="fa-solid fa-fingerprint w-5 mr-3"></i>
          <span class="font-medium">{{ t('shell.nav.verifyRecords') }}</span>
        </router-link>
        <router-link to="/mails" @click="closeMobileMenu"
          :class="['flex items-center px-3 py-2.5 rounded-lg group transition-colors',
            isActive('/mails') ? 'bg-blue-50 text-blue-600' : 'text-gray-600 hover:bg-gray-100']">
          <i class="fa-solid fa-envelope-open-text w-5 mr-3"></i>
          <span class="font-medium">{{ t('shell.nav.mails') }}</span>
        </router-link>
        <router-link to="/settings" @click="closeMobileMenu"
          :class="['flex items-center px-3 py-2.5 rounded-lg group transition-colors',
            isActive('/settings') ? 'bg-blue-50 text-blue-600' : 'text-gray-600 hover:bg-gray-100']">
          <i class="fa-solid fa-sliders w-5 mr-3"></i>
          <span class="font-medium">{{ t('shell.nav.settings') }}</span>
        </router-link>
      </nav>

      <div class="p-4 border-t text-[10px] uppercase tracking-widest text-center border-gray-200 text-gray-500 shrink-0">
        <VersionBadge class="mb-2" />
        Powered by
        <a
          href="https://github.com/Motues/Momo-Backend"
          target="_blank"
          rel="noopener noreferrer"
          :title="t('shell.layout.viewOnGithub')"
          class="text-gray-600 underline decoration-gray-300 underline-offset-2 transition-colors hover:text-blue-600 hover:decoration-blue-400"
        >Momo-Backend</a>
      </div>
    </aside>

    <!-- Main content -->
    <div class="flex-1 flex flex-col min-w-0">
      <header class="h-16 flex items-center justify-between gap-2 px-3 sm:px-4 md:px-8 shrink-0 border-b bg-white border-gray-200">
        <div class="flex items-center gap-2 md:gap-4 min-w-0 flex-1">
          <button @click="toggleMobileMenu" :aria-expanded="isMobileMenuOpen" :aria-label="t('shell.layout.openMenu')" class="md:hidden w-9 h-9 shrink-0 flex items-center justify-center rounded-lg transition-colors hover:bg-gray-100">
            <i class="fa-solid fa-bars text-xl text-gray-600"></i>
          </button>
          <div class="flex items-center min-w-0">
            <h2 class="text-base md:text-lg font-semibold text-gray-800 truncate">{{ pageTitle }}</h2>
          </div>
          <span class="hidden lg:inline-block max-w-[220px] truncate px-2 py-0.5 text-[10px] rounded font-mono bg-gray-100 text-gray-500">{{ baseUrl }}</span>
        </div>

        <div class="flex items-center gap-1 sm:gap-2 md:gap-4 shrink-0">
          <button @click="toggleLocale" :title="localeToggleTitle" :aria-label="localeToggleTitle"
            :data-locale="locale" data-test="locale-switcher"
            class="h-9 px-2 sm:px-3 flex items-center justify-center gap-1.5 rounded-lg transition-colors hover:bg-gray-100 text-gray-600">
            <i class="fa-solid fa-language text-base" aria-hidden="true"></i>
            <span class="hidden sm:inline text-xs font-medium">{{ localeLabel(locale) }}</span>
          </button>

          <button @click="toggleTheme" :title="themeToggleTitle" :aria-label="themeToggleTitle"
            :data-theme-preference="themePreference" data-test="theme-toggle"
            class="w-9 h-9 flex items-center justify-center rounded-lg transition-colors hover:bg-gray-100 text-gray-600">
            <i :class="['fa-solid', themeIconClass, 'text-base']" aria-hidden="true"></i>
          </button>

          <button @click="$emit('refresh')" class="hidden sm:flex items-center px-3 py-2 rounded-lg transition-colors text-sm hover:bg-gray-100 text-gray-600 hover:text-blue-600">
            <i class="fa-solid fa-arrows-rotate mr-2"></i> {{ t('shell.layout.refreshData') }}
          </button>
          <button @click="$emit('refresh')" class="sm:hidden w-9 h-9 flex items-center justify-center rounded-lg transition-colors hover:bg-gray-100" :title="t('shell.layout.refresh')" :aria-label="t('shell.layout.refreshPage')">
            <i class="fa-solid fa-arrows-rotate text-base text-gray-600"></i>
          </button>

          <button @click="handleLogout" class="px-3 py-1.5 md:px-4 md:py-2 rounded-lg transition-colors text-sm font-medium hover:bg-red-100 bg-red-50 text-red-600">
            <span class="hidden sm:inline">{{ t('shell.layout.logout') }}</span>
            <span class="sm:hidden"><i class="fa-solid fa-right-from-bracket"></i></span>
          </button>
        </div>
      </header>

      <main class="flex-1 overflow-y-auto p-3 sm:p-4 md:p-6 bg-gray-50 min-w-0">
        <slot></slot>
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import request from '../utils/request';
import VersionBadge from './VersionBadge.vue';
import { t, locale, setLocale, nextLocale, localeLabel } from '../i18n';
import {
  THEME_LABELS,
  getNextThemePreference,
  getThemePreference,
  resolveTheme,
  setThemePreference,
} from '../utils/theme';

const route = useRoute();

defineProps(['baseUrl']);
const emit = defineEmits(['logout', 'refresh']);

/**
 * 退出登录：先请求后端吊销 token（失败也不阻塞退出流程），
 * 再交给各页面既有的注销逻辑清理本地状态。
 */
const handleLogout = async () => {
  try {
    await request.post('/admin/logout');
  } catch {
    // 忽略：token 可能已过期或后端不支持该接口
  }
  emit('logout');
};

const isMobileMenuOpen = ref(false);

/* ---------- 主题切换 ---------- */
const currentTheme = ref(
  typeof document !== 'undefined' && document.documentElement?.dataset?.theme
    ? document.documentElement.dataset.theme
    : resolveTheme(getThemePreference()),
);
const themePreference = ref(getThemePreference());
const nextThemePreference = computed(() => getNextThemePreference(themePreference.value));
const themeIconClass = computed(() => {
  if (themePreference.value === 'light') return 'fa-sun';
  if (themePreference.value === 'dark') return 'fa-moon';
  return 'fa-circle-half-stroke';
});
const themeToggleTitle = computed(
  () => t('shell.theme.toggleTitle', {
    current: THEME_LABELS[themePreference.value],
    next: THEME_LABELS[nextThemePreference.value],
  }),
);

const toggleTheme = () => {
  const next = getNextThemePreference(themePreference.value);
  themePreference.value = next;
  currentTheme.value = setThemePreference(next);
};

/* ---------- 语言切换（与登录页共用 i18n/locale 与 localStorage 持久化） ---------- */
const localeToggleTitle = computed(() =>
  t('shell.locale.toggleTitle', {
    current: localeLabel(locale.value),
    next: localeLabel(nextLocale(locale.value)),
  }),
);

const toggleLocale = () => setLocale(nextLocale(locale.value));

const onThemeChange = (event) => {
  const theme = event?.detail?.theme;
  const preference = event?.detail?.preference;
  if (theme === 'light' || theme === 'dark') currentTheme.value = theme;
  if (preference && THEME_LABELS[preference]) themePreference.value = preference;
};

const onKeydown = (event) => {
  if (event.key === 'Escape') closeMobileMenu();
};

onMounted(() => {
  themePreference.value = getThemePreference();
  currentTheme.value =
    document.documentElement?.dataset?.theme || resolveTheme(getThemePreference());
  window.addEventListener('momo-theme-change', onThemeChange);
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('momo-theme-change', onThemeChange);
  window.removeEventListener('keydown', onKeydown);
});

const toggleMobileMenu = () => {
  isMobileMenuOpen.value = !isMobileMenuOpen.value;
};

const closeMobileMenu = () => {
  isMobileMenuOpen.value = false;
};

// 移动端切换页面后自动收起抽屉
watch(() => route.path, closeMobileMenu);

const isActive = (path) => {
  if (path === '/') return route.path === '/';
  if (path === '/comments') return route.path.startsWith('/comments');
  if (path === '/users') return route.path.startsWith('/users');
  if (path === '/settings') return route.path.startsWith('/settings');
  return route.path.startsWith(path);
};

const pageTitle = computed(() => {
  const map = {
    '/': 'shell.nav.stats',
    '/comments': 'shell.pageTitle.comments',
    '/users': 'shell.nav.users',
    '/user-comments': 'shell.pageTitle.userComments',
    '/verify-records': 'shell.nav.verifyRecords',
    '/mails': 'shell.nav.mails',
    '/settings': 'shell.nav.settings',
    '/settings/basic': 'shell.pageTitle.basic',
    '/settings/email': 'shell.pageTitle.email',
    '/settings/security': 'shell.pageTitle.security',
    '/settings/verify': 'shell.pageTitle.verify',
    '/settings/account': 'shell.pageTitle.account',
    '/settings/data': 'shell.pageTitle.data',
    '/settings/emoji': 'shell.pageTitle.emoji',
    '/settings/link': 'shell.pageTitle.link',
    '/settings/avatar': 'shell.pageTitle.avatar',
  };
  const matched = Object.keys(map).find(path => route.path === path);
  return t(matched ? map[matched] : 'shell.layout.brand');
});
</script>
