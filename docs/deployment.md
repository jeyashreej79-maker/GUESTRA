# GUESTRA Production Deployment Guide

## 1. Architecture Overview
In production (`docker-compose.prod.yml`), GUESTRA runs three services:
- **`postgres`**: PostgreSQL 16 (`postgres:16-alpine`) with persistent `postgres_data` volume.
- **`backend`**: Django + DRF + Gunicorn (`backend/Dockerfile.prod`), running migrations and `collectstatic` on startup via `backend/entrypoint.prod.sh`, with `DJANGO_DEBUG=False` and protected photo storage in `/app/media_protected`.
- **`frontend`**: Multi-stage Vite build served by Nginx (`frontend/Dockerfile.prod` + `frontend/nginx.conf`), proxying `/api/` and `/static/` to `backend:8000` and blocking `/media/` (`403`).

Terminate TLS/HTTPS at the outer reverse proxy (Nginx / Caddy / Cloudflare / ALB) forwarding `X-Forwarded-Proto: https` to the `frontend` container.

---

## 2. Environment Configuration
1. Copy `.env.production.example` to `.env` on the server:
   ```bash
   cp .env.production.example .env
   chmod 600 .env
   ```
2. Populate strong unique secrets (never commit `.env` or reuse keys across environments):
   - `DJANGO_SECRET_KEY` (64+ random chars)
   - `JWT_SIGNING_KEY` (separate 64+ random chars)
   - `QR_SIGNING_SECRET` (separate 64+ random chars)
   - `POSTGRES_PASSWORD` (strong database password)
   - `GEMINI_API_KEY` (Google Gemini API key — backend only)
3. Set explicit host/origin controls:
   - `DJANGO_DEBUG=False`
   - `DJANGO_ALLOWED_HOSTS=guestra.igridlab.example` (wildcards `*` are rejected when `DEBUG=False`)
   - `CORS_ALLOWED_ORIGINS=https://guestra.igridlab.example`
   - `CSRF_TRUSTED_ORIGINS=https://guestra.igridlab.example`
   - `DJANGO_SECURE_SSL_REDIRECT=True`

---

## 3. Initial Production Launch
```bash
# Build and start containers
docker compose -f docker-compose.prod.yml up -d --build

# Verify health probe
curl -fsS https://guestra.igridlab.example/api/v1/health/

# Create initial ADMIN user interactively (never hardcode passwords)
docker compose -f docker-compose.prod.yml exec backend python manage.py createsuperuser
```

---

## 4. Zero-Secrets & Static/Protected Media Checks
- Static assets are collected to `STATIC_ROOT` (`backend/staticfiles/`) and served via Nginx `/static/`.
- Consented visitor photos are stored exclusively in `MEDIA_ROOT` (`backend/media_protected/`), blocked from direct Nginx access (`location /media/ { return 403; }`), and streamed only after RBAC + consent + retention checks in `GET /api/visitors/{visitor_id}/photo/`.
- `SensitiveDataFilter` (`backend/config/logging_filters.py`) redacts bearer tokens, passwords, and API keys in application logs.

---

## 5. Rollback Instructions
If a release introduces regressions or migration failures:
1. **Take a pre-rollback snapshot** if schema/data changed (`./scripts/backup_db.sh`).
2. **Revert application code** to the previous known-good Git tag/commit:
   ```bash
   git checkout <previous-tag-or-commit>
   ```
3. **Roll back Django migrations** (only if the release added new migrations):
   ```bash
   docker compose -f docker-compose.prod.yml exec backend \
     python manage.py migrate <app_label> <previous_migration_name>
   ```
4. **Rebuild and restart the previous containers**:
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
5. **Restore database backup** if data corruption occurred (see `docs/backup-restore.md`), then verify `GET /api/v1/health/` and run smoke checks.
