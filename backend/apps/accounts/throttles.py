"""Custom DRF throttles for authentication and public kiosk/AI endpoints."""

from rest_framework.throttling import SimpleRateThrottle


class LoginRateThrottle(SimpleRateThrottle):
    """Rate-limit repeated login attempts per client IP address."""

    scope = "login"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {"scope": self.scope, "ident": ident}


class KioskRateThrottle(SimpleRateThrottle):
    """Rate-limit unauthenticated kiosk registration, consent, and data-request calls."""

    scope = "kiosk"

    def get_cache_key(self, request, view):
        if request.user and request.user.is_authenticated:
            return None
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {"scope": self.scope, "ident": ident}


class AIExtractRateThrottle(SimpleRateThrottle):
    """Rate-limit public AI extraction requests per client IP to protect Gemini quota."""

    scope = "ai_extract"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {"scope": self.scope, "ident": ident}


class PresenceRateThrottle(SimpleRateThrottle):
    """Allow continuous local camera presence checks without exhausting kiosk/Gemini quotas."""

    scope = "presence"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {"scope": self.scope, "ident": ident}
