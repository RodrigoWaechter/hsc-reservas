#!/bin/sh
# Backup agendado do banco (M8): pg_dump em formato custom (-Fc),
# gravado em /backups (volume ./backups), mantendo os ultimos arquivos.
# Variaveis: BACKUP_INTERVAL_SECONDS (padrao 86400 = 1x por dia),
# BACKUP_KEEP (padrao 14). Restore: ver README, secao "Backup e restore".
set -eu

INTERVALO="${BACKUP_INTERVAL_SECONDS:-86400}"
MANTER="${BACKUP_KEEP:-14}"
mkdir -p /backups

while true; do
  ARQUIVO="/backups/hsc_reservas-$(date +%Y%m%d-%H%M%S).dump"
  echo "[backup] gerando $ARQUIVO ..."
  if pg_dump -h postgres -U hsc_owner -d hsc_reservas -Fc -f "$ARQUIVO"; then
    chmod 600 "$ARQUIVO" 2>/dev/null || true
    echo "[backup] concluido."
  else
    echo "[backup] FALHA no pg_dump; o proximo ciclo tenta de novo." >&2
    rm -f "$ARQUIVO"
  fi
  # Mantem somente os MANTER arquivos mais recentes
  ls -1t /backups/hsc_reservas-*.dump 2>/dev/null | tail -n +"$((MANTER + 1))" | xargs -r rm -f
  sleep "$INTERVALO"
done
