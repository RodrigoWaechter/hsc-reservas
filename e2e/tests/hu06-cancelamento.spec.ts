import { NIR, apiLogin, criarReservaApi, dadosBase, login, expect, test } from '../helpers';

// HU06: cancelamento só pelo NIR, com motivo (RN02/RF26).

const PACIENTE = 'Helena Cancelada';

test('HU06 — cancelar reserva com motivo', async ({ page }) => {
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
  const linha = page.locator('div.rounded-md.border').filter({ hasText: PACIENTE }).first();
  await expect(linha).toBeVisible();

  await linha.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Cancelar reserva' }).click();
  await expect(page.getByText('Informe o motivo do cancelamento')).toBeVisible();

  await page.locator('#cancel-motivo').fill('alta antecipada do paciente');
  await page.getByRole('button', { name: 'Cancelar reserva' }).click();
  await expect(page.getByText('Reserva cancelada (RF26).')).toBeVisible();

  const canceladas = page.locator('[data-slot=card]').filter({ hasText: 'Canceladas nas últimas 24 h' }).first();
  await expect(canceladas.getByText(PACIENTE)).toBeVisible();
});
