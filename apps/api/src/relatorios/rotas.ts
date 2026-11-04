import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comContextoDoUsuario } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';

const Data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD');

const ConsultaTempos = z
  .object({ de: Data, ate: Data })
  .refine((v) => v.de <= v.ate, { message: 'A data inicial deve ser antes da final' });

export const TEMPOS_HIGIENIZACAO_SQL = `
  WITH limpezas AS (
    SELECT e.*, lead(e.inicio_em) OVER (PARTITION BY e.leito_id ORDER BY e.inicio_em) AS proxima_limpeza
    FROM app.execucao e
    WHERE e.etapa = 'LIMPEZA'
  )
  SELECT
    to_char(lp.inicio_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS data,
    l.identificacao AS leito,
    s.nome AS setor,
    lp.tipo_limpeza::text AS tipo_limpeza,
    lp.inicio_em AS inicio_hig,
    lp.fim_em AS termino_hig,
    v.inicio_em AS inicio_vest,
    v.fim_em AS termino_vest,
    mt.minutos_limpeza AS meta_limpeza,
    mt.minutos_vestir AS meta_vestir
  FROM limpezas lp
  JOIN app.leito l ON l.id = lp.leito_id
  JOIN app.setor s ON s.id = l.setor_id
  LEFT JOIN app.meta_tempo mt ON mt.tipo_limpeza = lp.tipo_limpeza
  LEFT JOIN LATERAL (
    SELECT x.* FROM app.execucao x
    WHERE x.leito_id = lp.leito_id AND x.etapa = 'VESTIR'
      AND x.inicio_em >= lp.fim_em
      AND (lp.proxima_limpeza IS NULL OR x.inicio_em < lp.proxima_limpeza)
    ORDER BY x.inicio_em
    LIMIT 1
  ) v ON true
  WHERE lp.fim_em IS NOT NULL
    AND (lp.inicio_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1::date AND $2::date
  ORDER BY lp.inicio_em
`;

export default async function registrarRotasRelatorios(app: FastifyInstance): Promise<void> {
  app.get('/relatorios/tempos-higienizacao', { preHandler: exigirAutenticacao }, async (req) => {
    const consulta = ConsultaTempos.parse(req.query);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR', 'ADMIN', 'GESTAO_HIGIENIZACAO');
      const res = await c.query(TEMPOS_HIGIENIZACAO_SQL, [consulta.de, consulta.ate]);
      return res.rows;
    });
  });
}

function id(req: { usuario?: { id: string } }): string {
  const usuarioId = req.usuario?.id;
  if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
  return usuarioId;
}
