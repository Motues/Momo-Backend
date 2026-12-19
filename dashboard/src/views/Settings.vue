<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout">
    <div class="max-w-4xl mx-auto">
      <h1 class="text-xl sm:text-2xl font-bold text-gray-800 mb-4 sm:mb-6">{{ t('settings.title') }}</h1>

      <!-- 全局搜索：按设置项 / 关键词 / 设置键搜索，点结果跳到对应页面并定位到区块 -->
      <div class="relative mb-6" data-test="settings-search-wrap">
        <i class="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
        <input
          v-model="query"
          type="search"
          data-test="settings-search"
          :placeholder="t('settings.search.placeholder')"
          :aria-label="t('settings.search.ariaLabel')"
          @keydown.enter.prevent="openFirst"
          @keydown.esc="query = ''"
          class="w-full pl-11 pr-11 py-3 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-gray-700 placeholder-gray-400"
        />
        <button
          v-if="query"
          type="button"
          data-test="settings-search-clear"
          :title="t('settings.search.clear')"
          :aria-label="t('settings.search.clear')"
          @click="query = ''"
          class="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
        >
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <!-- 有搜索词：展示匹配的区块 -->
      <div v-if="query.trim()" data-test="settings-search-results" class="space-y-3">
        <p class="text-xs text-gray-500" data-test="settings-search-count">
          {{ results.length > 0 ? t('settings.search.found', { count: results.length }) : t('settings.search.notFound') }}
        </p>
        <button
          v-for="entry in results"
          :key="entry.id"
          type="button"
          data-test="settings-search-result"
          :data-route="entry.route"
          :data-section="entry.id"
          @click="openEntry(entry)"
          class="w-full text-left bg-white rounded-lg shadow-sm border border-gray-200 px-4 sm:px-5 py-4 hover:shadow-md hover:border-blue-200 transition-all group"
        >
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 shrink-0 rounded-lg bg-blue-50 text-blue-500 flex items-center justify-center group-hover:bg-blue-100 transition-colors">
              <i class="fa-solid fa-arrow-right"></i>
            </div>
            <div class="min-w-0">
              <p class="text-sm font-semibold text-gray-800 truncate">{{ entry.title }}</p>
              <p class="text-xs text-gray-500 truncate">{{ settingsPageTitle(entry.route) }}</p>
            </div>
          </div>
        </button>
        <div v-if="results.length === 0" data-test="settings-search-empty"
          class="bg-white rounded-lg border border-gray-200 p-8 text-center text-sm text-gray-500">
          {{ t('settings.search.emptyHint') }}
        </div>
      </div>

      <!-- 无搜索词：沿用入口卡片 -->
      <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        <!-- 1. 基本设置 -->
        <router-link to="/settings/basic" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-blue-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-blue-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-blue-100 transition-colors">
            <i class="fa-solid fa-globe text-blue-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.basic') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.basic.desc') }}</p>
        </router-link>

        <!-- 2. 账户安全 -->
        <router-link to="/settings/account" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-amber-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-amber-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-amber-100 transition-colors">
            <i class="fa-solid fa-user-lock text-amber-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.account') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.account.desc') }}</p>
        </router-link>

        <!-- 3. 通知设置 -->
        <router-link to="/settings/email" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-teal-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-teal-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-teal-100 transition-colors">
            <i class="fa-solid fa-envelope text-teal-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.email') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.email.desc') }}</p>
        </router-link>

        <!-- 4. 访问控制 -->
        <router-link to="/settings/security" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-red-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-red-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-red-100 transition-colors">
            <i class="fa-solid fa-shield-halved text-red-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.security') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.security.desc') }}</p>
        </router-link>

        <!-- 5. 链接安全 -->
        <router-link to="/settings/link" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-sky-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-sky-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-sky-100 transition-colors">
            <i class="fa-solid fa-link text-sky-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.link') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.link.desc') }}</p>
        </router-link>

        <!-- 6. 人机验证 -->
        <router-link to="/settings/verify" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-indigo-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-indigo-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-indigo-100 transition-colors">
            <i class="fa-solid fa-robot text-indigo-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.verify') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.verify.desc') }}</p>
        </router-link>

        <!-- 7. 表情设置 -->
        <router-link to="/settings/emoji" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-violet-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-violet-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-violet-100 transition-colors">
            <i class="fa-solid fa-face-smile text-violet-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.emoji') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.emoji.desc') }}</p>
        </router-link>

        <!-- 8. 头像设置 -->
        <router-link to="/settings/avatar" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-rose-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-rose-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-rose-100 transition-colors">
            <i class="fa-solid fa-user-circle text-rose-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.avatar') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.avatar.desc') }}</p>
        </router-link>

        <!-- 9. 数据管理（固定最后） -->
        <router-link to="/settings/data" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-5 sm:p-8 hover:shadow-md hover:border-emerald-200 transition-all group">
          <div class="w-12 h-12 sm:w-14 sm:h-14 bg-emerald-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-emerald-100 transition-colors">
            <i class="fa-solid fa-database text-emerald-500 text-xl sm:text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">{{ t('settings.page.data') }}</h2>
          <p class="text-sm text-gray-500">{{ t('settings.card.data.desc') }}</p>
        </router-link>
      </div>
    </div>
  </AdminLayout>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import AdminLayout from '../components/AdminLayout.vue'
import { searchSettings, settingsPageTitle } from '../utils/settingsCatalog'
import { t } from '../i18n'

const router = useRouter()
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin)

const query = ref('')
const results = computed(() => searchSettings(query.value))

/** 跳到设置子页并定位到区块（滚动与高亮由 router 的 scrollBehavior 完成） */
const openEntry = (entry) => {
  query.value = ''
  router.push({ path: entry.route, hash: `#${entry.id}` })
}

/** 回车打开第一条结果 */
const openFirst = () => {
  if (results.value.length > 0) openEntry(results.value[0])
}

const logout = () => {
  localStorage.removeItem('token')
  router.push('/login')
}
</script>
