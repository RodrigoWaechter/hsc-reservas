-- up migration
-- Schema inicial do Sistema de Gestão de Reservas de Leito (PRD seção 9).
-- Todas as tabelas vivem no schema app, com datas em timestamptz (relógio do servidor).

CREATE SCHEMA IF NOT EXISTS app;
GRANT USAGE ON SCHEMA app TO hsc_app;

CREATE TYPE app.usuario_perfil AS ENUM ('SETOR', 'NIR', 'CAMAREIRA', 'HIGIENIZACAO', 'ADMIN');
CREATE TYPE app.leito_estado AS ENUM ('SUJO', 'EM_LIMPEZA', 'LIMPO', 'EM_ARRUMACAO', 'PRONTO');
CREATE TYPE app.reserva_estado AS ENUM ('SEM_LEITO', 'LEITO_DEFINIDO', 'ATENDIDA', 'CANCELADA');
CREATE TYPE app.execucao_etapa AS ENUM ('LIMPEZA', 'VESTIR');
CREATE TYPE app.tipo_limpeza AS ENUM ('LEITO', 'TERMINAL_PARCIAL', 'TERMINAL_COMPLETA');
CREATE TYPE app.historico_entidade AS ENUM ('RESERVA', 'LEITO', 'EXECUCAO', 'ADMIN');

CREATE TABLE app.setor (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  ramal text,
  solicitante boolean NOT NULL DEFAULT true,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX setor_nome_ux ON app.setor (nome);

CREATE TABLE app.usuario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  email text NOT NULL,
  senha_hash text NOT NULL,
  perfil app.usuario_perfil NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  trocar_senha boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX usuario_email_ux ON app.usuario (lower(email));

CREATE TABLE app.usuario_setor (
  usuario_id uuid NOT NULL REFERENCES app.usuario(id) ON DELETE CASCADE,
  setor_id uuid NOT NULL REFERENCES app.setor(id),
  PRIMARY KEY (usuario_id, setor_id)
);

CREATE TABLE app.tipo_leito (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  descricao text NOT NULL,
  ativo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX tipo_leito_descricao_ux ON app.tipo_leito (upper(descricao));

CREATE TABLE app.convenio_acomodacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  descricao text NOT NULL,
  ativo boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX convenio_descricao_ux ON app.convenio_acomodacao (upper(descricao));

CREATE TABLE app.colaborador_higienizacao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  matricula text,
  qr_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.leito (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setor_id uuid NOT NULL REFERENCES app.setor(id),
  identificacao text NOT NULL,
  descricao_acomodacao text,
  codigo_mv text,
  estado app.leito_estado NOT NULL DEFAULT 'SUJO',
  estado_atualizado_em timestamptz,
  estado_atualizado_por uuid REFERENCES app.usuario(id),
  estado_atualizado_colaborador_id uuid REFERENCES app.colaborador_higienizacao(id),
  qr_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX leito_identificacao_ux ON app.leito (identificacao);
CREATE INDEX leito_setor_idx ON app.leito (setor_id);
CREATE INDEX leito_estado_idx ON app.leito (estado);

CREATE TABLE app.reserva (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid NOT NULL REFERENCES app.usuario(id),
  setor_origem_id uuid NOT NULL REFERENCES app.setor(id),
  atendimento text NOT NULL,
  nome_paciente text NOT NULL,
  data_nascimento date NOT NULL CHECK (data_nascimento <= current_date),
  sexo text NOT NULL CHECK (sexo IN ('M', 'F')),
  tipo_leito_id uuid NOT NULL REFERENCES app.tipo_leito(id),
  convenio_id uuid NOT NULL REFERENCES app.convenio_acomodacao(id),
  medico text NOT NULL,
  isolamento text,
  observacao text,
  prioridade smallint CHECK (prioridade BETWEEN 1 AND 3),
  leito_id uuid REFERENCES app.leito(id),
  leito_associado_em timestamptz,
  leito_associado_por uuid REFERENCES app.usuario(id),
  estado app.reserva_estado NOT NULL DEFAULT 'SEM_LEITO',
  atendida_em timestamptz,
  cancelada_em timestamptz,
  cancelada_por uuid REFERENCES app.usuario(id),
  motivo_cancelamento text,
  CHECK ((leito_id IS NULL) = (leito_associado_em IS NULL)),
  CHECK (estado <> 'ATENDIDA' OR atendida_em IS NOT NULL),
  CHECK (
    estado <> 'CANCELADA'
    OR (cancelada_em IS NOT NULL AND length(trim(motivo_cancelamento)) > 0)
  )
);

CREATE UNIQUE INDEX reserva_leito_aberto_ux ON app.reserva (leito_id)
  WHERE estado IN ('SEM_LEITO', 'LEITO_DEFINIDO') AND leito_id IS NOT NULL;
CREATE INDEX reserva_estado_idx ON app.reserva (estado);
CREATE INDEX reserva_setor_idx ON app.reserva (setor_origem_id);
CREATE INDEX reserva_atendimento_idx ON app.reserva (atendimento);
CREATE INDEX reserva_criado_em_idx ON app.reserva (criado_em DESC);

CREATE TABLE app.execucao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  leito_id uuid NOT NULL REFERENCES app.leito(id),
  reserva_id uuid REFERENCES app.reserva(id),
  etapa app.execucao_etapa NOT NULL,
  tipo_limpeza app.tipo_limpeza,
  inicio_em timestamptz,
  inicio_por uuid REFERENCES app.usuario(id),
  inicio_colaborador_id uuid REFERENCES app.colaborador_higienizacao(id),
  fim_em timestamptz,
  fim_por uuid REFERENCES app.usuario(id),
  fim_colaborador_id uuid REFERENCES app.colaborador_higienizacao(id),
  entrada_manual boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (etapa <> 'VESTIR' OR tipo_limpeza IS NULL),
  CHECK (etapa <> 'LIMPEZA' OR inicio_colaborador_id IS NOT NULL),
  CHECK (fim_em IS NULL OR inicio_em IS NOT NULL AND fim_em >= inicio_em),
  CHECK (etapa <> 'LIMPEZA' OR fim_em IS NULL OR tipo_limpeza IS NOT NULL)
);
CREATE UNIQUE INDEX execucao_aberta_ux ON app.execucao (leito_id, etapa) WHERE fim_em IS NULL;
CREATE INDEX execucao_leito_idx ON app.execucao (leito_id);
CREATE INDEX execucao_reserva_idx ON app.execucao (reserva_id);

CREATE TABLE app.historico (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entidade app.historico_entidade NOT NULL,
  entidade_id uuid NOT NULL,
  acao text NOT NULL,
  estado_anterior text,
  estado_novo text,
  dados_alterados jsonb,
  motivo text,
  usuario_id uuid REFERENCES app.usuario(id),
  colaborador_id uuid REFERENCES app.colaborador_higienizacao(id),
  ocorrido_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX historico_entidade_idx ON app.historico (entidade, entidade_id, ocorrido_em);

-- down migration
DROP TABLE IF EXISTS app.historico;
DROP TABLE IF EXISTS app.execucao;
DROP TABLE IF EXISTS app.reserva;
DROP TABLE IF EXISTS app.leito;
DROP TABLE IF EXISTS app.colaborador_higienizacao;
DROP TABLE IF EXISTS app.convenio_acomodacao;
DROP TABLE IF EXISTS app.tipo_leito;
DROP TABLE IF EXISTS app.usuario_setor;
DROP TABLE IF EXISTS app.usuario;
DROP TABLE IF EXISTS app.setor;
DROP TYPE IF EXISTS app.historico_entidade;
DROP TYPE IF EXISTS app.tipo_limpeza;
DROP TYPE IF EXISTS app.execucao_etapa;
DROP TYPE IF EXISTS app.reserva_estado;
DROP TYPE IF EXISTS app.leito_estado;
DROP TYPE IF EXISTS app.usuario_perfil;
DROP SCHEMA IF EXISTS app CASCADE;
