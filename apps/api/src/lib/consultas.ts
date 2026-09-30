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
