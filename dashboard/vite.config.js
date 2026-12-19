import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// 面板版本号来自 package.json，构建期注入为 __APP_VERSION__，
// 供侧边栏底部的版本号展示与「检查更新」比较使用。
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

/** 规范化子路径部署 base：缺省根路径，确保以 / 开头和结尾（例如 /admin/） */
const normalizeBase = (raw) => {
  const value = String(raw || '').trim()
  if (!value || value === '/') return '/'
  const trimmed = value.replace(/^\/+|\/+$/g, '')
  return `/${trimmed}/`
}

export default defineConfig({
  // 需要部署在 /admin、/comments 等子路径时：
  //   DASHBOARD_BASE=/admin/ pnpm build
  base: normalizeBase(process.env.DASHBOARD_BASE || process.env.VITE_BASE || '/'),
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    vue(),
    tailwindcss(),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            return 'vendor';
          }
        }
      }
    }
  }
})
