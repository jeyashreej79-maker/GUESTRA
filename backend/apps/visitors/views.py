"""Views for guest registration, duplicate detection, visitor profile access, and consented photos."""

from io import BytesIO

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import FileResponse
from rest_framework import serializers as drf_serializers
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.throttles import KioskRateThrottle

from .models import Visitor
from .pdf_services import open_visitor_pdf
from .photo_services import (
    delete_temporary_image,
    delete_visitor_photo,
    get_photo_retention_info,
    open_visitor_photo,
    promote_temporary_image_to_visitor,
    purge_expired_temporary_images,
    store_visitor_photo,
    verify_temporary_image_token,
    visitor_has_valid_photo_consent,
)
from .serializers import (
    ConfirmImageDetailsSerializer,
    ConsentSummarySerializer,
    VisitorDetailSerializer,
    VisitorRegistrationSerializer,
    VisitorUpdateSerializer,
    VisitSummarySerializer,
)
from .services import (
    extract_client_ip,
    find_possible_duplicates,
    record_visitor_audit,
    register_guest,
)

SECURITY_ONLY_PHOTO_FIELDS = {"photo", "photo_path"}


class VisitorRegisterView(APIView):
    """
    Register a guest with explicit consent, per-field sources, duplicate check,
    a new PENDING Visit, and an AuditLog entry.
    """

    permission_classes = [AllowAny]
    throttle_classes = [KioskRateThrottle]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to create or modify records."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = VisitorRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = register_guest(
            validated_data=serializer.validated_data,
            actor=request.user,
            ip_address=extract_client_ip(request),
        )
        duplicates = result["possible_duplicates"]
        is_staff_caller = bool(request.user and request.user.is_authenticated)
        exposed_duplicates = (
            duplicates
            if is_staff_caller
            else [
                {
                    "visitor_id": item["visitor_id"],
                    "match_reasons": item["match_reasons"],
                }
                for item in duplicates
            ]
        )

        return Response(
            {
                "visitor": VisitorDetailSerializer(result["visitor"]).data,
                "visit": VisitSummarySerializer(result["visit"]).data,
                "consent": ConsentSummarySerializer(result["consent"]).data,
                "duplicate_detected": len(duplicates) > 0,
                "possible_duplicates": exposed_duplicates,
            },
            status=status.HTTP_201_CREATED,
        )


class VisitorCheckDuplicateView(APIView):
    """Detect possible existing visitor profiles without merging them."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        full_name = request.query_params.get("full_name", "").strip()
        email = request.query_params.get("email", "").strip()
        phone = request.query_params.get("phone", "").strip()
        organization = request.query_params.get("organization", "").strip()
        exclude_id = request.query_params.get("exclude_id", "").strip() or None

        if not any([full_name, email, phone]):
            return Response(
                {
                    "detail": (
                        "Provide at least one of 'full_name', 'email', or 'phone' query parameters."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        matches = find_possible_duplicates(
            full_name=full_name,
            email=email,
            phone=phone,
            organization=organization,
            exclude_visitor_id=exclude_id,
        )
        return Response(
            {
                "is_duplicate": len(matches) > 0,
                "count": len(matches),
                "matches": matches,
            },
            status=status.HTTP_200_OK,
        )


class VisitorDetailView(APIView):
    """Retrieve or partially update a visitor profile with RBAC and consent enforcement."""

    permission_classes = [IsAuthenticated]

    def _get_visitor_or_404(self, visitor_id):
        return Visitor.objects.filter(id=visitor_id).first()

    def get(self, request, visitor_id):
        user = request.user
        if not user.is_active:
            return Response(status=status.HTTP_403_FORBIDDEN)

        visitor = self._get_visitor_or_404(visitor_id)
        if not visitor:
            return Response(
                {"detail": "Visitor not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if user.role == User.Role.SECURITY_STAFF:
            has_approved_visit = visitor.visits.filter(
                status__in=["APPROVED", "CHECKED_IN", "CHECKED_OUT"]
            ).exists()
            if not has_approved_visit:
                return Response(
                    {"detail": "Security staff can only view visitors with approved or active visits."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        elif user.role not in (User.Role.ADMIN, User.Role.LAB_STAFF, User.Role.AUDITOR):
            return Response(status=status.HTTP_403_FORBIDDEN)

        return Response(VisitorDetailSerializer(visitor).data, status=status.HTTP_200_OK)

    def patch(self, request, visitor_id):
        user = request.user
        if not user.is_active:
            return Response(status=status.HTTP_403_FORBIDDEN)

        if user.role in (User.Role.AUDITOR, User.Role.LAB_STAFF):
            return Response(
                {"detail": "You do not have permission to modify visitor profiles."},
                status=status.HTTP_403_FORBIDDEN,
            )

        visitor = self._get_visitor_or_404(visitor_id)
        if not visitor:
            return Response(
                {"detail": "Visitor not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if user.role == User.Role.SECURITY_STAFF:
            requested_fields = set(request.data.keys())
            if not requested_fields or not requested_fields.issubset(SECURITY_ONLY_PHOTO_FIELDS):
                return Response(
                    {
                        "detail": (
                            "Security staff can only update visitor photos when photo consent exists."
                        )
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            if not visitor.photo_consent:
                return Response(
                    {"detail": "Photo capture is not permitted without visitor photo consent."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        elif user.role != User.Role.ADMIN:
            return Response(status=status.HTTP_403_FORBIDDEN)

        serializer = VisitorUpdateSerializer(visitor, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated_visitor = serializer.save()

        record_visitor_audit(
            action="VISITOR_UPDATED",
            visitor=updated_visitor,
            actor=user,
            ip_address=extract_client_ip(request),
            metadata={"updated_fields": sorted(request.data.keys())},
        )

        return Response(
            VisitorDetailSerializer(updated_visitor).data,
            status=status.HTTP_200_OK,
        )


class VisitorPhotoView(APIView):
    """
    Securely capture/upload (POST), view (GET), or delete (DELETE) a visitor photo
    with strict photo_consent enforcement, RBAC, retention checks, and audit logging.
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def _authorize_photo_access(self, request, visitor_id):
        user = request.user
        if not user.is_active:
            return None, Response(status=status.HTTP_403_FORBIDDEN)

        if user.role not in (User.Role.ADMIN, User.Role.SECURITY_STAFF):
            return None, Response(
                {"detail": "Only Admin or Security Staff may access or manage visitor photos."},
                status=status.HTTP_403_FORBIDDEN,
            )

        visitor = Visitor.objects.filter(id=visitor_id).first()
        if not visitor:
            return None, Response({"detail": "Visitor not found."}, status=status.HTTP_404_NOT_FOUND)

        if user.role == User.Role.SECURITY_STAFF:
            has_approved_visit = visitor.visits.filter(
                status__in=["APPROVED", "CHECKED_IN", "CHECKED_OUT"]
            ).exists()
            if not has_approved_visit:
                return None, Response(
                    {"detail": "Security staff can only manage photos for approved or active visits."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        return visitor, None

    def get(self, request, visitor_id):
        visitor, error_resp = self._authorize_photo_access(request, visitor_id)
        if error_resp:
            return error_resp

        if request.query_params.get("meta") in ("1", "true"):
            return Response(
                {
                    "visitor_id": str(visitor.id),
                    "photo_consent": visitor_has_valid_photo_consent(visitor),
                    "retention": get_photo_retention_info(visitor),
                },
                status=status.HTTP_200_OK,
            )

        try:
            resolved_path, content_type = open_visitor_photo(
                visitor=visitor,
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages[0] if exc.messages else "Photo consent required."},
                status=status.HTTP_403_FORBIDDEN,
            )
        except FileNotFoundError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

        response = FileResponse(BytesIO(resolved_path.read_bytes()), content_type=content_type)
        response["Cache-Control"] = "no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response

    def post(self, request, visitor_id):
        visitor, error_resp = self._authorize_photo_access(request, visitor_id)
        if error_resp:
            return error_resp

        if not visitor_has_valid_photo_consent(visitor):
            return Response(
                {"detail": "Photo capture is blocked because visitor photo_consent is false."},
                status=status.HTTP_403_FORBIDDEN,
            )

        uploaded_photo = request.FILES.get("photo")
        if not uploaded_photo:
            return Response(
                {"detail": "Provide a photo file in the 'photo' field."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            updated_visitor = store_visitor_photo(
                visitor=visitor,
                uploaded_file=uploaded_photo,
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except (DjangoValidationError, drf_serializers.ValidationError) as exc:
            detail_msg = (
                exc.messages[0]
                if hasattr(exc, "messages") and exc.messages
                else str(getattr(exc, "detail", exc))
            )
            return Response({"detail": detail_msg}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "visitor": VisitorDetailSerializer(updated_visitor).data,
                "retention": get_photo_retention_info(updated_visitor),
            },
            status=status.HTTP_201_CREATED,
        )

    def delete(self, request, visitor_id):
        visitor, error_resp = self._authorize_photo_access(request, visitor_id)
        if error_resp:
            return error_resp

        had_photo = delete_visitor_photo(
            visitor=visitor,
            actor=request.user,
            ip_address=extract_client_ip(request),
            reason=request.query_params.get("reason", "manual_deletion"),
        )
        return Response(
            {
                "detail": "Visitor photo deleted." if had_photo else "No stored photo to delete.",
                "visitor_id": str(visitor.id),
                "photo_deleted": had_photo,
            },
            status=status.HTTP_200_OK,
        )


class VisitorConfirmImageDetailsView(APIView):
    """
    Confirm and save guest details extracted/edited after camera analysis.
    Deletes any temporary image unless separate photo_storage_consent=True.
    """

    permission_classes = [AllowAny]
    throttle_classes = [KioskRateThrottle]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to create or modify records."},
                status=status.HTTP_403_FORBIDDEN,
            )

        purge_expired_temporary_images()

        serializer = ConfirmImageDetailsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = dict(serializer.validated_data)

        temp_image_id = validated.pop("temporary_image_id", None)
        temp_image_token = validated.pop("temporary_image_token", "")
        photo_processing_consent = bool(validated.pop("photo_processing_consent", False))
        document_processing_consent = bool(validated.pop("document_processing_consent", False))
        photo_storage_consent = bool(validated.pop("photo_storage_consent", False))
        validated.pop("guest_confirmed", None)

        ip_addr = extract_client_ip(request)
        actor = request.user
        result = register_guest(
            validated_data=validated,
            actor=actor,
            ip_address=ip_addr,
        )
        visitor = result["visitor"]

        photo_stored = False
        temp_deleted = False
        if temp_image_id:
            temp_id_str = str(temp_image_id)
            can_promote = (
                photo_storage_consent
                and visitor.photo_consent
                and (
                    (request.user and request.user.is_authenticated)
                    or verify_temporary_image_token(temp_id_str, temp_image_token)
                )
            )
            if can_promote:
                photo_stored = promote_temporary_image_to_visitor(
                    temp_id=temp_id_str,
                    visitor=visitor,
                    actor=actor,
                    ip_address=ip_addr,
                )
                temp_deleted = True
            else:
                temp_deleted = delete_temporary_image(
                    target_id=temp_id_str,
                    actor=actor,
                    ip_address=ip_addr,
                    reason="storage_consent_not_granted",
                )

        record_visitor_audit(
            action="GUEST_IMAGE_DETAILS_CONFIRMED",
            visitor=visitor,
            actor=actor,
            ip_address=ip_addr,
            metadata={
                "photo_processing_consent": photo_processing_consent,
                "document_processing_consent": document_processing_consent,
                "photo_storage_consent": photo_storage_consent,
                "photo_stored": photo_stored,
                "temporary_image_deleted": temp_deleted or (temp_image_id is None),
                "profile_source": visitor.profile_source,
            },
        )

        return Response(
            {
                "visitor": VisitorDetailSerializer(visitor).data,
                "visit": VisitSummarySerializer(result["visit"]).data,
                "consent": ConsentSummarySerializer(result["consent"]).data,
                "photo_stored": photo_stored,
                "temporary_image_deleted": temp_deleted or (temp_image_id is None),
                "duplicate_detected": len(result["possible_duplicates"]) > 0,
            },
            status=status.HTTP_201_CREATED,
        )


class VisitorTemporaryImageDeleteView(APIView):
    """Delete a temporary camera capture image with RBAC or signed session token check."""

    permission_classes = [AllowAny]

    def delete(self, request, visitor_id):
        target_str = str(visitor_id)
        if request.user and request.user.is_authenticated:
            if not request.user.is_active:
                return Response(status=status.HTTP_403_FORBIDDEN)
            if request.user.role not in (User.Role.ADMIN, User.Role.SECURITY_STAFF):
                return Response(
                    {"detail": "Only Admin or Security Staff may delete temporary visitor images."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            actor = request.user
        else:
            token = (
                request.headers.get("X-Temporary-Image-Token")
                or request.query_params.get("token")
                or ""
            )
            if not verify_temporary_image_token(target_str, token):
                return Response(
                    {"detail": "Authentication credentials or valid temporary image token required."},
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            actor = None

        deleted = delete_temporary_image(
            target_id=target_str,
            actor=actor,
            ip_address=extract_client_ip(request),
            reason=request.query_params.get("reason", "explicit_cleanup"),
        )
        return Response(
            {
                "target_id": target_str,
                "temporary_image_deleted": deleted,
            },
            status=status.HTTP_200_OK,
        )


class VisitorPdfView(APIView):
    """Securely stream a visitor's uploaded PDF document to authorized staff."""

    permission_classes = [IsAuthenticated]

    def get(self, request, visitor_id):
        user = request.user
        if not user.is_active:
            return Response(status=status.HTTP_403_FORBIDDEN)

        visitor = Visitor.objects.filter(id=visitor_id).first()
        if not visitor:
            return Response({"detail": "Visitor not found."}, status=status.HTTP_404_NOT_FOUND)

        if user.role == User.Role.SECURITY_STAFF:
            has_approved_visit = visitor.visits.filter(
                status__in=["APPROVED", "CHECKED_IN", "CHECKED_OUT"]
            ).exists()
            if not has_approved_visit:
                return Response(
                    {"detail": "Security staff can only view PDFs for approved or active visits."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        elif user.role not in (User.Role.ADMIN, User.Role.LAB_STAFF, User.Role.AUDITOR):
            return Response(status=status.HTTP_403_FORBIDDEN)

        try:
            resolved_path, safe_name = open_visitor_pdf(
                visitor=visitor,
                actor=user,
                ip_address=extract_client_ip(request),
            )
        except FileNotFoundError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

        response = FileResponse(BytesIO(resolved_path.read_bytes()), content_type="application/pdf")
        response["Content-Disposition"] = f'inline; filename="{safe_name}"'
        response["Cache-Control"] = "no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response
