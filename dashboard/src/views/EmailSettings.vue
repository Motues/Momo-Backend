<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout" @refresh="loadSettings">
    <div class="max-w-4xl mx-auto space-y-5 sm:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <router-link to="/settings"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-500 transition-colors">
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-800">{{ t('settings.email.title') }}</h1>
        </div>
        <div class="flex items-center gap-3">
          <span v-if="saved" class="text-sm text-green-600 font-medium">{{ t('settings.common.saved') }}</span>
          <button @click="saveSettings" :disabled="loading"
            class="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors text-sm font-medium shrink-0">
            {{ loading ? t('settings.common.saving') : t('settings.common.saveSettings') }}
          </button>
        </div>
      </div>

      <!-- SMTP 邮件设置 -->
      <section id="setting-smtp" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <div class="flex flex-wrap items-start justify-between gap-3 mb-4">
          <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <i class="fa-solid fa-envelope text-teal-500"></i> {{ t('settings.email.smtp.serverLabel') }}
          </h2>
          <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
            <input type="checkbox" v-model="form.email_enabled" class="sr-only peer" true-value="true" false-value="false">
            <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-teal-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
            <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">
              {{ form.email_enabled === 'true' ? t('settings.common.on') : t('settings.common.off') }}
            </span>
          </label>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.email.smtp.serverLabel') }}</label>
            <input v-model="form.smtp_host" type="text" placeholder="smtp.example.com"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.email.smtp.portLabel') }}</label>
            <input v-model="form.smtp_port" type="text" placeholder="465"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.email.smtp.secureLabel') }}</label>
            <SelectMenu v-model="form.email_secure" class="w-full" accent="teal" :title="t('settings.email.smtp.secureTitle')"
              :options="[
                { label: t('settings.email.smtp.secureYes'), value: 'true' },
                { label: t('settings.email.smtp.secureNo'), value: 'false' },
              ]" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.email.smtp.userLabel') }}</label>
            <input v-model="form.email_user" type="text"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.email.smtp.passwordLabel') }}</label>
            <input v-model="form.email_password" type="password" :placeholder="t('settings.email.smtp.passwordPlaceholder')"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm" />
          </div>
        </div>

        <div class="mt-4 flex flex-col sm:flex-row sm:items-center gap-3 pt-4 border-t border-gray-100">
          <!--
            按钮固定不换行、不参与收缩：右侧说明文字很长，CJK 文本可在任意字符间断行，
            按钮作为 flex 项会被压窄成两行（「发送测试 / 邮件」），这里显式给足宽度。
          -->
          <button @click="handleTestEmail" :disabled="testingEmail"
            data-test="test-email-button"
            class="self-start sm:self-auto px-5 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 disabled:opacity-50 transition-colors text-sm font-medium flex items-center justify-center gap-2 shrink-0 whitespace-nowrap min-w-[152px]">
            <i v-if="testingEmail" class="fa-solid fa-circle-notch animate-spin"></i>
            <i v-else class="fa-solid fa-paper-plane"></i>
            {{ testingEmail ? t('settings.email.smtp.sending') : t('settings.email.smtp.sendTest') }}
          </button>
          <p class="text-xs text-gray-400">{{ t('settings.email.smtp.testHintBefore') }}<strong>{{ t('settings.email.smtp.testHintNotify') }}</strong>{{ t('settings.email.smtp.testHintOpenParen') }}<code class="bg-gray-100 px-1 rounded">notify_email</code>{{ t('settings.email.smtp.testHintAfterCode') }}</p>
        </div>
      </section>

      <!-- 邮箱验证已移至基本设置 → 评论审核 -->
      <p class="text-xs text-gray-400 -mt-2">
        {{ t('settings.email.verifyMoved.before') }}
        <router-link to="/settings/basic" class="text-teal-600 hover:underline font-medium">{{ t('settings.email.verifyMoved.link') }}</router-link>{{ t('settings.email.verifyMoved.after') }}
      </p>

      <!-- 邮件模板 -->
      <section id="setting-mail-templates" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-pen-to-square text-teal-500"></i> {{ t('settings.catalog.mailTemplates.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">
          {{ t('settings.email.templates.hint') }}
        </p>

        <div class="space-y-6">
          <div>
            <div class="flex flex-wrap items-center justify-between gap-3 mb-1">
              <label class="block text-sm font-medium text-gray-700">{{ t('settings.email.templates.replyLabel') }}</label>
              <button type="button" @click="openPreview('reply')" data-test="preview-reply-template"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-teal-600 border border-teal-200 rounded-md hover:bg-teal-50 transition-colors shrink-0">
                <i class="fa-solid fa-eye"></i> {{ t('settings.common.preview') }}
              </button>
            </div>
            <p class="text-xs text-gray-400 mb-2">
              {{ t('settings.email.templates.replyHint') }}
            </p>
            <div class="space-y-1 mb-2 text-xs">
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;toName&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.toName') }}</span></div>
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;replyAuthor&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.replyAuthor') }}</span></div>
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;postTitle&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.postTitle') }}</span></div>
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;postUrl&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.postUrl') }}</span></div>
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;replyContentHtml&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.replyContentHtml') }}</span></div>
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;parentCommentHtml&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.parentCommentHtml') }}</span></div>
            </div>
            <p class="text-xs text-gray-400 mb-2">
              {{ t('settings.email.templates.oldPrefix') }}<code class="bg-gray-100 px-1 rounded">&#123;&#123;replyContent&#125;&#125;</code> /
              <code class="bg-gray-100 px-1 rounded">&#123;&#123;parentComment&#125;&#125;</code>{{ t('settings.email.templates.oldStill') }}
              {{ t('settings.email.templates.oldEscapedPrefix') }}<strong>{{ t('settings.email.templates.oldEscapedStrong') }}</strong>{{ t('settings.email.templates.oldEscapedTail') }}
            </p>
            <textarea v-model="form.reply_template" rows="6"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm font-mono"
              :placeholder="t('settings.email.templates.textareaPlaceholder')"></textarea>
          </div>
          <div>
            <div class="flex flex-wrap items-center justify-between gap-3 mb-1">
              <label class="block text-sm font-medium text-gray-700">{{ t('settings.email.templates.notificationLabel') }}</label>
              <button type="button" @click="openPreview('notification')" data-test="preview-notification-template"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-teal-600 border border-teal-200 rounded-md hover:bg-teal-50 transition-colors shrink-0">
                <i class="fa-solid fa-eye"></i> {{ t('settings.common.preview') }}
              </button>
            </div>
            <p class="text-xs text-gray-400 mb-2">
              {{ t('settings.email.templates.notificationHint') }}
            </p>
            <div class="space-y-1 mb-2 text-xs">
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;postTitle&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.postTitle') }}</span></div>
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;postUrl&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.postUrl') }}</span></div>
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;commentAuthor&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.commentAuthor') }}</span></div>
              <div><code class="bg-gray-100 px-1.5 rounded text-gray-600">&#123;&#123;commentContentHtml&#125;&#125;</code> <span class="text-gray-400 ml-1">{{ t('settings.email.templates.commentContentHtml') }}</span></div>
            </div>
            <p class="text-xs text-gray-400 mb-2">
              {{ t('settings.email.templates.oldPrefix') }}<code class="bg-gray-100 px-1 rounded">&#123;&#123;commentContent&#125;&#125;</code>{{ t('settings.email.templates.oldStill') }}
              {{ t('settings.email.templates.oldEscapedPrefix') }}<strong>{{ t('settings.email.templates.oldEscapedStrong') }}</strong>{{ t('settings.email.templates.oldEscapedTail') }}
            </p>
            <textarea v-model="form.notification_template" rows="6"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm font-mono"
              :placeholder="t('settings.email.templates.textareaPlaceholder')"></textarea>
          </div>
        </div>
      </section>
      <!-- 通知事件 -->
      <section id="setting-notifications" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-bell text-teal-500"></i> {{ t('settings.catalog.notifications.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">
          {{ t('settings.email.notifications.hint') }}
        </p>
        <div class="space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-gray-700">{{ t('settings.email.notifications.newComment') }}</p>
              <p class="text-xs text-gray-400 mt-1">{{ t('settings.email.notifications.newCommentHint') }}</p>
            </div>
            <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
              <input type="checkbox" v-model="form.email_notify_new_comment" class="sr-only peer" true-value="true" false-value="false">
              <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-teal-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
              <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">{{ form.email_notify_new_comment === 'false' ? t('settings.common.off') : t('settings.common.on') }}</span>
            </label>
          </div>
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-sm font-medium text-gray-700">{{ t('settings.email.notifications.reply') }}</p>
              <p class="text-xs text-gray-400 mt-1">{{ t('settings.email.notifications.replyHint') }}</p>
            </div>
            <label class="relative shrink-0 ms-4 inline-flex items-center cursor-pointer">
              <input type="checkbox" v-model="form.email_notify_reply" class="sr-only peer" true-value="true" false-value="false">
              <div class="relative w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-teal-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-600"></div>
              <span class="ms-3 text-sm font-medium whitespace-nowrap text-gray-700">{{ form.email_notify_reply === 'false' ? t('settings.common.off') : t('settings.common.on') }}</span>
            </label>
          </div>
        </div>
      </section>

      <!-- Webhook -->
      <section id="setting-webhook" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-paper-plane text-teal-500"></i> {{ t('settings.catalog.webhook.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-4">
          {{ t('settings.email.webhook.hint') }}
        </p>
        <div class="space-y-5">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">Webhook URL</label>
              <input v-model="form.webhook_url" type="url" placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..."
                data-test="webhook-url"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm" />
              <p class="text-xs text-gray-400 mt-1">{{ t('settings.email.notifications.webhookUrlHint') }}</p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.email.notifications.webhookTypeLabel') }}</label>
              <SelectMenu v-model="form.webhook_type" class="w-full" accent="teal" :title="t('settings.email.notifications.webhookTypeLabel')"
                :options="[
                  { label: t('settings.email.notifications.webhookTypeAuto'), value: 'auto' },
                  { label: t('settings.email.notifications.webhookTypeFeishu'), value: 'feishu' },
                  { label: t('settings.email.notifications.webhookTypeDingtalk'), value: 'dingtalk' },
                  { label: 'Discord', value: 'discord' },
                  { label: 'Telegram', value: 'telegram' },
                ]" />
            </div>
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-2">{{ t('settings.email.notifications.eventsLabel') }}</label>
            <div class="flex flex-wrap gap-3">
              <label v-for="option in WEBHOOK_EVENT_OPTIONS" :key="option.value"
                class="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-xs text-gray-600 cursor-pointer">
                <input type="checkbox" :value="option.value" v-model="enabledWebhookEvents" class="h-4 w-4 rounded border-gray-300 text-teal-600" />
                {{ option.label }}
              </label>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-3 pt-4 border-t border-gray-100">
            <button @click="handleTestWebhook" :disabled="testingWebhook"
              data-test="test-webhook-button"
              class="self-start sm:self-auto px-5 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 disabled:opacity-50 transition-colors text-sm font-medium flex items-center justify-center gap-2 shrink-0 whitespace-nowrap min-w-[152px]">
              <i v-if="testingWebhook" class="fa-solid fa-circle-notch animate-spin"></i>
              <i v-else class="fa-solid fa-paper-plane"></i>
              {{ testingWebhook ? t('settings.email.webhook.testing') : t('settings.email.webhook.testButton') }}
            </button>
            <p class="text-xs text-gray-400">{{ t('settings.email.webhook.testHint') }}</p>
          </div>
          <div class="max-w-xs">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.email.webhook.retentionLabel') }}</label>
            <input v-model.number="form.webhook_log_retention_days" type="number" min="0" max="3650" step="1"
              data-test="webhook-log-retention-days"
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm" />
            <p class="text-xs text-gray-400 mt-1">{{ t('settings.email.webhook.retentionHint') }}</p>
          </div>
          <div class="border-t border-gray-100 pt-4">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 class="text-sm font-semibold text-gray-800 flex items-center gap-2">
                <i class="fa-solid fa-clock-rotate-left text-teal-500"></i> {{ t('settings.email.webhook.logTitle') }}
              </h3>
              <button type="button" data-test="webhook-log-refresh" :disabled="loadingWebhookLogs"
                @click="loadWebhookLogs"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-teal-600 border border-teal-200 rounded-md hover:bg-teal-50 disabled:opacity-50 transition-colors shrink-0">
                <i class="fa-solid fa-arrows-rotate" :class="{ 'animate-spin': loadingWebhookLogs }"></i>
                {{ t('settings.email.webhook.logRefresh') }}
              </button>
            </div>
            <p class="text-xs text-gray-400 mb-2">{{ t('settings.email.webhook.logHint') }}</p>
            <div v-if="webhookLogs.length > 0" class="overflow-x-auto" data-test="webhook-logs">
              <table class="min-w-full text-xs text-left border-collapse">
                <thead class="text-gray-400 border-b border-gray-100">
                  <tr>
                    <th class="py-1.5 pe-3 font-medium whitespace-nowrap">{{ t('settings.email.webhook.logTime') }}</th>
                    <th class="py-1.5 pe-3 font-medium whitespace-nowrap">{{ t('settings.email.webhook.logEvent') }}</th>
                    <th class="py-1.5 pe-3 font-medium whitespace-nowrap">{{ t('settings.email.webhook.logType') }}</th>
                    <th class="py-1.5 pe-3 font-medium whitespace-nowrap">{{ t('settings.email.webhook.logStatus') }}</th>
                    <th class="py-1.5 pe-3 font-medium whitespace-nowrap">{{ t('settings.email.webhook.logDuration') }}</th>
                    <th class="py-1.5 font-medium whitespace-nowrap">{{ t('settings.email.webhook.logError') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="log in webhookLogs" :key="log.id" data-test="webhook-log-row" class="border-b border-gray-50 text-gray-600">
                    <td class="py-1.5 pe-3 whitespace-nowrap">{{ formatWebhookLogTime(log.createdAt) }}</td>
                    <td class="py-1.5 pe-3 whitespace-nowrap">{{ webhookEventLabel(log.event) }}</td>
                    <td class="py-1.5 pe-3 whitespace-nowrap">{{ log.type }}</td>
                    <td class="py-1.5 pe-3 whitespace-nowrap">
                      <span :class="log.status === 'sent' ? 'text-green-600' : 'text-red-600'">
                        {{ log.status === 'sent' ? t('settings.email.webhook.logStatusSent') : t('settings.email.webhook.logStatusFailed') }}
                      </span>
                      <span v-if="log.statusCode != null" class="text-gray-400"> ({{ log.statusCode }})</span>
                    </td>
                    <td class="py-1.5 pe-3 whitespace-nowrap">{{ log.durationMs }} ms</td>
                    <td class="py-1.5 max-w-[240px] truncate" :title="log.error">{{ log.error || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="text-xs text-gray-400" data-test="webhook-log-empty">{{ t('settings.email.webhook.logEmpty') }}</p>
          </div>
        </div>
      </section>

      <!-- 邮件记录 -->
      <section id="setting-mail-log" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <i class="fa-solid fa-box-archive text-teal-500"></i> {{ t('settings.catalog.mailLog.title') }}
          </h2>
          <router-link to="/mails" class="text-xs text-teal-600 hover:underline shrink-0">
            {{ t('settings.email.mailLog.goTo') }} <i class="fa-solid fa-arrow-right ms-0.5"></i>
          </router-link>
        </div>
        <p class="text-sm text-gray-500 mt-2">
          {{ t('settings.email.mailLog.hint') }}
        </p>

        <div class="mt-4 max-w-xs">
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('settings.email.mailLog.retentionLabel') }}</label>
          <input v-model.number="form.mail_log_retention_days" type="number" min="0" max="3650" step="1"
            data-test="mail-log-retention-days"
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-transparent text-sm" />
          <p class="text-xs text-gray-400 mt-1">
            {{ t('settings.email.mailLog.retentionHint') }}
            {{ t('settings.email.mailLog.retentionZeroPrefix') }}<code class="bg-gray-100 px-1 rounded text-gray-600">0</code>{{ t('settings.email.mailLog.retentionZeroTail') }}
          </p>
        </div>
      </section>

    </div>

    <!-- 模板预览（纯前端渲染，sandbox iframe 里展示） -->
    <MailPreviewModal v-if="previewKind" :kind="previewKind" :title="previewTitle"
      :template="previewTemplate" :site-name="siteName" @close="closePreview" />
  </AdminLayout>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter, onBeforeRouteLeave } from 'vue-router'
import request from '../utils/request'
import toast from '../utils/toast'
import { notifyError } from '../utils/apiError'
import AdminLayout from '../components/AdminLayout.vue'
import MailPreviewModal from '../components/MailPreviewModal.vue'
import SelectMenu from '../components/SelectMenu.vue'
import { MAIL_TEMPLATE_KINDS } from '../utils/mailTemplates'
import { t } from '../i18n'

const router = useRouter()
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin)

const loading = ref(false)
const saved = ref(false)

const isDirty = ref(false)
let initialSnapshot = ''

const form = reactive({
  smtp_host: '',
  smtp_port: '',
  email_user: '',
  email_password: '',
  email_secure: 'true',
  email_enabled: 'true',
  // 外发邮件日志（「邮件管理」页）的保留天数：0 = 永久保留，默认 30
  mail_log_retention_days: '30',
  reply_template: '',
  notification_template: '',
  email_notify_new_comment: 'true',
  email_notify_reply: 'true',
  webhook_url: '',
  webhook_type: 'auto',
  webhook_events: 'new_comment,pending_comment,comment_approved,comment_rejected,verify_failed,mail_failed,dormant_notice,mail_retry_exhausted',
  webhook_log_retention_days: '30',
})

const WEBHOOK_EVENT_OPTIONS = [
  { get label() { return t('settings.email.notifications.eventNewComment') }, value: 'new_comment' },
  { get label() { return t('settings.email.notifications.eventPendingComment') }, value: 'pending_comment' },
  { get label() { return t('settings.email.notifications.eventCommentApproved') }, value: 'comment_approved' },
  { get label() { return t('settings.email.notifications.eventCommentRejected') }, value: 'comment_rejected' },
  { get label() { return t('settings.email.notifications.eventVerifyFailed') }, value: 'verify_failed' },
  { get label() { return t('settings.email.notifications.eventMailFailed') }, value: 'mail_failed' },
  { get label() { return t('settings.email.notifications.eventDormantNotice') }, value: 'dormant_notice' },
  { get label() { return t('settings.email.notifications.eventMailRetryExhausted') }, value: 'mail_retry_exhausted' },
]
const WEBHOOK_EVENT_VALUES = WEBHOOK_EVENT_OPTIONS.map((option) => option.value)
const enabledWebhookEvents = computed({
  get: () => {
    const tokens = String(form.webhook_events || '')
      .split(',')
      .map((token) => token.trim().toLowerCase())
      .filter(Boolean)
    return WEBHOOK_EVENT_VALUES.filter((value) => tokens.includes(value))
  },
  set: (list) => {
    const values = Array.isArray(list) ? list : []
    form.webhook_events = WEBHOOK_EVENT_VALUES.filter((value) => values.includes(value)).join(',')
  },
})

/**
 * 邮件保存天数归一化（提交前）：
 * 非数字 / 留空 → 默认 30；0 或负数 → 0（永久保留）；上限 3650。
 * 归一化后的字符串才是真正提交给后端的值，避免脏值被后端 400 拦下。
 */
const normalizedMailLogRetentionDays = computed(() => {
  const parsed = parseInt(form.mail_log_retention_days, 10)
  if (!Number.isFinite(parsed)) return 30
  if (parsed <= 0) return 0
  return Math.min(parsed, 3650)
})

const normalizedWebhookLogRetentionDays = computed(() => {
  const parsed = parseInt(form.webhook_log_retention_days, 10)
  if (!Number.isFinite(parsed)) return 30
  if (parsed <= 0) return 0
  return Math.min(parsed, 3650)
})

const webhookLogs = ref([])
const loadingWebhookLogs = ref(false)
const testingWebhook = ref(false)

const loadWebhookLogs = async () => {
  loadingWebhookLogs.value = true
  try {
    const res = await request.get('/admin/webhook/logs', { params: { pageSize: 10 } })
    if (res?.code === 200 && Array.isArray(res.data?.list)) {
      webhookLogs.value = res.data.list
    }
  } catch (e) {
    console.error('Failed to load webhook logs:', e)
  } finally {
    loadingWebhookLogs.value = false
  }
}

const formatWebhookLogTime = (str) => {
  if (!str) return '-'
  const date = new Date(str)
  return Number.isNaN(date.getTime()) ? str : date.toLocaleString()
}

const webhookEventLabel = (event) => {
  if (event === 'test') return t('settings.email.webhook.logEventTest')
  const option = WEBHOOK_EVENT_OPTIONS.find((item) => item.value === event)
  return option ? option.label : event
}

const handleTestWebhook = async () => {
  testingWebhook.value = true
  try {
    const res = await request.post('/admin/settings/test-webhook')
    if (res?.code === 200) {
      toast.success(t('settings.email.webhook.testSent'))
    }
  } catch (e) {
    const message = e?.response?.data?.message || e?.message
    toast.error(message ? t('settings.email.webhook.testFailedDetail', { message }) : t('settings.email.webhook.testFailed'))
  } finally {
    testingWebhook.value = false
    await loadWebhookLogs()
  }
}

const takeSnapshot = () => JSON.stringify({ ...form })

watch(form, () => {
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
    const res = await request.get('/admin/settings', { params: { type: 'email' } })
    if (res.code === 200 && res.data) {
      Object.assign(form, res.data)
    }
  } catch (e) {
    console.error('Failed to load settings:', e)
    notifyError(e, t('settings.email.loadFailed'))
  }
  initialSnapshot = takeSnapshot()
  isDirty.value = false
  await loadWebhookLogs()
}

onMounted(() => {
  loadSettings()
})

const saveSettings = async () => {
  loading.value = true
  saved.value = false

  try {
    const payload = { ...form }
    payload.webhook_events = enabledWebhookEvents.value.join(',')
    if (!payload.email_password) {
      delete payload.email_password
    }
    // 邮件保存天数：归一化后再提交（0 = 永久保留）
    payload.mail_log_retention_days = String(normalizedMailLogRetentionDays.value);
    payload.webhook_log_retention_days = String(normalizedWebhookLogRetentionDays.value);
    const res = await request.put('/admin/settings', payload)
    if (res.code === 200) {
      saved.value = true
      // 回写归一化后的值：避免输入框里留着 "030" 这类与库中不一致的写法
      form.mail_log_retention_days = normalizedMailLogRetentionDays.value
      form.webhook_log_retention_days = normalizedWebhookLogRetentionDays.value
      toast.success(t('settings.common.savedToast'))
      initialSnapshot = takeSnapshot()
      isDirty.value = false
      setTimeout(() => { saved.value = false }, 3000)
    }
  } catch (e) {
    console.error('Failed to save settings:', e)
    notifyError(e, t('settings.email.saveFailed'))
  } finally {
    loading.value = false
  }
}

const testingEmail = ref(false)

const handleTestEmail = async () => {
  testingEmail.value = true
  try {
    const res = await request.post('/admin/settings/test-email')
    if (res.code === 200) {
      toast.success(t('settings.email.testSent'))
    }
  } catch (e) {
    notifyError(e, t('settings.email.testFailed'))
  } finally {
    testingEmail.value = false
  }
}

/* ---------- 模板预览 ---------- */

/** 当前打开预览的模板类型（null = 关闭）；预览用面板里**还没保存**的内容 */
const previewKind = ref(null)
/** 站点名称只用于邮件主题预览；打开预览时惰性拉一次（邮件设置组里没有 site_name） */
const siteName = ref('')
let siteNameLoaded = false

const previewTitle = computed(() =>
  previewKind.value ? t('settings.email.previewTitle', { name: MAIL_TEMPLATE_KINDS[previewKind.value].label }) : ''
)

/** 预览跟随输入框实时变化：不保存也能看效果 */
const previewTemplate = computed(() => {
  if (previewKind.value === 'reply') return form.reply_template
  if (previewKind.value === 'notification') return form.notification_template
  return ''
})

const ensureSiteName = async () => {
  if (siteNameLoaded) return
  siteNameLoaded = true
  try {
    const res = await request.get('/admin/settings', { params: { type: 'basic' } })
    if (res?.code === 200 && res.data) {
      siteName.value = res.data.site_name || ''
    }
  } catch (e) {
    // 主题里的站点名只是锦上添花，拉不到就用预览工具里的兜底名称
    console.error('Failed to load site name for mail preview:', e)
  }
}

const openPreview = async (kind) => {
  previewKind.value = kind
  await ensureSiteName()
}

const closePreview = () => {
  previewKind.value = null
}

const logout = () => {
  localStorage.removeItem('token')
  router.push('/login')
}
</script>
