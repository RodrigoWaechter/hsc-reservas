# Roteiro de apresentação — Sistema de Gestão de Reservas de Leito (HSC)

Demonstração para as equipes do hospital, com dados de teste (seeds). Duração
sugerida: 30-40 minutos, com 15-20 minutos de perguntas ao final.

## 1. Abertura (2 min)

- Problema atual: pedidos de reserva por telefone/WhatsApp, planilha no NIR,
  sem histórico auditável e sem tempo real entre os setores.
- Solução: um único sistema, com fila priorizada, estados do leito em tempo
  real, controle de acesso no banco (RLS) e aplicativo instalável nos
  celulares (PWA).
- Narrativa da demo: acompanhar uma reserva do pedido (PA) até o paciente
  receber o leito, com cada equipe agindo na sua tela.

## 2. Preparação (antes da demonstração)

- Stack de demonstração no ar: `http://localhost:8081`
  (`docker compose -f docker/docker-compose.yml up -d --build`).
- Dados semeados e limpos (13 setores, 50 leitos, 6 usuários, 6 colaboradoras
  de higienização; fila vazia; todos os leitos Sujo).
- Abrir em duas janelas lado a lado (ou dois monitores): uma para o NIR/Admin
  e outra para o SETOR. Opcional: um celular para o carrinho/camareira.
- Opcional: impressora para a etiqueta QR da cena 2.

Para resetar os dados antes da demonstração:

```sh
docker compose -f docker/docker-compose.yml exec -T postgres psql -U hsc_owner -d hsc_reservas -c "TRUNCATE app.setor, app.usuario, app.usuario_setor, app.tipo_leito, app.convenio_acomodacao, app.colaborador_higienizacao, app.leito, app.reserva, app.execucao, app.historico RESTART IDENTITY CASCADE"
docker compose -f docker/docker-compose.yml run --rm --entrypoint sh preparo -c "node db/scripts/seed.cjs"
docker compose -f docker/docker-compose.yml exec -T postgres psql -U hsc_owner -d hsc_reservas -c "UPDATE app.usuario SET trocar_senha = false"
```

## 3. Usuários de demonstração

Endereço: `http://localhost:8081`. Senha comum a todos: `Troca1234`.

| Usuário | Login | Perfil | O que demonstra |
| --- | --- | --- | --- |
| Administrador HSC | `admin@hsc.local` | ADMIN | Cadastros, usuários, etiquetas QR, painel, consultas |
| NIR Turno 1 | `nir@hsc.local` | NIR | Painel de reservas (fila, priorização, associação/troca), ajuste manual de leito, histórico |
| Enfermagem PA | `setor-pa@hsc.local` | SETOR (Pronto Atendimento) | Reservas do próprio setor (isolamento por RLS) |
| Enfermagem Alas | `setor-alas@hsc.local` | SETOR (Alas) | Prova do isolamento entre setores |
| Camareira Equipe A | `camareira@hsc.local` | CAMAREIRA | Fila "a vestir", arrumação do leito (RF35/RF36) |
| Carrinho Higienização 01 | `carrinho-01@hsc.local` | HIGIENIZAÇÃO | Quiosque do carrinho: limpeza por QR (RF33/RF34/RF37) |

Crachás das colaboradoras (usados no quiosque): Maria da Silva (H001), Ana
Souza (H002), Carlos Pereira (H003), Fernanda Lima (H004), Juliana Alves
(H005), Roberto Costa (H006).

Estados do leito (legenda rápida): Sujo → Em limpeza → Limpo → Em arrumação →
Pronto → (paciente chega; ao ter alta, o leito volta a Sujo). O ajuste manual
do NIR cobre Sujo, Em limpeza, Limpo, Em arrumação e Pronto (RF29, sempre com
motivo).

## 4. Roteiro cena a cena

### Cena 1 — Login e segurança (RF01-RF03) — 3 min

Como `admin@hsc.local` (senha `Troca1234`):

- Login; mencionar: token de 15 min com renovação automática; sessões em
  quiosque (carrinho) duram 30 dias; senha provisória força troca no primeiro
  login (RF03) — quem é criado pelo admin recebe senha que expira no próximo
  uso.
- Sair e entrar como outro usuário durante a demo para trocar de papel.

### Cena 2 — Cadastros do ADMIN (RF07-RF12) — 5 min

Como ADMIN:

- **Setores**: mostrar os 13 setores (PA, UTI A/B, Alas, Maternidade...).
- **Leitos**: PA-01 a PA-04, UA-101..., AL-401A/B...; código MV por leito
  (pronto para integração futura).
- **Usuários**: criar um usuário novo (ex.: `teste@hsc.local`, perfil SETOR) —
  o sistema devolve senha provisória e a troca é obrigatória no 1º login
  (RF03). Se quiser, mostrar a troca de senha em ação.
- **Colaboradoras de higienização**: crachá com QR pessoal (RF38-RF40) — é
  isso que o carrinho escaneia.
- **Etiquetas**: gerar o PDF de QR dos leitos (RF10/RF11), imprimir um e
  colar na porta do leito (se houver impressora); mostrar a reemissão do QR
  (RF12) — o token anterior deixa de valer.

### Cena 3 — Painel do NIR (RNF03, RF28-RF29) — 4 min

Como `nir@hsc.local`:

- **Painel de reservas**: tela principal do NIR — pedidos agrupados ("A
  triar", Prioridade 1/2/3, com leito definido), busca por setor/leito.
- **Consulta de leitos**: leitos por setor com estados coloridos (50 leitos
  em Sujo), filtro por estado/setor e "Ajustar estado" (RF29) — mudar um
  leito manualmente **com motivo obrigatório**; cada ajuste entra no
  histórico.
- **Modo TV** (`/tv`): painel em tela cheia para o monitor da ala do NIR.

### Cena 4 — Pedido de reserva (RF13-RF16, RN01-RN07) — 6 min

Como `nir@hsc.local`, no **Painel de reservas**:

- Botão **Nova reserva**: PA pede leito — atendimento (ex.: 12345678),
  paciente "João da Silva", CRM + SUS, médico responsável. Reserva entra
  como **Sem leito** na fila de espera do painel.
- Duplicidade (RF15): criar de novo com o mesmo atendimento — o sistema
  avisa que já existe reserva aberta para esse atendimento e pergunta se
  confirma (evita pedido duplicado).
- Priorização (RN16/RN17): definir prioridade 1/2/3 (ou deixar "a triar");
  a fila se reordena por prioridade e depois pelo horário do pedido. Criar
  uma segunda reserva (Alas, paciente "Maria Souza") e brincar com as
  prioridades.

### Cena 5 — Isolamento por setor (RLS, RF05) — 3 min

Como `setor-pa@hsc.local`, em **Minhas reservas** (segunda janela):

- A enfermagem do PA só vê as reservas **do PA** — o filtro é feito no banco
  (Row Level Security), não só na tela.
- Criar uma reserva pelo próprio setor (o setor de origem vem fixo).
- Trocar para `setor-alas@hsc.local` (ou abrir terceira janela): não vê as
  reservas do PA — prova do isolamento.

### Cena 6 — Tempo real entre as telas (RNF03) — 2 min

- Com as janelas do NIR e do PA lado a lado: criar/editar de um lado e
  apontar o aparecimento imediato do outro (evento em tempo real; meta de
  5 s, na prática é instantâneo).
- A tela mostra "atualizado agora" — nada de F5.

### Cena 7 — Higienização com QR (RF33-RF34, RF37-RF40) — 6 min

Como `carrinho-01@hsc.local` (preferir celular ou janela estreita):

- Primeira leitura: **crachá** — sem câmera, tocar no nome "Maria da Silva"
  (em produção, escaneia o crachá impresso). O carrinho fica logado em modo
  quiosque (30 dias).
- **Iniciar limpeza**: escanear (ou "Digitar", RF37) o leito `PA-01` → estado
  **Em limpeza**; no painel do NIR muda na hora.
- **Finalizar**: escanear/ digitar de novo e escolher o tipo — Limpeza de
  leito, Terminal parcial ou Terminal completa (RN09) → estado **Limpo**.
- Se o leito estava em outro estado, o sistema pede confirmação antes de
  iniciar (evita limpeza por engano).
- De volta ao NIR: a mesma fila de trabalho aparece em **Fila de trabalho**
  (RF32), onde o NIR também corrige etapas abertas de limpeza e vestir.

### Cena 8 — Associação antes do leito pronto (RN06/RN09) — 4 min

Como `nir@hsc.local`, no **Painel de reservas**:

- **Definir leito da reserva**: associar a reserva do PA ao leito `PA-01`
  (Limpo) — a reserva fica **Leito definido** ("reserva em preparação").
- Associar a segunda reserva a um leito **Sujo** (ex.: PA-02): o sistema
  exige a **confirmação do estado visto no MV** (RN06) — se divergir, o
  estado é corrigido no sistema e registrado.
- A camareira vê essa reserva com prioridade na fila de vestir.

### Cena 9 — Vestir e "leito pronto" (RF35-RF36, RN16) — 4 min

Como `camareira@hsc.local`:

- **A vestir**: PA-01 (com reserva: nome do paciente aparece) — "Iniciar
  vestir" → **Em arrumação**.
- **Finalizar**: com reserva → **Atendida** + som de "leito pronto" (RN16) —
  o paciente pode receber; o leito volta a **Sujo** (ocupado pelo paciente).
- Sem reserva: o leito fica **Pronto antecipado** (RF36) — disponível para a
  próxima reserva.

### Cena 10 — Troca e cancelamento com histórico (RF14, RN09) — 4 min

Como `nir@hsc.local`, no **Painel de reservas**:

- **Trocar leito** de uma reserva em preparação para outro leito — motivo
  obrigatório (RN09); as execuções em curso ficam soltas e o novo leito
  recebe a reserva.
- **Cancelar reserva** — motivo obrigatório (RF14).
- **Histórico** (RF30/RF42): reservas encerradas com linha do tempo — tudo
  append-only: CRIADA, EDITADA, PRIORIDADE, LEITO_ASSOCIADO,
  LIMPEZA_INICIO/FIM (com tipo e colaboradora), VESTIR, ATENDIDA,
  CANCELADA, AJUSTE_MANUAL... Ninguém apaga: auditoria completa.

### Cena 11 — PWA e offline no celular (RNF05/RNF06) — 4 min

- No celular (ou aba do navegador), abrir o endereço e **instalar o app**
  ("Adicionar à tela inicial").
- Cortar a rede (modo avião): a tela abre do cache e **bloqueia ações** com
  aviso "Sem conexão" — nada é perdido nem enviado atrasado por engano.
- Reconectar: os dados atualizam sozinhos.

### Cena 12 — Fechamento — 2 min

- Números medidos: 30 sessões simultâneas com evento em tempo real em até
  44 ms e p95 de respostas comuns em 390 ms (metas: 5 s e 1 s).
- Segurança: permissões no banco (RLS + funções), histórico imutável.
- Próximos passos: cadastro dos dados reais, HTTPS no servidor (para a
  câmera do QR), instalação no servidor do hospital e treinamento.

## 5. Fallbacks durante a demonstração

- Qualquer tela estranha: recarregar a página (F5) — o estado vem do banco.
- Se um fluxo travar no meio: usar o **ajuste manual** (RF29) para repor o
  leito no estado desejado e seguir o roteiro.
- Reset total dos dados: comandos da seção 2 (1 minuto).
- Câmera do QR indisponível (HTTP local): usar "Digitar" no carrinho (RF37)
  e o toque no nome para o crachá; em produção com HTTPS a câmera funciona
  (RNF04).

## 6. Perguntas prováveis (respostas prontas)

- **"Quem marca a alta do paciente?"** — O sistema acompanha do leito Sujo
  (após alta) até o próximo paciente. A alta em si acontece no sistema
  assistencial; aqui o NIR/enfermagem ajustam o leito para Sujo (ou o fluxo
  já começa Sujo no dia a dia).
- **"Integra com o MV?"** — Cada leito tem o campo código MV (RF12); a
  integração é um próximo passo e não estava no escopo do MVP.
- **"E se o leito estiver sujo quando o paciente chega?"** — A associação
  aceita o estado confirmado no MV (RN06); o registro fica no histórico.
- **"Quem pode ver o quê?"** — SETOR vê só o próprio setor; NIR/ADMIN veem
  tudo; camareira vê a fila de vestir; carrinho só o quiosque de limpeza —
  aplicado no banco, não na tela.
- **"O que acontece se duas pessoas mexerem ao mesmo tempo?"** — Todas as
  mudanças passam por regras transacionais no banco; quem estava vendo
  dados antigos recebe erro claro (ex.: reserva já encerrada, leito já com
  reserva).
- **"E o backup?"** — Dump agendado 1x/dia com guarda de 14 dias
  (`docker/backups/`); restore testado no deploy; plano de contingência
  com processo manual em papel (`docs/plano-contingencia.md`).
