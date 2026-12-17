from io import BytesIO
from pathlib import Path
import tempfile

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.auditlogs.models import AuditLog
from apps.consents.models import Consent
from apps.visits.models import Visit

from .models import Visitor


def _make_test_image(filename="photo.png"):
    buf = BytesIO()
    img = Image.new("RGB", (16, 16), color=(10, 120, 200))
    img.save(buf, format="PNG")
    buf.seek(0)
    return SimpleUploadedFile(filename, buf.read(), content_type="image/png")


class VisitorModelTests(TestCase):
    def test_create_consented_visitor_with_photo(self):
        visitor = Visitor(
            full_name="Karthik Subramanian",
            email="KARTHIK@EXAMPLE.TEST",
            phone="+91-90000-00001",
            organization="Test Institute",
            host_name="Dr. Meera",
            profile_source=Visitor.ProfileSource.GEMINI_EXTRACTED,
            photo_path="visitors/test-photo.jpg",
            photo_consent=True,
            data_processing_consent=True,
        )
        visitor.full_clean()
        visitor.save()

        self.assertEqual(visitor.email, "karthik@example.test")
        self.assertEqual(visitor.status, Visitor.Status.ACTIVE)
        self.assertIsNotNone(visitor.created_at)
        self.assertIsNotNone(visitor.updated_at)

    def test_profile_source_choices_match_spec(self):
        self.assertEqual(
            set(Visitor.ProfileSource.values),
            {
                "GUEST_TYPED",
                "GUEST_SPOKEN",
                "GEMINI_EXTRACTED",
                "STAFF_ENTERED",
                "GOOGLE_OAUTH",
            },
        )

    def test_photo_path_without_photo_consent_rejected(self):
        visitor = Visitor(
            full_name="Test Guest",
            host_name="Dr. Meera",
            photo_path="visitors/unauthorized.jpg",
            photo_consent=False,
            data_processing_consent=True,
        )
        with self.assertRaises(ValidationError):
            visitor.full_clean()

        with self.assertRaises(IntegrityError):
            visitor.save()

    def test_data_processing_consent_required_unless_anonymized(self):
        visitor = Visitor(
            full_name="No Consent Guest",
            host_name="Dr. Meera",
            data_processing_consent=False,
            status=Visitor.Status.ACTIVE,
        )
        with self.assertRaises(ValidationError):
            visitor.full_clean()

        with self.assertRaises(IntegrityError):
            visitor.save()

    def test_anonymized_visitor_allowed_without_data_consent(self):
        visitor = Visitor(
            full_name="Anonymized Visitor",
            host_name="Redacted",
            data_processing_consent=False,
            status=Visitor.Status.ANONYMIZED,
        )
        visitor.full_clean()
        visitor.save()
        self.assertIn("Anonymized Visitor", str(visitor))

    def test_invalid_phone_rejected(self):
        visitor = Visitor(
            full_name="Phone Test",
            host_name="Dr. Meera",
            phone="abc-invalid",
            data_processing_consent=True,
        )
        with self.assertRaises(ValidationError):
            visitor.full_clean()


class VisitorRegistrationEndpointTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        pw = "RegTestPass!123"
        self.admin = User.objects.create_user(
            username="reg_admin", email="reg_admin@example.test", password=pw, role=User.Role.ADMIN
        )
        self.auditor = User.objects.create_user(
            username="reg_auditor", email="reg_aud@example.test", password=pw, role=User.Role.AUDITOR
        )

    def test_register_guest_creates_visitor_pending_visit_consent_sources_and_audit_log(self):
        payload = {
            "full_name": "Divya Natarajan",
            "phone": "+91-98765-43210",
            "host_name": "Dr. Arjun",
            "purpose": "Smart grid telemetry discussion",
            "profile_source": "GEMINI_EXTRACTED",
            "field_sources": {
                "full_name": "GEMINI_EXTRACTED",
                "phone": "GUEST_TYPED",
                "purpose": "GEMINI_EXTRACTED",
            },
            "data_processing_consent": True,
            "voice_processing_consent": False,
            "photo_consent": False,
            "consent_text_version": "v1.2-en",
            # Attempt to override visit status must be ignored; Visit must be PENDING.
            "status": "APPROVED",
        }
        resp = self.client.post(
            "/api/visitors/register/",
            payload,
            format="json",
            REMOTE_ADDR="10.1.1.5",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data["visit"]["status"], Visit.Status.PENDING)
        self.assertEqual(resp.data["consent"]["consent_text_version"], "v1.2-en")
        self.assertIsNotNone(resp.data["consent"]["consent_timestamp"])
        self.assertFalse(resp.data["duplicate_detected"])

        visitor = Visitor.objects.get(id=resp.data["visitor"]["id"])
        # Missing optional values must remain blank (never guessed).
        self.assertEqual(visitor.email, "")
        self.assertEqual(visitor.organization, "")
        self.assertEqual(
            visitor.field_sources,
            {
                "full_name": "GEMINI_EXTRACTED",
                "phone": "GUEST_TYPED",
                "host_name": "GEMINI_EXTRACTED",
                "purpose": "GEMINI_EXTRACTED",
            },
        )
        self.assertTrue(
            AuditLog.objects.filter(
                action="VISITOR_REGISTERED",
                entity_type="Visitor",
                entity_id=str(visitor.id),
                ip_address="10.1.1.5",
            ).exists()
        )
        self.assertEqual(Consent.objects.filter(visitor=visitor).count(), 1)
        self.assertEqual(Visit.objects.filter(visitor=visitor, status=Visit.Status.PENDING).count(), 1)

    def test_register_requires_full_name_and_phone_or_email(self):
        missing_name = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "   ",
                "email": "noname@example.test",
                "host_name": "Dr. Arjun",
                "purpose": "Meeting",
                "data_processing_consent": True,
            },
            format="json",
        )
        self.assertEqual(missing_name.status_code, status.HTTP_400_BAD_REQUEST)

        missing_contact = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "Contactless Guest",
                "host_name": "Dr. Arjun",
                "purpose": "Meeting",
                "data_processing_consent": True,
            },
            format="json",
        )
        self.assertEqual(missing_contact.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Visitor.objects.count(), 0)

    def test_register_requires_data_processing_consent(self):
        resp = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "No Consent",
                "email": "noconsent@example.test",
                "host_name": "Dr. Arjun",
                "purpose": "Meeting",
                "data_processing_consent": False,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Visitor.objects.count(), 0)
        self.assertEqual(Visit.objects.count(), 0)
        self.assertEqual(Consent.objects.count(), 0)

    def test_voice_consent_required_only_when_voice_processed(self):
        # Spoken source without voice consent -> rejected
        resp_spoken = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "Voice Guest",
                "email": "voice@example.test",
                "host_name": "Dr. Arjun",
                "purpose": "Tour",
                "profile_source": "GUEST_SPOKEN",
                "data_processing_consent": True,
                "voice_processing_consent": False,
            },
            format="json",
        )
        self.assertEqual(resp_spoken.status_code, status.HTTP_400_BAD_REQUEST)

        # Voice flag true without voice consent -> rejected
        resp_flag = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "Voice Flag Guest",
                "email": "voiceflag@example.test",
                "host_name": "Dr. Arjun",
                "purpose": "Tour",
                "profile_source": "GEMINI_EXTRACTED",
                "voice_data_processed": True,
                "data_processing_consent": True,
                "voice_processing_consent": False,
            },
            format="json",
        )
        self.assertEqual(resp_flag.status_code, status.HTTP_400_BAD_REQUEST)

        # Spoken source WITH voice consent -> succeeds
        resp_ok = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "Voice Consented Guest",
                "email": "voiceok@example.test",
                "host_name": "Dr. Arjun",
                "purpose": "Tour",
                "profile_source": "GUEST_SPOKEN",
                "data_processing_consent": True,
                "voice_processing_consent": True,
            },
            format="json",
        )
        self.assertEqual(resp_ok.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp_ok.data["consent"]["voice_processing_consent"])

    def test_photo_upload_rejected_without_photo_consent_and_accepted_with_consent(self):
        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                resp_denied = self.client.post(
                    "/api/visitors/register/",
                    {
                        "full_name": "Photo Denied",
                        "email": "photono@example.test",
                        "host_name": "Dr. Arjun",
                        "purpose": "Meeting",
                        "data_processing_consent": True,
                        "photo_consent": False,
                        "photo": _make_test_image("denied.png"),
                    },
                    format="multipart",
                )
                self.assertEqual(resp_denied.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertFalse((Path(tmp_media) / "visitor_photos").exists())

                resp_ok = self.client.post(
                    "/api/visitors/register/",
                    {
                        "full_name": "Photo Allowed",
                        "email": "photoyes@example.test",
                        "host_name": "Dr. Arjun",
                        "purpose": "Meeting",
                        "data_processing_consent": True,
                        "photo_consent": True,
                        "photo": _make_test_image("allowed.png"),
                    },
                    format="multipart",
                )
                self.assertEqual(resp_ok.status_code, status.HTTP_201_CREATED)
                photo_path = resp_ok.data["visitor"]["photo_path"]
                self.assertTrue(photo_path.startswith("visitor_photos/"))
                self.assertTrue((Path(tmp_media) / photo_path).exists())

    def test_duplicate_detected_on_registration_without_merging(self):
        first = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "Suresh Balan",
                "email": "suresh@example.test",
                "phone": "+91-91234-56789",
                "organization": "GridTech",
                "host_name": "Dr. Arjun",
                "purpose": "First visit",
                "data_processing_consent": True,
            },
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)

        second = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "Suresh Balan",
                "email": "SURESH@EXAMPLE.TEST",
                "phone": "919123456789",
                "organization": "GridTech",
                "host_name": "Dr. Meera",
                "purpose": "Second visit",
                "data_processing_consent": True,
            },
            format="json",
        )
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertTrue(second.data["duplicate_detected"])
        self.assertEqual(len(second.data["possible_duplicates"]), 1)
        # Profiles must remain separate (never silently merged)
        self.assertEqual(Visitor.objects.count(), 2)
        self.assertEqual(Visit.objects.count(), 2)
        self.assertNotEqual(first.data["visitor"]["id"], second.data["visitor"]["id"])

    def test_auditor_cannot_register_visitor(self):
        self.client.force_authenticate(user=self.auditor)
        resp = self.client.post(
            "/api/visitors/register/",
            {
                "full_name": "Blocked Guest",
                "email": "blocked@example.test",
                "host_name": "Dr. Arjun",
                "purpose": "Meeting",
                "data_processing_consent": True,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)


class VisitorDetailAndDuplicateCheckTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        pw = "DetailPass!123"
        self.admin = User.objects.create_user(
            username="v_admin", email="v_admin@example.test", password=pw, role=User.Role.ADMIN
        )
        self.security = User.objects.create_user(
            username="v_sec", email="v_sec@example.test", password=pw, role=User.Role.SECURITY_STAFF
        )
        self.lab = User.objects.create_user(
            username="v_lab", email="v_lab@example.test", password=pw, role=User.Role.LAB_STAFF
        )
        self.auditor = User.objects.create_user(
            username="v_aud", email="v_aud@example.test", password=pw, role=User.Role.AUDITOR
        )
        self.visitor = Visitor.objects.create(
            full_name="Lakshmi Narayanan",
            email="lakshmi@example.test",
            phone="+91-99887-76655",
            organization="Energy Lab",
            host_name="Dr. Meera",
            profile_source=Visitor.ProfileSource.GUEST_TYPED,
            field_sources={"full_name": "GUEST_TYPED", "email": "GUEST_TYPED"},
            photo_consent=False,
            data_processing_consent=True,
        )
        self.visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Power quality testing",
            status=Visit.Status.PENDING,
        )

    def test_check_duplicate_endpoint_and_auth(self):
        unauth = self.client.get("/api/visitors/check-duplicate/?email=lakshmi@example.test")
        self.assertEqual(unauth.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.lab)
        missing_params = self.client.get("/api/visitors/check-duplicate/")
        self.assertEqual(missing_params.status_code, status.HTTP_400_BAD_REQUEST)

        by_phone = self.client.get("/api/visitors/check-duplicate/?phone=919988776655")
        self.assertEqual(by_phone.status_code, status.HTTP_200_OK)
        self.assertTrue(by_phone.data["is_duplicate"])
        self.assertEqual(by_phone.data["count"], 1)
        self.assertIn("phone", by_phone.data["matches"][0]["match_reasons"])

    def test_get_visitor_detail_rbac(self):
        url = f"/api/visitors/{self.visitor.id}/"
        self.assertEqual(self.client.get(url).status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.admin)
        self.assertEqual(self.client.get(url).status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.auditor)
        self.assertEqual(self.client.get(url).status_code, status.HTTP_200_OK)

        # Security cannot view visitors with only PENDING visits
        self.client.force_authenticate(user=self.security)
        self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)

        # Once approved, Security can view
        self.visit.status = Visit.Status.APPROVED
        self.visit.save(update_fields=["status"])
        self.assertEqual(self.client.get(url).status_code, status.HTTP_200_OK)

    def test_patch_visitor_rbac_and_photo_consent_gate(self):
        url = f"/api/visitors/{self.visitor.id}/"

        # Auditor and Lab Staff cannot PATCH
        for user in (self.auditor, self.lab):
            self.client.force_authenticate(user=user)
            resp = self.client.patch(url, {"organization": "Blocked"}, format="json")
            self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

        # Security cannot modify non-photo fields or upload without photo_consent
        self.client.force_authenticate(user=self.security)
        self.assertEqual(
            self.client.patch(url, {"full_name": "Tampered"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                url, {"photo": _make_test_image("sec_no_consent.png")}, format="multipart"
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Grant photo consent as Admin, then Security can capture photo
        self.client.force_authenticate(user=self.admin)
        admin_patch = self.client.patch(
            url,
            {"photo_consent": True, "organization": "Updated Energy Lab"},
            format="json",
        )
        self.assertEqual(admin_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_patch.data["organization"], "Updated Energy Lab")
        self.assertTrue(AuditLog.objects.filter(action="VISITOR_UPDATED", entity_id=str(self.visitor.id)).exists())

        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                self.client.force_authenticate(user=self.security)
                sec_photo = self.client.patch(
                    url,
                    {"photo": _make_test_image("sec_consented.png")},
                    format="multipart",
                )
                self.assertEqual(sec_photo.status_code, status.HTTP_200_OK)
                self.assertTrue(sec_photo.data["photo_path"].startswith("visitor_photos/"))


class AdminApprovalWorkflowTests(TestCase):
    def setUp(self):
        from datetime import date, timedelta
        from apps.qrpasses.models import QRPass

        self.date = date
        self.timedelta = timedelta
        self.QRPass = QRPass
        self.client = APIClient()

        self.admin = User.objects.create_user(
            username="appr_admin",
            email="appr_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="appr_sec",
            email="appr_sec@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.lab_staff = User.objects.create_user(
            username="appr_lab",
            email="appr_lab@example.test",
            password="StrongPass!123",
            role=User.Role.LAB_STAFF,
        )
        self.auditor = User.objects.create_user(
            username="appr_aud",
            email="appr_aud@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )

        self.visitor = Visitor.objects.create(
            full_name="Lakshmi Narayan",
            email="lakshmi@example.test",
            organization="NIT Trichy",
            host_name="Dr. Anand",
            profile_source=Visitor.ProfileSource.GEMINI_EXTRACTED,
            field_sources={
                "full_name": Visitor.ProfileSource.GUEST_SPOKEN,
                "organization": Visitor.ProfileSource.GEMINI_EXTRACTED,
                "host_name": Visitor.ProfileSource.GUEST_SPOKEN,
                "purpose": Visitor.ProfileSource.GEMINI_EXTRACTED,
                "email": Visitor.ProfileSource.GUEST_TYPED,
            },
            data_processing_consent=True,
            photo_consent=False,
        )
        Consent.objects.create(
            visitor=self.visitor,
            data_processing_consent=True,
            voice_processing_consent=True,
            photo_consent=False,
            consent_text_version="v1.0-en",
        )
        self.visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Power inverter harmonics test",
            purpose_category=Visit.PurposeCategory.RESEARCH_COLLABORATION,
            status=Visit.Status.PENDING,
        )

    def test_only_admin_can_access_pending_detail_approve_reject_and_history(self):
        endpoints = [
            ("get", "/api/admin/visitors/pending/", {}),
            ("get", "/api/admin/visitors/history/", {}),
            ("get", f"/api/admin/visitors/{self.visitor.id}/", {}),
            ("post", f"/api/admin/visitors/{self.visitor.id}/approve/", {"confirm": True}),
            ("post", f"/api/admin/visitors/{self.visitor.id}/reject/", {"reason": "Denied"}),
        ]
        # Unauthenticated rejected
        for method, path, body in endpoints:
            resp = getattr(self.client, method)(path, body, format="json")
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

        # Non-admin roles rejected with 403
        for non_admin in (self.security, self.lab_staff, self.auditor):
            self.client.force_authenticate(user=non_admin)
            for method, path, body in endpoints:
                resp = getattr(self.client, method)(path, body, format="json")
                self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_pending_detail_approve_confirmation_duplicate_guard_and_qr_after_approval(self):
        self.client.force_authenticate(user=self.admin)

        pending_resp = self.client.get("/api/admin/visitors/pending/")
        self.assertEqual(pending_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(pending_resp.data["count"], 1)
        item = pending_resp.data["results"][0]
        self.assertIn("organization", item["gemini_extracted_fields"])
        self.assertIn("purpose", item["gemini_extracted_fields"])
        self.assertEqual(item["field_sources_resolved"]["email"], Visitor.ProfileSource.GUEST_TYPED)
        self.assertTrue(item["consent_status"]["data_processing_consent"])

        detail_resp = self.client.get(f"/api/admin/visitors/{self.visitor.id}/")
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(self.QRPass.objects.filter(visit=self.visit).count(), 0)

        # Confirmation is mandatory before final approval
        unconfirmed = self.client.post(
            f"/api/admin/visitors/{self.visitor.id}/approve/",
            {"confirm": False},
            format="json",
        )
        self.assertEqual(unconfirmed.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.QRPass.objects.filter(visit=self.visit).count(), 0)

        # Confirmed approval succeeds, creates audit log, and generates QR pass ONLY after approval
        approved = self.client.post(
            f"/api/admin/visitors/{self.visitor.id}/approve/",
            {"confirm": True},
            format="json",
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK)
        self.assertEqual(approved.data["visit"]["status"], Visit.Status.APPROVED)
        self.assertIsNotNone(approved.data["issued_qr_pass"])
        self.assertTrue(approved.data["issued_qr_pass"]["secure_token"].startswith("v1."))
        self.assertEqual(self.QRPass.objects.filter(visit=self.visit).count(), 1)
        self.assertTrue(AuditLog.objects.filter(action="VISIT_APPROVED", entity_id=str(self.visit.id)).exists())

        # Duplicate approval is blocked
        dup_approve = self.client.post(
            f"/api/admin/visitors/{self.visitor.id}/approve/",
            {"confirm": True},
            format="json",
        )
        self.assertEqual(dup_approve.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.QRPass.objects.filter(visit=self.visit).count(), 1)

    def test_reject_requires_reason_records_audit_and_blocks_deleted_or_expired_approvals(self):
        self.client.force_authenticate(user=self.admin)

        # Blank rejection reason rejected
        blank_reject = self.client.post(
            f"/api/admin/visitors/{self.visitor.id}/reject/",
            {"reason": "   "},
            format="json",
        )
        self.assertEqual(blank_reject.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid rejection creates audit log and no QR pass
        rejected = self.client.post(
            f"/api/admin/visitors/{self.visitor.id}/reject/",
            {"reason": "Host unavailable today"},
            format="json",
        )
        self.assertEqual(rejected.status_code, status.HTTP_200_OK)
        self.assertEqual(rejected.data["visit"]["status"], Visit.Status.REJECTED)
        self.assertEqual(self.QRPass.objects.filter(visit=self.visit).count(), 0)
        self.assertTrue(AuditLog.objects.filter(action="VISIT_REJECTED", entity_id=str(self.visit.id)).exists())

        # History endpoint includes rejected decision with actor & reason
        hist_resp = self.client.get("/api/admin/visitors/history/")
        self.assertEqual(hist_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(hist_resp.data["results"][0]["decision_actor"], "appr_admin")
        self.assertEqual(hist_resp.data["results"][0]["rejection_reason"], "Host unavailable today")

        # Deleted visitor cannot be approved
        del_visitor = Visitor.objects.create(
            full_name="Deleted Guest",
            email="del@example.test",
            host_name="Dr. Anand",
            data_processing_consent=True,
            status=Visitor.Status.PENDING_DELETION,
        )
        Consent.objects.create(visitor=del_visitor, data_processing_consent=True, consent_text_version="v1.0")
        Visit.objects.create(visitor=del_visitor, purpose="Meeting", status=Visit.Status.PENDING)
        del_approve = self.client.post(
            f"/api/admin/visitors/{del_visitor.id}/approve/",
            {"confirm": True},
            format="json",
        )
        self.assertEqual(del_approve.status_code, status.HTTP_400_BAD_REQUEST)

        # Expired scheduled visit cannot be approved
        exp_visitor = Visitor.objects.create(
            full_name="Expired Guest",
            email="exp@example.test",
            host_name="Dr. Anand",
            data_processing_consent=True,
        )
        Consent.objects.create(visitor=exp_visitor, data_processing_consent=True, consent_text_version="v1.0")
        Visit.objects.create(
            visitor=exp_visitor,
            purpose="Old scheduled tour",
            scheduled_date=self.date.today() - self.timedelta(days=2),
            status=Visit.Status.PENDING,
        )
        exp_approve = self.client.post(
            f"/api/admin/visitors/{exp_visitor.id}/approve/",
            {"confirm": True},
            format="json",
        )
        self.assertEqual(exp_approve.status_code, status.HTTP_400_BAD_REQUEST)


class ConsentBasedPhotoWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="photo_admin",
            email="photo_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="photo_sec",
            email="photo_sec@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.lab_staff = User.objects.create_user(
            username="photo_lab",
            email="photo_lab@example.test",
            password="StrongPass!123",
            role=User.Role.LAB_STAFF,
        )
        self.auditor = User.objects.create_user(
            username="photo_aud",
            email="photo_aud@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )

        self.no_consent_visitor = Visitor.objects.create(
            full_name="No Photo Guest",
            email="nophoto@example.test",
            host_name="Dr. Meera",
            data_processing_consent=True,
            photo_consent=False,
        )
        Consent.objects.create(
            visitor=self.no_consent_visitor,
            data_processing_consent=True,
            photo_consent=False,
            consent_text_version="v1.0-en",
        )
        Visit.objects.create(
            visitor=self.no_consent_visitor,
            purpose="Tour",
            status=Visit.Status.APPROVED,
        )

        self.consented_visitor = Visitor.objects.create(
            full_name="Consented Photo Guest",
            email="withphoto@example.test",
            host_name="Dr. Meera",
            data_processing_consent=True,
            photo_consent=True,
        )
        Consent.objects.create(
            visitor=self.consented_visitor,
            data_processing_consent=True,
            photo_consent=True,
            consent_text_version="v1.0-en",
        )
        self.consented_visit = Visit.objects.create(
            visitor=self.consented_visitor,
            purpose="Calibration",
            status=Visit.Status.APPROVED,
        )

    def test_upload_blocked_without_photo_consent_and_restricted_by_role(self):
        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                # Unauthenticated rejected
                self.assertEqual(
                    self.client.post(
                        f"/api/visitors/{self.consented_visitor.id}/photo/",
                        {"photo": _make_test_image()},
                        format="multipart",
                    ).status_code,
                    status.HTTP_401_UNAUTHORIZED,
                )

                # Lab staff & auditor rejected for upload, view, and delete
                for blocked_user in (self.lab_staff, self.auditor):
                    self.client.force_authenticate(user=blocked_user)
                    self.assertEqual(
                        self.client.post(
                            f"/api/visitors/{self.consented_visitor.id}/photo/",
                            {"photo": _make_test_image()},
                            format="multipart",
                        ).status_code,
                        status.HTTP_403_FORBIDDEN,
                    )
                    self.assertEqual(
                        self.client.get(f"/api/visitors/{self.consented_visitor.id}/photo/").status_code,
                        status.HTTP_403_FORBIDDEN,
                    )
                    self.assertEqual(
                        self.client.delete(f"/api/visitors/{self.consented_visitor.id}/photo/").status_code,
                        status.HTTP_403_FORBIDDEN,
                    )

                # Admin and Security blocked when photo_consent is false
                for allowed_user in (self.admin, self.security):
                    self.client.force_authenticate(user=allowed_user)
                    blocked_resp = self.client.post(
                        f"/api/visitors/{self.no_consent_visitor.id}/photo/",
                        {"photo": _make_test_image()},
                        format="multipart",
                    )
                    self.assertEqual(blocked_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_consented_upload_view_delete_retention_and_audit_logs(self):
        import os
        import time
        from apps.visitors.photo_services import purge_expired_visitor_photos

        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media, PHOTO_RETENTION_DAYS=15):
                # Security uploads consented photo for approved visitor
                self.client.force_authenticate(user=self.security)
                upload_resp = self.client.post(
                    f"/api/visitors/{self.consented_visitor.id}/photo/",
                    {"photo": _make_test_image("consented.png")},
                    format="multipart",
                )
                self.assertEqual(upload_resp.status_code, status.HTTP_201_CREATED)
                self.assertEqual(upload_resp.data["retention"]["retention_days"], 15)
                stored_rel = upload_resp.data["visitor"]["photo_path"]
                self.assertTrue(stored_rel.startswith("visitor_photos/"))
                stored_abs = Path(tmp_media) / stored_rel
                self.assertTrue(stored_abs.is_file())

                # Admin views photo -> streams image bytes and logs VISITOR_PHOTO_VIEWED
                self.client.force_authenticate(user=self.admin)
                view_resp = self.client.get(f"/api/visitors/{self.consented_visitor.id}/photo/")
                self.assertEqual(view_resp.status_code, status.HTTP_200_OK)
                self.assertEqual(view_resp["Cache-Control"], "no-store")
                body = b"".join(view_resp.streaming_content)
                self.assertGreater(len(body), 0)
                view_resp.close()

                # Delete photo -> removes file from protected storage and logs VISITOR_PHOTO_DELETED
                del_resp = self.client.delete(f"/api/visitors/{self.consented_visitor.id}/photo/")
                self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
                self.assertTrue(del_resp.data["photo_deleted"])
                self.assertFalse(stored_abs.exists())

                for action in (
                    "VISITOR_PHOTO_CAPTURED",
                    "VISITOR_PHOTO_VIEWED",
                    "VISITOR_PHOTO_DELETED",
                ):
                    self.assertTrue(
                        AuditLog.objects.filter(
                            action=action, entity_id=str(self.consented_visitor.id)
                        ).exists(),
                        f"Missing audit log for {action}",
                    )

                # Retention purge deletes expired photos
                reupload = self.client.post(
                    f"/api/visitors/{self.consented_visitor.id}/photo/",
                    {"photo": _make_test_image("old.png")},
                    format="multipart",
                )
                old_abs = Path(tmp_media) / reupload.data["visitor"]["photo_path"]
                old_ts = time.time() - (20 * 86400)
                os.utime(old_abs, (old_ts, old_ts))

                purged = purge_expired_visitor_photos()
                self.assertEqual(purged, 1)
                self.assertFalse(old_abs.exists())

                # Disguised non-image payload renamed as .png must be rejected
                self.client.force_authenticate(user=self.admin)
                fake_img = SimpleUploadedFile(
                    "evil.png", b"<script>alert(1)</script>", content_type="image/png"
                )
                bad_upload = self.client.post(
                    f"/api/visitors/{self.consented_visitor.id}/photo/",
                    {"photo": fake_img},
                    format="multipart",
                )
                self.assertEqual(bad_upload.status_code, status.HTTP_400_BAD_REQUEST)


class CameraImageConsentAndConfirmationTests(TestCase):
    """Tests for /api/consents/photo/, /api/visitors/confirm-image-details/, and temp cleanup."""

    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="img_admin",
            email="imgadmin@example.com",
            password="Password123!",
            role=User.Role.ADMIN,
        )
        self.auditor = User.objects.create_user(
            username="img_auditor",
            email="imgaud@example.com",
            password="Password123!",
            role=User.Role.AUDITOR,
        )

    def test_photo_consent_endpoint_validation_and_audit(self):
        bad = self.client.post(
            "/api/consents/photo/",
            {"photo_processing_consent": False},
            format="json",
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        self.client.force_authenticate(user=self.auditor)
        aud = self.client.post(
            "/api/consents/photo/",
            {"photo_processing_consent": True},
            format="json",
        )
        self.assertEqual(aud.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        ok = self.client.post(
            "/api/consents/photo/",
            {
                "photo_processing_consent": True,
                "document_processing_consent": True,
                "photo_storage_consent": False,
                "consent_text_version": "v1.0-camera-en",
            },
            format="json",
        )
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)
        self.assertTrue(ok.data["photo_processing_consent"])
        self.assertTrue(AuditLog.objects.filter(action="PHOTO_CONSENT_RECORDED").exists())

    def test_confirm_image_details_and_temporary_image_cleanup_and_ttl(self):
        import tempfile
        from apps.visitors.photo_services import (
            purge_expired_temporary_images,
            save_temporary_image,
            strip_image_metadata,
        )

        with tempfile.TemporaryDirectory() as tmp_media, override_settings(
            MEDIA_ROOT=tmp_media, TEMP_IMAGE_TTL_SECONDS=60
        ):
            raw_img = _make_test_image("temp.png")
            stripped, ext, _mime = strip_image_metadata(raw_img)
            temp_info = save_temporary_image(stripped_bytes=stripped, ext=ext)
            temp_id = temp_info["temporary_image_id"]
            temp_token = temp_info["temporary_image_token"]
            temp_file = Path(tmp_media) / "tmp_camera_captures" / f"{temp_id}{ext}"
            self.assertTrue(temp_file.exists())

            # Unauthenticated delete without token fails
            unauth_del = self.client.delete(f"/api/visitors/{temp_id}/temporary-image/")
            self.assertEqual(unauth_del.status_code, status.HTTP_401_UNAUTHORIZED)

            # Auditor delete fails RBAC
            self.client.force_authenticate(user=self.auditor)
            aud_del = self.client.delete(f"/api/visitors/{temp_id}/temporary-image/")
            self.assertEqual(aud_del.status_code, status.HTTP_403_FORBIDDEN)

            # Signed kiosk token deletes temporary image cleanly
            self.client.force_authenticate(user=None)
            ok_del = self.client.delete(
                f"/api/visitors/{temp_id}/temporary-image/",
                HTTP_X_TEMPORARY_IMAGE_TOKEN=temp_token,
            )
            self.assertEqual(ok_del.status_code, status.HTTP_200_OK)
            self.assertTrue(ok_del.data["temporary_image_deleted"])
            self.assertFalse(temp_file.exists())

            # Create another temp image and confirm without storage consent -> deletes temp image
            temp2 = save_temporary_image(stripped_bytes=stripped, ext=ext)
            unconfirmed = self.client.post(
                "/api/visitors/confirm-image-details/",
                {
                    "full_name": "Meena Nair",
                    "host_name": "Dr. Bose",
                    "purpose": "Sensor inspection",
                    "email": "meena@example.com",
                    "data_processing_consent": True,
                    "guest_confirmed": False,
                },
                format="json",
            )
            self.assertEqual(unconfirmed.status_code, status.HTTP_400_BAD_REQUEST)

            confirmed = self.client.post(
                "/api/visitors/confirm-image-details/",
                {
                    "full_name": "Meena Nair",
                    "organization": "IIT Madras",
                    "host_name": "Dr. Bose",
                    "purpose": "Sensor inspection",
                    "email": "meena@example.com",
                    "data_processing_consent": True,
                    "guest_confirmed": True,
                    "photo_processing_consent": True,
                    "photo_storage_consent": False,
                    "temporary_image_id": temp2["temporary_image_id"],
                    "temporary_image_token": temp2["temporary_image_token"],
                },
                format="json",
            )
            self.assertEqual(confirmed.status_code, status.HTTP_201_CREATED)
            self.assertFalse(confirmed.data["photo_stored"])
            self.assertTrue(confirmed.data["temporary_image_deleted"])
            self.assertTrue(
                AuditLog.objects.filter(action="GUEST_IMAGE_DETAILS_CONFIRMED").exists()
            )

            # Expired temporary image TTL cleanup
            temp3 = save_temporary_image(stripped_bytes=stripped, ext=ext)
            meta_file = (
                Path(tmp_media) / "tmp_camera_captures" / f"{temp3['temporary_image_id']}.meta.json"
            )
            import json as _json

            meta = _json.loads(meta_file.read_text(encoding="utf-8"))
            meta["expires_at"] = "2020-01-01T00:00:00+00:00"
            meta_file.write_text(_json.dumps(meta), encoding="utf-8")
            self.assertGreaterEqual(purge_expired_temporary_images(), 1)
            self.assertFalse(meta_file.exists())
