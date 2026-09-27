import { ADMIN, apiLogin, login, setorPorNome, expect, test } from '../helpers';

// HU10: cadastro de leitos pelo Administrador — normalização da identificação
// ("301 a" -> "301A") e recusa de duplicidade.

test('HU10 — cadastrar leito com normalização e duplicidade', async ({ page }) => {
  const admin = await apiLogin(ADMIN);
  await setorPorNome(admin, 'Pronto Atendimento');
  await login(page, ADMIN);
  await page.goto('/cadastros/leitos');
  await expect(page.getByRole('heading', { name: /Leitos/i })).toBeVisible();

  const sufixo = Date.now() % 100000;
  const bruto = `E2E T${sufixo} a`;
  const normalizado = `E2ET${sufixo}A`;

  await page.getByRole('button', { name: 'Novo leito' }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Pronto Atendimento' }).first().click();
  await dialogo.locator('#leito-identificacao').fill(bruto);
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Leito criado.')).toBeVisible();

  // A identificação foi normalizada na listagem
  await expect(page.getByText(normalizado).first()).toBeVisible();

  // Duplicidade é recusada (HU10/RF08)
  await page.getByRole('button', { name: 'Novo leito' }).click();
  await page.getByRole('dialog').getByRole('combobox').click();
  await page.getByRole('option', { name: 'Pronto Atendimento' }).first().click();
  await page.getByRole('dialog').locator('#leito-identificacao').fill(normalizado.toLowerCase());
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText(/já existe/i).first()).toBeVisible();
});
