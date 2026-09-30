-- up migration
-- Origem Externo (setor com solicitante = false): os campos do pedido de
-- reserva (RF15) passam a ser opcionais; a regra "obrigatorio para origens
-- internas" passa a viver na funcao app.criar_reserva.

ALTER TABLE app.reserva ALTER COLUMN atendimento DROP NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN nome_paciente DROP NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN data_nascimento DROP NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN sexo DROP NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN tipo_leito_id DROP NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN convenio_id DROP NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN medico DROP NOT NULL;

-- down migration
-- So volta a ser possivel se nenhuma reserva externa ficou com campos nulos.
ALTER TABLE app.reserva ALTER COLUMN medico SET NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN convenio_id SET NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN tipo_leito_id SET NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN sexo SET NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN data_nascimento SET NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN nome_paciente SET NOT NULL;
ALTER TABLE app.reserva ALTER COLUMN atendimento SET NOT NULL;
