# GUESTRA 2-Minute Live Demo Checklist

Use `docs/sample-demo-data.json` for pre-verified scripts and payloads during the demonstration.

## Pre-Demo Verification (Before Clock Starts)
- [ ] Backend running at `http://localhost:8000` (`GET /api/v1/health/` returns `{"status": "ok", "database": "ok"}`).
- [ ] Frontend running at `http://localhost:5173` (Kiosk at `/`, Privacy at `/privacy`, Staff Portal at `/admin/login`).
- [ ] Demo users seeded (`ADMIN`, `SECURITY_STAFF`, `LAB_STAFF`, `AUDITOR`) and `.env` populated (`GEMINI_API_KEY`, `QR_SIGNING_SECRET`, `PHOTO_RETENTION_DAYS=30`).
- [ ] (Optional) Raspberry Pi client terminal ready in mock mode:
  `python -m raspberry_pi.qr_scanner --mock --mode check_in`

---

## Timed 2-Minute Demo Script

| Time | Stage | Action & Talking Point |
| :--- | :--- | :--- |
| **0:00 – 0:20** | **Kiosk Welcome & Bilingual Toggle** | Open `/`. Point out `"Complete in under 2 minutes"` and the pre-collection privacy notice. Toggle `தமிழ்` ↔ `English`. Click **Begin Guest Check-In** → **Voice Assistant** (or **Touch Form** if demoing without mic). |
| **0:20 – 0:45** | **Voice / Extraction & Missing Contact Guard** | Provide Name, Organization, Host, and Purpose. Show Gemini extracting fields (`GEMINI_EXTRACTED`) and refusing to guess missing phone/email until provided. |
| **0:45 – 1:05** | **Review & Separate Unchecked Consents** | On `DetailsReviewScreen`, show transparent source badges (`AI Suggested`), edit a field, and continue to `ConsentScreen`. Highlight 3 separate unchecked checkboxes (Data required, Voice, Photo optional). Submit → show `RegistrationSuccessScreen` (Reference ID, `PENDING` status, instructions, support contact). |
| **1:05 – 1:25** | **Admin Approval & Signed QR Pass** | Log in at `/admin/login` as `ADMIN`. Open **Admin Workflow → Pending Visitor List → Visitor Detail**. Point out consent verification + Gemini field provenance, check confirmation box, click **Confirm Final Approval & Generate QR**, and copy the signed `v1...` token. |
| **1:25 – 1:45** | **Security QR Scan, Check-In & Check-Out** | Switch to `SECURITY_STAFF` (or `Gate Scanner` tab / Raspberry Pi `--mock`). Scan the token → **Confirm Check-In** (`APPROVED → CHECKED_IN`) → **Confirm Check-Out** (`CHECKED_IN → CHECKED_OUT`). Attempt re-scan to prove replay protection. |
| **1:45 – 2:00** | **Staff Dashboard, Reports & Audit Log** | Show `Staff Dashboard` (server-side filters & pagination), `Reports & Exports` (dated CSV/PDF export without contact PII), and log in as `AUDITOR` to inspect the immutable `Audit Logs` (read-only). |
