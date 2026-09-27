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

const idAdmin = '00000000-0000-4000-8000-000000000016';

let app: FastifyInstance;

interface Resposta {
  statusCode: number;
  json(): Record<string, unknown>;
}

async function login(email: string, senha: string): Promise<Resposta> {
  return app.inject({ method: 'POST', url: '/auth/login', payload: { email, senha } }) as unknown as Resposta;
}

interface TokenSet {
  accessToken: string;
  refreshToken: string;
  trocarSenha?: boolean;
}

async function tokens(email: string, senha: string): Promise<TokenSet> {
  const res = await login(email, senha);
  const corpo = res.json() as TokenSet;
  return { accessToken: corpo.accessToken, refreshToken: corpo.refreshToken, trocarSenha: corpo.trocarSenha };
}

function autenticado(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  app = await buildApp(false);
});

beforeEach(async () => {
  await prepararBase();
  const hash = await hashSenha('Senha1234');
  await ownerPool.query(
    'UPDATE app.usuario SET senha_hash = $1, trocar_senha = false WHERE id IN ($2, $3, $4, $5, $6)',
    [hash, ids.uNir, ids.uSetorPa, ids.uSetorAlas, ids.uCamareira, ids.uCarrinho],
  );
  await ownerPool.query(
    'UPDATE app.usuario SET senha_hash = $1, trocar_senha = true WHERE id = $2',
    [await hashSenha('TrocarEsta1'), ids.uSetorPa],
  );
  await ownerPool.query(
    "INSERT INTO app.usuario (id, nome, email, senha_hash, perfil) VALUES ($1, 'Administrador', 'admin@t.local', $2, 'ADMIN')",
    [idAdmin, hash],
  );
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await ownerPool.end();
});

describe('Login (RF01)', () => {
  it('recusa credenciais inválidas', async () => {
    const res = await login('nir@t.local', 'errada');
    expect(res.statusCode).toBe(401);
    expect(res.json().codigo).toBe('CREDENCIAIS_INVALIDAS');
  });

  it('autentica com e-mail/senha e devolve perfil e setores', async () => {
    const res = await login('nir@t.local', 'Senha1234');
    expect(res.statusCode).toBe(200);
    const corpo = res.json() as { usuario: { perfil: string; setores: string[] }; trocarSenha: boolean };
    expect(corpo.usuario.perfil).toBe('NIR');
    expect(corpo.usuario.setores).toEqual([]);
    expect(corpo.trocarSenha).toBe(false);
  });

  it('recusa usuário desativado (RF02)', async () => {
    await ownerPool.query('UPDATE app.usuario SET ativo = false WHERE id = $1', [ids.uCamareira]);
    const res = await login('cam@t.local', 'Senha1234');
    expect(res.statusCode).toBe(401);
    expect(res.json().codigo).toBe('USUARIO_INATIVO');
  });
});

describe('Troca obrigatória de senha (RF03)', () => {
  it('bloqueia outras rotas até trocar a senha', async () => {
    const { accessToken } = await tokens('setor1@t.local', 'TrocarEsta1');
    expect((await tokens('setor1@t.local', 'TrocarEsta1')).trocarSenha).toBe(true);

    const res = await app.inject({
      method: 'GET',
      url: '/reservas',
      headers: autenticado(accessToken),
    });
    expect(res.statusCode).toBe(403);
    expect((res.json() as { codigo: string }).codigo).toBe('TROCA_OBRIGATORIA');
  });

  it('permite trocar a senha e libera as rotas (RF04)', async () => {
    const { accessToken } = await tokens('setor1@t.local', 'TrocarEsta1');

    const negada = await app.inject({
      method: 'POST',
      url: '/auth/trocar-senha',
      headers: autenticado(accessToken),
      payload: { senhaAtual: 'errada', novaSenha: 'NovaSenha123' },
    });
    expect(negada.statusCode).toBe(401);

    const trocada = await app.inject({
      method: 'POST',
      url: '/auth/trocar-senha',
      headers: autenticado(accessToken),
      payload: { senhaAtual: 'TrocarEsta1', novaSenha: 'NovaSenha123' },
    });
    expect(trocada.statusCode).toBe(200);
    const corpo = trocada.json() as { accessToken: string };
    expect(corpo.accessToken).toBeTruthy();

    const liberada = await app.inject({
      method: 'GET',
      url: '/reservas',
      headers: autenticado(corpo.accessToken),
    });
    expect(liberada.statusCode).toBe(200);

    const relogin = await login('setor1@t.local', 'NovaSenha123');
    expect(relogin.statusCode).toBe(200);
  });

  it('exige no mínimo 8 caracteres (RNF07)', async () => {
    const { accessToken } = await tokens('setor1@t.local', 'TrocarEsta1');
    const res = await app.inject({
      method: 'POST',
      url: '/auth/trocar-senha',
      headers: autenticado(accessToken),
      payload: { senhaAtual: 'TrocarEsta1', novaSenha: 'curta12' },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('Sessão (refresh, RF06)', () => {
  it('renova tokens com o refresh token', async () => {
    const { refreshToken } = await tokens('nir@t.local', 'Senha1234');
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    });
    expect(res.statusCode).toBe(200);
    const corpo = res.json() as TokenSet;
    expect(corpo.accessToken).toBeTruthy();
    expect(corpo.refreshToken).toBeTruthy();
    expect(corpo.refreshToken).not.toBe(refreshToken);
  });

  it('recusa usar o access token como refresh', async () => {
    const { accessToken } = await tokens('nir@t.local', 'Senha1234');
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: accessToken },
    });
    expect(res.statusCode).toBe(401);
  });

  it('carrinho (Higienização) recebe sessão longa (RF06)', async () => {
    await ownerPool.query(
      "UPDATE app.usuario SET senha_hash = $1 WHERE id = $2",
      [await hashSenha('Senha1234'), ids.uCarrinho],
    );
    const { refreshToken } = await tokens('car@t.local', 'Senha1234');
    const conteudo = app.jwt.verify(refreshToken) as { exp: number; iat: number };
    const duracaoDias = (conteudo.exp - conteudo.iat) / 86400;
    expect(duracaoDias).toBeGreaterThan(29);
  });
});

describe('Usuários pelo Administrador (RF02, RF03)', () => {
  it('cria usuário de setor com senha provisória e obrigação de troca', async () => {
    const admin = await tokens('admin@t.local', 'Senha1234');
    const res = await app.inject({
      method: 'POST',
      url: '/usuarios',
      headers: autenticado(admin.accessToken),
      payload: {
        nome: 'Enfermagem CEMAI',
        email: 'cemai@t.local',
        perfil: 'SETOR',
        setores: [ids.setorPa],
      },
    });
    expect(res.statusCode).toBe(200);
    const corpo = res.json() as { id: string; senhaProvisoria: string };
    expect(corpo.id).toBeTruthy();
    expect(corpo.senhaProvisoria.length).toBeGreaterThanOrEqual(8);

    const noBanco = await ownerPool.query(
      'SELECT trocar_senha FROM app.usuario WHERE id = $1',
      [corpo.id],
    );
    expect(noBanco.rows[0]?.trocar_senha).toBe(true);

    const novoLogin = await login('cemai@t.local', corpo.senhaProvisoria);
    expect(novoLogin.statusCode).toBe(200);
  });

  it('redefine senha de terceiros (RF03)', async () => {
    const admin = await tokens('admin@t.local', 'Senha1234');
    const res = await app.inject({
      method: 'POST',
      url: `/usuarios/${ids.uCamareira}/senha`,
      headers: autenticado(admin.accessToken),
    });
    expect(res.statusCode).toBe(200);
    const corpo = res.json() as { senhaProvisoria: string };

    const relogin = await login('cam@t.local', corpo.senhaProvisoria);
    expect(relogin.statusCode).toBe(200);
    expect((relogin.json() as TokenSet).trocarSenha).toBe(true);
  });

  it('setor não gerencia usuários (matriz seção 7)', async () => {
    const setor = await tokens('setor2@t.local', 'Senha1234');
    const res = await app.inject({
      method: 'GET',
      url: '/usuarios',
      headers: autenticado(setor.accessToken),
    });
    expect(res.statusCode).toBe(403);
  });
});

describe('Gate de perfil na API (RF05)', () => {
  it('setor não define prioridade', async () => {
    const nir = await tokens('nir@t.local', 'Senha1234');
    const criada = await app.inject({
      method: 'POST',
      url: '/reservas',
      headers: autenticado(nir.accessToken),
      payload: {
        setorOrigemId: ids.setorPa,
        atendimento: '424242',
        nomePaciente: 'Paciente Teste',
        dataNascimento: '1980-05-10',
        sexo: 'M',
        tipoLeitoId: ids.tipoCrm,
        convenioId: ids.convenioSus,
        medico: 'Dr. Teste',
      },
    });
    expect(criada.statusCode).toBe(200);
    const { id: reservaId } = criada.json() as { id: string };

    const setor = await tokens('setor2@t.local', 'Senha1234');
    const res = await app.inject({
      method: 'PATCH',
      url: `/reservas/${reservaId}/prioridade`,
      headers: autenticado(setor.accessToken),
      payload: { prioridade: 1 },
    });
    expect(res.statusCode).toBe(403);
    expect((res.json() as { codigo: string }).codigo).toBe('PERFIL_SEM_PERMISSAO');
  });

  it('setor não consulta a fila (matriz seção 7)', async () => {
    const setor = await tokens('setor2@t.local', 'Senha1234');
    const res = await app.inject({
      method: 'GET',
      url: '/fila',
      headers: autenticado(setor.accessToken),
    });
    expect(res.statusCode).toBe(403);
  });
});
