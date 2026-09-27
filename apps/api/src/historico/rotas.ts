import type { FastifyInstance } from 'fastify';
import { comContextoDoUsuario } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';

export default async function registrarRotasHistorico(app: FastifyInstance): Promise<void> {
  app.get('/historico/admin', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR', 'ADMIN');
      const res = await c.query(
        `
        SELECT h.id, h.acao, h.entidade_id, h.dados_alterados, h.motivo, h.ocorrido_em,
               u.nome AS usuario, ch.nome AS colaboradora
        FROM app.historico h
        LEFT JOIN app.usuario u ON u.id = h.usuario_id
        LEFT JOIN app.colaborador_higienizacao ch ON ch.id = h.colaborador_id
        WHERE h.entidade = 'ADMIN'
        ORDER BY h.ocorrido_em DESC
        LIMIT 200
        `,
      );
      return res.rows;
    });
  });
}

function id(req: { usuario?: { id: string } }): string {
  const usuarioId = req.usuario?.id;
  if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
  return usuarioId;
}
