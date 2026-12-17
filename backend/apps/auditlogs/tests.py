from django.core.exceptions import ValidationError
from django.test import TestCase

from apps.accounts.models import User

from .models import AuditLog


class AuditLogModelTests(TestCase):
    def setUp(self):
        self.admin_user = User.objects.create_user(
            username="audit_admin",
            email="audit_admin@example.test",
            password="TestPass!99999",
            role=User.Role.ADMIN,
        )

    def test_create_audit_log_and_immutability(self):
        entry = AuditLog(
            user=self.admin_user,
            action="VISIT_APPROVED",
            entity_type="Visit",
            entity_id="00000000-0000-0000-0000-000000000001",
            metadata={"previous_status": "PENDING", "new_status": "APPROVED"},
            ip_address="127.0.0.1",
        )
        entry.full_clean()
        entry.save()

        self.assertIsNotNone(entry.created_at)

        entry.action = "TAMPERED_ACTION"
        with self.assertRaises(ValidationError):
            entry.save()

    def test_system_audit_log_without_user_allowed(self):
        entry = AuditLog(
            user=None,
            action="QR_PASS_EXPIRED",
            entity_type="QRPass",
            entity_id="00000000-0000-0000-0000-000000000002",
        )
        entry.full_clean()
        entry.save()
        self.assertIsNone(entry.user)

    def test_sensitive_metadata_keys_rejected(self):
        entry = AuditLog(
            user=self.admin_user,
            action="USER_LOGIN",
            entity_type="User",
            entity_id=str(self.admin_user.id),
            metadata={"password": "should-never-be-logged"},
        )
        with self.assertRaises(ValidationError):
            entry.full_clean()

    def test_blank_action_or_entity_rejected(self):
        entry = AuditLog(
            user=self.admin_user,
            action="   ",
            entity_type="Visit",
        )
        with self.assertRaises(ValidationError):
            entry.full_clean()


class AuditLogAPITests(TestCase):
    def setUp(self):
        from rest_framework.test import APIClient

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="log_admin",
            email="log_admin@example.test",
            password="StrongPass!123",
            role=User.Role.ADMIN,
        )
        self.auditor = User.objects.create_user(
            username="log_auditor",
            email="log_auditor@example.test",
            password="StrongPass!123",
            role=User.Role.AUDITOR,
        )
        self.lab_staff = User.objects.create_user(
            username="log_lab",
            email="log_lab@example.test",
            password="StrongPass!123",
            role=User.Role.LAB_STAFF,
        )
        AuditLog.objects.create(
            user=self.admin,
            action="LOGIN_SUCCESS",
            entity_type="User",
            entity_id=str(self.admin.id),
            metadata={"role": "ADMIN"},
        )

    def test_admin_and_auditor_can_read_logs_but_lab_staff_cannot(self):
        self.client.force_authenticate(user=self.lab_staff)
        self.assertEqual(self.client.get("/api/v1/auditlogs/").status_code, 403)

        self.client.force_authenticate(user=self.auditor)
        aud_resp = self.client.get("/api/v1/auditlogs/?action=LOGIN_SUCCESS")
        self.assertEqual(aud_resp.status_code, 200)
        self.assertEqual(aud_resp.data["count"], 1)
        self.assertEqual(aud_resp.data["results"][0]["actor_username"], "log_admin")

    def test_audit_log_blocks_delete_bulk_update_and_nested_secret_metadata(self):
        entry = AuditLog.objects.first()
        with self.assertRaises(ValidationError):
            entry.delete()
        with self.assertRaises(ValidationError):
            AuditLog.objects.filter(id=entry.id).update(action="TAMPERED")
        with self.assertRaises(ValidationError):
            AuditLog.objects.filter(id=entry.id).delete()

        nested_secret = AuditLog(
            user=self.admin,
            action="TEST_EVENT",
            entity_type="User",
            metadata={"details": {"refresh_token": "secret-jwt"}},
        )
        with self.assertRaises(ValidationError):
            nested_secret.full_clean()
