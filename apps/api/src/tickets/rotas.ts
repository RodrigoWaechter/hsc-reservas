import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { comContextoDoUsuario, chamar } from '../lib/contexto';
import { ErroApp } from '../lib/erros';
import type { Perfil } from '../lib/perfis';
import { exigirAutenticacao, exigirPerfil } from '../auth/guardas';

/** Quem enxerga tickets (a oficina só os dela, pelo RLS). A camareira abre, mas não vê. */
const PERFIS_TICKET: Perfil[] = [
  'GESTAO_HIGIENIZACAO',
  'GESTAO_MANUTENCAO',
  'OFICINA',
  'NIR',
  'ADMIN',
];
/** Quem pode abrir ticket. */
const PERFIS_ABRIR: Perfil[] = ['CAMAREIRA', 'GESTAO_HIGIENIZACAO', 'GESTAO_MANUTENCAO', 'NIR', 'ADMIN'];
const PERFIS_GESTAO: Perfil[] = ['GESTAO_MANUTENCAO', 'ADMIN'];
const PERFIS_REPARO: Perfil[] = ['OFICINA', 'GESTAO_MANUTENCAO', 'ADMIN'];
/** Enquanto a manutenção não usa o sistema, a gestão da higienização leva o ticket ao sistema interno. */
const PERFIS_REGISTRAR: Perfil[] = ['GESTAO_HIGIENIZACAO', 'ADMIN'];
const PERFIS_CANCELAR: Perfil[] = ['GESTAO_MANUTENCAO', 'GESTAO_HIGIENIZACAO', 'ADMIN'];
/** Quem anexa foto: quem abre (na abertura) e quem repara (na conclusão). */
const PERFIS_FOTO: Perfil[] = [...PERFIS_ABRIR, 'OFICINA'];

const LIMITE_FOTO_BYTES = 1_572_864;

const EntradaAbrir = z
  .object({
    leitoId: z.string().uuid().nullable().optional(),
    local: z.string().trim().max(200).nullable().optional(),
    descricao: z.string().trim().min(1).max(1000),
    colaboradorToken: z.string().trim().min(1).nullable().optional(),
  })
  .refine((v) => v.leitoId || (v.local && v.local.length > 0), {
    message: 'Informe o leito ou o local',
    path: ['leitoId'],
  });

const EntradaFoto = z.object({
  etapa: z.enum(['ABERTURA', 'CONCLUSAO']),
  imagem: z.string().min(10),
});

const EntradaEncaminhar = z.object({
  oficinaId: z.string().uuid(),
  observacao: z.string().trim().max(1000).nullable().optional(),
});

const EntradaIniciar = z.object({
  responsavelId: z.string().uuid().nullable().optional(),
  observacao: z.string().trim().max(1000).nullable().optional(),
});

const EntradaConcluir = z.object({
  observacao: z.string().trim().min(1).max(1000),
});

const EntradaRevisar = z.object({
  aprovado: z.boolean(),
  observacao: z.string().trim().max(1000).nullable().optional(),
});

const EntradaCancelar = z.object({
  motivo: z.string().trim().min(1).max(1000),
});

const EntradaRegistrar = z.object({
  protocolo: z.string().trim().max(100).nullable().optional(),
  observacao: z.string().trim().max(1000).nullable().optional(),
});

const EntradaColaborador = z.object({
  nome: z.string().trim().min(1).max(200),
  ativo: z.boolean().optional(),
  oficinas: z.array(z.string().uuid()).default([]),
});

const PADRAO_DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/;

const TICKET_SQL = `
  SELECT t.id, t.numero, t.estado::text AS estado, t.origem, t.descricao, t.local,
         t.leito_id, l.identificacao AS leito, s.nome AS setor,
         t.oficina_id, o.nome AS oficina, o.terceirizada AS oficina_terceirizada,
         o.orientacao AS oficina_orientacao,
         t.responsavel_id, cm.nome AS responsavel,
         t.aberto_em, t.aberto_por_nome,
         t.encaminhado_em, t.reparo_inicio_em, t.reparo_fim_em, t.encerrado_em, t.atualizado_em, t.protocolo_externo,
         (SELECT count(*)::int FROM app.ticket_foto f WHERE f.ticket_id = t.id) AS fotos
  FROM app.ticket t
  LEFT JOIN app.leito l ON l.id = t.leito_id
  LEFT JOIN app.setor s ON s.id = l.setor_id
  LEFT JOIN app.oficina o ON o.id = t.oficina_id
  LEFT JOIN app.colaborador_manutencao cm ON cm.id = t.responsavel_id
`;

function id(req: { usuario?: { id: string } }): string {
  const usuarioId = req.usuario?.id;
  if (!usuarioId) throw new ErroApp('NAO_AUTENTICADO', 'Faça login para continuar', 401);
  return usuarioId;
}

function uuidDoParametro(valor: string, codigo: string, mensagem: string): string {
  if (!z.string().uuid().safeParse(valor).success) throw new ErroApp(codigo, mensagem, 404);
  return valor;
}

function ticketDaRota(req: { params: unknown }): string {
  return uuidDoParametro(
    (req.params as { id: string }).id,
    'TICKET_NAO_ENCONTRADO',
    'Ticket não encontrado',
  );
}

export default async function registrarRotasTickets(app: FastifyInstance): Promise<void> {
  // Lista: todos os abertos e os encerrados dos últimos `dias` (padrão 60).
  app.get('/tickets', { preHandler: exigirAutenticacao }, async (req) => {
    const consulta = z
      .object({ dias: z.coerce.number().int().min(1).max(3650).default(60) })
      .parse(req.query ?? {});
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_TICKET);
      const res = await c.query(
        `${TICKET_SQL}
         WHERE t.estado NOT IN ('FINALIZADO', 'CANCELADO', 'REGISTRADO')
            OR t.encerrado_em > now() - make_interval(days => $1)
         ORDER BY t.aberto_em DESC
         LIMIT 1000`,
        [consulta.dias],
      );
      return res.rows;
    });
  });

  app.get('/tickets/leitos', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_ABRIR);
      const res = await c.query(`
        SELECT l.id, l.identificacao, s.nome AS setor
        FROM app.leito l JOIN app.setor s ON s.id = l.setor_id
        WHERE l.ativo
        ORDER BY s.nome, l.identificacao`);
      return res.rows;
    });
  });

  app.get('/tickets/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const ticketId = uuidDoParametro(
      (req.params as { id: string }).id,
      'TICKET_NAO_ENCONTRADO',
      'Ticket não encontrado',
    );
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_TICKET);
      const ticket = await c.query(`${TICKET_SQL} WHERE t.id = $1`, [ticketId]);
      if (!ticket.rows[0]) throw new ErroApp('TICKET_NAO_ENCONTRADO', 'Ticket não encontrado', 404);
      const eventos = await c.query(
        `SELECT e.id::text AS id, e.tipo, e.estado_anterior::text AS estado_anterior,
                e.estado_novo::text AS estado_novo, e.ocorrido_em, e.autor_nome,
                o.nome AS oficina, cm.nome AS colaborador, e.observacao
         FROM app.ticket_evento e
         LEFT JOIN app.oficina o ON o.id = e.oficina_id
         LEFT JOIN app.colaborador_manutencao cm ON cm.id = e.colaborador_manutencao_id
         WHERE e.ticket_id = $1
         ORDER BY e.ocorrido_em, e.id`,
        [ticketId],
      );
      const fotos = await c.query(
        `SELECT id, etapa, enviada_em FROM app.ticket_foto
         WHERE ticket_id = $1 ORDER BY enviada_em`,
        [ticketId],
      );
      return { ...ticket.rows[0], eventos: eventos.rows, lista_fotos: fotos.rows };
    });
  });

  app.get('/tickets/:id/fotos/:fotoId', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const params = req.params as { id: string; fotoId: string };
    const ticketId = uuidDoParametro(params.id, 'FOTO_NAO_ENCONTRADA', 'Foto não encontrada');
    const fotoId = uuidDoParametro(params.fotoId, 'FOTO_NAO_ENCONTRADA', 'Foto não encontrada');
    const foto = await comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_TICKET);
      const res = await c.query<{ mime: string; dados: Buffer }>(
        'SELECT mime, dados FROM app.ticket_foto WHERE id = $1 AND ticket_id = $2',
        [fotoId, ticketId],
      );
      return res.rows[0];
    });
    if (!foto) throw new ErroApp('FOTO_NAO_ENCONTRADA', 'Foto não encontrada', 404);
    return reply
      .type(foto.mime)
      .header('Cache-Control', 'private, max-age=86400')
      .send(foto.dados);
  });

  app.post('/tickets', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaAbrir.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_ABRIR);
      return (await chamar(c, 'abrir_ticket', [
        corpo.leitoId ?? null,
        corpo.local ?? null,
        corpo.descricao,
        corpo.colaboradorToken ?? null,
      ])) as { id: string; numero: number };
    });
  });

  app.post(
    '/tickets/:id/fotos',
    { preHandler: exigirAutenticacao, bodyLimit: 3 * 1024 * 1024 },
    async (req) => {
      const ticketId = ticketDaRota(req);
      const corpo = EntradaFoto.parse(req.body);
      const achado = PADRAO_DATA_URL.exec(corpo.imagem);
      if (!achado?.[1] || !achado[2]) {
        throw new ErroApp('FOTO_INVALIDA', 'Envie a foto como imagem JPEG, PNG ou WebP', 400);
      }
      const dados = Buffer.from(achado[2], 'base64');
      if (dados.length > LIMITE_FOTO_BYTES) {
        throw new ErroApp('FOTO_INVALIDA', 'A foto passou de 1,5 MB', 400);
      }
      return comContextoDoUsuario(id(req), async (c, ctx) => {
        exigirPerfil(ctx, ...PERFIS_FOTO);
        const fotoId = await chamar(c, 'adicionar_foto_ticket', [
          ticketId,
          corpo.etapa,
          achado[1],
          dados,
        ]);
        return { id: fotoId };
      });
    },
  );

  app.post('/tickets/:id/encaminhar', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const ticketId = ticketDaRota(req);
    const corpo = EntradaEncaminhar.parse(req.body);
    await comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_GESTAO);
      await chamar(c, 'encaminhar_ticket', [ticketId, corpo.oficinaId, corpo.observacao ?? null]);
    });
    return reply.code(204).send();
  });

  app.post('/tickets/:id/iniciar', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const ticketId = ticketDaRota(req);
    const corpo = EntradaIniciar.parse(req.body ?? {});
    await comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_REPARO);
      await chamar(c, 'iniciar_reparo_ticket', [
        ticketId,
        corpo.responsavelId ?? null,
        corpo.observacao ?? null,
      ]);
    });
    return reply.code(204).send();
  });

  app.post('/tickets/:id/concluir', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const ticketId = ticketDaRota(req);
    const corpo = EntradaConcluir.parse(req.body);
    await comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_REPARO);
      await chamar(c, 'concluir_reparo_ticket', [ticketId, corpo.observacao]);
    });
    return reply.code(204).send();
  });

  app.post('/tickets/:id/revisar', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const ticketId = ticketDaRota(req);
    const corpo = EntradaRevisar.parse(req.body);
    await comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_GESTAO);
      await chamar(c, 'revisar_ticket', [ticketId, corpo.aprovado, corpo.observacao ?? null]);
    });
    return reply.code(204).send();
  });

  app.post('/tickets/:id/cancelar', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const ticketId = ticketDaRota(req);
    const corpo = EntradaCancelar.parse(req.body);
    await comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_CANCELAR);
      await chamar(c, 'cancelar_ticket', [ticketId, corpo.motivo]);
    });
    return reply.code(204).send();
  });

  app.post('/tickets/:id/registrar', { preHandler: exigirAutenticacao }, async (req, reply) => {
    const ticketId = ticketDaRota(req);
    const corpo = EntradaRegistrar.parse(req.body ?? {});
    await comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_REGISTRAR);
      await chamar(c, 'registrar_ticket_sistema_interno', [
        ticketId,
        corpo.protocolo ?? null,
        corpo.observacao ?? null,
      ]);
    });
    return reply.code(204).send();
  });

  // Oficinas com seus colaboradores; `minha` marca a oficina do login de oficina.
  app.get('/oficinas', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, ...PERFIS_TICKET);
      const res = await c.query(`
        SELECT o.id, o.nome, o.terceirizada, o.orientacao, o.ativo,
               o.id IS NOT DISTINCT FROM app.current_oficina() AS minha,
               coalesce(
                 json_agg(json_build_object('id', cm.id, 'nome', cm.nome, 'ativo', cm.ativo)
                          ORDER BY cm.nome) FILTER (WHERE cm.id IS NOT NULL),
                 '[]'::json
               ) AS colaboradores
        FROM app.oficina o
        LEFT JOIN app.colaborador_oficina co ON co.oficina_id = o.id
        LEFT JOIN app.colaborador_manutencao cm ON cm.id = co.colaborador_id
        GROUP BY o.id
        ORDER BY o.ordem, o.nome`);
      return res.rows;
    });
  });

  app.get('/colaboradores-manutencao', { preHandler: exigirAutenticacao }, async (req) => {
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'GESTAO_MANUTENCAO', 'ADMIN');
      const res = await c.query(`
        SELECT cm.id, cm.nome, cm.ativo,
               coalesce(json_agg(co.oficina_id) FILTER (WHERE co.oficina_id IS NOT NULL), '[]'::json)
                 AS oficinas
        FROM app.colaborador_manutencao cm
        LEFT JOIN app.colaborador_oficina co ON co.colaborador_id = cm.id
        GROUP BY cm.id
        ORDER BY cm.nome`);
      return res.rows;
    });
  });

  app.post('/colaboradores-manutencao', { preHandler: exigirAutenticacao }, async (req) => {
    const corpo = EntradaColaborador.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'GESTAO_MANUTENCAO', 'ADMIN');
      const novoId = await chamar(c, 'salvar_colaborador_manutencao', [
        null,
        corpo.nome,
        corpo.ativo ?? true,
        corpo.oficinas,
      ]);
      return { id: novoId };
    });
  });

  app.patch('/colaboradores-manutencao/:id', { preHandler: exigirAutenticacao }, async (req) => {
    const colaboradorId = uuidDoParametro(
      (req.params as { id: string }).id,
      'COLABORADOR_NAO_ENCONTRADO',
      'Colaborador não encontrado',
    );
    const corpo = EntradaColaborador.parse(req.body);
    return comContextoDoUsuario(id(req), async (c, ctx) => {
      exigirPerfil(ctx, 'GESTAO_MANUTENCAO', 'ADMIN');
      await chamar(c, 'salvar_colaborador_manutencao', [
        colaboradorId,
        corpo.nome,
        corpo.ativo ?? true,
        corpo.oficinas,
      ]);
      return { id: colaboradorId };
    });
  });
}
