export const LISTA_RESERVAS_SQL = `
  SELECT r.id, r.criado_em, r.atendimento, r.nome_paciente, r.data_nascimento, r.sexo,
         r.setor_origem_id, s.nome AS setor_origem, r.tipo_leito_id, t.descricao AS tipo_leito,
         r.convenio_id, cv.descricao AS convenio, r.medico, r.isolamento, r.observacao,
         r.prioridade, r.estado::text AS estado, r.leito_id, l.identificacao AS leito,
         r.criado_por, u.nome AS criado_por_nome,
         r.leito_associado_em, r.atendida_em, r.cancelada_em, r.motivo_cancelamento
  FROM app.reserva r
  JOIN app.setor s ON s.id = r.setor_origem_id
  LEFT JOIN app.tipo_leito t ON t.id = r.tipo_leito_id
  LEFT JOIN app.convenio_acomodacao cv ON cv.id = r.convenio_id
  LEFT JOIN app.leito l ON l.id = r.leito_id
  LEFT JOIN app.usuario u ON u.id = r.criado_por
  ORDER BY r.prioridade NULLS LAST, r.criado_em DESC
`;

export const RESERVA_POR_ID_SQL = `
  SELECT r.id, r.criado_em, r.atendimento, r.nome_paciente, r.data_nascimento, r.sexo,
         r.setor_origem_id, s.nome AS setor_origem, r.tipo_leito_id, t.descricao AS tipo_leito,
         r.convenio_id, cv.descricao AS convenio, r.medico, r.isolamento, r.observacao,
         r.prioridade, r.estado::text AS estado, r.leito_id, l.identificacao AS leito,
         r.criado_por, u.nome AS criado_por_nome,
         r.leito_associado_em, r.atendida_em, r.cancelada_em, r.motivo_cancelamento
  FROM app.reserva r
  JOIN app.setor s ON s.id = r.setor_origem_id
  LEFT JOIN app.tipo_leito t ON t.id = r.tipo_leito_id
  LEFT JOIN app.convenio_acomodacao cv ON cv.id = r.convenio_id
  LEFT JOIN app.leito l ON l.id = r.leito_id
  LEFT JOIN app.usuario u ON u.id = r.criado_por
  WHERE r.id = $1
`;

export const EXECUCOES_DA_RESERVA_SQL = `
  SELECT e.id, e.etapa::text AS etapa, e.tipo_limpeza::text AS tipo_limpeza,
         e.inicio_em, e.fim_em, e.entrada_manual, l.identificacao AS leito,
         ui.nome AS inicio_por_nome, uf.nome AS fim_por_nome, ch.nome AS colaboradora
  FROM app.execucao e
  JOIN app.leito l ON l.id = e.leito_id
  LEFT JOIN app.usuario ui ON ui.id = e.inicio_por
  LEFT JOIN app.usuario uf ON uf.id = e.fim_por
  LEFT JOIN app.colaborador_higienizacao ch ON ch.id = e.inicio_colaborador_id
  WHERE e.reserva_id = $1
  ORDER BY e.inicio_em NULLS LAST, e.criado_em
`;

export const HISTORICO_DA_RESERVA_SQL = `
  SELECT id, acao, estado_anterior, estado_novo, dados_alterados, motivo,
         usuario_id, colaborador_id, ocorrido_em
  FROM app.historico
  WHERE entidade = 'RESERVA' AND entidade_id = $1
  ORDER BY id
`;

export const LISTA_LEITOS_SQL = `
  SELECT l.id, l.identificacao, l.setor_id, s.nome AS setor, l.descricao_acomodacao, l.codigo_mv,
         l.estado::text AS estado, l.ativo, l.estado_atualizado_em,
         ua.nome AS estado_atualizado_por_nome, ca.nome AS estado_atualizado_por_colaboradora,
         r.id AS reserva_id, r.nome_paciente AS reserva_paciente, r.atendimento AS reserva_atendimento
  FROM app.leito l
  JOIN app.setor s ON s.id = l.setor_id
  LEFT JOIN app.usuario ua ON ua.id = l.estado_atualizado_por
  LEFT JOIN app.colaborador_higienizacao ca ON ca.id = l.estado_atualizado_colaborador_id
  LEFT JOIN app.reserva r ON r.leito_id = l.id AND r.estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
  WHERE ($1::uuid IS NULL OR l.setor_id = $1::uuid)
  ORDER BY s.nome, l.identificacao
`;

export const LISTA_LEITOS_COM_QR_SQL = `
  SELECT l.id, l.identificacao, l.setor_id, s.nome AS setor, l.descricao_acomodacao, l.codigo_mv,
         l.estado::text AS estado, l.ativo, l.estado_atualizado_em,
         ua.nome AS estado_atualizado_por_nome, ca.nome AS estado_atualizado_por_colaboradora,
         l.qr_token,
         r.id AS reserva_id, r.nome_paciente AS reserva_paciente, r.atendimento AS reserva_atendimento
  FROM app.leito l
  JOIN app.setor s ON s.id = l.setor_id
  LEFT JOIN app.usuario ua ON ua.id = l.estado_atualizado_por
  LEFT JOIN app.colaborador_higienizacao ca ON ca.id = l.estado_atualizado_colaborador_id
  LEFT JOIN app.reserva r ON r.leito_id = l.id AND r.estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
  WHERE ($1::uuid IS NULL OR l.setor_id = $1::uuid)
  ORDER BY s.nome, l.identificacao
`;

export const FILA_SQL = `
  SELECT l.id AS leito_id, l.identificacao AS leito, l.qr_token AS leito_token, l.setor_id, s.nome AS setor,
         l.estado::text AS estado,
         r.id AS reserva_id, r.atendimento, r.nome_paciente, r.prioridade, r.isolamento,
         t.descricao AS tipo_leito
  FROM app.leito l
  JOIN app.setor s ON s.id = l.setor_id
  LEFT JOIN app.reserva r ON r.leito_id = l.id AND r.estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
  LEFT JOIN app.tipo_leito t ON t.id = r.tipo_leito_id
  WHERE l.ativo AND l.estado IN ('SUJO', 'LIMPO')
  ORDER BY r.prioridade NULLS LAST, l.estado, s.nome, l.identificacao
`;

export const META_ETAPA_SQL = `(
  CASE e.etapa
    WHEN 'LIMPEZA' THEN (
      SELECT mt.minutos_limpeza FROM app.meta_tempo mt
      WHERE mt.tipo_limpeza = COALESCE(e.tipo_limpeza, 'LEITO')
    )
    ELSE (
      SELECT mt.minutos_vestir FROM app.meta_tempo mt
      WHERE mt.tipo_limpeza = COALESCE(app.tipo_ultima_limpeza(e.leito_id, e.inicio_em), 'LEITO')
    )
  END
)`;

export const SITUACAO_LEITOS_SQL = `
  SELECT l.id AS leito_id, l.identificacao AS leito, l.setor_id, s.nome AS setor,
         l.descricao_acomodacao, l.estado::text AS estado, l.estado_atualizado_em,
         r.id AS reserva_id, r.prioridade, r.isolamento, r.observacao AS reserva_observacao,
         t.descricao AS tipo_leito, cv.descricao AS convenio, so.nome AS origem,
         e.etapa::text AS etapa_aberta, e.inicio_em AS etapa_inicio_em,
         coalesce(app.nome_colaboradora(e.inicio_colaborador_id), ue.nome) AS etapa_responsavel,
         CASE WHEN e.id IS NOT NULL THEN ${META_ETAPA_SQL} END AS etapa_meta_minutos,
         CASE WHEN l.estado = 'LIMPO' THEN app.tipo_ultima_limpeza(l.id)::text END
           AS ultima_limpeza_tipo,
         l.estado = 'PRONTO' AND coalesce(ult.manutencao, 0) > 0 AS manutencao_pendente,
         CASE WHEN l.estado = 'PRONTO' THEN coalesce(ult.nao_conformes, 0) ELSE 0 END
           AS nao_conformes_pendentes,
         d.id AS demanda_id, d.criado_em AS demanda_em, uc.nome AS demanda_carrinho,
         d.carrinho_id AS demanda_carrinho_id, app.nome_colaboradora(d.colaborador_id) AS demanda_camareira,
         d.colaborador_id AS demanda_camareira_id
  FROM app.leito l
  JOIN app.setor s ON s.id = l.setor_id
  LEFT JOIN app.reserva r ON r.leito_id = l.id AND r.estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
  LEFT JOIN app.tipo_leito t ON t.id = r.tipo_leito_id
  LEFT JOIN app.convenio_acomodacao cv ON cv.id = r.convenio_id
  LEFT JOIN app.setor so ON so.id = r.setor_origem_id
  LEFT JOIN app.execucao e ON e.leito_id = l.id AND e.fim_em IS NULL
  LEFT JOIN app.usuario ue ON ue.id = e.inicio_por
  LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE NOT cr.conforme)::int AS nao_conformes,
           count(*) FILTER (WHERE cr.manutencao)::int AS manutencao
    FROM app.checklist_resposta cr
    WHERE cr.checklist_id = (
      SELECT ck.id FROM app.checklist ck JOIN app.execucao ex ON ex.id = ck.execucao_id
      WHERE ex.leito_id = l.id ORDER BY ck.preenchido_em DESC LIMIT 1
    )
  ) ult ON true
  LEFT JOIN app.demanda d ON d.leito_id = l.id AND d.encerrada_em IS NULL
    AND d.etapa = CASE l.estado WHEN 'SUJO' THEN 'LIMPEZA'::app.execucao_etapa
                                WHEN 'LIMPO' THEN 'VESTIR'::app.execucao_etapa END
  LEFT JOIN app.usuario uc ON uc.id = d.carrinho_id
  WHERE l.ativo AND ($1::uuid IS NULL OR l.setor_id = $1::uuid)
  ORDER BY s.nome, l.identificacao
`;

export const DEMANDAS_CARRINHO_SQL = `
  SELECT d.id, d.criado_em, l.id AS leito_id, l.identificacao AS leito, s.nome AS setor,
         l.descricao_acomodacao, r.prioridade, r.isolamento, r.observacao AS reserva_observacao,
         app.nome_colaboradora(d.colaborador_id) AS designada_por
  FROM app.demanda d
  JOIN app.leito l ON l.id = d.leito_id
  JOIN app.setor s ON s.id = l.setor_id
  LEFT JOIN app.reserva r ON r.leito_id = l.id AND r.estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
  WHERE d.encerrada_em IS NULL AND d.etapa = 'LIMPEZA' AND d.carrinho_id = $1
    AND l.ativo AND l.estado = 'SUJO'
    AND NOT EXISTS (
      SELECT 1 FROM app.execucao x
      WHERE x.inicio_por = $1 AND x.etapa = 'LIMPEZA' AND x.fim_em IS NULL
    )
  ORDER BY r.prioridade NULLS LAST, d.criado_em
  LIMIT 1
`;

export const ESPERA_HIGIENIZACAO_SQL = `
  SELECT d.id, l.identificacao AS leito, s.nome AS setor,
         d.criado_em AS designada_em, e.inicio_em AS iniciada_em,
         round(extract(epoch FROM e.inicio_em - d.criado_em) / 60)::int AS espera_minutos,
         uc.nome AS carrinho, app.nome_colaboradora(d.colaborador_id) AS camareira,
         app.nome_colaboradora(e.inicio_colaborador_id) AS higienizadora
  FROM app.demanda d
  JOIN app.execucao e ON e.id = d.execucao_id
  JOIN app.leito l ON l.id = d.leito_id
  JOIN app.setor s ON s.id = l.setor_id
  LEFT JOIN app.usuario uc ON uc.id = d.carrinho_id
  WHERE d.etapa = 'LIMPEZA' AND d.encerramento = 'INICIADA'
    AND (e.inicio_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1::date AND $2::date
  ORDER BY e.inicio_em DESC
`;

export const ESPERA_CAMAREIRA_SQL = `
  SELECT e.id, l.identificacao AS leito, s.nome AS setor,
         lp.fim_em AS limpo_em, d.criado_em AS assumida_em, e.inicio_em AS iniciada_em,
         round(extract(epoch FROM e.inicio_em - lp.fim_em) / 60)::int AS espera_minutos,
         app.nome_colaboradora(e.inicio_colaborador_id) AS camareira
  FROM app.execucao e
  JOIN app.leito l ON l.id = e.leito_id
  JOIN app.setor s ON s.id = l.setor_id
  JOIN LATERAL (
    SELECT x.fim_em FROM app.execucao x
    WHERE x.leito_id = e.leito_id AND x.etapa = 'LIMPEZA' AND x.fim_em <= e.inicio_em
    ORDER BY x.fim_em DESC LIMIT 1
  ) lp ON true
  LEFT JOIN app.demanda d ON d.execucao_id = e.id
  WHERE e.etapa = 'VESTIR'
    AND (e.inicio_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1::date AND $2::date
  ORDER BY e.inicio_em DESC
`;
