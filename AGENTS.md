# HSC — Reservas de Leito (notas para o agente)

## Git
- Autor do commit: usar a identidade já configurada na máquina
  (`molz.kurt <molz.kurt@u804675.adm.unisc.br>`). Decisão do usuário em 27/09/2026:
  manter como está; não alterar `user.name`/`user.email` nem sugerir troca.

## Próximo passo de projeto (após a apresentação ao hospital)
- Migrar a aplicação para deixar de ser local: tirar o sistema do ambiente de
  desenvolvimento e publicá-lo em ambiente de produção acessível ao hospital
  (hoje o deploy roda só localmente via Docker/nginx na porta 8081).
- Retomar a partir dos artefatos do M8: `docker/docker-compose.yml`,
  `docker/Dockerfile.api`, `docker/Dockerfile.web`, `docker/nginx.conf` e o
  plano de contingência/backup. Ao retomar, discutir com o usuário hospedagem,
  domínio/DNS, HTTPS e segredos (`docker/.env`) antes de mexer em código.
