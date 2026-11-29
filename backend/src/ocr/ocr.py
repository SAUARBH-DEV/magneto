"""Independent EasyOCR nameplate extraction.

EasyOCR is imported and initialized lazily. No model is loaded at application
import time. Uploaded image bytes stay in memory and the passport database is
never loaded or modified. Engine confidences, bounding boxes and variant indexes
are retained internally for conservative duplicate/conflict handling; the public
response shape remains unchanged.
"""

from __future__ import annotations

import hashlib
import math
import threading
from importlib.metadata import PackageNotFoundError, version
from typing import Any

import cv2
import numpy as np

from .field_extraction import (
    OCRLine,
    UNKNOWN,
    extract_target_fields,
)
from .preprocessing import preprocess_image

__all__ = [
    "MAX_IMAGE_BYTES",
    "ImageTooLargeError",
    "InvalidNameplateImageError",
    "OCRExtractionError",
    "OCRInitializationError",
    "extract_nameplate_fields",
]

MAX_IMAGE_BYTES = 12 * 1024 * 1024

_READER: Any | None = None
_READER_LOCK = threading.Lock()
_INFERENCE_LOCK = threading.Lock()


class OCRError(Exception):
    """Base class for handled OCR failures."""


class InvalidNameplateImageError(OCRError):
    """The uploaded bytes could not be decoded as an image."""


class ImageTooLargeError(OCRError):
    """The uploaded image exceeds the in-memory safety limit."""


class OCRInitializationError(OCRError):
    """EasyOCR could not be initialized, including model download failures."""


class OCRExtractionError(OCRError):
    """EasyOCR was available but text extraction failed."""


def _get_reader() -> Any:
    global _READER
    if _READER is None:
        with _READER_LOCK:
            if _READER is None:
                try:
                    import easyocr
                except Exception as exc:
                    raise OCRInitializationError(
                        "The OCR engine is not available."
                    ) from exc
                try:
                    _READER = easyocr.Reader(
                        ["en"], gpu=False, verbose=False
                    )
                except Exception as exc:
                    raise OCRInitializationError(
                        "The OCR engine could not be initialized."
                    ) from exc
    return _READER


def _engine_version() -> str | None:
    try:
        return version("easyocr")
    except (PackageNotFoundError, Exception):
        return None


def decode_uploaded_image(image_bytes: bytes) -> np.ndarray:
    """Decode uploaded bytes into an OpenCV BGR frame without touching disk."""
    if not isinstance(image_bytes, (bytes, bytearray)) or not image_bytes:
        raise InvalidNameplateImageError("Uploaded file is empty or unsupported.")
    try:
        frame = cv2.imdecode(
            np.frombuffer(bytes(image_bytes), dtype=np.uint8), cv2.IMREAD_COLOR
        )
    except cv2.error as exc:
        raise InvalidNameplateImageError(
            "Uploaded file could not be decoded as an image."
        ) from exc
    if frame is None:
        raise InvalidNameplateImageError(
            "Uploaded file could not be decoded as an image."
        )
    return frame


def _coerce_confidence(value: Any) -> float | None:
    """Preserve a real 0.0 confidence while treating invalid values as missing."""
    if value is None:
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    return parsed if math.isfinite(parsed) else None


def _normalise_bbox(value: Any) -> tuple[tuple[float, float], ...] | None:
    """Retain EasyOCR geometry internally without exposing it publicly."""
    if value is None:
        return None
    try:
        points = tuple(
            (float(point[0]), float(point[1]))
            for point in value
        )
    except (TypeError, ValueError, IndexError):
        return None
    if len(points) < 3:
        return None
    return points


def _coerce_line(
    item: Any, *, variant_index: int | None = None
) -> OCRLine | None:
    if isinstance(item, OCRLine):
        return item

    bbox: Any = None
    if isinstance(item, str):
        text, confidence = item, None
    elif isinstance(item, (tuple, list)) and len(item) == 2:
        # Support (text, confidence), (text, bbox) and (bbox, text).
        if isinstance(item[0], str):
            text, confidence = item[0], item[1]
        elif isinstance(item[1], str):
            bbox, text, confidence = None, item[1], None
        else:
            bbox, text, confidence = item[0], item[1], None
    elif isinstance(item, (tuple, list)) and len(item) >= 3:
        bbox, text, confidence = item[0], item[1], item[2]
    else:
        return None

    text = str(text).strip()
    if not text:
        return None
    return OCRLine(
        text=text,
        confidence=_coerce_confidence(confidence),
        bbox=_normalise_bbox(bbox),
        variant_index=variant_index,
    )


_BBOX_MERGE_OVERLAP_RATIO = 0.6


def _text_key(line: OCRLine) -> str:
    return " ".join(line.text.casefold().split())


def _confidence_rank(confidence: float | None) -> float:
    """Keep a real 0.0 confidence distinct from a missing confidence."""
    return -1.0 if confidence is None else confidence


def _bbox_overlap_ratio(
    first: tuple[tuple[float, float], ...],
    second: tuple[tuple[float, float], ...],
) -> float:
    """Return intersection area divided by the smaller bbox area."""
    try:
        fx0, fx1, fy0, fy1 = _bbox_bounds(first)
        sx0, sx1, sy0, sy1 = _bbox_bounds(second)
    except (TypeError, ValueError, IndexError):
        return 0.0

    overlap_x = max(0.0, min(fx1, sx1) - max(fx0, sx0))
    overlap_y = max(0.0, min(fy1, sy1) - max(fy0, sy0))
    overlap = overlap_x * overlap_y
    if overlap <= 0.0:
        return 0.0

    smaller_area = min(
        max(0.0, fx1 - fx0) * max(0.0, fy1 - fy0),
        max(0.0, sx1 - sx0) * max(0.0, sy1 - sy0),
    )
    if smaller_area <= 0.0:
        return 0.0
    return overlap / smaller_area


def _bbox_bounds(
    bbox: tuple[tuple[float, float], ...],
) -> tuple[float, float, float, float]:
    xs = [float(point[0]) for point in bbox]
    ys = [float(point[1]) for point in bbox]
    return min(xs), max(xs), min(ys), max(ys)


def _same_physical_text(first: OCRLine, second: OCRLine) -> bool:
    """Return whether two lines represent the same physical OCR occurrence."""
    if first.bbox is None or second.bbox is None:
        # Without geometry, retain the existing exact-duplicate behaviour.
        return first.bbox is None and second.bbox is None
    return (
        _bbox_overlap_ratio(first.bbox, second.bbox)
        >= _BBOX_MERGE_OVERLAP_RATIO
    )


def _merge_lines(
    items: list[Any], *, variant_index: int | None = None
) -> list[OCRLine]:
    """Merge duplicate readings that represent the same physical text.

    Exact duplicates without bounding boxes keep the previous behaviour. When
    bounding boxes are available, repeats are merged only when their regions
    substantially overlap. Identical text in separate image regions remains
    separate for conservative downstream analysis. Confidence 0.0 is a real
    reading and outranks a missing confidence; higher confidence never resolves
    a distinct conflict.
    """
    merged: list[OCRLine] = []
    for item in items:
        line = _coerce_line(item, variant_index=variant_index)
        if line is None:
            continue
        key = _text_key(line)
        target: int | None = None
        for index, current in enumerate(merged):
            if _text_key(current) == key and _same_physical_text(current, line):
                target = index
                break
        if target is None:
            merged.append(line)
        elif _confidence_rank(line.confidence) > _confidence_rank(
            merged[target].confidence
        ):
            merged[target] = line
    return merged


def _read_text(variants: list[tuple[np.ndarray, tuple[str, ...]]]) -> list[OCRLine]:
    reader = _get_reader()
    collected: list[OCRLine] = []
    for variant_index, (variant, _steps) in enumerate(variants):
        try:
            with _INFERENCE_LOCK:
                results = reader.readtext(variant, detail=1, paragraph=False)
        except Exception as exc:
            raise OCRExtractionError(
                "OCR text extraction could not be completed."
            ) from exc
        if results is None:
            continue
        if not isinstance(results, (list, tuple)):
            raise OCRExtractionError(
                "The OCR engine returned an unsupported result shape."
            )
        collected.extend(_merge_lines(results, variant_index=variant_index))
    return _merge_lines(collected)


def extract_nameplate_fields(image_bytes: bytes) -> dict[str, Any]:
    """Extract target nameplate fields from in-memory image bytes."""
    if not isinstance(image_bytes, (bytes, bytearray)) or not image_bytes:
        raise InvalidNameplateImageError("Uploaded file is empty or unsupported.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ImageTooLargeError("Uploaded image exceeds the size limit.")

    frame = decode_uploaded_image(image_bytes)
    try:
        variants = preprocess_image(frame)
    except ValueError as exc:
        raise InvalidNameplateImageError(str(exc)) from exc
    except cv2.error as exc:
        raise OCRExtractionError("Image preprocessing failed.") from exc

    lines = _read_text(variants)

    digest = hashlib.sha256(bytes(image_bytes)).hexdigest()
    evidence_ref = f"ocr-upload://sha256/{digest}"
    extracted_fields = extract_target_fields(lines, evidence_ref)

    unknown_fields = [
        field
        for field, entry in extracted_fields.items()
        if entry["value"] == UNKNOWN
    ]
    preprocessing_steps: list[str] = []
    for _variant, steps in variants:
        for step in steps:
            if step not in preprocessing_steps:
                preprocessing_steps.append(step)

    warnings = ["OCR values are unverified transcriptions and require review."]
    if not lines:
        warnings.append("No text was detected in the uploaded image.")
    if unknown_fields:
        warnings.append(
            "No reliable OCR match for: " + ", ".join(unknown_fields) + "."
        )

    return {
        "extracted_fields": extracted_fields,
        "raw_text": [line.text for line in lines],
        "extraction_summary": {
            "engine": "easyocr",
            "engine_version": _engine_version(),
            "fields_requested": len(extracted_fields),
            "fields_extracted": len(extracted_fields) - len(unknown_fields),
            "fields_unknown": len(unknown_fields),
            "unknown_fields": unknown_fields,
            "preprocessing_steps": preprocessing_steps,
            "variants_attempted": len(variants),
            "image": {
                "width": int(frame.shape[1]),
                "height": int(frame.shape[0]),
                "sha256": digest,
            },
            "warnings": warnings,
        },
    }
