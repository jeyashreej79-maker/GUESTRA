"""Serializers for authentication, password validation, and safe user profiles."""

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from .models import User
from .permissions import get_user_permissions


def validate_account_password(password: str, user: User | None = None) -> None:
    """Run Django's configured password validators and raise DRF ValidationError on failure."""
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({"password": list(exc.messages)}) from exc


def build_tokens_for_user(user: User) -> dict[str, str]:
    """Issue JWT refresh and access tokens carrying safe role claims."""
    refresh = RefreshToken.for_user(user)
    refresh["username"] = user.username
    refresh["role"] = user.role
    return {
        "refresh": str(refresh),
        "access": str(refresh.access_token),
    }


class UserProfileSerializer(serializers.ModelSerializer):
    """Read-only safe user profile serializer (never exposes password or secrets)."""

    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "role",
            "is_active",
            "permissions",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_permissions(self, obj: User) -> list[str]:
        return get_user_permissions(obj)


class LoginSerializer(serializers.Serializer):
    """Validates login credential input shape."""

    username = serializers.CharField(required=True, allow_blank=False, trim_whitespace=True)
    password = serializers.CharField(
        required=True,
        allow_blank=False,
        write_only=True,
        style={"input_type": "password"},
    )


class CustomTokenRefreshSerializer(TokenRefreshSerializer):
    """Extends SimpleJWT refresh validation to reject deactivated users."""

    def validate(self, attrs):
        try:
            token = self.token_class(attrs["refresh"])
            user_id = token.get("user_id")
            user = User.objects.filter(id=user_id).first()
            if not user or not user.is_active:
                raise AuthenticationFailed("User account is inactive or unavailable.")
        except TokenError as exc:
            raise AuthenticationFailed("Invalid refresh token.") from exc
        return super().validate(attrs)


class LogoutSerializer(serializers.Serializer):
    """Validates and blacklists the caller's refresh token on logout."""

    refresh = serializers.CharField(required=True, allow_blank=False, write_only=True)

    def validate_refresh(self, value: str) -> str:
        request = self.context["request"]
        try:
            token = RefreshToken(value)
        except TokenError as exc:
            raise serializers.ValidationError("Invalid or expired refresh token.") from exc

        token_user_id = str(token.get("user_id", ""))
        if token_user_id != str(request.user.id):
            raise serializers.ValidationError("Refresh token does not belong to the current user.")

        self._validated_token = token
        return value

    def save(self, **kwargs):
        try:
            self._validated_token.blacklist()
        except TokenError as exc:
            raise serializers.ValidationError({"refresh": "Token could not be blacklisted."}) from exc
