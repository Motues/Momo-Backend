<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout" @refresh="loadSettings">
    <div class="max-w-4xl mx-auto space-y-5 sm:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <router-link to="/settings"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-500 transition-colors">
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-800">{{ t('settings.page.basic') }}</h1>
        </div>
        <div class="flex items-center gap-3">
          <span v-if="saved" class="text-sm text-green-600 font-medium">{{ t('settings.common.saved') }}</span>
          <button @click="saveSettings" :disabled="loading"
            class="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors text-sm font-medium shrink-0">
            {{ loading ? t('settings.common.saving') : t('settings.common.saveSettings') }}
          </button>
        </div>
      </div>

      <!-- 站点设置 -->
      <section id="setting-site-info" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-globe text-blue-500"></i> {{ t('settings.catalog.siteInfo.title') }}
        </h2>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.site.name') }}</label>
            <input v-model="form.site_name" type="text"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
          </div>
          <div class="md:col-span-2">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.site.baseUrl') }}</label>
            <input v-model="form.verify_base_url" type="url" placeholder="https://api.example.com"
              data-test="verify-base-url"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
            <p class="text-xs text-gray-400 mt-1">
              {{ t('settings.basic.site.baseUrlHint') }}
              <strong>{{ t('settings.basic.site.baseUrlRequired') }}</strong>{{ t('settings.basic.site.baseUrlSuffix') }}<code class="bg-gray-100 px-1 rounded">/api</code>{{ t('settings.basic.site.baseUrlTail') }}
            </p>
          </div>
        </div>

        <!-- 管理员邮箱列表 -->
        <div class="mt-5 pt-5 border-t border-gray-100">
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.emails.label') }}</label>
          <p class="text-xs text-gray-400 mb-2">
            {{ t('settings.basic.emails.description', { max: ADMIN_EMAIL_MAX }) }}
          </p>
          <div class="flex flex-wrap gap-2 mb-2 min-h-[28px]" data-test="admin-email-list">
            <span v-for="(email, index) in adminEmails" :key="email"
              class="inline-flex items-center gap-1 max-w-full px-3 py-1 bg-blue-50 border border-blue-200 text-blue-700 rounded-full text-sm break-all">
              {{ email }}
              <button @click="removeAdminEmail(index)" :aria-label="t('settings.basic.emails.removeAria', { email })" :title="t('settings.common.remove')"
                class="hover:text-red-500 transition-colors leading-none"
                data-test="admin-email-remove">
                <i class="fa-solid fa-xmark"></i>
              </button>
            </span>
            <span v-if="adminEmails.length === 0" class="text-xs text-gray-400 leading-[28px]">{{ t('settings.basic.emails.empty') }}</span>
          </div>
          <div class="flex gap-2">
            <input v-model="newEmail" type="email" :placeholder="t('settings.basic.emails.inputPlaceholder')" @keydown.enter.prevent="addEmail"
              :aria-label="t('settings.basic.emails.label')" :aria-invalid="emailInputError ? 'true' : 'false'"
              :aria-describedby="emailInputError ? 'admin-email-error' : undefined"
              class="flex-1 min-w-0 md:max-w-md px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
              data-test="admin-email-input" />
            <button @click="addEmail" :disabled="!newEmail.trim()"
              class="px-4 py-2 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors text-sm font-medium whitespace-nowrap"
              data-test="admin-email-add">
              {{ t('settings.basic.emails.add') }}
            </button>
          </div>
          <p v-if="emailInputError" id="admin-email-error" role="alert" class="mt-1 text-xs text-red-500" data-test="admin-email-error">{{ emailInputError }}</p>
          <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.emails.addHint') }}</p>

          <!-- 通知邮箱 -->
          <div class="mt-4">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.emails.notifyLabel') }}</label>
            <SelectMenu v-model="notifyEmail" class="w-full md:max-w-md" :options="notifyOptions"
              :disabled="adminEmails.length === 0" :placeholder="t('settings.basic.emails.notifyPlaceholder')" :title="t('settings.basic.emails.notifyTitle')"
              data-test="notify-email" />
            <p class="text-xs text-gray-400 mt-1" data-test="notify-hint">
              <template v-if="adminEmails.length === 0">{{ t('settings.basic.emails.notifyEmptyHint') }}</template>
              <template v-else>{{ t('settings.basic.emails.notifyHint') }}</template>
            </p>
          </div>
        </div>
      </section>

      <!-- 评论审核 -->
      <section id="setting-review" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-check-double text-blue-500"></i> {{ t('settings.catalog.review.title') }}
        </h2>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.review.autoApprove') }}</p>
            <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.review.autoApproveHint') }}</p>
          </div>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="form.comment_auto_approve" class="sr-only peer" true-value="true" false-value="false">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ form.comment_auto_approve === 'true' ? t('settings.common.on') : t('settings.common.off') }}
            </span>
          </label>
        </div>
        <p class="text-xs text-amber-600 mt-3 flex items-center gap-1">
          <i class="fa-solid fa-triangle-exclamation"></i>
          {{ t('settings.basic.review.autoApproveWarn') }}
        </p>

        <!-- 邮箱验证（原「邮件通知 → 邮箱验证」）：和审核开关一样常用，放在自动化规则之前 -->
        <div class="mt-5 pt-5 border-t border-gray-100">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.review.emailVerify') }}</p>
              <p class="text-xs text-gray-400 mt-1">
                {{ t('settings.basic.review.emailVerifyHint') }}
              </p>
            </div>
            <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
              <input type="checkbox" v-model="form.email_verify_enabled" :disabled="emailVerifyLocked"
                class="sr-only peer" true-value="true" false-value="false"
                data-test="email-verify-enabled">
              <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"
                :class="emailVerifyLocked ? 'opacity-50 cursor-not-allowed' : ''"></div>
              <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
                {{ form.email_verify_enabled === 'true' ? t('settings.common.enabled') : t('settings.common.disabled') }}
              </span>
            </label>
          </div>
          <p v-if="!normalizedBaseUrl" class="mt-3 text-xs text-amber-600 flex items-center gap-1" data-test="email-verify-no-base-url">
            <i class="fa-solid fa-triangle-exclamation"></i>
            {{ t('settings.basic.review.emailVerifyNoBaseUrl') }}
          </p>
          <p v-else class="mt-3 text-xs text-gray-400">
            {{ t('settings.basic.review.emailVerifyBaseUrlHint') }}
          </p>
        </div>

        <!-- 审核自动化（垃圾规则） -->
        <div v-if="form.comment_auto_approve === 'true'" class="mt-5 pt-5 border-t border-gray-100 space-y-5">
          <div>
            <p class="text-sm font-medium text-gray-700 flex items-center gap-2">
              <i class="fa-solid fa-filter text-blue-500"></i> {{ t('settings.basic.review.automationTitle') }}
            </p>
            <p class="text-xs text-gray-400 mt-1">
              {{ t('settings.basic.review.automationIntro') }}
              <strong>{{ t('settings.basic.review.automationStrong') }}</strong>{{ t('settings.basic.review.automationTail') }}
            </p>
          </div>

          <!-- 敏感关键词 -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.review.keywordsLabel') }}</label>
            <div class="flex flex-wrap gap-2 mb-2 min-h-[28px]">
              <span v-for="(word, index) in spamKeywords" :key="index"
                class="inline-flex items-center gap-1 max-w-full px-3 py-1 bg-blue-50 border border-blue-200 text-blue-700 rounded-full text-sm break-all">
                {{ word }}
                <button @click="removeKeyword(index)" :aria-label="t('settings.basic.review.keywordsRemoveAria', { word })" :title="t('settings.common.remove')" class="hover:text-red-500 transition-colors leading-none">
                  <i class="fa-solid fa-xmark"></i>
                </button>
              </span>
              <span v-if="spamKeywords.length === 0" class="text-xs text-gray-400 leading-[28px]">{{ t('settings.basic.review.keywordsEmpty') }}</span>
            </div>
            <div class="flex gap-2">
              <input v-model="newKeyword" type="text" :placeholder="t('settings.basic.review.keywordsPlaceholder')" @keydown.enter.prevent="addKeyword"
                class="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
              <button @click="addKeyword" :disabled="!newKeyword.trim()"
                class="px-4 py-2 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors text-sm font-medium whitespace-nowrap">
                {{ t('settings.common.add') }}
              </button>
            </div>
            <p class="text-xs text-gray-400 mt-1">
              {{ t('settings.basic.review.keywordsHint') }}
            </p>
          </div>

          <!-- 链接数 / 长度 / 重复 -->
          <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.review.maxLinksLabel') }}</label>
              <input v-model.number="form.comment_spam_max_links" type="number" min="0" max="50" step="1"
                :placeholder="t('settings.basic.review.maxLinksPlaceholder')"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
              <p class="text-xs text-gray-400 mt-1">
                {{ t('settings.basic.review.maxLinksHint') }}
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.review.minLengthLabel') }}</label>
              <input v-model.number="form.comment_spam_min_length" type="number" min="0" max="2000" step="1"
                :placeholder="t('settings.basic.review.minLengthPlaceholder')"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
              <p class="text-xs text-gray-400 mt-1">
                {{ t('settings.basic.review.minLengthHint') }}
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.review.duplicateWindowLabel') }}</label>
              <input v-model.number="form.comment_spam_duplicate_window" type="number" min="0" max="10080" step="1"
                :placeholder="t('settings.basic.review.duplicateWindowPlaceholder')"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
              <p class="text-xs text-gray-400 mt-1">
                {{ t('settings.basic.review.duplicateWindowHint') }}
              </p>
            </div>
          </div>
        </div>

      </section>

      <!-- 评论排序 -->
      <section id="setting-sort" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-arrow-down-wide-short text-blue-500"></i> {{ t('settings.catalog.sort.title') }}
        </h2>
        <div class="space-y-5">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.sort.defaultLabel') }}</label>
            <SelectMenu v-model="form.comment_sort_order" class="w-full" accent="blue" :title="t('settings.basic.sort.defaultTitle')"
              :options="commentSortOptions" data-test="comment-sort-order" />
            <p class="text-xs text-gray-400 mt-1">
              {{ t('settings.basic.sort.defaultHint') }}
            </p>
          </div>
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.sort.switchable') }}</p>
              <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.sort.switchableHint') }}</p>
            </div>
            <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
              <input type="checkbox" v-model="form.comment_sort_switchable" class="sr-only peer"
                true-value="true" false-value="false" data-test="comment-sort-switchable">
              <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700" data-test="comment-sort-switchable-state">
                {{ form.comment_sort_switchable === 'false' ? t('settings.common.off') : t('settings.common.on') }}
              </span>
            </label>
          </div>
          <div>
            <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.sort.optionsLabel') }}</p>
            <p class="text-xs text-gray-400 mt-1">
              {{ t('settings.basic.sort.optionsHint') }}
            </p>
            <div class="flex flex-wrap items-center gap-5 mt-3">
              <label v-for="option in SORT_OPTION_CHOICES" :key="option.value"
                class="inline-flex items-center gap-2 text-sm"
                :class="option.value === 'hottest' && form.comment_likes_enabled !== 'true'
                  ? 'text-gray-400 cursor-not-allowed'
                  : 'text-gray-700 cursor-pointer'">
                <input type="checkbox" :value="option.value" v-model="enabledSorts"
                  :disabled="option.value === 'hottest' && form.comment_likes_enabled !== 'true'"
                  :data-test="`comment-sort-option-${option.value}`"
                  class="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50" />
                {{ option.label }}
              </label>
            </div>
            <p v-if="form.comment_likes_enabled !== 'true'" class="text-xs text-gray-400 mt-2" data-test="comment-sort-hottest-hint">
              {{ t('settings.basic.sort.hottestHint') }}
            </p>
          </div>
        </div>
      </section>

      <!-- 点赞与标记 -->
      <section id="setting-likes" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-heart text-blue-500"></i> {{ t('settings.catalog.likes.title') }}
        </h2>
        <div class="space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.likes.enabled') }}</p>
              <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.likes.hint') }}</p>
            </div>
            <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
              <input type="checkbox" v-model="form.comment_likes_enabled" class="sr-only peer"
                true-value="true" false-value="false" data-test="comment-likes-enabled">
              <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700" data-test="comment-likes-state">
                {{ form.comment_likes_enabled === 'true' ? t('settings.common.on') : t('settings.common.off') }}
              </span>
            </label>
          </div>
          <div class="pt-4 border-t border-gray-100 space-y-5">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.lifecycle.pin') }}</p>
                <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.lifecycle.pinHint') }}</p>
              </div>
              <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
                <input type="checkbox" v-model="form.comment_pin_enabled" class="sr-only peer"
                  true-value="true" false-value="false" data-test="comment-pin-enabled">
                <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">{{ form.comment_pin_enabled === 'true' ? t('settings.common.on') : t('settings.common.off') }}</span>
              </label>
            </div>
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.lifecycle.featured') }}</p>
                <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.lifecycle.featuredHint') }}</p>
              </div>
              <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
                <input type="checkbox" v-model="form.comment_featured_enabled" class="sr-only peer"
                  true-value="true" false-value="false" data-test="comment-featured-enabled">
                <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">{{ form.comment_featured_enabled === 'true' ? t('settings.common.on') : t('settings.common.off') }}</span>
              </label>
            </div>
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.lifecycle.bloggerLike') }}</p>
                <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.lifecycle.bloggerLikeHint') }}</p>
              </div>
              <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
                <input type="checkbox" v-model="form.blogger_like_enabled" class="sr-only peer"
                  true-value="true" false-value="false" data-test="blogger-like-enabled">
                <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">{{ form.blogger_like_enabled === 'true' ? t('settings.common.on') : t('settings.common.off') }}</span>
              </label>
            </div>
          </div>
        </div>
      </section>

      <!-- 关闭评论 -->
      <section id="setting-closed-posts" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-lock text-blue-500"></i> {{ t('settings.catalog.closedPosts.title') }}
        </h2>
        <div class="space-y-5">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.lifecycle.closeAfterDays') }}</label>
            <input v-model.number="form.comment_close_after_days" type="number" min="0" max="3650" step="1"
              data-test="comment-close-after-days"
              class="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.lifecycle.closeAfterDaysHint') }}</p>
          </div>
          <div class="pt-4 border-t border-gray-100">
            <p class="text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.closedPosts.label') }}</p>
            <p class="text-sm text-gray-500 mb-4">{{ t('settings.basic.closedPosts.hint') }}</p>
            <div class="flex flex-wrap gap-2">
              <input v-model="newClosedPostSlug" type="text" @keydown.enter.prevent="addClosedPost"
                :placeholder="t('settings.basic.closedPosts.placeholder')"
                :aria-label="t('settings.basic.closedPosts.placeholder')"
                data-test="closed-post-input"
                class="flex-1 min-w-0 md:max-w-md px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
              <button type="button" @click="addClosedPost" :disabled="!newClosedPostSlug.trim() || closedPostSubmitting"
                data-test="closed-post-add"
                class="px-4 py-2 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors text-sm font-medium whitespace-nowrap">
                {{ t('settings.basic.closedPosts.add') }}
              </button>
            </div>
            <p v-if="closedPostError" role="alert" class="mt-1 text-xs text-red-500" data-test="closed-post-error">{{ closedPostError }}</p>
            <div class="mt-3 flex flex-wrap gap-2" data-test="closed-post-list">
              <span v-for="post in closedPosts" :key="post.postSlug"
                class="inline-flex items-center gap-1 max-w-full px-3 py-1 bg-blue-50 border border-blue-200 text-blue-700 rounded-full text-sm break-all">
                {{ post.postSlug }}
                <button type="button" @click="removeClosedPost(post.postSlug)"
                  :aria-label="t('settings.basic.closedPosts.removeAria', { slug: post.postSlug })"
                  :title="t('settings.common.remove')" data-test="closed-post-remove"
                  class="hover:text-red-500 transition-colors leading-none">
                  <i class="fa-solid fa-xmark"></i>
                </button>
              </span>
              <span v-if="closedPosts.length === 0" class="text-xs text-gray-400 leading-[28px]" data-test="closed-post-empty">
                {{ t('settings.basic.closedPosts.empty') }}
              </span>
            </div>
          </div>
        </div>
      </section>

      <!-- 博主标识 -->
      <section id="setting-blogger-badge" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-crown text-blue-500"></i> {{ t('settings.catalog.bloggerBadge.title') }}
        </h2>
        <div class="space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.badge.enabled') }}</p>
              <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.badge.hint') }}</p>
            </div>
            <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
              <input type="checkbox" v-model="form.blogger_badge_enabled" class="sr-only peer" true-value="true" false-value="false">
              <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
                {{ form.blogger_badge_enabled === 'true' ? t('settings.common.enabled') : t('settings.common.disabled') }}
              </span>
            </label>
          </div>
          <div v-if="form.blogger_badge_enabled === 'true'">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.badge.textLabel') }}</label>
            <input v-model="form.blogger_badge_text" type="text" :placeholder="t('settings.basic.badge.textPlaceholder')"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.badge.textHint') }}</p>
          </div>
        </div>
      </section>

      <!-- 管理员评论密钥（配置属于后端 security 组，展示在这里） -->
      <section id="setting-admin-key" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-lock text-blue-500"></i> {{ t('settings.catalog.adminKey.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">
          {{ t('settings.basic.adminKey.description') }}
        </p>
        <div class="space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-gray-700">{{ t('settings.basic.adminKey.enabled') }}</p>
              <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.adminKey.enabledHint') }}</p>
            </div>
            <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
              <input type="checkbox" v-model="adminCommentKeyEnabled" class="sr-only peer"
                data-test="admin-comment-key-enabled">
              <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
                {{ adminCommentKeyEnabled ? t('settings.common.enabled') : t('settings.common.disabled') }}
              </span>
            </label>
          </div>
          <div v-if="adminCommentKeyEnabled">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.adminKey.label') }}</label>
            <input v-model="adminCommentKey" type="password" :placeholder="t('settings.basic.adminKey.placeholder')"
              data-test="admin-comment-key"
              class="w-full max-w-md px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settings.basic.adminKey.inputHint') }}</p>
          </div>
        </div>
      </section>

      <!-- 自定义占位符 -->
      <section id="setting-placeholders" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-pen-to-square text-blue-500"></i> {{ t('settings.catalog.placeholders.title') }}
        </h2>
        <p class="text-xs text-gray-400 mb-4">{{ t('settings.basic.placeholders.hint') }}</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-5">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.placeholders.name') }}</label>
            <input v-model="form.placeholder_name" type="text" :placeholder="t('settings.basic.placeholders.namePlaceholder')"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.placeholders.email') }}</label>
            <input v-model="form.placeholder_email" type="text" :placeholder="t('settings.basic.placeholders.emailPlaceholder')"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.placeholders.url') }}</label>
            <input v-model="form.placeholder_url" type="text" :placeholder="t('settings.basic.placeholders.urlPlaceholder')"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
          </div>
        </div>
        <div class="mt-3">
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.basic.placeholders.content') }}</label>
          <input v-model="form.placeholder_content" type="text" :placeholder="t('settings.basic.placeholders.contentPlaceholder')"
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm" />
        </div>
      </section>
    </div>
  </AdminLayout>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import request from '../utils/request'
import toast from '../utils/toast'
import { notifyError } from '../utils/apiError'
import AdminLayout from '../components/AdminLayout.vue'
import { t } from '../i18n'
import SelectMenu from '../components/SelectMenu.vue'
import {
  ADMIN_EMAIL_MAX,
  ADMIN_EMAIL_TOO_MANY,
  addAdminEmail,
  isValidEmail,
  normalizeEmail,
  parseAdminEmails,
  resolveNotifyEmail,
} from '../utils/emails'
import { normalizeBaseUrl, validateBaseUrl } from '../utils/baseUrl'

const router = useRouter()
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin)

const loading = ref(false)
const saved = ref(false)

const isDirty = ref(false)
let initialSnapshot = ''

const form = reactive({
  site_name: '',
  // 站点对外根地址：邮箱验证 / 历史链接同步确认 / 休眠提醒邮件共用
  verify_base_url: '',
  // 邮箱验证开关（原「邮件通知」页，已合并到评论审核）
  email_verify_enabled: 'false',
  comment_auto_approve: 'true',
  // 审核自动化规则：默认全部为 0（不启用），与后端默认值一致 ——
  // 开启「评论自动通过」后不会凭空拦下评论，由管理员按需填写阈值
  comment_spam_max_links: '0',
  comment_spam_min_length: '0',
  comment_spam_duplicate_window: '0',
  comment_spam_keywords: '[]',
  blogger_badge_enabled: 'false',
  blogger_badge_text: '',
  placeholder_name: '',
  placeholder_email: '',
  placeholder_content: '',
  placeholder_url: '',
  // 评论区：点赞 fail-closed（只有 true 才是开）、默认排序 oldest|newest、
  // 允许访客切换排序 fail-open（只有明确 false 才关）
  comment_likes_enabled: 'false',
  comment_sort_order: 'oldest',
  comment_sort_switchable: 'true',
  // 前台显示的排序方式：逗号分隔、固定显示顺序（与后端归一化口径一致）
  comment_sort_options: 'newest,oldest',
  comment_pin_enabled: 'false',
  comment_featured_enabled: 'false',
  blogger_like_enabled: 'false',
  // 评论自动关闭天数（0 = 关闭；按文章首条评论时间起算）
  comment_close_after_days: '0',
})

/** 前台可选排序方式（顺序固定；最热门依赖点赞开启） */
const SORT_OPTION_CHOICES = [
  { get label() { return t('settings.basic.sort.optionNewest') }, value: 'newest' },
  { get label() { return t('settings.basic.sort.optionOldest') }, value: 'oldest' },
  { get label() { return t('settings.basic.sort.optionHottest') }, value: 'hottest' },
]
const SORT_OPTION_VALUES = SORT_OPTION_CHOICES.map((option) => option.value)
const DEFAULT_SORT_OPTIONS = 'newest,oldest'

/** 把后端/表单里的排序选项归一化为固定顺序的数组；空值回落默认两项 */
const parseSortOptions = (raw) => {
  const tokens = String(raw || '')
    .split(',')
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean)
  const options = SORT_OPTION_VALUES.filter((value) => tokens.includes(value))
  return options.length > 0 ? options : DEFAULT_SORT_OPTIONS.split(',')
}

/** 勾选框绑定的可写计算属性：始终按固定顺序输出逗号字符串 */
const enabledSorts = computed({
  get: () => parseSortOptions(form.comment_sort_options),
  set: (list) => {
    const values = SORT_OPTION_VALUES.filter((value) =>
      Array.isArray(list) ? list.includes(value) : false,
    )
    // 至少保留一项：全部取消时回到默认的「最新 | 最早」
    form.comment_sort_options = values.length > 0 ? values.join(',') : DEFAULT_SORT_OPTIONS
  },
})

/** 默认排序下拉：只列出已勾选的前台排序方式（未勾选的值回落到第一个） */
const commentSortOptions = computed(() =>
  SORT_OPTION_CHOICES.filter((option) => enabledSorts.value.includes(option.value)).map((option) => ({
    label: option.label,
    value: option.value,
  })),
)

// 敏感关键词单独用数组维护，保存时序列化为 JSON 字符串（与 ip_blacklist 的处理一致）
const spamKeywords = ref([])
const newKeyword = ref('')

// 管理员邮箱列表与通知邮箱：同样单独维护，保存时 admin_emails 序列化为 JSON 字符串
const adminEmails = ref([])
const notifyEmail = ref('')
const newEmail = ref('')
const emailInputError = ref('')

// 手动关闭评论的文章列表（与设置分开保存：增删即时生效）
const closedPosts = ref([])
const newClosedPostSlug = ref('')
const closedPostError = ref('')
const closedPostSubmitting = ref(false)

const loadClosedPosts = async () => {
  try {
    const res = await request.get('/admin/posts/closed')
    if (res?.code === 200 && Array.isArray(res.data?.list)) {
      closedPosts.value = res.data.list
    }
  } catch (e) {
    console.error('Failed to load closed posts:', e)
  }
}

const addClosedPost = async () => {
  const slug = newClosedPostSlug.value.trim()
  if (!slug) return
  closedPostError.value = ''
  if (Array.from(slug).length > 200) {
    closedPostError.value = t('settings.basic.closedPosts.tooLong')
    return
  }
  closedPostSubmitting.value = true
  try {
    const res = await request.post('/admin/posts/close', { post_slug: slug })
    if (res?.code === 200) {
      newClosedPostSlug.value = ''
      toast.success(t('settings.basic.closedPosts.added'))
      await loadClosedPosts()
    }
  } catch (e) {
    closedPostError.value = e?.response?.data?.message || t('settings.basic.closedPosts.addFailed')
  } finally {
    closedPostSubmitting.value = false
  }
}

const removeClosedPost = async (slug) => {
  closedPostError.value = ''
  try {
    const res = await request.delete('/admin/posts/close', { params: { post_slug: slug } })
    if (res?.code === 200) {
      toast.success(t('settings.basic.closedPosts.removed'))
      await loadClosedPosts()
    }
  } catch (e) {
    closedPostError.value = e?.response?.data?.message || t('settings.basic.closedPosts.removeFailed')
  }
}

// 管理员评论密钥：配置仍存在后端 security 组（GET type=security 读取），
// 属于敏感键 —— 读取接口始终返回空串，因此输入框保持为空并提示「留空表示不修改」
const adminCommentKey = ref('')
const adminCommentKeyEnabled = ref(false)

const notifyOptions = computed(() => adminEmails.value.map((email) => ({ label: email, value: email })))

/** API 地址归一化值（保存时提交、开关联动都用它） */
const normalizedBaseUrl = computed(() => normalizeBaseUrl(form.verify_base_url))

/**
 * API 地址为空时不允许「开启」邮箱验证；已经开启的旧配置仍然可以关闭。
 * 与后端「邮箱验证开启时必须填写 API 地址」同一口径。
 */
const emailVerifyLocked = computed(
  () => form.email_verify_enabled !== 'true' && !normalizedBaseUrl.value,
)

const addKeyword = () => {
  const val = newKeyword.value.trim()
  if (val && !spamKeywords.value.includes(val)) {
    spamKeywords.value.push(val)
  }
  newKeyword.value = ''
}

const removeKeyword = (index) => {
  spamKeywords.value.splice(index, 1)
}

const addEmail = () => {
  if (normalizeEmail(newEmail.value) === '') {
    emailInputError.value = ''
    return
  }
  const { list, error } = addAdminEmail(adminEmails.value, newEmail.value)
  emailInputError.value = error
  if (error) return
  adminEmails.value = list
  newEmail.value = ''
}

const removeAdminEmail = (index) => {
  adminEmails.value.splice(index, 1)
  emailInputError.value = ''
}

// 列表一变就把通知邮箱对齐到列表内：不在列表里（含被删掉）时回落到第一个
watch(adminEmails, (list) => {
  if (!list.includes(notifyEmail.value)) notifyEmail.value = list[0] || ''
}, { deep: true })

watch(newEmail, () => {
  emailInputError.value = ''
})

// 点赞关闭时「最热门」不可用：自动从已选项中移除
watch(
  () => form.comment_likes_enabled,
  (value) => {
    if (value === 'true') return
    const options = parseSortOptions(form.comment_sort_options).filter((option) => option !== 'hottest')
    form.comment_sort_options = (options.length > 0 ? options : DEFAULT_SORT_OPTIONS.split(',')).join(',')
  },
)

// 选项变化后默认排序必须仍然合法：不在已选项里就落到第一项
watch(
  enabledSorts,
  (options) => {
    if (!options.includes(form.comment_sort_order)) form.comment_sort_order = options[0]
  },
  { deep: true },
)

/** 数值归一化：非法输入退回默认值，超出后端上限按上限夹取（后端也会校验） */
const normalizeNumber = (value, fallback, max) => {
  const parsed = parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed < 0) return String(fallback)
  return String(Math.min(parsed, max))
}

const takeSnapshot = () => JSON.stringify({
  ...form,
  comment_spam_keywords: [...spamKeywords.value],
  admin_emails: [...adminEmails.value],
  notify_email: notifyEmail.value,
  admin_comment_key: adminCommentKey.value,
  admin_comment_key_enabled: adminCommentKeyEnabled.value,
})

watch([form, spamKeywords, adminEmails, notifyEmail, adminCommentKey, adminCommentKeyEnabled], () => {
  isDirty.value = takeSnapshot() !== initialSnapshot
}, { deep: true })

onBeforeRouteLeave((to, from, next) => {
  if (isDirty.value) {
    const answer = window.confirm(t('settings.common.unsavedConfirm'))
    if (!answer) { next(false); return }
  }
  next()
})

const handleBeforeUnload = (e) => {
  if (isDirty.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}
onMounted(() => window.addEventListener('beforeunload', handleBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', handleBeforeUnload))

const loadSettings = async () => {
  try {
    const res = await request.get('/admin/settings', { params: { type: 'basic' } })
    if (res.code === 200 && res.data) {
      // 管理员邮箱列表与通知邮箱单独接管：不把原始 JSON 字符串留在 form 里
      const { admin_emails, notify_email, admin_email, ...rest } = res.data
      Object.assign(form, rest)
      // 开关只接受 true/false；空串/脏值一律按关闭展示（与后端 fail-closed 一致）
      if (form.email_verify_enabled !== 'true') form.email_verify_enabled = 'false'
      // 评论区口径与后端一致：点赞 fail-closed；排序未知值回落 oldest；访客切换 fail-open；
      // 排序选项按固定顺序归一化，点赞关闭时自动移除 hottest，默认排序必须命中已选项
      if (form.comment_likes_enabled !== 'true') form.comment_likes_enabled = 'false'
      if (form.comment_sort_switchable !== 'false') form.comment_sort_switchable = 'true'
      if (form.comment_pin_enabled !== 'true') form.comment_pin_enabled = 'false'
      if (form.comment_featured_enabled !== 'true') form.comment_featured_enabled = 'false'
      if (form.blogger_like_enabled !== 'true') form.blogger_like_enabled = 'false'
      form.comment_close_after_days = normalizeNumber(form.comment_close_after_days, 0, 3650)
      let sortOptionList = parseSortOptions(form.comment_sort_options)
      if (form.comment_likes_enabled !== 'true') {
        const withoutHottest = sortOptionList.filter((option) => option !== 'hottest')
        sortOptionList = withoutHottest.length > 0 ? withoutHottest : DEFAULT_SORT_OPTIONS.split(',')
      }
      form.comment_sort_options = sortOptionList.join(',')
      if (form.comment_sort_order !== 'newest' && form.comment_sort_order !== 'hottest') {
        form.comment_sort_order = 'oldest'
      }
      if (!sortOptionList.includes(form.comment_sort_order)) {
        form.comment_sort_order = sortOptionList[0]
      }
      // 规则阈值：未配置时显示后端默认值（全部为 0 = 不启用），避免「页面显示空」而实际仍在按默认值拦截
      if (res.data.comment_spam_max_links === undefined) form.comment_spam_max_links = '0'
      if (res.data.comment_spam_min_length === undefined) form.comment_spam_min_length = '0'
      if (res.data.comment_spam_duplicate_window === undefined) form.comment_spam_duplicate_window = '0'
      try {
        spamKeywords.value = res.data.comment_spam_keywords ? JSON.parse(res.data.comment_spam_keywords) : []
        if (!Array.isArray(spamKeywords.value)) spamKeywords.value = []
      } catch {
        spamKeywords.value = []
      }
      // admin_emails 为空时回落旧键 admin_email（doc/admin_emails.md 第 4 节）
      adminEmails.value = parseAdminEmails(admin_emails, admin_email)
      notifyEmail.value = resolveNotifyEmail(notify_email, adminEmails.value)
      newEmail.value = ''
      emailInputError.value = ''
    }
  } catch (e) {
    console.error('Failed to load settings:', e)
    notifyError(e, t('settings.basic.loadFailed'))
  }
  try {
    // 管理员评论密钥属于后端 security 组：额外拉一次，只读这两个键
    const secRes = await request.get('/admin/settings', { params: { type: 'security' } })
    if (secRes.code === 200 && secRes.data) {
      // 敏感键：GET 始终返回 ""，所以这里等于把输入框清空（留空表示不修改）
      adminCommentKey.value = secRes.data.admin_comment_key || ''
      adminCommentKeyEnabled.value = secRes.data.admin_comment_key_enabled === 'true'
    }
  } catch (e) {
    console.error('Failed to load security settings:', e)
    notifyError(e, t('settings.basic.securityLoadFailed'))
  }
  initialSnapshot = takeSnapshot()
  isDirty.value = false
  await loadClosedPosts()
}

onMounted(() => {
  loadSettings()
})

const saveSettings = async () => {
  // 管理员邮箱：列表非空时至少要有一个合法邮箱；通知邮箱必须命中列表（doc/admin_emails.md 第 7 节）
  if (adminEmails.value.length > 0 && !adminEmails.value.some(isValidEmail)) {
    toast.error(t('settings.basic.emailRequired'))
    return
  }
  if (adminEmails.value.length > ADMIN_EMAIL_MAX) {
    toast.error(ADMIN_EMAIL_TOO_MANY())
    return
  }
  let selected = normalizeEmail(notifyEmail.value)
  if (adminEmails.value.length === 0) {
    selected = ''
  } else if (!adminEmails.value.includes(selected)) {
    toast.error(t('settings.basic.notifyMustBeInList'))
    return
  }
  notifyEmail.value = selected

  // API 地址：格式校验 + 邮箱验证的开启前置（后端还会校验链接同步/休眠提醒）
  const baseUrlError = validateBaseUrl(form.verify_base_url)
  if (baseUrlError) {
    toast.error(baseUrlError)
    return
  }
  const baseUrl = normalizedBaseUrl.value
  if (form.email_verify_enabled === 'true' && !baseUrl) {
    toast.error(t('settings.basic.emailVerifyRequiresBaseUrl'))
    return
  }

  loading.value = true
  saved.value = false
  try {
    const payload = {
      ...form,
      // API 地址：去首尾空格与末尾斜杠后提交（后端同口径归一化）
      verify_base_url: baseUrl,
      // 邮箱验证开关只提交归一化后的 "true" / "false"
      email_verify_enabled: form.email_verify_enabled === 'true' ? 'true' : 'false',
      // 评论区三项同样只提交归一化后的取值（后端会再校验一次）
      comment_likes_enabled: form.comment_likes_enabled === 'true' ? 'true' : 'false',
      comment_sort_order: parseSortOptions(form.comment_sort_options).includes(form.comment_sort_order)
        ? form.comment_sort_order
        : parseSortOptions(form.comment_sort_options)[0],
      comment_sort_switchable: form.comment_sort_switchable === 'false' ? 'false' : 'true',
      // 前台显示的排序方式：只提交已勾选项，按固定显示顺序排列（后端会再归一化一次）
      comment_sort_options: enabledSorts.value.join(','),
      comment_pin_enabled: form.comment_pin_enabled === 'true' ? 'true' : 'false',
      comment_featured_enabled: form.comment_featured_enabled === 'true' ? 'true' : 'false',
      blogger_like_enabled: form.blogger_like_enabled === 'true' ? 'true' : 'false',
      comment_close_after_days: normalizeNumber(form.comment_close_after_days, 0, 3650),
      // 阈值归一化：后端也会校验，这里先夹取并转成字符串
      comment_spam_max_links: normalizeNumber(form.comment_spam_max_links, 0, 50),
      comment_spam_min_length: normalizeNumber(form.comment_spam_min_length, 0, 2000),
      comment_spam_duplicate_window: normalizeNumber(form.comment_spam_duplicate_window, 0, 10080),
      comment_spam_keywords: JSON.stringify(spamKeywords.value),
      // v3：数组为准；同时写旧键 admin_email（= 通知邮箱）以便旧版本后端/旧快照读到的行为不变
      admin_emails: JSON.stringify(adminEmails.value),
      notify_email: selected,
      admin_email: selected || adminEmails.value[0] || '',
      // 管理员评论密钥（后端 security 组）：
      //  - 开关始终提交；
      //  - 密钥是敏感键（读取接口不回显），因此「开启 + 输入了内容」才提交新值；
      //  - **关闭开关时提交空串**，与历史行为一致（关闭即清除已保存的密钥，重新开启需重新填写）
      admin_comment_key_enabled: adminCommentKeyEnabled.value ? 'true' : 'false',
    }
    if (adminCommentKeyEnabled.value && adminCommentKey.value) {
      payload.admin_comment_key = adminCommentKey.value
    } else if (!adminCommentKeyEnabled.value) {
      payload.admin_comment_key = ''
    }
    // 把归一化后的阈值写回表单：页面显示与实际落库保持一致
    // （后端也会夹取超限值、把非法值退回默认值）
    form.comment_spam_max_links = payload.comment_spam_max_links
    form.comment_spam_min_length = payload.comment_spam_min_length
    form.comment_spam_duplicate_window = payload.comment_spam_duplicate_window
    form.verify_base_url = baseUrl
    form.comment_close_after_days = payload.comment_close_after_days
    const res = await request.put('/admin/settings', payload)
    if (res.code === 200) {
      saved.value = true
      toast.success(t('settings.common.savedToast'))
      initialSnapshot = takeSnapshot()
      isDirty.value = false
      setTimeout(() => { saved.value = false }, 3000)
    }
  } catch (e) {
    console.error('Failed to save settings:', e)
    notifyError(e, t('settings.basic.saveFailed'))
  } finally {
    loading.value = false
  }
}

const logout = () => {
  localStorage.removeItem('token')
  router.push('/login')
}
</script>
