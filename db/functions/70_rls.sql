-- Controle de acesso no banco (RF05, matriz de permissões da seção 7 do PRD).
-- hsc_app só tem SELECT nas tabelas (filtrado por RLS) e EXECUTE nas funções;
-- toda mutação passa pelas funções SECURITY DEFINER, que aplicam as regras.
-- Sem contexto de sessão (app.perfil etc.), tudo é negado.

ALTER TABLE app.setor ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.usuario_setor ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tipo_leito ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.convenio_acomodacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.colaborador_higienizacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.leito ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.reserva ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.execucao ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.checklist_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.checklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.checklist_resposta ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.meta_tempo ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.demanda ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS setor_select ON app.setor;
CREATE POLICY setor_select ON app.setor FOR SELECT USING (true);

DROP POLICY IF EXISTS usuario_select ON app.usuario;
CREATE POLICY usuario_select ON app.usuario FOR SELECT USING (true);

DROP POLICY IF EXISTS usuario_setor_select ON app.usuario_setor;
CREATE POLICY usuario_setor_select ON app.usuario_setor FOR SELECT USING (
  usuario_id = app.current_user_id()
  OR app.current_perfil() IN ('NIR', 'ADMIN')
);

DROP POLICY IF EXISTS tipo_leito_select ON app.tipo_leito;
CREATE POLICY tipo_leito_select ON app.tipo_leito FOR SELECT USING (true);

DROP POLICY IF EXISTS convenio_select ON app.convenio_acomodacao;
CREATE POLICY convenio_select ON app.convenio_acomodacao FOR SELECT USING (true);

DROP POLICY IF EXISTS colaborador_select ON app.colaborador_higienizacao;
CREATE POLICY colaborador_select ON app.colaborador_higienizacao FOR SELECT USING (
  app.current_perfil() IN ('NIR', 'ADMIN', 'GESTAO_HIGIENIZACAO')
  OR (app.current_perfil() = 'HIGIENIZACAO' AND funcao = 'HIGIENIZACAO')
  OR (app.current_perfil() = 'CAMAREIRA' AND funcao = 'CAMAREIRA')
);

DROP POLICY IF EXISTS leito_select ON app.leito;
CREATE POLICY leito_select ON app.leito FOR SELECT USING (true);

DROP POLICY IF EXISTS reserva_select ON app.reserva;
CREATE POLICY reserva_select ON app.reserva FOR SELECT USING (
  app.current_perfil() IN ('NIR', 'ADMIN')
  OR (
    app.current_perfil() = 'SETOR'
    AND setor_origem_id = ANY (app.current_setores())
  )
  OR (
    app.current_perfil() IN ('CAMAREIRA', 'HIGIENIZACAO', 'GESTAO_HIGIENIZACAO')
    AND estado IN ('SEM_LEITO', 'LEITO_DEFINIDO')
  )
);

DROP POLICY IF EXISTS execucao_select ON app.execucao;
CREATE POLICY execucao_select ON app.execucao FOR SELECT USING (
  app.current_perfil() IN ('NIR', 'ADMIN', 'CAMAREIRA', 'HIGIENIZACAO', 'GESTAO_HIGIENIZACAO')
  OR (
    app.current_perfil() = 'SETOR'
    AND EXISTS (
      SELECT 1 FROM app.reserva r
      WHERE r.id = execucao.reserva_id
        AND r.setor_origem_id = ANY (app.current_setores())
    )
  )
);

DROP POLICY IF EXISTS historico_select ON app.historico;
CREATE POLICY historico_select ON app.historico FOR SELECT USING (
  app.current_perfil() IN ('NIR', 'ADMIN')
);

DROP POLICY IF EXISTS checklist_item_select ON app.checklist_item;
CREATE POLICY checklist_item_select ON app.checklist_item FOR SELECT USING (true);

DROP POLICY IF EXISTS meta_tempo_select ON app.meta_tempo;
CREATE POLICY meta_tempo_select ON app.meta_tempo FOR SELECT USING (true);

DROP POLICY IF EXISTS checklist_select ON app.checklist;
CREATE POLICY checklist_select ON app.checklist FOR SELECT USING (
  app.current_perfil() IN ('NIR', 'ADMIN', 'CAMAREIRA', 'GESTAO_HIGIENIZACAO')
);

DROP POLICY IF EXISTS checklist_resposta_select ON app.checklist_resposta;
CREATE POLICY checklist_resposta_select ON app.checklist_resposta FOR SELECT USING (
  app.current_perfil() IN ('NIR', 'ADMIN', 'CAMAREIRA', 'GESTAO_HIGIENIZACAO')
);

DROP POLICY IF EXISTS demanda_select ON app.demanda;
CREATE POLICY demanda_select ON app.demanda FOR SELECT USING (
  app.current_perfil() IN ('NIR', 'ADMIN', 'CAMAREIRA', 'GESTAO_HIGIENIZACAO')
  OR (app.current_perfil() = 'HIGIENIZACAO' AND carrinho_id = app.current_user_id())
);

-- Tickets de manutenção: a oficina só vê os tickets encaminhados a ela.
-- A camareira abre tickets, mas não vê nenhum.
ALTER TABLE app.oficina ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.colaborador_manutencao ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.colaborador_oficina ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ticket_evento ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.ticket_foto ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS oficina_select ON app.oficina;
CREATE POLICY oficina_select ON app.oficina FOR SELECT USING (app.current_perfil() IS NOT NULL);

DROP POLICY IF EXISTS colaborador_manutencao_select ON app.colaborador_manutencao;
CREATE POLICY colaborador_manutencao_select ON app.colaborador_manutencao FOR SELECT USING (
  app.current_perfil() IN ('GESTAO_MANUTENCAO', 'OFICINA', 'GESTAO_HIGIENIZACAO', 'ADMIN')
);

DROP POLICY IF EXISTS colaborador_oficina_select ON app.colaborador_oficina;
CREATE POLICY colaborador_oficina_select ON app.colaborador_oficina FOR SELECT USING (
  app.current_perfil() IN ('GESTAO_MANUTENCAO', 'OFICINA', 'GESTAO_HIGIENIZACAO', 'ADMIN')
);

DROP POLICY IF EXISTS ticket_select ON app.ticket;
CREATE POLICY ticket_select ON app.ticket FOR SELECT USING (
  app.current_perfil() IN ('GESTAO_MANUTENCAO', 'GESTAO_HIGIENIZACAO', 'NIR', 'ADMIN')
  OR (app.current_perfil() = 'OFICINA' AND oficina_id = app.current_oficina())
);

DROP POLICY IF EXISTS ticket_evento_select ON app.ticket_evento;
CREATE POLICY ticket_evento_select ON app.ticket_evento FOR SELECT USING (
  EXISTS (SELECT 1 FROM app.ticket t WHERE t.id = ticket_evento.ticket_id)
);

DROP POLICY IF EXISTS ticket_foto_select ON app.ticket_foto;
CREATE POLICY ticket_foto_select ON app.ticket_foto FOR SELECT USING (
  EXISTS (SELECT 1 FROM app.ticket t WHERE t.id = ticket_foto.ticket_id)
);

GRANT SELECT ON ALL TABLES IN SCHEMA app TO hsc_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA app TO hsc_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO hsc_app;

ALTER DEFAULT PRIVILEGES FOR ROLE hsc_owner IN SCHEMA app
  GRANT SELECT ON TABLES TO hsc_app;
ALTER DEFAULT PRIVILEGES FOR ROLE hsc_owner IN SCHEMA app
  GRANT USAGE ON SEQUENCES TO hsc_app;
ALTER DEFAULT PRIVILEGES FOR ROLE hsc_owner IN SCHEMA app
  GRANT EXECUTE ON FUNCTIONS TO hsc_app;

-- Internas: executáveis apenas pelo dono (dentro das funções definer).
REVOKE EXECUTE ON FUNCTION app.atender_reserva(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION app.atender_reserva(uuid, uuid) FROM hsc_app;
GRANT EXECUTE ON FUNCTION app.atender_reserva(uuid, uuid) TO hsc_owner;

REVOKE EXECUTE ON FUNCTION app.gravar_historico(
  app.historico_entidade, uuid, text, text, text, jsonb, text, uuid
) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION app.gravar_historico(
  app.historico_entidade, uuid, text, text, text, jsonb, text, uuid
) FROM hsc_app;
GRANT EXECUTE ON FUNCTION app.gravar_historico(
  app.historico_entidade, uuid, text, text, text, jsonb, text, uuid
) TO hsc_owner;

REVOKE EXECUTE ON FUNCTION app.registrar_evento_ticket(
  uuid, text, app.ticket_estado, app.ticket_estado, text, uuid, uuid, uuid
) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION app.registrar_evento_ticket(
  uuid, text, app.ticket_estado, app.ticket_estado, text, uuid, uuid, uuid
) FROM hsc_app;
GRANT EXECUTE ON FUNCTION app.registrar_evento_ticket(
  uuid, text, app.ticket_estado, app.ticket_estado, text, uuid, uuid, uuid
) TO hsc_owner;
