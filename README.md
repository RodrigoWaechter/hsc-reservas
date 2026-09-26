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

6. Testes das regras de negócio e da matriz de permissões (61 testes SQL):

   ```
   npm test
   ```

7. Subir API e front-end em paralelo:

   ```
   npm run dev
   ```

   - API: http://localhost:3100 (health em `/health`)
   - Web: http://localhost:5173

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
| `npm run db:seed`                     | Aplica seeds                        |
| `npm run db:sync`                     | Reaplica db/functions (desenvolvimento) |
| `npm test`                            | Recria `hsc_reservas_test`, migra e roda os testes SQL |
| `npm run db:test:recreate`            | Só recria o banco de teste (sem testes) |
| `npm run lint` / `npm run format`     | ESLint / Prettier                   |
| `npm run typecheck`                   | TypeScript em todos os workspaces   |

## Papéis do banco

- `hsc_owner`: dono do schema `app`; usado apenas por migrações e seeds.
- `hsc_app`: papel de execução (usado pela API); sujeito a RLS e às funções SQL.

O contexto do usuário logado é passado por transação (`SET LOCAL app.*`) e as políticas RLS
usam esse contexto — o controle de acesso fica no banco (RF05 do PRD).
