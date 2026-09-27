import { defineConfig } from '@playwright/test';
import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(__dirname, '../.env') });

function urlParaBanco(origem: string, nome: string): string {
  const u = new URL(origem);
  u.pathname = `/${nome}`;
  return u.toString();
}

const API_PORTA = 3200;
const WEB_PORTA = 5273;
const PREVIEW_PORTA = 5274;
const URL_API = `http://localhost:${API_PORTA}`;
const URL_WEB = `http://localhost:${WEB_PORTA}`;
const URL_PREVIEW = `http://localhost:${PREVIEW_PORTA}`;

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: URL_WEB,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /hu0[78]|rnf05/,
      use: { viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'celular',
      testMatch: /hu0[78]/,
      use: { viewport: { width: 412, height: 915 }, isMobile: true },
    },
    {
      // RNF05/RNF06: roda contra o build (vite preview), com service worker real
      name: 'pwa',
      testMatch: /rnf05/,
      use: { baseURL: URL_PREVIEW },
    },
  ],
  webServer: [
    {
      // O banco de E2E é recriado antes da API subir: com o globalSetup o
      // Playwright sobe os webServers primeiro e o DROP falhava contra as
      // conexões já abertas da API (owner não termina sessões do app).
      command: 'node ../../db/scripts/e2e-db.cjs && npx tsx src/server.ts',
      cwd: resolve(__dirname, '../apps/api'),
      port: API_PORTA,
      reuseExistingServer: false,
      stdout: 'pipe',
      env: {
        ...process.env,
        PORT: String(API_PORTA),
        // Só o APP aponta para o e2e; o OWNER permanece no banco principal,
        // pois o e2e-db.cjs precisa dele para recriar o banco de E2E.
        DATABASE_URL_APP: urlParaBanco(process.env.DATABASE_URL_APP!, 'hsc_reservas_e2e'),
      },
    },
    {
      command: `npx vite --port ${WEB_PORTA} --strictPort`,
      cwd: resolve(__dirname, '../apps/web'),
      port: WEB_PORTA,
      reuseExistingServer: false,
      stdout: 'pipe',
      env: {
        ...process.env,
        API_TARGET: URL_API,
      },
    },
    {
      // Compila e serve o build com service worker/manifest reais
      command: 'npx vite build && npx vite preview --port 5274 --strictPort',
      cwd: resolve(__dirname, '../apps/web'),
      port: PREVIEW_PORTA,
      reuseExistingServer: false,
      stdout: 'pipe',
    },
  ],
});
