import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(aqui, '../../../.env') });

const urlBancoApp = new URL(process.env.DATABASE_URL_APP ?? 'postgres://localhost/hsc');
urlBancoApp.pathname = '/hsc_reservas_test';
process.env.DATABASE_URL_APP = urlBancoApp.toString();

const { buildApp } = await import('../src/app');
const { pool } = await import('../src/db/pool');
const { hashSenha } = await import('../src/auth/senhas');
const { ownerPool, ids, prepararBase } = await import('../../../db/tests/helpers');

let app: FastifyInstance;
const tokens: Record<string, string> = {};

async function login(email: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, senha: 'Senha1234' },
  });
  return res.json().accessToken as string;
}

function com(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  app = await buildApp(false);
});

beforeEach(async () => {
  await prepararBase();
  const hash = await hashSenha('Senha1234');
  await ownerPool.query('UPDATE app.usuario SET senha_hash = $1, trocar_senha = false', [hash]);
  tokens.nir = await login('nir@t.local');
  tokens.camareira = await login('cam@t.local');
  tokens.carrinho = await login('car@t.local');
  tokens.gestao = await login('gestao@t.local');
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await ownerPool.end();
});

describe('Demandas', () => {
  it('camareira designa leito para o carrinho, que vê a demanda sem dados de paciente', async () => {
    const carrinhos = await app.inject({
      method: 'GET',
      url: '/demandas/carrinhos',
      headers: com(tokens.camareira),
    });
    expect(carrinhos.json()).toEqual([{ id: ids.uCarrinho, nome: 'Carrinho' }]);

    const designar = await app.inject({
      method: 'POST',
      url: '/demandas/limpeza',
      headers: com(tokens.camareira),
      payload: {
        leitoId: ids.leitos.L1,
        carrinhoId: ids.uCarrinho,
        colaboradorToken: ids.tokenCam,
      },
    });
    expect(designar.statusCode).toBe(200);

    const doCarrinho = await app.inject({
      method: 'GET',
      url: '/demandas/carrinho',
      headers: com(tokens.carrinho),
    });
    const linhas = doCarrinho.json();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ leito: '101A', designada_por: 'Beatriz' });
    expect(JSON.stringify(linhas)).not.toMatch(/nome_paciente|atendimento/);

    const situacao = await app.inject({
      method: 'GET',
      url: '/leitos/situacao',
      headers: com(tokens.camareira),
    });
    const l1 = situacao.json().find((l: { leito: string }) => l.leito === '101A');
    expect(l1).toMatchObject({ demanda_carrinho: 'Carrinho', demanda_camareira: 'Beatriz' });

    await app.inject({
      method: 'POST',
      url: '/demandas/limpeza',
      headers: com(tokens.camareira),
      payload: {
        leitoId: ids.leitos.L2,
        carrinhoId: ids.uCarrinho,
        colaboradorToken: ids.tokenCam,
      },
    });
    const soUm = await app.inject({
      method: 'GET',
      url: '/demandas/carrinho',
      headers: com(tokens.carrinho),
    });
    expect(soUm.json().map((d: { leito: string }) => d.leito)).toEqual(['101A']);

    const inicio = await app.inject({
      method: 'POST',
      url: '/execucoes/limpeza',
      headers: com(tokens.carrinho),
      payload: { leitoRef: ids.tokens.L1, colaboradorToken: ids.tokenColA },
    });
    expect(inicio.statusCode).toBe(200);
    const durante = await app.inject({
      method: 'GET',
      url: '/demandas/carrinho',
      headers: com(tokens.carrinho),
    });
    expect(durante.json()).toEqual([]);
    const hoje = new Date().toISOString().slice(0, 10);
    const esperas = await app.inject({
      method: 'GET',
      url: `/relatorios/esperas?de=${hoje}&ate=${hoje}`,
      headers: com(tokens.gestao),
    });
    expect(esperas.json().higienizacao).toHaveLength(1);
    expect(esperas.json().higienizacao[0]).toMatchObject({
      leito: '101A',
      carrinho: 'Carrinho',
      camareira: 'Beatriz',
      espera_minutos: 0,
    });

    const gestao = await app.inject({
      method: 'POST',
      url: '/demandas/vestir',
      headers: com(tokens.gestao),
      payload: { leitoId: ids.leitos.L3, colaboradorToken: ids.tokenCam },
    });
    expect(gestao.statusCode).toBe(403);
  });
});
