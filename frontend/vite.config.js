import { defineConfig, transformWithEsbuild } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite'
import path from 'path';
import cssInjectedByJsPlugin from 'vite-plugin-css-injected-by-js';

/**
 * Vite 的 ES library 构建默认只压缩标识符和语法、保留空白（见 Vite 的
 * resolveEsbuildTranspileOptions）。ESM 产物和 IIFE 一样是发布给浏览器的最终文件，
 * 这里在 Rollup 完成后再用 esbuild 压一遍，避免 ESM 比 IIFE 多出约 100 kB。
 */
function minifyEsmOutput() {
  return {
    name: 'momo-minify-esm-output',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk' || !item.fileName.endsWith('.esm.js')) continue;
        const result = await transformWithEsbuild(
          item.code,
          item.fileName,
          {
            loader: 'js',
            format: 'esm',
            target: 'esnext',
            minify: true,
            sourcemap: Boolean(item.map),
          },
          item.map,
        );
        item.code = result.code;
        if (item.map) item.map = result.map;
      }
    },
  };
}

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
      cssInjectedByJsPlugin(),
      minifyEsmOutput()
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
