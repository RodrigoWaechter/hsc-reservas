-- Tickets de manutenção. Fluxo:
--   ABERTO (camareira/gestões abrem, com foto)
--   -> ENCAMINHADO (gestão de manutenção escolhe a oficina)
--   -> EM_REPARO (oficina assume, com o colaborador responsável)
--   -> AGUARDANDO_REVISAO (oficina conclui e descreve o que fez)
--   -> FINALIZADO (gestão aprova) ou volta para EM_REPARO (gestão devolve)
-- Enquanto a manutenção não usa o sistema, a gestão da higienização leva o ticket ABERTO
-- para o sistema interno do hospital e ele encerra como REGISTRADO.
-- Cada passo grava uma linha em app.ticket_evento (rastreabilidade).

CREATE OR REPLACE FUNCTION app.current_oficina()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT oficina_id FROM app.usuario WHERE id = app.current_user_id();
$$;

-- Nome de quem agiu, guardado no ticket (a camareira pelo crachá; os demais pelo login).
CREATE OR REPLACE FUNCTION app.nome_autor_ticket(p_colaborador_higienizacao_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT coalesce(
    (SELECT nome FROM app.colaborador_higienizacao WHERE id = p_colaborador_higienizacao_id),
    (SELECT nome FROM app.usuario WHERE id = app.current_user_id()),
    'Sistema'
  );
$$;

CREATE OR REPLACE FUNCTION app.registrar_evento_ticket(
  p_ticket_id uuid,
  p_tipo text,
  p_estado_anterior app.ticket_estado,
  p_estado_novo app.ticket_estado,
  p_observacao text DEFAULT NULL,
  p_colaborador_higienizacao_id uuid DEFAULT NULL,
  p_colaborador_manutencao_id uuid DEFAULT NULL,
  p_oficina_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  INSERT INTO app.ticket_evento (ticket_id, tipo, estado_anterior, estado_novo, usuario_id,
    autor_nome, colaborador_higienizacao_id, colaborador_manutencao_id, oficina_id, observacao)
  VALUES (p_ticket_id, p_tipo, p_estado_anterior, p_estado_novo, app.current_user_id(),
    app.nome_autor_ticket(p_colaborador_higienizacao_id),
    p_colaborador_higienizacao_id, p_colaborador_manutencao_id, p_oficina_id,
    NULLIF(trim(p_observacao), ''));
END;
$$;

-- Carrega o ticket travado para alteração e confere se a oficina logada pode mexer nele.
CREATE OR REPLACE FUNCTION app.ticket_para_alterar(p_ticket_id uuid)
RETURNS app.ticket
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  t app.ticket%ROWTYPE;
BEGIN
  SELECT * INTO t FROM app.ticket WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TICKET_NAO_ENCONTRADO: ticket não encontrado';
  END IF;
  IF app.current_perfil() = 'OFICINA'
     AND (t.oficina_id IS NULL OR t.oficina_id IS DISTINCT FROM app.current_oficina()) THEN
    RAISE EXCEPTION 'TICKET_DE_OUTRA_OFICINA: este ticket não é da sua oficina';
  END IF;
  RETURN t;
END;
$$;

DROP FUNCTION IF EXISTS app.abrir_ticket(uuid, text, text, text);
CREATE OR REPLACE FUNCTION app.abrir_ticket(
  p_leito_id uuid,
  p_local text,
  p_descricao text,
  p_colaborador_ref text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  c app.colaborador_higienizacao%ROWTYPE;
  v_colaborador uuid;
  t app.ticket%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA', 'GESTAO_HIGIENIZACAO', 'GESTAO_MANUTENCAO', 'NIR', 'ADMIN');

  IF app.current_perfil() = 'CAMAREIRA' THEN
    IF p_colaborador_ref IS NULL OR length(trim(p_colaborador_ref)) = 0 THEN
      RAISE EXCEPTION 'CAMPO_OBRIGATORIO: leia o crachá da camareira para abrir o ticket';
    END IF;
    c := app.resolver_colaborador_por_token(p_colaborador_ref, 'CAMAREIRA');
    v_colaborador := c.id;
  END IF;

  IF coalesce(length(trim(p_descricao)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: descreva o problema';
  END IF;
  IF p_leito_id IS NULL AND coalesce(length(trim(p_local)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: informe o leito ou o local do problema';
  END IF;
  IF p_leito_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM app.leito WHERE id = p_leito_id) THEN
    RAISE EXCEPTION 'LEITO_NAO_ENCONTRADO: leito não encontrado';
  END IF;

  INSERT INTO app.ticket (leito_id, local, descricao, origem, aberto_por, aberto_colaborador_id,
    aberto_por_nome)
  VALUES (p_leito_id, NULLIF(trim(p_local), ''), trim(p_descricao), 'AVULSO',
    app.current_user_id(), v_colaborador, app.nome_autor_ticket(v_colaborador))
  RETURNING * INTO t;

  PERFORM app.registrar_evento_ticket(t.id, 'ABERTO', NULL, 'ABERTO', NULL, v_colaborador);
  RETURN jsonb_build_object('id', t.id, 'numero', t.numero);
END;
$$;

-- Chamado por finalizar_vestir: um ticket por item marcado "Manutenção" no checklist.
CREATE OR REPLACE FUNCTION app.criar_tickets_do_checklist(p_checklist_id uuid, p_colaborador_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  r record;
  v_id uuid;
  v_numero integer;
  v_leito uuid;
  v_lista jsonb := '[]'::jsonb;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA');

  SELECT e.leito_id INTO v_leito
  FROM app.checklist ck JOIN app.execucao e ON e.id = ck.execucao_id
  WHERE ck.id = p_checklist_id;

  FOR r IN
    SELECT item_ordem, descricao, observacao FROM app.checklist_resposta
    WHERE checklist_id = p_checklist_id AND manutencao
    ORDER BY item_ordem
  LOOP
    INSERT INTO app.ticket (leito_id, descricao, origem, checklist_id, checklist_item_ordem,
      aberto_por, aberto_colaborador_id, aberto_por_nome)
    VALUES (v_leito,
      r.descricao || coalesce(': ' || r.observacao, ''),
      'CHECKLIST', p_checklist_id, r.item_ordem, app.current_user_id(), p_colaborador_id,
      app.nome_autor_ticket(p_colaborador_id))
    RETURNING id, numero INTO v_id, v_numero;
    PERFORM app.registrar_evento_ticket(v_id, 'ABERTO', NULL, 'ABERTO',
      'Aberto pelo checklist do vestir', p_colaborador_id);
    v_lista := v_lista || jsonb_build_object('ordem', r.item_ordem, 'id', v_id, 'numero', v_numero);
  END LOOP;

  RETURN v_lista;
END;
$$;

CREATE OR REPLACE FUNCTION app.adicionar_foto_ticket(
  p_ticket_id uuid,
  p_etapa text,
  p_mime text,
  p_dados bytea
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  t app.ticket%ROWTYPE;
  v_id uuid;
BEGIN
  IF p_etapa = 'ABERTURA' THEN
    PERFORM app.exigir_perfil('CAMAREIRA', 'GESTAO_HIGIENIZACAO', 'GESTAO_MANUTENCAO', 'NIR', 'ADMIN');
  ELSIF p_etapa = 'CONCLUSAO' THEN
    PERFORM app.exigir_perfil('OFICINA', 'GESTAO_MANUTENCAO', 'ADMIN');
  ELSE
    RAISE EXCEPTION 'CAMPO_INVALIDO: etapa da foto';
  END IF;

  t := app.ticket_para_alterar(p_ticket_id);
  -- A camareira não vê tickets: só anexa foto ao que acabou de abrir, ainda sem encaminhar.
  IF app.current_perfil() = 'CAMAREIRA'
     AND (t.aberto_por <> app.current_user_id() OR t.estado <> 'ABERTO') THEN
    RAISE EXCEPTION 'TICKET_NAO_ENCONTRADO: ticket não encontrado';
  END IF;
  IF t.estado IN ('FINALIZADO', 'CANCELADO', 'REGISTRADO') THEN
    RAISE EXCEPTION 'TICKET_ESTADO_INVALIDO: o ticket já foi encerrado';
  END IF;
  IF p_etapa = 'CONCLUSAO' AND t.estado NOT IN ('EM_REPARO', 'AGUARDANDO_REVISAO') THEN
    RAISE EXCEPTION 'TICKET_ESTADO_INVALIDO: a foto do reparo é enviada com o ticket em reparo';
  END IF;

  IF p_dados IS NULL OR octet_length(p_dados) < 100 THEN
    RAISE EXCEPTION 'FOTO_INVALIDA: imagem vazia';
  END IF;
  IF octet_length(p_dados) > 1572864 THEN
    RAISE EXCEPTION 'FOTO_INVALIDA: a foto passou de 1,5 MB';
  END IF;
  IF NOT (
    (p_mime = 'image/jpeg' AND substring(p_dados FROM 1 FOR 3) = '\xffd8ff'::bytea)
    OR (p_mime = 'image/png' AND substring(p_dados FROM 1 FOR 4) = '\x89504e47'::bytea)
    OR (p_mime = 'image/webp' AND substring(p_dados FROM 9 FOR 4) = '\x57454250'::bytea)
  ) THEN
    RAISE EXCEPTION 'FOTO_INVALIDA: o arquivo não é uma imagem JPEG, PNG ou WebP';
  END IF;
  IF (SELECT count(*) FROM app.ticket_foto WHERE ticket_id = t.id AND etapa = p_etapa) >= 6 THEN
    RAISE EXCEPTION 'FOTOS_DEMAIS: no máximo 6 fotos por etapa';
  END IF;

  INSERT INTO app.ticket_foto (ticket_id, etapa, mime, dados, enviada_por)
  VALUES (t.id, p_etapa, p_mime, p_dados, app.current_user_id())
  RETURNING id INTO v_id;

  UPDATE app.ticket SET atualizado_em = now() WHERE id = t.id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION app.encaminhar_ticket(
  p_ticket_id uuid,
  p_oficina_id uuid,
  p_observacao text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  t app.ticket%ROWTYPE;
  v_oficina text;
BEGIN
  PERFORM app.exigir_perfil('GESTAO_MANUTENCAO', 'ADMIN');
  t := app.ticket_para_alterar(p_ticket_id);
  IF t.estado NOT IN ('ABERTO', 'ENCAMINHADO', 'EM_REPARO') THEN
    RAISE EXCEPTION 'TICKET_ESTADO_INVALIDO: só tickets abertos ou em andamento podem ser encaminhados';
  END IF;
  SELECT nome INTO v_oficina FROM app.oficina WHERE id = p_oficina_id AND ativo;
  IF v_oficina IS NULL THEN
    RAISE EXCEPTION 'OFICINA_NAO_ENCONTRADA: oficina não encontrada';
  END IF;
  IF t.oficina_id = p_oficina_id AND t.estado = 'ENCAMINHADO' THEN
    RETURN;
  END IF;

  UPDATE app.ticket
  SET estado = 'ENCAMINHADO', oficina_id = p_oficina_id, responsavel_id = NULL,
      encaminhado_em = now(), reparo_inicio_em = NULL, reparo_fim_em = NULL,
      atualizado_em = now()
  WHERE id = t.id;

  PERFORM app.registrar_evento_ticket(t.id,
    CASE WHEN t.oficina_id IS NULL THEN 'ENCAMINHADO' ELSE 'REENCAMINHADO' END,
    t.estado, 'ENCAMINHADO', p_observacao, NULL, NULL, p_oficina_id);
END;
$$;

CREATE OR REPLACE FUNCTION app.iniciar_reparo_ticket(
  p_ticket_id uuid,
  p_responsavel_id uuid,
  p_observacao text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  t app.ticket%ROWTYPE;
  o app.oficina%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('OFICINA', 'GESTAO_MANUTENCAO', 'ADMIN');
  t := app.ticket_para_alterar(p_ticket_id);
  IF t.estado <> 'ENCAMINHADO' THEN
    RAISE EXCEPTION 'TICKET_ESTADO_INVALIDO: o reparo começa em tickets encaminhados à oficina';
  END IF;
  SELECT * INTO o FROM app.oficina WHERE id = t.oficina_id;

  IF p_responsavel_id IS NULL THEN
    IF NOT o.terceirizada THEN
      RAISE EXCEPTION 'RESPONSAVEL_OBRIGATORIO: escolha quem vai fazer o reparo';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM app.colaborador_manutencao cm
    JOIN app.colaborador_oficina co ON co.colaborador_id = cm.id
    WHERE cm.id = p_responsavel_id AND cm.ativo AND co.oficina_id = t.oficina_id
  ) THEN
    RAISE EXCEPTION 'RESPONSAVEL_INVALIDO: o colaborador não está ativo nesta oficina';
  END IF;

  UPDATE app.ticket
  SET estado = 'EM_REPARO', responsavel_id = p_responsavel_id, reparo_inicio_em = now(),
      reparo_fim_em = NULL, atualizado_em = now()
  WHERE id = t.id;

  PERFORM app.registrar_evento_ticket(t.id, 'REPARO_INICIADO', t.estado, 'EM_REPARO',
    p_observacao, NULL, p_responsavel_id, t.oficina_id);
END;
$$;

CREATE OR REPLACE FUNCTION app.concluir_reparo_ticket(p_ticket_id uuid, p_observacao text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  t app.ticket%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('OFICINA', 'GESTAO_MANUTENCAO', 'ADMIN');
  t := app.ticket_para_alterar(p_ticket_id);
  IF t.estado <> 'EM_REPARO' THEN
    RAISE EXCEPTION 'TICKET_ESTADO_INVALIDO: só tickets em reparo podem ser concluídos';
  END IF;
  IF coalesce(length(trim(p_observacao)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: descreva o que foi feito';
  END IF;

  UPDATE app.ticket
  SET estado = 'AGUARDANDO_REVISAO', reparo_fim_em = now(), atualizado_em = now()
  WHERE id = t.id;

  PERFORM app.registrar_evento_ticket(t.id, 'REPARO_CONCLUIDO', t.estado, 'AGUARDANDO_REVISAO',
    p_observacao, NULL, t.responsavel_id, t.oficina_id);
END;
$$;

CREATE OR REPLACE FUNCTION app.revisar_ticket(
  p_ticket_id uuid,
  p_aprovado boolean,
  p_observacao text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  t app.ticket%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('GESTAO_MANUTENCAO', 'ADMIN');
  t := app.ticket_para_alterar(p_ticket_id);
  IF t.estado <> 'AGUARDANDO_REVISAO' THEN
    RAISE EXCEPTION 'TICKET_ESTADO_INVALIDO: o ticket não está aguardando revisão';
  END IF;

  IF coalesce(p_aprovado, false) THEN
    UPDATE app.ticket
    SET estado = 'FINALIZADO', encerrado_em = now(), atualizado_em = now()
    WHERE id = t.id;
    PERFORM app.registrar_evento_ticket(t.id, 'FINALIZADO', t.estado, 'FINALIZADO',
      p_observacao, NULL, t.responsavel_id, t.oficina_id);
  ELSE
    PERFORM app.exigir_motivo(p_observacao, 'por que o reparo volta para a oficina');
    UPDATE app.ticket
    SET estado = 'EM_REPARO', reparo_fim_em = NULL, atualizado_em = now()
    WHERE id = t.id;
    PERFORM app.registrar_evento_ticket(t.id, 'DEVOLVIDO', t.estado, 'EM_REPARO',
      p_observacao, NULL, t.responsavel_id, t.oficina_id);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION app.cancelar_ticket(p_ticket_id uuid, p_motivo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  t app.ticket%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('GESTAO_MANUTENCAO', 'GESTAO_HIGIENIZACAO', 'ADMIN');
  t := app.ticket_para_alterar(p_ticket_id);
  IF t.estado IN ('FINALIZADO', 'CANCELADO', 'REGISTRADO') THEN
    RAISE EXCEPTION 'TICKET_ESTADO_INVALIDO: o ticket já foi encerrado';
  END IF;
  PERFORM app.exigir_motivo(p_motivo, 'motivo do cancelamento');

  UPDATE app.ticket
  SET estado = 'CANCELADO', encerrado_em = now(), atualizado_em = now()
  WHERE id = t.id;
  PERFORM app.registrar_evento_ticket(t.id, 'CANCELADO', t.estado, 'CANCELADO', p_motivo,
    NULL, NULL, t.oficina_id);
END;
$$;

-- A gestão da higienização lançou o ticket no sistema interno do hospital: encerra aqui,
-- guardando o número do chamado de lá (opcional).
CREATE OR REPLACE FUNCTION app.registrar_ticket_sistema_interno(
  p_ticket_id uuid,
  p_protocolo text,
  p_observacao text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  t app.ticket%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('GESTAO_HIGIENIZACAO', 'ADMIN');
  t := app.ticket_para_alterar(p_ticket_id);
  IF t.estado IN ('FINALIZADO', 'CANCELADO', 'REGISTRADO') THEN
    RAISE EXCEPTION 'TICKET_ESTADO_INVALIDO: o ticket já foi encerrado';
  END IF;

  UPDATE app.ticket
  SET estado = 'REGISTRADO', protocolo_externo = NULLIF(trim(p_protocolo), ''),
      encerrado_em = now(), atualizado_em = now()
  WHERE id = t.id;
  PERFORM app.registrar_evento_ticket(t.id, 'REGISTRADO', t.estado, 'REGISTRADO', p_observacao,
    NULL, NULL, t.oficina_id);
END;
$$;

CREATE OR REPLACE FUNCTION app.salvar_colaborador_manutencao(
  p_id uuid,
  p_nome text,
  p_ativo boolean,
  p_oficinas uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM app.exigir_perfil('GESTAO_MANUTENCAO', 'ADMIN');

  IF coalesce(length(trim(p_nome)), 0) = 0 THEN
    RAISE EXCEPTION 'CAMPO_OBRIGATORIO: nome do colaborador';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(coalesce(p_oficinas, ARRAY[]::uuid[])) AS o(id)
    WHERE NOT EXISTS (SELECT 1 FROM app.oficina WHERE id = o.id)
  ) THEN
    RAISE EXCEPTION 'OFICINA_NAO_ENCONTRADA: oficina não encontrada';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO app.colaborador_manutencao (nome, ativo)
    VALUES (btrim(p_nome), coalesce(p_ativo, true))
    RETURNING id INTO v_id;
  ELSE
    UPDATE app.colaborador_manutencao
    SET nome = btrim(p_nome), ativo = coalesce(p_ativo, true)
    WHERE id = p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'COLABORADOR_NAO_ENCONTRADO: colaborador não encontrado';
    END IF;
  END IF;

  DELETE FROM app.colaborador_oficina WHERE colaborador_id = v_id;
  INSERT INTO app.colaborador_oficina (colaborador_id, oficina_id)
  SELECT DISTINCT v_id, o FROM unnest(coalesce(p_oficinas, ARRAY[]::uuid[])) AS o;

  PERFORM app.gravar_historico('ADMIN', v_id, 'COLABORADOR_MANUTENCAO_SALVO', NULL, NULL,
    jsonb_build_object('nome', btrim(p_nome), 'ativo', coalesce(p_ativo, true),
      'oficinas', (SELECT jsonb_agg(nome ORDER BY ordem) FROM app.oficina
                   WHERE id = ANY (coalesce(p_oficinas, ARRAY[]::uuid[])))));
  RETURN v_id;
END;
$$;

DROP TRIGGER IF EXISTS trg_ticket_notifica ON app.ticket;
CREATE TRIGGER trg_ticket_notifica
AFTER INSERT OR UPDATE ON app.ticket
FOR EACH ROW EXECUTE FUNCTION app.notificar_mudanca();

DROP TRIGGER IF EXISTS trg_colaborador_manutencao_notifica ON app.colaborador_manutencao;
CREATE TRIGGER trg_colaborador_manutencao_notifica
AFTER INSERT OR UPDATE ON app.colaborador_manutencao
FOR EACH ROW EXECUTE FUNCTION app.notificar_mudanca();
