#!/usr/bin/env bash
# Instala o actualiza Jornix en un VPS con Ubuntu/Debian.
# Uso (con sudo), dentro de la carpeta deploy/ del repo:  sudo ./install.sh
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v docker >/dev/null; then
  echo "→ Instalando Docker…"
  curl -fsSL https://get.docker.com | sh
fi

if [ ! -f .env ]; then
  read -rp "Dominio para Jornix (p. ej. jornix.tudominio.es): " DOMAIN
  {
    echo "DOMAIN=$DOMAIN"
    echo "DB_PASSWORD=$(openssl rand -hex 32)"
    echo "JWT_SECRET=$(openssl rand -hex 32)"
  } > .env
  chmod 600 .env
  echo "→ Creado .env con contraseñas aleatorias (guárdalo en lugar seguro, no lo compartas)."
fi

mkdir -p backups
echo "→ Actualizando código y arrancando…"
git -C .. pull --ff-only || echo "  (sin git pull: se usa el código actual)"
docker compose -f docker-compose.prod.yml up -d --build
docker image prune -f >/dev/null

DOMAIN=$(grep '^DOMAIN=' .env | cut -d= -f2)
echo
echo "✔ Jornix en marcha: https://$DOMAIN"
echo "  El certificado HTTPS tarda ~1 minuto la primera vez; el DNS debe apuntar ya a este servidor."
