#!/usr/bin/env bash
set -euo pipefail

if [ ! -f .env ]; then
  DB_PASS=$(openssl rand -hex 16)
  SESSION_SECRET=$(openssl rand -hex 24)
  APP_URL_VALUE="http://localhost:3000"
  if [ -n "${CODESPACE_NAME:-}" ] && [ -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]; then
    APP_URL_VALUE="https://${CODESPACE_NAME}-3000.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
  fi

  printf '%s\n' \
    "CLINIC_HOSTNAME=draldin-clinic" \
    "CLINIC_PORT=3000" \
    "APP_URL=${APP_URL_VALUE}" \
    "SQL_HOST=postgres" \
    "SQL_PORT=5432" \
    "SQL_DB_NAME=docal_clinic" \
    "SQL_USER=docal_user" \
    "SQL_PASSWORD=${DB_PASS}" \
    "SQL_ADMIN_USER=docal_user" \
    "SQL_ADMIN_PASSWORD=${DB_PASS}" \
    "UPLOAD_DIR=/app/data/uploads" \
    "DOCKER_IMAGE=docal-clinic-emr:latest" \
    "SESSION_SECRET=${SESSION_SECRET}" > .env

  echo "Created .env for GitHub Codespaces / local Docker."
fi

echo "Ready! Start the clinic Docker stack with: docker compose up -d --build"
