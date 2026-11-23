-- Cadastros do Administrador (RF02, RF03, RF04, RF07-RF10, RF12, RF42).

CREATE OR REPLACE FUNCTION app.salvar_setor(
  p_id uuid,
  p_nome text,
  p_ramal text,
  p_solicitante boolean,
  p_ativo boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM app.exigir_perfil('ADMIN');

  IF COALESCE(length(trim(p_nome)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: nome do setor';
  END IF;

  IF p_id IS NULL THEN
    BEGIN
      INSERT INTO app.setor (nome, ramal, solicitante, ativo)
      VALUES (btrim(p_nome), p_ramal, COALESCE(p_solicitante, true), COALESCE(p_ativo, true))
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'SETOR_DUPLICADO: já existe setor com esse nome';
    END;
  ELSE
    BEGIN
      UPDATE app.setor
      SET nome = btrim(p_nome),
          ramal = p_ramal,
          solicitante = COALESCE(p_solicitante, true),
          ativo = COALESCE(p_ativo, true)
      WHERE id = p_id
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'SETOR_DUPLICADO: já existe setor com esse nome';
    END;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'SETOR_NAO_ENCONTRADO: setor % não existe', p_id;
    END IF;
  END IF;

  PERFORM app.gravar_historico('ADMIN', v_id, 'SETOR_SALVO', NULL, NULL,
    jsonb_build_object('nome', btrim(p_nome), 'solicitante', COALESCE(p_solicitante, true),
      'ativo', COALESCE(p_ativo, true)));

  RETURN v_id;
END;
$$;

DROP FUNCTION IF EXISTS app.salvar_usuario(uuid, text, text, text, uuid[], boolean, text);
CREATE OR REPLACE FUNCTION app.salvar_usuario(
  p_id uuid,
  p_nome text,
  p_email text,
  p_perfil text,
  p_setores uuid[],
  p_ativo boolean,
  p_senha_hash text,
  p_oficina_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_id uuid;
  v_perfil app.usuario_perfil;
  v_oficina uuid;
BEGIN
  PERFORM app.exigir_perfil('ADMIN');

  IF COALESCE(length(trim(p_nome)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: nome do usuário';
  END IF;
  IF COALESCE(length(trim(p_email)), 0) = 0 OR position('@' in p_email) < 2 THEN
    RAISE EXCEPTION 'CAMPO_INVALIDO: e-mail';
  END IF;
  BEGIN
    v_perfil := p_perfil::app.usuario_perfil;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'CAMPO_INVALIDO: perfil do usuário';
  END;
  IF v_perfil = 'SETOR' AND (p_setores IS NULL OR array_length(p_setores, 1) IS NULL) THEN
    RAISE EXCEPTION 'USUARIO_SETORES_OBRIGATORIO: usuário de setor precisa de ao menos um setor';
  END IF;
  IF v_perfil = 'OFICINA' THEN
    IF p_oficina_id IS NULL OR NOT EXISTS (SELECT 1 FROM app.oficina WHERE id = p_oficina_id) THEN
      RAISE EXCEPTION 'OFICINA_OBRIGATORIA: usuário de oficina precisa de uma oficina';
    END IF;
    v_oficina := p_oficina_id;
  END IF;

  IF p_id IS NULL THEN
    IF p_senha_hash IS NULL OR length(p_senha_hash) = 0 THEN
      RAISE EXCEPTION 'SENHA_PROVISORIA_OBRIGATORIA: defina uma senha provisória';
    END IF;
    BEGIN
      INSERT INTO app.usuario (nome, email, senha_hash, perfil, ativo, trocar_senha, oficina_id)
      VALUES (btrim(p_nome), btrim(p_email), p_senha_hash, v_perfil,
        COALESCE(p_ativo, true), true, v_oficina)
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'EMAIL_EM_USO: já existe usuário com esse e-mail';
    END;
    IF v_perfil = 'SETOR' THEN
      INSERT INTO app.usuario_setor (usuario_id, setor_id)
      SELECT v_id, s FROM unnest(p_setores) AS s;
    END IF;
  ELSE
    BEGIN
      UPDATE app.usuario
      SET nome = btrim(p_nome),
          email = btrim(p_email),
          perfil = v_perfil,
          oficina_id = v_oficina,
          ativo = COALESCE(p_ativo, true),
          atualizado_em = now(),
          senha_hash = COALESCE(p_senha_hash, senha_hash),
          trocar_senha = trocar_senha OR p_senha_hash IS NOT NULL
      WHERE id = p_id
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'EMAIL_EM_USO: já existe usuário com esse e-mail';
    END;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'USUARIO_NAO_ENCONTRADO: usuário % não existe', p_id;
    END IF;
    DELETE FROM app.usuario_setor WHERE usuario_id = v_id;
    IF v_perfil = 'SETOR' THEN
      INSERT INTO app.usuario_setor (usuario_id, setor_id)
      SELECT v_id, s FROM unnest(p_setores) AS s;
    END IF;
  END IF;

  PERFORM app.gravar_historico('ADMIN', v_id, 'USUARIO_SALVO', NULL, NULL,
    jsonb_build_object('nome', btrim(p_nome), 'perfil', v_perfil::text,
      'ativo', COALESCE(p_ativo, true), 'senha_definida', p_senha_hash IS NOT NULL));

  RETURN v_id;
END;
$$;

-- RF03: redefinição pelo Administrador; o usuário troca a senha no próximo login.
CREATE OR REPLACE FUNCTION app.redefinir_senha_admin(p_usuario_id uuid, p_nova_hash text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  PERFORM app.exigir_perfil('ADMIN');

  IF NOT EXISTS (SELECT 1 FROM app.usuario WHERE id = p_usuario_id) THEN
    RAISE EXCEPTION 'USUARIO_NAO_ENCONTRADO: usuário % não existe', p_usuario_id;
  END IF;
  IF p_nova_hash IS NULL OR length(p_nova_hash) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: nova senha';
  END IF;

  UPDATE app.usuario
  SET senha_hash = p_nova_hash, trocar_senha = true, atualizado_em = now()
  WHERE id = p_usuario_id;

  PERFORM app.gravar_historico('ADMIN', p_usuario_id, 'SENHA_REDEFINIDA');
END;
$$;

-- RF04: o usuário troca a própria senha (a conferência da atual fica na API).
CREATE OR REPLACE FUNCTION app.trocar_senha_propria(p_nova_hash text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  PERFORM app.exigir_perfil('SETOR', 'NIR', 'CAMAREIRA', 'HIGIENIZACAO', 'GESTAO_HIGIENIZACAO',
    'GESTAO_MANUTENCAO', 'OFICINA', 'ADMIN');

  IF p_nova_hash IS NULL OR length(p_nova_hash) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: nova senha';
  END IF;

  UPDATE app.usuario
  SET senha_hash = p_nova_hash, trocar_senha = false, atualizado_em = now()
  WHERE id = app.current_user_id();

  PERFORM app.gravar_historico('ADMIN', app.current_user_id(), 'SENHA_ALTERADA');
END;
$$;

DROP FUNCTION IF EXISTS app.salvar_colaborador(uuid, text, text, boolean, boolean);
CREATE OR REPLACE FUNCTION app.salvar_colaborador(
  p_id uuid,
  p_nome text,
  p_matricula text,
  p_ativo boolean,
  p_regenerar_qr boolean,
  p_funcao app.colaborador_funcao DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM app.exigir_perfil('ADMIN', 'GESTAO_HIGIENIZACAO');

  IF COALESCE(length(trim(p_nome)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: nome da colaboradora';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO app.colaborador_higienizacao (nome, matricula, ativo, funcao)
    VALUES (btrim(p_nome), p_matricula, COALESCE(p_ativo, true),
            COALESCE(p_funcao, 'HIGIENIZACAO'))
    RETURNING id INTO v_id;
  ELSE
    UPDATE app.colaborador_higienizacao
    SET nome = btrim(p_nome),
        matricula = p_matricula,
        ativo = COALESCE(p_ativo, true),
        funcao = COALESCE(p_funcao, funcao),
        qr_token = CASE WHEN COALESCE(p_regenerar_qr, false) THEN gen_random_uuid() ELSE qr_token END
    WHERE id = p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'COLABORADORA_NAO_ENCONTRADA: colaboradora % não existe', p_id;
    END IF;
  END IF;

  PERFORM app.gravar_historico('ADMIN', v_id, 'COLABORADORA_SALVA', NULL, NULL,
    jsonb_build_object('nome', btrim(p_nome), 'ativo', COALESCE(p_ativo, true),
      'funcao', (SELECT funcao FROM app.colaborador_higienizacao WHERE id = v_id),
      'qr_reemitido', COALESCE(p_regenerar_qr, false)));

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION app.salvar_meta_tempo(
  p_tipo_limpeza app.tipo_limpeza,
  p_minutos_limpeza integer,
  p_minutos_vestir integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_antes jsonb;
BEGIN
  PERFORM app.exigir_perfil('ADMIN', 'GESTAO_HIGIENIZACAO');

  IF p_tipo_limpeza IS NULL THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: tipo de limpeza';
  END IF;
  IF p_minutos_limpeza IS NULL OR p_minutos_vestir IS NULL
     OR p_minutos_limpeza NOT BETWEEN 1 AND 600 OR p_minutos_vestir NOT BETWEEN 1 AND 600 THEN
    RAISE EXCEPTION 'META_INVALIDA: informe os minutos de limpeza e de vestir (1 a 600)';
  END IF;

  SELECT jsonb_build_object('limpeza', minutos_limpeza, 'vestir', minutos_vestir)
  INTO v_antes FROM app.meta_tempo WHERE tipo_limpeza = p_tipo_limpeza;

  INSERT INTO app.meta_tempo (tipo_limpeza, minutos_limpeza, minutos_vestir, atualizado_em, atualizado_por)
  VALUES (p_tipo_limpeza, p_minutos_limpeza, p_minutos_vestir, now(), app.current_user_id())
  ON CONFLICT (tipo_limpeza) DO UPDATE
  SET minutos_limpeza = EXCLUDED.minutos_limpeza,
      minutos_vestir = EXCLUDED.minutos_vestir,
      atualizado_em = EXCLUDED.atualizado_em,
      atualizado_por = EXCLUDED.atualizado_por;

  PERFORM app.gravar_historico('ADMIN', md5('meta_tempo:' || p_tipo_limpeza::text)::uuid,
    'META_TEMPO_SALVA', NULL, NULL,
    jsonb_build_object('tipo_limpeza', p_tipo_limpeza, 'antes', v_antes,
      'depois', jsonb_build_object('limpeza', p_minutos_limpeza, 'vestir', p_minutos_vestir)));
END;
$$;

CREATE OR REPLACE FUNCTION app.salvar_tipo_leito(p_id uuid, p_descricao text, p_ativo boolean)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM app.exigir_perfil('ADMIN');

  IF COALESCE(length(trim(p_descricao)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: descrição do tipo de leito';
  END IF;

  IF p_id IS NULL THEN
    BEGIN
      INSERT INTO app.tipo_leito (descricao, ativo)
      VALUES (btrim(p_descricao), COALESCE(p_ativo, true))
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'TIPO_LEITO_DUPLICADO: já existe esse tipo de leito';
    END;
  ELSE
    BEGIN
      UPDATE app.tipo_leito
      SET descricao = btrim(p_descricao), ativo = COALESCE(p_ativo, true)
      WHERE id = p_id
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'TIPO_LEITO_DUPLICADO: já existe esse tipo de leito';
    END;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'TIPO_LEITO_NAO_ENCONTRADO: tipo % não existe', p_id;
    END IF;
  END IF;

  PERFORM app.gravar_historico('ADMIN', v_id, 'TIPO_LEITO_SALVO', NULL, NULL,
    jsonb_build_object('descricao', btrim(p_descricao)));

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION app.salvar_convenio(p_id uuid, p_descricao text, p_ativo boolean)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM app.exigir_perfil('ADMIN');

  IF COALESCE(length(trim(p_descricao)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: descrição do convênio/acomodação';
  END IF;

  IF p_id IS NULL THEN
    BEGIN
      INSERT INTO app.convenio_acomodacao (descricao, ativo)
      VALUES (btrim(p_descricao), COALESCE(p_ativo, true))
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'CONVENIO_DUPLICADO: já existe esse convênio/acomodação';
    END;
  ELSE
    BEGIN
      UPDATE app.convenio_acomodacao
      SET descricao = btrim(p_descricao), ativo = COALESCE(p_ativo, true)
      WHERE id = p_id
      RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'CONVENIO_DUPLICADO: já existe esse convênio/acomodação';
    END;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'CONVENIO_NAO_ENCONTRADO: convênio % não existe', p_id;
    END IF;
  END IF;

  PERFORM app.gravar_historico('ADMIN', v_id, 'CONVENIO_SALVO', NULL, NULL,
    jsonb_build_object('descricao', btrim(p_descricao)));

  RETURN v_id;
END;
$$;
