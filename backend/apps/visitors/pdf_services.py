"""Secure PDF validation, multi-page text extraction, temporary staging, and protected storage."""

from datetime import datetime, timedelta, timezone as dt_timezone
import hashlib
import hmac
from io import BytesIO
import json
from pathlib import Path
import re
import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage
from django.utils import timezone
import numpy as np
from PIL import Image
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from apps.auditlogs.models import AuditLog

from .models import Visitor

_OCR_ENGINE = None


def _get_ocr_engine():
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


def ocr_pdf_bytes(pdf_bytes: bytes, *, max_pages: int = 15) -> str:
    """
    Render scanned/image PDF pages via pypdfium2 and run local RapidOCR
    to extract text when PDF has no embedded text layer.
    """
    if not pdf_bytes:
        return ""
    page_texts: list[str] = []
    try:
        import pypdfium2 as pdfium

        pdf_doc = pdfium.PdfDocument(pdf_bytes)
        total = min(len(pdf_doc), max_pages)
        ocr = _get_ocr_engine()
        for page_idx in range(total):
            page = pdf_doc[page_idx]
            bitmap = page.render(scale=2.0)
            pil_image = bitmap.to_pil()
            if pil_image.mode != "RGB":
                pil_image = pil_image.convert("RGB")
            img_array = np.array(pil_image)
            result, _ = ocr(img_array)
            if result:
                lines = [str(item[1]).strip() for item in result if len(item) >= 2 and str(item[1]).strip()]
                if lines:
                    page_texts.append(f"--- Page {page_idx + 1} (OCR) ---\n" + "\n".join(lines))
        pdf_doc.close()
    except Exception:
        # Fallback: inspect embedded images via pypdf if pdfium fails
        try:
            reader = PdfReader(BytesIO(pdf_bytes), strict=False)
            ocr = _get_ocr_engine()
            for page_idx, page in enumerate(reader.pages[:max_pages]):
                for image_obj in getattr(page, "images", []):
                    pil_img = Image.open(BytesIO(image_obj.data)).convert("RGB")
                    result, _ = ocr(np.array(pil_img))
                    if result:
                        lines = [str(item[1]).strip() for item in result if len(item) >= 2 and str(item[1]).strip()]
                        if lines:
                            page_texts.append(f"--- Page {page_idx + 1} (OCR) ---\n" + "\n".join(lines))
        except Exception:
            return ""
    return "\n\n".join(page_texts).strip()

MAX_PDF_BYTES = 20 * 1024 * 1024  # 20 MB
MAX_PDF_PAGES = 100
TEMP_PDF_TTL_SECONDS = 3600


def _sanitize_filename(raw_name: str) -> str:
    base = Path((raw_name or "guest-profile.pdf").strip()).name
    cleaned = re.sub(r"[^A-Za-z0-9._\-\s()]", "_", base).strip()
    if not cleaned:
        cleaned = "guest-profile.pdf"
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned}.pdf"
    return cleaned[:200]


def validate_and_inspect_pdf(uploaded_file) -> dict:
    """
    Strictly validate an uploaded PDF (extension, size, %PDF- header, pypdf readability)
    and extract multi-page text for fallback/preview diagnostics.
    """
    if uploaded_file is None:
        raise ValidationError("Please select a PDF file to upload.")

    file_size = int(getattr(uploaded_file, "size", 0) or 0)
    if file_size <= 0:
        raise ValidationError("Uploaded PDF file is empty.")
    if file_size > MAX_PDF_BYTES:
        raise ValidationError("PDF file size must not exceed 20 MB.")

    raw_name = getattr(uploaded_file, "name", "") or ""
    if not raw_name.lower().endswith(".pdf"):
        raise ValidationError("Unsupported file type. Only .pdf files are permitted.")

    try:
        uploaded_file.seek(0)
        pdf_bytes = uploaded_file.read()
        uploaded_file.seek(0)
    except OSError as exc:
        raise ValidationError("Unable to read uploaded PDF file.") from exc

    if not pdf_bytes or len(pdf_bytes) > MAX_PDF_BYTES:
        raise ValidationError("PDF file is empty or exceeds the 20 MB limit.")

    header_slice = pdf_bytes[:1024].lstrip()
    if not header_slice.startswith(b"%PDF-"):
        raise ValidationError("Invalid PDF content. File header does not match PDF format.")

    try:
        reader = PdfReader(BytesIO(pdf_bytes), strict=False)
        if getattr(reader, "is_encrypted", False):
            try:
                decrypt_result = reader.decrypt("")
                if decrypt_result == 0:
                    raise ValidationError(
                        "Password-protected PDFs cannot be processed automatically."
                    )
            except Exception as exc:
                raise ValidationError(
                    "Password-protected PDFs cannot be processed automatically."
                ) from exc

        page_count = len(reader.pages)
        if page_count <= 0:
            raise ValidationError("Uploaded PDF contains no readable pages.")
        if page_count > MAX_PDF_PAGES:
            raise ValidationError(
                f"PDF exceeds the maximum supported limit of {MAX_PDF_PAGES} pages."
            )

        page_texts: list[str] = []
        for idx, page in enumerate(reader.pages):
            try:
                txt = page.extract_text() or ""
            except Exception:
                txt = ""
            txt = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", " ", txt).strip()
            if txt:
                page_texts.append(f"--- Page {idx + 1} ---\n{txt}")
    except ValidationError:
        raise
    except (PdfReadError, Exception) as exc:
        raise ValidationError("Uploaded file is corrupted or not a valid PDF document.") from exc

    combined_text = "\n\n".join(page_texts).strip()
    is_scanned = len(combined_text) < 40

    return {
        "pdf_bytes": pdf_bytes,
        "filename": _sanitize_filename(raw_name),
        "file_size": len(pdf_bytes),
        "page_count": page_count,
        "extracted_text": combined_text,
        "is_scanned": is_scanned,
    }


def _get_temp_pdf_dir() -> Path:
    temp_dir = Path(settings.MEDIA_ROOT).resolve() / "tmp_visitor_pdfs"
    temp_dir.mkdir(parents=True, exist_ok=True)
    return temp_dir


def _sign_temp_pdf_token(temp_id: str) -> str:
    key = (settings.SECRET_KEY or "guestra-pdf-temp-fallback").encode("utf-8")
    return hmac.new(key, str(temp_id).encode("utf-8"), hashlib.sha256).hexdigest()


def verify_temporary_pdf_token(temp_id: str, token: str) -> bool:
    if not temp_id or not token:
        return False
    expected = _sign_temp_pdf_token(temp_id)
    return hmac.compare_digest(expected, str(token).strip())


def purge_expired_temporary_pdfs() -> int:
    temp_dir = _get_temp_pdf_dir()
    now = timezone.now()
    purged = 0
    for meta_file in temp_dir.glob("*.json"):
        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
            expires_at = datetime.fromisoformat(meta["expires_at"])
            if expires_at <= now:
                pdf_file = temp_dir / meta.get("pdf_filename", "")
                if pdf_file.is_file():
                    pdf_file.unlink()
                meta_file.unlink()
                purged += 1
        except (OSError, ValueError, KeyError, json.JSONDecodeError):
            continue
    return purged


def save_temporary_pdf(
    *,
    pdf_bytes: bytes,
    original_filename: str,
    page_count: int,
    actor=None,
    ip_address: str | None = None,
) -> dict:
    purge_expired_temporary_pdfs()
    temp_dir = _get_temp_pdf_dir()
    temp_id = str(uuid.uuid4())
    stored_name = f"{temp_id}.pdf"
    (temp_dir / stored_name).write_bytes(pdf_bytes)

    expires_at = timezone.now() + timedelta(seconds=TEMP_PDF_TTL_SECONDS)
    meta = {
        "temporary_pdf_id": temp_id,
        "pdf_filename": stored_name,
        "original_filename": _sanitize_filename(original_filename),
        "page_count": int(page_count),
        "expires_at": expires_at.isoformat(),
    }
    (temp_dir / f"{temp_id}.json").write_text(json.dumps(meta), encoding="utf-8")

    AuditLog.objects.create(
        user=actor if (actor and getattr(actor, "is_authenticated", False)) else None,
        action="PDF_STAGED_TEMPORARILY",
        entity_type="PDFSession",
        entity_id=temp_id,
        metadata={
            "filename": meta["original_filename"],
            "page_count": meta["page_count"],
            "byte_size": len(pdf_bytes),
        },
        ip_address=ip_address,
    )

    return {
        "temporary_pdf_id": temp_id,
        "temporary_pdf_token": _sign_temp_pdf_token(temp_id),
        "expires_at": expires_at.isoformat(),
    }


def save_visitor_pdf_bytes(pdf_bytes: bytes) -> str:
    relative_path = f"visitor_pdfs/{uuid.uuid4()}.pdf"
    storage = FileSystemStorage(location=settings.MEDIA_ROOT)
    return storage.save(relative_path, ContentFile(pdf_bytes))


def promote_temporary_pdf_to_visitor(*, temp_id: str, temp_token: str) -> dict | None:
    """Move a staged temporary PDF into protected permanent visitor_pdfs storage."""
    if not temp_id or not verify_temporary_pdf_token(temp_id, temp_token):
        return None
    temp_dir = _get_temp_pdf_dir()
    meta_path = (temp_dir / f"{temp_id}.json").resolve()
    if temp_dir not in meta_path.parents or not meta_path.is_file():
        return None
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        expires_at = datetime.fromisoformat(meta["expires_at"])
        pdf_path = (temp_dir / meta["pdf_filename"]).resolve()
        if temp_dir not in pdf_path.parents or not pdf_path.is_file():
            meta_path.unlink(missing_ok=True)
            return None
        if expires_at <= timezone.now():
            pdf_path.unlink(missing_ok=True)
            meta_path.unlink(missing_ok=True)
            return None
        pdf_bytes = pdf_path.read_bytes()
        stored_rel_path = save_visitor_pdf_bytes(pdf_bytes)
        pdf_path.unlink(missing_ok=True)
        meta_path.unlink(missing_ok=True)
        return {
            "pdf_document_path": stored_rel_path,
            "pdf_document_name": meta.get("original_filename", "guest-profile.pdf"),
            "pdf_page_count": int(meta.get("page_count", 1)),
        }
    except (OSError, ValueError, KeyError, json.JSONDecodeError):
        return None


def _resolve_protected_pdf_path(relative_path: str) -> Path | None:
    cleaned = (relative_path or "").strip()
    if not cleaned:
        return None
    media_root = Path(settings.MEDIA_ROOT).resolve()
    candidate = (media_root / cleaned).resolve()
    if media_root not in candidate.parents:
        return None
    return candidate


def delete_stored_pdf_file(relative_path: str) -> bool:
    resolved = _resolve_protected_pdf_path(relative_path)
    if resolved and resolved.is_file():
        resolved.unlink()
        return True
    return False


def open_visitor_pdf(*, visitor: Visitor, actor=None, ip_address: str | None = None) -> tuple[Path, str]:
    if not visitor.pdf_document_path:
        raise FileNotFoundError("No uploaded PDF document is associated with this visitor.")
    resolved = _resolve_protected_pdf_path(visitor.pdf_document_path)
    if not resolved or not resolved.is_file():
        raise FileNotFoundError("Stored PDF document is unavailable.")

    safe_name = _sanitize_filename(visitor.pdf_document_name or "guest-profile.pdf")
    AuditLog.objects.create(
        user=actor if (actor and getattr(actor, "is_authenticated", False)) else None,
        action="VISITOR_PDF_VIEWED",
        entity_type="Visitor",
        entity_id=str(visitor.id),
        metadata={"filename": safe_name},
        ip_address=ip_address,
    )
    return resolved, safe_name
