-- Execução de limpeza e vestir (RN08-RN12, RF32-RF40).
-- O carrinho (perfil HIGIENIZACAO) registra limpeza com QR pessoal + QR do leito;
-- a camareira (perfil CAMAREIRA) registra o vestir identificada pelo login.

CREATE OR REPLACE FUNCTION app.resolver_leito_por_ref(p_ref text)
RETURNS app.leito
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  l app.leito%ROWTYPE;
BEGIN
  SELECT * INTO l FROM app.leito WHERE qr_token::text = p_ref LIMIT 1;
  IF FOUND THEN
    RETURN l;
  END IF;
  SELECT * INTO l FROM app.leito
  WHERE identificacao = upper(regexp_replace(btrim(COALESCE(p_ref, '')), '\s+', '', 'g'))
  LIMIT 1;
  IF FOUND THEN
    RETURN l;
  END IF;
  RAISE EXCEPTION 'QR_INVALIDO: leito não reconhecido';
END;
$$;

CREATE OR REPLACE FUNCTION app.resolver_colaborador_por_token(p_ref text)
RETURNS app.colaborador_higienizacao
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  c app.colaborador_higienizacao%ROWTYPE;
BEGIN
  SELECT * INTO c FROM app.colaborador_higienizacao WHERE qr_token::text = p_ref LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QR_INVALIDO: crachá não reconhecido';
  END IF;
  IF NOT c.ativo THEN
    RAISE EXCEPTION 'COLABORADORA_INATIVA: crachá desativado, procure o responsável';
  END IF;
  RETURN c;
END;
$$;

CREATE OR REPLACE FUNCTION app.reserva_aberta_do_leito(p_leito_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT id FROM app.reserva
  WHERE leito_id = p_leito_id AND estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.iniciar_limpeza(
  p_leito_ref text,
  p_colaborador_ref text,
  p_confirmar boolean DEFAULT false,
  p_entrada_manual boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  c app.colaborador_higienizacao%ROWTYPE;
  v_aberta uuid;
  v_reserva uuid;
  v_exec uuid;
BEGIN
  PERFORM app.exigir_perfil('HIGIENIZACAO');

  c := app.resolver_colaborador_por_token(p_colaborador_ref);
  l := app.resolver_leito_por_ref(p_leito_ref);
  IF NOT l.ativo THEN
    RAISE EXCEPTION 'LEITO_INATIVO: leito desativado';
  END IF;

  SELECT id INTO v_aberta FROM app.execucao WHERE leito_id = l.id AND fim_em IS NULL LIMIT 1;
  IF v_aberta IS NOT NULL THEN
    RAISE EXCEPTION 'ETAPA_EM_ANDAMENTO: já existe uma etapa em andamento neste leito';
  END IF;

  IF l.estado IN ('LIMPO', 'PRONTO') AND NOT COALESCE(p_confirmar, false) THEN
    RETURN jsonb_build_object(
      'pedir_confirmacao', true,
      'leito_id', l.id,
      'identificacao', l.identificacao,
      'mensagem', 'Leito já está limpo. Iniciar nova limpeza?'
    );
  END IF;

  v_reserva := app.reserva_aberta_do_leito(l.id);

  INSERT INTO app.execucao (
    leito_id, reserva_id, etapa, inicio_em, inicio_por, inicio_colaborador_id, entrada_manual
  )
  VALUES (
    l.id, v_reserva, 'LIMPEZA', now(), app.current_user_id(), c.id,
    COALESCE(p_entrada_manual, false)
  )
  RETURNING id INTO v_exec;

  UPDATE app.leito
  SET estado = 'EM_LIMPEZA',
      estado_atualizado_em = now(),
      estado_atualizado_por = app.current_user_id(),
      estado_atualizado_colaborador_id = c.id
  WHERE id = l.id;

  PERFORM app.gravar_historico('LEITO', l.id, 'INICIO_LIMPEZA', l.estado::text, 'EM_LIMPEZA',
    NULL, NULL, c.id);
  PERFORM app.gravar_historico('EXECUCAO', v_exec, 'INICIADA', NULL, NULL,
    jsonb_build_object('etapa', 'LIMPEZA', 'leito', l.identificacao, 'entrada_manual',
      COALESCE(p_entrada_manual, false)), NULL, c.id);

  RETURN jsonb_build_object(
    'pedir_confirmacao', false,
    'leito_id', l.id,
    'identificacao', l.identificacao,
    'reserva_id', v_reserva
  );
END;
$$;

CREATE OR REPLACE FUNCTION app.finalizar_limpeza(
  p_leito_ref text,
  p_colaborador_ref text,
  p_tipo_limpeza text,
  p_entrada_manual boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  c app.colaborador_higienizacao%ROWTYPE;
  e app.execucao%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('HIGIENIZACAO');

  c := app.resolver_colaborador_por_token(p_colaborador_ref);
  l := app.resolver_leito_por_ref(p_leito_ref);
  IF NOT l.ativo THEN
    RAISE EXCEPTION 'LEITO_INATIVO: leito desativado';
  END IF;

  SELECT * INTO e FROM app.execucao
  WHERE leito_id = l.id AND etapa = 'LIMPEZA' AND fim_em IS NULL
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ETAPA_FORA_DE_ORDEM: não há limpeza em andamento neste leito (RN11)';
  END IF;
  IF e.inicio_colaborador_id <> c.id THEN
    RAISE EXCEPTION 'OPERADORA_DIFERENTE: o fim deve ser registrado por quem iniciou (RN11)';
  END IF;
  IF p_tipo_limpeza IS NULL OR p_tipo_limpeza NOT IN ('LEITO', 'TERMINAL_PARCIAL', 'TERMINAL_COMPLETA') THEN
    RAISE EXCEPTION 'TIPO_LIMPEZA_OBRIGATORIO: escolha o tipo de limpeza (RN09)';
  END IF;

  UPDATE app.execucao
  SET fim_em = now(),
      fim_por = app.current_user_id(),
      fim_colaborador_id = c.id,
      tipo_limpeza = p_tipo_limpeza::app.tipo_limpeza,
      entrada_manual = entrada_manual OR COALESCE(p_entrada_manual, false)
  WHERE id = e.id;

  UPDATE app.leito
  SET estado = 'LIMPO',
      estado_atualizado_em = now(),
      estado_atualizado_por = app.current_user_id(),
      estado_atualizado_colaborador_id = c.id
  WHERE id = l.id;

  PERFORM app.gravar_historico('LEITO', l.id, 'FIM_LIMPEZA', 'EM_LIMPEZA', 'LIMPO', NULL, NULL, c.id);
  PERFORM app.gravar_historico('EXECUCAO', e.id, 'FINALIZADA', NULL, NULL,
    jsonb_build_object('etapa', 'LIMPEZA', 'tipo_limpeza', p_tipo_limpeza, 'leito', l.identificacao),
    NULL, c.id);

  RETURN jsonb_build_object('leito_id', l.id, 'identificacao', l.identificacao, 'estado', 'LIMPO');
END;
$$;

CREATE OR REPLACE FUNCTION app.iniciar_vestir(
  p_leito_ref text,
  p_entrada_manual boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  v_aberta uuid;
  v_reserva uuid;
  v_exec uuid;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA');

  l := app.resolver_leito_por_ref(p_leito_ref);
  IF NOT l.ativo THEN
    RAISE EXCEPTION 'LEITO_INATIVO: leito desativado';
  END IF;

  SELECT id INTO v_aberta FROM app.execucao WHERE leito_id = l.id AND fim_em IS NULL LIMIT 1;
  IF v_aberta IS NOT NULL THEN
    RAISE EXCEPTION 'ETAPA_EM_ANDAMENTO: já existe uma etapa em andamento neste leito';
  END IF;
  IF l.estado <> 'LIMPO' THEN
    RAISE EXCEPTION 'LEITO_NAO_LIMPO: o vestir exige o leito limpo (RF35)';
  END IF;

  v_reserva := app.reserva_aberta_do_leito(l.id);

  INSERT INTO app.execucao (leito_id, reserva_id, etapa, inicio_em, inicio_por, entrada_manual)
  VALUES (l.id, v_reserva, 'VESTIR', now(), app.current_user_id(), COALESCE(p_entrada_manual, false))
  RETURNING id INTO v_exec;

  UPDATE app.leito
  SET estado = 'EM_ARRUMACAO',
      estado_atualizado_em = now(),
      estado_atualizado_por = app.current_user_id(),
      estado_atualizado_colaborador_id = NULL
  WHERE id = l.id;

  PERFORM app.gravar_historico('LEITO', l.id, 'INICIO_VESTIR', 'LIMPO', 'EM_ARRUMACAO');
  PERFORM app.gravar_historico('EXECUCAO', v_exec, 'INICIADA', NULL, NULL,
    jsonb_build_object('etapa', 'VESTIR', 'leito', l.identificacao, 'entrada_manual',
      COALESCE(p_entrada_manual, false)));

  RETURN jsonb_build_object('leito_id', l.id, 'identificacao', l.identificacao, 'reserva_id', v_reserva);
END;
$$;

CREATE OR REPLACE FUNCTION app.finalizar_vestir(p_leito_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  e app.execucao%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA');

  l := app.resolver_leito_por_ref(p_leito_ref);
  IF NOT l.ativo THEN
    RAISE EXCEPTION 'LEITO_INATIVO: leito desativado';
  END IF;

  SELECT * INTO e FROM app.execucao
  WHERE leito_id = l.id AND etapa = 'VESTIR' AND fim_em IS NULL
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ETAPA_FORA_DE_ORDEM: não há vestir em andamento neste leito (RN11)';
  END IF;
  IF e.inicio_por <> app.current_user_id() THEN
    RAISE EXCEPTION 'OPERADORA_DIFERENTE: o fim deve ser registrado por quem iniciou (RN11)';
  END IF;

  UPDATE app.execucao
  SET fim_em = now(), fim_por = app.current_user_id()
  WHERE id = e.id;

  UPDATE app.leito
  SET estado = 'PRONTO',
      estado_atualizado_em = now(),
      estado_atualizado_por = app.current_user_id(),
      estado_atualizado_colaborador_id = NULL
  WHERE id = l.id;

  PERFORM app.gravar_historico('LEITO', l.id, 'FIM_VESTIR', 'EM_ARRUMACAO', 'PRONTO');
  PERFORM app.gravar_historico('EXECUCAO', e.id, 'FINALIZADA', NULL, NULL,
    jsonb_build_object('etapa', 'VESTIR', 'leito', l.identificacao));

  IF e.reserva_id IS NOT NULL THEN
    PERFORM app.atender_reserva(e.reserva_id, l.id);
  END IF;

  RETURN jsonb_build_object('leito_id', l.id, 'identificacao', l.identificacao, 'reserva_id', e.reserva_id);
END;
$$;

-- Correção pelo NIR: registra o fim de uma etapa aberta, com motivo (RN11).
CREATE OR REPLACE FUNCTION app.corrigir_fim_execucao(
  p_execucao_id uuid,
  p_tipo_limpeza text,
  p_motivo text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  e app.execucao%ROWTYPE;
  l app.leito%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('NIR');
  PERFORM app.exigir_motivo(p_motivo, 'correção de etapa');

  SELECT * INTO e FROM app.execucao WHERE id = p_execucao_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'EXECUCAO_NAO_ENCONTRADA: execução % não existe', p_execucao_id;
  END IF;
  IF e.fim_em IS NOT NULL THEN
    RAISE EXCEPTION 'ETAPA_JA_FINALIZADA: execução já tem fim registrado';
  END IF;

  SELECT * INTO l FROM app.leito WHERE id = e.leito_id;

  IF e.etapa = 'LIMPEZA' THEN
    IF p_tipo_limpeza IS NULL OR p_tipo_limpeza NOT IN ('LEITO', 'TERMINAL_PARCIAL', 'TERMINAL_COMPLETA') THEN
      RAISE EXCEPTION 'TIPO_LIMPEZA_OBRIGATORIO: escolha o tipo de limpeza (RN09)';
    END IF;
    UPDATE app.execucao
    SET fim_em = now(), fim_por = app.current_user_id(), tipo_limpeza = p_tipo_limpeza::app.tipo_limpeza
    WHERE id = e.id;
    UPDATE app.leito
    SET estado = 'LIMPO',
        estado_atualizado_em = now(),
        estado_atualizado_por = app.current_user_id(),
        estado_atualizado_colaborador_id = NULL
    WHERE id = l.id;
    PERFORM app.gravar_historico('LEITO', l.id, 'FIM_LIMPEZA', 'EM_LIMPEZA', 'LIMPO');
  ELSE
    UPDATE app.execucao SET fim_em = now(), fim_por = app.current_user_id() WHERE id = e.id;
    UPDATE app.leito
    SET estado = 'PRONTO',
        estado_atualizado_em = now(),
        estado_atualizado_por = app.current_user_id(),
        estado_atualizado_colaborador_id = NULL
    WHERE id = l.id;
    PERFORM app.gravar_historico('LEITO', l.id, 'FIM_VESTIR', 'EM_ARRUMACAO', 'PRONTO');
  END IF;

  PERFORM app.gravar_historico('EXECUCAO', e.id, 'CORRIGIDA', NULL, NULL,
    jsonb_build_object('etapa', e.etapa::text, 'leito', l.identificacao), p_motivo);

  IF e.etapa = 'VESTIR' AND e.reserva_id IS NOT NULL THEN
    PERFORM app.atender_reserva(e.reserva_id, l.id);
  END IF;
END;
$$;
