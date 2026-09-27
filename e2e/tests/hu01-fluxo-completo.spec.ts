import { CAMAREIRA, CARRINHO, NIR, SETOR_PA, login, expect, test } from '../helpers';

// HU01: pedido do setor aparece no painel do NIR em tempo real; leito Sujo ->
// limpeza (carrinho) -> vestir (camareira) -> reserva Atendida (RN16).

const PACIENTE = 'Érico Fluxo';

test('HU01 — fluxo completo com tempo real entre sessões', async ({ browser }) => {
  const nirCtx = await browser.newContext();
  const setorCtx = await browser.newContext();
  const carrinhoCtx = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const camareiraCtx = await browser.newContext({ viewport: { width: 412, height: 915 } });

  const nir = await nirCtx.newPage();
  const setor = await setorCtx.newPage();
  const carrinho = await carrinhoCtx.newPage();
  const camareira = await camareiraCtx.newPage();

  await login(nir, NIR);
  await nir.goto('/painel');
  await login(setor, SETOR_PA);
  await setor.goto('/reservas');

  // Setor cria o pedido
  await setor.getByRole('button', { name: 'Nova reserva' }).click();
  const dialogo = setor.getByRole('dialog');
  await dialogo.locator('#res-atendimento').fill(`91${Date.now() % 1e8}`);
  await dialogo.locator('#res-nome').fill(PACIENTE);
  await dialogo.locator('#res-nascimento').fill('1990-02-01');
  await dialogo.locator('#res-medico').fill('Dr. E2E');
  const selects = dialogo.getByRole('combobox');
  await selects.nth(0).click(); // setor de origem
  await setor.getByRole('option', { name: 'Pronto Atendimento' }).first().click();
  await selects.nth(2).click(); // tipo de leito
  await setor.getByRole('option', { name: 'CRM' }).first().click();
  await selects.nth(3).click(); // convênio
  await setor.getByRole('option', { name: 'SUS' }).first().click();
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await expect(setor.getByText('Reserva criada.')).toBeVisible();

  // NIR vê o pedido em tempo real (< 5 s, RNF03)
  await expect(nir.getByText(PACIENTE).first()).toBeVisible({ timeout: 5000 });
  await expect(nir.getByText(/^A triar/).first()).toBeVisible();

  // NIR associa leito Sujo PA-02 (RN06: confirma o estado visto no MV)
  await nir.getByRole('button', { name: 'Definir leito' }).first().click();
  await nir.locator('#leito-busca').fill('PA-02');
  await nir.getByRole('button', { name: /PA-02/ }).first().click();
  await nir.getByRole('button', { name: 'Associar leito' }).click();
  await expect(nir.getByText(/Leito PA-02 associado/)).toBeVisible();

  // Setor vê a evolução em tempo real
  await expect(setor.getByText('PA-02')).toBeVisible({ timeout: 5000 });

  // Carrinho (quiosque): crachá por nome, limpeza por código digitado (RF37)
  await login(carrinho, CARRINHO);
  await carrinho.goto('/carrinho');
  await expect(carrinho.getByText('Leia seu crachá')).toBeVisible();
  await carrinho.getByRole('button', { name: 'Maria da Silva' }).click();
  await expect(carrinho.getByText('Crachá lido')).toBeVisible();
  await carrinho.getByRole('button', { name: 'Digitar' }).click();
  await carrinho.locator('#manual-codigo').fill('PA-02');
  await carrinho.getByRole('button', { name: 'Registrar' }).click();
  await expect(carrinho.getByText('Em limpeza — PA-02')).toBeVisible();

  // NIR vê o leito em limpeza em tempo real
  await expect(nir.getByText('Em limpeza').first()).toBeVisible({ timeout: 5000 });

  // Fim da limpeza: mesmo leito, escolhe o tipo (RN09)
  await carrinho.getByRole('button', { name: 'Digitar' }).click();
  await carrinho.locator('#manual-codigo').fill('PA-02');
  await carrinho.getByRole('button', { name: 'Registrar' }).click();
  await carrinho.getByRole('button', { name: 'Limpeza de leito' }).click();
  await expect(carrinho.getByText('Limpo — PA-02')).toBeVisible();

  // Camareira veste o leito (fim → Atendida, RN16)
  await login(camareira, CAMAREIRA);
  await camareira.goto('/vestir');
  await expect(camareira.getByText('A vestir')).toBeVisible();
  const cartaoPa02 = camareira.locator('div.rounded-md.border', { hasText: 'PA-02' });
  await cartaoPa02.getByRole('button', { name: 'Iniciar vestir' }).click();
  await expect(camareira.getByText('Vestir iniciado no leito PA-02')).toBeVisible();
  await cartaoPa02.getByRole('button', { name: 'Finalizar vestir' }).click();
  await expect(camareira.getByText(/pronto/)).toBeVisible();

  // NIR e setor veem a reserva Atendida em tempo real
  await expect(nir.getByText('Atendidas nas últimas 24 h')).toBeVisible({ timeout: 5000 });
  await expect(setor.getByText('Atendida').first()).toBeVisible({ timeout: 5000 });

  await nirCtx.close();
  await setorCtx.close();
  await carrinhoCtx.close();
  await camareiraCtx.close();
});
