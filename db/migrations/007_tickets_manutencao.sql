-- up migration

-- Tickets de manutenção: a camareira abre (com foto), a gestão de manutenção
-- encaminha para uma oficina, a oficina repara e devolve para revisão.

ALTER TYPE app.usuario_perfil ADD VALUE IF NOT EXISTS 'GESTAO_MANUTENCAO';
ALTER TYPE app.usuario_perfil ADD VALUE IF NOT EXISTS 'OFICINA';

CREATE TABLE app.oficina (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  terceirizada boolean NOT NULL DEFAULT false,
  orientacao text,
  ordem smallint NOT NULL DEFAULT 0,
  ativo boolean NOT NULL DEFAULT true
);

-- Login de oficina: um usuário com perfil OFICINA ligado a uma oficina.
ALTER TABLE app.usuario ADD COLUMN oficina_id uuid REFERENCES app.oficina(id);

CREATE TABLE app.colaborador_manutencao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

-- Um colaborador pode atender mais de uma oficina (ex.: Elétrica e Equipamento).
CREATE TABLE app.colaborador_oficina (
  colaborador_id uuid NOT NULL REFERENCES app.colaborador_manutencao(id) ON DELETE CASCADE,
  oficina_id uuid NOT NULL REFERENCES app.oficina(id) ON DELETE CASCADE,
  PRIMARY KEY (colaborador_id, oficina_id)
);

CREATE TYPE app.ticket_estado AS ENUM (
  'ABERTO',              -- aguardando a gestão de manutenção encaminhar
  'ENCAMINHADO',         -- na fila da oficina
  'EM_REPARO',           -- oficina trabalhando
  'AGUARDANDO_REVISAO',  -- oficina concluiu; gestão confere
  'FINALIZADO',
  'CANCELADO'
);

CREATE TABLE app.ticket (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  leito_id uuid REFERENCES app.leito(id),
  local text,
  descricao text NOT NULL,
  origem text NOT NULL DEFAULT 'AVULSO' CHECK (origem IN ('AVULSO', 'CHECKLIST')),
  checklist_id uuid REFERENCES app.checklist(id),
  checklist_item_ordem smallint,
  estado app.ticket_estado NOT NULL DEFAULT 'ABERTO',
  oficina_id uuid REFERENCES app.oficina(id),
  responsavel_id uuid REFERENCES app.colaborador_manutencao(id),
  aberto_em timestamptz NOT NULL DEFAULT now(),
  aberto_por uuid NOT NULL REFERENCES app.usuario(id),
  aberto_colaborador_id uuid REFERENCES app.colaborador_higienizacao(id),
  aberto_por_nome text NOT NULL,
  encaminhado_em timestamptz,
  reparo_inicio_em timestamptz,
  reparo_fim_em timestamptz,
  encerrado_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (leito_id IS NOT NULL OR length(trim(coalesce(local, ''))) > 0),
  CHECK (estado = 'ABERTO' OR estado = 'CANCELADO' OR oficina_id IS NOT NULL)
);

CREATE INDEX ticket_estado_idx ON app.ticket (estado);
CREATE INDEX ticket_oficina_idx ON app.ticket (oficina_id);
CREATE INDEX ticket_leito_idx ON app.ticket (leito_id);

-- Linha do tempo: cada passo do ticket, com quem fez e quando (rastreabilidade).
CREATE TABLE app.ticket_evento (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES app.ticket(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  estado_anterior app.ticket_estado,
  estado_novo app.ticket_estado,
  ocorrido_em timestamptz NOT NULL DEFAULT now(),
  usuario_id uuid REFERENCES app.usuario(id),
  autor_nome text,
  colaborador_higienizacao_id uuid REFERENCES app.colaborador_higienizacao(id),
  colaborador_manutencao_id uuid REFERENCES app.colaborador_manutencao(id),
  oficina_id uuid REFERENCES app.oficina(id),
  observacao text
);
CREATE INDEX ticket_evento_ticket_idx ON app.ticket_evento (ticket_id, ocorrido_em);

-- Fotos guardadas no próprio banco (já reduzidas no tablet), entram no backup.
CREATE TABLE app.ticket_foto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES app.ticket(id) ON DELETE CASCADE,
  etapa text NOT NULL CHECK (etapa IN ('ABERTURA', 'CONCLUSAO')),
  mime text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  dados bytea NOT NULL CHECK (octet_length(dados) <= 1572864),
  enviada_em timestamptz NOT NULL DEFAULT now(),
  enviada_por uuid NOT NULL REFERENCES app.usuario(id)
);
CREATE INDEX ticket_foto_ticket_idx ON app.ticket_foto (ticket_id);

INSERT INTO app.oficina (nome, terceirizada, orientacao, ordem) VALUES
  ('Pintura', false, NULL, 1),
  ('Serviços Gerais', false, NULL, 2),
  ('Elétrica', false, NULL, 3),
  ('Hidráulica', false, NULL, 4),
  ('Climatização', true, 'Serviço terceiro — repassar para Everton, Alice ou Allan.', 5),
  ('Equipamento', false, NULL, 6),
  ('Marcenaria', false, NULL, 7),
  ('Mecânica', true, 'Serviço terceiro — repassar para Everton, Alice ou Allan.', 8),
  ('Obras', true, 'Serviço terceiro — repassar para Everton, Alice ou Allan.', 9),
  ('Jardinagem', false, NULL, 10);

INSERT INTO app.colaborador_manutencao (nome) VALUES
  ('Alvino Franco Lima'),
  ('Darlei Eriberto Emmel'),
  ('Julio Cesar'),
  ('Vinicius Moraes Rodrigues'),
  ('Elio Miguel Henn'),
  ('Allan Daaibs Hasselmann Teixeira'),
  ('Carlos Alcemar'),
  ('Marcio Becker'),
  ('Tales André Schul'),
  ('Jair Jesus Eisermann');

INSERT INTO app.colaborador_oficina (colaborador_id, oficina_id)
SELECT c.id, o.id
FROM (VALUES
  ('Alvino Franco Lima', 'Pintura'),
  ('Darlei Eriberto Emmel', 'Serviços Gerais'),
  ('Julio Cesar', 'Serviços Gerais'),
  ('Vinicius Moraes Rodrigues', 'Serviços Gerais'),
  ('Elio Miguel Henn', 'Elétrica'),
  ('Allan Daaibs Hasselmann Teixeira', 'Elétrica'),
  ('Carlos Alcemar', 'Elétrica'),
  ('Marcio Becker', 'Hidráulica'),
  ('Elio Miguel Henn', 'Equipamento'),
  ('Allan Daaibs Hasselmann Teixeira', 'Equipamento'),
  ('Tales André Schul', 'Marcenaria'),
  ('Jair Jesus Eisermann', 'Jardinagem')
) AS v(colaborador, oficina)
JOIN app.colaborador_manutencao c ON c.nome = v.colaborador
JOIN app.oficina o ON o.nome = v.oficina;

-- down migration
DROP TABLE IF EXISTS app.ticket_foto;
DROP TABLE IF EXISTS app.ticket_evento;
DROP TABLE IF EXISTS app.ticket;
DROP TYPE IF EXISTS app.ticket_estado;
DROP TABLE IF EXISTS app.colaborador_oficina;
DROP TABLE IF EXISTS app.colaborador_manutencao;
ALTER TABLE app.usuario DROP COLUMN IF EXISTS oficina_id;
DROP TABLE IF EXISTS app.oficina;
