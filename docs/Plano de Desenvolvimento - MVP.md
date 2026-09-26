# Plano de Desenvolvimento — Sistema de Gestão de Reservas de Leito (MVP local)

Base: **PRD — Sistema de Gestão de Reservas de Leito v1.2 (25/09/2026)**.
Decisões acordadas: desenvolvimento **local** com o **PostgreSQL 17 já instalado** nesta máquina; produção futura no **servidor do hospital**; escopo do MVP = **tudo da versão 1** (itens M e S); desenvolvimento **solo, sem prazo fixo**; dados **fictícios** primeiro.

---

## 1. Arquitetura

### 1.1 Decisão de arquitetura (ajustada em relação ao PRD)

O PRD previa Supabase Cloud na v1. Com a decisão de desenvolver local com Postgres instalado e produzir no servidor do hospital, o stack muda assim:

| Camada                                   | PRD (v1.2)                               | Este plano (MVP local + produção hospital)                                                                                            |
| ---------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Banco de dados                           | Supabase Cloud (Postgres)                | **PostgreSQL 17 local** (dev) / Postgres no servidor (prod, Docker Compose)                                                           |
| Regras de negócio                        | Funções SQL (RPC)                        | **Mantidas**: funções SQL no Postgres (RN01–RN16)                                                                                     |
| Controle de acesso                       | RLS nativo do Supabase                   | **Mantido no banco**: políticas RLS lendo contexto de sessão (GUC `app.*`), configurado pelo backend por requisição                   |
| Autenticação                             | Supabase Auth                            | **JWT próprio** (bcrypt; troca de senha no 1º login; admin redefine)                                                                  |
| Tempo real                               | Supabase Realtime                        | **WebSocket (Socket.IO)** alimentado por `LISTEN/NOTIFY` do Postgres via triggers                                                     |
| Cadastro/redefinição de senha pelo admin | Edge Function (service key)              | Endpoint do backend, acesso restrito a Administrador                                                                                  |
| Front-end                                | React + TS + Vite + Tailwind + shadcn/ui | **Mantido** (React 18/19 + Vite + TS + Tailwind + shadcn/ui + TanStack Query)                                                         |
| PWA                                      | vite-plugin-pwa                          | Mantido                                                                                                                               |
| QR gerar/ler                             | `qrcode` + PDF; `@zxing/browser`         | Mantido (PDF com `pdf-lib`)                                                                                                           |
| Testes                                   | Vitest, Playwright, pgTAP                | Vitest (unidade, inclusive funções SQL), Playwright (E2E), matriz de permissões testada via harness SQL (pgTAP via Docker é opcional) |
| Hospedagem prod                          | —                                        | **Docker Compose no servidor do hospital**: nginx (front estático) + API + Postgres                                                   |

RNF13 (portabilidade) fica mais fácil: nada depende de serviços exclusivos de nuvem. O SQL (tabelas, funções, RLS, triggers) é todo portável; o backend encapsula o acesso.

### 1.2 Princípios

1. **Regra de negócio no banco**: toda transição de estado (reserva e leito) é feita por função SQL que aplica as RN01–RN16 e grava o histórico na mesma transição (RN13). O backend só valida entrada e chama a função.
2. **Permissão no banco** (RF05): o backend conecta com um papel sem superusuário e define, por transação, o contexto do usuário (`SET LOCAL app.user_id / app.perfil / app.setores`). RLS e checagens dentro das funções usam esse contexto. A matriz da seção 7 do PRD é testável no banco.
3. **Tempo real com fonte única**: triggers no Postgres emitem `NOTIFY` (`reserva_alterada`, `leito_alterado`, `fila_alterada`); o backend escuta e retransmite por WebSocket para as salas certas (setores, NIR, fila). Meta RNF03: ≤ 5 s — esperado < 1 s.
4. **Datas**: `timestamptz`, relógio do servidor (evita tempos negativos).
5. **Idioma**: interface em português (RNF10); nomes de entidades no banco conforme o modelo lógico do PRD (seção 9).

### 1.3 Monorepo (npm workspaces)

```
HSC/
  apps/
    web/          # React + Vite + Tailwind + shadcn/ui (PWA)
    api/          # Fastify + TypeScript + Socket.IO + pg
  db/
    migrations/   # node-pg-migrate (versionadas)
    functions/    # SQL das regras de negócio (migração dedicada)
    seeds/        # dados fictícios
  docker/         # Dockerfile(s) + docker-compose.yml (uso em produção)
  docs/           # este plano, decisões, checklist de homologação
```

---

## 2. Modelo de dados (implementação do modelo lógico do PRD, seção 9)

Tabelas: `setor`, `leito`, `perfil_usuario` (usuários), `usuario_setor`, `colaborador_higienizacao`, `tipo_leito`, `convenio_acomodacao`, `reserva`, `execucao`, `historico`.

Decisões de detalhe:

- `leito.estado` como enum: `SUJO | EM_LIMPEZA | LIMPO | EM_ARRUMACAO | PRONTO`. Campos `estado_atualizado_em`, `estado_atualizado_por`, `qr_token` (opaco, único), `ativo`.
- `reserva.estado`: estados armazenados `SEM_LEITO | LEITO_DEFINIDO | ATENDIDA | CANCELADA`; o rótulo "Leito definido — Sujo/Limpo/..." é derivado do estado do leito associado (evita duplicar estado e dessincronizar).
- `reserva.prioridade` null = "a triar" (RN03); `leito_id` único parcial: índice único só para reservas não encerradas (RN05).
- `execucao`: `etapa (LIMPEZA|VESTIR)`, `tipo_limpeza` (obrigatório no fim — RN09), `inicio_por/fim_por`, `colaborador_id` (QR pessoal), `entrada_manual`, `reserva_id` null = sem demanda (RN08).
- `historico`: append-only — `REVOKE UPDATE, DELETE` para todos os papéis da aplicação (RN13/RF41).
- Usuários: tabela `perfil_usuario` própria (sem depender de um provedor de auth), `senha_hash` (bcrypt), `trocar_senha` (bool), `ativo`.
- QR: token opaco aleatório (≥ 32 bytes, sem dados pessoais — RNF07).

Funções SQL de transição (todas com histórico na mesma transação):

- `criar_reserva(...)`, `editar_reserva(...)`, `cancelar_reserva(...)`, `definir_prioridade(...)`
- `associar_leito(reserva, leito, estado_confirmado)` — RN04/RN05/RN06 (Pronto → Atendida imediato + RN16; Limpo → fila de vestir; Sujo → fila de limpeza)
- `trocar_leito(...)` — RN07 (motivo obrigatório; leito anterior mantém estado)
- `iniciar_limpeza(leito, colaborador)` / `finalizar_limpeza(leito, colaborador, tipo_limpeza)` — RN08–RN12
- `iniciar_vestir(leito)` / `finalizar_vestir(leito)` — encerra reserva (Atendida), devolve leito para Sujo (RN16) ou deixa Pronto antecipado
- `ajustar_estado_leito(leito, novo_estado, motivo)` — RF29
- `resolver_reserva_atendimento` (trigger): se o leito chega a PRONTO com reserva vinculada → reserva Atendida; se não tem reserva, leito fica Pronto antecipado.

Realtime: triggers `pg_notify` com payload JSON (`entidade`, `id`, `setor`, `evento`).

---

## 3. Fases de desenvolvimento (milestones)

Estimativas para 1 desenvolvedor, ~15–20 h/semana (ajustar conforme disponibilidade real). A ordem garante que o "esqueleto de valor" (pedido → painel → fila → QR) funcione o quanto antes.

### M0 — Preparação do ambiente (~3–5 dias)

- Repo Git na pasta do projeto (`.gitignore`, README).
- Monorepo npm workspaces; ESLint + Prettier; TypeScript em modo estrito.
- Criação do banco local `hsc_reservas` (Postgres 17); papel da aplicação sem superusuário; `.env` (nunca versionado).
- Migrações com `node-pg-migrate` configuradas; script `npm run db:migrate` e `db:seed`.
- Verificação: migração vazia roda de ponta a ponta.

### M1 — Núcleo de dados e regras (~2–3 semanas)

- Migração do schema completo (seção 2), índices e constraints.
- Funções SQL das regras (RN01–RN16) + triggers de histórico e `pg_notify`.
- RLS/contexto de sessão: políticas por perfil e setor (matriz seção 7 do PRD).
- Seeds fictícios: 11 setores do PRD + Externo; leitos fictícios por setor (identificação normalizada, ex.: 405B); tipos de leito (CRM, CRF, CLM, CLF, PARTO, TRATAMENTO, ISO); convênios (SUS, UNIMED/SEMI, UNIMED/PRIVA, PARTICULAR); 1 usuário por perfil; 6–10 colaboradoras; QR tokens.
- Testes unitários das funções SQL com Vitest + `pg` (cenários: associação nos 3 estados, troca, cancelamento, fim sem início, RN11/RN12, RN16, histórico imutável).
- Verificação: todos os testes SQL passam; encerramento de reserva devolve leito a Sujo.

### M2 — Backend API + tempo real (~1–2 semanas)

- Fastify + TypeScript; roteamento por domínio; validação com `zod`.
- Auth: login (e-mail/senha), JWT de acesso curto + refresh; troca obrigatória de senha no 1º login (RF03); troca própria (RF04); admin redefine e cria usuários (RF02); conta de carrinho com sessão longa (RF06).
- Endpoints encapsulando as funções SQL (transação por requisição com contexto do usuário).
- Socket.IO: salas `nir`, `setor:<id>`, `fila`; escuta de `LISTEN/NOTIFY`; reconexão e re-sync no `connect` (estado atual + eventos).
- Middleware de autorização por perfil (defesa em profundidade — o banco continua sendo a última linha).
- Verificação: dois navegadores recebem atualização < 1 s após mudança de estado.

### M3 — Frontend base + cadastros (~2–3 semanas)

- App Vite + React + Tailwind + shadcn/ui; layout responsivo; TanStack Query; cliente HTTP e Socket.IO.
- Login; troca de senha; aviso de sessão expirada (RNF01).
- Cadastros do Administrador (RF07–RF10): setores, leitos por setor (normalização da identificação e recusa de duplicidade — HU10), usuários (perfil + setores), colaboradoras + QR pessoal, listas de apoio.
- Geração e impressão de QR em PDF (RF11): etiquetas por leito (individual/por setor/todos) e crachás das higienizadoras (`pdf-lib`); etiqueta mostra código em texto.
- Verificação: PDF de um setor gera e as etiquetas leem corretamente em app de leitura externa.

### M4 — Fluxo de pedidos e reservas (~2–3 semanas)

- Criar pedido (RF13–RF15): campos obrigatórios, setor de origem do perfil (RF14), validações (atendimento numérico, nascimento não futura), aviso de reserva aberta para o mesmo atendimento.
- Edição pelo setor só em "Sem leito" (RN01/RF16); cancelamento só pelo NIR com motivo (RN02/RF26).
- Painel NIR (RF20): agrupado por estado, destaque "a triar", ordenação prioridade + hora, tempo decorrido; prioridade (RF22).
- Associar leito (RF23/HU04): busca por setor/identificação, destaque dos antecipados, confirmação de estado (Sujo/Limpo/Pronto), bloqueio de inativos/duplicados.
- Troca de leito com motivo (RF24/HU05); alteração de dados (RF25).
- Visão do setor (RF17/RF18/HU02): lista em tempo real, filtro por estado/período (RF19 — S), aviso visual + sonoro de "leito pronto" persistente até reconhecer.
- Avisos sonoros/visuais no painel NIR (RF31).
- Verificação: HU01–HU06 executam de ponta a ponta com tempo real entre duas sessões.

### M5 — Execução: fila, QR, carrinho e camareira (~3–4 semanas)

- Fila de trabalho (RF32): leitos a limpar/a vestir de reservas (com prioridade e setor) e Sujo/Limpo sem reserva; tempo real.
- Carrinho (perfil Higienização, modo quiosque — RF38): interface minimalista, botões grandes, leitura por câmera (`@zxing/browser`), fallback de digitação do código (RF37, marcado `entrada_manual`), confirmação visual e sonora, erros claros (RF40).
- Fluxo limpeza: QR pessoal + QR leito → `EM_LIMPEZA` (RF33/RN10/RN12); fim + tipo de limpeza em 3 botões grandes → `LIMPO` (RF34/RN09/RN11).
- Fluxo vestir (camareira, celular logado): início → `EM_ARRUMACAO`; fim → Atendida (com aviso a NIR e setor, RN16) ou Pronto antecipado (RF35/RF36/HU08).
- Regra do mesmo operador (RN11) aplicada no banco; NIR pode corrigir etapa com motivo.
- HTTPS local (mkcert) para testar câmera em celulares na rede (câmera exige contexto seguro em Chrome/Edge).
- Verificação: HU07 e HU08 completos em celular real; leitura QR ≤ 2 s (RNF04).

### M6 — Consultas, TV, refinamentos S (~2–3 semanas)

- Consulta de leitos do NIR (RF28/HU09): lista por setor com estado, última atualização (data/hora + autor), reserva vinculada, filtro por setor/estado, visão dos antecipados.
- Ajuste manual de estado com motivo (RF29).
- Histórico/linha do tempo de reservas encerradas (RF30): pedido, associação, início/fim limpeza, início/fim vestir, pronto.
- Modo TV/tela cheia somente leitura do painel (RF21 — S).
- Reemissão de QR com invalidação (RF12 — S); histórico de ações administrativas (RF42 — S).
- Verificação: RF28 e RF30 usáveis sem ajuda; TV roda em monitor 24/7 sem travar (reconexão automática).

### M7 — Testes, PWA e homologação local (~2–3 semanas)

- E2E Playwright cobrindo HU01–HU10 (dados de teste recriáveis; seed determinístico).
- Suíte da matriz de permissões no banco (perfil × ação da seção 7): assegura RF05.
- PWA (instalação, ícones) — RNF05; verificação de "sem conexão" e bloqueio de leitura offline (RNF06).
- Carga leve: ~30 sessões simultâneas (abas headless) validando RNF03 e RNF02.
- Checklist de aceitação da seção 14 do PRD (3 cenários de associação, troca/cancelamento, antecipados, permissões, 5 s, QR nos celulares, etiquetas).
- Verificação: checklist 14 100% verde em ambiente local.

### M8 — Preparação para o servidor do hospital (~1 semana)

- `Dockerfile` da API + imagem do front (nginx) + `docker-compose.yml` (api, postgres, nginx) — a produção usa Postgres em contêiner; o dev local continua usando o Postgres instalado (mesmo schema via migrações).
- Backup (`pg_dump` agendado), restore testado; variáveis de ambiente e segredos.
- Plano de contingência (RNF11): documento do processo manual de fallback.
- Verificação: subir o compose do zero e executar o checklist 14 nesse ambiente.

---

## 4. Sequência e dependências (resumo)

```
M0 ──> M1 ──> M2 ──> M4 ──> M6 ──> M7 ──> M8
              └──> M3 ─┘
                    M3 ──> M5 (fila/QR dependem do front base)
```

Paralelizável quando possível: M3 pode avançar junto com M2 (contratos de API definidos no início do M2).

Total estimado: **~4 a 5 meses** em ritmo parcial (~15–20 h/sem), ou ~8–10 semanas em tempo integral.

---

## 5. Riscos específicos deste ambiente/plano

| Risco                                                                | Impacto                                       | Mitigação                                                                                              |
| -------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Câmera de celular exige HTTPS (câmera bloqueada em `http://` na LAN) | Não conseguir testar leitura de QR no celular | mkcert no M5 com cert local confiável; fallback de digitação (RF37) já cobre a operação                |
| pgTAP difícil de instalar no Windows                                 | Atraso nos testes de permissão                | Harness em Vitest + `pg` replicando a matriz da seção 7; pgTAP via contêiner Docker apenas se desejado |
| Regras de negócio espalhadas no frontend                             | Erros de estado e permissão                   | Regra: nenhuma transição fora das funções SQL; frontend só orquestra                                   |
| Tempo real falhando (socket derrubado)                               | Painel desatualizado                          | Reconexão automática + re-sync completo no reconnect; fallback de polling a cada 30 s                  |
| Escopo total da v1 grande para dev solo                              | MVP longo demais antes de validação real      | Milestones entregam valor incremental; M4 já permite demo interna end-to-end                           |
| Dados fictícios escondendo casos reais (ex.: formatos de leito)      | Retrabalho na troca para dados reais          | Seeds seguem a estrutura real da planilha; normalização (HU10) desde o M3                              |
| Postgres local sem backup                                            | Perda de trabalho/histórico de dev            | `pg_dump` diário simples desde M1                                                                      |

---

## 6. Próximos passos imediatos

1. Confirmar este plano (ou ajustar).
2. Executar M0: inicializar Git, monorepo, banco `hsc_reservas` e tooling.
3. Em M1, revisar junto o schema SQL gerado antes de implementar as funções de regra.
