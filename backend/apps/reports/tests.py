from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.consents.models import Consent
from apps.visitors.models import Visitor
from apps.visits.models import Visit


class ReportsAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="rep_admin",
            email="rep_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.security = User.objects.create_user(
            username="rep_sec",
            email="rep_sec@example.test",
            password="StrongPass!123",
            role=User.Role.SECURITY_STAFF,
        )
        self.lab_staff = User.objects.create_user(
            username="rep_lab",
            email="rep_lab@example.test",
            password="StrongPass!123",
            role=User.Role.LAB_STAFF,
        )
        self.visitor = Visitor.objects.create(
            full_name="Report Guest",
            email="rep@example.test",
            organization="GridLab",
            host_name="Dr. Sen",
            data_processing_consent=True,
        )
        Consent.objects.create(
            visitor=self.visitor,
            data_processing_consent=True,
            voice_processing_consent=True,
            photo_consent=False,
            consent_text_version="v1.0",
        )
        Visit.objects.create(
            visitor=self.visitor,
            purpose="Power quality review",
            purpose_category=Visit.PurposeCategory.RESEARCH_COLLABORATION,
            status=Visit.Status.APPROVED,
        )

    def test_summary_csv_and_pdf_exports(self):
        self.client.force_authenticate(user=self.security)
        sec_resp = self.client.get("/api/v1/reports/summary/")
        self.assertEqual(sec_resp.status_code, 403)

        self.client.force_authenticate(user=self.lab_staff)
        summary_resp = self.client.get("/api/v1/reports/summary/")
        self.assertEqual(summary_resp.status_code, 200)
        self.assertEqual(summary_resp.data["total_visits"], 1)
        self.assertEqual(summary_resp.data["status_counts"]["APPROVED"], 1)
        self.assertEqual(summary_resp.data["consent_metrics"]["voice_opt_ins"], 1)

        self.client.force_authenticate(user=self.admin)
        csv_resp = self.client.get("/api/v1/reports/export/csv/")
        self.assertEqual(csv_resp.status_code, 200)
        self.assertIn("text/csv", csv_resp["Content-Type"])
        self.assertIn("Report Guest", csv_resp.content.decode("utf-8"))

        pdf_resp = self.client.get("/api/v1/reports/export/pdf/")
        self.assertEqual(pdf_resp.status_code, 200)
        self.assertEqual(pdf_resp["Content-Type"], "application/pdf")
        self.assertTrue(pdf_resp.content.startswith(b"%PDF"))

    def test_all_seven_reports_filters_filenames_rbac_pii_exclusion_empty_and_audit(self):
        from datetime import date, timedelta
        from django.utils import timezone
        from apps.auditlogs.models import AuditLog

        sensitive_visitor = Visitor.objects.create(
            full_name="Karthik Subramanian",
            email="secret-karthik@example.test",
            phone="+91-99999-88888",
            organization="Anna University",
            host_name="Dr. Sen",
            photo_consent=True,
            photo_path="visitor_photos/secret.jpg",
            data_processing_consent=True,
        )
        now = timezone.now()
        Visit.objects.create(
            visitor=sensitive_visitor,
            purpose="Inverter harmonic measurement",
            purpose_category=Visit.PurposeCategory.MAINTENANCE,
            check_in_time=now - timedelta(minutes=30),
            status=Visit.Status.CHECKED_IN,
        )

        # Lab staff allowed daily/monthly/check-in-out/currently-inside/purpose/organization
        self.client.force_authenticate(user=self.lab_staff)
        for path in (
            "/api/reports/daily/",
            "/api/reports/monthly/",
            "/api/reports/check-in-out/",
            "/api/reports/currently-inside/",
            "/api/reports/purpose/",
            "/api/reports/organization/",
        ):
            resp = self.client.get(path)
            self.assertEqual(resp.status_code, 200, f"Failed {path}")
            body_text = str(resp.data)
            self.assertNotIn("secret-karthik@example.test", body_text)
            self.assertNotIn("99999-88888", body_text)
            self.assertNotIn("visitor_photos/secret.jpg", body_text)

        # Lab staff blocked from audit-activity report & audit-activity export
        self.assertEqual(self.client.get("/api/reports/audit-activity/").status_code, 403)
        self.assertEqual(
            self.client.get("/api/reports/export/csv/?report_type=audit_activity").status_code,
            403,
        )

        # Admin can access audit-activity and filter by organization, purpose, status, date range
        self.client.force_authenticate(user=self.admin)
        audit_resp = self.client.get("/api/reports/audit-activity/")
        self.assertEqual(audit_resp.status_code, 200)
        self.assertEqual(audit_resp.data["report_type"], "audit_activity")

        filtered = self.client.get(
            f"/api/reports/check-in-out/?organization=Anna&purpose=harmonic&status=CHECKED_IN&date_from={date.today().isoformat()}&date_to={date.today().isoformat()}"
        )
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(filtered.data["total_count"], 1)
        self.assertEqual(filtered.data["results"][0]["organization"], "Anna University")

        # Filename includes report type and date; no unnecessary PII in CSV/PDF
        today_str = date.today().isoformat()
        csv_dl = self.client.get("/api/reports/export/csv/?report_type=check_in_out")
        self.assertEqual(csv_dl.status_code, 200)
        self.assertIn(
            f"guestra-check-in-out-report-{today_str}.csv",
            csv_dl["Content-Disposition"],
        )
        csv_text = csv_dl.content.decode("utf-8")
        self.assertIn("Karthik Subramanian", csv_text)
        self.assertNotIn("secret-karthik@example.test", csv_text)
        self.assertNotIn("99999-88888", csv_text)

        pdf_dl = self.client.get("/api/reports/export/pdf/?report_type=currently_inside")
        self.assertEqual(pdf_dl.status_code, 200)
        self.assertIn(
            f"guestra-currently-inside-report-{today_str}.pdf",
            pdf_dl["Content-Disposition"],
        )
        self.assertTrue(pdf_dl.content.startswith(b"%PDF"))

        # Empty results handled gracefully in JSON, CSV, and PDF
        empty_json = self.client.get("/api/reports/daily/?organization=NonExistentOrgXYZ")
        self.assertEqual(empty_json.status_code, 200)
        self.assertEqual(empty_json.data["total_count"], 0)
        self.assertEqual(empty_json.data["results"], [])

        empty_csv = self.client.get("/api/reports/export/csv/?organization=NonExistentOrgXYZ")
        self.assertEqual(empty_csv.status_code, 200)
        self.assertIn("Visit ID,Visitor Name", empty_csv.content.decode("utf-8"))

        empty_pdf = self.client.get("/api/reports/export/pdf/?organization=NonExistentOrgXYZ")
        self.assertEqual(empty_pdf.status_code, 200)
        self.assertTrue(empty_pdf.content.startswith(b"%PDF"))

        # Report generation & export audit logs created
        self.assertTrue(AuditLog.objects.filter(action="REPORT_GENERATED").exists())
        self.assertTrue(AuditLog.objects.filter(action="REPORT_EXPORTED").exists())
