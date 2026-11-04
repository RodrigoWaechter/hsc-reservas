import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comContextoDoUsuario, chamar } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import { FILA_SQL, META_ETAPA_SQL } from '../lib/consultas';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';
import { PERFIS_COM_DADOS_DE_PACIENTE } from '../lib/perfis';

const ConsultaExecucoes = z.object({
  abertas: z.coerce.boolean().optional(),
});

const EntradaLimpeza = z.object({
  leitoRef: z.string().trim().min(1),
  colaboradorToken: z.string().trim().min(1),
  confirmar: z.boolean().optional(),
  manual: z.boolean().optional(),
});

const EntradaFimLimpeza = z.object({
  leitoRef: z.string().trim().min(1),
  colaboradorToken: z.string().trim().min(1),
  tipoLimpeza: z.enum(['LEITO', 'TERMINAL_PARCIAL', 'TERMINAL_COMPLETA']),
  manual: z.boolean().optional(),
});

const EntradaVestir = z.object({
  leitoRef: z.string().trim().min(1),
  colaboradorToken: z.string().trim().min(1),
  manual: z.boolean().optional(),
});

const RespostaChecklist = z.object({
  ordem: z.number().int().positive(),
  conforme: z.boolean(),
  manutencao: z.boolean().optional(),
  observacao: z.string().trim().max(500).nullable().optional(),
});

const EntradaFimVestir = z.object({
  leitoRef: z.string().trim().min(1),
  colaboradorToken: z.string().trim().min(1),
  checklist: z.object({
    respostas: z.array(RespostaChecklist).min(1),
    observacao: z.string().trim().max(1000).nullable().optional(),
  }),
});

const ConsultaChecklist = z.object({
  leitoRef: z.string().trim().min(1),
});

const EntradaCorrecao = z.object({
  tipoLimpeza: z.enum(['LEITO', 'TERMINAL_PARCIAL', 'TERMINAL_COMPLETA']).optional(),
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

export default async function registrarRotasExecucoes(app: FastifyInstance): Promise<void> {
  app.get('/fila', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR', 'CAMAREIRA', 'HIGIENIZACAO');
      const res = await c.query(FILA_SQL);
      return res.rows;
    });
  });

  app.get('/execucoes', { preHandler: exigirAutenticacao }, async (req) => {
    const consulta = ConsultaExecucoes.parse(req.query);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_COM_DADOS_DE_PACIENTE);
      const res = await c.query(
        `
        SELECT e.id, e.leito_id, l.identificacao AS leito, l.qr_token AS "leitoToken", e.reserva_id,
               r.atendimento, r.nome_paciente, e.etapa::text AS etapa, e.tipo_limpeza::text AS tipo_limpeza,
               e.inicio_em, e.fim_em, e.inicio_por, ui.nome AS inicio_por_nome,
               e.inicio_colaborador_id, ch.nome AS colaboradora, e.entrada_manual,
               ${META_ETAPA_SQL} AS meta_minutos
        FROM app.execucao e
        JOIN app.leito l ON l.id = e.leito_id
        LEFT JOIN app.reserva r ON r.id = e.reserva_id
        LEFT JOIN app.usuario ui ON ui.id = e.inicio_por
        LEFT JOIN app.colaborador_higienizacao ch ON ch.id = e.inicio_colaborador_id
        WHERE (CASE WHEN $1::boolean THEN e.fim_em IS NULL ELSE TRUE END)
        ORDER BY e.inicio_em DESC
        LIMIT 500
        `,
        [consulta.abertas ?? false],
      );
      return res.rows;
    });
  });

  app.post('/execucoes/limpeza', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaLimpeza.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'HIGIENIZACAO');
      return (await chamar(c, 'iniciar_limpeza', [
        corpo.leitoRef,
        corpo.colaboradorToken,
        corpo.confirmar ?? false,
        corpo.manual ?? false,
      ])) as Record<string, unknown>;
    });
  });

  app.post('/execucoes/limpeza/fim', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaFimLimpeza.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'HIGIENIZACAO');
      return (await chamar(c, 'finalizar_limpeza', [
        corpo.leitoRef,
        corpo.colaboradorToken,
        corpo.tipoLimpeza,
        corpo.manual ?? false,
      ])) as Record<string, unknown>;
    });
  });

  app.post('/execucoes/vestir', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaVestir.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'CAMAREIRA');
      return (await chamar(c, 'iniciar_vestir', [
        corpo.leitoRef,
        corpo.colaboradorToken,
        corpo.manual ?? false,
      ])) as Record<string, unknown>;
    });
  });

  app.get('/execucoes/vestir/checklist', { preHandler: exigirAutenticacao }, async (req) => {
    const consulta = ConsultaChecklist.parse(req.query);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'CAMAREIRA');
      return (await chamar(c, 'checklist_do_vestir', [consulta.leitoRef])) as Record<
        string,
        unknown
      >;
    });
  });

  app.post('/execucoes/vestir/fim', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaFimVestir.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'CAMAREIRA');
      return (await chamar(c, 'finalizar_vestir', [
        corpo.leitoRef,
        corpo.colaboradorToken,
        JSON.stringify(corpo.checklist),
      ])) as Record<string, unknown>;
    });
  });

  app.post('/execucoes/:id/correcao', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const corpo = EntradaCorrecao.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR');
      await chamar(c, 'corrigir_fim_execucao', [
        paramId(req),
        corpo.tipoLimpeza ?? null,
        corpo.motivo,
      ]);
      return reply.code(204).send();
    });
  });
}
