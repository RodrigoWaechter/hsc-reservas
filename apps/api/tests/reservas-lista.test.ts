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

let tokenNir = '';

beforeAll(async () => {
  app = await buildApp(false);
});

beforeEach(async () => {
  await prepararBase();
  const hash = await hashSenha('Senha1234');
  await ownerPool.query(
    'UPDATE app.usuario SET senha_hash = $1, trocar_senha = false WHERE id = $2',
    [hash, ids.uNir],
  );
  const res = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email: 'nir@t.local', senha: 'Senha1234' },
  });
  tokenNir = res.json().accessToken;
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await ownerPool.end();
});

describe('Listagem de reservas com campos opcionais (Externo)', () => {
  it('lista e detalha reserva Externo criada só com nome (RF15)', async () => {
    const criacao = await app.inject({
      method: 'POST',
      url: '/reservas',
      headers: { authorization: `Bearer ${tokenNir}` },
      payload: {
        setorOrigemId: ids.setorExterno,
        nomePaciente: 'Paciente Externo Lista',
      },
    });
    expect(criacao.statusCode).toBe(200);
    const { id } = criacao.json();

    const lista = await app.inject({
      method: 'GET',
      url: '/reservas',
      headers: { authorization: `Bearer ${tokenNir}` },
    });
    expect(lista.statusCode).toBe(200);
    const linhas = lista.json() as Array<Record<string, unknown>>;
    const reserva = linhas.find((r) => r.id === id);
    expect(reserva).toBeDefined();
    expect(reserva?.nome_paciente).toBe('Paciente Externo Lista');
    expect(reserva?.tipo_leito).toBeNull();
    expect(reserva?.convenio).toBeNull();

    const detalhe = await app.inject({
      method: 'GET',
      url: `/reservas/${id}`,
      headers: { authorization: `Bearer ${tokenNir}` },
    });
    expect(detalhe.statusCode).toBe(200);
    expect(detalhe.json().reserva.tipo_leito).toBeNull();
  });
});
