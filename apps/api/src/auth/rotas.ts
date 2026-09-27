import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../db/pool';
import { emTransacao, comContextoDoUsuario, chamar } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import type { Perfil } from '../lib/perfis';
import { exigirAutenticacao } from './guardas';
import { conferirSenha, hashSenha } from './senhas';
import { emitirTokens, verificarToken } from './tokens';

const EntradaLogin = z.object({
  email: z.string().trim().toLowerCase().min(3),
  senha: z.string().min(1),
});

const EntradaRefresh = z.object({
  refreshToken: z.string().min(1),
});

const EntradaTroca = z.object({
  senhaAtual: z.string().min(1),
  novaSenha: z.string().min(8, 'A senha deve ter no mínimo 8 caracteres (RNF07)'),
});

interface LinhaLogin {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
  trocar_senha: boolean;
  senha_hash: string;
}

async function buscarSetores(usuarioId: string): Promise<string[]> {
  return emTransacao(async (c) => {
    await c.query('SELECT set_config($1, $2, true)', ['app.user_id', usuarioId]);
    const res = await c.query<{ setor_id: string }>(
      'SELECT us.setor_id::text AS setor_id FROM app.usuario_setor us WHERE us.usuario_id = $1',
      [usuarioId],
    );
    return res.rows.map((r) => r.setor_id);
  });
}

async function buscarUsuario(usuarioId: string): Promise<LinhaLogin | null> {
  const res = await pool.query<LinhaLogin>(
    `SELECT id, nome, email, perfil::text AS perfil, ativo, trocar_senha, senha_hash
     FROM app.usuario WHERE id = $1`,
    [usuarioId],
  );
  return res.rows[0] ?? null;
}

export default async function registrarRotasAuth(app: FastifyInstance): Promise<void> {
  app.post('/auth/login', async (req, reply) => {
    const corpo = EntradaLogin.parse(req.body);
    const linha = await buscarUsuarioPorEmail(corpo.email);
    const senhaOk = linha ? await conferirSenha(corpo.senha, linha.senha_hash) : false;
    if (!linha || !senhaOk) {
      throw new ErroApp('CREDENCIAIS_INVALIDAS', 'E-mail ou senha incorretos', 401);
    }
    if (!linha.ativo) {
      throw new ErroApp('USUARIO_INATIVO', 'Usuário desativado. Procure o Administrador', 401);
    }
    const setores = await buscarSetores(linha.id);
    const tokens = emitirTokens(app, linha.id, linha.trocar_senha, linha.perfil);
    return reply.send({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      trocarSenha: linha.trocar_senha,
      usuario: {
        id: linha.id,
        nome: linha.nome,
        email: linha.email,
        perfil: linha.perfil,
        setores,
      },
    });
  });

  app.post('/auth/refresh', async (req, reply) => {
    const corpo = EntradaRefresh.parse(req.body);
    const conteudo = verificarToken(app, corpo.refreshToken);
    if (!conteudo || conteudo.typ !== 'refresh') {
      throw new ErroApp('TOKEN_INVALIDO', 'Sessão expirada, faça login novamente', 401);
    }
    const linha = await buscarUsuario(conteudo.sub);
    if (!linha || !linha.ativo) {
      throw new ErroApp('USUARIO_INATIVO', 'Usuário inexistente ou desativado', 401);
    }
    const setores = await buscarSetores(linha.id);
    const tokens = emitirTokens(app, linha.id, linha.trocar_senha, linha.perfil);
    return reply.send({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      trocarSenha: linha.trocar_senha,
      usuario: {
        id: linha.id,
        nome: linha.nome,
        email: linha.email,
        perfil: linha.perfil,
        setores,
      },
    });
  });

  app.post(
    '/auth/trocar-senha',
    { preHandler: exigirAutenticacao, config: { trocaPermitida: true } },
    async (req, reply) => {
      const corpo = EntradaTroca.parse(req.body);
      const usuarioId = req.usuario?.id;
      if (!usuarioId) {
        throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
      }
      const linha = await buscarUsuario(usuarioId);
      if (!linha) {
        throw new ErroApp('USUARIO_INATIVO', 'Usuário inexistente ou desativado', 401);
      }
      if (!(await conferirSenha(corpo.senhaAtual, linha.senha_hash))) {
        throw new ErroApp('CREDENCIAIS_INVALIDAS', 'Senha atual incorreta', 401);
      }
      const hash = await hashSenha(corpo.novaSenha);
      const perfil = await comContextoDoUsuario(usuarioId, async (c, ctx) => {
        await chamar(c, 'trocar_senha_propria', [hash]);
        return ctx.perfil;
      });
      const tokens = emitirTokens(app, usuarioId, false, perfil);
      return reply.send(tokens);
    },
  );

  app.get(
    '/auth/me',
    { preHandler: exigirAutenticacao, config: { trocaPermitida: true } },
    async (req) => {
      const usuarioId = req.usuario?.id;
      if (!usuarioId) {
        throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
      }
      return comContextoDoUsuario(usuarioId, async (c, ctx) => {
        const u = await c.query<{ nome: string; email: string; trocar_senha: boolean }>(
          'SELECT nome, email, trocar_senha FROM app.usuario WHERE id = $1',
          [ctx.id],
        );
        const linha = u.rows[0];
        return {
          usuario: {
            id: ctx.id,
            nome: linha?.nome ?? '',
            email: linha?.email ?? '',
            perfil: ctx.perfil,
            setores: ctx.setores,
          },
          trocarSenha: linha?.trocar_senha ?? false,
        };
      });
    },
  );

  app.post('/auth/logout', { preHandler: exigirAutenticacao, config: { trocaPermitida: true } }, async (_req, reply) => {
    return reply.code(204).send();
  });
}

async function buscarUsuarioPorEmail(email: string): Promise<LinhaLogin | null> {
  const res = await pool.query<LinhaLogin>(
    `SELECT id, nome, email, perfil::text AS perfil, ativo, trocar_senha, senha_hash
     FROM app.usuario WHERE lower(email) = lower($1)`,
    [email],
  );
  return res.rows[0] ?? null;
}
