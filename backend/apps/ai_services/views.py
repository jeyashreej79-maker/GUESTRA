"""API views for Gemini-powered visitor extraction, purpose classification, and note summarization."""

from io import BytesIO
import threading

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import close_old_connections, connection
from django.http import FileResponse
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import DenyAuditorWrites
from apps.accounts.throttles import AIExtractRateThrottle, PresenceRateThrottle
from apps.auditlogs.models import AuditLog
from apps.visitors.pdf_services import (
    purge_expired_temporary_pdfs,
    save_temporary_pdf,
    validate_and_inspect_pdf,
)
from apps.visitors.photo_services import (
    purge_expired_temporary_images,
    save_temporary_image,
    strip_image_metadata,
)
from apps.visitors.services import extract_client_ip

from .auto_pipeline import process_visitor_capture
from .gemini_service import (
    analyze_visitor_image,
    classify_purpose,
    extract_pdf_guest_profile,
    extract_visitor_details,
    generate_welcome_speech,
    summarize_notes,
)
from .models import PdfExtractionJob
from .presence_detector import detect_person_presence_from_bytes, get_detector_status
from .serializers import (
    AnalyzeVisitorImageSerializer,
    ClassifyPurposeSerializer,
    ExtractPdfProfileSerializer,
    ExtractVisitorDetailsSerializer,
    GenerateWelcomeAudioSerializer,
    GenerateWelcomeSpeechSerializer,
    ProcessVisitorCaptureSerializer,
    SummarizeNotesSerializer,
)
from .tts_service import (
    AVAILABLE_VOICES,
    TTSUnavailableError,
    estimate_sentence_timings,
    get_or_create_welcome_audio,
    open_cached_welcome_audio,
    split_sentences,
)


class ExtractVisitorDetailsView(APIView):
    """
    Extract structured visitor fields from guest/staff speech transcript or text.
    Output always requires confirmation (needs_confirmation=True) and is never persisted directly.
    """

    permission_classes = [AllowAny]
    throttle_classes = [AIExtractRateThrottle]

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to invoke AI extraction."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = ExtractVisitorDetailsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        result = extract_visitor_details(
            data["text"],
            language=data["language"],
            existing_fields=data["existing_fields"],
            existing_sources=data["existing_sources"],
            input_source=data["input_source"],
        )
        return Response(result, status=status.HTTP_200_OK)


class ClassifyPurposeView(APIView):
    """Classify a visitor's stated purpose into a standard Visit.PurposeCategory."""

    permission_classes = [IsAuthenticated, DenyAuditorWrites]

    def post(self, request):
        serializer = ClassifyPurposeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = classify_purpose(serializer.validated_data["purpose"])
        return Response(result, status=status.HTTP_200_OK)


class SummarizeNotesView(APIView):
    """Summarize visitor/staff follow-up notes without adding unstated facts."""

    permission_classes = [IsAuthenticated, DenyAuditorWrites]

    def post(self, request):
        serializer = SummarizeNotesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        result = summarize_notes(
            data["notes"],
            visit_purpose=data["visit_purpose"],
        )
        return Response(result, status=status.HTTP_200_OK)


class AnalyzeVisitorImageView(APIView):
    """
    Analyze a guest-captured image via Gemini Vision with strict privacy guards:
    - Requires explicit photo_processing_consent=True.
    - Strips EXIF/metadata before processing.
    - Deletes temporary image immediately unless separate photo_storage_consent=True.
    - Never logs image bytes or raw OCR PII.
    """

    permission_classes = [AllowAny]
    throttle_classes = [AIExtractRateThrottle]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to invoke AI image analysis."},
                status=status.HTTP_403_FORBIDDEN,
            )

        purge_expired_temporary_images()

        serializer = AnalyzeVisitorImageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            stripped_bytes, ext, mime_type = strip_image_metadata(data["image"])
        except DjangoValidationError as exc:
            msg = exc.messages[0] if exc.messages else "Invalid or unsupported image file."
            return Response({"detail": msg}, status=status.HTTP_400_BAD_REQUEST)

        actor = request.user if request.user and request.user.is_authenticated else None
        ip_addr = extract_client_ip(request)

        AuditLog.objects.create(
            user=actor,
            action="CAMERA_IMAGE_CAPTURED",
            entity_type="CameraSession",
            entity_id="kiosk-capture",
            metadata={
                "mime_type": mime_type,
                "byte_size": len(stripped_bytes),
                "photo_processing_consent": True,
                "document_processing_consent": bool(data["document_processing_consent"]),
                "photo_storage_consent": bool(data["photo_storage_consent"]),
            },
            ip_address=ip_addr,
        )

        analysis = analyze_visitor_image(
            image_bytes=stripped_bytes,
            mime_type=mime_type,
            document_processing_consent=bool(data["document_processing_consent"]),
            language=data["language"],
        )

        AuditLog.objects.create(
            user=actor,
            action="GEMINI_IMAGE_ANALYZED",
            entity_type="CameraSession",
            entity_id="kiosk-capture",
            metadata={
                "face_detected": analysis["face_detected"],
                "document_detected": analysis["document_detected"],
                "image_quality": analysis["image_quality"],
                "fallback_used": analysis["fallback_used"],
            },
            ip_address=ip_addr,
        )

        temp_info = None
        if data["photo_storage_consent"]:
            temp_info = save_temporary_image(
                stripped_bytes=stripped_bytes,
                ext=ext,
                actor=actor,
                ip_address=ip_addr,
            )
        else:
            AuditLog.objects.create(
                user=actor,
                action="TEMPORARY_IMAGE_DELETED",
                entity_type="CameraSession",
                entity_id="kiosk-capture",
                metadata={"reason": "auto_deleted_no_storage_consent"},
                ip_address=ip_addr,
            )

        analysis["temporary_image_deleted"] = temp_info is None
        analysis["temporary_image_id"] = temp_info["temporary_image_id"] if temp_info else None
        analysis["temporary_image_token"] = temp_info["temporary_image_token"] if temp_info else None
        analysis["temporary_image_expires_at"] = temp_info["expires_at"] if temp_info else None
        return Response(analysis, status=status.HTTP_200_OK)


class ProcessVisitorCaptureView(APIView):
    """
    Automatic <=120-second consented visitor capture verification pipeline:
    validates consent & image -> verifies QR / DB -> invokes Gemini Vision if needed -> returns SUCCESS / NOT_FOUND.
    """

    permission_classes = [AllowAny]
    throttle_classes = [AIExtractRateThrottle]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to invoke capture processing."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = ProcessVisitorCaptureSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            payload, http_status = process_visitor_capture(
                uploaded_image=data["image"],
                photo_consent=bool(data["photo_consent"]),
                qr_token=data.get("qr_token", ""),
                visitor_id=data.get("visitor_id", ""),
                photo_storage_consent=bool(data.get("photo_storage_consent", False)),
                actor=request.user,
                ip_address=extract_client_ip(request),
            )
        except DjangoValidationError as exc:
            msg = exc.messages[0] if exc.messages else "Invalid or unconsented capture request."
            return Response({"detail": msg}, status=status.HTTP_400_BAD_REQUEST)

        return Response(payload, status=http_status)


class DetectPersonPresenceView(APIView):
    """
    Lightweight non-identifying person-presence endpoint using OpenCV HOG/UpperBody/Face presence
    (or Pillow fallback). GET returns loaded model status; POST detects presence in a single frame.
    """

    permission_classes = [AllowAny]
    throttle_classes = [PresenceRateThrottle]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request):
        return Response(get_detector_status(), status=status.HTTP_200_OK)

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to invoke camera presence detection."},
                status=status.HTTP_403_FORBIDDEN,
            )

        uploaded_frame = request.FILES.get("image")
        if uploaded_frame is None:
            return Response(
                {"detail": "Provide a camera frame in the 'image' field."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            stripped_bytes, _ext, _mime = strip_image_metadata(uploaded_frame)
        except DjangoValidationError as exc:
            msg = exc.messages[0] if exc.messages else "Invalid or unsupported image frame."
            return Response({"detail": msg}, status=status.HTTP_400_BAD_REQUEST)

        result = detect_person_presence_from_bytes(stripped_bytes)
        return Response(result, status=status.HTTP_200_OK)


def _execute_pdf_extraction_job(
    *,
    job_id,
    inspected: dict,
    language: str,
    staged: dict,
    actor_id=None,
    ip_address: str | None = None,
) -> dict:
    close_old_connections()
    job = PdfExtractionJob.objects.get(id=job_id)
    try:
        job.status = PdfExtractionJob.Status.PROCESSING
        job.progress_pct = 40
        job.stage_label = (
            "Scanned PDF detected — running OCR & Gemini AI analysis"
            if inspected["is_scanned"]
            else "Extracting professional profile with Gemini AI"
        )
        job.save(update_fields=["status", "progress_pct", "stage_label", "updated_at"])

        extraction = extract_pdf_guest_profile(
            pdf_bytes=inspected["pdf_bytes"],
            filename=inspected["filename"],
            page_count=inspected["page_count"],
            extracted_text=inspected["extracted_text"],
            is_scanned=inspected["is_scanned"],
            language=language,
        )

        job.progress_pct = 85
        job.stage_label = "Finalizing extracted fields"
        job.ocr_used = bool(extraction["ocr_used"])
        job.save(update_fields=["progress_pct", "stage_label", "ocr_used", "updated_at"])

        payload = {
            **extraction,
            "file_size": inspected["file_size"],
            "temporary_pdf_id": staged["temporary_pdf_id"],
            "temporary_pdf_token": staged["temporary_pdf_token"],
            "temporary_pdf_expires_at": staged["expires_at"],
        }

        job.status = PdfExtractionJob.Status.COMPLETED
        job.progress_pct = 100
        job.stage_label = "Extraction complete — ready for admin review"
        job.result_json = payload
        job.save(
            update_fields=[
                "status",
                "progress_pct",
                "stage_label",
                "result_json",
                "updated_at",
            ]
        )

        actor = User.objects.filter(id=actor_id).first() if actor_id else None
        AuditLog.objects.create(
            user=actor,
            action="GEMINI_PDF_PROFILE_EXTRACTED",
            entity_type="PDFSession",
            entity_id=staged["temporary_pdf_id"],
            metadata={
                "job_id": str(job.id),
                "filename": inspected["filename"],
                "page_count": inspected["page_count"],
                "is_scanned": inspected["is_scanned"],
                "ocr_used": extraction["ocr_used"],
                "fallback_used": extraction["fallback_used"],
                "missing_count": len(extraction["missing_fields"]),
            },
            ip_address=ip_address,
        )
        return payload
    except Exception as exc:
        job.status = PdfExtractionJob.Status.FAILED
        job.progress_pct = 100
        job.stage_label = "PDF processing failed"
        job.error_message = "Could not process the uploaded PDF document."
        job.save(
            update_fields=[
                "status",
                "progress_pct",
                "stage_label",
                "error_message",
                "updated_at",
            ]
        )
        return {}
    finally:
        close_old_connections()


class ExtractPdfProfileView(APIView):
    """
    Validate and inspect an uploaded PDF (supports multi-page text and scanned PDFs),
    stage it in protected temporary storage, and queue an async PdfExtractionJob
    (or run synchronously when ?sync=1 is passed).
    """

    permission_classes = [AllowAny]
    throttle_classes = [AIExtractRateThrottle]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to invoke PDF extraction."},
                status=status.HTTP_403_FORBIDDEN,
            )

        purge_expired_temporary_pdfs()

        serializer = ExtractPdfProfileSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        uploaded_pdf = serializer.validated_data["pdf"]
        language = serializer.validated_data["language"]

        try:
            inspected = validate_and_inspect_pdf(uploaded_pdf)
        except DjangoValidationError as exc:
            msg = exc.messages[0] if exc.messages else "Invalid or unsupported PDF document."
            return Response({"detail": msg}, status=status.HTTP_400_BAD_REQUEST)

        actor = request.user if request.user and request.user.is_authenticated else None
        ip_addr = extract_client_ip(request)

        staged = save_temporary_pdf(
            pdf_bytes=inspected["pdf_bytes"],
            original_filename=inspected["filename"],
            page_count=inspected["page_count"],
            actor=actor,
            ip_address=ip_addr,
        )

        job = PdfExtractionJob.objects.create(
            status=PdfExtractionJob.Status.PENDING,
            progress_pct=15,
            stage_label="PDF validated — queued for Gemini / OCR analysis",
            pdf_filename=inspected["filename"],
            file_size=inspected["file_size"],
            page_count=inspected["page_count"],
            language=language,
            temporary_pdf_id=staged["temporary_pdf_id"],
            temporary_pdf_token=staged["temporary_pdf_token"],
        )

        run_sync = request.query_params.get("sync") in ("1", "true")
        db_name = str(connection.settings_dict.get("NAME", ""))
        is_in_memory_sqlite = connection.vendor == "sqlite" and (
            db_name == ":memory:" or db_name.startswith("file:memorydb")
        )

        if run_sync or is_in_memory_sqlite:
            payload = _execute_pdf_extraction_job(
                job_id=job.id,
                inspected=inspected,
                language=language,
                staged=staged,
                actor_id=actor.id if actor else None,
                ip_address=ip_addr,
            )
            if run_sync:
                return Response(
                    {
                        **payload,
                        "job_id": str(job.id),
                        "status": PdfExtractionJob.Status.COMPLETED,
                        "progress_pct": 100,
                    },
                    status=status.HTTP_200_OK,
                )
            return Response(
                {
                    "job_id": str(job.id),
                    "status": PdfExtractionJob.Status.COMPLETED,
                    "progress_pct": 100,
                    "stage_label": "Extraction complete — ready for admin review",
                    "poll_url": f"/api/ai/pdf-jobs/{job.id}/",
                    "pdf_filename": inspected["filename"],
                    "page_count": inspected["page_count"],
                    "file_size": inspected["file_size"],
                    "temporary_pdf_id": staged["temporary_pdf_id"],
                    "temporary_pdf_token": staged["temporary_pdf_token"],
                    "result": payload,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        worker = threading.Thread(
            target=_execute_pdf_extraction_job,
            kwargs={
                "job_id": job.id,
                "inspected": inspected,
                "language": language,
                "staged": staged,
                "actor_id": actor.id if actor else None,
                "ip_address": ip_addr,
            },
            daemon=True,
        )
        worker.start()

        return Response(
            {
                "job_id": str(job.id),
                "status": job.status,
                "progress_pct": job.progress_pct,
                "stage_label": job.stage_label,
                "poll_url": f"/api/ai/pdf-jobs/{job.id}/",
                "pdf_filename": inspected["filename"],
                "page_count": inspected["page_count"],
                "file_size": inspected["file_size"],
                "temporary_pdf_id": staged["temporary_pdf_id"],
                "temporary_pdf_token": staged["temporary_pdf_token"],
            },
            status=status.HTTP_202_ACCEPTED,
        )


class PdfExtractionJobDetailView(APIView):
    """Poll asynchronous PDF extraction job progress and extracted JSON result."""

    permission_classes = [AllowAny]

    def get(self, request, job_id):
        job = PdfExtractionJob.objects.filter(id=job_id).first()
        if not job:
            return Response({"detail": "PDF extraction job not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(
            {
                "job_id": str(job.id),
                "status": job.status,
                "progress_pct": job.progress_pct,
                "stage_label": job.stage_label,
                "pdf_filename": job.pdf_filename,
                "file_size": job.file_size,
                "page_count": job.page_count,
                "ocr_used": job.ocr_used,
                "error_message": job.error_message,
                "result": job.result_json if job.status == PdfExtractionJob.Status.COMPLETED else None,
            },
            status=status.HTTP_200_OK,
        )


class WelcomeVoicesView(APIView):
    """List supported server-side English & Tamil voices."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(AVAILABLE_VOICES, status=status.HTTP_200_OK)


class GenerateWelcomeAudioView(APIView):
    """Generate (or return cached) server-side TTS welcome audio + sentence timings."""

    permission_classes = [AllowAny]
    throttle_classes = [AIExtractRateThrottle]

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to generate welcome audio."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = GenerateWelcomeAudioSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            audio_info = get_or_create_welcome_audio(
                text=data["text"],
                language=data["language"],
                voice=data["voice"],
            )
            return Response(
                {**audio_info, "fallback_to_browser_tts": False},
                status=status.HTTP_200_OK,
            )
        except TTSUnavailableError as exc:
            sentences = split_sentences(data["text"])
            est_dur = round(max(2.0, len(data["text"].split()) / 2.2), 2)
            return Response(
                {
                    "audio_hash": None,
                    "audio_url": None,
                    "cached": False,
                    "engine": "browser_web_speech",
                    "voice": data["voice"],
                    "language": data["language"],
                    "duration_seconds": est_dur,
                    "sentence_timings": estimate_sentence_timings(sentences, est_dur),
                    "fallback_to_browser_tts": True,
                    "detail": str(exc),
                },
                status=status.HTTP_200_OK,
            )


class WelcomeAudioStreamView(APIView):
    """Serve cached server-side welcome audio file cleanly."""

    permission_classes = [AllowAny]

    def get(self, request, audio_hash):
        try:
            resolved_path, content_type = open_cached_welcome_audio(audio_hash)
        except FileNotFoundError:
            return Response({"detail": "Audio file not found."}, status=status.HTTP_404_NOT_FOUND)

        response = FileResponse(BytesIO(resolved_path.read_bytes()), content_type=content_type)
        response["Cache-Control"] = "public, max-age=86400"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class GenerateWelcomeSpeechView(APIView):
    """
    Generate a personalized iGRID Laboratory welcome speech via Gemini
    strictly from admin-approved extracted guest details.
    """

    permission_classes = [AllowAny]
    throttle_classes = [AIExtractRateThrottle]

    def post(self, request):
        if (
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.AUDITOR
        ):
            return Response(
                {"detail": "Auditors do not have permission to generate welcome speeches."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = GenerateWelcomeSpeechSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        result = generate_welcome_speech(
            approved_profile=data["approved_profile"],
            approved_by_admin=data["approved_by_admin"],
            language=data["language"],
            greeting_period=data["greeting_period"],
        )
        return Response(result, status=status.HTTP_200_OK)
