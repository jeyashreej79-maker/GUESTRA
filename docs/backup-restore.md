# GUESTRA Database Backup & Restore Guide

## 1. What Is Backed Up
1. **PostgreSQL database (`POSTGRES_DB`)**: Users, Visitors, Visits, Consents, DataRequests, QRPasses, and immutable AuditLogs.
2. **Protected visitor media (`protected_media` / `backend/media_protected`)**: Consented visitor photos currently within `PHOTO_RETENTION_DAYS`.

---

## 2. Automated & Manual Backups
Run the provided backup script from the repository root:
```bash
chmod +x scripts/backup_db.sh scripts/restore_db.sh
./scripts/backup_db.sh /var/backups/guestra
```
This creates compressed `guestra_db_<TIMESTAMP>.sql.gz` and `guestra_media_<TIMESTAMP>.tar.gz` archives with `chmod 600`.

### Recommended Daily Cron Schedule
```cron
0 2 * * * cd /opt/guestra && /opt/guestra/scripts/backup_db.sh /var/backups/guestra >> /var/log/guestra-backup.log 2>&1
15 2 * * * cd /opt/guestra && docker compose -f docker-compose.prod.yml exec -T backend python manage.py purge_expired_photos >> /var/log/guestra-retention.log 2>&1
```
- Encrypt off-site backup copies at rest (e.g., `gpg` or KMS-encrypted object storage).
- Apply a backup retention policy aligned with lab privacy retention requirements so deleted/anonymized visitor photos are not retained indefinitely in old media archives.

---

## 3. Restore Procedure
1. **Stop write traffic** (stop `frontend` and `backend` containers while keeping `postgres` running):
   ```bash
   docker compose -f docker-compose.prod.yml stop frontend backend
   ```
2. **Restore PostgreSQL & protected media** (for a clean restore into a fresh DB, drop/recreate the database first):
   ```bash
   ./scripts/restore_db.sh /var/backups/guestra/guestra_db_<TIMESTAMP>.sql.gz /var/backups/guestra/guestra_media_<TIMESTAMP>.tar.gz
   ```
3. **Restart services and verify migrations & health**:
   ```bash
   docker compose -f docker-compose.prod.yml up -d
   docker compose -f docker-compose.prod.yml exec backend python manage.py migrate --check
   curl -fsS http://localhost/api/v1/health/
   ```

---

## 4. Quarterly Restore Verification Drill
Test restoring the latest backup into an isolated staging database at least once per quarter, verifying row counts across `visitors`, `visits`, `consents`, and `auditlogs`, and checking a sample consented photo fetch (`GET /api/visitors/{id}/photo/?meta=1`).
