-- up migration

-- Enquanto a manutenção não usa o sistema, a gestão da higienização registra cada ticket
-- no sistema interno do hospital e o ticket encerra aqui como REGISTRADO, guardando o
-- número do chamado de lá.

ALTER TYPE app.ticket_estado ADD VALUE IF NOT EXISTS 'REGISTRADO';

ALTER TABLE app.ticket ADD COLUMN protocolo_externo text;

-- O CHECK da 007 exige oficina fora de ABERTO/CANCELADO; o registrado também não tem.
-- O nome foi gerado pelo Postgres, então é achado pela definição.
-- (Compara estado::text: o valor novo do enum não pode ser usado nesta transação.)
DO $$
DECLARE
  v_nome text;
BEGIN
  SELECT conname INTO v_nome FROM pg_constraint
  WHERE conrelid = 'app.ticket'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%oficina_id IS NOT NULL%';
  IF v_nome IS NOT NULL THEN
    EXECUTE format('ALTER TABLE app.ticket DROP CONSTRAINT %I', v_nome);
  END IF;
END;
$$;

ALTER TABLE app.ticket ADD CONSTRAINT ticket_oficina_obrigatoria
  CHECK (estado::text IN ('ABERTO', 'CANCELADO', 'REGISTRADO') OR oficina_id IS NOT NULL);

-- down migration
-- O valor REGISTRADO fica no enum (o Postgres não remove valores); os tickets nele viram
-- CANCELADO para voltar a caber no CHECK original.
UPDATE app.ticket SET estado = 'CANCELADO' WHERE estado::text = 'REGISTRADO';
ALTER TABLE app.ticket DROP CONSTRAINT IF EXISTS ticket_oficina_obrigatoria;
ALTER TABLE app.ticket ADD CONSTRAINT ticket_check1
  CHECK (estado = 'ABERTO' OR estado = 'CANCELADO' OR oficina_id IS NOT NULL);
ALTER TABLE app.ticket DROP COLUMN IF EXISTS protocolo_externo;
