import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comContextoDoUsuario, chamar } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';

const CorpoSetor = z.object({
  nome: z.string().trim().min(1),
  ramal: z.string().trim().nullable().optional(),
  solicitante: z.boolean().nullable().optional(),
  ativo: z.boolean().nullable().optional(),
});

const CorpoDescricao = z.object({
  descricao: z.string().trim().min(1),
  ativo: z.boolean().nullable().optional(),
});

const CorpoColaboradora = z.object({
  nome: z.string().trim().min(1),
  matricula: z.string().trim().nullable().optional(),
  ativo: z.boolean().nullable().optional(),
  regenerarQr: z.boolean().nullable().optional(),
  funcao: z.enum(['HIGIENIZACAO', 'CAMAREIRA']).nullable().optional(),
});

const CorpoMeta = z.object({
  minutosLimpeza: z.number().int().min(1).max(600),
  minutosVestir: z.number().int().min(1).max(600),
});
const TipoLimpeza = z.enum(['LEITO', 'TERMINAL_PARCIAL', 'TERMINAL_COMPLETA']);

function id(req: { usuario?: { id: string } }): string {
  const usuarioId = req.usuario?.id;
  if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
  return usuarioId;
}

function paramId(req: { params: unknown }): string {
  const { id } = req.params as { id: string };
  return id;
}

export default async function registrarRotasCadastros(app: FastifyInstance): Promise<void> {
  app.get('/setores', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c) => {
      const res = await c.query(
        'SELECT id, nome, ramal, solicitante, ativo FROM app.setor ORDER BY nome',
      );
      return res.rows;
    });
  });

  app.post('/setores', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoSetor.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      const novoId = (await chamar(c, 'salvar_setor', [
        null,
        corpo.nome,
        corpo.ramal ?? null,
        corpo.solicitante ?? null,
        corpo.ativo ?? null,
      ])) as string;
      return { id: novoId };
    });
  });

  app.patch('/setores/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoSetor.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      await chamar(c, 'salvar_setor', [
        paramId(req),
        corpo.nome,
        corpo.ramal ?? null,
        corpo.solicitante ?? null,
        corpo.ativo ?? null,
      ]);
      return { id: paramId(req) };
    });
  });

  app.get('/tipos-leito', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c) => {
      const res = await c.query(
        'SELECT id, descricao, ativo FROM app.tipo_leito ORDER BY descricao',
      );
      return res.rows;
    });
  });

  app.post('/tipos-leito', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoDescricao.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      const novoId = (await chamar(c, 'salvar_tipo_leito', [
        null,
        corpo.descricao,
        corpo.ativo ?? null,
      ])) as string;
      return { id: novoId };
    });
  });

  app.patch('/tipos-leito/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoDescricao.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      await chamar(c, 'salvar_tipo_leito', [paramId(req), corpo.descricao, corpo.ativo ?? null]);
      return { id: paramId(req) };
    });
  });

  app.get('/convenios', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c) => {
      const res = await c.query(
        'SELECT id, descricao, ativo FROM app.convenio_acomodacao ORDER BY descricao',
      );
      return res.rows;
    });
  });

  app.post('/convenios', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoDescricao.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      const novoId = (await chamar(c, 'salvar_convenio', [
        null,
        corpo.descricao,
        corpo.ativo ?? null,
      ])) as string;
      return { id: novoId };
    });
  });

  app.patch('/convenios/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoDescricao.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      await chamar(c, 'salvar_convenio', [paramId(req), corpo.descricao, corpo.ativo ?? null]);
      return { id: paramId(req) };
    });
  });

  app.get('/colaboradoras', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN', 'HIGIENIZACAO', 'CAMAREIRA', 'GESTAO_HIGIENIZACAO');
      const res = await c.query(
        `SELECT id, nome, matricula, qr_token AS "qrToken", ativo, funcao::text AS funcao, criado_em
         FROM app.colaborador_higienizacao ORDER BY nome`,
      );
      return res.rows;
    });
  });

  app.post('/colaboradoras', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoColaboradora.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN', 'GESTAO_HIGIENIZACAO');
      const novoId = (await chamar(c, 'salvar_colaborador', [
        null,
        corpo.nome,
        corpo.matricula ?? null,
        corpo.ativo ?? null,
        corpo.regenerarQr ?? null,
        corpo.funcao ?? null,
      ])) as string;
      const token = await c.query<{ qr_token: string }>(
        'SELECT qr_token FROM app.colaborador_higienizacao WHERE id = $1',
        [novoId],
      );
      return { id: novoId, qrToken: token.rows[0]?.qr_token };
    });
  });

  app.patch('/colaboradoras/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoColaboradora.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN', 'GESTAO_HIGIENIZACAO');
      await chamar(c, 'salvar_colaborador', [
        paramId(req),
        corpo.nome,
        corpo.matricula ?? null,
        corpo.ativo ?? null,
        corpo.regenerarQr ?? null,
        corpo.funcao ?? null,
      ]);
      let qrToken: string | undefined;
      if (corpo.regenerarQr) {
        const token = await c.query<{ qr_token: string }>(
          'SELECT qr_token FROM app.colaborador_higienizacao WHERE id = $1',
          [paramId(req)],
        );
        qrToken = token.rows[0]?.qr_token;
      }
      return { id: paramId(req), qrToken };
    });
  });

  app.get('/metas', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c) => {
      const res = await c.query(
        `SELECT m.tipo_limpeza::text AS tipo_limpeza, m.minutos_limpeza, m.minutos_vestir,
                m.atualizado_em, u.nome AS atualizado_por_nome
         FROM app.meta_tempo m
         LEFT JOIN app.usuario u ON u.id = m.atualizado_por
         ORDER BY m.tipo_limpeza`,
      );
      return res.rows;
    });
  });

  app.put('/metas/:tipo', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const tipo = TipoLimpeza.parse((req.params as { tipo: string }).tipo);
    const corpo = CorpoMeta.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN', 'GESTAO_HIGIENIZACAO');
      await chamar(c, 'salvar_meta_tempo', [tipo, corpo.minutosLimpeza, corpo.minutosVestir]);
      return reply.code(204).send();
    });
  });
}
