-- Histórico append-only (RN13, RF41). Gravado apenas pelas funções definer;
-- ninguém pode alterar nem apagar (sem GRANT de UPDATE/DELETE para hsc_app).

CREATE OR REPLACE FUNCTION app.gravar_historico(
  p_entidade app.historico_entidade,
  p_entidade_id uuid,
  p_acao text,
  p_estado_anterior text DEFAULT NULL,
  p_estado_novo text DEFAULT NULL,
  p_dados jsonb DEFAULT NULL,
  p_motivo text DEFAULT NULL,
  p_colaborador_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
BEGIN
  INSERT INTO app.historico (
    entidade, entidade_id, acao, estado_anterior, estado_novo,
    dados_alterados, motivo, usuario_id, colaborador_id
  )
  VALUES (
    p_entidade, p_entidade_id, p_acao, p_estado_anterior, p_estado_novo,
    p_dados, p_motivo, app.current_user_id(), p_colaborador_id
  );
END;
$$;
