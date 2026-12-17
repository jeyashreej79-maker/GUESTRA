from datetime import date, timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase
from django.utils import timezone

from apps.visitors.models import Visitor

from .models import Visit


class VisitModelTests(TestCase):
    def setUp(self):
        self.visitor = Visitor.objects.create(
            full_name="Visit Test Guest",
            host_name="Dr. Anand",
            data_processing_consent=True,
        )

    def test_visit_status_choices_match_spec(self):
        self.assertEqual(
            set(Visit.Status.values),
            {
                "PENDING",
                "APPROVED",
                "REJECTED",
                "CHECKED_IN",
                "CHECKED_OUT",
                "CANCELLED",
                "EXPIRED",
            },
        )

    def test_create_valid_visit_with_checkin_checkout(self):
        now = timezone.now()
        visit = Visit(
            visitor=self.visitor,
            purpose="Smart grid instrumentation review",
            purpose_category=Visit.PurposeCategory.RESEARCH_COLLABORATION,
            follow_up_notes="Escort required in lab bay 2.",
            ai_summary="Guest visiting for smart grid instrumentation review.",
            scheduled_date=date.today(),
            check_in_time=now,
            check_out_time=now + timedelta(hours=2),
            status=Visit.Status.CHECKED_OUT,
        )
        visit.full_clean()
        visit.save()
        self.assertEqual(visit.visitor, self.visitor)
        self.assertEqual(visit.status, Visit.Status.CHECKED_OUT)

    def test_checkout_without_checkin_rejected(self):
        visit = Visit(
            visitor=self.visitor,
            purpose="Lab tour",
            check_out_time=timezone.now(),
        )
        with self.assertRaises(ValidationError):
            visit.full_clean()

        with self.assertRaises(IntegrityError):
            visit.save()

    def test_checkout_before_checkin_rejected(self):
        now = timezone.now()
        visit = Visit(
            visitor=self.visitor,
            purpose="Lab tour",
            check_in_time=now,
            check_out_time=now - timedelta(minutes=15),
        )
        with self.assertRaises(ValidationError):
            visit.full_clean()

        with self.assertRaises(IntegrityError):
            visit.save()

    def test_blank_purpose_rejected(self):
        visit = Visit(
            visitor=self.visitor,
            purpose="   ",
        )
        with self.assertRaises(ValidationError):
            visit.full_clean()


class VisitAPITests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient
        from apps.accounts.models import User

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="visit_admin",
            email="visit_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="visit_security",
            email="visit_security@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.lab_staff = User.objects.create_user(
            username="visit_lab",
            email="visit_lab@example.test",
            password="StrongPass!123",
            role=User.Role.LAB_STAFF,
        )
        self.auditor = User.objects.create_user(
            username="visit_auditor",
            email="visit_auditor@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )

        self.visitor = Visitor.objects.create(
            full_name="Asha Nair",
            email="asha@example.test",
            host_name="Dr. Anand",
            organization="IISc",
            data_processing_consent=True,
        )
        self.pending_visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Grid telemetry demo",
            purpose_category=Visit.PurposeCategory.LAB_TOUR,
            status=Visit.Status.PENDING,
        )
        self.approved_visit = Visit.objects.create(
            visitor=self.visitor,
            purpose="Approved calibration",
            purpose_category=Visit.PurposeCategory.MAINTENANCE,
            status=Visit.Status.APPROVED,
        )

    def test_security_staff_only_sees_approved_or_active_visits(self):
        self.client.force_authenticate(user=self.security)
        resp = self.client.get("/api/v1/visits/")
        self.assertEqual(resp.status_code, 200)
        ids = {row["id"] for row in resp.data["results"]}
        self.assertIn(str(self.approved_visit.id), ids)
        self.assertNotIn(str(self.pending_visit.id), ids)

        detail_pending = self.client.get(f"/api/v1/visits/{self.pending_visit.id}/")
        self.assertEqual(detail_pending.status_code, 403)

    def test_admin_approve_issues_qr_and_auditor_cannot_mutate(self):
        self.client.force_authenticate(user=self.auditor)
        auditor_resp = self.client.post(f"/api/v1/visits/{self.pending_visit.id}/approve/", {})
        self.assertEqual(auditor_resp.status_code, 403)

        self.client.force_authenticate(user=self.lab_staff)
        lab_resp = self.client.post(f"/api/v1/visits/{self.pending_visit.id}/approve/", {})
        self.assertEqual(lab_resp.status_code, 403)

        self.client.force_authenticate(user=self.admin)
        approve_resp = self.client.post(
            f"/api/v1/visits/{self.pending_visit.id}/approve/",
            {"issue_qr": True, "expires_hours": 8},
            format="json",
        )
        self.assertEqual(approve_resp.status_code, 200)
        self.assertEqual(approve_resp.data["visit"]["status"], Visit.Status.APPROVED)
        self.assertIsNotNone(approve_resp.data["qr_pass"])
        self.assertTrue(approve_resp.data["qr_pass"]["secure_token"].startswith("v1."))

    def test_reject_and_checkin_checkout_flow(self):
        self.client.force_authenticate(user=self.admin)
        reject_resp = self.client.post(
            f"/api/v1/visits/{self.pending_visit.id}/reject/",
            {"reason": "Host unavailable"},
            format="json",
        )
        self.assertEqual(reject_resp.status_code, 200)
        self.assertEqual(reject_resp.data["visit"]["status"], Visit.Status.REJECTED)
        self.assertIn("Host unavailable", reject_resp.data["visit"]["follow_up_notes"])

        self.client.force_authenticate(user=self.security)
        checkin_resp = self.client.post(
            f"/api/v1/visits/{self.approved_visit.id}/check-in/",
            {},
            format="json",
        )
        self.assertEqual(checkin_resp.status_code, 200)
        self.assertEqual(checkin_resp.data["visit"]["status"], Visit.Status.CHECKED_IN)
        self.assertIsNotNone(checkin_resp.data["visit"]["check_in_time"])

        checkout_resp = self.client.post(
            f"/api/v1/visits/{self.approved_visit.id}/check-out/",
            {"follow_up_notes": "Badge returned"},
            format="json",
        )
        self.assertEqual(checkout_resp.status_code, 200)
        self.assertEqual(checkout_resp.data["visit"]["status"], Visit.Status.CHECKED_OUT)
        self.assertIsNotNone(checkout_resp.data["visit"]["check_out_time"])


class StaffDashboardAPITests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient
        from apps.accounts.models import User
        from apps.auditlogs.models import AuditLog
        from apps.consents.models import Consent

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="dash_admin",
            email="dash_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="dash_sec",
            email="dash_sec@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.lab_staff = User.objects.create_user(
            username="dash_lab",
            email="dash_lab@example.test",
            password="StrongPass!123",
            role=User.Role.LAB_STAFF,
        )
        self.auditor = User.objects.create_user(
            username="dash_aud",
            email="dash_aud@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )

        AuditLog.objects.create(
            user=self.admin,
            action="LOGIN_SUCCESS",
            entity_type="User",
            entity_id=str(self.admin.id),
        )

        self.visitors = []
        now = timezone.now()
        statuses = [
            Visit.Status.PENDING,
            Visit.Status.APPROVED,
            Visit.Status.CHECKED_IN,
            Visit.Status.CHECKED_OUT,
            Visit.Status.REJECTED,
        ]
        categories = [
            Visit.PurposeCategory.MEETING,
            Visit.PurposeCategory.LAB_TOUR,
            Visit.PurposeCategory.RESEARCH_COLLABORATION,
            Visit.PurposeCategory.DELIVERY,
            Visit.PurposeCategory.MAINTENANCE,
        ]
        for idx, st in enumerate(statuses):
            v = Visitor.objects.create(
                full_name=f"Guest {idx}",
                email=f"guest{idx}@example.test",
                phone=f"+91-90000-0000{idx}",
                organization=f"Org {idx}",
                host_name=f"Host {idx}",
                profile_source=Visitor.ProfileSource.GEMINI_EXTRACTED,
                data_processing_consent=True,
                photo_consent=(idx % 2 == 0),
            )
            Consent.objects.create(
                visitor=v,
                data_processing_consent=True,
                voice_processing_consent=True,
                photo_consent=(idx % 2 == 0),
                consent_text_version="v1.0",
            )
            Visit.objects.create(
                visitor=v,
                purpose=f"Purpose {idx}",
                purpose_category=categories[idx],
                scheduled_date=date.today(),
                check_in_time=now - timedelta(hours=1) if st in (Visit.Status.CHECKED_IN, Visit.Status.CHECKED_OUT) else None,
                check_out_time=now if st == Visit.Status.CHECKED_OUT else None,
                status=st,
            )
            self.visitors.append(v)

    def test_summary_and_role_based_audit_and_pii_hiding(self):
        # Unauthenticated rejected
        self.assertEqual(self.client.get("/api/staff/dashboard/summary/").status_code, 401)

        # Admin sees all 7 sections including audit activity & contact PII
        self.client.force_authenticate(user=self.admin)
        admin_summary = self.client.get("/api/staff/dashboard/summary/")
        self.assertEqual(admin_summary.status_code, 200)
        self.assertEqual(admin_summary.data["total_visitors_today"], 5)
        self.assertEqual(admin_summary.data["pending_approvals"], 1)
        self.assertEqual(admin_summary.data["currently_inside"], 1)
        self.assertEqual(admin_summary.data["completed_visits"], 1)
        self.assertEqual(admin_summary.data["rejected_visits"], 1)
        self.assertEqual(len(admin_summary.data["purpose_summary"]), 5)
        self.assertGreaterEqual(len(admin_summary.data["recent_activity"]), 1)

        # Security staff has pending/rejected hidden, audit activity hidden, and email/phone hidden
        self.client.force_authenticate(user=self.security)
        sec_summary = self.client.get("/api/staff/dashboard/summary/")
        self.assertEqual(sec_summary.status_code, 200)
        self.assertIsNone(sec_summary.data["pending_approvals"])
        self.assertIsNone(sec_summary.data["rejected_visits"])
        self.assertEqual(sec_summary.data["recent_activity"], [])

        sec_visits = self.client.get("/api/staff/dashboard/visits/")
        self.assertEqual(sec_visits.status_code, 200)
        self.assertEqual(sec_visits.data["count"], 3)
        for row in sec_visits.data["results"]:
            self.assertIsNone(row["email"])
            self.assertIsNone(row["phone"])
            self.assertIn(row["status"], {"APPROVED", "CHECKED_IN", "CHECKED_OUT"})

        # Lab staff has audit activity and contact PII hidden
        self.client.force_authenticate(user=self.lab_staff)
        lab_summary = self.client.get("/api/staff/dashboard/summary/")
        self.assertEqual(lab_summary.data["recent_activity"], [])
        lab_visits = self.client.get("/api/staff/dashboard/visits/")
        self.assertIsNone(lab_visits.data["results"][0]["email"])
        self.assertIsNone(lab_visits.data["results"][0]["phone"])

        # Auditor sees audit activity but not raw contact PII
        self.client.force_authenticate(user=self.auditor)
        aud_summary = self.client.get("/api/staff/dashboard/summary/")
        self.assertGreaterEqual(len(aud_summary.data["recent_activity"]), 1)

    def test_server_side_filtering_and_pagination(self):
        self.client.force_authenticate(user=self.admin)

        # Pagination check
        p1 = self.client.get("/api/staff/dashboard/visits/?page=1&page_size=2")
        self.assertEqual(p1.status_code, 200)
        self.assertEqual(p1.data["count"], 5)
        self.assertEqual(p1.data["total_pages"], 3)
        self.assertEqual(len(p1.data["results"]), 2)
        self.assertTrue(p1.data["has_next"])
        self.assertFalse(p1.data["has_previous"])

        p3 = self.client.get("/api/staff/dashboard/visits/?page=3&page_size=2")
        self.assertEqual(len(p3.data["results"]), 1)
        self.assertFalse(p3.data["has_next"])
        self.assertTrue(p3.data["has_previous"])

        # All 8 server-side filters
        filter_cases = [
            ("full_name=Guest+2", 1),
            ("phone=00002", 1),
            ("email=guest2@example.test", 1),
            ("organization=Org+2", 1),
            ("host=Host+2", 1),
            (f"visit_date={date.today().isoformat()}", 5),
            ("status=CHECKED_IN", 1),
            ("purpose_category=RESEARCH_COLLABORATION", 1),
        ]
        for query, expected_count in filter_cases:
            resp = self.client.get(f"/api/staff/dashboard/visits/?{query}")
            self.assertEqual(resp.status_code, 200, f"Failed filter {query}")
            self.assertEqual(resp.data["count"], expected_count, f"Mismatch for {query}")

        # Visitor history endpoint includes consent, profile source, check-in/out times
        hist_resp = self.client.get(
            f"/api/staff/dashboard/visitors/{self.visitors[3].id}/history/"
        )
        self.assertEqual(hist_resp.status_code, 200)
        self.assertEqual(hist_resp.data["visitor"]["profile_source"], "GEMINI_EXTRACTED")
        self.assertTrue(hist_resp.data["consent_status"]["data_processing_consent"])
        self.assertIsNotNone(hist_resp.data["visit_history"][0]["check_in_time"])
        self.assertIsNotNone(hist_resp.data["visit_history"][0]["check_out_time"])
