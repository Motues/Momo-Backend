import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite'
import path from 'path';
import cssInjectedByJsPlugin from 'vite-plugin-css-injected-by-js';

export default defineConfig(({ mode }) => {
  const esm = mode === 'esm';
  return {
    plugins: [
      tailwindcss(),
      svelte({
        compilerOptions: {
          css: 'injected'
        }
      }),
      cssInjectedByJsPlugin()
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      // 第二个构建（ESM）不能清空 IIFE 产物
      emptyOutDir: !esm,
      lib: {
        entry: path.resolve(__dirname, esm ? 'src/index.ts' : 'src/main.ts'),
        name: 'momo',
        fileName: () => (esm ? 'momo-comment.esm.js' : 'momo-comment.min.js'),
        formats: [esm ? 'es' : 'iife']
      },
      rollupOptions: {
      }
    }
  };
});
