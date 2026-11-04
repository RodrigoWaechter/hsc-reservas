-- up migration

CREATE TYPE app.checklist_modelo AS ENUM ('LEITO', 'TERMINAL');

CREATE TABLE app.checklist_item (
  modelo app.checklist_modelo NOT NULL,
  ordem smallint NOT NULL,
  grupo text NOT NULL,
  descricao text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  PRIMARY KEY (modelo, ordem)
);

CREATE TABLE app.checklist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  execucao_id uuid NOT NULL UNIQUE REFERENCES app.execucao(id),
  modelo app.checklist_modelo NOT NULL,
  codigo_documento text NOT NULL,
  observacao text,
  preenchido_em timestamptz NOT NULL DEFAULT now(),
  preenchido_por uuid NOT NULL REFERENCES app.usuario(id)
);

CREATE TABLE app.checklist_resposta (
  checklist_id uuid NOT NULL REFERENCES app.checklist(id) ON DELETE CASCADE,
  item_ordem smallint NOT NULL,
  grupo text NOT NULL,
  descricao text NOT NULL,
  conforme boolean NOT NULL,
  manutencao boolean NOT NULL DEFAULT false,
  observacao text,
  PRIMARY KEY (checklist_id, item_ordem)
);
CREATE INDEX checklist_resposta_manutencao_idx ON app.checklist_resposta (checklist_id)
  WHERE manutencao;

CREATE TABLE app.meta_tempo (
  tipo_limpeza app.tipo_limpeza PRIMARY KEY,
  minutos_limpeza integer CHECK (minutos_limpeza > 0),
  minutos_vestir integer CHECK (minutos_vestir > 0)
);

INSERT INTO app.meta_tempo (tipo_limpeza, minutos_limpeza, minutos_vestir) VALUES
  ('LEITO', 40, 30),
  ('TERMINAL_PARCIAL', NULL, NULL),
  ('TERMINAL_COMPLETA', NULL, NULL);

INSERT INTO app.checklist_item (modelo, ordem, grupo, descricao) VALUES
  ('LEITO', 1, 'Leito', 'Luz de cabeceira'),
  ('LEITO', 2, 'Leito', 'Paredes e rodapés limpos'),
  ('LEITO', 3, 'Leito', 'Cama está limpa'),
  ('LEITO', 4, 'Leito', 'Cama vestida'),
  ('LEITO', 5, 'Leito', 'Condições colchões e travesseiros'),
  ('LEITO', 6, 'Leito', 'Estrutura da cama funciona'),
  ('LEITO', 7, 'Leito', 'Poltronas e sofás limpos'),
  ('LEITO', 8, 'Leito', 'Mesa de cabeceira (interno/externo)'),
  ('LEITO', 9, 'Leito', 'Mesa de apoio'),
  ('LEITO', 10, 'Leito', 'Armários limpos e cabides'),
  ('LEITO', 11, 'Leito', 'Televisores, controles e telefone'),
  ('LEITO', 12, 'Leito', 'Escada'),
  ('LEITO', 13, 'Leito', 'Pisos estão limpos'),
  ('LEITO', 14, 'Leito', 'Suporte de soro'),
  ('LEITO', 15, 'Leito', 'Régua de gases e oxigênio');

INSERT INTO app.checklist_item (modelo, ordem, grupo, descricao) VALUES
  ('TERMINAL', 1, 'Quarto', 'Portas'),
  ('TERMINAL', 2, 'Quarto', 'Batente e maçaneta'),
  ('TERMINAL', 3, 'Quarto', 'Lustres e luminárias limpas'),
  ('TERMINAL', 4, 'Quarto', 'Paredes e rodapés limpos'),
  ('TERMINAL', 5, 'Quarto', 'Tomadas, interruptores, fiação'),
  ('TERMINAL', 6, 'Quarto', 'Janelas/esquadrias/cortinas'),
  ('TERMINAL', 7, 'Quarto', 'Para-peito e telas limpas e íntegras'),
  ('TERMINAL', 8, 'Quarto', 'Vidros limpos e íntegros'),
  ('TERMINAL', 9, 'Quarto', 'Cama está limpa e vestida'),
  ('TERMINAL', 10, 'Quarto', 'Condições colchões e travesseiros'),
  ('TERMINAL', 11, 'Quarto', 'Estrutura da cama funciona'),
  ('TERMINAL', 12, 'Quarto', 'Poltronas e sofás limpos'),
  ('TERMINAL', 13, 'Quarto', 'Mesas de cabeceira e de apoio'),
  ('TERMINAL', 14, 'Quarto', 'Armários limpos e cabides'),
  ('TERMINAL', 15, 'Quarto', 'Dispensadores limpos'),
  ('TERMINAL', 16, 'Quarto', 'Saídas de ar-condicionado limpas'),
  ('TERMINAL', 17, 'Quarto', 'Televisores, controles e telefone'),
  ('TERMINAL', 18, 'Quarto', 'Frigobar limpo e funcionando'),
  ('TERMINAL', 19, 'Quarto', 'Pisos estão limpos'),
  ('TERMINAL', 20, 'Banheiro', 'Ralos estão limpos'),
  ('TERMINAL', 21, 'Banheiro', 'Rejuntes limpos'),
  ('TERMINAL', 22, 'Banheiro', 'Espelhos e pias limpos'),
  ('TERMINAL', 23, 'Banheiro', 'Vaso está limpo e descarga funciona'),
  ('TERMINAL', 24, 'Banheiro', 'Chuveiro limpo e funcionando'),
  ('TERMINAL', 25, 'Banheiro', 'Lixeiras possuem identificação'),
  ('TERMINAL', 26, 'Banheiro', 'Lixeiras limpas e com sacos'),
  ('TERMINAL', 27, 'Banheiro', 'Há kits de higiene'),
  ('TERMINAL', 28, 'Banheiro', 'Possui kit (cuba/comadre)'),
  ('TERMINAL', 29, 'Banheiro', 'Cortina de banho e tapetes');

-- down migration
DROP TABLE IF EXISTS app.checklist_resposta;
DROP TABLE IF EXISTS app.checklist;
DROP TABLE IF EXISTS app.checklist_item;
DROP TABLE IF EXISTS app.meta_tempo;
DROP TYPE IF EXISTS app.checklist_modelo;
