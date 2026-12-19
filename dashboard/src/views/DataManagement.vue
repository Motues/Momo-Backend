<template>
  <AdminLayout :baseUrl="apiUrl" @logout="logout">
    <div class="max-w-4xl mx-auto space-y-5 sm:space-y-8">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <router-link to="/settings"
            class="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg hover:bg-gray-200 text-gray-500 transition-colors">
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <h1 class="text-xl sm:text-2xl font-bold text-gray-800">{{ t('settingsAdvanced.dataManagement.title') }}</h1>
        </div>
      </div>

      <!-- 导出评论数据 -->
      <section id="setting-data-export" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-download text-emerald-500"></i> {{ t('settingsAdvanced.dataManagement.export.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-5">
          {{ t('settingsAdvanced.dataManagement.export.descBeforeStrong') }}<strong>{{ t('settingsAdvanced.dataManagement.export.descStrong') }}</strong>{{ t('settingsAdvanced.dataManagement.export.descAfterStrong') }}
        </p>
        <div class="flex flex-wrap gap-4">
          <button @click="exportComments" :disabled="exportingComments"
            class="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 disabled:opacity-50 transition-colors text-sm font-medium">
            <i class="fa-solid" :class="exportingComments ? 'fa-spinner fa-spin' : 'fa-comments'"></i>
            {{ exportingComments ? t('settingsAdvanced.dataManagement.export.exporting') : t('settingsAdvanced.dataManagement.export.exportComments') }}
          </button>
          <button @click="exportSettings" :disabled="exportingSettings"
            class="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 disabled:opacity-50 transition-colors text-sm font-medium">
            <i class="fa-solid" :class="exportingSettings ? 'fa-spinner fa-spin' : 'fa-gear'"></i>
            {{ exportingSettings ? t('settingsAdvanced.dataManagement.export.exporting') : t('settingsAdvanced.dataManagement.export.exportSettings') }}
          </button>
        </div>
      </section>

      <!-- 导入评论数据 -->
      <section id="setting-data-import" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-upload text-emerald-500"></i> {{ t('settingsAdvanced.dataManagement.import.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-5">{{ t('settingsAdvanced.dataManagement.import.desc') }}</p>

        <div class="flex flex-wrap gap-4 mb-4">
          <label class="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 cursor-pointer transition-colors text-sm font-medium">
            <i class="fa-solid fa-file-import"></i>
            {{ t('settingsAdvanced.dataManagement.import.selectComments') }}
            <input type="file" accept=".json" data-test="import-file-comments" @change="onFileSelected($event, 'comments')" class="hidden" />
          </label>
          <label class="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 cursor-pointer transition-colors text-sm font-medium">
            <i class="fa-solid fa-file-import"></i>
            {{ t('settingsAdvanced.dataManagement.import.selectSettings') }}
            <input type="file" accept=".json" data-test="import-file-settings" @change="onFileSelected($event, 'settings')" class="hidden" />
          </label>
        </div>

        <div v-if="selectedFile" class="bg-gray-50 rounded-lg border border-gray-200 p-4 mb-4">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <i class="fa-solid fa-file text-gray-400 text-xl shrink-0"></i>
              <div class="min-w-0">
                <p class="text-sm font-medium text-gray-700 truncate" :title="selectedFile.name">{{ selectedFile.name }}</p>
                <p class="text-xs text-gray-400">{{ (selectedFile.size / 1024).toFixed(1) }} KB</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <button @click="importData" :disabled="importing || !parsedImportData" data-test="import-start"
                class="px-4 py-2 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 disabled:opacity-50 transition-colors text-sm font-medium">
                <i class="fa-solid" :class="importing ? 'fa-spinner fa-spin' : 'fa-upload'"></i>
                {{ importing ? t('settingsAdvanced.dataManagement.import.importing') : t('settingsAdvanced.dataManagement.import.startImport') }}
              </button>
              <button @click="clearFile" class="px-3 py-2 text-gray-500 hover:text-gray-700 transition-colors text-sm" :aria-label="t('settingsAdvanced.dataManagement.import.clearSelected')" :title="t('settingsAdvanced.dataManagement.import.clearSelected')">
                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            </div>
          </div>
          <p class="mt-2 text-xs text-gray-400">
            {{ t('settingsAdvanced.dataManagement.import.aboutToImport') }} <strong>{{ importType === 'comments' ? t('settingsAdvanced.dataManagement.import.commentsData') : t('settingsAdvanced.dataManagement.import.settingsData') }}</strong>
          </p>
          <div v-if="filePreview" class="mt-2 text-xs text-gray-600 space-y-1" data-test="file-preview">
            <p>{{ filePreview.summary }}</p>
            <p v-if="filePreview.sensitiveEmpty?.length" class="text-amber-600">
              {{ t('settingsAdvanced.dataManagement.import.sensitiveEmpty', { fields: filePreview.sensitiveEmpty.join('、') }) }}
            </p>
          </div>
          <p v-if="fileError" class="mt-2 text-xs text-red-500" role="alert" data-test="file-error">{{ fileError }}</p>
        </div>

        <div v-if="importResult" class="rounded-lg border p-4 text-sm" data-test="import-result"
          :class="importResult.success ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-600'">
          <div class="flex items-center gap-2">
            <i class="fa-solid" :class="importResult.success ? 'fa-circle-check' : 'fa-circle-xmark'"></i>
            <span>{{ importResult.message }}</span>
          </div>
          <div v-if="importResult.errors?.length" class="mt-2 text-xs text-red-500">
            <p class="font-medium mb-1">{{ t('settingsAdvanced.dataManagement.import.errorDetails') }}</p>
            <p v-for="(err, i) in importResult.errors" :key="i" class="ml-2">{{ err }}</p>
          </div>
        </div>
      </section>

      <!-- 导入其他评论区数据（第三方导出文件在浏览器本地转换后走统一导入接口） -->
      <section id="setting-data-import-external" data-settings-section class="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6">
        <h2 class="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <i class="fa-solid fa-right-left text-emerald-500"></i> {{ t('settingsAdvanced.dataManagement.external.title') }}
        </h2>
        <p class="text-sm text-gray-500 mb-5">
          {{ t('settingsAdvanced.dataManagement.external.desc') }}
        </p>

        <div class="flex flex-wrap items-end gap-4 mb-4">
          <div class="w-44">
            <label class="block text-xs text-gray-500 mb-1">{{ t('settingsAdvanced.dataManagement.external.sourceLabel') }}</label>
            <SelectMenu v-model="externalSource" class="w-full" accent="emerald" :title="t('settingsAdvanced.dataManagement.external.sourceLabel')"
              :options="externalSourceOptions" @update:model-value="reconvertExternal" />
          </div>
          <label class="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 cursor-pointer transition-colors text-sm font-medium">
            <i class="fa-solid fa-file-import"></i>
            {{ t('settingsAdvanced.dataManagement.external.selectFile') }}
            <input type="file" accept=".json,.jsonl,.ndjson,.xml,.txt" data-test="import-file-external"
              @change="onExternalFileSelected" class="hidden" />
          </label>
        </div>

        <div v-if="externalFileName || externalError" class="bg-gray-50 rounded-lg border border-gray-200 p-4 mb-4">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <i class="fa-solid fa-file text-gray-400 text-xl shrink-0"></i>
              <div class="min-w-0">
                <p class="text-sm font-medium text-gray-700 truncate" :title="externalFileName">{{ externalFileName || t('settingsAdvanced.dataManagement.external.noFile') }}</p>
                <p class="text-xs text-gray-400" v-if="externalFileSize">{{ (externalFileSize / 1024).toFixed(1) }} KB</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
              <label class="inline-flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer">
                <input type="checkbox" v-model="externalSkipDuplicates" class="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500" />
                {{ t('settingsAdvanced.dataManagement.external.skipDuplicates') }}
              </label>
              <button @click="importExternal" :disabled="externalImporting || !externalConversion"
                data-test="external-import-start"
                class="px-4 py-2 bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 disabled:opacity-50 transition-colors text-sm font-medium">
                <i class="fa-solid" :class="externalImporting ? 'fa-spinner fa-spin' : 'fa-upload'"></i>
                {{ externalImporting ? t('settingsAdvanced.dataManagement.import.importing') : t('settingsAdvanced.dataManagement.import.startImport') }}
              </button>
              <button @click="clearExternalFile" class="px-3 py-2 text-gray-500 hover:text-gray-700 transition-colors text-sm" :aria-label="t('settingsAdvanced.dataManagement.external.clearFileAria')" :title="t('settingsAdvanced.dataManagement.import.clearSelected')">
                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            </div>
          </div>
          <p v-if="externalError" class="mt-2 text-xs text-red-500" role="alert" data-test="external-file-error">{{ externalError }}</p>
          <div v-if="externalPreview" class="mt-3 text-xs text-gray-600 space-y-1" data-test="external-file-preview">
            <p>{{ externalPreview.summary }}</p>
            <p v-if="externalPreview.errors.length" class="text-amber-600">
              {{ t('settingsAdvanced.dataManagement.external.conversionFailedCount', { count: externalPreview.errors.length }) }}<span v-for="(err, i) in externalPreview.errors.slice(0, 3)" :key="i" class="block">{{ t('settingsAdvanced.dataManagement.external.itemLine', { index: err.sourceIndex, message: err.message }) }}</span>
            </p>
            <p v-if="externalPreview.warnings.length" class="text-amber-600">
              {{ t('settingsAdvanced.dataManagement.external.warningCount', { count: externalPreview.warnings.length }) }}<span v-for="(warn, i) in externalPreview.warnings.slice(0, 3)" :key="i" class="block">{{ t('settingsAdvanced.dataManagement.external.itemLine', { index: warn.sourceIndex, message: warn.message }) }}</span>
            </p>
            <p v-if="externalPreview.sample.length" class="text-gray-400 pt-1">
              {{ t('settingsAdvanced.dataManagement.external.previewLine', { samples: externalPreview.sample.map((item) => t('settingsAdvanced.dataManagement.external.sampleItem', { author: item.author, content: item.contentText.slice(0, 24) })).join(' / ') }) }}
            </p>
          </div>
        </div>

        <div v-if="externalResult" class="rounded-lg border p-4 text-sm" data-test="external-import-result"
          :class="externalResult.success ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-600'">
          <div class="flex items-center gap-2">
            <i class="fa-solid" :class="externalResult.success ? 'fa-circle-check' : 'fa-circle-xmark'"></i>
            <span>{{ externalResult.message }}</span>
          </div>
          <div v-if="externalResult.errors?.length" class="mt-2 text-xs text-red-500">
            <p class="font-medium mb-1">{{ t('settingsAdvanced.dataManagement.external.failureDetails') }}</p>
            <p v-for="(err, i) in externalResult.errors" :key="i" class="ml-2">{{ err }}</p>
          </div>
        </div>
      </section>
    </div>
  </AdminLayout>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '../i18n'
import request from '../utils/request'
import toast from '../utils/toast'
import { notifyError, resolveErrorMessage, resolveErrorDetails } from '../utils/apiError'
import AdminLayout from '../components/AdminLayout.vue'
import SelectMenu from '../components/SelectMenu.vue'
import { formatLocalDate } from '../utils/time'
import { SUPPORTED_SOURCES, convertComments, prepareComments } from '../utils/commentMigration'

const router = useRouter()
const apiUrl = ref(localStorage.getItem('apiUrl') || window.location.origin)

const exportingComments = ref(false)
const exportingSettings = ref(false)

const selectedFile = ref(null)
const importType = ref('')
const importing = ref(false)
const importResult = ref(null)
const filePreview = ref(null)
const fileError = ref('')
const parsedImportData = ref(null)

// 第三方评论区导入
const EXTERNAL_SOURCE_LABELS = {
  twikoo: 'Twikoo',
  valine: 'Valine',
  waline: 'Waline',
  artalk: 'Artalk',
  wordpress: 'WordPress (WXR)',
  disqus: 'Disqus (XML)',
}
const externalSourceOptions = [
  { label: t('settingsAdvanced.dataManagement.external.autoDetect'), value: 'auto' },
  ...SUPPORTED_SOURCES.map((value) => ({ label: EXTERNAL_SOURCE_LABELS[value] || value, value })),
]
const externalSource = ref('auto')
const externalFileName = ref('')
const externalFileSize = ref(0)
const externalRawText = ref('')
const externalConversion = ref(null)
const externalPreview = ref(null)
const externalError = ref('')
const externalImporting = ref(false)
const externalSkipDuplicates = ref(true)
const externalResult = ref(null)

const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024
const SENSITIVE_SETTING_KEYS = ['email_password', 'admin_comment_key']

// 导出评论
const exportComments = async () => {
  exportingComments.value = true
  try {
    const res = await request.get('/admin/data/export/comments')
    if (res.code === 200 && res.data) {
      downloadJSON(res.data, `momo-comments-${formatLocalDate(new Date())}.json`)
      toast.success(t('settingsAdvanced.dataManagement.exportedComments', {
        count: res.data.total || res.data.comments?.length || 0,
      }))
    }
  } catch (e) {
    notifyError(e, t('settingsAdvanced.dataManagement.exportCommentsFailed'))
  } finally {
    exportingComments.value = false
  }
}

// 导出系统设置
const exportSettings = async () => {
  exportingSettings.value = true
  try {
    const res = await request.get('/admin/data/export/settings')
    if (res.code === 200 && res.data) {
      downloadJSON(res.data, `momo-settings-${formatLocalDate(new Date())}.json`)
      const omitted = res.data.sensitiveOmitted || []
      if (omitted.length) {
        toast.warning(t('settingsAdvanced.dataManagement.sensitiveOmittedToast', {
          fields: omitted.join('、'),
        }))
      } else {
        toast.success(t('settingsAdvanced.dataManagement.exportSettingsSucceeded'))
      }
    }
  } catch (e) {
    notifyError(e, t('settingsAdvanced.dataManagement.exportSettingsFailed'))
  } finally {
    exportingSettings.value = false
  }
}

// 文件选择：先做大小 / JSON 结构校验并给出预览，再允许导入
const onFileSelected = async (event, type) => {
  const file = event.target.files[0]
  if (!file) return
  selectedFile.value = file
  importType.value = type
  importResult.value = null
  filePreview.value = null
  fileError.value = ''
  parsedImportData.value = null

  if (file.size > MAX_IMPORT_FILE_BYTES) {
    fileError.value = t('settingsAdvanced.dataManagement.fileTooLarge', {
      size: (file.size / 1024 / 1024).toFixed(1),
    })
    return
  }

  try {
    const text = await file.text()
    const data = JSON.parse(text)
    const sizeKb = (file.size / 1024).toFixed(1)
    if (type === 'comments') {
      const comments = Array.isArray(data) ? data : data?.comments
      if (!Array.isArray(comments)) throw new Error(t('settingsAdvanced.dataManagement.missingCommentsArray'))
      parsedImportData.value = { comments }
      filePreview.value = {
        kind: 'comments',
        count: comments.length,
        summary: t('settingsAdvanced.dataManagement.commentsSummary', {
          count: comments.length,
          size: sizeKb,
        }),
      }
    } else {
      const settings = data?.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
        ? data.settings
        : data
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        throw new Error(t('settingsAdvanced.dataManagement.missingSettingsObject'))
      }
      const keys = Object.keys(settings)
      const omitted = Array.isArray(data?.sensitiveOmitted) ? data.sensitiveOmitted : []
      const emptySensitive = SENSITIVE_SETTING_KEYS.filter(
        (key) => key in settings && String(settings[key] ?? '') === ''
      )
      const sensitiveEmpty = Array.from(new Set([...omitted, ...emptySensitive]))
      parsedImportData.value = { settings }
      filePreview.value = {
        kind: 'settings',
        count: keys.length,
        sensitiveEmpty,
        summary: t('settingsAdvanced.dataManagement.settingsSummary', {
          count: keys.length,
          size: sizeKb,
        }),
      }
    }
  } catch (e) {
    fileError.value = t('settingsAdvanced.dataManagement.fileValidationFailed', {
      message: e?.message || t('settingsAdvanced.dataManagement.unableToParseJson'),
    })
  }
}

const clearFile = () => {
  selectedFile.value = null
  importType.value = ''
  importResult.value = null
  filePreview.value = null
  fileError.value = ''
  parsedImportData.value = null
}

const buildExternalPreview = (conversion, sizeKb) => {
  const stats = conversion.stats || {}
  const baseSourceLabel = EXTERNAL_SOURCE_LABELS[conversion.source] || conversion.source
  const sourceLabel = conversion.autoDetected
    ? t('settingsAdvanced.dataManagement.external.autoDetectedSource', { source: baseSourceLabel })
    : baseSourceLabel
  return {
    summary: t('settingsAdvanced.dataManagement.external.failureSummary', {
      source: sourceLabel,
      total: stats.total || 0,
      valid: stats.valid || 0,
      skipped: stats.skipped || 0,
      failed: stats.failed || 0,
      size: sizeKb,
    }),
    errors: conversion.errors || [],
    warnings: conversion.warnings || [],
    sample: (conversion.comments || []).slice(0, 3),
  }
}

const runExternalConversion = () => {
  externalConversion.value = null
  externalPreview.value = null
  externalError.value = ''
  if (!externalRawText.value) return
  try {
    const conversion = convertComments(externalRawText.value, {
      source: externalSource.value,
      filename: externalFileName.value,
    })
    if (conversion.total === 0) {
      throw new Error(t('settingsAdvanced.dataManagement.noCommentRecords'))
    }
    externalConversion.value = conversion
    externalPreview.value = buildExternalPreview(conversion, (externalFileSize.value / 1024).toFixed(1))
  } catch (e) {
    externalError.value = t('settingsAdvanced.dataManagement.conversionFailed', {
      message: e?.message || t('settingsAdvanced.dataManagement.unrecognizedFormat'),
    })
  }
}

const onExternalFileSelected = async (event) => {
  const file = event.target.files[0]
  if (!file) return
  externalFileName.value = file.name
  externalFileSize.value = file.size
  externalRawText.value = ''
  externalConversion.value = null
  externalPreview.value = null
  externalError.value = ''
  externalResult.value = null

  if (file.size > MAX_IMPORT_FILE_BYTES) {
    externalError.value = t('settingsAdvanced.dataManagement.fileTooLarge', {
      size: (file.size / 1024 / 1024).toFixed(1),
    })
    return
  }
  try {
    externalRawText.value = await file.text()
    runExternalConversion()
  } catch (e) {
    externalError.value = t('settingsAdvanced.dataManagement.fileReadFailed', {
      message: e?.message || t('settingsAdvanced.dataManagement.unableToReadFile'),
    })
  }
}

const reconvertExternal = () => {
  if (!externalRawText.value) return
  externalResult.value = null
  runExternalConversion()
}

const clearExternalFile = () => {
  externalFileName.value = ''
  externalFileSize.value = 0
  externalRawText.value = ''
  externalConversion.value = null
  externalPreview.value = null
  externalError.value = ''
  externalResult.value = null
}

const importExternal = async () => {
  if (!externalConversion.value) return
  externalResult.value = null
  externalImporting.value = true
  try {
    // 取已有评论用于去重与预测新评论 ID（父评论重映射依赖目标库当前最大 ID）
    const existingRes = await request.get('/admin/data/export/comments')
    const existingComments = Array.isArray(existingRes.data?.comments) ? existingRes.data.comments : []
    const prepared = prepareComments(externalConversion.value, {
      existingComments,
      skipDuplicates: externalSkipDuplicates.value,
    })
    const failedErrors = prepared.errors.map((item) => (
      item.sourceId
        ? t('settingsAdvanced.dataManagement.failedItemWithId', {
            index: item.sourceIndex,
            sourceId: item.sourceId,
            message: item.message,
          })
        : t('settingsAdvanced.dataManagement.failedItem', {
            index: item.sourceIndex,
            message: item.message,
          })
    ))
    if (prepared.comments.length === 0) {
      externalResult.value = {
        success: failedErrors.length === 0,
        message: failedErrors.length === 0
          ? t('settingsAdvanced.dataManagement.noNewComments', { duplicates: prepared.stats.duplicates })
          : t('settingsAdvanced.dataManagement.noImportableComments', { failed: failedErrors.length }),
        errors: failedErrors,
      }
      return
    }
    const duplicateCount = prepared.stats.duplicates
    const duplicateNotice = duplicateCount
      ? t('settingsAdvanced.dataManagement.importConfirmDuplicates', { count: duplicateCount })
      : ''
    if (!window.confirm(t('settingsAdvanced.dataManagement.importConfirm', {
      count: prepared.comments.length,
      duplicates: duplicateNotice,
    }))) return

    const res = await request.post('/admin/data/import/comments', { comments: prepared.comments })
    const serverErrors = Array.isArray(res.data?.errors) ? res.data.errors : []
    const allErrors = [...failedErrors, ...serverErrors]
    const failedSuffix = allErrors.length
      ? t('settingsAdvanced.dataManagement.importFailedSuffix', { count: allErrors.length })
      : ''
    externalResult.value = {
      success: res.code === 200 && allErrors.length === 0,
      message: t('settingsAdvanced.dataManagement.importResult', {
        message: res.message || t('settingsAdvanced.dataManagement.importComplete'),
        imported: res.data?.imported ?? 0,
        failedSuffix,
      }),
      errors: allErrors,
    }
  } catch (e) {
    externalResult.value = {
      success: false,
      message: resolveErrorMessage(e, t('settingsAdvanced.dataManagement.importFailedCheckFormat')),
      errors: resolveErrorDetails(e),
    }
  } finally {
    externalImporting.value = false
  }
}

// 导入数据
const importData = async () => {
  if (!selectedFile.value) return
  if (!parsedImportData.value) {
    toast.warning(fileError.value || t('settingsAdvanced.dataManagement.selectValidJsonFirst'))
    return
  }

  if (importType.value === 'settings') {
    const preview = filePreview.value
    const lines = [t('settingsAdvanced.dataManagement.importSettingsConfirm', { count: preview?.count || 0 })]
    if (preview?.sensitiveEmpty?.length) {
      lines.push(t('settingsAdvanced.dataManagement.sensitiveSettingsEmptyConfirm', {
        fields: preview.sensitiveEmpty.join('、'),
      }))
    }
    if (!window.confirm(lines.join('\n'))) return
  }

  importing.value = true
  importResult.value = null

  try {
    if (importType.value === 'comments') {
      const res = await request.post('/admin/data/import/comments', parsedImportData.value)
      importResult.value = {
        success: res.code === 200,
        message: res.message || t('settingsAdvanced.dataManagement.importComplete'),
        errors: res.data?.errors,
      }
    } else if (importType.value === 'settings') {
      const res = await request.post('/admin/data/import/settings', parsedImportData.value.settings)
      importResult.value = {
        success: res.code === 200,
        message: res.message || t('settingsAdvanced.dataManagement.importComplete'),
        errors: res.data?.errors || null,
      }
    }
  } catch (e) {
    importResult.value = {
      success: false,
      message: resolveErrorMessage(e, t('settingsAdvanced.dataManagement.importFailedCheckJson')),
      errors: resolveErrorDetails(e),
    }
  } finally {
    importing.value = false
  }
}

// 通用下载
const downloadJSON = (data, filename) => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

const logout = () => {
  localStorage.removeItem('token')
  router.push('/login')
}
</script>
