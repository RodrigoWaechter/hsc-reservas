import { ADMIN, NIR, apiLogin, apiPost, leitoPorIdentificacao, login, setorPorNome, expect, test } from '../helpers';

// HU09: consulta de leitos do NIR (RF28) com filtro por setor/estado, visão
// dos antecipados e ajuste manual de estado com motivo (RF29).

const CODIGO = 'E2EH09A';

test('HU09 — consulta de leitos e ajuste manual', async ({ page }) => {
  const admin = await apiLogin(ADMIN);
  const nir = await apiLogin(NIR);
  const setorPa = await setorPorNome(nir, 'Pronto Atendimento');
  const cria = await apiPost(admin, '/leitos', { setorId: setorPa.id, identificacao: CODIGO });
  expect(cria.ok).toBe(true);
  const leito = await leitoPorIdentificacao(nir, CODIGO);
  const ajusta = await apiPost(nir, `/leitos/${leito.id}/estado`, {
    estado: 'PRONTO',
    motivo: 'preparar cenário HU09',
  });
  expect(ajusta.ok).toBe(true);

  await login(page, NIR);
  await page.goto('/consultas');

  // Filtro por setor: só leitos do PA aparecem (o novo leito em destaque)
  const setores = page.getByRole('combobox').first();
  await setores.click();
  await page.getByRole('option', { name: 'Pronto Atendimento' }).click();
  await expect(page.getByText(CODIGO)).toBeVisible();
  await expect(page.locator('tbody').getByText('UTI A')).toHaveCount(0);

  // Antecipado: PRONTO sem reserva tem badge
  const linhaLeito = page.locator('tr').filter({ hasText: CODIGO });
  await expect(linhaLeito.getByText('Antecipado')).toBeVisible();

  // Última atualização com autor
  await expect(linhaLeito.getByText('NIR Turno 1')).toBeVisible();

  // Filtro por estado: Sujo esconde o leito Pronto
  const estados = page.getByRole('combobox').nth(1);
  await estados.click();
  await page.getByRole('option', { name: 'Sujo' }).click();
  await expect(page.locator('tbody').getByText(CODIGO)).toHaveCount(0);

  // Ajuste manual de estado (RF29): volta para Sujo com motivo
  await estados.click();
  await page.getByRole('option', { name: 'Pronto' }).click();
  await linhaLeito.getByRole('button', { name: 'Ajustar estado' }).click();
  await page.getByRole('combobox').last().click();
  await page.getByRole('option', { name: 'Sujo' }).click();
  await page.locator('#ajuste-motivo').fill('divergência com o MV');
  await page.getByRole('button', { name: 'Ajustar', exact: true }).click();
  await expect(page.getByText(/Estado do leito .* ajustado/)).toBeVisible();
  await estados.click();
  await page.getByRole('option', { name: 'Todos' }).click();
  await expect(linhaLeito.getByText('Sujo').first()).toBeVisible();
});
