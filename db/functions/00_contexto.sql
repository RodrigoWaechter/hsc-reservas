-- Contexto de sessão: quem é o usuário corrente, definido pela API por transação
-- (SET LOCAL app.user_id / app.perfil / app.setores). Sem contexto, tudo é negado.

CREATE OR REPLACE FUNCTION app.current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app.current_perfil()
RETURNS app.usuario_perfil
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.perfil', true), '')::app.usuario_perfil;
$$;

CREATE OR REPLACE FUNCTION app.current_setores()
RETURNS uuid[]
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    string_to_array(NULLIF(current_setting('app.setores', true), ''), ',')::uuid[],
    ARRAY[]::uuid[]
  );
$$;

CREATE OR REPLACE FUNCTION app.exigir_perfil(VARIADIC p_perfis app.usuario_perfil[])
RETURNS void
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  IF app.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'CONTEXTO_AUSENTE: requisição sem usuário identificado';
  END IF;
  IF app.current_perfil() IS NULL OR NOT (app.current_perfil() = ANY (p_perfis)) THEN
    RAISE EXCEPTION 'PERFIL_SEM_PERMISSAO: perfil % não pode executar esta operação',
      app.current_perfil();
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION app.exigir_motivo(p_motivo text, p_campo text)
RETURNS void
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  IF p_motivo IS NULL OR length(trim(p_motivo)) = 0 THEN
    RAISE EXCEPTION 'MOTIVO_OBRIGATORIO: informe o motivo (%).', p_campo;
  END IF;
END;
$$;
