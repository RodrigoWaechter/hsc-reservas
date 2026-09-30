-- Regras de reserva (RN01-RN07, RN14-RN16, RF13-RF27).
-- Todas as funções são SECURITY DEFINER (executam como hsc_owner) e aplicam as
-- checagens de perfil por meio do contexto de sessão (app.*).

CREATE OR REPLACE FUNCTION app.atender_reserva(p_reserva_id uuid, p_leito_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_estado_anterior app.reserva_estado;
BEGIN
  SELECT estado INTO v_estado_anterior FROM app.reserva WHERE id = p_reserva_id;

  UPDATE app.reserva
  SET estado = 'ATENDIDA', atendida_em = now()
  WHERE id = p_reserva_id;

  UPDATE app.execucao
  SET reserva_id = NULL
  WHERE reserva_id = p_reserva_id AND fim_em IS NULL;

  PERFORM app.gravar_historico('RESERVA', p_reserva_id, 'ATENDIDA',
    v_estado_anterior::text, 'ATENDIDA');

  UPDATE app.leito
  SET estado = 'SUJO',
      estado_atualizado_em = now(),
      estado_atualizado_por = app.current_user_id(),
      estado_atualizado_colaborador_id = NULL
  WHERE id = p_leito_id;

  PERFORM app.gravar_historico('LEITO', p_leito_id, 'ENCERRADO_POR_RESERVA_ATENDIDA',
    'PRONTO', 'SUJO');
END;
$$;

CREATE OR REPLACE FUNCTION app.criar_reserva(p_dados jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_perfil app.usuario_perfil := app.current_perfil();
  v_setor_id uuid;
  v_externo boolean;
  v_reserva_aberta uuid;
  v_id uuid;
BEGIN
  PERFORM app.exigir_perfil('SETOR', 'NIR');

  v_setor_id := (p_dados->>'setor_origem_id')::uuid;
  IF v_setor_id IS NULL THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: setor de origem';
  END IF;
  IF v_perfil = 'SETOR' AND NOT (v_setor_id = ANY (app.current_setores())) THEN
    RAISE EXCEPTION 'SEM_PERMISSAO_SETOR: só é possível pedir para o seu setor';
  END IF;

  -- Origem Externo (setor que não é solicitante): o NIR nem sempre conhece os
  -- dados do pedido, então os campos do RF15 são opcionais. Quando informados,
  -- valem as mesmas regras de formato das origens internas.
  SELECT NOT COALESCE(solicitante, true) INTO v_externo
  FROM app.setor WHERE id = v_setor_id;

  IF v_externo THEN
    IF COALESCE(btrim(p_dados->>'atendimento'), '') <> ''
      AND btrim(p_dados->>'atendimento') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: número do atendimento deve ser numérico';
    END IF;
    IF NULLIF(btrim(p_dados->>'data_nascimento'), '') IS NOT NULL
      AND (p_dados->>'data_nascimento')::date > current_date THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: data de nascimento não pode ser futura';
    END IF;
    IF (p_dados->>'sexo') IS NOT NULL AND (p_dados->>'sexo') NOT IN ('M', 'F') THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: sexo deve ser M ou F';
    END IF;
    IF (p_dados->>'tipo_leito_id') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM app.tipo_leito
      WHERE id = NULLIF(p_dados->>'tipo_leito_id', '')::uuid AND ativo
    ) THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: tipo de leito';
    END IF;
    IF (p_dados->>'convenio_id') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM app.convenio_acomodacao
      WHERE id = NULLIF(p_dados->>'convenio_id', '')::uuid AND ativo
    ) THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: convênio/acomodação';
    END IF;
  ELSE
    IF (p_dados->>'atendimento') IS NULL OR (p_dados->>'atendimento') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'CAMPO_OBRIGATORIO: número do atendimento deve ser numérico';
    END IF;
    IF COALESCE(length(trim(p_dados->>'nome_paciente')), 0) = 0 THEN
      RAISE EXCEPTION 'CAMPO_OBRIGATORIO: nome do paciente';
    END IF;
    IF (p_dados->>'data_nascimento') IS NULL
      OR (p_dados->>'data_nascimento')::date > current_date THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: data de nascimento não pode ser futura';
    END IF;
    IF (p_dados->>'sexo') IS NULL OR (p_dados->>'sexo') NOT IN ('M', 'F') THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: sexo deve ser M ou F';
    END IF;
    IF COALESCE(length(trim(p_dados->>'medico')), 0) = 0 THEN
      RAISE EXCEPTION 'CAMPO_OBRIGATORIO: médico responsável';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM app.tipo_leito
      WHERE id = (p_dados->>'tipo_leito_id')::uuid AND ativo
    ) THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: tipo de leito';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM app.convenio_acomodacao
      WHERE id = (p_dados->>'convenio_id')::uuid AND ativo
    ) THEN
      RAISE EXCEPTION 'CAMPO_INVALIDO: convênio/acomodação';
    END IF;
  END IF;

  -- A checagem de reserva aberta (RF15) só faz sentido com atendimento.
  IF COALESCE(btrim(p_dados->>'atendimento'), '') <> '' THEN
    SELECT id INTO v_reserva_aberta
    FROM app.reserva
    WHERE atendimento = btrim(p_dados->>'atendimento')
      AND estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
    LIMIT 1;
  END IF;

  INSERT INTO app.reserva (
    criado_por, setor_origem_id, atendimento, nome_paciente, data_nascimento, sexo,
    tipo_leito_id, convenio_id, medico, isolamento, observacao
  )
  VALUES (
    app.current_user_id(), v_setor_id,
    NULLIF(btrim(p_dados->>'atendimento'), ''),
    NULLIF(btrim(p_dados->>'nome_paciente'), ''),
    NULLIF(btrim(p_dados->>'data_nascimento'), '')::date,
    p_dados->>'sexo',
    NULLIF(p_dados->>'tipo_leito_id', '')::uuid,
    NULLIF(p_dados->>'convenio_id', '')::uuid,
    NULLIF(btrim(p_dados->>'medico'), ''),
    NULLIF(btrim(p_dados->>'isolamento'), ''),
    NULLIF(btrim(p_dados->>'observacao'), '')
  )
  RETURNING id INTO v_id;

  PERFORM app.gravar_historico('RESERVA', v_id, 'CRIADA', NULL, 'SEM_LEITO',
    jsonb_build_object('setor_origem', v_setor_id, 'atendimento', p_dados->>'atendimento'));

  RETURN jsonb_build_object('id', v_id, 'reserva_aberta_id', v_reserva_aberta);
END;
$$;

CREATE OR REPLACE FUNCTION app.editar_reserva(p_reserva_id uuid, p_dados jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_perfil app.usuario_perfil := app.current_perfil();
  r app.reserva%ROWTYPE;
  v_setor_id uuid;
BEGIN
  PERFORM app.exigir_perfil('SETOR', 'NIR');

  SELECT * INTO r FROM app.reserva WHERE id = p_reserva_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVA_NAO_ENCONTRADA: reserva % não existe', p_reserva_id;
  END IF;
  IF r.estado NOT IN ('SEM_LEITO', 'LEITO_DEFINIDO') THEN
    RAISE EXCEPTION 'RESERVA_ENCERRADA: não é possível alterar reserva encerrada';
  END IF;

  IF r.estado <> 'SEM_LEITO' THEN
    IF v_perfil <> 'NIR' THEN
      RAISE EXCEPTION 'PERFIL_SEM_PERMISSAO: a partir da associação do leito, só o NIR altera (RN01)';
    END IF;
  ELSIF v_perfil = 'SETOR' AND NOT (r.setor_origem_id = ANY (app.current_setores())) THEN
    RAISE EXCEPTION 'SEM_PERMISSAO_SETOR: reserva de outro setor';
  END IF;

  v_setor_id := COALESCE((p_dados->>'setor_origem_id')::uuid, r.setor_origem_id);
  IF v_perfil = 'SETOR' AND NOT (v_setor_id = ANY (app.current_setores())) THEN
    RAISE EXCEPTION 'SEM_PERMISSAO_SETOR: só é possível pedir para o seu setor';
  END IF;

  UPDATE app.reserva SET
    setor_origem_id = v_setor_id,
    nome_paciente = COALESCE(p_dados->>'nome_paciente', r.nome_paciente),
    data_nascimento = COALESCE((p_dados->>'data_nascimento')::date, r.data_nascimento),
    sexo = COALESCE(p_dados->>'sexo', r.sexo),
    tipo_leito_id = COALESCE((p_dados->>'tipo_leito_id')::uuid, r.tipo_leito_id),
    convenio_id = COALESCE((p_dados->>'convenio_id')::uuid, r.convenio_id),
    medico = COALESCE(p_dados->>'medico', r.medico),
    isolamento = COALESCE(p_dados->>'isolamento', r.isolamento),
    observacao = COALESCE(p_dados->>'observacao', r.observacao)
  WHERE id = p_reserva_id;

  PERFORM app.gravar_historico('RESERVA', p_reserva_id, 'EDITADA', r.estado::text, r.estado::text,
    jsonb_build_object('alteracoes', p_dados));
END;
$$;

CREATE OR REPLACE FUNCTION app.definir_prioridade(p_reserva_id uuid, p_prioridade smallint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  r app.reserva%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('NIR');

  SELECT * INTO r FROM app.reserva WHERE id = p_reserva_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVA_NAO_ENCONTRADA: reserva % não existe', p_reserva_id;
  END IF;
  IF r.estado NOT IN ('SEM_LEITO', 'LEITO_DEFINIDO') THEN
    RAISE EXCEPTION 'RESERVA_ENCERRADA: não é possível alterar reserva encerrada';
  END IF;
  IF p_prioridade IS NOT NULL AND p_prioridade NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'CAMPO_INVALIDO: prioridade deve ser 1, 2, 3 ou nula (a triar)';
  END IF;

  UPDATE app.reserva SET prioridade = p_prioridade WHERE id = p_reserva_id;

  PERFORM app.gravar_historico('RESERVA', p_reserva_id, 'PRIORIDADE_DEFINIDA',
    r.estado::text, r.estado::text,
    jsonb_build_object('de', r.prioridade, 'para', p_prioridade));
END;
$$;

-- Vincula um leito a uma reserva aplicando a RN06 (confirmação de estado).
CREATE OR REPLACE FUNCTION app.vincular_leito_reserva(
  p_reserva_id uuid,
  p_leito_id uuid,
  p_estado_confirmado text,
  p_acao text DEFAULT 'LEITO_ASSOCIADO'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  v_estado_efetivo app.leito_estado;
BEGIN
  SELECT * INTO l FROM app.leito WHERE id = p_leito_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LEITO_NAO_ENCONTRADO: leito % não existe', p_leito_id;
  END IF;
  IF NOT l.ativo THEN
    RAISE EXCEPTION 'LEITO_INATIVO: leito desativado';
  END IF;
  IF EXISTS (
    SELECT 1 FROM app.reserva
    WHERE leito_id = p_leito_id
      AND estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
      AND id <> p_reserva_id
  ) THEN
    RAISE EXCEPTION 'LEITO_COM_RESERVA_ABERTA: leito já está associado a outra reserva (RN05)';
  END IF;

  IF l.estado IN ('EM_LIMPEZA', 'EM_ARRUMACAO') THEN
    v_estado_efetivo := l.estado;
  ELSE
    IF p_estado_confirmado IS NULL THEN
      RAISE EXCEPTION 'ESTADO_CONFIRMADO_OBRIGATORIO: confirme o estado do leito visto no MV (RN06)';
    END IF;
    IF p_estado_confirmado NOT IN ('SUJO', 'LIMPO', 'PRONTO') THEN
      RAISE EXCEPTION 'ESTADO_CONFIRMADO_INVALIDO: use Sujo, Limpo ou Pronto';
    END IF;
    IF p_estado_confirmado::app.leito_estado <> l.estado THEN
      UPDATE app.leito
      SET estado = p_estado_confirmado::app.leito_estado,
          estado_atualizado_em = now(),
          estado_atualizado_por = app.current_user_id(),
          estado_atualizado_colaborador_id = NULL
      WHERE id = p_leito_id;
      PERFORM app.gravar_historico('LEITO', p_leito_id, 'ESTADO_CONFIRMADO_ASSOCIACAO',
        l.estado::text, p_estado_confirmado);
    END IF;
    v_estado_efetivo := p_estado_confirmado::app.leito_estado;
  END IF;

  UPDATE app.reserva
  SET leito_id = p_leito_id,
      leito_associado_em = now(),
      leito_associado_por = app.current_user_id(),
      estado = 'LEITO_DEFINIDO'
  WHERE id = p_reserva_id;

  PERFORM app.gravar_historico('RESERVA', p_reserva_id, p_acao, 'SEM_LEITO', 'LEITO_DEFINIDO',
    jsonb_build_object('leito', l.identificacao, 'estado_confirmado', v_estado_efetivo::text));

  IF v_estado_efetivo = 'PRONTO' THEN
    PERFORM app.atender_reserva(p_reserva_id, p_leito_id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION app.associar_leito(
  p_reserva_id uuid,
  p_leito_id uuid,
  p_estado_confirmado text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  r app.reserva%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('NIR');

  SELECT * INTO r FROM app.reserva WHERE id = p_reserva_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVA_NAO_ENCONTRADA: reserva % não existe', p_reserva_id;
  END IF;
  IF r.estado NOT IN ('SEM_LEITO', 'LEITO_DEFINIDO') THEN
    RAISE EXCEPTION 'RESERVA_ENCERRADA: não é possível alterar reserva encerrada';
  END IF;
  IF r.leito_id IS NOT NULL THEN
    RAISE EXCEPTION 'RESERVA_JA_COM_LEITO: use a troca de leito';
  END IF;

  PERFORM app.vincular_leito_reserva(p_reserva_id, p_leito_id, p_estado_confirmado, 'LEITO_ASSOCIADO');
END;
$$;

CREATE OR REPLACE FUNCTION app.trocar_leito(
  p_reserva_id uuid,
  p_novo_leito_id uuid,
  p_motivo text,
  p_estado_confirmado text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  r app.reserva%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('NIR');
  PERFORM app.exigir_motivo(p_motivo, 'troca de leito');

  SELECT * INTO r FROM app.reserva WHERE id = p_reserva_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVA_NAO_ENCONTRADA: reserva % não existe', p_reserva_id;
  END IF;
  IF r.estado NOT IN ('SEM_LEITO', 'LEITO_DEFINIDO') THEN
    RAISE EXCEPTION 'RESERVA_ENCERRADA: não é possível alterar reserva encerrada';
  END IF;
  IF r.leito_id IS NULL THEN
    RAISE EXCEPTION 'RESERVA_SEM_LEITO: associe um leito antes de trocar';
  END IF;
  IF p_novo_leito_id = r.leito_id THEN
    RAISE EXCEPTION 'LEITO_IGUAL: o novo leito é o mesmo atual';
  END IF;

  UPDATE app.execucao
  SET reserva_id = NULL
  WHERE reserva_id = p_reserva_id AND leito_id = r.leito_id AND fim_em IS NULL;

  PERFORM app.gravar_historico('RESERVA', p_reserva_id, 'LEITO_TROCADO',
    r.estado::text, r.estado::text,
    jsonb_build_object('leito_anterior', r.leito_id, 'leito_novo', p_novo_leito_id, 'motivo', p_motivo));

  PERFORM app.vincular_leito_reserva(p_reserva_id, p_novo_leito_id, p_estado_confirmado, 'LEITO_REASSOCIADO');
END;
$$;

CREATE OR REPLACE FUNCTION app.cancelar_reserva(p_reserva_id uuid, p_motivo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  r app.reserva%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('NIR');
  PERFORM app.exigir_motivo(p_motivo, 'cancelamento');

  SELECT * INTO r FROM app.reserva WHERE id = p_reserva_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVA_NAO_ENCONTRADA: reserva % não existe', p_reserva_id;
  END IF;
  IF r.estado NOT IN ('SEM_LEITO', 'LEITO_DEFINIDO') THEN
    RAISE EXCEPTION 'RESERVA_JA_ENCERRADA: reserva já está encerrada';
  END IF;

  IF r.leito_id IS NOT NULL THEN
    UPDATE app.execucao
    SET reserva_id = NULL
    WHERE reserva_id = p_reserva_id AND fim_em IS NULL;
  END IF;

  UPDATE app.reserva
  SET estado = 'CANCELADA',
      cancelada_em = now(),
      cancelada_por = app.current_user_id(),
      motivo_cancelamento = p_motivo
  WHERE id = p_reserva_id;

  PERFORM app.gravar_historico('RESERVA', p_reserva_id, 'CANCELADA',
    r.estado::text, 'CANCELADA', NULL, p_motivo);
END;
$$;
