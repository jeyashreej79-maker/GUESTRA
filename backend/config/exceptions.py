"""Safe DRF exception handler preventing database or internal error leakage."""

import logging

from django.db import DatabaseError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

logger = logging.getLogger(__name__)


def safe_exception_handler(exc, context):
    """Return safe JSON errors for database outages without leaking SQL or tracebacks."""
    response = exception_handler(exc, context)
    if response is not None:
        return response

    if isinstance(exc, DatabaseError):
        logger.error("Database failure handled safely (%s).", type(exc).__name__)
        return Response(
            {
                "detail": "Service temporarily unavailable. Please try again shortly.",
                "error_code": "database_unavailable",
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    return None
