"""Logging filters preventing accidental leakage of secrets or tokens."""

import logging
import re

BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE)
SECRET_KV_RE = re.compile(
    r"((?:password|secret|api_key|gemini_api_key|token|authorization)\s*[=:]\s*)([^\s,;]+)",
    re.IGNORECASE,
)


class SensitiveDataFilter(logging.Filter):
    """Redact bearer tokens and secret key/value pairs from formatted log messages."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            rendered = record.getMessage()
        except Exception:
            return True
        sanitized = BEARER_RE.sub(r"\1[REDACTED]", rendered)
        sanitized = SECRET_KV_RE.sub(r"\1[REDACTED]", sanitized)
        if sanitized != rendered:
            record.msg = sanitized
            record.args = ()
        return True
