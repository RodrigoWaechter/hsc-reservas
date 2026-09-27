import { fileURLToPath, URL } from 'node:url';
import fs from 'node:fs';
import basicSsl from '@vitejs/plugin-basic-ssl';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const httpsAtivo = process.env.DEV_HTTPS === '1';
const cert = process.env.DEV_HTTPS_CERT;
const chave = process.env.DEV_HTTPS_KEY;

export default defineConfig({
  plugins: [react(), tailwindcss(), ...(httpsAtivo && !cert ? [basicSsl()] : [])],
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
        target: 'http://localhost:3100',
        changeOrigin: true,
        rewrite: (caminho) => caminho.replace(/^\/api/, ''),
      },
      '/socket.io': {
        target: 'http://localhost:3100',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
