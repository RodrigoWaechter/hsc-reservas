import { fileURLToPath, URL } from 'node:url';
import fs from 'node:fs';
import basicSsl from '@vitejs/plugin-basic-ssl';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const httpsAtivo = process.env.DEV_HTTPS === '1';
const cert = process.env.DEV_HTTPS_CERT;
const chave = process.env.DEV_HTTPS_KEY;
const alvoApi = process.env.API_TARGET ?? 'http://localhost:3100';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    ...(httpsAtivo && !cert ? [basicSsl()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'maskable-192x192.png', 'maskable-512x512.png'],
      manifest: {
        name: 'Reservas de Leito — HSC',
        short_name: 'Reservas HSC',
        description: 'Gestão de reservas de leito do Hospital Santa Cruz',
        lang: 'pt-BR',
        theme_color: '#0f766e',
        background_color: '#ffffff',
        start_url: '/',
        display: 'standalone',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: 'maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/socket\.io/],
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  envDir: '../../',
  server: {
    port: 5173,
    ...(httpsAtivo ? { host: true } : {}),
    ...(httpsAtivo && cert && chave
      ? { https: { cert: fs.readFileSync(cert), key: fs.readFileSync(chave) } }
      : {}),
    proxy: {
      '/api': {
        target: alvoApi,
        changeOrigin: true,
        rewrite: (caminho) => caminho.replace(/^\/api/, ''),
      },
      '/socket.io': {
        target: alvoApi,
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
