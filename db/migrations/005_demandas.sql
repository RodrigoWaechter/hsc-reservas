-- up migration

CREATE TABLE app.demanda (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  leito_id uuid NOT NULL REFERENCES app.leito(id) ON DELETE CASCADE,
  etapa app.execucao_etapa NOT NULL,
  carrinho_id uuid REFERENCES app.usuario(id),
  colaborador_id uuid NOT NULL REFERENCES app.colaborador_higienizacao(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid NOT NULL REFERENCES app.usuario(id),
  encerrada_em timestamptz,
  encerramento text CHECK (encerramento IN ('INICIADA', 'CANCELADA')),
  CHECK ((etapa = 'LIMPEZA') = (carrinho_id IS NOT NULL)),
  CHECK ((encerrada_em IS NULL) = (encerramento IS NULL))
);

CREATE UNIQUE INDEX demanda_aberta_ux ON app.demanda (leito_id, etapa) WHERE encerrada_em IS NULL;
CREATE INDEX demanda_carrinho_idx ON app.demanda (carrinho_id) WHERE encerrada_em IS NULL;

-- down migration
DROP TABLE IF EXISTS app.demanda;
