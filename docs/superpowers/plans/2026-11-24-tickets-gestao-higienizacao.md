# Tickets registrados pela Gestão da higienização — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a Gestão da higienização recebe os tickets abertos, leva as informações para o sistema
interno do hospital (copiar texto, baixar foto) e marca "Registrei no sistema interno", o que
encerra o ticket no estado novo `REGISTRADO`.

**Architecture:** estado novo no enum `app.ticket_estado` (migração 008) e uma função SQL
`app.registrar_ticket_sistema_interno` no mesmo padrão das transições existentes
(`db/functions/47_tickets.sql`), exposta por `POST /tickets/:id/registrar`. No web, a lista e o
detalhe de tickets ganham o modo da gestão da higienização; o contador/som do menu passa a valer
para ela.

**Tech Stack:** Postgres 17 (funções SECURITY DEFINER, node-pg-migrate), Fastify + zod, React +
react-query + Tailwind/shadcn, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-24-tickets-gestao-higienizacao-design.md`

## Global Constraints
- Textos da interface em português, no tom das telas atuais.
- Perfis que registram: `GESTAO_HIGIENIZACAO` e `ADMIN`. Perfis que cancelam passam a ser
  `GESTAO_MANUTENCAO`, `GESTAO_HIGIENIZACAO` e `ADMIN`.
- Número do chamado interno **opcional**, até 100 caracteres; observação opcional, até 1000.
- `REGISTRADO` conta como encerrado em todo lugar onde hoje `FINALIZADO`/`CANCELADO` contam.
- Os perfis e telas de manutenção continuam funcionando; nada é removido.
- Migração não pode usar o valor novo do enum como literal na mesma transação do `ADD VALUE`
  (o Postgres recusa): compare `estado::text` quando precisar.

## Review Focus
1. Registrar um ticket já encerrado (finalizado, cancelado ou já registrado) → recusa com
   `TICKET_ESTADO_INVALIDO`, sem evento novo. (teste na Task 1)
2. Ticket registrado sem oficina não pode bater no CHECK `estado = 'ABERTO' OR ... OR oficina_id IS
   NOT NULL` da migração 007. (teste na Task 1: registrar um ticket `ABERTO`)
3. Ticket registrado continua aparecendo na lista por 60 dias e some depois, como os encerrados.
   (teste na Task 2)
4. Copiar texto num navegador sem `navigator.clipboard` (HTTP, sem HTTPS — o caso do servidor
   hoje) → precisa de alternativa, não pode falhar calado. (verificação manual na Task 3)
5. Anexar foto a um ticket registrado → recusa como encerrado. (teste na Task 1)

---

### Task 1: Banco — estado `REGISTRADO` e função de registro

**Files:**
- Create: `db/migrations/008_ticket_registrado.sql`
- Modify: `db/functions/47_tickets.sql` (comentário do fluxo, `adicionar_foto_ticket`,
  `cancelar_ticket`, função nova)
- Test: `db/tests/tickets.test.ts`

**Interfaces:**
- Produces: `app.registrar_ticket_sistema_interno(p_ticket_id uuid, p_protocolo text, p_observacao text) RETURNS void`;
  coluna `app.ticket.protocolo_externo text`; evento `ticket_evento.tipo = 'REGISTRADO'` com
  `estado_novo = 'REGISTRADO'` e `observacao` = a observação informada.

- [ ] **Step 1: Escrever os testes que falham** em `db/tests/tickets.test.ts`, num `describe`
  novo `'Registro no sistema interno'`, usando `abrir()`, `eventos()` e `gestaoHig` já existentes:
  - `it('gestão da higienização registra e o ticket encerra')`: abre; chama
    `registrar_ticket_sistema_interno [id, 'OS 4521', 'Lançado no MV']` como `gestaoHig`; espera
    `estado = 'REGISTRADO'`, `protocolo_externo = 'OS 4521'`, `encerrado_em` não nulo,
    `oficina_id` nulo; último evento `{ tipo: 'REGISTRADO', autor_nome: 'Gestão' /* nome do ids.uGestao no seed */ }`
    com `observacao = 'Lançado no MV'`.
  - `it('número do chamado é opcional')`: registra com `[id, null, null]`; `protocolo_externo` nulo.
  - `it('não registra ticket encerrado nem por quem não é gestão da higienização')`: com
    `esperarErro` — registrar duas vezes dá `TICKET_ESTADO_INVALIDO`; registrar ticket cancelado dá
    `TICKET_ESTADO_INVALIDO`; `camareira` e `eletrica` dão erro de perfil (o mesmo código que
    `exigir_perfil` usa nos outros testes). Cada erro numa chamada `comUsuario` separada.
  - `it('foto não entra em ticket registrado')`: após registrar, `adicionar_foto_ticket` como
    `gestaoHig` com `JPEG` dá `TICKET_ESTADO_INVALIDO`.
  - `it('gestão da higienização cancela com motivo')`: `cancelar_ticket [id, 'Duplicado']` como
    `gestaoHig` → `estado = 'CANCELADO'`.

- [ ] **Step 2: Rodar e ver falhar**
  Run: `npx vitest run db/tests/tickets.test.ts` (o banco de teste precisa estar no ar; `npm test`
  recria) — Expected: FAIL, função `registrar_ticket_sistema_interno` não existe.

- [ ] **Step 3: Migração `008_ticket_registrado.sql`** (formato `-- up migration` / `-- down migration`
  como a 007):
  - up: `ALTER TYPE app.ticket_estado ADD VALUE IF NOT EXISTS 'REGISTRADO'`; coluna
    `protocolo_externo text`; troca o CHECK anônimo de oficina (achar o nome em `pg_constraint`
    pela definição que contém `oficina_id IS NOT NULL` — use o nome literal encontrado no banco de
    teste) por `ticket_oficina_obrigatoria CHECK (estado::text IN ('ABERTO','CANCELADO','REGISTRADO') OR oficina_id IS NOT NULL)`.
  - down: volta o CHECK original, apaga a coluna. O valor do enum fica (o Postgres não remove);
    antes, `UPDATE app.ticket SET estado = 'CANCELADO' WHERE estado::text = 'REGISTRADO'`.

- [ ] **Step 4: Funções em `47_tickets.sql`**
  - `registrar_ticket_sistema_interno`: `exigir_perfil('GESTAO_HIGIENIZACAO', 'ADMIN')`;
    `ticket_para_alterar`; recusa `FINALIZADO`, `CANCELADO`, `REGISTRADO` com
    `TICKET_ESTADO_INVALIDO: o ticket já foi encerrado`; `protocolo` vazio vira NULL; atualiza
    `estado`, `protocolo_externo`, `encerrado_em`, `atualizado_em`; evento `'REGISTRADO'`.
  - `cancelar_ticket`: inclui `GESTAO_HIGIENIZACAO` no `exigir_perfil` e `REGISTRADO` na recusa.
  - `adicionar_foto_ticket`: inclui `REGISTRADO` na recusa de encerrado.
  - Atualizar o comentário do fluxo no topo do arquivo.

- [ ] **Step 5: Rodar e ver passar**
  Run: `npm test` — Expected: todos passam (eram 350).

- [ ] **Step 6: Commit** `feat(db): ticket registrado no sistema interno pela gestão da higienização`

### Task 2: API — rota de registro e permissões

**Files:**
- Modify: `apps/api/src/tickets/rotas.ts`
- Test: `apps/api/tests/tickets.test.ts`

**Interfaces:**
- Consumes: `app.registrar_ticket_sistema_interno` (Task 1).
- Produces: `POST /tickets/:id/registrar` body `{ protocolo?: string | null, observacao?: string | null }`
  → 204; `GET /tickets` e `GET /tickets/:id` passam a trazer `protocolo_externo`.

- [ ] **Step 1: Teste que falha** `it('gestão da higienização registra no sistema interno')`:
  camareira abre; `POST /tickets/:id/registrar` com `tokens.gestaoHig` e
  `{ protocolo: 'OS 77' }` → 204; `GET /tickets/:id` → `estado 'REGISTRADO'`,
  `protocolo_externo 'OS 77'`; segundo registro → status de `TICKET_ESTADO_INVALIDO` (o mesmo que
  as outras transições inválidas devolvem); `tokens.oficina` → 403; `GET /tickets` ainda lista o
  ticket; depois de `UPDATE app.ticket SET encerrado_em = now() - interval '61 days'` via
  `ownerPool`, `GET /tickets` não lista mais.
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run apps/api/tests/tickets.test.ts`, 404 na rota.
- [ ] **Step 3: Implementar**
  - `EntradaRegistrar = z.object({ protocolo: z.string().trim().max(100).nullable().optional(), observacao: z.string().trim().max(1000).nullable().optional() })`.
  - `PERFIS_REGISTRAR: Perfil[] = ['GESTAO_HIGIENIZACAO', 'ADMIN']`;
    `PERFIS_CANCELAR: Perfil[] = ['GESTAO_MANUTENCAO', 'GESTAO_HIGIENIZACAO', 'ADMIN']` usado na
    rota `/cancelar`.
  - `TICKET_SQL` ganha `t.protocolo_externo`; o filtro da lista vira
    `t.estado NOT IN ('FINALIZADO', 'CANCELADO', 'REGISTRADO')`.
- [ ] **Step 4: Rodar e ver passar** — `npm test`.
- [ ] **Step 5: Commit** `feat(api): rota para registrar ticket no sistema interno`

### Task 3: Web — tela da gestão da higienização

**Files:**
- Modify: `apps/web/src/lib/tickets.ts`, `apps/web/src/paginas/tickets.tsx`,
  `apps/web/src/componentes/detalhe-ticket.tsx`, `apps/web/src/componentes/fotos-ticket.tsx`

**Interfaces:**
- Consumes: `POST /tickets/:id/registrar`, campo `protocolo_externo` (Task 2).
- Produces (em `lib/tickets.ts`):
  - `EstadoTicket` com `'REGISTRADO'`; `ESTADOS_TICKET.REGISTRADO = { rotulo: 'Registrado no sistema interno', classe: 'border-teal-300 bg-teal-50 text-teal-900' }`;
    `TIPOS_EVENTO.REGISTRADO = 'Registrado no sistema interno'`; `Ticket.protocolo_externo: string | null`.
  - `ticketAberto` e `temposPorEtapa` tratam `REGISTRADO` como encerrado.
  - `textoParaSistemaInterno(t: TicketDetalhe): string` — linhas: `Ticket #N`,
    `Local: <ondeTicket>`, `Problema: <descricao>`, `Aberto por <nome> em <formatarDataHora>`
    (+ ` · pelo checklist do vestir` quando origem CHECKLIST), `Fotos: N` quando houver.
  - `copiarTexto(texto: string): Promise<boolean>` — `navigator.clipboard.writeText` quando
    existir; senão, `textarea` temporário + `document.execCommand('copy')`; `false` se ambos
    falharem.
  - `PENDENTES_POR_PERFIL.GESTAO_HIGIENIZACAO = ['ABERTO']`; o aviso de `ABERTO` passa a depender
    do perfil: `'para registrar'` para a gestão da higienização, `'para encaminhar'` para a de
    manutenção.

- [ ] **Step 1: `lib/tickets.ts`** com as mudanças acima. Run: `npm run typecheck -w apps/web`
  (ou o script de typecheck do monorepo) — Expected: só os erros das telas ainda não ajustadas, ou
  nenhum.
- [ ] **Step 2: Lista (`tickets.tsx`)** — quando o perfil é `GESTAO_HIGIENIZACAO`:
  - filtros `A registrar` (estado `ABERTO`, com contagem; padrão), `Registrados` (estado
    `REGISTRADO`) e `Encerrados` (demais encerrados); sem o filtro de oficina;
  - subtítulo: "Tickets abertos pelas camareiras. Registre cada um no sistema interno do hospital
    e marque aqui como registrado.";
  - cartão mostra `Nº <protocolo_externo>` quando houver.
  Os outros perfis continuam como estão.
- [ ] **Step 3: Detalhe (`detalhe-ticket.tsx`)**
  - `Acao` ganha `'registrar'`: painel com campo "Número do chamado no sistema interno
    (opcional)" (input, `maxLength` 100) e "Observação (opcional)"; confirma em
    `POST /tickets/:id/registrar`, toast `Ticket #N registrado.`
  - Botões para `GESTAO_HIGIENIZACAO`/`ADMIN` com ticket aberto: **Copiar texto** (usa
    `textoParaSistemaInterno` + `copiarTexto`; toast "Texto copiado." ou, se `false`, toast de
    erro pedindo para selecionar o texto à mão) e **Registrei no sistema interno** (principal).
  - Cancelar liberado também para `GESTAO_HIGIENIZACAO`.
  - Quando há `protocolo_externo`, mostrar "Chamado no sistema interno: <nº>" no quadro da
    descrição.
- [ ] **Step 4: Baixar foto (`fotos-ticket.tsx`)** — na `GaleriaFotos`, botão "Baixar" em cada
  foto que baixa o blob já carregado por `useUrlFoto` com nome `ticket-<numero>-foto-<i>.jpg`
  (a galeria passa a receber `numero`).
- [ ] **Step 5: Verificar** — `npm test`, lint e typecheck do web limpos; no navegador (stack
  local, viewport tablet 768×1024) com o login da gestão da higienização: camareira abre ticket
  com foto → aparece em "A registrar" com som e contador no menu → Copiar texto cola certo →
  Baixar salva a foto → Registrei (com e sem número) → some de "A registrar", aparece em
  "Registrados" com o número e a linha do tempo. Conferir também Copiar texto em
  `http://` sem HTTPS (Review Focus 4).
- [ ] **Step 6: Commit** `feat(web): gestão da higienização registra tickets no sistema interno`
