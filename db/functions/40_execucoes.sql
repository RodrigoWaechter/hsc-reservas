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

DROP FUNCTION IF EXISTS app.resolver_colaborador_por_token(text);
CREATE OR REPLACE FUNCTION app.resolver_colaborador_por_token(
  p_ref text,
  p_funcao app.colaborador_funcao DEFAULT NULL
)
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
  IF p_funcao IS NOT NULL AND c.funcao <> p_funcao THEN
    RAISE EXCEPTION 'CRACHA_OUTRA_FUNCAO: este crachá é de %, não de %',
      CASE c.funcao WHEN 'CAMAREIRA' THEN 'camareira' ELSE 'higienização' END,
      CASE p_funcao WHEN 'CAMAREIRA' THEN 'camareira' ELSE 'higienização' END;
  END IF;
  RETURN c;
END;
$$;

CREATE OR REPLACE FUNCTION app.nome_colaboradora(p_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT nome FROM app.colaborador_higienizacao WHERE id = p_id;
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

  c := app.resolver_colaborador_por_token(p_colaborador_ref, 'HIGIENIZACAO');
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

  c := app.resolver_colaborador_por_token(p_colaborador_ref, 'HIGIENIZACAO');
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

DROP FUNCTION IF EXISTS app.iniciar_vestir(text, boolean);
CREATE OR REPLACE FUNCTION app.iniciar_vestir(
  p_leito_ref text,
  p_colaborador_ref text,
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
  PERFORM app.exigir_perfil('CAMAREIRA');

  c := app.resolver_colaborador_por_token(p_colaborador_ref, 'CAMAREIRA');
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

  INSERT INTO app.execucao (
    leito_id, reserva_id, etapa, inicio_em, inicio_por, inicio_colaborador_id, entrada_manual
  )
  VALUES (
    l.id, v_reserva, 'VESTIR', now(), app.current_user_id(), c.id,
    COALESCE(p_entrada_manual, false)
  )
  RETURNING id INTO v_exec;

  UPDATE app.leito
  SET estado = 'EM_ARRUMACAO',
      estado_atualizado_em = now(),
      estado_atualizado_por = app.current_user_id(),
      estado_atualizado_colaborador_id = c.id
  WHERE id = l.id;

  PERFORM app.gravar_historico('LEITO', l.id, 'INICIO_VESTIR', 'LIMPO', 'EM_ARRUMACAO',
    NULL, NULL, c.id);
  PERFORM app.gravar_historico('EXECUCAO', v_exec, 'INICIADA', NULL, NULL,
    jsonb_build_object('etapa', 'VESTIR', 'leito', l.identificacao, 'entrada_manual',
      COALESCE(p_entrada_manual, false)), NULL, c.id);

  RETURN jsonb_build_object('leito_id', l.id, 'identificacao', l.identificacao,
    'reserva_id', v_reserva, 'colaboradora', c.nome);
END;
$$;

CREATE OR REPLACE FUNCTION app.tipo_ultima_limpeza(p_leito_id uuid, p_ate timestamptz DEFAULT now())
RETURNS app.tipo_limpeza
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT x.tipo_limpeza FROM app.execucao x
  WHERE x.leito_id = p_leito_id AND x.etapa = 'LIMPEZA'
    AND x.fim_em IS NOT NULL AND x.fim_em <= p_ate
  ORDER BY x.fim_em DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.modelo_checklist_vestir(p_leito_id uuid, p_ate timestamptz)
RETURNS app.checklist_modelo
LANGUAGE sql
STABLE
SET search_path = app, pg_temp
AS $$
  SELECT CASE
    WHEN app.tipo_ultima_limpeza(p_leito_id, p_ate) IN ('TERMINAL_PARCIAL', 'TERMINAL_COMPLETA')
      THEN 'TERMINAL'::app.checklist_modelo
    ELSE 'LEITO'::app.checklist_modelo
  END;
$$;

CREATE OR REPLACE FUNCTION app.codigo_documento_checklist(p_modelo app.checklist_modelo)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_modelo WHEN 'TERMINAL' THEN 'FRM.8.22.02.003' ELSE 'FRM.8.22.02.004' END;
$$;

CREATE OR REPLACE FUNCTION app.checklist_do_vestir(p_leito_ref text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  e app.execucao%ROWTYPE;
  v_modelo app.checklist_modelo;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA');

  l := app.resolver_leito_por_ref(p_leito_ref);
  SELECT * INTO e FROM app.execucao
  WHERE leito_id = l.id AND etapa = 'VESTIR' AND fim_em IS NULL
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ETAPA_FORA_DE_ORDEM: não há vestir em andamento neste leito (RN11)';
  END IF;

  v_modelo := app.modelo_checklist_vestir(l.id, e.inicio_em);

  RETURN jsonb_build_object(
    'leito', l.identificacao,
    'modelo', v_modelo,
    'codigo_documento', app.codigo_documento_checklist(v_modelo),
    'itens', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'ordem', i.ordem, 'grupo', i.grupo, 'descricao', i.descricao) ORDER BY i.ordem), '[]'::jsonb)
      FROM app.checklist_item i
      WHERE i.modelo = v_modelo AND i.ativo
    )
  );
END;
$$;

DROP FUNCTION IF EXISTS app.finalizar_vestir(text);
DROP FUNCTION IF EXISTS app.finalizar_vestir(text, jsonb);
CREATE OR REPLACE FUNCTION app.finalizar_vestir(
  p_leito_ref text,
  p_colaborador_ref text,
  p_checklist jsonb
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
  v_modelo app.checklist_modelo;
  v_checklist uuid;
  v_respostas jsonb;
  v_esperados integer;
  v_validos integer;
  v_nao_conformes integer;
  v_manutencao integer;
  v_tickets jsonb;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA');

  c := app.resolver_colaborador_por_token(p_colaborador_ref, 'CAMAREIRA');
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
  IF (e.inicio_colaborador_id IS NOT NULL AND e.inicio_colaborador_id <> c.id)
     OR (e.inicio_colaborador_id IS NULL AND e.inicio_por <> app.current_user_id()) THEN
    RAISE EXCEPTION 'OPERADORA_DIFERENTE: o fim deve ser registrado por quem iniciou (RN11)';
  END IF;

  v_respostas := p_checklist -> 'respostas';
  IF v_respostas IS NULL OR jsonb_typeof(v_respostas) <> 'array' THEN
    RAISE EXCEPTION 'CHECKLIST_OBRIGATORIO: preencha o checklist antes de entregar o leito';
  END IF;

  v_modelo := app.modelo_checklist_vestir(l.id, e.inicio_em);

  SELECT count(*) INTO v_esperados
  FROM app.checklist_item WHERE modelo = v_modelo AND ativo;

  SELECT count(DISTINCT i.ordem) INTO v_validos
  FROM jsonb_array_elements(v_respostas) r
  JOIN app.checklist_item i
    ON i.modelo = v_modelo AND i.ativo AND i.ordem = (r ->> 'ordem')::smallint
  WHERE jsonb_typeof(r -> 'conforme') = 'boolean';

  IF v_validos <> v_esperados OR jsonb_array_length(v_respostas) <> v_esperados THEN
    RAISE EXCEPTION 'CHECKLIST_INCOMPLETO: responda todos os % itens do checklist', v_esperados;
  END IF;

  UPDATE app.execucao
  SET fim_em = now(), fim_por = app.current_user_id(), fim_colaborador_id = c.id
  WHERE id = e.id;

  INSERT INTO app.checklist (execucao_id, modelo, codigo_documento, observacao, preenchido_por,
                             preenchido_colaborador_id)
  VALUES (e.id, v_modelo, app.codigo_documento_checklist(v_modelo),
          NULLIF(trim(p_checklist ->> 'observacao'), ''), app.current_user_id(), c.id)
  RETURNING id INTO v_checklist;

  INSERT INTO app.checklist_resposta
    (checklist_id, item_ordem, grupo, descricao, conforme, manutencao, observacao)
  SELECT v_checklist, i.ordem, i.grupo, i.descricao,
         (r ->> 'conforme')::boolean,
         coalesce((r ->> 'manutencao')::boolean, false),
         NULLIF(trim(r ->> 'observacao'), '')
  FROM jsonb_array_elements(v_respostas) r
  JOIN app.checklist_item i
    ON i.modelo = v_modelo AND i.ativo AND i.ordem = (r ->> 'ordem')::smallint;

  SELECT count(*) FILTER (WHERE NOT conforme), count(*) FILTER (WHERE manutencao)
  INTO v_nao_conformes, v_manutencao
  FROM app.checklist_resposta WHERE checklist_id = v_checklist;

  -- Itens marcados "Manutenção" viram tickets para a gestão de manutenção.
  v_tickets := app.criar_tickets_do_checklist(v_checklist, c.id);

  UPDATE app.leito
  SET estado = 'PRONTO',
      estado_atualizado_em = now(),
      estado_atualizado_por = app.current_user_id(),
      estado_atualizado_colaborador_id = c.id
  WHERE id = l.id;

  PERFORM app.gravar_historico('LEITO', l.id, 'FIM_VESTIR', 'EM_ARRUMACAO', 'PRONTO',
    NULL, NULL, c.id);
  PERFORM app.gravar_historico('EXECUCAO', e.id, 'FINALIZADA', NULL, NULL,
    jsonb_build_object('etapa', 'VESTIR', 'leito', l.identificacao,
      'checklist', v_modelo, 'nao_conformes', v_nao_conformes, 'manutencao', v_manutencao),
    NULL, c.id);

  IF e.reserva_id IS NOT NULL THEN
    PERFORM app.atender_reserva(e.reserva_id, l.id);
  END IF;

  RETURN jsonb_build_object('leito_id', l.id, 'identificacao', l.identificacao,
    'reserva_id', e.reserva_id, 'checklist_id', v_checklist,
    'nao_conformes', v_nao_conformes, 'manutencao', v_manutencao, 'tickets', v_tickets);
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
