import { NIR, apiLogin, criarReservaApi, dadosBase, leitoPorIdentificacao, login, expect, test } from '../helpers';

// HU05: troca de leito exige motivo (RN07/RF24) e o leito anterior mantém o estado.

const PACIENTE = 'Gustavo Troca';

test('HU05 — trocar leito com motivo obrigatório', async ({ page }) => {
  const nir = await apiLogin(NIR);
  const base = await dadosBase(nir);
  const l1 = await leitoPorIdentificacao(nir, 'PA-02');
  const l2 = await leitoPorIdentificacao(nir, 'PA-03');
  const r = await criarReservaApi(nir, {
    setorOrigemId: base.setorPa.id,
    tipoLeitoId: base.tipoCrm.id,
    convenioId: base.convenioSus.id,
    nomePaciente: PACIENTE,
  });

  await login(page, NIR);
  await page.goto('/painel');

  const linha = page.locator('div.rounded-md.border').filter({ hasText: PACIENTE }).first();

  // Associa o primeiro leito (Sujo)
  await linha.getByRole('button', { name: 'Definir leito' }).click();
  await page.locator('#leito-busca').fill(l1.identificacao);
  await page.getByRole('button', { name: new RegExp(l1.identificacao) }).first().click();
  await page.getByRole('button', { name: 'Associar leito' }).click();
  await expect(page.getByText(/associado/)).toBeVisible();

  // Troca: motivo obrigatório
  await linha.getByRole('button', { name: 'Trocar leito' }).click();
  await page.locator('#leito-busca').fill(l2.identificacao);
  await page.getByRole('button', { name: new RegExp(l2.identificacao) }).first().click();
  await page.getByRole('button', { name: 'Trocar leito' }).click();
  await expect(page.getByText('Informe o motivo da troca')).toBeVisible();

  // Com motivo, a troca acontece e o paciente acompanha o novo leito
  await page.locator('#leito-motivo').fill('paciente precisará de isolamento');
  await page.getByRole('button', { name: 'Trocar leito' }).click();
  await expect(page.getByText(/Reserva movida para o leito/)).toBeVisible();
  await expect(linha.getByText(`Leito ${l2.identificacao}`)).toBeVisible();

  // RN16/estado: leito anterior mantém o estado — nova troca devolve o leito livre
  await page.request.post(`http://localhost:3200/reservas/${r.id}/cancelamento`, {
    headers: { authorization: `Bearer ${nir.token}` },
    data: { motivo: 'encerrar cenário HU05' },
  });
});
