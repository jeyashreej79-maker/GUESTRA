"""Secure consented visitor photo storage, retention enforcement, and deletion services."""

from datetime import datetime, timedelta, timezone as dt_timezone
import hashlib
import hmac
from io import BytesIO
import json
import mimetypes
from pathlib import Path
import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage
from django.utils import timezone
from PIL import Image, ImageOps, UnidentifiedImageError

from apps.auditlogs.models import AuditLog
from apps.consents.models import Consent

from .models import Visitor
from .serializers import ALLOWED_PIL_FORMATS, MAX_PHOTO_BYTES, _validate_photo_upload
from .services import ALLOWED_PHOTO_EXTENSIONS, record_visitor_audit, save_consented_photo

SAFE_PHOTO_CONTENT_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


def get_photo_retention_days() -> int:
    """Return configured visitor photo retention period in days (minimum 1)."""
    return max(1, int(getattr(settings, "PHOTO_RETENTION_DAYS", 30)))


def _resolve_protected_photo_path(relative_path: str) -> Path | None:
    """Resolve a stored relative photo path safely within MEDIA_ROOT."""
    cleaned = (relative_path or "").strip()
    if not cleaned:
        return None
    media_root = Path(settings.MEDIA_ROOT).resolve()
    candidate = (media_root / cleaned).resolve()
    if media_root not in candidate.parents:
        return None
    return candidate


def delete_stored_photo_file(relative_path: str) -> bool:
    """Remove a photo file from protected MEDIA_ROOT without risking path traversal."""
    resolved = _resolve_protected_photo_path(relative_path)
    if resolved and resolved.is_file():
        resolved.unlink()
        return True
    return False


def get_photo_retention_info(visitor: Visitor) -> dict:
    """Compute retention metadata and expiration timestamp for a visitor's stored photo."""
    retention_days = get_photo_retention_days()
    if not visitor.photo_path:
        return {
            "has_photo": False,
            "retention_days": retention_days,
            "captured_at": None,
            "expires_at": None,
            "is_expired": False,
        }

    resolved = _resolve_protected_photo_path(visitor.photo_path)
    if resolved and resolved.is_file():
        captured_ts = datetime.fromtimestamp(resolved.stat().st_mtime, tz=dt_timezone.utc)
    else:
        captured_ts = visitor.updated_at or timezone.now()

    expires_at = captured_ts + timedelta(days=retention_days)
    return {
        "has_photo": True,
        "retention_days": retention_days,
        "captured_at": captured_ts.isoformat(),
        "expires_at": expires_at.isoformat(),
        "is_expired": timezone.now() >= expires_at,
    }


def visitor_has_valid_photo_consent(visitor: Visitor) -> bool:
    """Check both Visitor.photo_consent and latest active Consent record (if present)."""
    if visitor.status in (
        Visitor.Status.PENDING_DELETION,
        Visitor.Status.ANONYMIZED,
        Visitor.Status.INACTIVE,
    ):
        return False
    if not visitor.photo_consent or not visitor.data_processing_consent:
        return False
    active_consent = (
        Consent.objects.filter(visitor=visitor, withdrawn_at__isnull=True)
        .order_by("-consent_timestamp")
        .first()
    )
    if active_consent is not None and not active_consent.photo_consent:
        return False
    return True


def store_visitor_photo(*, visitor: Visitor, uploaded_file, actor=None, ip_address: str | None = None) -> Visitor:
    """Validate consent & file, store photo under protected MEDIA_ROOT, and record audit log."""
    if not visitor_has_valid_photo_consent(visitor):
        raise ValidationError("Photo capture is blocked without active visitor photo consent.")

    _validate_photo_upload(uploaded_file)

    old_path = visitor.photo_path
    new_path = save_consented_photo(uploaded_file)
    visitor.photo_path = new_path
    visitor.full_clean()
    visitor.save(update_fields=["photo_path", "updated_at"])

    if old_path and old_path != new_path:
        delete_stored_photo_file(old_path)

    record_visitor_audit(
        action="VISITOR_PHOTO_CAPTURED",
        visitor=visitor,
        actor=actor,
        ip_address=ip_address,
        metadata={
            "retention_days": get_photo_retention_days(),
            "photo_consent": True,
        },
    )
    return visitor


def open_visitor_photo(*, visitor: Visitor, actor=None, ip_address: str | None = None) -> tuple[Path, str]:
    """Verify consent & retention, log view access, and return protected file path and MIME type."""
    if not visitor.photo_consent:
        raise ValidationError("Photo access blocked: visitor has not granted photo consent.")
    if not visitor.photo_path:
        raise FileNotFoundError("No photo stored for this visitor.")

    retention = get_photo_retention_info(visitor)
    if retention["is_expired"]:
        delete_visitor_photo(
            visitor=visitor,
            actor=actor,
            ip_address=ip_address,
            reason="retention_expired",
        )
        raise FileNotFoundError("Stored photo exceeded the retention period and was removed.")

    resolved = _resolve_protected_photo_path(visitor.photo_path)
    if not resolved or not resolved.is_file():
        raise FileNotFoundError("Stored photo file is unavailable.")

    ext = resolved.suffix.lower()
    content_type = SAFE_PHOTO_CONTENT_TYPES.get(
        ext, mimetypes.guess_type(resolved.name)[0] or "application/octet-stream"
    )

    record_visitor_audit(
        action="VISITOR_PHOTO_VIEWED",
        visitor=visitor,
        actor=actor,
        ip_address=ip_address,
        metadata={"role": getattr(actor, "role", "")},
    )
    return resolved, content_type


def delete_visitor_photo(
    *,
    visitor: Visitor,
    actor=None,
    ip_address: str | None = None,
    reason: str = "manual_deletion",
) -> bool:
    """Delete a visitor's stored photo from protected storage and clear photo_path."""
    had_photo = bool(visitor.photo_path)
    if visitor.photo_path:
        delete_stored_photo_file(visitor.photo_path)
        visitor.photo_path = ""
        visitor.save(update_fields=["photo_path", "updated_at"])

    record_visitor_audit(
        action="VISITOR_PHOTO_DELETED",
        visitor=visitor,
        actor=actor,
        ip_address=ip_address,
        metadata={"reason": reason, "had_photo": had_photo},
    )
    return had_photo


def purge_expired_visitor_photos() -> int:
    """Delete all visitor photos whose age exceeds PHOTO_RETENTION_DAYS."""
    purged = 0
    for visitor in Visitor.objects.exclude(photo_path=""):
        retention = get_photo_retention_info(visitor)
        if retention["is_expired"]:
            delete_visitor_photo(
                visitor=visitor,
                actor=None,
                ip_address=None,
                reason="retention_policy_purge",
            )
            purged += 1
    return purged


def get_temp_image_ttl_seconds() -> int:
    """Return configured temporary camera image TTL in seconds (minimum 60s)."""
    return max(60, int(getattr(settings, "TEMP_IMAGE_TTL_SECONDS", 900)))


def get_temp_image_dir() -> Path:
    """Return protected temporary camera capture directory outside web root."""
    temp_dir = Path(settings.MEDIA_ROOT).resolve() / "tmp_camera_captures"
    temp_dir.mkdir(parents=True, exist_ok=True)
    return temp_dir


def _sign_temp_image_token(temp_id: str) -> str:
    key = (settings.SECRET_KEY or "guestra-temp-fallback").encode("utf-8")
    return hmac.new(key, str(temp_id).encode("utf-8"), hashlib.sha256).hexdigest()


def verify_temporary_image_token(temp_id: str, token: str) -> bool:
    """Verify HMAC token authorizing temporary image cleanup by owning kiosk session."""
    if not temp_id or not token:
        return False
    expected = _sign_temp_image_token(temp_id)
    return hmac.compare_digest(expected, str(token).strip())


def strip_image_metadata(uploaded_file) -> tuple[bytes, str, str]:
    """
    Validate uploaded camera image and strip all EXIF/XMP/metadata by re-encoding
    clean pixel data via Pillow. Returns (stripped_bytes, ext, mime_type).
    """
    if uploaded_file is None:
        raise ValidationError("Provide an image file.")
    if getattr(uploaded_file, "size", 0) > MAX_PHOTO_BYTES:
        raise ValidationError("Image file size must not exceed 5 MB.")
    name_lower = (getattr(uploaded_file, "name", "") or "").lower()
    if name_lower and not any(name_lower.endswith(ext) for ext in ALLOWED_PHOTO_EXTENSIONS):
        raise ValidationError(
            "Unsupported image format. Allowed formats: .jpg, .jpeg, .png, .webp."
        )

    try:
        uploaded_file.seek(0)
        with Image.open(uploaded_file) as verify_img:
            verify_img.verify()
            pil_format = verify_img.format
        if pil_format not in ALLOWED_PIL_FORMATS:
            raise ValidationError(
                "Invalid image content. Only JPEG, PNG, and WEBP images are permitted."
            )

        uploaded_file.seek(0)
        with Image.open(uploaded_file) as src_img:
            oriented = ImageOps.exif_transpose(src_img)
            if pil_format == "JPEG":
                clean = Image.new("RGB", oriented.size)
                clean.putdata(list(oriented.convert("RGB").getdata()))
                out_ext, mime = ".jpg", "image/jpeg"
                save_kwargs = {"format": "JPEG", "quality": 88}
            elif pil_format == "PNG":
                mode = "RGBA" if oriented.mode in ("RGBA", "LA") else "RGB"
                clean = Image.new(mode, oriented.size)
                clean.putdata(list(oriented.convert(mode).getdata()))
                out_ext, mime = ".png", "image/png"
                save_kwargs = {"format": "PNG"}
            else:
                mode = "RGBA" if oriented.mode in ("RGBA", "LA") else "RGB"
                clean = Image.new(mode, oriented.size)
                clean.putdata(list(oriented.convert(mode).getdata()))
                out_ext, mime = ".webp", "image/webp"
                save_kwargs = {"format": "WEBP", "quality": 88}

            buf = BytesIO()
            clean.save(buf, **save_kwargs)
            stripped_bytes = buf.getvalue()
    except ValidationError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise ValidationError("Uploaded file is not a valid image.") from exc

    return stripped_bytes, out_ext, mime


def _cleanup_temp_pair(meta_path: Path, data_path: Path | None = None) -> None:
    if data_path and data_path.is_file():
        data_path.unlink(missing_ok=True)
    if meta_path.is_file():
        meta_path.unlink(missing_ok=True)


def purge_expired_temporary_images() -> int:
    """Automatically remove expired temporary camera images from disk."""
    temp_dir = get_temp_image_dir()
    now = timezone.now()
    ttl = timedelta(seconds=get_temp_image_ttl_seconds())
    purged = 0

    for meta_path in temp_dir.glob("*.meta.json"):
        expired = False
        data_path = None
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            expires_at = datetime.fromisoformat(meta["expires_at"])
            data_path = temp_dir / f"{meta['id']}{meta['ext']}"
            if now >= expires_at:
                expired = True
        except Exception:
            expired = True
        if expired:
            _cleanup_temp_pair(meta_path, data_path)
            purged += 1

    for img_path in temp_dir.iterdir():
        if img_path.name.endswith(".meta.json") or not img_path.is_file():
            continue
        meta_file = temp_dir / f"{img_path.stem}.meta.json"
        if not meta_file.is_file():
            mtime = datetime.fromtimestamp(img_path.stat().st_mtime, tz=dt_timezone.utc)
            if now >= mtime + ttl:
                img_path.unlink(missing_ok=True)
                purged += 1

    return purged


def save_temporary_image(
    *,
    stripped_bytes: bytes,
    ext: str,
    visitor_id: str | None = None,
    actor=None,
    ip_address: str | None = None,
) -> dict:
    """Persist metadata-stripped temporary image briefly for explicit consented storage flow."""
    purge_expired_temporary_images()
    temp_dir = get_temp_image_dir()
    temp_id = str(uuid.uuid4())
    safe_ext = ext if ext in ALLOWED_PHOTO_EXTENSIONS else ".jpg"
    created_at = timezone.now()
    expires_at = created_at + timedelta(seconds=get_temp_image_ttl_seconds())

    img_path = temp_dir / f"{temp_id}{safe_ext}"
    meta_path = temp_dir / f"{temp_id}.meta.json"
    img_path.write_bytes(stripped_bytes)
    meta_path.write_text(
        json.dumps(
            {
                "id": temp_id,
                "ext": safe_ext,
                "visitor_id": str(visitor_id) if visitor_id else None,
                "created_at": created_at.isoformat(),
                "expires_at": expires_at.isoformat(),
            }
        ),
        encoding="utf-8",
    )

    AuditLog.objects.create(
        user=actor if actor and getattr(actor, "is_authenticated", False) else None,
        action="TEMPORARY_IMAGE_CREATED",
        entity_type="TemporaryImage",
        entity_id=str(temp_id),
        metadata={
            "temporary_image_id": temp_id,
            "expires_at": expires_at.isoformat(),
        },
        ip_address=ip_address,
    )
    return {
        "temporary_image_id": temp_id,
        "temporary_image_token": _sign_temp_image_token(temp_id),
        "expires_at": expires_at.isoformat(),
    }


def _find_temporary_image_records(target_id: str) -> list[tuple[Path, Path | None, dict]]:
    """Locate temporary image files matching either temporary_image_id or visitor_id."""
    temp_dir = get_temp_image_dir()
    target_str = str(target_id)
    matches = []
    for meta_path in temp_dir.glob("*.meta.json"):
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        if meta.get("id") == target_str or meta.get("visitor_id") == target_str:
            data_path = temp_dir / f"{meta.get('id')}{meta.get('ext', '.jpg')}"
            matches.append((meta_path, data_path, meta))
    return matches


def delete_temporary_image(
    *,
    target_id: str,
    actor=None,
    ip_address: str | None = None,
    reason: str = "manual_deletion",
) -> bool:
    """Delete any temporary image matching temp_id or visitor_id and record an audit log."""
    matches = _find_temporary_image_records(target_id)
    deleted = False
    for meta_path, data_path, _meta in matches:
        _cleanup_temp_pair(meta_path, data_path)
        deleted = True

    AuditLog.objects.create(
        user=actor if actor and getattr(actor, "is_authenticated", False) else None,
        action="TEMPORARY_IMAGE_DELETED",
        entity_type="TemporaryImage",
        entity_id=str(target_id),
        metadata={
            "target_id": str(target_id),
            "deleted": deleted,
            "reason": reason,
        },
        ip_address=ip_address,
    )
    return deleted


def promote_temporary_image_to_visitor(
    *,
    temp_id: str,
    visitor: Visitor,
    actor=None,
    ip_address: str | None = None,
) -> bool:
    """Move a temporary image into protected visitor photo storage when consented, else delete it."""
    matches = _find_temporary_image_records(temp_id)
    if not matches:
        return False

    meta_path, data_path, meta = matches[0]
    if not visitor_has_valid_photo_consent(visitor) or not data_path or not data_path.is_file():
        _cleanup_temp_pair(meta_path, data_path)
        return False

    raw_bytes = data_path.read_bytes()
    ext = meta.get("ext", ".jpg")
    content_file = ContentFile(raw_bytes, name=f"consented-{visitor.id}{ext}")
    store_visitor_photo(
        visitor=visitor,
        uploaded_file=content_file,
        actor=actor,
        ip_address=ip_address,
    )
    _cleanup_temp_pair(meta_path, data_path)
    record_visitor_audit(
        action="TEMPORARY_IMAGE_DELETED",
        visitor=visitor,
        actor=actor,
        ip_address=ip_address,
        metadata={"target_id": str(temp_id), "reason": "promoted_to_consented_storage"},
    )
    return True
