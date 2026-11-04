import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comContextoDoUsuario, chamar } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import {
  EXECUCOES_DA_RESERVA_SQL,
  HISTORICO_DA_RESERVA_SQL,
  LISTA_RESERVAS_SQL,
  RESERVA_POR_ID_SQL,
} from '../lib/consultas';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';
import { PERFIS_COM_DADOS_DE_PACIENTE } from '../lib/perfis';
import type { Contexto } from '../lib/contexto';

// Origem Externo (setor nao-solicitante): campos do pedido (RF15) sao
// opcionais; a regra "obrigatorio para origens internas" fica na funcao SQL
// app.criar_reserva (fonte unica das regras de negocio). Quando informados,
// os formatos sao validados aqui.
const EntradaReserva = z.object({
  setorOrigemId: z.string().uuid().optional(),
  atendimento: z
    .string()
    .trim()
    .regex(/^\d+$/, 'O número do atendimento deve ser numérico (RF15)')
    .nullable()
    .optional(),
  nomePaciente: z.string().trim().min(1).nullable().optional(),
  dataNascimento: z.string().date().nullable().optional(),
  sexo: z.enum(['M', 'F']).nullable().optional(),
  tipoLeitoId: z.string().uuid().nullable().optional(),
  convenioId: z.string().uuid().nullable().optional(),
  medico: z.string().trim().min(1).nullable().optional(),
  isolamento: z.string().nullable().optional(),
  observacao: z.string().nullable().optional(),
  confirmarDuplicidade: z.boolean().optional(),
});

const EntradaEdicao = EntradaReserva.omit({ confirmarDuplicidade: true }).partial();

const EntradaPrioridade = z.object({
  prioridade: z.number().int().min(1).max(3).nullable(),
});

const EntradaAssociar = z.object({
  leitoId: z.string().uuid(),
  estadoConfirmado: z.enum(['SUJO', 'LIMPO', 'PRONTO']),
});

const EntradaTroca = EntradaAssociar.extend({
  motivo: z.string().trim().min(1),
});

const EntradaCancelamento = z.object({
  motivo: z.string().trim().min(1),
});

function id(req: { usuario?: { id: string } }): string {
  const usuarioId = req.usuario?.id;
  if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
  return usuarioId;
}

function resolverSetorOrigem(ctx: Contexto, setorOrigemId?: string): string {
  if (ctx.perfil === 'SETOR') {
    const setor = setorOrigemId ?? ctx.setores[0];
    if (!setor) {
      throw new ErroApp('CAMPO_OBRIGATORIO', 'Escolha um dos seus setores (RF14)', 400);
    }
    if (!ctx.setores.includes(setor)) {
      throw new ErroApp('SEM_PERMISSAO_SETOR', 'Só é possível pedir para o seu setor (RF14)', 403);
    }
    return setor;
  }
  exigirPerfil(ctx, 'NIR');
  if (!setorOrigemId) {
    throw new ErroApp('CAMPO_OBRIGATORIO', 'Informe o setor de origem', 400);
  }
  return setorOrigemId;
}

export default async function registrarRotasReservas(app: FastifyInstance): Promise<void> {
  app.get('/reservas', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_COM_DADOS_DE_PACIENTE);
      const res = await c.query(LISTA_RESERVAS_SQL);
      return res.rows;
    });
  });

  app.get('/reservas/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const { id: reservaId } = req.params as { id: string };
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_COM_DADOS_DE_PACIENTE);
      const reserva = await c.query(RESERVA_POR_ID_SQL, [reservaId]);
      if (!reserva.rows[0]) {
        throw new ErroApp('RESERVA_NAO_ENCONTRADA', 'Reserva não encontrada', 404);
      }
      const execucoes = await c.query(EXECUCOES_DA_RESERVA_SQL, [reservaId]);
      const historico = await c.query(HISTORICO_DA_RESERVA_SQL, [reservaId]);
      return {
        reserva: reserva.rows[0],
        execucoes: execucoes.rows,
        historico: historico.rows,
      };
    });
  });

  app.post('/reservas', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaReserva.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      const setorId = resolverSetorOrigem(ctx, corpo.setorOrigemId);
      // A checagem de duplicidade (RF15) só faz sentido com atendimento.
      const atendimento = corpo.atendimento?.trim() ?? '';
      if (!corpo.confirmarDuplicidade && atendimento !== '') {
        const dup = await c.query<{ id: string; nome_paciente: string }>(
          `SELECT id, nome_paciente FROM app.reserva
           WHERE atendimento = $1 AND estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
           LIMIT 1`,
          [atendimento],
        );
        const dupLinha = dup.rows[0];
        if (dupLinha) {
          throw new ErroApp(
            'RESERVA_ABERTA_EXISTENTE',
            'Já existe reserva aberta para este atendimento (RF15)',
            409,
            { reservaId: dupLinha.id, nomePaciente: dupLinha.nome_paciente },
          );
        }
      }
      const dados = {
        setor_origem_id: setorId,
        atendimento: atendimento === '' ? null : atendimento,
        nome_paciente: corpo.nomePaciente ?? null,
        data_nascimento: corpo.dataNascimento ?? null,
        sexo: corpo.sexo ?? null,
        tipo_leito_id: corpo.tipoLeitoId ?? null,
        convenio_id: corpo.convenioId ?? null,
        medico: corpo.medico ?? null,
        isolamento: corpo.isolamento ?? null,
        observacao: corpo.observacao ?? null,
      };
      const r = (await chamar(c, 'criar_reserva', [dados])) as {
        id: string;
        reserva_aberta_id: string | null;
      };
      return { id: r.id };
    });
  });

  app.patch('/reservas/:id', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const corpo = EntradaEdicao.parse(req.body);
    const { id: reservaId } = req.params as { id: string };
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      if (corpo.setorOrigemId) {
        if (ctx.perfil === 'SETOR' && !ctx.setores.includes(corpo.setorOrigemId)) {
          throw new ErroApp(
            'SEM_PERMISSAO_SETOR',
            'Só é possível pedir para o seu setor (RF14)',
            403,
          );
        }
      }
      const dados: Record<string, unknown> = {};
      if (corpo.setorOrigemId) dados.setor_origem_id = corpo.setorOrigemId;
      if (corpo.nomePaciente !== undefined) dados.nome_paciente = corpo.nomePaciente;
      if (corpo.dataNascimento !== undefined) dados.data_nascimento = corpo.dataNascimento;
      if (corpo.sexo !== undefined) dados.sexo = corpo.sexo;
      if (corpo.tipoLeitoId !== undefined) dados.tipo_leito_id = corpo.tipoLeitoId;
      if (corpo.convenioId !== undefined) dados.convenio_id = corpo.convenioId;
      if (corpo.medico !== undefined) dados.medico = corpo.medico;
      if (corpo.isolamento !== undefined) dados.isolamento = corpo.isolamento;
      if (corpo.observacao !== undefined) dados.observacao = corpo.observacao;
      await chamar(c, 'editar_reserva', [reservaId, dados]);
      return reply.code(204).send();
    });
  });

  app.patch('/reservas/:id/prioridade', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const corpo = EntradaPrioridade.parse(req.body);
    const { id: reservaId } = req.params as { id: string };
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR');
      await chamar(c, 'definir_prioridade', [reservaId, corpo.prioridade]);
      return reply.code(204).send();
    });
  });

  app.post('/reservas/:id/leito', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const corpo = EntradaAssociar.parse(req.body);
    const { id: reservaId } = req.params as { id: string };
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR');
      await chamar(c, 'associar_leito', [reservaId, corpo.leitoId, corpo.estadoConfirmado]);
      return reply.code(204).send();
    });
  });

  app.post('/reservas/:id/leito/troca', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const corpo = EntradaTroca.parse(req.body);
    const { id: reservaId } = req.params as { id: string };
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR');
      await chamar(c, 'trocar_leito', [
        reservaId,
        corpo.leitoId,
        corpo.motivo,
        corpo.estadoConfirmado,
      ]);
      return reply.code(204).send();
    });
  });

  app.post('/reservas/:id/cancelamento', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const corpo = EntradaCancelamento.parse(req.body);
    const { id: reservaId } = req.params as { id: string };
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'NIR');
      await chamar(c, 'cancelar_reserva', [reservaId, corpo.motivo]);
      return reply.code(204).send();
    });
  });
}
