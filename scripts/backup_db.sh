#!/usr/bin/env bash
set -euo pipefail

# GUESTRA PostgreSQL & Protected Media Backup Script
# Usage: ./scripts/backup_db.sh [backup_directory]

BACKUP_DIR="${1:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "${BACKUP_DIR}"

if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
fi

DB_FILE="${BACKUP_DIR}/guestra_db_${TIMESTAMP}.sql.gz"
MEDIA_FILE="${BACKUP_DIR}/guestra_media_${TIMESTAMP}.tar.gz"

echo "Backing up PostgreSQL database '${POSTGRES_DB}'..."
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --no-owner --no-privileges \
  | gzip > "${DB_FILE}"

echo "Backing up protected visitor media volume..."
docker compose -f docker-compose.prod.yml exec -T backend \
  tar -czf - -C /app/media_protected . > "${MEDIA_FILE}"

chmod 600 "${DB_FILE}" "${MEDIA_FILE}"
echo "Backup complete: ${DB_FILE} and ${MEDIA_FILE}"
