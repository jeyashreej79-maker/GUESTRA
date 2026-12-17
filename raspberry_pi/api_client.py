"""Resilient HTTP client for GUESTRA backend security and consented photo endpoints."""

import logging
import time
from typing import Any

import requests

try:
    from .config import PiClientConfig
except ImportError:  # pragma: no cover
    from config import PiClientConfig

logger = logging.getLogger("guestra.raspberry_pi.api")

TRANSIENT_STATUS_CODES = {502, 503, 504}


class ApiClientError(Exception):
    """Raised when the backend request fails or cannot be completed."""

    def __init__(self, message: str, status_code: int | None = None, payload: dict | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.payload = payload or {}


class GuestraPiApiClient:
    """
    Communicates with the GUESTRA Django backend using JWT auth,
    timeouts, exponential-backoff retries, and PII-free logging.
    """

    def __init__(self, config: PiClientConfig, session: requests.Session | None = None):
        self.config = config
        self.session = session or requests.Session()
        self._access_token: str = ""
        self._refresh_token: str = ""

    def _url(self, path: str) -> str:
        return f"{self.config.backend_url}{path}"

    def _request_with_retry(
        self,
        method: str,
        path: str,
        *,
        auth_required: bool = True,
        retry_auth: bool = True,
        **kwargs,
    ) -> requests.Response:
        if auth_required and not self._access_token:
            self.authenticate()

        attempts = self.config.max_retries + 1
        last_exc: Exception | None = None

        for attempt in range(attempts):
            headers = dict(kwargs.pop("headers", {}) or {})
            if auth_required and self._access_token:
                headers["Authorization"] = f"Bearer {self._access_token}"

            try:
                response = self.session.request(
                    method=method,
                    url=self._url(path),
                    headers=headers,
                    timeout=self.config.request_timeout_seconds,
                    **kwargs,
                )
            except (requests.Timeout, requests.ConnectionError) as exc:
                last_exc = exc
                logger.warning(
                    "Network error calling %s %s (attempt %d/%d): %s",
                    method,
                    path,
                    attempt + 1,
                    attempts,
                    type(exc).__name__,
                )
                if attempt < attempts - 1:
                    time.sleep(self.config.retry_backoff_seconds * (2**attempt))
                    continue
                raise ApiClientError(f"Network failure contacting backend ({type(exc).__name__}).") from exc
            except requests.RequestException as exc:
                raise ApiClientError(f"Request error: {type(exc).__name__}") from exc

            if response.status_code == 401 and auth_required and retry_auth:
                logger.info("Access token expired; refreshing session.")
                self._refresh_or_reauthenticate()
                return self._request_with_retry(
                    method,
                    path,
                    auth_required=True,
                    retry_auth=False,
                    headers=headers,
                    **kwargs,
                )

            if response.status_code in TRANSIENT_STATUS_CODES and attempt < attempts - 1:
                logger.warning(
                    "Transient HTTP %d from %s %s (attempt %d/%d); retrying.",
                    response.status_code,
                    method,
                    path,
                    attempt + 1,
                    attempts,
                )
                time.sleep(self.config.retry_backoff_seconds * (2**attempt))
                continue

            return response

        raise ApiClientError("Exceeded retry budget contacting backend.") from last_exc

    def authenticate(self) -> None:
        """Authenticate security client credentials and keep JWT tokens strictly in memory."""
        if self.config.mock_mode:
            self._access_token = "mock-access-token"
            self._refresh_token = "mock-refresh-token"
            return

        resp = self._request_with_retry(
            "POST",
            "/api/auth/login/",
            auth_required=False,
            retry_auth=False,
            json={
                "username": self.config.username,
                "password": self.config.password,
            },
        )
        if resp.status_code != 200:
            raise ApiClientError("Authentication failed.", status_code=resp.status_code)

        data = resp.json()
        self._access_token = data.get("access", "")
        self._refresh_token = data.get("refresh", "")
        if not self._access_token:
            raise ApiClientError("Login response did not include an access token.")
        logger.info("Authenticated Raspberry Pi client with backend.")

    def _refresh_or_reauthenticate(self) -> None:
        if self._refresh_token and not self.config.mock_mode:
            resp = self._request_with_retry(
                "POST",
                "/api/auth/refresh/",
                auth_required=False,
                retry_auth=False,
                json={"refresh": self._refresh_token},
            )
            if resp.status_code == 200:
                data = resp.json()
                self._access_token = data.get("access", "")
                self._refresh_token = data.get("refresh", self._refresh_token)
                if self._access_token:
                    return
        self.authenticate()

    @staticmethod
    def _safe_json(resp: requests.Response) -> dict[str, Any]:
        try:
            payload = resp.json()
            return payload if isinstance(payload, dict) else {}
        except ValueError:
            return {}

    def scan_qr(self, token: str) -> dict[str, Any]:
        """Send ONLY the opaque QR token to POST /api/security/scan-qr/."""
        if self.config.mock_mode:
            is_valid = str(token).startswith("v1.") and "invalid" not in token.lower()
            return {
                "valid": is_valid,
                "reason": "ok" if is_valid else "invalid_signature",
                "detail": "Mock scan valid." if is_valid else "Mock scan rejected.",
                "visit_id": "mock-visit-001" if is_valid else None,
                "visitor_id": "mock-visitor-001" if is_valid else None,
                "photo_consent": "photook" in token.lower(),
                "visit_status": "APPROVED" if is_valid else None,
            }

        resp = self._request_with_retry(
            "POST",
            "/api/security/scan-qr/",
            json={"token": token},
        )
        data = self._safe_json(resp)
        logger.info(
            "QR scan completed: status=%d valid=%s reason=%s",
            resp.status_code,
            data.get("valid"),
            data.get("reason"),
        )
        if resp.status_code in (200, 400):
            return data
        raise ApiClientError(
            data.get("detail") or f"Unexpected scan status {resp.status_code}.",
            status_code=resp.status_code,
            payload=data,
        )

    def check_in(self, token: str) -> dict[str, Any]:
        """Send ONLY the QR token to POST /api/security/check-in/."""
        if self.config.mock_mode:
            return {
                "detail": "Mock visitor checked in.",
                "visit_id": "mock-visit-001",
                "visitor_id": "mock-visitor-001",
                "photo_consent": "photook" in token.lower(),
                "visit_status": "CHECKED_IN",
            }

        resp = self._request_with_retry(
            "POST",
            "/api/security/check-in/",
            json={"token": token},
        )
        data = self._safe_json(resp)
        logger.info(
            "Check-in response: status=%d visit_id=%s visit_status=%s",
            resp.status_code,
            data.get("visit_id"),
            data.get("visit_status"),
        )
        if resp.status_code == 200:
            return data
        raise ApiClientError(
            data.get("detail") or "Check-in rejected by backend.",
            status_code=resp.status_code,
            payload=data,
        )

    def check_out(self, token: str) -> dict[str, Any]:
        """Send ONLY the QR token to POST /api/security/check-out/."""
        if self.config.mock_mode:
            is_valid = str(token).startswith("v1.") and "invalid" not in token.lower()
            if not is_valid:
                raise ApiClientError("Mock check-out rejected.", status_code=400)
            return {
                "detail": "Mock visitor checked out.",
                "visit_id": "mock-visit-001",
                "visit_status": "CHECKED_OUT",
            }

        resp = self._request_with_retry(
            "POST",
            "/api/security/check-out/",
            json={"token": token},
        )
        data = self._safe_json(resp)
        logger.info(
            "Check-out response: status=%d visit_id=%s visit_status=%s",
            resp.status_code,
            data.get("visit_id"),
            data.get("visit_status"),
        )
        if resp.status_code == 200:
            return data
        raise ApiClientError(
            data.get("detail") or "Check-out rejected by backend.",
            status_code=resp.status_code,
            payload=data,
        )

    def confirm_photo_consent(self, visitor_id: str) -> bool:
        """Query backend photo metadata endpoint to confirm explicit photo_consent."""
        if not visitor_id:
            return False
        if self.config.mock_mode:
            return False

        resp = self._request_with_retry(
            "GET",
            f"/api/visitors/{visitor_id}/photo/",
            params={"meta": 1},
        )
        if resp.status_code != 200:
            return False
        data = self._safe_json(resp)
        return bool(data.get("photo_consent", False))

    def upload_consented_photo(
        self,
        visitor_id: str,
        image_bytes: bytes,
        filename: str = "entrance-capture.jpg",
    ) -> dict[str, Any]:
        """Upload an in-memory JPEG frame directly to protected backend storage."""
        if not visitor_id or not image_bytes:
            raise ApiClientError("Visitor ID and image bytes are required for photo upload.")

        if self.config.mock_mode:
            logger.info("Mock photo upload succeeded for visitor_id=%s", visitor_id)
            return {"uploaded": True, "visitor_id": visitor_id}

        resp = self._request_with_retry(
            "POST",
            f"/api/visitors/{visitor_id}/photo/",
            files={"photo": (filename, image_bytes, "image/jpeg")},
        )
        data = self._safe_json(resp)
        logger.info(
            "Consented photo upload: status=%d visitor_id=%s",
            resp.status_code,
            visitor_id,
        )
        if resp.status_code in (200, 201):
            return data
        raise ApiClientError(
            data.get("detail") or "Photo upload rejected by backend.",
            status_code=resp.status_code,
            payload=data,
        )
