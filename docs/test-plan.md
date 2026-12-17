# GUESTRA Complete End-to-End Test Plan

This test plan defines verification across the **19-step GUESTRA lifecycle**, all **10 test categories**, and **5 fail-safe degradation scenarios**.

---

## 1. Test Execution Commands

```powershell
# Backend (Django + DRF, SQLite test runner)
cd backend
$env:DJANGO_DEBUG="True"
$env:DJANGO_USE_SQLITE="True"
.venv\Scripts\python.exe manage.py check
.venv\Scripts\python.exe manage.py test

# Frontend (Vitest + React Testing Library + Vite production build)
cd frontend
npm test
npm run build

# Raspberry Pi Entrance Client (Python unittest)
cd ..
backend\.venv\Scripts\python.exe -m unittest discover -s raspberry_pi/tests -v
```

---

## 2. 19-Step End-to-End Flow Verification

| Step | Action | Expected System Behavior | Automated Verification |
| :--- | :--- | :--- | :--- |
| 1 | Guest opens welcome screen | Displays iGrid Lab branding, `"Complete in under 2 minutes"`, and privacy notice before collection | `GuestKiosk.test.jsx`, `EndToEndAndResponsive.test.jsx` |
| 2 | Guest selects Tamil or English | UI labels, spoken prompts, and captions switch seamlessly between `en` and `ta` | `GuestKiosk.test.jsx`, `VoiceAssistant.test.jsx` |
| 3 | Guest chooses voice or manual registration | `RegistrationModeScreen` routes cleanly to `VoiceRegistrationScreen` or `ManualRegistrationScreen` | `GuestKiosk.test.jsx` |
| 4 | Guest provides name, organization, host, purpose | Collected 1 question at a time in voice mode or via touch form | `VoiceAssistant.test.jsx`, `GuestKiosk.test.jsx` |
| 5 | Gemini extracts structured fields | `POST /api/ai/extract-visitor-details/` returns structured fields + `field_sources` without guessing | `ai_services/tests.py`, `test_e2e_flow.py` |
| 6 | Missing phone or email is requested | Skipping both phone and email is blocked; `missing_fields` includes `phone_or_email` | `VoiceAssistant.test.jsx`, `test_e2e_flow.py` |
| 7 | Guest reviews and confirms details | `DetailsReviewScreen` shows all extracted/typed fields with source badges and inline editing | `GuestKiosk.test.jsx`, `EndToEndAndResponsive.test.jsx` |
| 8 | Guest gives data-processing consent | Registration blocked until `data_processing_consent=True`; checkbox unchecked by default | `visitors/tests.py`, `consents/tests.py`, `GuestKiosk.test.jsx` |
| 9 | Guest gives or refuses voice consent | Voice data blocked if refused; guest can fall back to typed-only submission | `VoiceAssistant.test.jsx`, `visitors/tests.py` |
| 10 | Guest gives or refuses photo consent | Separate unchecked checkbox; camera remains disabled when `photo_consent=False` | `PhotoConsentCapture.test.jsx`, `visitors/tests.py` |
| 11 | Visitor and visit records created | `Visitor`, `Consent`, `PENDING` `Visit`, and `VISITOR_REGISTERED` `AuditLog` created atomically | `visitors/tests.py`, `test_e2e_flow.py` |
| 12 | Admin approves the visit | `POST /api/admin/visitors/{id}/approve/` requires `ADMIN` + `confirm: true`; rejects expired/deleted/duplicates | `AdminApprovalWorkflow.test.jsx`, `test_e2e_flow.py` |
| 13 | QR pass is generated | Signed HMAC token (`v1.<id>.<nonce>.<hmac>`, zero PII) created only after approval | `qrpasses/tests.py`, `test_e2e_flow.py` |
| 14 | Security scans the QR code | `POST /api/security/scan-qr/` validates signature, expiry, and unused state on backend | `SecurityGateWorkflow.test.jsx`, `test_e2e_flow.py` |
| 15 | Guest is checked in | `POST /api/security/check-in/` transitions `APPROVED → CHECKED_IN`, marks QR pass used | `qrpasses/tests.py`, `test_e2e_flow.py` |
| 16 | Guest is checked out | `POST /api/security/check-out/` transitions `CHECKED_IN → CHECKED_OUT`, blocks reuse | `qrpasses/tests.py`, `test_e2e_flow.py` |
| 17 | Staff searches visitor history | `GET /api/staff/dashboard/visits/` & `visitors/{id}/history/` filter/paginate server-side with PII hidden by role | `StaffDashboard.test.jsx`, `visits/tests.py` |
| 18 | Admin exports a report | `GET /api/reports/export/csv/` & `/pdf/` export dated non-PII files and log `REPORT_EXPORTED` | `ReportsPanel.test.jsx`, `reports/tests.py` |
| 19 | Auditor reviews the audit log | `AUDITOR` reads `GET /api/v1/auditlogs/` (read-only) confirming full lifecycle trail | `auditlogs/tests.py`, `AdminPortal.test.jsx`, `test_e2e_flow.py` |

---

## 3. Test Coverage Matrix by Category

1. **Unit Tests:** Django models (`accounts`, `visitors`, `visits`, `consents`, `qrpasses`, `auditlogs`), prompt sanitization (`ai_services`), Raspberry Pi config/LED/in-memory camera (`raspberry_pi/tests/test_raspberry_pi_client.py`).
2. **API Tests:** Auth (`accounts/tests.py`), Registration/Photos (`visitors/tests.py`), Consents & Data Requests (`consents/tests.py`), Visits & Staff Dashboard (`visits/tests.py`), QR & Security (`qrpasses/tests.py`), Reports (`reports/tests.py`), Audit Logs (`auditlogs/tests.py`).
3. **Permission Tests:** RBAC verification across `ADMIN`, `SECURITY_STAFF`, `LAB_STAFF`, `AUDITOR`, and unauthenticated callers on all protected routes (including `AUDITOR` read-only enforcement and `SECURITY_STAFF` approved-visit scoping).
4. **Consent Tests:** Unchecked-by-default UI controls, separate checkboxes, mandatory data consent gate, voice consent gate, consent history, partial/full withdrawal, and data deletion anonymization (`consents/tests.py`, `PrivacyPortal.test.jsx`).
5. **Gemini Mock Tests:** Mocked `GeminiService._execute_with_retry` & provider schema/no-hallucination tests (`ai_services/tests.py`), plus prompt-injection delimiter escaping.
6. **Voice Fallback Tests:** Browser microphone permission denial, `SpeechRecognition` unsupported notice, unclear speech repeat, and manual form switch (`VoiceAssistant.test.jsx`).
7. **QR Security Tests:** Valid, invalid, expired, tampered signature, duplicate check-in, check-out before check-in, reused after check-out, zero PII in token, and unauthorized security access (`qrpasses/tests.py`, `SecurityGateWorkflow.test.jsx`, `test_raspberry_pi_client.py`).
8. **Photo Consent Tests:** Camera disabled when `photo_consent=False`, `403` on backend upload/view without consent, PIL magic-byte verification, retention purge (`PHOTO_RETENTION_DAYS`), deletion, and Raspberry Pi no-disk-storage check (`visitors/tests.py`, `PhotoConsentCapture.test.jsx`, `test_raspberry_pi_client.py`).
9. **End-to-End Tests:** Full 19-step backend test (`backend/apps/visits/test_e2e_flow.py`) and frontend E2E tests (`GuestKiosk.test.jsx`, `EndToEndAndResponsive.test.jsx`).
10. **Mobile/Tablet UI Tests:** Viewport tests at `375px` (mobile) and `768px` (tablet) verifying responsive grids, touch-friendly controls, and hardware fallback notices (`EndToEndAndResponsive.test.jsx`).

---

## 4. Fail-Safe Degradation Matrix

| Dependency Unavailable | Expected Safe Failure Behavior | Verified By |
| :--- | :--- | :--- |
| **Google Gemini API** | Backend returns `200` with `fallback_used=True` and non-technical message; frontend keeps typed inputs intact so registration completes manually. | `ai_services/tests.py`, `test_e2e_flow.py`, `EndToEndAndResponsive.test.jsx` |
| **Microphone / Speech API** | `VoiceAssistant` catches `not-allowed` / unsupported browser, shows friendly banner, allows typing per step or switching to `ManualRegistrationScreen`. | `VoiceAssistant.test.jsx` |
| **Camera (`getUserMedia` / Webcam)** | Frontend `CameraCapture` shows manual `.jpg/.png/.webp` upload fallback and `Skip Photo Capture`; Raspberry Pi logs error without crashing check-in. | `PhotoConsentCapture.test.jsx`, `EndToEndAndResponsive.test.jsx`, `test_raspberry_pi_client.py` |
| **Database** | `/api/v1/health/` returns `503` `{"status": "degraded", "database": "unavailable"}`; DRF `safe_exception_handler` returns `503` JSON with zero SQL or traceback leakage. | `test_e2e_flow.py` (`FailSafeDegradationTests`) |
| **QR Scanner Hardware** | Frontend `QRScanner` provides keyboard-wedge/manual token entry; Raspberry Pi client supports `--mock` mode and stdin token entry. | `EndToEndAndResponsive.test.jsx`, `SecurityGateWorkflow.test.jsx`, `test_raspberry_pi_client.py` |
