import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comContextoDoUsuario, chamar } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import { LISTA_LEITOS_SQL, LISTA_LEITOS_COM_QR_SQL, SITUACAO_LEITOS_SQL } from '../lib/consultas';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';

const CorpoLeito = z.object({
  setorId: z.string().uuid(),
  identificacao: z.string().min(1),
  descricaoAcomodacao: z.string().nullable().optional(),
  codigoMv: z.string().nullable().optional(),
  ativo: z.boolean().nullable().optional(),
});

const ConsultaLeitos = z.object({
  setorId: z.string().uuid().optional(),
  comQr: z.string().optional(),
});

const EntradaEstado = z.object({
  estado: z.enum(['SUJO', 'EM_LIMPEZA', 'LIMPO', 'EM_ARRUMACAO', 'PRONTO']),
  motivo: z.string().trim().min(1),
});

function id(req: { usuario?: { id: string } }): string {
  const usuarioId = req.usuario?.id;
  if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
  return usuarioId;
}

function paramId(req: { params: unknown }): string {
  const { id } = req.params as { id: string };
  return id;
}

export default async function registrarRotasLeitos(app: FastifyInstance): Promise<void> {
  app.get('/leitos', { preHandler: exigirAutenticacao }, async (req) => {
    const consulta = ConsultaLeitos.parse(req.query);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR', 'CAMAREIRA', 'HIGIENIZACAO', 'ADMIN', 'SETOR');
      const comQr = consulta.comQr === '1' && ctx.perfil === 'ADMIN';
      const res = await c.query(
        comQr ? LISTA_LEITOS_COM_QR_SQL : LISTA_LEITOS_SQL,
        [consulta.setorId ?? null],
      );
      return res.rows;
    });
  });

  app.get('/leitos/situacao', { preHandler: exigirAutenticacao }, async (req) => {
    const consulta = ConsultaLeitos.parse(req.query);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'CAMAREIRA', 'NIR', 'ADMIN', 'GESTAO_HIGIENIZACAO');
      const res = await c.query(SITUACAO_LEITOS_SQL, [consulta.setorId ?? null]);
      return res.rows;
    });
  });

  app.post('/leitos', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoLeito.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      const novoId = (await chamar(c, 'salvar_leito', [
        null,
        corpo.setorId,
        corpo.identificacao,
        corpo.descricaoAcomodacao ?? null,
        corpo.codigoMv ?? null,
        corpo.ativo ?? null,
      ])) as string;
      return { id: novoId };
    });
  });

  app.patch('/leitos/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = CorpoLeito.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      await chamar(c, 'salvar_leito', [
        paramId(req),
        corpo.setorId,
        corpo.identificacao,
        corpo.descricaoAcomodacao ?? null,
        corpo.codigoMv ?? null,
        corpo.ativo ?? null,
      ]);
      return { id: paramId(req) };
    });
  });

  app.get('/leitos/:id/qr', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      const res = await c.query<{ qr_token: string }>(
        'SELECT qr_token FROM app.leito WHERE id = $1',
        [paramId(req)],
      );
      return { qrToken: res.rows[0]?.qr_token };
    });
  });

  app.post('/leitos/:id/qr', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'ADMIN');
      await chamar(c, 'reemitir_qr_leito', [paramId(req)]);
      const token = await c.query<{ qr_token: string }>(
        'SELECT qr_token FROM app.leito WHERE id = $1',
        [paramId(req)],
      );
      return { qrToken: token.rows[0]?.qr_token };
    });
  });

  app.post('/leitos/:id/estado', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const corpo = EntradaEstado.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR');
      await chamar(c, 'ajustar_estado_leito', [
        paramId(req),
        corpo.estado,
        corpo.motivo,
      ]);
      return reply.code(204).send();
    });
  });
}
