from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase
from django.utils import timezone

from apps.visitors.models import Visitor

from .models import Consent, DataRequest


class ConsentAndDataRequestModelTests(TestCase):
    def setUp(self):
        self.visitor = Visitor.objects.create(
            full_name="Privacy Test Guest",
            host_name="Dr. Priya",
            data_processing_consent=True,
        )

    def test_create_valid_consent(self):
        consent = Consent(
            visitor=self.visitor,
            data_processing_consent=True,
            voice_processing_consent=True,
            photo_consent=False,
            consent_text_version="v1.0-en",
            ip_address="127.0.0.1",
        )
        consent.full_clean()
        consent.save()
        self.assertIsNotNone(consent.consent_timestamp)
        self.assertIsNone(consent.withdrawn_at)

    def test_active_consent_requires_data_processing_consent(self):
        consent = Consent(
            visitor=self.visitor,
            data_processing_consent=False,
            consent_text_version="v1.0-ta",
        )
        with self.assertRaises(ValidationError):
            consent.full_clean()

    def test_consent_withdrawal_before_timestamp_rejected(self):
        now = timezone.now()
        consent = Consent(
            visitor=self.visitor,
            data_processing_consent=True,
            consent_text_version="v1.0-en",
            consent_timestamp=now,
            withdrawn_at=now - timedelta(minutes=5),
        )
        with self.assertRaises(ValidationError):
            consent.full_clean()

        with self.assertRaises(IntegrityError):
            consent.save()

    def test_create_and_resolve_data_request(self):
        req = DataRequest.objects.create(
            visitor=self.visitor,
            request_type=DataRequest.RequestType.CORRECTION,
            reason="Typo in organization name.",
        )
        req.full_clean()
        self.assertEqual(req.status, DataRequest.Status.PENDING)

        req.status = DataRequest.Status.COMPLETED
        req.resolved_at = timezone.now() + timedelta(minutes=1)
        req.full_clean()
        req.save()
        self.assertIsNotNone(req.resolved_at)

    def test_completed_request_without_resolved_at_rejected(self):
        req = DataRequest(
            visitor=self.visitor,
            request_type=DataRequest.RequestType.DELETION,
            reason="Please erase my visit details.",
            status=DataRequest.Status.COMPLETED,
        )
        with self.assertRaises(ValidationError):
            req.full_clean()

    def test_resolved_before_created_rejected(self):
        req = DataRequest.objects.create(
            visitor=self.visitor,
            request_type=DataRequest.RequestType.DELETION,
            reason="Erase data",
        )
        req.status = DataRequest.Status.COMPLETED
        req.resolved_at = req.created_at - timedelta(hours=1)
        with self.assertRaises(ValidationError):
            req.full_clean()

        with self.assertRaises(IntegrityError):
            req.save()


class ConsentAndDataRequestAPITests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient
        from apps.accounts.models import User

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="priv_admin",
            email="priv_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.auditor = User.objects.create_user(
            username="priv_auditor",
            email="priv_auditor@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )
        self.security = User.objects.create_user(
            username="priv_security",
            email="priv_security@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.visitor = Visitor.objects.create(
            full_name="Meera Sundar",
            email="meera@example.test",
            phone="+91-98765-11122",
            organization="Grid Corp",
            host_name="Dr. Priya",
            photo_consent=True,
            photo_path="visitor_photos/sample.jpg",
            data_processing_consent=True,
        )

    def test_consent_creation_validation_and_history(self):
        from apps.auditlogs.models import AuditLog

        # Mandatory data consent blocked when false
        no_data = self.client.post(
            "/api/consents/",
            {
                "visitor_id": str(self.visitor.id),
                "data_processing_consent": False,
                "consent_text_version": "v1.0-en",
            },
            format="json",
        )
        self.assertEqual(no_data.status_code, 400)

        # Voice recording blocked without voice consent
        no_voice = self.client.post(
            "/api/consents/",
            {
                "visitor_id": str(self.visitor.id),
                "data_processing_consent": True,
                "voice_processing_consent": False,
                "voice_recording_requested": True,
            },
            format="json",
        )
        self.assertEqual(no_voice.status_code, 400)

        # Photo capture blocked when photo consent is false
        no_photo = self.client.post(
            "/api/consents/",
            {
                "visitor_id": str(self.visitor.id),
                "data_processing_consent": True,
                "photo_consent": False,
                "photo_capture_requested": True,
            },
            format="json",
        )
        self.assertEqual(no_photo.status_code, 400)

        # Valid consent creation stores version, timestamp, IP, and audit log
        ok_resp = self.client.post(
            "/api/consents/",
            {
                "visitor_id": str(self.visitor.id),
                "data_processing_consent": True,
                "voice_processing_consent": True,
                "photo_consent": True,
                "consent_text_version": "v1.1-en",
            },
            format="json",
            REMOTE_ADDR="192.168.10.25",
        )
        self.assertEqual(ok_resp.status_code, 201)
        self.assertEqual(ok_resp.data["consent_text_version"], "v1.1-en")
        self.assertTrue(ok_resp.data["is_active"])

        # Unauthenticated history hides ip_address; authenticated staff sees it
        guest_hist = self.client.get(f"/api/consents/{self.visitor.id}/")
        self.assertEqual(guest_hist.status_code, 200)
        self.assertEqual(len(guest_hist.data["history"]), 1)
        self.assertNotIn("ip_address", guest_hist.data["history"][0])

        self.client.force_authenticate(user=self.auditor)
        staff_hist = self.client.get(f"/api/consents/{self.visitor.id}/")
        self.assertEqual(staff_hist.status_code, 200)
        self.assertEqual(staff_hist.data["history"][0]["ip_address"], "192.168.10.25")
        self.assertTrue(
            AuditLog.objects.filter(action="CONSENT_RECORDED", entity_type="Consent").exists()
        )

    def test_partial_and_full_consent_withdrawal_and_audit(self):
        from apps.auditlogs.models import AuditLog

        self.client.post(
            "/api/consents/",
            {
                "visitor_id": str(self.visitor.id),
                "data_processing_consent": True,
                "voice_processing_consent": True,
                "photo_consent": True,
                "consent_text_version": "v1.0-en",
            },
            format="json",
        )

        # Withdraw photo consent only: clears photo_path and creates new history row
        photo_withdraw = self.client.post(
            f"/api/consents/{self.visitor.id}/withdraw/",
            {"consent_types": ["photo"], "reason": "Prefer no photo"},
            format="json",
        )
        self.assertEqual(photo_withdraw.status_code, 200)
        self.visitor.refresh_from_db()
        self.assertFalse(self.visitor.photo_consent)
        self.assertEqual(self.visitor.photo_path, "")
        self.assertTrue(photo_withdraw.data["active_consent"]["data_processing_consent"])
        self.assertFalse(photo_withdraw.data["active_consent"]["photo_consent"])

        # Withdraw data_processing consent: marks PENDING_DELETION and leaves no active consent
        data_withdraw = self.client.post(
            f"/api/consents/{self.visitor.id}/withdraw/",
            {"consent_types": ["data_processing"], "reason": "Remove my data"},
            format="json",
        )
        self.assertEqual(data_withdraw.status_code, 200)
        self.assertIsNone(data_withdraw.data["active_consent"])
        self.visitor.refresh_from_db()
        self.assertEqual(self.visitor.status, Visitor.Status.PENDING_DELETION)
        self.assertEqual(
            AuditLog.objects.filter(action="CONSENT_WITHDRAWN", entity_id=str(self.visitor.id)).count(),
            2,
        )

    def test_data_requests_creation_listing_rbac_and_deletion_anonymization(self):
        from apps.auditlogs.models import AuditLog

        # Guest creates correction and deletion requests
        corr_resp = self.client.post(
            "/api/data-requests/",
            {
                "visitor_id": str(self.visitor.id),
                "request_type": "CORRECTION",
                "reason": "Correct organization name to Grid Corp India",
            },
            format="json",
        )
        self.assertEqual(corr_resp.status_code, 201)

        del_resp = self.client.post(
            "/api/data-requests/",
            {
                "visitor_id": str(self.visitor.id),
                "request_type": "DELETION",
                "reason": "Please delete my personal record after visit",
            },
            format="json",
        )
        self.assertEqual(del_resp.status_code, 201)
        del_id = del_resp.data["id"]

        # Unauthenticated and security staff cannot list all data requests
        self.assertEqual(self.client.get("/api/data-requests/").status_code, 401)
        self.client.force_authenticate(user=self.security)
        self.assertEqual(self.client.get("/api/data-requests/").status_code, 403)

        # Auditor can read but cannot resolve
        self.client.force_authenticate(user=self.auditor)
        list_resp = self.client.get("/api/data-requests/")
        self.assertEqual(list_resp.status_code, 200)
        self.assertEqual(list_resp.data["count"], 2)
        self.assertEqual(
            self.client.post(
                f"/api/data-requests/{del_id}/resolve/",
                {"status": "COMPLETED"},
                format="json",
            ).status_code,
            403,
        )

        # Admin completes deletion request -> visitor anonymized
        self.client.force_authenticate(user=self.admin)
        resolve_resp = self.client.post(
            f"/api/data-requests/{del_id}/resolve/",
            {"status": "COMPLETED", "resolution_note": "Anonymized per guest request"},
            format="json",
        )
        self.assertEqual(resolve_resp.status_code, 200)
        self.assertEqual(resolve_resp.data["status"], "COMPLETED")

        self.visitor.refresh_from_db()
        self.assertEqual(self.visitor.status, Visitor.Status.ANONYMIZED)
        self.assertEqual(self.visitor.email, "")
        self.assertEqual(self.visitor.phone, "")
        self.assertFalse(self.visitor.data_processing_consent)
        self.assertTrue(AuditLog.objects.filter(action="VISITOR_ANONYMIZED").exists())
