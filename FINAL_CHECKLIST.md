# GUESTRA Production Deployment Final Checklist

This checklist records the production readiness configuration and pre-finalization verification status for **GUESTRA** (`c:\Users\user\Desktop\GUESTRA`).

---

## 1. Deployment Requirements Status (20 / 20)

| # | Requirement | Status | Implementation / Evidence |
|---|---|---|---|
| 1 | Create production environment configuration | Done | [`.env.production.example`](.env.production.example) provides production environment variables and placeholders (with `.env` absent and excluded in [`.gitignore`](.gitignore)). |
| 2 | Disable Django `DEBUG` in production | Done | `DJANGO_DEBUG=False` in [`.env.production.example`](.env.production.example) and hardcoded `"False"` in [`docker-compose.prod.yml`](docker-compose.prod.yml) `backend` service. |
| 3 | Configure secure allowed hosts | Done | [`backend/config/settings.py`](backend/config/settings.py) validates `DJANGO_ALLOWED_HOSTS` (rejects empty or `*` when `DEBUG=False`). |
| 4 | Configure CORS safely | Done | `CORS_ALLOWED_ORIGINS` configured in [`backend/config/settings.py`](backend/config/settings.py) and [`.env.production.example`](.env.production.example). |
| 5 | Configure HTTPS settings | Done | `DJANGO_SECURE_SSL_REDIRECT`, `DJANGO_SECURE_HSTS_SECONDS`, `DJANGO_SECURE_HSTS_PRELOAD`, `SECURE_PROXY_SSL_HEADER`, and `CSRF_TRUSTED_ORIGINS` configured in [`backend/config/settings.py`](backend/config/settings.py) and [`.env.production.example`](.env.production.example). |
| 6 | Configure secure cookies | Done | Secure cookie settings configured in [`backend/config/settings.py`](backend/config/settings.py) when `DEBUG=False`. |
| 7 | Configure PostgreSQL production connection | Done | [`backend/config/settings.py`](backend/config/settings.py) configures PostgreSQL with `DB_CONN_MAX_AGE` and `POSTGRES_SSLMODE`; [`docker-compose.prod.yml`](docker-compose.prod.yml) runs `postgres:16-alpine`. |
| 8 | Configure static files | Done | [`backend/entrypoint.prod.sh`](backend/entrypoint.prod.sh) runs `collectstatic --noinput`; [`docker-compose.prod.yml`](docker-compose.prod.yml) mounts `static_files` read-only into `frontend` (`/app/staticfiles`). |
| 9 | Configure protected media files | Done | Protected media stored in `/app/media_protected` volume in [`docker-compose.prod.yml`](docker-compose.prod.yml) and blocked from direct web serving in [`frontend/nginx.conf`](frontend/nginx.conf). |
| 10 | Configure database migrations | Done | [`backend/entrypoint.prod.sh`](backend/entrypoint.prod.sh) runs `migrate --noinput` on startup; `makemigrations --check --dry-run` reports `No changes detected`. |
| 11 | Configure backups | Done | [`scripts/backup_db.sh`](scripts/backup_db.sh) and [`scripts/restore_db.sh`](scripts/restore_db.sh) back up and restore PostgreSQL and `protected_media`. |
| 12 | Configure logging without sensitive data | Done | [`backend/config/logging_filters.py`](backend/config/logging_filters.py) defines `SensitiveDataFilter` wired into `LOGGING` in [`backend/config/settings.py`](backend/config/settings.py). |
| 13 | Configure Gemini API key through a secret environment variable | Done | `GEMINI_API_KEY` read from environment in backend ([`.env.production.example`](.env.production.example)), never embedded in frontend bundle. |
| 14 | Add health-check endpoint | Done | `/api/v1/health/` wired in [`docker-compose.prod.yml`](docker-compose.prod.yml) and [`backend/Dockerfile.prod`](backend/Dockerfile.prod), verified by tests (`FailSafeDegradationTests`). |
| 15 | Add Docker production configuration | Done | [`docker-compose.prod.yml`](docker-compose.prod.yml), [`backend/Dockerfile.prod`](backend/Dockerfile.prod), [`backend/entrypoint.prod.sh`](backend/entrypoint.prod.sh), [`frontend/Dockerfile.prod`](frontend/Dockerfile.prod), and [`frontend/nginx.conf`](frontend/nginx.conf). |
| 16 | Add deployment documentation | Done | [`docs/deployment.md`](docs/deployment.md). |
| 17 | Add rollback instructions | Done | [`docs/deployment.md`](docs/deployment.md). |
| 18 | Add database backup and restore instructions | Done | [`docs/backup-restore.md`](docs/backup-restore.md). |
| 19 | Add monitoring checklist | Done | [`docs/operations-runbook.md`](docs/operations-runbook.md). |
| 20 | Do not include real secrets in any file | Done | PowerShell secret scan for `AIza...`, private keys, `ghp_...`, `sk-...` returned 0 matches; `Test-Path .env` returned `False`. |

---

## 2. Pre-Finalization Command & Check Results

| Check | Command / Scope | Observed Result |
|---|---|---|
| Backend full test suite | `backend\.venv\Scripts\python.exe manage.py test` (`DJANGO_DEBUG=True`, `DJANGO_USE_SQLITE=True`) | `Ran 90 tests in 24.755s` — `OK` (exit code 0) |
| Frontend test suite | `cd frontend; npm test` (Vitest) | `Test Files  10 passed (10)`, `Tests  25 passed (25)` (exit code 0) |
| Raspberry Pi client tests | `backend\.venv\Scripts\python.exe -m unittest discover -s raspberry_pi/tests -v` | `Ran 8 tests in 0.009s` — `OK` (exit code 0) |
| Production build | `cd frontend; npm run build` (Vite) | `161 modules transformed.`, `built in 1.47s` (exit code 0) |
| Migration drift check | `backend\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run` | `No changes detected` (exit code 0) |
| Django system check | `backend\.venv\Scripts\python.exe manage.py check` | `System check identified no issues (0 silenced).` (exit code 0) |
| Django deploy check | `manage.py check --deploy` (`DJANGO_DEBUG=False`, `DJANGO_ALLOWED_HOSTS=guestra.igridlab.example`, `DJANGO_SECURE_SSL_REDIRECT=True`, `DJANGO_USE_SQLITE=True`) | Exit code 0; 1 advisory warning: `security.W021` (`SECURE_HSTS_PRELOAD` defaults to `False`) |
| Python syntax compile check | `backend\.venv\Scripts\python.exe -m compileall -q apps config ..\raspberry_pi` | Exit code 0 |
| Linter tooling check | `pip list` (`ruff`/`flake8`/`black`/`pylint`) and `Get-Command eslint` | No dedicated Python or JS linter package installed in this environment; covered instead via `compileall`, `manage.py check --deploy`, and `vite build`. |
| Secret-hygiene scan | PowerShell `Select-String` scan + `Test-Path .env` | 0 secret pattern matches across tracked workspace files; `.env` not present (`False`) |

---

## 3. Core Functional Flow Verification

All 7 required pre-launch flows were explicitly verified in targeted backend test run (`36 tests in 11.022s — OK`) and the full frontend (`25 tests`) and Raspberry Pi (`8 tests`) suites:

| Flow | Verification Coverage | Observed Status |
|---|---|---|
| **Login** | `apps.accounts.tests.AuthenticationEndpointTests` (JWT login, rate limiting, refresh rotation, logout blacklisting, `/api/auth/me/`) | Passed (`OK`) |
| **Guest registration** | `apps.visitors.tests.VisitorRegistrationEndpointTests` (registration validation, duplicate detection, RBAC) | Passed (`OK`) |
| **Gemini fallback** | `apps.ai_services.tests` (`GeminiServiceUnitTests`, `GeminiAPIEndpointTests`) + `apps.visits.test_e2e_flow.FailSafeDegradationTests` + frontend `EndToEndAndResponsive.test.jsx` | Passed (`OK`) |
| **Voice fallback** | `frontend/src/components/voice/__tests__/VoiceAssistant.test.jsx` (multilingual flow, microphone denial / manual fallback) | Passed (`OK`) |
| **QR check-in** | `apps.qrpasses.tests.SecurityQRWorkflowTests` (issue, download, scan, check-in, check-out, tamper/expiry/replay rejection) + frontend `SecurityGateWorkflow.test.jsx` + `raspberry_pi/tests` | Passed (`OK`) |
| **Photo consent** | `apps.visitors.tests.ConsentBasedPhotoWorkflowTests` (blocked when consent is false, upload/view/delete audit logs & RBAC) + frontend `PhotoConsentCapture.test.jsx` | Passed (`OK`) |
| **Reports** | `apps.reports.tests.ReportsAPITests` (all 7 report endpoints, filters, CSV/PDF exports, RBAC, PII exclusion, audit log) + frontend `ReportsPanel.test.jsx` | Passed (`OK`) |

---

## 4. Production Pre-Launch Sign-Off Items (Operator Actions Before First Live Boot)

- [ ] Copy `.env.production.example` to `.env` on the production host (`chmod 600 .env`) and generate unique secrets for `DJANGO_SECRET_KEY`, `JWT_SIGNING_KEY`, `QR_SIGNING_SECRET`, `POSTGRES_PASSWORD`, and `GEMINI_API_KEY`.
- [ ] Set real production hostnames in `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, and `VITE_API_BASE_URL`.
- [ ] Terminate TLS at your edge/reverse proxy in front of `docker-compose.prod.yml` (`frontend` port 80) and verify `https://.../api/v1/health/`.
- [ ] Build and start the production containers on a Docker host (`docker compose -f docker-compose.prod.yml up -d --build`) — Docker engine build was not executed in this Windows workspace.
- [ ] Schedule automated execution of `scripts/backup_db.sh` and perform a restore drill per [`docs/backup-restore.md`](docs/backup-restore.md).
