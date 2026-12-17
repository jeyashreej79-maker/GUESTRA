# GUESTRA Security & Privacy Review

**Scope:** Full-stack audit of the GUESTRA Django/DRF backend, React/Vite frontend, Gemini AI integration, and Raspberry Pi entrance client across all 25 security and privacy domains.

---

## Executive Summary

All identified **Critical** and **High** severity issues were remediated immediately without removing or regressing any features. Low/medium operational hardening items are documented below with their current fix status.

---

## 25-Point Security & Privacy Findings

### 1. Authentication
- **Severity:** Info / Verified
- **Affected file(s):** `backend/apps/accounts/views.py`, `backend/apps/accounts/models.py`, `frontend/src/pages/AdminLoginPage.jsx`
- **Problem:** Staff login uses Django's `authenticate()` with `User.is_active` enforcement and `LOGIN_FAILED` / `LOGIN_SUCCESS` / `LOGOUT` audit logging. No hardcoded credentials exist.
- **Recommended fix:** Enforce MFA/SSO or periodic password rotation in production deployments.
- **Fix status:** Verified (No vulnerability found).

### 2. Authorization (RBAC)
- **Severity:** Info / Verified
- **Affected file(s):** `backend/apps/accounts/permissions.py`, `backend/apps/visitors/admin_views.py`, `backend/apps/visits/staff_views.py`, `backend/apps/reports/views.py`
- **Problem:** Strict capability-based RBAC across `ADMIN`, `SECURITY_STAFF`, `LAB_STAFF`, and `AUDITOR`. `AUDITOR` is strictly read-only (`DenyAuditorWrites`), `SECURITY_STAFF` is restricted to `APPROVED`/`CHECKED_IN`/`CHECKED_OUT` records, and `/api/admin/visitors/*` requires `IsAdmin`.
- **Recommended fix:** Continue reviewing new endpoints against `ROLE_PERMISSIONS`.
- **Fix status:** Verified (No vulnerability found).

### 3. JWT Security
- **Severity:** Medium
- **Affected file(s):** `backend/config/settings.py`, `backend/apps/accounts/serializers.py`, `frontend/src/services/authStorage.js`
- **Problem:** SimpleJWT uses 15-minute access tokens, 1-day refresh tokens, `ROTATE_REFRESH_TOKENS=True`, `BLACKLIST_AFTER_ROTATION=True`, and rejects inactive users on refresh (`CustomTokenRefreshSerializer`). Frontend stores tokens in `sessionStorage` rather than `localStorage` to limit cross-tab persistence, though any XSS could read `sessionStorage`.
- **Recommended fix:** Ensure `JWT_SIGNING_KEY` is distinct from `DJANGO_SECRET_KEY` in `.env`, deploy over HTTPS, and enforce strict CSP headers at the reverse proxy.
- **Fix status:** Mitigated (`sessionStorage` + short-lived rotating/blacklisted JWTs; CSP/HTTPS operational guidance documented).

### 4. API Key Protection
- **Severity:** Info / Verified
- **Affected file(s):** `backend/config/settings.py`, `backend/apps/ai_services/gemini_service.py`, `frontend/src/services/apiClient.js`, `.env.example`
- **Problem:** `GEMINI_API_KEY` is loaded strictly on the Django backend and is never exposed in `VITE_*` frontend variables, responses, or logs.
- **Recommended fix:** Keep `.env` excluded from VCS (`.gitignore`) and rotate keys via secret manager in production.
- **Fix status:** Verified (No vulnerability found).

### 5. Gemini Prompt Safety
- **Severity:** High
- **Affected file(s):** `backend/apps/ai_services/gemini_service.py`
- **Problem:** Guest/staff free-text inputs (`text`, `purpose_text`, `notes_text`) were interpolated directly into Gemini prompts without delimiter escaping or control-character stripping, increasing prompt-injection risk.
- **Recommended fix:** Strip ASCII control characters, escape closing delimiter tags, wrap untrusted text in `<untrusted_input>` tags, instruct the model to ignore embedded commands, keep `tools=None` (no Google Search/scraping), and cap summary length (`500` chars).
- **Fix status:** **Fixed** in `backend/apps/ai_services/gemini_service.py` (`_sanitize_prompt_input`, `<untrusted_input>` tags, updated system instructions, and length cap).

### 6. Sensitive Data Exposure
- **Severity:** Medium
- **Affected file(s):** `backend/apps/visits/staff_views.py`, `backend/apps/reports/services.py`, `backend/apps/consents/serializers.py`, `backend/apps/qrpasses/serializers.py`
- **Problem:** Staff dashboard hides `email` and `phone` from non-`ADMIN` roles, reports exclude `email`, `phone`, and `photo_path`, QR pass lists mask tokens (`token_preview`), and unauthenticated consent history omits `ip_address`. Exported PDFs/CSVs lacked explicit `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` headers.
- **Recommended fix:** Add `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` to pass/report download responses.
- **Fix status:** **Fixed** in `backend/apps/qrpasses/views.py` (`QRPassDownloadForVisitView`) and `backend/apps/reports/views.py` (`ReportExportCSVView`, `ReportExportPDFView`).

### 7. Consent Enforcement
- **Severity:** Info / Verified
- **Affected file(s):** `backend/apps/visitors/models.py`, `backend/apps/visitors/serializers.py`, `backend/apps/consents/views.py`, `backend/apps/consents/services.py`, `frontend/src/pages/PrivacyPortalPage.jsx`, `frontend/src/components/kiosk/ConsentScreen.jsx`
- **Problem:** Mandatory `data_processing_consent` is enforced at both serializer and DB `CheckConstraint` levels, checkboxes start unchecked by default, consent text version/timestamp/IP are stored, and withdrawal/data requests are supported.
- **Recommended fix:** Periodically audit `Consent` versions whenever privacy notices change.
- **Fix status:** Verified (No vulnerability found).

### 8. Photo Consent Enforcement
- **Severity:** Info / Verified
- **Affected file(s):** `backend/apps/visitors/photo_services.py`, `backend/apps/visitors/views.py`, `frontend/src/components/photo/PhotoConsentGuard.jsx`, `raspberry_pi/camera_capture.py`
- **Problem:** Photo upload, viewing, and camera activation are strictly blocked whenever `photo_consent` is false or withdrawn (enforced on backend, frontend `PhotoConsentGuard`, and Raspberry Pi `capture_consented_photo_bytes`).
- **Recommended fix:** None required.
- **Fix status:** Verified (No vulnerability found).

### 9. Voice Consent Enforcement
- **Severity:** Info / Verified
- **Affected file(s):** `backend/apps/visitors/serializers.py`, `backend/apps/ai_services/serializers.py`, `backend/apps/consents/serializers.py`, `frontend/src/components/voice/VoiceAssistant.jsx`
- **Problem:** Raw audio is never saved by default; spoken/voice data processing is blocked unless `voice_processing_consent` is explicitly `True`, and guests can fall back to typed text if declined.
- **Recommended fix:** None required.
- **Fix status:** Verified (No vulnerability found).

### 10. QR Token Security
- **Severity:** Medium
- **Affected file(s):** `backend/apps/qrpasses/services.py`, `backend/config/settings.py`
- **Problem:** QR passes use opaque HMAC-SHA256 signed tokens (`v1.<pass_id_hex>.<nonce>.<hmac>`) with zero PII inside the QR payload and constant-time `hmac.compare_digest` verification. If `QR_SIGNING_SECRET` is omitted in `.env`, `services.py` falls back to `SECRET_KEY`.
- **Recommended fix:** Configure a dedicated `QR_SIGNING_SECRET` in production `.env` distinct from `DJANGO_SECRET_KEY`.
- **Fix status:** Documented / Mitigated (`QR_SIGNING_SECRET` supported in `.env.example` and `settings.py`).

### 11. Replay Attack Prevention
- **Severity:** Info / Verified
- **Affected file(s):** `backend/apps/qrpasses/services.py`, `backend/apps/qrpasses/views.py`
- **Problem:** Verification uses `select_for_update()` inside `@transaction.atomic`, rejects expired tokens, rejects tampered signatures, marks `is_used=True` upon check-in, blocks duplicate check-in, blocks check-out before check-in, and blocks reuse after check-out.
- **Recommended fix:** None required.
- **Fix status:** Verified (No vulnerability found).

### 12. File Upload Security
- **Severity:** High
- **Affected file(s):** `backend/apps/visitors/serializers.py`, `backend/apps/visitors/photo_services.py`
- **Problem:** `_validate_photo_upload` only validated file size (`<= 5 MB`) and filename extension (`.jpg`, `.jpeg`, `.png`, `.webp`), allowing non-image payloads (such as HTML/script files renamed to `.png`) to pass validation.
- **Recommended fix:** Inspect file bytes with Pillow (`Image.open(...).verify()`) and enforce `img.format in {"JPEG", "PNG", "WEBP"}` in addition to extension, size, UUID filename storage outside `frontend/`, and path-traversal checks.
- **Fix status:** **Fixed** in `backend/apps/visitors/serializers.py` (`_validate_photo_upload`).

### 13. CORS Configuration
- **Severity:** Low
- **Affected file(s):** `backend/config/settings.py`, `.env.example`
- **Problem:** `CORS_ALLOWED_ORIGINS` restricts origins explicitly (default `http://localhost:5173`, no wildcard `*`). `CORS_ALLOW_CREDENTIALS` is `True`.
- **Recommended fix:** Ensure `CORS_ALLOWED_ORIGINS` contains only trusted production frontend origins and consider disabling `CORS_ALLOW_CREDENTIALS` if cookies are never used cross-origin.
- **Fix status:** Verified / Low-risk operational note.

### 14. CSRF Protection
- **Severity:** High (Production Configuration)
- **Affected file(s):** `backend/config/settings.py`
- **Problem:** `CsrfViewMiddleware` is enabled for session/admin routes and API endpoints use stateless `Authorization: Bearer` JWT auth (exempt from CSRF cookie ambient authority), but `CSRF_COOKIE_SECURE` and `CSRF_COOKIE_HTTPONLY` were not enabled when `DEBUG=False`.
- **Recommended fix:** Enable `CSRF_COOKIE_SECURE = True`, `CSRF_COOKIE_HTTPONLY = True`, and `SESSION_COOKIE_SECURE = True` whenever `DEBUG=False`.
- **Fix status:** **Fixed** in `backend/config/settings.py`.

### 15. XSS Protection
- **Severity:** Info / Verified
- **Affected file(s):** `frontend/src/**`, `backend/config/settings.py`, `backend/apps/reports/services.py`
- **Problem:** Frontend uses React's automatic JSX escaping with zero instances of `dangerouslySetInnerHTML`, `innerHTML`, or `eval`. Backend sets `SECURE_CONTENT_TYPE_NOSNIFF = True` and `X_FRAME_OPTIONS = "DENY"`, and CSV exports neutralize formula-injection prefixes (`=`, `+`, `-`, `@`).
- **Recommended fix:** Add a Content-Security-Policy (CSP) header at the production reverse proxy (Nginx/Cloudflare).
- **Fix status:** **Fixed / Hardened** (`SECURE_CONTENT_TYPE_NOSNIFF` and `X_FRAME_OPTIONS` added in `backend/config/settings.py`).

### 16. SQL Injection Protection
- **Severity:** Info / Verified
- **Affected file(s):** `backend/apps/**/*.py`
- **Problem:** All database queries use Django ORM parameterized queries; static scan confirmed zero `.raw()`, `.extra()`, or raw `cursor.execute()` SQL interpolation.
- **Recommended fix:** None required.
- **Fix status:** Verified (No vulnerability found).

### 17. Rate Limiting
- **Severity:** High
- **Affected file(s):** `backend/apps/accounts/throttles.py`, `backend/config/settings.py`, `backend/apps/ai_services/views.py`, `backend/apps/visitors/views.py`, `backend/apps/consents/views.py`
- **Problem:** `LoginView` had `LoginRateThrottle` (`5/minute`), while public `AllowAny` endpoints (`POST /api/ai/extract-visitor-details/`, `POST /api/visitors/register/`, `POST /api/consents/`, `GET /api/consents/{id}/`, `POST /api/consents/{id}/withdraw/`, `POST /api/data-requests/`) had no throttling, exposing Gemini API quota and DB writes to abuse.
- **Recommended fix:** Add `AIExtractRateThrottle` (`20/minute`) and `KioskRateThrottle` (`30/minute`) to public endpoints.
- **Fix status:** **Fixed** in `backend/apps/accounts/throttles.py`, `backend/config/settings.py`, `backend/apps/ai_services/views.py`, `backend/apps/visitors/views.py`, and `backend/apps/consents/views.py`.

### 18. Password Security
- **Severity:** Info / Verified
- **Affected file(s):** `backend/config/settings.py`, `backend/apps/accounts/serializers.py`, `backend/apps/accounts/models.py`
- **Problem:** Passwords use Django's PBKDF2 hashing and full `AUTH_PASSWORD_VALIDATORS` (`UserAttributeSimilarityValidator`, `MinimumLengthValidator`, `CommonPasswordValidator`, `NumericPasswordValidator`), and are never returned by serializers or logged.
- **Recommended fix:** None required.
- **Fix status:** Verified (No vulnerability found).

### 19. Audit Log Integrity
- **Severity:** High
- **Affected file(s):** `backend/apps/auditlogs/models.py`
- **Problem:** `AuditLog.save()` prevented updates on existing instances, but `AuditLog.delete()` and `AuditLog.objects.filter(...).update()` / `.delete()` were not blocked, and `FORBIDDEN_METADATA_KEYS` only checked top-level dictionary keys rather than nested metadata objects.
- **Recommended fix:** Override `delete()` and attach `ImmutableAuditLogManager` / `ImmutableAuditLogQuerySet` blocking `.update()` and `.delete()`, and recursively scan nested metadata for sensitive keys (`password`, `secret`, `api_key`, `secure_token`, `access_token`, `refresh_token`, `authorization`, `private_key`).
- **Fix status:** **Fixed** in `backend/apps/auditlogs/models.py`.

### 20. Data Retention
- **Severity:** Info / Verified
- **Affected file(s):** `backend/config/settings.py`, `backend/apps/visitors/photo_services.py`, `backend/apps/visitors/management/commands/purge_expired_photos.py`
- **Problem:** Configurable `PHOTO_RETENTION_DAYS` (default `30` days) automatically rejects/purges expired photos on access and via `python manage.py purge_expired_photos`.
- **Recommended fix:** Schedule `purge_expired_photos` via cron/systemd timer in production.
- **Fix status:** Verified (Automated purge command ready).

### 21. Data Deletion
- **Severity:** Info / Verified
- **Affected file(s):** `backend/apps/consents/services.py`, `backend/apps/visitors/photo_services.py`, `backend/apps/visitors/views.py`
- **Problem:** Guests can submit `DELETION` requests and withdraw consent; resolving deletion requests anonymizes PII (`status = ANONYMIZED`), clears photos, and marks active consents withdrawn with audit logging. Direct photo deletion (`DELETE /api/visitors/{id}/photo/`) removes files from protected `MEDIA_ROOT`.
- **Recommended fix:** None required.
- **Fix status:** Verified (No vulnerability found).

### 22. Error Message Leakage
- **Severity:** Medium
- **Affected file(s):** `frontend/src/components/kiosk/ErrorScreen.jsx`, `frontend/src/components/voice/VoiceAssistant.jsx`, `backend/apps/ai_services/gemini_service.py`
- **Problem:** `GuestKiosk` hides all raw errors via `ErrorScreen`, and Gemini errors map to `SAFE_UNAVAILABLE_MESSAGE`. In `VoiceAssistant.jsx`, `Object.values(error?.response?.data || {})` could surface unexpected backend payload shapes on 5xx errors.
- **Recommended fix:** Only display `error.response.data.detail` for explicit 4xx validation messages and fall back to a generic non-technical message for 5xx/network errors.
- **Fix status:** **Fixed** in `frontend/src/components/voice/VoiceAssistant.jsx`.

### 23. Production Debug Settings
- **Severity:** High
- **Affected file(s):** `backend/config/settings.py`
- **Problem:** `DEBUG` defaults safely to `False` and requires `DJANGO_SECRET_KEY`, but production hardening (`SECURE_HSTS_SECONDS`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SECURE_REFERRER_POLICY`, disabling DRF `BrowsableAPIRenderer`) was missing when `DEBUG=False`.
- **Recommended fix:** Apply production security headers/cookie flags and restrict `DEFAULT_RENDERER_CLASSES` to `JSONRenderer` when `DEBUG=False`.
- **Fix status:** **Fixed** in `backend/config/settings.py`.

### 24. Environment Variable Usage
- **Severity:** Info / Verified
- **Affected file(s):** `.env.example`, `.gitignore`, `backend/config/settings.py`, `raspberry_pi/config.py`, `docker-compose.yml`
- **Problem:** Secrets (`DJANGO_SECRET_KEY`, `JWT_SIGNING_KEY`, `QR_SIGNING_SECRET`, `GEMINI_API_KEY`, DB passwords, Raspberry Pi credentials) are loaded strictly from environment variables and `.env` is excluded via `.gitignore`.
- **Recommended fix:** Ensure `.env` on hosts/containers uses `chmod 600` and strong random secrets before deployment.
- **Fix status:** Verified (No vulnerability found).

### 25. Raspberry Pi Credential Security
- **Severity:** Low
- **Affected file(s):** `raspberry_pi/config.py`, `raspberry_pi/api_client.py`, `raspberry_pi/camera_capture.py`, `raspberry_pi/qr_scanner.py`
- **Problem:** Credentials are loaded strictly from env vars (`GUESTRA_PI_USERNAME`, `GUESTRA_PI_PASSWORD`), JWT tokens are kept solely in memory, photos are never stored to Pi disk, and logs omit PII, passwords, and tokens.
- **Recommended fix:** Require `https://` in `GUESTRA_BACKEND_URL` in production and store Pi `.env` with `0600` file permissions under a dedicated non-privileged `SECURITY_STAFF` service account.
- **Fix status:** Verified / Operational guidance documented.
