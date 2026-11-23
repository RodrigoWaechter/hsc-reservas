-- Demandas: a camareira designa leitos sujos para um carrinho de higienização
-- e assume os leitos limpos que vai vestir. A demanda se encerra sozinha quando
-- a etapa correspondente começa no leito.

CREATE OR REPLACE FUNCTION app.encerrar_demanda_ao_iniciar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  UPDATE app.demanda
  SET encerrada_em = NEW.inicio_em, encerramento = 'INICIADA', execucao_id = NEW.id
  WHERE leito_id = NEW.leito_id AND etapa = NEW.etapa AND encerrada_em IS NULL;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_execucao_encerra_demanda ON app.execucao;
CREATE TRIGGER trg_execucao_encerra_demanda
AFTER INSERT ON app.execucao
FOR EACH ROW EXECUTE FUNCTION app.encerrar_demanda_ao_iniciar();

DROP TRIGGER IF EXISTS trg_demanda_notifica ON app.demanda;
CREATE TRIGGER trg_demanda_notifica
AFTER INSERT OR UPDATE ON app.demanda
FOR EACH ROW EXECUTE FUNCTION app.notificar_mudanca();

CREATE OR REPLACE FUNCTION app.designar_limpeza(
  p_leito_id uuid,
  p_carrinho_id uuid,
  p_colaborador_ref text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  c app.colaborador_higienizacao%ROWTYPE;
  v_carrinho text;
  v_id uuid;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA');

  c := app.resolver_colaborador_por_token(p_colaborador_ref, 'CAMAREIRA');
  SELECT * INTO l FROM app.leito WHERE id = p_leito_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LEITO_NAO_ENCONTRADO: leito não encontrado';
  END IF;
  IF NOT l.ativo THEN
    RAISE EXCEPTION 'LEITO_INATIVO: leito desativado';
  END IF;
  IF l.estado <> 'SUJO' THEN
    RAISE EXCEPTION 'LEITO_NAO_SUJO: só leitos sujos podem ser designados para limpeza';
  END IF;
  SELECT nome INTO v_carrinho FROM app.usuario
  WHERE id = p_carrinho_id AND perfil = 'HIGIENIZACAO' AND ativo;
  IF v_carrinho IS NULL THEN
    RAISE EXCEPTION 'CARRINHO_INVALIDO: carrinho de higienização não encontrado';
  END IF;

  UPDATE app.demanda SET encerrada_em = now(), encerramento = 'CANCELADA'
  WHERE leito_id = l.id AND etapa = 'LIMPEZA' AND encerrada_em IS NULL;

  INSERT INTO app.demanda (leito_id, etapa, carrinho_id, colaborador_id, criado_por)
  VALUES (l.id, 'LIMPEZA', p_carrinho_id, c.id, app.current_user_id())
  RETURNING id INTO v_id;

  PERFORM app.gravar_historico('LEITO', l.id, 'DEMANDA_LIMPEZA', NULL, NULL,
    jsonb_build_object('carrinho', v_carrinho), NULL, c.id);
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION app.assumir_vestir(p_leito_id uuid, p_colaborador_ref text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  l app.leito%ROWTYPE;
  c app.colaborador_higienizacao%ROWTYPE;
  d app.demanda%ROWTYPE;
  v_id uuid;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA');

  c := app.resolver_colaborador_por_token(p_colaborador_ref, 'CAMAREIRA');
  SELECT * INTO l FROM app.leito WHERE id = p_leito_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'LEITO_NAO_ENCONTRADO: leito não encontrado';
  END IF;
  IF NOT l.ativo THEN
    RAISE EXCEPTION 'LEITO_INATIVO: leito desativado';
  END IF;
  IF l.estado <> 'LIMPO' THEN
    RAISE EXCEPTION 'LEITO_NAO_LIMPO: só leitos limpos podem ser assumidos para vestir';
  END IF;

  SELECT * INTO d FROM app.demanda
  WHERE leito_id = l.id AND etapa = 'VESTIR' AND encerrada_em IS NULL;
  IF FOUND THEN
    IF d.colaborador_id = c.id THEN
      RETURN d.id;
    END IF;
    RAISE EXCEPTION 'DEMANDA_DE_OUTRA: este leito já foi assumido por %',
      app.nome_colaboradora(d.colaborador_id);
  END IF;

  INSERT INTO app.demanda (leito_id, etapa, colaborador_id, criado_por)
  VALUES (l.id, 'VESTIR', c.id, app.current_user_id())
  RETURNING id INTO v_id;

  PERFORM app.gravar_historico('LEITO', l.id, 'DEMANDA_VESTIR', NULL, NULL, NULL, NULL, c.id);
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION app.cancelar_demanda(p_demanda_id uuid, p_colaborador_ref text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
DECLARE
  c app.colaborador_higienizacao%ROWTYPE;
  d app.demanda%ROWTYPE;
BEGIN
  PERFORM app.exigir_perfil('CAMAREIRA');

  c := app.resolver_colaborador_por_token(p_colaborador_ref, 'CAMAREIRA');
  SELECT * INTO d FROM app.demanda WHERE id = p_demanda_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEMANDA_NAO_ENCONTRADA: demanda não encontrada';
  END IF;
  IF d.encerrada_em IS NOT NULL THEN
    RAISE EXCEPTION 'DEMANDA_ENCERRADA: esta demanda já foi encerrada';
  END IF;
  IF d.etapa = 'VESTIR' AND d.colaborador_id <> c.id THEN
    RAISE EXCEPTION 'OPERADORA_DIFERENTE: só quem assumiu o leito pode liberá-lo';
  END IF;

  UPDATE app.demanda SET encerrada_em = now(), encerramento = 'CANCELADA' WHERE id = d.id;
  PERFORM app.gravar_historico('LEITO', d.leito_id,
    CASE d.etapa WHEN 'LIMPEZA' THEN 'DEMANDA_LIMPEZA_CANCELADA' ELSE 'DEMANDA_VESTIR_CANCELADA' END,
    NULL, NULL, NULL, NULL, c.id);
END;
$$;
