import { NIR, SETOR_ALAS, SETOR_PA, apiLogin, criarReservaApi, dadosBase, login, expect, test } from '../helpers';

// HU02: o setor só vê as reservas do próprio setor (matriz seção 7 / RF17).

const PACIENTE_ALAS = 'Bianca Outro Setor';

test('HU02 — visão do setor é isolada por setor', async ({ page }) => {
  const nir = await apiLogin(NIR);
  const base = await dadosBase(nir);
  await criarReservaApi(nir, {
    setorOrigemId: base.setorAlas.id,
    tipoLeitoId: base.tipoCrm.id,
    convenioId: base.convenioSus.id,
    nomePaciente: PACIENTE_ALAS,
  });

  await login(page, SETOR_PA);
  await page.goto('/reservas');
  await expect(page.getByRole('heading', { name: 'Minhas reservas' })).toBeVisible();
  await expect(page.getByText(PACIENTE_ALAS)).toHaveCount(0);
  await login(await page.context().newPage(), SETOR_ALAS);
  const alas = page.context().pages().at(-1)!;
  await alas.goto('/reservas');
  await expect(alas.getByText(PACIENTE_ALAS)).toBeVisible();
});
