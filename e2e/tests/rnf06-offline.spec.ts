import { NIR, apiLogin, criarReservaApi, dadosBase, login, expect, test } from '../helpers';

// RNF06: sem conexão, o app avisa com faixa e bloqueia leitura/alteração;
// ao voltar, re-sincroniza (re-sync no reconnect do socket).

const PACIENTE = 'Olívia Offline';

test('RNF06 — faixa offline e bloqueio de leitura/alteração', async ({ page, context }) => {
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

  await context.setOffline(true);
  const faixa = page.getByText(/Sem conexão com o servidor/).first();
  await expect(faixa).toBeVisible();

  // Alteração é bloqueada: definir prioridade dispara o erro de conexão (RNF06)
  const linha = page.locator('div.rounded-md.border').filter({ hasText: PACIENTE }).first();
  await linha.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Prioridade 1' }).click();
  await expect(page.getByText(/alterados offline \(RNF06\)/)).toBeVisible();

  // De volta à conexão: faixa some e o painel re-sincroniza
  await context.setOffline(false);
  await expect(faixa).not.toBeVisible();
  await expect(page.getByText(/^A triar/).first()).toBeVisible({ timeout: 10_000 });
});
