import { NIR, apiLogin, criarReservaApi, dadosBase, login, expect, test } from '../helpers';

// HU03: triagem no painel do NIR — "a triar" em destaque e prioridade (RF20/RF22).

const PACIENTE = 'Carlos Triagem';

test('HU03 — triar e definir prioridade', async ({ page }) => {
  const nir = await apiLogin(NIR);
  const base = await dadosBase(nir);
  await criarReservaApi(nir, {
    setorOrigemId: base.setorPa.id,
    tipoLeitoId: base.tipoCrm.id,
    convenioId: base.convenioSus.id,
    nomePaciente: PACIENTE,
  });

  await login(page, NIR);
  await page.goto('/painel');
  await expect(page.getByText(PACIENTE)).toBeVisible();
  // "A triar" também é o valor do seletor de prioridade; mira no título do card.
  await expect(page.locator('[data-slot=card-title]').filter({ hasText: 'A triar' })).toBeVisible();

  // Define prioridade 1 (RF22) — só o NIR pode (RF05)
  const linha = page.locator('div.rounded-md.border').filter({ hasText: PACIENTE }).first();
  await linha.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Prioridade 1' }).click();
  // A reserva sai de "A triar" para "Aguardando leito" (refetch em tempo real)
  const aguardando = page
    .locator('[data-slot=card]')
    .filter({ hasText: 'Aguardando leito' })
    .first();
  await expect(aguardando.getByText(PACIENTE)).toBeVisible({ timeout: 5000 });
});
