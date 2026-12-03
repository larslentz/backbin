import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {VitePWA} from 'vite-plugin-pwa';

const root = fileURLToPath(new URL('.', import.meta.url));
// Local development uses /; GitHub Actions supplies /backbin/ for project Pages.
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  define: {
    __LAST_UPDATED__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png', 'licenses/*'],
      manifest: {
        name: 'Backbin — Make new sound old.',
        short_name: 'Backbin',
        description: 'Private browser audio aging. Make new sound old.',
        theme_color: '#d76640',
        background_color: '#181715',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          {src:'icon-192.png', sizes:'192x192', type:'image/png', purpose:'any'},
          {src:'icon-512.png', sizes:'512x512', type:'image/png', purpose:'any'},
          {src:'icon-512.png', sizes:'512x512', type:'image/png', purpose:'maskable'},
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2,txt,mp3}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: {'@': path.resolve(root, 'src')},
    dedupe: ['react', 'react-dom'],
  },
  server: {host:'0.0.0.0', port:5000, strictPort:true, allowedHosts:true},
  preview: {host:'0.0.0.0', port:4173},
});
