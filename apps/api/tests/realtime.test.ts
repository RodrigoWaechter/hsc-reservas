import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Server as HttpServer } from 'node:http';
import { io as clienteIo, type Socket } from 'socket.io-client';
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
const { anexarSocketIo } = await import('../src/realtime/soquete');
const { iniciarOuvinteRealtime } = await import('../src/realtime/ouvinte');
const { hashSenha } = await import('../src/auth/senhas');
const { ownerPool, ids, prepararBase } = await import('../../../db/tests/helpers');

let app: FastifyInstance;
let io: ReturnType<typeof anexarSocketIo>;
let pararOuvinte: () => void;
let porta = 0;

interface TokenSet {
  accessToken: string;
}

async function token(email: string, senha: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, senha },
  });
  const corpo = res.json() as TokenSet;
  return corpo.accessToken;
}

function conectar(token: string): Socket {
  return clienteIo(`http://127.0.0.1:${porta}`, {
    auth: { token },
    transports: ['websocket'],
  });
}

function aguardarEvento<T>(soquete: Socket, evento: string, tempoMaximo = 2000): Promise<T> {
  return new Promise<T>((resolve, rejeitar) => {
    const cronometro = setTimeout(() => rejeitar(new Error(`sem ${evento}`)), tempoMaximo);
    soquete.once(evento, (dados: T) => {
      clearTimeout(cronometro);
      resolve(dados);
    });
  });
}

interface PayloadAtualizacao {
  tabela: string;
  op: string;
  id: string;
  setor?: string;
}

beforeAll(async () => {
  app = await buildApp(false);
  io = anexarSocketIo(app, app.server as HttpServer);
  pararOuvinte = iniciarOuvinteRealtime(io);
  await app.listen({ port: 0, host: '127.0.0.1' });
  const endereco = app.server.address();
  porta = typeof endereco === 'object' && endereco !== null ? endereco.port : 0;
});

beforeEach(async () => {
  await prepararBase();
  const hash = await hashSenha('Senha1234');
  await ownerPool.query(
    'UPDATE app.usuario SET senha_hash = $1 WHERE id IN ($2, $3, $4)',
    [hash, ids.uNir, ids.uSetorPa, ids.uCarrinho],
  );
});

afterAll(async () => {
  pararOuvinte();
  await app.close();
  io.close();
  await pool.end();
  await ownerPool.end();
});

describe('Tempo real (RNF03)', () => {
  it('mudança de reserva chega ao NIR e ao setor em menos de 1 s', async () => {
    const tokenNir = await token('nir@t.local', 'Senha1234');
    const tokenSetor = await token('setor1@t.local', 'Senha1234');

    const soqueteNir = conectar(tokenNir);
    const soqueteSetor = conectar(tokenSetor);

    const syncNir = aguardarEvento<{ reservas: unknown[] }>(soqueteNir, 'sync');
    const syncSetor = aguardarEvento<{ reservas: unknown[] }>(soqueteSetor, 'sync');
    const [snapshotNir, snapshotSetor] = await Promise.all([syncNir, syncSetor]);
    expect(Array.isArray(snapshotNir.reservas)).toBe(true);
    expect(Array.isArray(snapshotSetor.reservas)).toBe(true);
    expect(snapshotSetor.reservas.length).toBe(0);

    const eventoNir = aguardarEvento<PayloadAtualizacao>(soqueteNir, 'atualizacao');
    const eventoSetor = aguardarEvento<PayloadAtualizacao>(soqueteSetor, 'atualizacao');

    const inicio = Date.now();
    const criada = await app.inject({
      method: 'POST',
      url: '/reservas',
      headers: { authorization: `Bearer ${tokenNir}` },
      payload: {
        setorOrigemId: ids.setorPa,
        atendimento: '787878',
        nomePaciente: 'Paciente Realtime',
        dataNascimento: '1980-05-10',
        sexo: 'M',
        tipoLeitoId: ids.tipoCrm,
        convenioId: ids.convenioSus,
        medico: 'Dr. Teste',
      },
    });
    expect(criada.statusCode).toBe(200);

    const [nir, setor] = await Promise.all([eventoNir, eventoSetor]);
    const decorrido = Date.now() - inicio;

    expect(nir.tabela).toBe('reserva');
    expect(setor.tabela).toBe('reserva');
    expect(setor.setor).toBe(ids.setorPa);
    expect(decorrido).toBeLessThan(1000);

    soqueteNir.disconnect();
    soqueteSetor.disconnect();
  });

  it('recusa conexão sem token', async () => {
    const soquete = conectar('');
    const erro = await aguardarEvento<Error>(soquete, 'connect_error');
    expect(erro).toBeTruthy();
    soquete.disconnect();
  });
});
