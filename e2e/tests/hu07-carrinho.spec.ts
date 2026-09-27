import { ADMIN, CARRINHO, NIR, apiLogin, apiPost, criarReservaApi, dadosBase, leitoPorIdentificacao, login, expect, test } from '../helpers';

// HU07: carrinho em modo quiosque — crachá, início de limpeza com código do
// leito (RF37, marcado como manual), fim com tipo de limpeza (RN09) e erro
// claro para código inexistente (RF40).

const CODIGO = 'E2EH07A';

test('HU07 — carrinho: limpeza completa sem câmera', async ({ page }) => {
  const admin = await apiLogin(ADMIN);
  const nir = await apiLogin(NIR);
  const base = await dadosBase(nir);
  const respostaLeito = await apiPost(admin, '/leitos', {
    setorId: base.setorPa.id,
    identificacao: CODIGO,
  });
  expect(respostaLeito.ok).toBe(true);
  const leito = await leitoPorIdentificacao(admin, CODIGO);
  const rReserva = await criarReservaApi(nir, {
    setorOrigemId: base.setorPa.id,
    tipoLeitoId: base.tipoCrm.id,
    convenioId: base.convenioSus.id,
    nomePaciente: 'Ivo Carrinho',
  });
  const associacao = await apiPost(nir, `/reservas/${rReserva.id}/leito`, {
    leitoId: leito.id,
    estadoConfirmado: 'SUJO',
  });
  expect(associacao.ok).toBe(true);

  await login(page, CARRINHO);
  await page.goto('/carrinho');
  await expect(page.getByText('Leia seu crachá')).toBeVisible();

  // Crachá da higienizadora por toque (equivale à leitura do QR pessoal)
  await page.getByRole('button', { name: 'Maria da Silva' }).click();
  await expect(page.getByText('Crachá lido')).toBeVisible();

  // Código inexistente dá erro claro (RF40)
  await page.getByRole('button', { name: 'Digitar' }).click();
  await page.locator('#manual-codigo').fill('ZZZ99');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText('Não foi possível registrar')).toBeVisible();

  // Início da limpeza no leito Sujo (com demanda de reserva)
  await page.getByRole('button', { name: 'Digitar' }).click();
  await page.locator('#manual-codigo').fill(CODIGO);
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText(`Em limpeza — ${CODIGO}`)).toBeVisible();
  await expect(page.getByText('Reserva em preparação')).toBeVisible();

  // Fim da limpeza: escolhe o tipo em botão grande (RN09)
  await page.getByRole('button', { name: 'Digitar' }).click();
  await page.locator('#manual-codigo').fill(CODIGO);
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText('Escolha o tipo de limpeza')).toBeVisible();
  await page.getByRole('button', { name: 'Terminal completa' }).click();
  await expect(page.getByText(`Limpo — ${CODIGO}`)).toBeVisible();
  await expect(page.getByText('Próxima etapa: vestir')).toBeVisible();
});
