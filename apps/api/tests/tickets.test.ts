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

const uGestaoManutencao = '00000000-0000-4000-8000-000000000031';
const uOficina = '00000000-0000-4000-8000-000000000032';

// JPEG mínimo (assinatura FF D8 FF).
const FOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);
const FOTO_DATA_URL = `data:image/jpeg;base64,${FOTO.toString('base64')}`;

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
  const eletrica = await ownerPool.query("SELECT id FROM app.oficina WHERE nome = 'Elétrica'");
  await ownerPool.query(
    `INSERT INTO app.usuario (id, nome, email, senha_hash, perfil, trocar_senha, oficina_id) VALUES
      ($1, 'Gestão Manutenção', 'gm@t.local', 'x', 'GESTAO_MANUTENCAO', false, NULL),
      ($2, 'Oficina Elétrica', 'eletrica@t.local', 'x', 'OFICINA', false, $3)`,
    [uGestaoManutencao, uOficina, eletrica.rows[0].id],
  );
  const hash = await hashSenha('Senha1234');
  await ownerPool.query('UPDATE app.usuario SET senha_hash = $1, trocar_senha = false', [hash]);
  tokens.camareira = await login('cam@t.local');
  tokens.gestaoManutencao = await login('gm@t.local');
  tokens.oficina = await login('eletrica@t.local');
  tokens.gestaoHig = await login('gestao@t.local');
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await ownerPool.end();
});

describe('Tickets (API)', () => {
  it('camareira abre com foto; gestão encaminha; oficina vê a foto e a própria oficina', async () => {
    const aberto = await app.inject({
      method: 'POST',
      url: '/tickets',
      headers: com(tokens.camareira),
      payload: {
        leitoId: ids.leitos.L1,
        descricao: 'Tomada solta',
        colaboradorToken: ids.tokenCam,
      },
    });
    expect(aberto.statusCode).toBe(200);
    const { id, numero } = aberto.json() as { id: string; numero: number };
    expect(numero).toBeGreaterThan(0);

    const foto = await app.inject({
      method: 'POST',
      url: `/tickets/${id}/fotos`,
      headers: com(tokens.camareira),
      payload: { etapa: 'ABERTURA', imagem: FOTO_DATA_URL },
    });
    expect(foto.statusCode).toBe(200);
    const fotoId = (foto.json() as { id: string }).id;

    const falsa = await app.inject({
      method: 'POST',
      url: `/tickets/${id}/fotos`,
      headers: com(tokens.camareira),
      payload: { etapa: 'ABERTURA', imagem: 'data:text/html;base64,PGh0bWw+' },
    });
    expect(falsa.statusCode).toBe(400);

    // A camareira não vê tickets, nem o que acabou de abrir.
    for (const url of ['/tickets', `/tickets/${id}`, `/tickets/${id}/fotos/${fotoId}`, '/oficinas']) {
      const res = await app.inject({ method: 'GET', url, headers: com(tokens.camareira) });
      expect(res.statusCode).toBe(403);
    }

    // Antes de encaminhar, a oficina não enxerga o ticket.
    const antes = await app.inject({ method: 'GET', url: '/tickets', headers: com(tokens.oficina) });
    expect(antes.json()).toEqual([]);

    const oficinas = await app.inject({
      method: 'GET',
      url: '/oficinas',
      headers: com(tokens.gestaoManutencao),
    });
    const eletrica = (oficinas.json() as { id: string; nome: string }[]).find(
      (o) => o.nome === 'Elétrica',
    );
    const encaminhar = await app.inject({
      method: 'POST',
      url: `/tickets/${id}/encaminhar`,
      headers: com(tokens.gestaoManutencao),
      payload: { oficinaId: eletrica?.id },
    });
    expect(encaminhar.statusCode).toBe(204);

    const daOficina = await app.inject({
      method: 'GET',
      url: '/tickets',
      headers: com(tokens.oficina),
    });
    expect(daOficina.json()).toHaveLength(1);
    expect(daOficina.json()[0]).toMatchObject({
      numero,
      estado: 'ENCAMINHADO',
      leito: '101A',
      oficina: 'Elétrica',
      aberto_por_nome: 'Beatriz',
      fotos: 1,
    });

    const minha = await app.inject({ method: 'GET', url: '/oficinas', headers: com(tokens.oficina) });
    expect(
      (minha.json() as { nome: string; minha: boolean }[]).filter((o) => o.minha).map((o) => o.nome),
    ).toEqual(['Elétrica']);

    const baixada = await app.inject({
      method: 'GET',
      url: `/tickets/${id}/fotos/${fotoId}`,
      headers: com(tokens.oficina),
    });
    expect(baixada.statusCode).toBe(200);
    expect(baixada.headers['content-type']).toBe('image/jpeg');
    expect(baixada.rawPayload.equals(FOTO)).toBe(true);

    const detalhe = await app.inject({
      method: 'GET',
      url: `/tickets/${id}`,
      headers: com(tokens.gestaoHig),
    });
    expect(detalhe.json().eventos.map((e: { tipo: string }) => e.tipo)).toEqual([
      'ABERTO',
      'ENCAMINHADO',
    ]);

    // Gestão da higienização acompanha, mas não encaminha.
    const semPermissao = await app.inject({
      method: 'POST',
      url: `/tickets/${id}/encaminhar`,
      headers: com(tokens.gestaoHig),
      payload: { oficinaId: eletrica?.id },
    });
    expect(semPermissao.statusCode).toBe(403);
  });

  it('gestão da higienização registra no sistema interno', async () => {
    const aberto = await app.inject({
      method: 'POST',
      url: '/tickets',
      headers: com(tokens.camareira),
      payload: {
        leitoId: ids.leitos.L1,
        descricao: 'Grade da cama solta',
        colaboradorToken: ids.tokenCam,
      },
    });
    const { id } = aberto.json() as { id: string };
    const registrar = (token: string, payload: object) =>
      app.inject({ method: 'POST', url: `/tickets/${id}/registrar`, headers: com(token), payload });

    expect((await registrar(tokens.oficina, { protocolo: 'OS 1' })).statusCode).toBe(403);
    expect((await registrar(tokens.gestaoHig, { protocolo: 'OS 77' })).statusCode).toBe(204);

    const detalhe = await app.inject({
      method: 'GET',
      url: `/tickets/${id}`,
      headers: com(tokens.gestaoHig),
    });
    expect(detalhe.json()).toMatchObject({ estado: 'REGISTRADO', protocolo_externo: 'OS 77' });
    expect((await registrar(tokens.gestaoHig, {})).statusCode).toBe(409);

    const lista = async (): Promise<string[]> => {
      const res = await app.inject({ method: 'GET', url: '/tickets', headers: com(tokens.gestaoHig) });
      return (res.json() as { id: string }[]).map((t) => t.id);
    };
    expect(await lista()).toContain(id);
    await ownerPool.query(
      "UPDATE app.ticket SET encerrado_em = now() - interval '61 days' WHERE id = $1",
      [id],
    );
    expect(await lista()).not.toContain(id);
  });

  it('id inválido na rota responde 404, não 500', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/tickets/nao-e-uuid',
      headers: com(tokens.gestaoManutencao),
    });
    expect(res.statusCode).toBe(404);
  });
});
