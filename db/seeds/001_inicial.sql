-- Dados fictícios para desenvolvimento local (M1). Idempotente: só insere o que
-- não existe. Senha de todos os usuários: Troca1234 (com trocar_senha = true).

INSERT INTO app.setor (nome, ramal, solicitante, ativo)
SELECT s.nome, s.ramal, s.solicitante, true
FROM (VALUES
  ('Pronto Atendimento', '2244', true),
  ('UTI A', '2110', true),
  ('UTI B', '2111', true),
  ('SR Bloco', '2150', true),
  ('SR Hemo', '2155', true),
  ('UAA', '2130', true),
  ('Recepção/C.O.', '2160', true),
  ('Alas', '2200', true),
  ('Maternidade', '2170', true),
  ('Pediatria', '2180', true),
  ('CEMAI', '2190', true),
  ('Ambulatório de Convênios', '2220', true),
  ('Externo', NULL, false)
) AS s(nome, ramal, solicitante)
WHERE NOT EXISTS (SELECT 1 FROM app.setor x WHERE x.nome = s.nome);

INSERT INTO app.tipo_leito (descricao, ativo)
SELECT t.descricao, true
FROM (VALUES
  ('CRM'), ('CRF'), ('CLM'), ('CLF'), ('PARTO'), ('TRATAMENTO'), ('ISO')
) AS t(descricao)
WHERE NOT EXISTS (SELECT 1 FROM app.tipo_leito x WHERE upper(x.descricao) = t.descricao);

INSERT INTO app.convenio_acomodacao (descricao, ativo)
SELECT c.descricao, true
FROM (VALUES
  ('SUS'), ('UNIMED/SEMI'), ('UNIMED/PRIVA'), ('PARTICULAR')
) AS c(descricao)
WHERE NOT EXISTS (SELECT 1 FROM app.convenio_acomodacao x WHERE upper(x.descricao) = c.descricao);

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'PA-0' || n, 'Reanimador'
FROM app.setor s, generate_series(1, 4) AS n
WHERE s.nome = 'Pronto Atendimento'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'PA-0' || n
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'UA-' || (100 + n), 'Box UTI'
FROM app.setor s, generate_series(1, 6) AS n
WHERE s.nome = 'UTI A'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'UA-' || (100 + n)
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'UB-' || (200 + n), 'Box UTI'
FROM app.setor s, generate_series(1, 6) AS n
WHERE s.nome = 'UTI B'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'UB-' || (200 + n)
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'SB-' || (300 + n), 'Quarto cirúrgico'
FROM app.setor s, generate_series(1, 4) AS n
WHERE s.nome = 'SR Bloco'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'SB-' || (300 + n)
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'SH-' || (400 + n), 'Berçário'
FROM app.setor s, generate_series(1, 2) AS n
WHERE s.nome = 'SR Hemo'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'SH-' || (400 + n)
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'UAA-' || (500 + n), 'Observação'
FROM app.setor s, generate_series(1, 2) AS n
WHERE s.nome = 'UAA'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'UAA-' || (500 + n)
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'CO-' || (600 + n), 'Enfermaria'
FROM app.setor s, generate_series(1, 2) AS n
WHERE s.nome = 'Recepção/C.O.'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'CO-' || (600 + n)
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'AL-40' || n || l.letra, CASE WHEN l.letra = 'A' THEN 'Quarto individual' ELSE 'Enfermaria' END
FROM app.setor s
CROSS JOIN generate_series(1, 6) AS n
CROSS JOIN (VALUES ('A'), ('B')) AS l(letra)
WHERE s.nome = 'Alas'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'AL-40' || n || l.letra
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'MAT-0' || n, 'Quarto maternidade'
FROM app.setor s, generate_series(1, 4) AS n
WHERE s.nome = 'Maternidade'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'MAT-0' || n
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'PED-0' || n, 'Quarto pediátrico'
FROM app.setor s, generate_series(1, 6) AS n
WHERE s.nome = 'Pediatria'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'PED-0' || n
  );

INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao)
SELECT s.id, 'AMB-0' || n, 'Leito de ambulatório'
FROM app.setor s, generate_series(1, 2) AS n
WHERE s.nome = 'Ambulatório de Convênios'
  AND NOT EXISTS (
    SELECT 1 FROM app.leito x WHERE x.identificacao = 'AMB-0' || n
  );

INSERT INTO app.colaborador_higienizacao (nome, matricula, ativo)
SELECT c.nome, c.matricula, true
FROM (VALUES
  ('Maria da Silva', 'H001'),
  ('Ana Souza', 'H002'),
  ('Carlos Pereira', 'H003'),
  ('Fernanda Lima', 'H004'),
  ('Juliana Alves', 'H005'),
  ('Roberto Costa', 'H006')
) AS c(nome, matricula)
WHERE NOT EXISTS (SELECT 1 FROM app.colaborador_higienizacao x WHERE x.nome = c.nome);

INSERT INTO app.usuario (nome, email, senha_hash, perfil, ativo, trocar_senha)
SELECT u.nome, u.email,
  '$2b$10$zOBaZeVwn.G.eKuFLIj5j.6/pBweWIqFqKr5zfSvaS3srPurvMHJe',
  u.perfil::app.usuario_perfil, true, true
FROM (VALUES
  ('Administrador HSC', 'admin@hsc.local', 'ADMIN'),
  ('NIR Turno 1', 'nir@hsc.local', 'NIR'),
  ('Enfermagem PA', 'setor-pa@hsc.local', 'SETOR'),
  ('Enfermagem Alas', 'setor-alas@hsc.local', 'SETOR'),
  ('Camareira Equipe A', 'camareira@hsc.local', 'CAMAREIRA'),
  ('Carrinho Higienização 01', 'carrinho-01@hsc.local', 'HIGIENIZACAO')
) AS u(nome, email, perfil)
WHERE NOT EXISTS (SELECT 1 FROM app.usuario x WHERE x.email = u.email);

INSERT INTO app.usuario_setor (usuario_id, setor_id)
SELECT u.id, s.id
FROM app.usuario u, app.setor s
WHERE u.email = 'setor-pa@hsc.local' AND s.nome = 'Pronto Atendimento'
  AND NOT EXISTS (
    SELECT 1 FROM app.usuario_setor x WHERE x.usuario_id = u.id AND x.setor_id = s.id
  );

INSERT INTO app.usuario_setor (usuario_id, setor_id)
SELECT u.id, s.id
FROM app.usuario u, app.setor s
WHERE u.email = 'setor-alas@hsc.local' AND s.nome = 'Alas'
  AND NOT EXISTS (
    SELECT 1 FROM app.usuario_setor x WHERE x.usuario_id = u.id AND x.setor_id = s.id
  );
