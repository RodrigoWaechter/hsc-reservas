
INSERT INTO app.colaborador_higienizacao (nome, matricula, funcao, ativo)
SELECT c.nome, c.matricula, 'CAMAREIRA', true
FROM (VALUES
  ('Beatriz Rocha', 'C001'),
  ('Patrícia Mendes', 'C002'),
  ('Luana Ferreira', 'C003')
) AS c(nome, matricula)
WHERE NOT EXISTS (SELECT 1 FROM app.colaborador_higienizacao x WHERE x.nome = c.nome);

INSERT INTO app.usuario (nome, email, senha_hash, perfil, ativo, trocar_senha)
SELECT 'Gestão da Higienização', 'gestao-higienizacao@hsc.local',
  '$2b$10$zOBaZeVwn.G.eKuFLIj5j.6/pBweWIqFqKr5zfSvaS3srPurvMHJe',
  'GESTAO_HIGIENIZACAO', true, true
WHERE NOT EXISTS (
  SELECT 1 FROM app.usuario x WHERE x.email = 'gestao-higienizacao@hsc.local'
);

INSERT INTO app.meta_tempo (tipo_limpeza, minutos_limpeza, minutos_vestir) VALUES
  ('LEITO', 40, 30),
  ('TERMINAL_PARCIAL', 40, 30),
  ('TERMINAL_COMPLETA', 40, 30)
ON CONFLICT (tipo_limpeza) DO NOTHING;
