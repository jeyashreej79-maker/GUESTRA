from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase
from django.utils import timezone

from apps.visitors.models import Visitor
from apps.visits.models import Visit

from .models import QRPass


class QRPassModelTests(TestCase):
    def setUp(self):
        self.visitor = Visitor.objects.create(
            full_name="QR Guest",
            host_name="Dr. Kumar",
            data_processing_consent=True,
        )
        self.other_visitor = Visitor.objects.create(
            full_name="Other Guest",
            host_name="Dr. Kumar",
            data_processing_consent=True,
        )
        self.visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Equipment calibration",
            status=Visit.Status.APPROVED,
        )

    def test_create_valid_qr_pass_and_token_hidden_in_str(self):
        now = timezone.now()
        token_value = "opaque-signed-token-sample-001"
        qr_pass = QRPass(
            visitor=self.visitor,
            visit=self.visit,
            secure_token=token_value,
            issued_at=now,
            expires_at=now + timedelta(hours=8),
        )
        qr_pass.full_clean()
        qr_pass.save()

        self.assertFalse(qr_pass.is_used)
        self.assertNotIn(token_value, str(qr_pass))

    def test_duplicate_secure_token_rejected(self):
        now = timezone.now()
        QRPass.objects.create(
            visitor=self.visitor,
            visit=self.visit,
            secure_token="unique-token-xyz",
            issued_at=now,
            expires_at=now + timedelta(hours=4),
        )
        with self.assertRaises(IntegrityError):
            QRPass.objects.create(
                visitor=self.visitor,
                visit=self.visit,
                secure_token="unique-token-xyz",
                issued_at=now,
                expires_at=now + timedelta(hours=4),
            )

    def test_expiry_not_after_issued_rejected(self):
        now = timezone.now()
        qr_pass = QRPass(
            visitor=self.visitor,
            visit=self.visit,
            secure_token="expired-before-issue",
            issued_at=now,
            expires_at=now,
        )
        with self.assertRaises(ValidationError):
            qr_pass.full_clean()

        with self.assertRaises(IntegrityError):
            qr_pass.save()

    def test_mismatched_visitor_and_visit_rejected(self):
        now = timezone.now()
        qr_pass = QRPass(
            visitor=self.other_visitor,
            visit=self.visit,
            secure_token="mismatched-visitor-token",
            issued_at=now,
            expires_at=now + timedelta(hours=4),
        )
        with self.assertRaises(ValidationError):
            qr_pass.full_clean()


class QRPassAPITests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient
        from apps.accounts.models import User

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="qr_admin",
            email="qr_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="qr_security",
            email="qr_security@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.auditor = User.objects.create_user(
            username="qr_auditor",
            email="qr_auditor@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )
        self.visitor = Visitor.objects.create(
            full_name="QR API Guest",
            email="qrguest@example.test",
            host_name="Dr. Kumar",
            data_processing_consent=True,
        )
        self.approved_visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Relay testing",
            status=Visit.Status.APPROVED,
        )
        self.pending_visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Unapproved visit",
            status=Visit.Status.PENDING,
        )

    def test_issue_verify_and_single_use_checkin(self):
        self.client.force_authenticate(user=self.admin)
        bad_issue = self.client.post(
            "/api/v1/qrpasses/issue/",
            {"visit_id": str(self.pending_visit.id)},
            format="json",
        )
        self.assertEqual(bad_issue.status_code, 400)

        issue_resp = self.client.post(
            "/api/v1/qrpasses/issue/",
            {"visit_id": str(self.approved_visit.id), "expires_hours": 6},
            format="json",
        )
        self.assertEqual(issue_resp.status_code, 201)
        token = issue_resp.data["secure_token"]

        # List endpoint masks raw secure_token.
        list_resp = self.client.get("/api/v1/qrpasses/")
        self.assertEqual(list_resp.status_code, 200)
        self.assertNotIn("secure_token", list_resp.data[0])

        # Auditor cannot verify/consume QR codes.
        self.client.force_authenticate(user=self.auditor)
        auditor_verify = self.client.post(
            "/api/v1/qrpasses/verify/",
            {"token": token, "consume_checkin": False},
            format="json",
        )
        self.assertEqual(auditor_verify.status_code, 403)

        # Security staff verifies without consuming, then consumes to check in.
        self.client.force_authenticate(user=self.security)
        verify_only = self.client.post(
            "/api/v1/qrpasses/verify/",
            {"token": token, "consume_checkin": False},
            format="json",
        )
        self.assertEqual(verify_only.status_code, 200)
        self.assertTrue(verify_only.data["valid"])
        self.assertFalse(verify_only.data["checked_in"])

        checkin_resp = self.client.post(
            "/api/v1/qrpasses/verify/",
            {"token": token, "consume_checkin": True},
            format="json",
        )
        self.assertEqual(checkin_resp.status_code, 200)
        self.assertTrue(checkin_resp.data["valid"])
        self.assertTrue(checkin_resp.data["checked_in"])

        # Replay of used token is rejected.
        replay_resp = self.client.post(
            "/api/v1/qrpasses/verify/",
            {"token": token, "consume_checkin": True},
            format="json",
        )
        self.assertEqual(replay_resp.status_code, 400)
        self.assertFalse(replay_resp.data["valid"])
        self.assertEqual(replay_resp.data["reason"], "already_used")

    def test_expired_and_tampered_tokens_rejected(self):
        self.client.force_authenticate(user=self.admin)
        issue_resp = self.client.post(
            "/api/v1/qrpasses/issue/",
            {"visit_id": str(self.approved_visit.id)},
            format="json",
        )
        token = issue_resp.data["secure_token"]
        qr_obj = QRPass.objects.get(id=issue_resp.data["id"])

        self.client.force_authenticate(user=self.security)
        tampered = token[:-4] + "XXXX"
        tamper_resp = self.client.post(
            "/api/v1/qrpasses/verify/",
            {"token": tampered},
            format="json",
        )
        self.assertEqual(tamper_resp.status_code, 400)
        self.assertFalse(tamper_resp.data["valid"])

        qr_obj.expires_at = qr_obj.issued_at + timedelta(seconds=1)
        qr_obj.issued_at = qr_obj.issued_at - timedelta(hours=2)
        qr_obj.expires_at = timezone.now() - timedelta(minutes=5)
        qr_obj.save()

        expired_resp = self.client.post(
            "/api/v1/qrpasses/verify/",
            {"token": token},
            format="json",
        )
        self.assertEqual(expired_resp.status_code, 400)
        self.assertEqual(expired_resp.data["reason"], "expired")


class SecurityQRWorkflowTests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient
        from apps.accounts.models import User

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="sec_admin",
            email="sec_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="sec_officer",
            email="sec_officer@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.lab_staff = User.objects.create_user(
            username="sec_lab",
            email="sec_lab@example.test",
            password="StrongPass!123",
            role=User.Role.LAB_STAFF,
        )
        self.auditor = User.objects.create_user(
            username="sec_auditor",
            email="sec_auditor@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )
        self.visitor = Visitor.objects.create(
            full_name="Suresh Balan",
            email="suresh@example.test",
            phone="+91-98765-99900",
            host_name="Dr. Kumar",
            data_processing_consent=True,
        )
        self.approved_visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Substation telemetry review",
            status=Visit.Status.APPROVED,
        )
        self.pending_visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Pending tour",
            status=Visit.Status.PENDING,
        )

    def test_valid_token_generate_download_scan_checkin_checkout_and_audit_logs(self):
        from apps.auditlogs.models import AuditLog

        # Cannot generate QR pass for PENDING visit
        self.client.force_authenticate(user=self.admin)
        pending_gen = self.client.post(
            f"/api/qrpasses/{self.pending_visit.id}/generate/",
            {},
            format="json",
        )
        self.assertEqual(pending_gen.status_code, 400)

        # Generate QR pass for APPROVED visit; verify zero PII inside token
        gen_resp = self.client.post(
            f"/api/qrpasses/{self.approved_visit.id}/generate/",
            {"expires_hours": 10},
            format="json",
        )
        self.assertEqual(gen_resp.status_code, 201)
        token = gen_resp.data["secure_token"]
        self.assertNotIn("Suresh", token)
        self.assertNotIn("suresh@example.test", token)
        self.assertNotIn("98765", token)

        # Download QR pass PDF
        dl_resp = self.client.get(f"/api/qrpasses/{self.approved_visit.id}/download/")
        self.assertEqual(dl_resp.status_code, 200)
        self.assertEqual(dl_resp["Content-Type"], "application/pdf")
        self.assertTrue(dl_resp.content.startswith(b"%PDF"))

        # Check-out before check-in is blocked
        self.client.force_authenticate(user=self.security)
        early_checkout = self.client.post(
            "/api/security/check-out/",
            {"visit_id": str(self.approved_visit.id)},
            format="json",
        )
        self.assertEqual(early_checkout.status_code, 400)

        # Security scans valid QR token
        scan_resp = self.client.post(
            "/api/security/scan-qr/",
            {"token": token},
            format="json",
        )
        self.assertEqual(scan_resp.status_code, 200)
        self.assertTrue(scan_resp.data["valid"])
        self.assertEqual(scan_resp.data["visit_status"], Visit.Status.APPROVED)

        # Security checks in via QR token (APPROVED -> CHECKED_IN)
        checkin_resp = self.client.post(
            "/api/security/check-in/",
            {"token": token},
            format="json",
        )
        self.assertEqual(checkin_resp.status_code, 200)
        self.assertEqual(checkin_resp.data["visit_status"], Visit.Status.CHECKED_IN)

        # Duplicate check-in is blocked
        dup_checkin = self.client.post(
            "/api/security/check-in/",
            {"token": token},
            format="json",
        )
        self.assertEqual(dup_checkin.status_code, 400)

        # Security checks out (CHECKED_IN -> CHECKED_OUT)
        checkout_resp = self.client.post(
            "/api/security/check-out/",
            {"visit_id": str(self.approved_visit.id), "follow_up_notes": "Returned visitor badge"},
            format="json",
        )
        self.assertEqual(checkout_resp.status_code, 200)
        self.assertEqual(checkout_resp.data["visit_status"], Visit.Status.CHECKED_OUT)

        # Reuse after check-out is blocked on scan, check-in, and check-out
        self.assertEqual(
            self.client.post("/api/security/scan-qr/", {"token": token}, format="json").status_code,
            400,
        )
        self.assertEqual(
            self.client.post("/api/security/check-in/", {"token": token}, format="json").status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/security/check-out/",
                {"visit_id": str(self.approved_visit.id)},
                format="json",
            ).status_code,
            400,
        )

        # Audit logs created for generation, scanning, check-in, and check-out without raw token
        for action in ("QR_PASS_ISSUED", "QR_PASS_SCANNED", "VISIT_CHECKED_IN", "VISIT_CHECKED_OUT"):
            logs = AuditLog.objects.filter(action=action)
            self.assertTrue(logs.exists(), f"Expected AuditLog for {action}")
            for entry in logs:
                self.assertNotIn(token, str(entry.metadata))

    def test_invalid_tampered_expired_and_unauthorized_access(self):
        self.client.force_authenticate(user=self.admin)
        gen_resp = self.client.post(
            f"/api/qrpasses/{self.approved_visit.id}/generate/",
            {},
            format="json",
        )
        token = gen_resp.data["secure_token"]
        qr_obj = QRPass.objects.get(id=gen_resp.data["id"])

        # Unauthorized security access
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.post("/api/security/scan-qr/", {"token": token}, format="json").status_code,
            401,
        )
        for unauth_user in (self.lab_staff, self.auditor):
            self.client.force_authenticate(user=unauth_user)
            self.assertEqual(
                self.client.post("/api/security/scan-qr/", {"token": token}, format="json").status_code,
                403,
            )
            self.assertEqual(
                self.client.post(
                    "/api/security/check-in/",
                    {"visit_id": str(self.approved_visit.id)},
                    format="json",
                ).status_code,
                403,
            )
            self.assertEqual(
                self.client.post(
                    "/api/security/check-out/",
                    {"visit_id": str(self.approved_visit.id)},
                    format="json",
                ).status_code,
                403,
            )

        # Security staff cannot generate or download passes (admin-only)
        self.client.force_authenticate(user=self.security)
        self.assertEqual(
            self.client.post(
                f"/api/qrpasses/{self.approved_visit.id}/generate/", {}, format="json"
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/qrpasses/{self.approved_visit.id}/download/").status_code,
            403,
        )

        # Invalid token rejected
        invalid_resp = self.client.post(
            "/api/security/scan-qr/",
            {"token": "not-a-valid-token"},
            format="json",
        )
        self.assertEqual(invalid_resp.status_code, 400)
        self.assertEqual(invalid_resp.data["reason"], "malformed_token")

        # Tampered token rejected with invalid_signature
        parts = token.split(".")
        tampered = f"{parts[0]}.{parts[1]}.{parts[2]}.TAMPEREDSIG"
        tamper_resp = self.client.post(
            "/api/security/scan-qr/",
            {"token": tampered},
            format="json",
        )
        self.assertEqual(tamper_resp.status_code, 400)
        self.assertEqual(tamper_resp.data["reason"], "invalid_signature")

        # Expired token rejected
        qr_obj.issued_at = timezone.now() - timedelta(hours=10)
        qr_obj.expires_at = timezone.now() - timedelta(minutes=1)
        qr_obj.save()
        expired_resp = self.client.post(
            "/api/security/scan-qr/",
            {"token": token},
            format="json",
        )
        self.assertEqual(expired_resp.status_code, 400)
        self.assertEqual(expired_resp.data["reason"], "expired")
