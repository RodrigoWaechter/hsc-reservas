# Tickets registrados pela Gestão da higienização (design curto)

## Por quê
Enquanto o sistema não está integrado ao fluxo do hospital, a manutenção (perfis Gestão da
manutenção e Oficina) fica de lado. Quem recebe os tickets abertos pelas camareiras é a
**Gestão da higienização**, que os registra no sistema interno do hospital, onde a manutenção
trabalha de fato.

## Objetivos
- A gestão da higienização vê os tickets **a registrar**, com aviso sonoro e contador no menu.
- No ticket, consegue levar as informações para o sistema interno sem redigitar:
  **Copiar texto** (número, leito/local, descrição, quem abriu e quando) e **Baixar foto**.
- Marca **"Registrei no sistema interno"**, informando o número do chamado de lá. O ticket
  **encerra** nesse momento (decisão do usuário: encerra ao registrar) e fica guardado quem
  registrou, quando e qual número.

## Não objetivos
- Acompanhar o reparo depois do registro (o ticket não volta a abrir aqui).
- Integração automática com o sistema interno.
- Apagar os perfis e telas de manutenção: ficam no código, só não são usados (não criar logins).
- Avaliação de ticket (continua adiada).

## Abordagens consideradas
1. **Estado novo `REGISTRADO`** (escolhida): o ticket vai de `ABERTO` para `REGISTRADO`, que conta
   como encerrado. Fica claro na lista e nos relatórios que ele foi repassado, e não consertado.
2. Reaproveitar `FINALIZADO` com um evento a mais: sem migração de enum, mas mistura "repassado"
   com "consertado aqui", o que confundiria se a manutenção voltar a usar o sistema.
3. Só um campo "protocolo" sem mudar o estado: o ticket continuaria "em andamento" para sempre.

## Como fica
- **Banco:** migração 008 acrescenta o valor `REGISTRADO` em `app.ticket_estado` e a coluna
  `ticket.protocolo_externo`. Função nova `app.registrar_ticket_sistema_interno(ticket, protocolo,
  observação)` para os perfis GESTAO_HIGIENIZACAO e ADMIN, aceita em qualquer ticket ainda aberto;
  grava `encerrado_em` e um evento `REGISTRADO`.
- **Cancelar:** a gestão da higienização também pode cancelar (com motivo), para duplicados ou
  aberturas por engano.
- **API:** `POST /tickets/:id/registrar` `{ protocolo, observacao }`.
- **Tela de tickets da gestão da higienização:** filtros "A registrar", "Registrados" e
  "Encerrados"; sem o filtro de oficina. No detalhe: Copiar texto, Baixar foto (em cada foto),
  Registrei no sistema interno, Cancelar.
- **Avisos:** o som e o contador de tickets pendentes passam a valer para a gestão da
  higienização, contando os tickets `ABERTO`.

## Decisões minhas (podem ser corrigidas)
- O número do chamado interno é **opcional**, para não travar se o sistema de lá não der número
  na hora; aparece no ticket quando informado.
- O ADMIN também pode registrar.
