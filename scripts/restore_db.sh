#!/usr/bin/env bash
set -euo pipefail

# GUESTRA PostgreSQL & Protected Media Restore Script
# Usage: ./scripts/restore_db.sh <db_backup.sql.gz> [media_backup.tar.gz]

if [ $# -lt 1 ]; then
  echo "Usage: $0 <db_backup.sql.gz> [media_backup.tar.gz]"
  exit 1
fi

DB_FILE="$1"
MEDIA_FILE="${2:-}"

if [ ! -f "${DB_FILE}" ]; then
  echo "Database backup file not found: ${DB_FILE}"
  exit 1
fi

if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

echo "Restoring PostgreSQL database '${POSTGRES_DB}' from ${DB_FILE}..."
gunzip -c "${DB_FILE}" | docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --set ON_ERROR_STOP=on

if [ -n "${MEDIA_FILE}" ] && [ -f "${MEDIA_FILE}" ]; then
  echo "Restoring protected media from ${MEDIA_FILE}..."
  cat "${MEDIA_FILE}" | docker compose -f docker-compose.prod.yml exec -T backend \
    tar -xzf - -C /app/media_protected
fi

echo "Restore complete. Run 'python manage.py check' and verify /api/v1/health/."
