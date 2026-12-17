"""Backend end-to-end 19-step lifecycle test and fail-safe degradation tests."""

from unittest.mock import patch

from django.db import OperationalError
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.auditlogs.models import AuditLog
from apps.consents.models import Consent
from apps.qrpasses.models import QRPass
from apps.visitors.models import Visitor
from apps.visits.models import Visit


class EndToEndLifecycleTests(TestCase):
    """Exercises Steps 4-19 of the GUESTRA end-to-end visitor lifecycle across all roles."""

    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="e2e_admin",
            email="e2e_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="e2e_security",
            email="e2e_security@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.lab_staff = User.objects.create_user(
            username="e2e_lab",
            email="e2e_lab@example.test",
            password="StrongPass!123",
            role=User.Role.LAB_STAFF,
        )
        self.auditor = User.objects.create_user(
            username="e2e_auditor",
            email="e2e_auditor@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )

    @patch("apps.ai_services.gemini_service.GeminiService._execute_with_retry")
    def test_complete_19_step_guest_to_auditor_flow(self, mock_gemini_exec):
        # Steps 4-6: Guest provides name, org, host, purpose; Gemini extracts fields and flags missing contact
        mock_gemini_exec.return_value = {
            "full_name": "Kavitha Rajan",
            "organization": "Anna University",
            "host_name": "Dr. Anand",
            "visit_purpose": "Microgrid inverter calibration",
            "phone": None,
            "email": None,
            "follow_up_notes": None,
        }
        extract_resp = self.client.post(
            "/api/ai/extract-visitor-details/",
            {
                "text": "I am Kavitha Rajan from Anna University meeting Dr. Anand for microgrid inverter calibration.",
                "language": "en",
            },
            format="json",
        )
        self.assertEqual(extract_resp.status_code, status.HTTP_200_OK)
        self.assertIn("phone_or_email", extract_resp.data["missing_fields"])
        self.assertTrue(extract_resp.data["needs_confirmation"])

        # Steps 7-11: Guest supplies missing email, confirms details, grants data/voice consents, refuses photo consent
        mapped_sources = {
            k: v for k, v in extract_resp.data["field_sources"].items() if k != "visit_purpose"
        }
        mapped_sources["purpose"] = "GEMINI_EXTRACTED"
        mapped_sources["email"] = "GUEST_TYPED"
        reg_resp = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": extract_resp.data["full_name"],
                "organization": extract_resp.data["organization"],
                "host_name": extract_resp.data["host_name"],
                "purpose": extract_resp.data["visit_purpose"],
                "purpose_category": Visit.PurposeCategory.RESEARCH_COLLABORATION,
                "email": "kavitha@example.test",
                "profile_source": "GEMINI_EXTRACTED",
                "field_sources": mapped_sources,
                "data_processing_consent": True,
                "voice_processing_consent": True,
                "voice_data_processed": True,
                "photo_consent": False,
                "consent_text_version": "v1.0-en",
            },
            format="json",
        )
        self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)
        visitor_id = reg_resp.data["visitor"]["id"]
        visit_id = reg_resp.data["visit"]["id"]
        self.assertEqual(reg_resp.data["visit"]["status"], Visit.Status.PENDING)
        self.assertTrue(Visitor.objects.filter(id=visitor_id).exists())
        self.assertTrue(Consent.objects.filter(visitor_id=visitor_id).exists())

        # Steps 12-13: Admin approves the visit and QR pass is generated
        self.client.force_authenticate(user=self.admin)
        approve_resp = self.client.post(
            f"/api/admin/visitors/{visitor_id}/approve/",
            {"confirm": True, "issue_qr": True},
            format="json",
        )
        self.assertEqual(approve_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(approve_resp.data["visit"]["status"], Visit.Status.APPROVED)
        qr_token = approve_resp.data["issued_qr_pass"]["secure_token"]
        self.assertTrue(qr_token.startswith("v1."))
        self.assertEqual(QRPass.objects.filter(visit_id=visit_id).count(), 1)

        # Steps 14-15: Security scans the QR code and checks in the guest
        self.client.force_authenticate(user=self.security)
        scan_resp = self.client.post(
            "/api/security/scan-qr/",
            {"token": qr_token},
            format="json",
        )
        self.assertEqual(scan_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(scan_resp.data["valid"])
        self.assertFalse(scan_resp.data["photo_consent"])

        checkin_resp = self.client.post(
            "/api/security/check-in/",
            {"token": qr_token},
            format="json",
        )
        self.assertEqual(checkin_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(checkin_resp.data["visit_status"], Visit.Status.CHECKED_IN)

        # Step 16: Security checks out the guest
        checkout_resp = self.client.post(
            "/api/security/check-out/",
            {"visit_id": visit_id, "follow_up_notes": "Visitor badge returned"},
            format="json",
        )
        self.assertEqual(checkout_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(checkout_resp.data["visit_status"], Visit.Status.CHECKED_OUT)

        # Step 17: Authorized staff searches visitor history (PII hidden from LAB_STAFF)
        self.client.force_authenticate(user=self.lab_staff)
        search_resp = self.client.get("/api/staff/dashboard/visits/?full_name=Kavitha")
        self.assertEqual(search_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(search_resp.data["count"], 1)
        self.assertIsNone(search_resp.data["results"][0]["email"])
        history_resp = self.client.get(f"/api/staff/dashboard/visitors/{visitor_id}/history/")
        self.assertEqual(history_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(history_resp.data["visit_history"][0]["status"], Visit.Status.CHECKED_OUT)

        # Step 18: Admin exports a CSV report
        self.client.force_authenticate(user=self.admin)
        export_resp = self.client.get("/api/reports/export/csv/?report_type=check_in_out")
        self.assertEqual(export_resp.status_code, status.HTTP_200_OK)
        self.assertIn("Kavitha Rajan", export_resp.content.decode("utf-8"))

        # Step 19: Auditor reviews the immutable audit log (read-only)
        self.client.force_authenticate(user=self.auditor)
        audit_resp = self.client.get("/api/v1/auditlogs/")
        self.assertEqual(audit_resp.status_code, status.HTTP_200_OK)
        actions = {row["action"] for row in audit_resp.data["results"]}
        for expected in (
            "VISITOR_REGISTERED",
            "VISIT_APPROVED",
            "QR_PASS_ISSUED",
            "QR_PASS_SCANNED",
            "VISIT_CHECKED_IN",
            "VISIT_CHECKED_OUT",
            "REPORT_EXPORTED",
        ):
            self.assertIn(expected, actions)


class FailSafeDegradationTests(TestCase):
    """Verify safe degradation when Gemini or database is unavailable."""

    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="fs_admin",
            email="fs_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )

    def test_gemini_unavailable_degrades_safely(self):
        from apps.ai_services.gemini_service import GeminiTransientError

        with patch(
            "apps.ai_services.gemini_service.GeminiService._execute_with_retry",
            side_effect=GeminiTransientError("Upstream down"),
        ):
            resp = self.client.post(
                "/api/ai/extract-visitor-details/",
                {"text": "Hello I am Karthik"},
                format="json",
            )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data["fallback_used"])
        self.assertIn("temporarily unavailable", resp.data["detail"].lower())

    def test_database_unavailable_returns_safe_503_without_sql_leak(self):
        with patch("django.db.backends.utils.CursorWrapper.execute", side_effect=OperationalError("pg_hba fatal")):
            health_resp = self.client.get("/api/v1/health/")
        self.assertEqual(health_resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(health_resp.data["database"], "unavailable")
        self.assertNotIn("pg_hba", str(health_resp.data))

        self.client.force_authenticate(user=self.admin)
        with patch("apps.visits.staff_views.Visit.objects.all", side_effect=OperationalError("SELECT * FROM visits failed")):
            dash_resp = self.client.get("/api/staff/dashboard/summary/")
        self.assertEqual(dash_resp.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(dash_resp.data["error_code"], "database_unavailable")
        self.assertNotIn("SELECT", str(dash_resp.data))
