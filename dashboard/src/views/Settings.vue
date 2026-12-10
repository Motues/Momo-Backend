<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout">
    <div class="max-w-4xl mx-auto">
      <h1 class="text-2xl font-bold text-gray-800 mb-6">系统设置</h1>

      <!-- 全局搜索：按设置项 / 关键词 / 设置键搜索，点结果跳到对应页面并定位到区块 -->
      <div class="relative mb-6" data-test="settings-search-wrap">
        <i class="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"></i>
        <input
          v-model="query"
          type="search"
          data-test="settings-search"
          placeholder="搜索设置项，例如：SMTP、排序、黑名单、登录有效期"
          aria-label="搜索设置项"
          @keydown.enter.prevent="openFirst"
          @keydown.esc="query = ''"
          class="w-full pl-11 pr-11 py-3 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm text-gray-700 placeholder-gray-400"
        />
        <button
          v-if="query"
          type="button"
          data-test="settings-search-clear"
          title="清空搜索"
          aria-label="清空搜索"
          @click="query = ''"
          class="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
        >
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <!-- 有搜索词：展示匹配的区块 -->
      <div v-if="query.trim()" data-test="settings-search-results" class="space-y-3">
        <p class="text-xs text-gray-500" data-test="settings-search-count">
          {{ results.length > 0 ? `找到 ${results.length} 个设置区块` : '未找到匹配的设置项' }}
        </p>
        <button
          v-for="entry in results"
          :key="entry.id"
          type="button"
          data-test="settings-search-result"
          :data-route="entry.route"
          :data-section="entry.id"
          @click="openEntry(entry)"
          class="w-full text-left bg-white rounded-lg shadow-sm border border-gray-200 px-5 py-4 hover:shadow-md hover:border-blue-200 transition-all group"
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
          没有匹配的设置项，试试「SMTP」「排序」「黑名单」「登录有效期」等关键词。
        </div>
      </div>

      <!-- 无搜索词：沿用入口卡片 -->
      <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <!-- 1. 基本设置 -->
        <router-link to="/settings/basic" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-blue-200 transition-all group">
          <div class="w-14 h-14 bg-blue-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-blue-100 transition-colors">
            <i class="fa-solid fa-globe text-blue-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">基本设置</h2>
          <p class="text-sm text-gray-500">站点名称与 API 地址、管理员邮箱、管理员评论密钥、评论审核（含邮箱验证）、博主标识、占位符</p>
        </router-link>

        <!-- 2. 账户安全 -->
        <router-link to="/settings/account" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-amber-200 transition-all group">
          <div class="w-14 h-14 bg-amber-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-amber-100 transition-colors">
            <i class="fa-solid fa-user-lock text-amber-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">账户安全</h2>
          <p class="text-sm text-gray-500">修改管理员用户名和密码</p>
        </router-link>

        <!-- 3. 邮件通知 -->
        <router-link to="/settings/email" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-teal-200 transition-all group">
          <div class="w-14 h-14 bg-teal-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-teal-100 transition-colors">
            <i class="fa-solid fa-envelope text-teal-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">邮件通知</h2>
          <p class="text-sm text-gray-500">配置 SMTP 服务器和编辑邮件通知模板</p>
        </router-link>

        <!-- 4. 访问控制 -->
        <router-link to="/settings/security" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-red-200 transition-all group">
          <div class="w-14 h-14 bg-red-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-red-100 transition-colors">
            <i class="fa-solid fa-shield-halved text-red-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">访问控制</h2>
          <p class="text-sm text-gray-500">管理来源白名单、IP / 邮箱黑名单与真实 IP 识别</p>
        </router-link>

        <!-- 5. 链接安全 -->
        <router-link to="/settings/link" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-sky-200 transition-all group">
          <div class="w-14 h-14 bg-sky-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-sky-100 transition-colors">
            <i class="fa-solid fa-link text-sky-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">链接安全</h2>
          <p class="text-sm text-gray-500">管理休眠链接提示与历史链接同步（评论者邮件确认后才改写）</p>
        </router-link>

        <!-- 6. 人机验证 -->
        <router-link to="/settings/verify" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-indigo-200 transition-all group">
          <div class="w-14 h-14 bg-indigo-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-indigo-100 transition-colors">
            <i class="fa-solid fa-robot text-indigo-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">人机验证</h2>
          <p class="text-sm text-gray-500">管理工作量证明、环境质询、来源域名绑定与认证记录保留</p>
        </router-link>

        <!-- 7. 表情设置 -->
        <router-link to="/settings/emoji" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-violet-200 transition-all group">
          <div class="w-14 h-14 bg-violet-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-violet-100 transition-colors">
            <i class="fa-solid fa-face-smile text-violet-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">表情设置</h2>
          <p class="text-sm text-gray-500">启用或关闭表情按钮，配置 OwO 格式的表情来源地址</p>
        </router-link>

        <!-- 8. 头像设置 -->
        <router-link to="/settings/avatar" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-rose-200 transition-all group">
          <div class="w-14 h-14 bg-rose-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-rose-100 transition-colors">
            <i class="fa-solid fa-user-circle text-rose-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">头像设置</h2>
          <p class="text-sm text-gray-500">选择评论头像来源（内置源 / Gravatar / Cravatar / QQ / 自定义地址模板）</p>
        </router-link>

        <!-- 9. 数据管理（固定最后） -->
        <router-link to="/settings/data" data-test="settings-card"
          class="block bg-white rounded-lg shadow-sm border border-gray-200 p-8 hover:shadow-md hover:border-emerald-200 transition-all group">
          <div class="w-14 h-14 bg-emerald-50 rounded-lg flex items-center justify-center mb-4 group-hover:bg-emerald-100 transition-colors">
            <i class="fa-solid fa-database text-emerald-500 text-2xl"></i>
          </div>
          <h2 class="text-lg font-semibold text-gray-800 mb-2">数据管理</h2>
          <p class="text-sm text-gray-500">导入导出评论数据与系统设置（JSON 格式）</p>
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
