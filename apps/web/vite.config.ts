import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig(({ mode }) => {
  const envDir = resolve(import.meta.dirname, '../..');
  const env = { ...loadEnv(mode, envDir, 'VITE_'), ...process.env };
  const proxy = {
    '/v1': {
      target: process.env.RIWAQ_TEST_API
        ? 'http://127.0.0.1:' + (Number(process.env.E2E_PORT_BASE || 3100) + 1)
        : 'http://127.0.0.1:' + (env.PORT || 3000),
      ws: true,
    },
  };
  return {
    envDir,
    base: env.VITE_BASE || '/',
    server: {
      host: env.VITE_WEB_HOST || 'localhost',
      port: Number(env.VITE_WEB_PORT || 5173),
      proxy,
      strictPort: true,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.local/**'] },
    },
    preview: {
      proxy,
      host: env.VITE_WEB_HOST || 'localhost',
      port: Number(env.VITE_WEB_PORT || 5173),
      strictPort: true,
    },
    plugins: [
      react(),
      tailwind(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: 'Riwaq · Cooling studio',
          short_name: 'Riwaq',
          theme_color: '#164e47',
          background_color: '#fbf6ec',
          start_url: './',
          display: 'standalone',
          icons: [192, 512].map((n) => ({
            src: 'icons/icon-' + n + '.png',
            sizes: n + 'x' + n,
            type: 'image/png',
          })),
        },
        workbox: {
          importScripts: ['push.js'],
          globPatterns: ['**/*.{js,html,css,woff2,svg,png}'],
          globIgnores: ['**/tesseract-core*', '**/worker.min-*'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/v1(?:\/|$)/],
          runtimeCaching: [
            {
              urlPattern: ({ url, sameOrigin, request }) =>
                sameOrigin &&
                !request.headers.has('Authorization') &&
                /\/(models\/[^/]+\.(?:onnx|wasm)|ocr\/\w+\.traineddata\.gz|assets\/(?:tesseract-core|worker\.min-)[^/]+\.js)$/.test(
                  url.pathname,
                ),
              handler: 'CacheFirst',
              options: { cacheName: 'riwaq-local-models-v1', cacheableResponse: { statuses: [200] } },
            },
          ],
        },
      }),
    ],
  };
});
