import { NIR, apiLogin, apiPost, criarReservaApi, dadosBase, leitoPorIdentificacao, login, expect, test } from '../helpers';

// HU04: associação de leito nos três estados (RN06): Sujo -> fila de limpeza,
// Limpo -> fila de vestir, Pronto -> reserva Atendida na hora (RN16).

const PACIENTE_A = 'Daniele Sujo';
const PACIENTE_B = 'Elias Limpo';
const PACIENTE_C = 'Fernanda Pronto';

test('HU04 — associar leito nos três estados', async ({ page }) => {
  const nir = await apiLogin(NIR);
  const base = await dadosBase(nir);
  await criarReservaApi(nir, {
    setorOrigemId: base.setorPa.id,
    tipoLeitoId: base.tipoCrm.id,
    convenioId: base.convenioSus.id,
    nomePaciente: PACIENTE_A,
  });
  await criarReservaApi(nir, {
    setorOrigemId: base.setorPa.id,
    tipoLeitoId: base.tipoCrm.id,
    convenioId: base.convenioSus.id,
    nomePaciente: PACIENTE_B,
  });

  await login(page, NIR);
  await page.goto('/painel');

  // Cenário 1: leito Sujo exige confirmação de estado (RN06)
  await page.locator('div.rounded-md.border').filter({ hasText: PACIENTE_A }).first().getByRole('button', { name: 'Definir leito' }).click();
  await page.locator('#leito-busca').fill('PA-03');
  await page.getByRole('button', { name: /PA-03/ }).first().click();
  await expect(page.getByText('Estado confirmado (RN06)')).toBeVisible();
  await page.getByRole('button', { name: 'Associar leito' }).click();
  await expect(page.getByText(/Leito PA-03 associado/)).toBeVisible();
  await expect(page.getByText('Leito PA-03').first()).toBeVisible();

  // Cenário 2: leito Limpo vai direto para a fila de vestir
  await page.locator('div.rounded-md.border').filter({ hasText: PACIENTE_B }).first().getByRole('button', { name: 'Definir leito' }).click();
  await page.locator('#leito-busca').fill('PA-01');
  await page.getByRole('button', { name: /PA-01/ }).first().click();
  await page.getByRole('button', { name: 'Associar leito' }).click();
  await expect(page.getByText(/Leito PA-01 associado/)).toBeVisible();
  await expect(page.getByText('Leito PA-01').first()).toBeVisible();

  // Bloqueio de leito já com reserva (RN05): candidato ocupado não aparece na busca
  await page.locator('div.rounded-md.border').filter({ hasText: PACIENTE_B }).first().getByRole('button', { name: 'Trocar leito' }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.locator('#leito-busca').fill('PA-03');
  await expect(dialogo.getByText('Nenhum leito disponível para a busca atual.')).toBeVisible();
  await expect(dialogo.getByRole('button', { name: /PA-03/ })).toHaveCount(0);
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();

  // Cenário 3: leito Pronto atende a reserva imediatamente (RN16)
  const pa04 = await leitoPorIdentificacao(nir, 'PA-04');
  const respostaEstado = await apiPost(nir, `/leitos/${pa04.id}/estado`, {
    estado: 'PRONTO',
    motivo: 'preparar cenário HU04',
  });
  expect(respostaEstado.ok).toBe(true);
  await criarReservaApi(nir, {
    setorOrigemId: base.setorPa.id,
    tipoLeitoId: base.tipoCrm.id,
    convenioId: base.convenioSus.id,
    nomePaciente: PACIENTE_C,
  });
  await page.goto('/painel');
  await page.locator('div.rounded-md.border').filter({ hasText: PACIENTE_C }).first().getByRole('button', { name: 'Definir leito' }).click();
  await page.locator('#leito-busca').fill('PA-04');
  await page.getByRole('button', { name: /PA-04/ }).first().click();
  await page.getByRole('button', { name: 'Associar leito' }).click();
  await expect(page.getByText('Leito PA-04 associado')).toBeVisible();
  const atendidas = page.locator('[data-slot=card]').filter({ hasText: 'Atendidas nas últimas 24 h' }).first();
  await expect(atendidas.getByText(PACIENTE_C)).toBeVisible();
});
