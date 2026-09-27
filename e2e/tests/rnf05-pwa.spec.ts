import { expect, test } from '../helpers';

// RNF05/RNF06: PWA instalável — service worker, manifest, ícones e shell
// servido do precache sem conexão (roda contra o build via vite preview).

test('RNF05 — PWA: service worker, manifest, ícones e shell offline', async ({ page }) => {
  await page.goto('/');

  const comWorker = await page.evaluate(
    () => navigator.serviceWorker.ready.then(() => true).catch(() => false),
  );
  expect(comWorker).toBe(true);

  const manifesto = await page.request.get('/manifest.webmanifest');
  expect(manifesto.ok()).toBe(true);
  const dados = (await manifesto.json()) as { name: string; icons: { src: string }[] };
  expect(dados.name).toContain('Reservas');
  for (const icone of dados.icons) {
    const resposta = await page.request.get(`/${icone.src}`);
    expect(resposta.ok()).toBe(true);
  }

  // Shell offline: reload sem conexão é servido pelo precache (RNF06)
  await page.context().setOffline(true);
  await page.reload();
  await expect(page).toHaveTitle('Reservas de Leito — HSC');
  await expect(page.getByLabel('E-mail')).toBeVisible();
  await page.context().setOffline(false);
});
