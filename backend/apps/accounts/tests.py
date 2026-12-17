from types import SimpleNamespace

from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.test import TestCase
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.test import APIClient, APIRequestFactory, force_authenticate
from rest_framework.views import APIView

from apps.auditlogs.models import AuditLog

from .models import User
from .permissions import (
    CanApproveVisitors,
    CanCaptureConsentedPhoto,
    CanCheckInOutVisitors,
    CanManageUsers,
    CanScanQRCodes,
    CanViewApprovedVisitors,
    CanViewAuditLogs,
    CanViewComplianceRecords,
    CanViewReports,
    CanViewVisitorHistory,
    Capability,
    DenyAuditorWrites,
    get_user_permissions,
    user_has_permission,
)
from .serializers import validate_account_password


class UserModelTests(TestCase):
    def test_create_user_with_roles_and_hashed_password(self):
        test_secret = "TestPass!98765"
        user = User.objects.create_user(
            username="sec_operator",
            email="SEC@EXAMPLE.TEST",
            password=test_secret,
            first_name="Asha",
            last_name="Rao",
            role=User.Role.SECURITY_STAFF,
        )
        user.full_clean()

        self.assertIsNotNone(user.id)
        self.assertEqual(user.role, User.Role.SECURITY_STAFF)
        self.assertEqual(user.email, "sec@example.test")
        self.assertTrue(user.is_active)
        self.assertTrue(user.check_password(test_secret))
        self.assertNotEqual(user.password, test_secret)
        self.assertNotIn(test_secret, str(user))
        self.assertIsNotNone(user.created_at)
        self.assertIsNotNone(user.updated_at)

    def test_all_expected_roles_exist(self):
        self.assertEqual(
            set(User.Role.values),
            {"ADMIN", "SECURITY_STAFF", "LAB_STAFF", "AUDITOR"},
        )

    def test_unique_email_enforced(self):
        User.objects.create_user(
            username="user_one",
            email="duplicate@example.test",
            password="TestPass!12345",
            role=User.Role.LAB_STAFF,
        )
        with self.assertRaises(IntegrityError):
            User.objects.create_user(
                username="user_two",
                email="duplicate@example.test",
                password="TestPass!12345",
                role=User.Role.AUDITOR,
            )

    def test_invalid_role_rejected(self):
        user = User(
            username="bad_role_user",
            email="badrole@example.test",
            role="SUPER_ROOT",
        )
        user.set_password("TestPass!12345")
        with self.assertRaises(ValidationError):
            user.full_clean()

    def test_password_validation_rules(self):
        user = User(username="policy_user", email="policy@example.test")
        for weak_pw in ("short", "123456789", "password", "policy_user123"):
            with self.assertRaises(serializers.ValidationError):
                validate_account_password(weak_pw, user=user)

        # Strong password passes without raising.
        validate_account_password("Gstr!Lab#9482x", user=user)


class AuthenticationEndpointTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.password = "StrongLabPass!42"
        self.admin = User.objects.create_user(
            username="lab_admin",
            email="admin@example.test",
            password=self.password,
            first_name="Admin",
            last_name="User",
            role=User.Role.ADMIN,
        )
        self.inactive_user = User.objects.create_user(
            username="disabled_staff",
            email="disabled@example.test",
            password=self.password,
            role=User.Role.LAB_STAFF,
            is_active=False,
        )

    def tearDown(self):
        cache.clear()

    def test_login_success_returns_tokens_safe_profile_and_audit_log(self):
        response = self.client.post(
            "/api/auth/login/",
            {"username": "lab_admin", "password": self.password},
            format="json",
            REMOTE_ADDR="10.0.0.15",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertEqual(response.data["user"]["username"], "lab_admin")
        self.assertEqual(response.data["user"]["role"], User.Role.ADMIN)
        self.assertNotIn("password", response.data["user"])
        self.assertNotIn(self.password, str(response.data))

        audit = AuditLog.objects.get(action="LOGIN_SUCCESS", user=self.admin)
        self.assertEqual(audit.entity_type, "User")
        self.assertEqual(audit.entity_id, str(self.admin.id))
        self.assertEqual(audit.ip_address, "10.0.0.15")

    def test_login_failure_generic_message_and_audit_log(self):
        resp_wrong_pw = self.client.post(
            "/api/auth/login/",
            {"username": "lab_admin", "password": "WrongPassword!99"},
            format="json",
            REMOTE_ADDR="10.0.0.21",
        )
        resp_unknown = self.client.post(
            "/api/auth/login/",
            {"username": "nobody", "password": "WrongPassword!99"},
            format="json",
            REMOTE_ADDR="10.0.0.22",
        )
        resp_inactive = self.client.post(
            "/api/auth/login/",
            {"username": "disabled_staff", "password": self.password},
            format="json",
            REMOTE_ADDR="10.0.0.23",
        )

        for resp in (resp_wrong_pw, resp_unknown, resp_inactive):
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
            self.assertEqual(resp.data["detail"], "Invalid credentials.")

        failed_logs = AuditLog.objects.filter(action="LOGIN_FAILED")
        self.assertEqual(failed_logs.count(), 3)
        for log in failed_logs:
            self.assertNotIn("password", log.metadata)

    def test_login_rate_limiting_blocks_repeated_attempts(self):
        for idx in range(5):
            resp = self.client.post(
                "/api/auth/login/",
                {"username": "lab_admin", "password": f"BadPass!{idx}"},
                format="json",
                REMOTE_ADDR="192.168.1.99",
            )
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

        throttled = self.client.post(
            "/api/auth/login/",
            {"username": "lab_admin", "password": self.password},
            format="json",
            REMOTE_ADDR="192.168.1.99",
        )
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_refresh_token_rotates_and_rejects_reused_or_inactive(self):
        login_resp = self.client.post(
            "/api/auth/login/",
            {"username": "lab_admin", "password": self.password},
            format="json",
        )
        old_refresh = login_resp.data["refresh"]

        refresh_resp = self.client.post(
            "/api/auth/refresh/",
            {"refresh": old_refresh},
            format="json",
        )
        self.assertEqual(refresh_resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", refresh_resp.data)
        self.assertIn("refresh", refresh_resp.data)
        new_refresh = refresh_resp.data["refresh"]
        self.assertNotEqual(new_refresh, old_refresh)

        # Blacklisted old refresh token must be rejected.
        reused_resp = self.client.post(
            "/api/auth/refresh/",
            {"refresh": old_refresh},
            format="json",
        )
        self.assertEqual(reused_resp.status_code, status.HTTP_401_UNAUTHORIZED)

        # Deactivated user cannot refresh with remaining token.
        self.admin.is_active = False
        self.admin.save(update_fields=["is_active"])
        inactive_refresh = self.client.post(
            "/api/auth/refresh/",
            {"refresh": new_refresh},
            format="json",
        )
        self.assertEqual(inactive_refresh.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_blacklists_token_and_creates_audit_log(self):
        login_resp = self.client.post(
            "/api/auth/login/",
            {"username": "lab_admin", "password": self.password},
            format="json",
        )
        access = login_resp.data["access"]
        refresh = login_resp.data["refresh"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        logout_resp = self.client.post(
            "/api/auth/logout/",
            {"refresh": refresh},
            format="json",
            REMOTE_ADDR="10.0.0.50",
        )
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(
            AuditLog.objects.filter(action="LOGOUT", user=self.admin, ip_address="10.0.0.50").exists()
        )

        # Refreshing with blacklisted token fails.
        self.client.credentials()
        refresh_after_logout = self.client.post(
            "/api/auth/refresh/",
            {"refresh": refresh},
            format="json",
        )
        self.assertEqual(refresh_after_logout.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_rejects_other_users_refresh_token(self):
        other_user = User.objects.create_user(
            username="other_staff",
            email="other@example.test",
            password=self.password,
            role=User.Role.LAB_STAFF,
        )
        admin_login = self.client.post(
            "/api/auth/login/",
            {"username": "lab_admin", "password": self.password},
            format="json",
        )
        other_login = self.client.post(
            "/api/auth/login/",
            {"username": other_user.username, "password": self.password},
            format="json",
        )

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {other_login.data['access']}")
        resp = self.client.post(
            "/api/auth/logout/",
            {"refresh": admin_login.data["refresh"]},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_me_endpoint_returns_safe_profile_and_rejects_unauthenticated(self):
        unauth_resp = self.client.get("/api/auth/me/")
        self.assertEqual(unauth_resp.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.credentials(HTTP_AUTHORIZATION="Bearer invalid.token.value")
        bad_token_resp = self.client.get("/api/auth/me/")
        self.assertEqual(bad_token_resp.status_code, status.HTTP_401_UNAUTHORIZED)

        login_resp = self.client.post(
            "/api/auth/login/",
            {"username": "lab_admin", "password": self.password},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['access']}")
        me_resp = self.client.get("/api/auth/me/")
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.data["username"], "lab_admin")
        self.assertEqual(me_resp.data["role"], User.Role.ADMIN)
        self.assertIn(Capability.FULL_ACCESS, me_resp.data["permissions"])
        self.assertNotIn("password", me_resp.data)


class _DummyProtectedView(APIView):
    """Test-only view factory helper for exercising DRF permission classes."""

    permission_classes = []

    def get(self, request):
        return Response({"ok": True})

    def post(self, request):
        return Response({"ok": True})

    def patch(self, request):
        return Response({"ok": True})


class _DummyPhotoCaptureView(APIView):
    permission_classes = [CanCaptureConsentedPhoto]
    photo_consent = False

    def post(self, request):
        visitor_obj = SimpleNamespace(photo_consent=self.photo_consent)
        self.check_object_permissions(request, visitor_obj)
        return Response({"captured": True})


class RoleBasedPermissionTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        pw = "RoleTestPass!123"
        self.admin = User.objects.create_user(
            username="rbac_admin", email="rbac_admin@example.test", password=pw, role=User.Role.ADMIN
        )
        self.security = User.objects.create_user(
            username="rbac_sec", email="rbac_sec@example.test", password=pw, role=User.Role.SECURITY_STAFF
        )
        self.lab = User.objects.create_user(
            username="rbac_lab", email="rbac_lab@example.test", password=pw, role=User.Role.LAB_STAFF
        )
        self.auditor = User.objects.create_user(
            username="rbac_auditor", email="rbac_aud@example.test", password=pw, role=User.Role.AUDITOR
        )

    def _call(self, perm_cls, user, method="get"):
        view = _DummyProtectedView.as_view(permission_classes=[perm_cls])
        req = getattr(self.factory, method)("/test-rbac/")
        if user is not None:
            force_authenticate(req, user=user)
        return view(req)

    def test_unauthorized_access_blocked_on_all_endpoints(self):
        unauth_logout = APIClient().post("/api/auth/logout/", {"refresh": "x"}, format="json")
        self.assertEqual(unauth_logout.status_code, status.HTTP_401_UNAUTHORIZED)

        for perm_cls in (
            CanManageUsers,
            CanApproveVisitors,
            CanViewReports,
            CanViewAuditLogs,
            CanViewComplianceRecords,
            CanViewApprovedVisitors,
            CanScanQRCodes,
            CanCheckInOutVisitors,
            CanViewVisitorHistory,
        ):
            resp = self._call(perm_cls, None, "get")
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_admin_permissions(self):
        self.assertIn(Capability.MANAGE_USERS, get_user_permissions(self.admin))
        self.assertEqual(self._call(CanManageUsers, self.admin, "post").status_code, 200)
        self.assertEqual(self._call(CanApproveVisitors, self.admin, "post").status_code, 200)
        self.assertEqual(self._call(CanViewReports, self.admin, "get").status_code, 200)
        self.assertEqual(self._call(CanViewAuditLogs, self.admin, "get").status_code, 200)
        self.assertEqual(self._call(CanCheckInOutVisitors, self.admin, "post").status_code, 200)

    def test_security_staff_permissions_and_photo_consent_gate(self):
        self.assertEqual(self._call(CanViewApprovedVisitors, self.security, "get").status_code, 200)
        self.assertEqual(self._call(CanScanQRCodes, self.security, "post").status_code, 200)
        self.assertEqual(self._call(CanCheckInOutVisitors, self.security, "post").status_code, 200)

        # Denied admin, lab-report, and audit-log capabilities
        self.assertEqual(self._call(CanApproveVisitors, self.security, "post").status_code, 403)
        self.assertEqual(self._call(CanManageUsers, self.security, "post").status_code, 403)
        self.assertEqual(self._call(CanViewReports, self.security, "get").status_code, 403)
        self.assertEqual(self._call(CanViewAuditLogs, self.security, "get").status_code, 403)

        # Photo capture allowed ONLY when photo_consent is True
        photo_view_consented = _DummyPhotoCaptureView.as_view(photo_consent=True)
        req_with_consent = self.factory.post("/test-photo/")
        force_authenticate(req_with_consent, user=self.security)
        self.assertEqual(photo_view_consented(req_with_consent).status_code, 200)

        photo_view_no_consent = _DummyPhotoCaptureView.as_view(photo_consent=False)
        req_without_consent = self.factory.post("/test-photo/")
        force_authenticate(req_without_consent, user=self.security)
        self.assertEqual(photo_view_no_consent(req_without_consent).status_code, 403)

    def test_lab_staff_permissions(self):
        self.assertEqual(self._call(CanViewVisitorHistory, self.lab, "get").status_code, 200)
        self.assertEqual(self._call(CanViewReports, self.lab, "get").status_code, 200)

        # Denied write/admin/security/audit capabilities
        self.assertEqual(self._call(CanViewVisitorHistory, self.lab, "post").status_code, 403)
        self.assertEqual(self._call(CanApproveVisitors, self.lab, "post").status_code, 403)
        self.assertEqual(self._call(CanManageUsers, self.lab, "get").status_code, 403)
        self.assertEqual(self._call(CanScanQRCodes, self.lab, "post").status_code, 403)
        self.assertEqual(self._call(CanViewAuditLogs, self.lab, "get").status_code, 403)

    def test_auditor_read_only_and_compliance_permissions(self):
        self.assertEqual(self._call(CanViewAuditLogs, self.auditor, "get").status_code, 200)
        self.assertEqual(self._call(CanViewComplianceRecords, self.auditor, "get").status_code, 200)

        # Auditor has ZERO modification permissions
        self.assertEqual(self._call(CanViewAuditLogs, self.auditor, "post").status_code, 403)
        self.assertEqual(self._call(DenyAuditorWrites, self.auditor, "post").status_code, 403)
        self.assertEqual(self._call(DenyAuditorWrites, self.auditor, "patch").status_code, 403)
        self.assertEqual(self._call(CanApproveVisitors, self.auditor, "post").status_code, 403)
        self.assertEqual(self._call(CanManageUsers, self.auditor, "get").status_code, 403)
        self.assertEqual(self._call(CanCheckInOutVisitors, self.auditor, "post").status_code, 403)

        self.assertFalse(user_has_permission(self.auditor, Capability.APPROVE_VISITORS))
        self.assertTrue(user_has_permission(self.auditor, Capability.VIEW_AUDIT_LOGS))
