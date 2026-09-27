# Sistema de Gestão de Reservas de Leito — HSC

Substitui o processo atual (telefone, WhatsApp, planilhas) por um sistema único: pedido de
reserva, associação de leito, limpeza, vestir e aviso de "leito pronto", com acompanhamento em
tempo real. Baseado no PRD v1.2 (25/09/2026).

## Stack

- **Banco**: PostgreSQL 17 (regras de negócio em funções SQL, RLS, histórico append-only)
- **API**: Node + Fastify + TypeScript + Socket.IO (tempo real) + JWT (auth)
- **Front-end**: React + TypeScript + Vite + Tailwind CSS + shadcn/ui (PWA) — a partir do M3
- **QR Code**: geração/impressão em PDF e leitura por câmera
- **Testes**: Vitest (unidade), Playwright (E2E), harness SQL para a matriz de permissões

Plano de desenvolvimento: `docs/Plano de Desenvolvimento - MVP.md`

## Requisitos

- Node.js >= 20 (testado com 24)
- PostgreSQL 17 instalado localmente (serviço `postgresql-x64-17`)

## Configuração inicial

1. Instalar dependências:

   ```
   npm install
   ```

2. Criar o banco local, roles e schema (gera senhas e imprime as linhas do `.env`):

   ```
   powershell -ExecutionPolicy Bypass -File db\scripts\setup-local-db.ps1
   ```

   O script pede a senha do superusuário `postgres` e é idempotente (pode ser rodado de novo).

3. Criar o arquivo `.env` na raiz (basear-se em `.env.example`) com as linhas impressas pelo
   script do passo 2.

4. Rodar as migrações:

   ```
   npm run db:migrate
   ```

5. Dados fictícios:

   ```
   npm run db:seed
   ```

6. Testes das regras de negócio, da API e da matriz de permissões (77 testes):

   ```
   npm test
   ```

7. Subir API e front-end em paralelo:

   ```
   npm run dev
   ```

   - API: http://localhost:3100 (health em `/health`)
   - Web: http://localhost:5173

## API (M2)

- **Autenticação (RF01-RF06)**: `POST /auth/login`, `POST /auth/refresh`, `POST /auth/trocar-senha`,
  `GET /auth/me`, `POST /auth/logout`. Access token de 15 min; refresh de 7 dias (30 dias para o
  carrinho de higienização em modo quiosque). Login com `trocarSenha: true` só acessa as rotas
  isentas até trocar a senha (RF03).
- **Usuários (RF02, RF03)**: `GET/POST/PATCH /usuarios`, `POST /usuarios/:id/senha` (somente ADMIN;
  criação e redefinição devolvem senha provisória e forçam troca no próximo login).
- **Cadastros**: `GET/POST/PATCH /setores`, `/tipos-leito`, `/convenios` e
  `GET/POST/PATCH /colaboradoras` (ADMIN; colaboradora recebe `qrToken`).
- **Leitos**: `GET /leitos` (setor visível), `POST/PATCH /leitos`, `POST /leitos/:id/qr` (ADMIN),
  `POST /leitos/:id/estado` (NIR, ajuste manual com motivo — RF29).
- **Reservas (RF13-RF16, RN01-RN07)**: `GET /reservas` (RLS filtra por setor), `GET /reservas/:id`
  (com execuções e histórico), `POST /reservas` (RF15 detecta reserva aberta para o mesmo
  atendimento e devolve 409 com `reservaId`/`nomePaciente`; reenvie com
  `confirmarDuplicidade: true` para confirmar), edição parcial, prioridade, associar/trocar leito
  e cancelamento (NIR; SETOR só para o próprio setor — RF14).
- **Execuções (RF33-RF36, RN08-RN12)**: `GET /fila`, `GET /execucoes?abertas=1`,
  `POST /execucoes/limpeza` + `/limpeza/fim` (carrinho), `POST /execucoes/vestir` + `/vestir/fim`
  (camareira), `POST /execucoes/:id/correcao` (NIR).
- **Tempo real (RNF03)**: Socket.IO nas salas `nir`, `fila` e `setor:<id>`, autenticado com o
  access token no handshake; evento `sync` com snapshot na conexão e `atualizacao` alimentado por
  `LISTEN/NOTIFY` no Postgres.
- **Erros**: JSON `{ codigo, mensagem, campos? }`; códigos de negócio vindos das funções SQL são
  mapeados para o HTTP status correto (401/400/403/404/409).

## Estrutura

```
apps/api      API Fastify + TypeScript + Socket.IO + pg
apps/web      Front-end React + Vite (PWA a partir do M3)
db/migrations Migrações (node-pg-migrate)
db/functions  SQL das regras de negócio (referência/migração dedicada)
db/seeds      Dados fictícios
docker        Deploy no servidor do hospital (M8)
docs          Plano, decisões e checklists
```

## Scripts

| Script                                | Descrição                           |
| ------------------------------------- | ----------------------------------- |
| `npm run dev`                         | API + Web em paralelo               |
| `npm run dev:api` / `npm run dev:web` | Individual                          |
| `npm run db:migrate`                  | Aplica migrações (role `hsc_owner`) |
| `npm run db:migrate:down`             | Reverte a última migração           |
| `npm run db:implantar`                | Migrações + funções SQL em banco novo (usado no deploy; sem seeds) |
| `npm run db:seed`                     | Aplica seeds                        |
| `npm run db:sync`                     | Reaplica db/functions (desenvolvimento) |
| `npm test`                            | Recria `hsc_reservas_test`, migra e roda os testes SQL |
| `npm run db:test:recreate`            | Só recria o banco de teste (sem testes) |
| `npm run lint` / `npm run format`     | ESLint / Prettier                   |
| `npm run typecheck`                   | TypeScript em todos os workspaces   |

## Deploy no servidor do hospital (M8)

A produção usa o `docker/docker-compose.yml` com quatro serviços: `postgres`
(banco em contêiner, volume nomeado), `preparo` (one-shot: migrações + funções
SQL + admin inicial), `api` e `web` (nginx servindo o PWA e fazendo proxy
same-origin de `/api` e `/socket.io`). O dev local continua com o Postgres
instalado — os mesmos esquema e migrações.

1. Copie `docker/.env.example` para `docker/.env` e preencha os segredos
   (`POSTGRES_PASSWORD`, `HSC_OWNER_PASSWORD`, `HSC_APP_PASSWORD`, `JWT_SECRET`,
   `CORS_ORIGIN`, `ADMIN_EMAIL`/`ADMIN_SENHA`). Gere segredos com:
   `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
2. Subir tudo:

   ```
   docker compose -f docker/docker-compose.yml up -d --build
   ```

   - Front: `http://<servidor>:${WEB_PORT:-8080}`
   - API: só no loopback da máquina (`127.0.0.1:3101`), para diagnóstico e
     teste de carga; o tráfego dos usuários vai pelo nginx (`/api/...`).
3. O banco de produção inicia vazio (seeds são de teste e **não** rodam no
   deploy). O admin inicial criado por `ADMIN_SENHA` troca a senha no primeiro
   login (`trocarSenha: true`).
4. Backup agendado: o serviço `backup` roda `pg_dump -Fc` a cada
   `BACKUP_INTERVAL_SECONDS` (padrão 1x/dia) e guarda os últimos `BACKUP_KEEP`
   (padrão 14) em `docker/backups/`. Recomenda-se copiar essa pasta para
   mídia externa com a mesma periodicidade.
5. Plano de contingência (RNF11): `docs/plano-contingencia.md` — restart,
   queda do banco, troca de servidor, restauração testada e processo manual
   de fallback.

### Backup e restore (comandos)

```sh
# Restore em banco temporário para conferência
docker compose -f docker/docker-compose.yml exec postgres \
  psql -U hsc_owner -d postgres -c "CREATE DATABASE hsc_reservas_restaurada"
docker compose -f docker/docker-compose.yml exec postgres \
  pg_restore -U hsc_owner -d hsc_reservas_restaurada --role=hsc_owner \
  /backups/hsc_reservas-AAAAMMDD-HHMMSS.dump
```

## Papéis do banco

- `hsc_owner`: dono do schema `app`; usado apenas por migrações e seeds.
- `hsc_app`: papel de execução (usado pela API); sujeito a RLS e às funções SQL.

O contexto do usuário logado é passado por transação (`SET LOCAL app.*`) e as políticas RLS
usam esse contexto — o controle de acesso fica no banco (RF05 do PRD).
