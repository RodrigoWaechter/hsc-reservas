import { ADMIN, CAMAREIRA, NIR, apiLogin, apiPost, leitoPorIdentificacao, login, setorPorNome, expect, test } from '../helpers';

// HU08: camareira veste leito Limpo sem reserva -> Pronto antecipado (RF35/RF36).

const CODIGO = 'E2EH08A';

test('HU08 — vestir: iniciar, finalizar e Pronto antecipado', async ({ page }) => {
  const admin = await apiLogin(ADMIN);
  const nir = await apiLogin(NIR);
  const setorPa = await setorPorNome(nir, 'Pronto Atendimento');
  const cria = await apiPost(admin, '/leitos', { setorId: setorPa.id, identificacao: CODIGO });
  expect(cria.ok).toBe(true);
  const leito = await leitoPorIdentificacao(nir, CODIGO);
  const ajusta = await apiPost(nir, `/leitos/${leito.id}/estado`, {
    estado: 'LIMPO',
    motivo: 'preparar cenário HU08',
  });
  expect(ajusta.ok).toBe(true);

  await login(page, CAMAREIRA);
  await page.goto('/vestir');
  await expect(page.getByText('A vestir')).toBeVisible();
  const cartao = page.locator('div.rounded-md.border', { hasText: CODIGO });
  await cartao.getByRole('button', { name: 'Iniciar vestir' }).click();
  await expect(page.getByText(`Vestir iniciado no leito ${CODIGO}`)).toBeVisible();
  const cartaoArrumacao = page.locator('div.rounded-md.border', { hasText: CODIGO });
  await expect(cartaoArrumacao.getByRole('button', { name: 'Finalizar vestir' })).toBeVisible();
  await cartaoArrumacao.getByRole('button', { name: 'Finalizar vestir' }).click();
  await expect(page.getByText(new RegExp(`${CODIGO}.*pronto`, 'i')).first()).toBeVisible();
  await expect(page.getByText(/Sem reserva/i).first()).toBeVisible();
});
