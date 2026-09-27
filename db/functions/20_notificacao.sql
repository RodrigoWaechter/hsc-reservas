-- Tempo real (RNF03): triggers emitem pg_notify no canal hsc_realtime em cada
-- insert/update de reserva, leito e execução. A API escuta e retransmite via
-- WebSocket para as salas nir, setor:<id> e fila.

CREATE OR REPLACE FUNCTION app.notificar_mudanca()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  payload jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN NULL;
  END IF;

  payload := jsonb_build_object('tabela', TG_TABLE_NAME, 'op', lower(TG_OP), 'id', NEW.id::text);

  IF TG_TABLE_NAME = 'reserva' THEN
    payload := payload || jsonb_build_object('setor', NEW.setor_origem_id::text);
  ELSIF TG_TABLE_NAME = 'leito' THEN
    payload := payload || jsonb_build_object('setor', NEW.setor_id::text);
  ELSIF TG_TABLE_NAME = 'execucao' THEN
    payload := payload || jsonb_build_object(
      'leito', NEW.leito_id::text,
      'setor', (SELECT l.setor_id::text FROM app.leito l WHERE l.id = NEW.leito_id)
    );
  END IF;

  PERFORM pg_notify('hsc_realtime', payload::text);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_reserva_notifica ON app.reserva;
CREATE TRIGGER trg_reserva_notifica
AFTER INSERT OR UPDATE ON app.reserva
FOR EACH ROW EXECUTE FUNCTION app.notificar_mudanca();

DROP TRIGGER IF EXISTS trg_leito_notifica ON app.leito;
CREATE TRIGGER trg_leito_notifica
AFTER INSERT OR UPDATE ON app.leito
FOR EACH ROW EXECUTE FUNCTION app.notificar_mudanca();

DROP TRIGGER IF EXISTS trg_execucao_notifica ON app.execucao;
CREATE TRIGGER trg_execucao_notifica
AFTER INSERT OR UPDATE ON app.execucao
FOR EACH ROW EXECUTE FUNCTION app.notificar_mudanca();
