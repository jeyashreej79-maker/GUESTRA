"""Role-based access control (RBAC) capability matrix and DRF permission classes."""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from .models import User


class Capability:
    FULL_ACCESS = "full_access"
    APPROVE_VISITORS = "approve_visitors"
    VIEW_REPORTS = "view_reports"
    VIEW_PERMITTED_REPORTS = "view_permitted_reports"
    MANAGE_USERS = "manage_users"
    VIEW_AUDIT_LOGS = "view_audit_logs"
    VIEW_APPROVED_VISITORS = "view_approved_visitors"
    SCAN_QR_CODES = "scan_qr_codes"
    CHECKIN_CHECKOUT_VISITORS = "checkin_checkout_visitors"
    CAPTURE_CONSENTED_PHOTO = "capture_consented_photo"
    VIEW_AUTHORIZED_VISITOR_HISTORY = "view_authorized_visitor_history"
    VIEW_COMPLIANCE_RECORDS = "view_compliance_records"


ROLE_PERMISSIONS = {
    User.Role.ADMIN: frozenset(
        {
            Capability.FULL_ACCESS,
            Capability.APPROVE_VISITORS,
            Capability.VIEW_REPORTS,
            Capability.VIEW_PERMITTED_REPORTS,
            Capability.MANAGE_USERS,
            Capability.VIEW_AUDIT_LOGS,
            Capability.VIEW_APPROVED_VISITORS,
            Capability.SCAN_QR_CODES,
            Capability.CHECKIN_CHECKOUT_VISITORS,
            Capability.CAPTURE_CONSENTED_PHOTO,
            Capability.VIEW_AUTHORIZED_VISITOR_HISTORY,
            Capability.VIEW_COMPLIANCE_RECORDS,
        }
    ),
    User.Role.SECURITY_STAFF: frozenset(
        {
            Capability.VIEW_APPROVED_VISITORS,
            Capability.SCAN_QR_CODES,
            Capability.CHECKIN_CHECKOUT_VISITORS,
            Capability.CAPTURE_CONSENTED_PHOTO,
        }
    ),
    User.Role.LAB_STAFF: frozenset(
        {
            Capability.VIEW_AUTHORIZED_VISITOR_HISTORY,
            Capability.VIEW_PERMITTED_REPORTS,
        }
    ),
    User.Role.AUDITOR: frozenset(
        {
            Capability.VIEW_AUDIT_LOGS,
            Capability.VIEW_COMPLIANCE_RECORDS,
        }
    ),
}


def get_user_permissions(user) -> list[str]:
    """Return sorted capability identifiers granted to the user's role."""
    if not user or not user.is_authenticated or not user.is_active:
        return []
    return sorted(ROLE_PERMISSIONS.get(user.role, frozenset()))


def user_has_permission(user, capability: str) -> bool:
    """Check whether an active authenticated user has the given capability."""
    if not user or not user.is_authenticated or not user.is_active:
        return False
    role_caps = ROLE_PERMISSIONS.get(user.role, frozenset())
    return Capability.FULL_ACCESS in role_caps or capability in role_caps


class BaseCapabilityPermission(BasePermission):
    """Base DRF permission enforcing authentication, active status, capability, and auditor read-only rule."""

    required_capability: str | None = None
    required_any_capabilities: tuple[str, ...] = ()
    read_only_only: bool = False

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False

        # Auditors never have modification permissions.
        if user.role == User.Role.AUDITOR and request.method not in SAFE_METHODS:
            return False

        if self.read_only_only and request.method not in SAFE_METHODS:
            return False

        if self.required_capability:
            return user_has_permission(user, self.required_capability)

        if self.required_any_capabilities:
            return any(
                user_has_permission(user, cap) for cap in self.required_any_capabilities
            )

        return False


class IsAdmin(BasePermission):
    """Allow access strictly to active ADMIN users."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role == User.Role.ADMIN
        )


class IsSecurityStaff(BasePermission):
    """Allow access strictly to active SECURITY_STAFF users."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role == User.Role.SECURITY_STAFF
        )


class IsLabStaff(BasePermission):
    """Allow access strictly to active LAB_STAFF users."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role == User.Role.LAB_STAFF
        )


class IsAuditor(BasePermission):
    """Allow read-only access strictly to active AUDITOR users."""

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.role == User.Role.AUDITOR
            and request.method in SAFE_METHODS
        )


class DenyAuditorWrites(BasePermission):
    """Explicit guard blocking any write/modification attempt by AUDITOR users."""

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if user.role == User.Role.AUDITOR and request.method not in SAFE_METHODS:
            return False
        return True


class CanManageUsers(BaseCapabilityPermission):
    required_capability = Capability.MANAGE_USERS


class CanApproveVisitors(BaseCapabilityPermission):
    required_capability = Capability.APPROVE_VISITORS


class CanViewReports(BaseCapabilityPermission):
    required_any_capabilities = (
        Capability.VIEW_REPORTS,
        Capability.VIEW_PERMITTED_REPORTS,
    )
    read_only_only = True


class CanViewAuditLogs(BaseCapabilityPermission):
    required_capability = Capability.VIEW_AUDIT_LOGS
    read_only_only = True


class CanViewComplianceRecords(BaseCapabilityPermission):
    required_capability = Capability.VIEW_COMPLIANCE_RECORDS
    read_only_only = True


class CanViewApprovedVisitors(BaseCapabilityPermission):
    required_capability = Capability.VIEW_APPROVED_VISITORS
    read_only_only = True


class CanScanQRCodes(BaseCapabilityPermission):
    required_capability = Capability.SCAN_QR_CODES


class CanCheckInOutVisitors(BaseCapabilityPermission):
    required_capability = Capability.CHECKIN_CHECKOUT_VISITORS


class CanViewVisitorHistory(BaseCapabilityPermission):
    required_capability = Capability.VIEW_AUTHORIZED_VISITOR_HISTORY
    read_only_only = True


class CanCaptureConsentedPhoto(BaseCapabilityPermission):
    """Allow ADMIN or SECURITY_STAFF to capture photos only when visitor photo consent exists."""

    required_capability = Capability.CAPTURE_CONSENTED_PHOTO

    def has_object_permission(self, request, view, obj):
        if not self.has_permission(request, view):
            return False
        # Support Visitor instances directly or objects linked to a visitor (e.g., Visit).
        if hasattr(obj, "photo_consent"):
            return bool(obj.photo_consent)
        visitor = getattr(obj, "visitor", None)
        return bool(visitor and getattr(visitor, "photo_consent", False))
