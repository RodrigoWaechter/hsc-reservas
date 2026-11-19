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
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await ownerPool.end();
});

describe('Checklist da camareira e planilha de tempos', () => {
  it('limpeza + vestir com checklist aparecem na planilha de tempos', async () => {
    const limpeza = await app.inject({
      method: 'POST',
      url: '/execucoes/limpeza',
      headers: com(tokens.carrinho),
      payload: { leitoRef: ids.tokens.L1, colaboradorToken: ids.tokenColA },
    });
    expect(limpeza.statusCode).toBe(200);
    const fimLimpeza = await app.inject({
      method: 'POST',
      url: '/execucoes/limpeza/fim',
      headers: com(tokens.carrinho),
      payload: { leitoRef: ids.tokens.L1, colaboradorToken: ids.tokenColA, tipoLimpeza: 'LEITO' },
    });
    expect(fimLimpeza.statusCode).toBe(200);

    const vestir = await app.inject({
      method: 'POST',
      url: '/execucoes/vestir',
      headers: com(tokens.camareira),
      payload: { leitoRef: ids.tokens.L1, colaboradorToken: ids.tokenCam },
    });
    expect(vestir.statusCode).toBe(200);

    const semChecklist = await app.inject({
      method: 'POST',
      url: '/execucoes/vestir/fim',
      headers: com(tokens.camareira),
      payload: { leitoRef: ids.tokens.L1, colaboradorToken: ids.tokenCam },
    });
    expect(semChecklist.statusCode).toBe(400);

    const ck = await app.inject({
      method: 'GET',
      url: `/execucoes/vestir/checklist?leitoRef=${ids.tokens.L1}`,
      headers: com(tokens.camareira),
    });
    expect(ck.statusCode).toBe(200);
    const modelo = ck.json() as { codigo_documento: string; itens: { ordem: number }[] };
    expect(modelo.codigo_documento).toBe('FRM.8.22.02.004');

    const respostas = modelo.itens.map((i) => ({
      ordem: i.ordem,
      conforme: i.ordem !== 1,
      manutencao: i.ordem === 1,
      observacao: i.ordem === 1 ? 'Lâmpada queimada' : null,
    }));
    const fim = await app.inject({
      method: 'POST',
      url: '/execucoes/vestir/fim',
      headers: com(tokens.camareira),
      payload: {
        leitoRef: ids.tokens.L1,
        colaboradorToken: ids.tokenCam,
        checklist: { respostas },
      },
    });
    expect(fim.statusCode).toBe(200);
    expect(fim.json().manutencao).toBe(1);

    const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    const camareiraBloqueada = await app.inject({
      method: 'GET',
      url: `/relatorios/tempos-higienizacao?de=${hoje}&ate=${hoje}`,
      headers: com(tokens.camareira),
    });
    expect(camareiraBloqueada.statusCode).toBe(403);

    const rel = await app.inject({
      method: 'GET',
      url: `/relatorios/tempos-higienizacao?de=${hoje}&ate=${hoje}`,
      headers: com(tokens.nir),
    });
    expect(rel.statusCode).toBe(200);
    const linhas = rel.json() as Array<Record<string, unknown>>;
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      leito: '101A',
      tipo_limpeza: 'LEITO',
      meta_limpeza: 40,
      meta_vestir: 30,
    });
    expect(linhas[0].termino_vest).not.toBeNull();

    const manut = await ownerPool.query(
      `SELECT k.codigo_documento, r.descricao, r.observacao
       FROM app.checklist k JOIN app.checklist_resposta r ON r.checklist_id = k.id
       WHERE r.manutencao`,
    );
    expect(manut.rows).toEqual([
      {
        codigo_documento: 'FRM.8.22.02.004',
        descricao: 'Luz de cabeceira',
        observacao: 'Lâmpada queimada',
      },
    ]);
    const situacao = await app.inject({
      method: 'GET',
      url: '/leitos/situacao',
      headers: com(tokens.nir),
    });
    const l1 = (situacao.json() as Array<Record<string, unknown>>).find((l) => l.leito === '101A');
    expect(l1).toMatchObject({
      estado: 'PRONTO',
      manutencao_pendente: true,
      nao_conformes_pendentes: 1,
    });

    const gestao = await login('gestao@t.local');
    const lista = await app.inject({
      method: 'GET',
      url: `/relatorios/checklists?de=${hoje}&ate=${hoje}`,
      headers: com(gestao),
    });
    expect(lista.statusCode).toBe(200);
    const checklists = lista.json() as Array<Record<string, unknown>>;
    expect(checklists).toHaveLength(1);
    expect(checklists[0]).toMatchObject({
      leito: '101A',
      codigo_documento: 'FRM.8.22.02.004',
      nao_conformes: 1,
      manutencao: 1,
    });
    const detalhe = await app.inject({
      method: 'GET',
      url: `/relatorios/checklists/${String(checklists[0].id)}`,
      headers: com(gestao),
    });
    const itens = detalhe.json() as Array<Record<string, unknown>>;
    expect(itens).toHaveLength(15);
    expect(itens[0]).toMatchObject({ manutencao: true, observacao: 'Lâmpada queimada' });
    const camareiraNaoVe = await app.inject({
      method: 'GET',
      url: `/relatorios/checklists?de=${hoje}&ate=${hoje}`,
      headers: com(tokens.camareira),
    });
    expect(camareiraNaoVe.statusCode).toBe(403);
  });

  it('situação dos leitos para a camareira, sem dados do paciente', async () => {
    const criada = await app.inject({
      method: 'POST',
      url: '/reservas',
      headers: com(tokens.nir),
      payload: {
        setorOrigemId: ids.setorPa,
        atendimento: '555',
        nomePaciente: 'Paciente Sigiloso',
        dataNascimento: '1980-01-01',
        sexo: 'F',
        tipoLeitoId: ids.tipoCrm,
        convenioId: ids.convenioSus,
        medico: 'Dr. X',
        observacao: 'Vestir com berço',
      },
    });
    expect(criada.statusCode).toBe(200);
    const assoc = await app.inject({
      method: 'POST',
      url: `/reservas/${criada.json().id}/leito`,
      headers: com(tokens.nir),
      payload: { leitoId: ids.leitos.L3, estadoConfirmado: 'LIMPO' },
    });
    expect([200, 204]).toContain(assoc.statusCode);

    const res = await app.inject({
      method: 'GET',
      url: '/leitos/situacao',
      headers: com(tokens.camareira),
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('Paciente Sigiloso');
    expect(res.body).not.toContain('"555"');
    const l3 = (res.json() as Array<Record<string, unknown>>).find((l) => l.leito === '101C');
    expect(l3).toMatchObject({
      estado: 'LIMPO',
      convenio: 'SUS',
      tipo_leito: 'CRM',
      origem: 'Pronto Atendimento',
      reserva_observacao: 'Vestir com berço',
    });

    const limpeza = await app.inject({
      method: 'POST',
      url: '/execucoes/limpeza',
      headers: com(tokens.carrinho),
      payload: { leitoRef: ids.tokens.L1, colaboradorToken: ids.tokenColA },
    });
    expect(limpeza.statusCode).toBe(200);
    const depois = await app.inject({
      method: 'GET',
      url: '/leitos/situacao',
      headers: com(tokens.camareira),
    });
    const l1 = (depois.json() as Array<Record<string, unknown>>).find((l) => l.leito === '101A');
    expect(l1).toMatchObject({
      estado: 'EM_LIMPEZA',
      etapa_aberta: 'LIMPEZA',
      etapa_responsavel: 'Maria',
      etapa_meta_minutos: 40,
    });
    expect(depois.body).not.toContain(ids.tokenColA);

    const carrinho = await app.inject({
      method: 'GET',
      url: '/leitos/situacao',
      headers: com(tokens.carrinho),
    });
    expect(carrinho.statusCode).toBe(403);
  });
});

describe('Perfil da gestão da higienização', () => {
  it('acompanha leitos, tempos e metas, sem dados de paciente', async () => {
    const gestao = await login('gestao@t.local');
    const pode = async (metodo: 'GET' | 'PUT', url: string, payload?: object) =>
      (await app.inject({ method: metodo, url, headers: com(gestao), payload })).statusCode;

    expect(await pode('GET', '/leitos/situacao')).toBe(200);
    expect(await pode('GET', '/relatorios/tempos-higienizacao?de=2026-01-01&ate=2026-12-31')).toBe(
      200,
    );
    expect(await pode('GET', '/colaboradoras')).toBe(200);
    expect(
      await pode('PUT', '/metas/TERMINAL_COMPLETA', { minutosLimpeza: 60, minutosVestir: 30 }),
    ).toBe(204);
    const metas = (
      await app.inject({ method: 'GET', url: '/metas', headers: com(gestao) })
    ).json() as Array<Record<string, unknown>>;
    expect(metas.find((m) => m.tipo_limpeza === 'TERMINAL_COMPLETA')).toMatchObject({
      minutos_limpeza: 60,
      minutos_vestir: 30,
    });

    expect(await pode('GET', '/reservas')).toBe(403);
    expect(await pode('GET', '/execucoes?abertas=1')).toBe(403);
    expect(await pode('GET', '/fila')).toBe(403);
    expect(await pode('GET', '/usuarios')).toBe(403);

    const cam = await app.inject({
      method: 'PUT',
      url: '/metas/LEITO',
      headers: com(tokens.camareira),
      payload: { minutosLimpeza: 10, minutosVestir: 10 },
    });
    expect(cam.statusCode).toBe(403);
  });
});
