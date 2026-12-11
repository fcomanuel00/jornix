# Desplegar Jornix en tu VPS

Requisitos: VPS con Ubuntu 22.04+ o Debian 12 (1 GB de RAM basta para empezar), puertos 80 y 443 abiertos y un dominio o subdominio.

1. En tu proveedor de dominio, crea un registro **A** `jornix.tudominio.es` → IP del VPS.
2. En el VPS:
   ```bash
   git clone https://github.com/<tu-usuario>/jornix.git /opt/jornix
   cd /opt/jornix/deploy
   sudo ./install.sh
   ```
   El script instala Docker si falta, genera contraseñas seguras en `.env` y arranca todo.
3. Abre `https://jornix.tudominio.es`, crea tu empresa y listo.

**Qué se levanta:** PostgreSQL (no expuesto a internet), la API + web, Caddy con HTTPS automático y una copia diaria de la base de datos en `deploy/backups/` (se guardan 14).

**Actualizar** a la última versión: `cd /opt/jornix/deploy && sudo ./install.sh`.

**Restaurar una copia:**
```bash
docker compose -f docker-compose.prod.yml exec -T db pg_restore -U jornix -d jornix --clean < backups/jornix-AAAA-MM-DD.dump
```

**App Android:** en GitHub, *Settings → Secrets and variables → Actions → Variables*, crea `JORNIX_API_URL=https://jornix.tudominio.es/api` y `JORNIX_APP_URL=https://jornix.tudominio.es`, y relanza el workflow *APK Android*.

Recomendado además: copiar `deploy/backups/` fuera del servidor (por ejemplo con `rclone` a Google Drive o S3).
