/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  // In development and preview the web app calls /api on its own origin, and Vite forwards it
  // to the API. Production does the same with a host rewrite (see docs/02-architecture.md §4.3),
  // or sets VITE_API_URL to call the API's own domain.
  const proxy: Record<string, ProxyOptions> = {
    '/api': { target: env['API_PROXY_TARGET'] ?? 'http://localhost:3000' },
  };

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
        manifest: {
          name: 'Habit Tracker',
          short_name: 'Habits',
          description:
            'Design habits, track them, plan for slip-ups and review every week, based on Atomic Habits.',
          // The app's background (--canvas): no brand-coloured strip above the screen.
          theme_color: '#f6f8f7',
          background_color: '#f6f8f7',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: '/index.html',
          // API calls always go to the network. Never answer them with the cached app shell.
          navigateFallbackDenylist: [/^\/api\//],
        },
      }),
    ],
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy },
    test: {
      environment: 'jsdom',
      setupFiles: ['./vitest.setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
