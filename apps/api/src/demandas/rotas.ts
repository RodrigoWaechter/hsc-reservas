import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comContextoDoUsuario, chamar } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import { DEMANDAS_CARRINHO_SQL } from '../lib/consultas';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';

const EntradaDesignar = z.object({
  leitoId: z.string().uuid(),
  carrinhoId: z.string().uuid(),
  colaboradorToken: z.string().trim().min(1),
});

const EntradaAssumir = z.object({
  leitoId: z.string().uuid(),
  colaboradorToken: z.string().trim().min(1),
});

const EntradaCancelar = z.object({
  colaboradorToken: z.string().trim().min(1),
});

function id(req: { usuario?: { id: string } }): string {
  const usuarioId = req.usuario?.id;
  if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
  return usuarioId;
}

export default async function registrarRotasDemandas(app: FastifyInstance): Promise<void> {
  app.get('/demandas/carrinhos', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'CAMAREIRA', 'ADMIN', 'GESTAO_HIGIENIZACAO');
      const res = await c.query(
        `SELECT id, nome FROM app.usuario WHERE perfil = 'HIGIENIZACAO' AND ativo ORDER BY nome`,
      );
      return res.rows;
    });
  });

  app.get('/demandas/carrinho', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'HIGIENIZACAO');
      const res = await c.query(DEMANDAS_CARRINHO_SQL, [ctx.id]);
      return res.rows;
    });
  });

  app.post('/demandas/limpeza', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaDesignar.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'CAMAREIRA');
      const demandaId = await chamar(c, 'designar_limpeza', [
        corpo.leitoId,
        corpo.carrinhoId,
        corpo.colaboradorToken,
      ]);
      return { id: demandaId };
    });
  });

  app.post('/demandas/vestir', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaAssumir.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'CAMAREIRA');
      const demandaId = await chamar(c, 'assumir_vestir', [corpo.leitoId, corpo.colaboradorToken]);
      return { id: demandaId };
    });
  });

  app.post('/demandas/:id/cancelar', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const corpo = EntradaCancelar.parse(req.body);
    const { id: demandaId } = req.params as { id: string };
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'CAMAREIRA');
      await chamar(c, 'cancelar_demanda', [demandaId, corpo.colaboradorToken]);
      return reply.code(204).send();
    });
  });
}
