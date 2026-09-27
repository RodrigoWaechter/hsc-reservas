# Plano de contingência (RNF11)

Sistema de Gestão de Reservas de Leito — Hospital Santa Cruz.

## Objetivo

Manter a operação de reservas de leito quando o sistema estiver indisponível
e garantir o retorno seguro ao uso normal, sem perda de dados.

## Escopo e premissas

- O sistema cobre: solicitação de reserva pelo NIR, atendimento/priorização
  da fila (RN16), associação de leito pela enfermagem do setor (RN06),
  cancelamento/troca, etiquetas de higienização para a camareira (Carrinho)
  e equipe de Higienização, e o histórico de tudo isso.
- A produção roda em contêineres (`docker/docker-compose.yml`): `api`,
  `web` (nginx), `postgres` e `backup`. O banco de dados persiste em volume
  nomeado (`pgdata`) e em backups agendados em `docker/backups/`.
- O fallback manual reproduz o processo anterior ao sistema (lista em papel
  ou planilha do NIR), com conciliação posterior no sistema.

## Cenários de contingência

### 1. Sistema fora do ar (API ou front-end)

Sintoma: tela não abre, `/health` sem resposta, erro de conexão.

1. Confirmar no servidor: `docker compose -f docker/docker-compose.yml ps`.
2. Reiniciar os serviços afetados:
   `docker compose -f docker/docker-compose.yml restart api web`.
3. Verificar logs: `docker compose -f docker/docker-compose.yml logs -f api`.
4. Se o servidor reiniciou, os contêineres voltam sozinhos
   (`restart: unless-stopped`); conferir que o `preparo` terminou sem erro
   (`docker compose -f docker/docker-compose.yml ps -a`).

Enquanto estiver fora do ar: NIR controla as solicitações em papel
(atendimento, setor de origem, tipo de leito, prioridade), a enfermagem
confirma a ocupação manualmente e a equipe de Higienização recebe as
etiquetas impressas previamente ou anota o leito em papel.

### 2. Banco de dados inacessível (API no ar, dados não)

Sintoma: tela abre, mas qualquer operação retorna erro ou os dados não
aparecem.

1. `docker compose -f docker/docker-compose.yml ps` — conferir o estado do
   `postgres` (healthcheck) e o disco do host (volume cheio trava o Postgres).
2. Reiniciar o banco: `docker compose -f docker/docker-compose.yml restart postgres`.
3. Reiniciar a API em seguida (`restart api`) — o pool de conexões se
   recompõe após o banco voltar.

Se o volume `pgdata` estiver corrompido (Postgres não sobe mesmo com disco
livre): restaurar do backup (seção "Restauração" abaixo) em um volume novo.

### 3. Servidor do hospital desligado / falha de hardware

1. Levar o serviço para outra máquina que atenda os pré-requisitos
   (Docker + o diretório do projeto com `docker/.env` intacto).
2. Subir do zero: `docker compose -f docker/docker-compose.yml up -d --build`.
3. Restaurar o backup mais recente da pasta `docker/backups/`
   (seção "Restauração") ou recolocar o disco de dados do servidor antigo
   na máquina nova (o volume `pgdata` é um volume Docker; copiar
   `docker/backups/` é o caminho mais simples e testado).

### 4. Dados corrompidos ou exclusão indevida

1. Parar a API para congelar o estado:
   `docker compose -f docker/docker-compose.yml stop api`.
2. Restaurar o backup mais recente em um banco temporário e comparar os
   dados (contagens por tabela, reservas do dia) antes de substituir.
3. Restaurar (seção "Restauração") e religar a API.

### 5. Celulares sem rede (Wi-Fi do hospital instável)

- O front tem modo offline básico (RNF06): a tela mostra os dados em cache e
  bloqueia mutações com aviso "Sem conexão" — nada é perdido do lado do
  celular.
- As ações feitas durante a queda (confirmações de leito, cancelamentos)
  devem ser anotadas em papel pela enfermagem e aplicadas na tela assim que
  a rede voltar (o sistema permite: cancelamento de reserva confirmada, troca
  de leito e reabertura conforme as regras do PRD).
- O evento em tempo real (sala do NIR) se recompõe sozinho: quem reconecta
  recebe o estado atualizado (`sync` ao conectar).

## Restauração do banco (testado)

Restore em banco temporário para conferência (ou direto no destino, com a
API parada):

```sh
# 1. Criar banco de destino (dentro do contêiner postgres)
docker compose -f docker/docker-compose.yml exec postgres \
  psql -U hsc_owner -d postgres -c "CREATE DATABASE hsc_reservas_restaurada"

# 2. Restaurar o dump
docker compose -f docker/docker-compose.yml exec postgres \
  pg_restore -U hsc_owner -d hsc_reservas_restaurada --role=hsc_owner \
  /backups/hsc_reservas-AAAAMMDD-HHMMSS.dump

# 3. Conferir contagens (tabelas, reservas do dia, usuários)
docker compose -f docker/docker-compose.yml exec postgres \
  psql -U hsc_owner -d hsc_reservas_restaurada -c "SELECT count(*) FROM app.reserva"
```

Para trocar o banco em uso pelo restaurado: parar `api`, renomear os bancos
(`ALTER DATABASE ... RENAME TO`) e religar `api`. Em última instância,
`docker compose down` + `docker volume rm hsc_pgdata` e subir de novo,
aplicando o dump no banco novo — só fazer isso com backup confirmado.

## Backups

- Agendado pelo serviço `backup`: `pg_dump` em formato custom (`-Fc`) a cada
  `BACKUP_INTERVAL_SECONDS` (padrão 86400 = 1x/dia), mantendo os últimos
  `BACKUP_KEEP` arquivos (padrão 14), em `docker/backups/`.
- Backup inicial é gerado no arranque, após o `preparo` concluir as
  migrações.
- Verificação de restore já executada no deploy (M8): dump restaurado e
  comparado objeto a objeto com o banco original (tabelas, funções, policies,
  usuários).
- Recomendado ao hospital: copiar a pasta `docker/backups/` para mídia externa
  com a mesma periodicidade do `BACKUP_INTERVAL_SECONDS`.

## Metas e papéis

| Item | Meta |
| --- | --- |
| RPO (perda máxima de dados) | ≤ intervalo de backup (1 dia no padrão) |
| RTO (tempo para voltar) | ~5-10 min (restart) / ~30 min com restore |
| Guarda de backups | 14 dias no padrão (configurável) |

| Papel | Responsabilidade |
| --- | --- |
| TI do hospital | Subir/reiniciar contêineres, restore, copiar backups |
| NIR (coordenador) | Conduzir o registro manual em papel durante a queda |
| Enfermagem dos setores | Registrar confirmações manuais e reaplicar no sistema |

## Registro de incidentes

Após cada incidente, registrar: data/hora, sintoma, ação executada, duração
da indisponibilidade e se houve perda de dados. Anexar logs relevantes
(`docker compose logs --since ...`). O histórico orienta ajustes no plano.
