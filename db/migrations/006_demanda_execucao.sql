-- up migration

ALTER TABLE app.demanda ADD COLUMN execucao_id uuid REFERENCES app.execucao(id);

-- down migration
ALTER TABLE app.demanda DROP COLUMN IF EXISTS execucao_id;
