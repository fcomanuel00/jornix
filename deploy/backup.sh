#!/bin/sh
# Copia diaria de la base de datos. Conserva las 14 más recientes.
while true; do
  FILE="/backups/jornix-$(date +%F).dump"
  if pg_dump -h db -U jornix -Fc jornix > "$FILE.tmp"; then
    mv "$FILE.tmp" "$FILE"
    echo "Copia creada: $FILE"
  fi
  ls -1t /backups/jornix-*.dump 2>/dev/null | tail -n +15 | while read -r old; do rm -f -- "$old"; done
  sleep 86400
done
