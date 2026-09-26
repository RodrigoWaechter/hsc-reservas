-- Cadastro e ajustes de leitos (RF08, RF12, RF29, HU10).

CREATE OR REPLACE FUNCTION app.salvar_leito(
  p_id uuid,
  p_setor_id uuid,
  p_identificacao text,
  p_descricao_acomodacao text,
  p_codigo_mv text,
  p_ativo boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_identificacao text;
BEGIN
  PERFORM app.exigir_perfil('ADMIN');

  v_identificacao := upper(regexp_replace(btrim(COALESCE(p_identificacao, '')), '\s+', '', 'g'));
  IF length(v_identificacao) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: identificação do leito';
  END IF;
  IF p_setor_id IS NULL OR NOT EXISTS (SELECT 1 FROM app.setor WHERE id = p_setor_id) THEN
    RAISE EXCEPTION 'SETOR_INVALIDO: setor do leito não existe';
  END IF;

  IF p_id IS NULL THEN
    BEGIN
      INSERT INTO app.leito (setor_id, identificacao, descricao_acomodacao, codigo_mv, ativo)
      VALUES (p_setor_id, v_identificacao, p_descricao_acomodacao, p_codigo_mv,
        COALESCE(p_ativo, true))
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'LEITO_DUPLICADO: já existe leito com a identificação %', v_identificacao;
    END;
  ELSE
    BEGIN
      UPDATE app.leito
      SET setor_id = p_setor_id,
          identificacao = v_identificacao,
          descricao_acomodacao = p_descricao_acomodacao,
          codigo_mv = p_codigo_mv,
          ativo = COALESCE(p_ativo, true)
      WHERE id = p_id
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'LEITO_DUPLICADO: já existe leito com a identificação %', v_identificacao;
    END;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'LEITO_NAO_ENCONTRADO: leito % não existe', p_id;
    END IF;
  END IF;

  PERFORM app.gravar_historico('ADMIN', v_id, 'LEITO_SALVO', NULL, NULL,
    jsonb_build_object('setor', p_setor_id, 'identificacao', v_identificacao,
      'ativo', COALESCE(p_ativo, true)));

  RETURN v_id;
END;
$$;

-- RF12: reemite o QR do leito, invalidando o token anterior.
CREATE OR REPLACE FUNCTION app.reemitir_qr_leito(p_leito_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  PERFORM app.exigir_perfil('ADMIN');

  IF NOT EXISTS (SELECT 1 FROM app.leito WHERE id = p_leito_id) THEN
    RAISE EXCEPTION 'LEITO_NAO_ENCONTRADO: leito % não existe', p_leito_id;
  END IF;

  UPDATE app.leito SET qr_token = gen_random_uuid() WHERE id = p_leito_id;

  PERFORM app.gravar_historico('ADMIN', p_leito_id, 'QR_REEMITIDO');

  RETURN p_leito_id;
END;
$$;

-- RF29: ajuste manual do estado do leito pelo NIR, com motivo (seção 5.1 do PRD).
CREATE OR REPLACE FUNCTION app.ajustar_estado_leito(
  p_leito_id uuid,
  p_novo_estado text,
  p_motivo text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  v_reserva uuid;
BEGIN
  PERFORM app.exigir_perfil('NIR');
  PERFORM app.exigir_motivo(p_motivo, 'ajuste de estado');

  IF p_novo_estado NOT IN ('SUJO', 'EM_LIMPEZA', 'LIMPO', 'EM_ARRUMACAO', 'PRONTO') THEN
    RAISE EXCEPTION 'ESTADO_INVALIDO: use Sujo, Em limpeza, Limpo, Em arrumação ou Pronto';
  END IF;

  SELECT * INTO l FROM app.leito WHERE id = p_leito_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LEITO_NAO_ENCONTRADO: leito % não existe', p_leito_id;
  END IF;
  IF p_novo_estado::app.leito_estado = l.estado THEN
    RAISE EXCEPTION 'ESTADO_IGUAL: o leito já está nesse estado';
  END IF;

  UPDATE app.leito
  SET estado = p_novo_estado::app.leito_estado,
      estado_atualizado_em = now(),
      estado_atualizado_por = app.current_user_id(),
      estado_atualizado_colaborador_id = NULL
  WHERE id = p_leito_id;

  PERFORM app.gravar_historico('LEITO', p_leito_id, 'AJUSTE_MANUAL',
    l.estado::text, p_novo_estado, NULL, p_motivo);

  IF p_novo_estado = 'PRONTO' THEN
    v_reserva := app.reserva_aberta_do_leito(p_leito_id);
    IF v_reserva IS NOT NULL THEN
      PERFORM app.atender_reserva(v_reserva, p_leito_id);
    END IF;
  END IF;
END;
$$;
