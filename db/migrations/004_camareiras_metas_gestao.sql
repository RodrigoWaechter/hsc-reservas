-- up migration

CREATE TYPE app.colaborador_funcao AS ENUM ('HIGIENIZACAO', 'CAMAREIRA');

ALTER TABLE app.colaborador_higienizacao
  ADD COLUMN funcao app.colaborador_funcao NOT NULL DEFAULT 'HIGIENIZACAO';

ALTER TABLE app.checklist
  ADD COLUMN preenchido_colaborador_id uuid REFERENCES app.colaborador_higienizacao(id);

ALTER TABLE app.meta_tempo
  ADD COLUMN atualizado_em timestamptz,
  ADD COLUMN atualizado_por uuid REFERENCES app.usuario(id);

UPDATE app.meta_tempo
SET minutos_limpeza = 40, minutos_vestir = 30
WHERE minutos_limpeza IS NULL AND minutos_vestir IS NULL;

ALTER TYPE app.usuario_perfil ADD VALUE IF NOT EXISTS 'GESTAO_HIGIENIZACAO';

-- down migration
ALTER TABLE app.meta_tempo DROP COLUMN IF EXISTS atualizado_por;
ALTER TABLE app.meta_tempo DROP COLUMN IF EXISTS atualizado_em;
ALTER TABLE app.checklist DROP COLUMN IF EXISTS preenchido_colaborador_id;
ALTER TABLE app.colaborador_higienizacao DROP COLUMN IF EXISTS funcao;
DROP TYPE IF EXISTS app.colaborador_funcao;
