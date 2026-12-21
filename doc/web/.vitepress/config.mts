import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'
import type { DefaultTheme } from 'vitepress'

const configDir = path.dirname(fileURLToPath(import.meta.url))
const docsRoot = path.resolve(configDir, '..')
const repoRoot = path.resolve(docsRoot, '../..')
const vitepressRequire = createRequire(createRequire(import.meta.url).resolve('vitepress/package.json'))
const vueRoot = path.resolve(path.dirname(vitepressRequire.resolve('vue/server-renderer')), '..')
const vueEntry = path.join(vueRoot, 'dist/vue.runtime.esm-bundler.js')
const vueServerRenderer = path.join(vueRoot, 'server-renderer/index.mjs')

function normalizeBase(value: string): string {
  let base = value || '/Momo-Backend/'
  if (!base.startsWith('/')) base = `/${base}`
  if (!base.endsWith('/')) base = `${base}/`
  return base
}

const base = normalizeBase(process.env.DOCS_BASE || '/Momo-Backend/')

const zhGuideSidebar: DefaultTheme.Sidebar = [
  {
    text: '快速开始',
    items: [{ text: '快速开始', link: '/doc/guide/' }]
  },
  {
    text: '前端部署',
    items: [{ text: '评论组件', link: '/doc/guide/frontend' }]
  },
  {
    text: '后端部署',
    items: [
      { text: 'Docker', link: '/doc/guide/backend/docker' },
      { text: 'Go', link: '/doc/guide/backend/go' },
      { text: 'Node.js', link: '/doc/guide/backend/nodejs' },
      { text: 'Cloudflare Worker', link: '/doc/guide/backend/worker' }
    ]
  },
  {
    text: '扩展与运维',
    items: [
      { text: '接入示例与生态', link: '/doc/guide/operations/integrations' },
      { text: '子路径部署管理面板', link: '/doc/guide/operations/subpath-deploy' },
      { text: '更新指南', link: '/doc/guide/operations/update' },
      { text: '一键更新脚本', link: '/doc/guide/operations/update-script' },
      { text: '评论数据迁移', link: '/doc/guide/operations/comment-migration' }
    ]
  }
]

const enGuideSidebar: DefaultTheme.Sidebar = [
  {
    text: 'Quick Start',
    items: [{ text: 'Quick Start', link: '/en/doc/guide/' }]
  },
  {
    text: 'Frontend',
    items: [{ text: 'Comment Widget', link: '/en/doc/guide/frontend' }]
  },
  {
    text: 'Backend',
    items: [
      { text: 'Docker', link: '/en/doc/guide/backend/docker' },
      { text: 'Go', link: '/en/doc/guide/backend/go' },
      { text: 'Node.js', link: '/en/doc/guide/backend/nodejs' },
      { text: 'Cloudflare Worker', link: '/en/doc/guide/backend/worker' }
    ]
  },
  {
    text: 'Operations',
    items: [
      { text: 'Integrations', link: '/en/doc/guide/operations/integrations' },
      { text: 'Admin Panel on a Subpath', link: '/en/doc/guide/operations/subpath-deploy' },
      { text: 'Updating', link: '/en/doc/guide/operations/update' },
      { text: 'Update Script', link: '/en/doc/guide/operations/update-script' },
      { text: 'Comment Migration', link: '/en/doc/guide/operations/comment-migration' }
    ]
  }
]

const zhDocsSidebar: DefaultTheme.Sidebar = [
  { text: '参考文档', link: '/doc/' },
  {
    text: '功能说明',
    items: [
      { text: '评论、点赞与排序', link: '/doc/comment_features' },
      { text: '表情来源', link: '/doc/emoji' },
      { text: '头像来源', link: '/doc/avatar' },
      { text: '多管理员邮箱', link: '/doc/admin_emails' },
      { text: '通知邮件内容', link: '/doc/mail' },
      { text: '通知事件与 Webhook', link: '/doc/notifications' },
      { text: '链接安全审查', link: '/doc/link_security' }
    ]
  },
  {
    text: 'API 参考',
    items: [
      { text: 'API 概览与通用约定', link: '/doc/api' },
      {
        text: '公开接口',
        items: [
          { text: '健康检查', link: '/doc/api/health' },
          { text: '评论', link: '/doc/api/public-comments' },
          { text: '验证', link: '/doc/api/public-verify' },
          { text: '链接安全', link: '/doc/api/public-links' }
        ]
      },
      {
        text: '管理接口',
        items: [
          { text: '认证', link: '/doc/api/admin-auth' },
          { text: '系统设置', link: '/doc/api/admin-settings' },
          { text: '评论管理', link: '/doc/api/admin-comments' },
          { text: '统计与用户', link: '/doc/api/admin-insights' },
          { text: '维护', link: '/doc/api/admin-maintenance' },
          { text: '数据导出与导入', link: '/doc/api/admin-data' }
        ]
      }
    ]
  },
  {
    text: '数据与升级',
    items: [
      { text: '数据库设计', link: '/doc/data_table' },
      { text: '更新记录', link: '/doc/changelog' }
    ]
  }
]

const enDocsSidebar: DefaultTheme.Sidebar = [
  { text: 'Reference', link: '/en/doc/' },
  {
    text: 'Features',
    items: [
      { text: 'Comments, Likes & Sorting', link: '/en/doc/comment_features' },
      { text: 'Emoji Sources', link: '/en/doc/emoji' },
      { text: 'Avatar Sources', link: '/en/doc/avatar' },
      { text: 'Admin Emails', link: '/en/doc/admin_emails' },
      { text: 'Notification Email Content', link: '/en/doc/mail' },
      { text: 'Notification Events & Webhooks', link: '/en/doc/notifications' },
      { text: 'Link Safety', link: '/en/doc/link_security' }
    ]
  },
  {
    text: 'API Reference',
    items: [
      { text: 'API Overview & Conventions', link: '/en/doc/api' },
      {
        text: 'Public Endpoints',
        items: [
          { text: 'Health Check', link: '/en/doc/api/health' },
          { text: 'Comments', link: '/en/doc/api/public-comments' },
          { text: 'Verification', link: '/en/doc/api/public-verify' },
          { text: 'Link Safety', link: '/en/doc/api/public-links' }
        ]
      },
      {
        text: 'Admin Endpoints',
        items: [
          { text: 'Authentication', link: '/en/doc/api/admin-auth' },
          { text: 'Settings', link: '/en/doc/api/admin-settings' },
          { text: 'Comment Management', link: '/en/doc/api/admin-comments' },
          { text: 'Insights & Users', link: '/en/doc/api/admin-insights' },
          { text: 'Maintenance', link: '/en/doc/api/admin-maintenance' },
          { text: 'Data Export & Import', link: '/en/doc/api/admin-data' }
        ]
      }
    ]
  },
  {
    text: 'Data & Upgrades',
    items: [
      { text: 'Database Design', link: '/en/doc/data_table' },
      { text: 'Changelog', link: '/en/doc/changelog' }
    ]
  }
]

const zhThemeConfig: DefaultTheme.Config = {
  logo: '/logo.svg',
  siteTitle: 'Momo Backend',
  nav: [
    { text: '指南', link: '/doc/guide/' },
    { text: '参考', link: '/doc/' },
    { text: 'API', link: '/doc/api' },
    { text: '更新', link: '/doc/guide/operations/update' }
  ],
  sidebar: {
    '/doc/guide/': zhGuideSidebar,
    '/doc/': zhDocsSidebar
  },
  search: {
    provider: 'local',
    options: {
      translations: {
        button: {
          buttonText: '搜索',
          buttonAriaLabel: '搜索'
        },
        modal: {
          displayDetails: '显示详细列表',
          resetButtonTitle: '清除搜索',
          backButtonTitle: '关闭搜索',
          noResultsText: '没有找到结果',
          footer: {
            selectText: '选择',
            selectKeyAriaLabel: '回车',
            navigateText: '切换',
            navigateUpKeyAriaLabel: '向上',
            navigateDownKeyAriaLabel: '向下',
            closeText: '关闭',
            closeKeyAriaLabel: '退出'
          }
        }
      }
    }
  },
  socialLinks: [
    { icon: 'github', link: 'https://github.com/Motues/Momo-Backend' }
  ],
  editLink: {
    pattern: 'https://github.com/Motues/Momo-Backend/edit/main/:path',
    text: '在 GitHub 上编辑此页'
  },
  outline: {
    level: [2, 3],
    label: '本页目录'
  },
  docFooter: {
    prev: '上一页',
    next: '下一页'
  },
  sidebarMenuLabel: '菜单',
  returnToTopLabel: '回到顶部',
  langMenuLabel: '切换语言',
  skipToContentLabel: '跳到主要内容',
  darkModeSwitchLabel: '外观',
  lightModeSwitchTitle: '切换到浅色模式',
  darkModeSwitchTitle: '切换到深色模式',
  footer: {
    message: '轻量，便捷，易部署的博客评论系统',
    copyright: 'MIT Licensed'
  }
}

const enThemeConfig: DefaultTheme.Config = {
  logo: '/logo.svg',
  siteTitle: 'Momo Backend',
  nav: [
    { text: 'Guide', link: '/en/doc/guide/' },
    { text: 'Reference', link: '/en/doc/' },
    { text: 'API', link: '/en/doc/api' },
    { text: 'Updates', link: '/en/doc/guide/operations/update' }
  ],
  sidebar: {
    '/en/doc/guide/': enGuideSidebar,
    '/en/doc/': enDocsSidebar
  },
  search: {
    provider: 'local'
  },
  socialLinks: [
    { icon: 'github', link: 'https://github.com/Motues/Momo-Backend' }
  ],
  editLink: {
    pattern: 'https://github.com/Motues/Momo-Backend/edit/main/:path',
    text: 'Edit this page on GitHub'
  },
  outline: {
    level: [2, 3],
    label: 'On this page'
  },
  docFooter: {
    prev: 'Previous page',
    next: 'Next page'
  },
  sidebarMenuLabel: 'Menu',
  returnToTopLabel: 'Return to top',
  langMenuLabel: 'Change language',
  skipToContentLabel: 'Skip to content',
  darkModeSwitchLabel: 'Appearance',
  lightModeSwitchTitle: 'Switch to light theme',
  darkModeSwitchTitle: 'Switch to dark theme',
  footer: {
    message: 'A lightweight, easy-to-deploy comment system for blogs',
    copyright: 'MIT Licensed'
  }
}

export default defineConfig({
  lang: 'zh-CN',
  title: 'Momo Backend',
  titleTemplate: ':title | Momo Backend 文档',
  description: 'Momo Backend 是一个轻量、便捷、易部署的博客评论系统，提供 Docker、Go、Node.js 与 Cloudflare Worker 四种后端部署方式，以及 Vue 管理面板和 Svelte 评论组件。',
  base,
  cleanUrls: true,
  ignoreDeadLinks: 'localhostLinks',
  srcDir: path.relative(docsRoot, repoRoot),
  srcExclude: [
    '**/AGENTS.md',
    '**/node_modules/**',
    '**/dist/**',
    '**/vendor/**',
    'TODO.md',
    'CLAUDE.md',
    'README.md',
    'README.zh-CN.md',
    'dashboard/**',
    'examples/**',
    'frontend/**',
    'nodejs/**',
    'go/**',
    'worker/**',
    'doc/vectors/**',
    'doc/migrations/**',
    'doc/web/README.md',
    'doc/web/.vitepress/**',
    'doc/web/node_modules/**',
    'doc/web/public/**'
  ],
  rewrites: (id) => {
    if (id === 'doc/web/index.md') return 'index.md'
    if (id === 'doc/web/en/index.md') return 'en/index.md'
    if (id === 'doc/README.md') return 'doc/index.md'
    if (id === 'doc/en/README.md') return 'en/doc/index.md'
    if (id.startsWith('doc/en/')) return `en/doc/${id.slice('doc/en/'.length)}`
    return id
  },
  head: [
    ['link', { rel: 'icon', href: `${base}logo.svg`, type: 'image/svg+xml' }]
  ],
  vite: {
    publicDir: path.resolve(docsRoot, 'public'),
    resolve: {
      alias: [
        { find: /^vue\/server-renderer$/, replacement: vueServerRenderer },
        { find: /^vue$/, replacement: vueEntry }
      ]
    }
  },
  markdown: {
    config(md) {
      // 文档里的 `{{placeholder}}` 等模板占位符不能被 Vue 当作插值表达式。
      md.renderer.rules.code_inline = (tokens, idx) => {
        const token = tokens[idx]
        return `<code v-pre>${md.utils.escapeHtml(token.content)}</code>`
      }
    }
  },
  themeConfig: zhThemeConfig,
  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN'
    },
    en: {
      label: 'English',
      lang: 'en-US',
      link: '/en/',
      title: 'Momo Backend Docs',
      titleTemplate: ':title | Momo Backend Docs',
      description: 'Momo Backend is a lightweight, easy-to-deploy self-hosted comment system with Docker, Go, Node.js and Cloudflare Worker backends, a Vue admin dashboard and a Svelte comment widget.',
      themeConfig: enThemeConfig
    }
  }
})
