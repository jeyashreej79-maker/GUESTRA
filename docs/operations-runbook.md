# GUESTRA Operations & Monitoring Runbook

## 1. Health & Readiness Monitoring
- **Endpoint:** `GET /api/v1/health/`
  - Healthy response (`200 OK`): `{"status": "ok", "service": "guestra-backend", "database": "ok"}`
  - Degraded response (`503 Service Unavailable`): `{"status": "degraded", "service": "guestra-backend", "database": "unavailable"}`
- **Container status check:**
  ```bash
  docker compose -f docker-compose.prod.yml ps
  ```

---

## 2. Monitoring Checklist
- [ ] **HTTP 5xx & 503 alerts**: Alert if `/api/v1/health/` fails 2 consecutive probes or 5xx rate spikes.
- [ ] **Auth & Rate-Limit spikes**: Monitor `LOGIN_FAILED` events in `AuditLog` and HTTP `429` responses on `/api/auth/login/`, `/api/ai/extract-visitor-details/`, and `/api/visitors/register/`.
- [ ] **QR verification anomalies**: Monitor `QR_PASS_SCAN_FAILED` audit events (`invalid_signature`, `expired`, `already_used`).
- [ ] **Gemini fallback rate**: Monitor `Gemini extraction/classification/summarization fallback triggered` warnings in backend logs (indicates quota, key, or upstream outage; kiosk continues working via manual fallback).
- [ ] **Disk & retention health**: Monitor PostgreSQL disk usage and ensure `purge_expired_photos` runs daily.
- [ ] **TLS & secret rotation**: Verify certificate expiry (`>= 14` days remaining) and schedule periodic rotation for `JWT_SIGNING_KEY`, `QR_SIGNING_SECRET`, and `GEMINI_API_KEY`.

---

## 3. Common Incident Playbooks
1. **Gemini API Unavailable / Quota Exceeded**:
   - **Impact:** Automatic text extraction falls back safely (`fallback_used: true`); guests complete registration via voice/typed prompts or `ManualRegistrationScreen`.
   - **Action:** Check `GEMINI_API_KEY` validity and Google AI quota; update `.env` and restart `backend` if key rotated.
2. **Database Connectivity Lost**:
   - **Impact:** `/api/v1/health/` returns `503`; API returns safe JSON `database_unavailable` without leaking SQL/tracebacks.
   - **Action:** Inspect `docker compose -f docker-compose.prod.yml logs postgres`; verify volume space and `POSTGRES_*` env vars.
3. **Raspberry Pi Entrance Scanner Offline**:
   - **Impact:** Security staff use the web `Gate Scanner` tab in `/admin` with USB scanner or manual token input.
   - **Action:** Check Pi `.env` (`GUESTRA_BACKEND_URL`, `GUESTRA_PI_USERNAME`), network reachability, and service logs (`journalctl -u guestra-pi`).
4. **Photo Retention Cleanup**:
   - Run manually anytime:
     ```bash
     docker compose -f docker-compose.prod.yml exec backend python manage.py purge_expired_photos
     ```
