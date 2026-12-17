"""Authentication and current-user profile views with audit logging."""

from ipaddress import ip_address as parse_ip_address

from django.contrib.auth import authenticate
from django.contrib.auth.models import update_last_login
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenRefreshView

from apps.auditlogs.models import AuditLog

from .models import User
from .serializers import (
    CustomTokenRefreshSerializer,
    LoginSerializer,
    LogoutSerializer,
    UserProfileSerializer,
    build_tokens_for_user,
)
from .throttles import LoginRateThrottle


def _get_client_ip(request) -> str | None:
    """Extract and validate client IP address from request headers/meta."""
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR", "")
    raw_ip = forwarded_for.split(",")[0].strip() if forwarded_for else request.META.get("REMOTE_ADDR")
    if not raw_ip:
        return None
    try:
        return str(parse_ip_address(raw_ip))
    except ValueError:
        return None


def _record_auth_audit(
    *,
    action: str,
    user: User | None,
    entity_id: str,
    metadata: dict,
    ip_address: str | None,
) -> None:
    """Persist an immutable AuditLog entry for authentication events."""
    entry = AuditLog(
        user=user,
        action=action,
        entity_type="User",
        entity_id=entity_id,
        metadata=metadata,
        ip_address=ip_address,
    )
    entry.full_clean()
    entry.save()


class LoginView(APIView):
    """Authenticate a user and issue JWT access/refresh tokens."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        username = serializer.validated_data["username"]
        password = serializer.validated_data["password"]
        client_ip = _get_client_ip(request)

        user = authenticate(request=request, username=username, password=password)
        if user is None:
            matched = User.objects.filter(username=username).first()
            reason = "inactive_account" if (matched and not matched.is_active) else "invalid_credentials"
            _record_auth_audit(
                action="LOGIN_FAILED",
                user=matched,
                entity_id=str(matched.id) if matched else "",
                metadata={"attempted_username": username, "reason": reason},
                ip_address=client_ip,
            )
            return Response(
                {"detail": "Invalid credentials."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        update_last_login(None, user)
        tokens = build_tokens_for_user(user)
        _record_auth_audit(
            action="LOGIN_SUCCESS",
            user=user,
            entity_id=str(user.id),
            metadata={"role": user.role},
            ip_address=client_ip,
        )
        return Response(
            {
                **tokens,
                "user": UserProfileSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


class RefreshTokenView(TokenRefreshView):
    """Refresh an access token using a valid, non-blacklisted refresh token."""

    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = CustomTokenRefreshSerializer


class LogoutView(APIView):
    """Blacklist the user's refresh token and record a LOGOUT audit event."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = LogoutSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        serializer.save()

        _record_auth_audit(
            action="LOGOUT",
            user=request.user,
            entity_id=str(request.user.id),
            metadata={"role": request.user.role},
            ip_address=_get_client_ip(request),
        )
        return Response(
            {"detail": "Successfully logged out."},
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    """Return the authenticated user's safe profile and role permissions."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not request.user.is_active:
            return Response(
                {"detail": "User account is inactive."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(
            UserProfileSerializer(request.user).data,
            status=status.HTTP_200_OK,
        )
