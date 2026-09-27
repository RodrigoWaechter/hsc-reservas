# Checklist de homologação local (M7)

Confirmação do MVP em ambiente local contra a seção 14 do PRD, antes de iniciar o
M8 (Docker/servidor). Ambiente de referência: Windows + Postgres 17 local + Node 20,
mesmo schema via migrações (`db/migrations`).

## 1. Portão automatizado — tudo verde antes de homologar

| # | Comando | Resultado de referência (27/09/2026) |
|---|---------|--------------------------------------|
| 1 | `npm test` | 247 testes verdes (unitários de db e web; inclui matriz de permissões RF05 com 149 casos) |
| 2 | `npm run e2e` | 12 testes verdes (HU01–HU10 nos projetos desktop/celular, RNF05 no projeto PWA, RNF06 no desktop) |
| 3 | `npm run carga` | RNF03: máximo 44 ms (meta ≤ 5.000 ms); RNF02: p95 máximo 148 ms (meta < 1.000 ms), 30 sessões |
| 4 | `npm run lint` | Sem erros |
| 5 | `npm run typecheck` | Sem erros |

Observações da infraestrutura de teste:

- O E2E usa banco e portas próprios (API 3200, web 5273, preview PWA 5274) e reinicia
  o banco antes de cada spec (`e2e/helpers.ts` → `db/scripts/e2e-db.cjs --reset`),
  garantindo seed determinístico (PRD: "dados de teste recriáveis").
- A carga sobe a própria API na porta 3200 com o banco E2E recriado
  (`scripts/carga.cjs`); não rodar junto com o dev (mesma porta).

## 2. Itens da seção 14 do PRD cobertos por automação

| Item da seção 14 | Cobertura | Onde |
|------------------|-----------|------|
| 3 cenários de associação (RN06/RN16): leito Sujo exige confirmação; Limpo vai à fila de vestir; Pronto atende a reserva na hora | HU04 | `e2e/tests/hu04-associar-leito.spec.ts` |
| Troca de leito com motivo obrigatório | HU05 | `e2e/tests/hu05-troca-leito.spec.ts` |
| Cancelamento com motivo | HU06 | `e2e/tests/hu06-cancelamento.spec.ts` |
| Prontos antecipados (fila de vestir) | HU08 | `e2e/tests/hu08-vestir.spec.ts` |
| Permissões por perfil (RF05, matriz da seção 7) | Matriz de permissões no banco + sessões por perfil nos HUs (NIR, Enfermeira, Gerência, Admin) | `db/tests/matriz-permissoes.test.ts` |
| Avisos em tempo real entre sessões (RF31) | Fluxo completo com duas sessões simultâneas | `e2e/tests/hu01-fluxo-completo.spec.ts` |
| Atualização percebida ≤ 5 s com 30 sessões (RNF03) | Carga com 30 sessões socket.io e 4 rodadas de eventos | `scripts/carga.cjs` |
| Respostas com p95 < 1 s (RNF02) | Carga: `/reservas`, `/leitos`, `/fila`, `POST /reservas` | `scripts/carga.cjs` |
| Visão isolada por setor | HU02 | `e2e/tests/hu02-visao-setor.spec.ts` |
| Triagem e definição de prioridade | HU03 | `e2e/tests/hu03-triagem.spec.ts` |
| Carrinho de limpeza (sem câmera no E2E) | HU07 | `e2e/tests/hu07-carrinho.spec.ts` |
| Consulta de leitos e ajuste manual | HU09 | `e2e/tests/hu09-consultas.spec.ts` |
| Cadastros (leito com duplicidade) | HU10 | `e2e/tests/hu10-cadastros.spec.ts` |
| Sem conexão: aviso e bloqueio de leitura/alteração; re-sincronização (RNF06) | RNF06 | `e2e/tests/rnf06-offline.spec.ts` |
| PWA: manifest, ícones, service worker e shell offline (RNF05) | RNF05 no build de produção | `e2e/tests/rnf05-pwa.spec.ts` |

## 3. Itens que exigem verificação manual (dispositivo real)

Não é possível automatizar com confiabilidade no ambiente local; executar com
celular físico e redes reais. Para o QR em celular, subir o dev com HTTPS
(`npm run dev:https`; ver `scripts/HTTPS-LOCAL.md`).

| # | Item | Passos | Critério de aceite |
|---|------|--------|--------------------|
| 1 | QR lido pela câmera do celular (RNF04) | Subir `npm run dev:https`; no Painel, abrir o QR de um leito; ler com a câmera do Chrome/Safari no celular | Carrinho abre no celular apontando o leito correto |
| 2 | Etiquetas com QR | Admin → Leitos → gerar etiqueta; abrir o PDF e imprimir (ou conferir visualização) | QR legível no PDF e na impressão |
| 3 | Instalação do PWA (RNF05) | No celular, acessar `https://<IP-do-PC>:5173`; "Instalar"/"Adicionar à tela inicial"; abrir pelo ícone | App abre em modo standalone com ícone próprio |
| 4 | Tempo real percebido no celular (RNF03) | Com o celular aberto na Consulta/Painel, criar uma reserva no desktop | Celular atualiza em ≤ 5 s |
| 5 | Offline no celular real (RNF06) | Ativar modo avião: conferir faixa e tentar alterar dados; reconectar | Faixa aparece, leitura/alteração bloqueadas com aviso; ao voltar, dados re-sincronizam |
| 6 | Caminhada por perfil (RF05) | Entrar no celular como NIR, Enfermeira, Gerência e Admin | Cada perfil vê e executa apenas o que a matriz da seção 7 permite |

## 4. Registro de execução

| Item (seções 1–3) | Data | Executor | Resultado | Observações |
|-------------------|------|----------|-----------|-------------|
| 1.1 `npm test` | | | | |
| 1.2 `npm run e2e` | | | | |
| 1.3 `npm run carga` | | | | |
| 1.4 `npm run lint` | | | | |
| 1.5 `npm run typecheck` | | | | |
| 3.1 QR com câmera | | | | |
| 3.2 Etiquetas | | | | |
| 3.3 Instalação do PWA | | | | |
| 3.4 Tempo real no celular | | | | |
| 3.5 Offline no celular | | | | |
| 3.6 Caminhada por perfil | | | | |

Homologação local completa somente quando todas as linhas estiverem com resultado
"OK". Itens manuais podem ser registrados em mais de uma data (um celular por vez).
