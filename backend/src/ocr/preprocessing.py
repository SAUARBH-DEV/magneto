"""In-memory variant preparation for motor nameplate images.

EasyOCR performs best on the original full-resolution image for the provided
nameplate: aggressive contrast enhancement and adaptive thresholding damaged
small table text. The original BGR frame is therefore the primary and only
default variant. Every operation stays in memory; uploaded images are never
written to disk and no OCR model is loaded here.
"""

from __future__ import annotations

import cv2
import numpy as np

__all__ = ["PreprocessedVariant", "preprocess_image"]

PreprocessedVariant = tuple[np.ndarray, tuple[str, ...]]


def _as_bgr(frame: np.ndarray) -> tuple[np.ndarray, bool]:
    """Return a detached BGR copy and whether a colour conversion was needed."""
    if frame.ndim == 2:
        return cv2.cvtColor(frame, cv2.COLOR_GRAY2BGR), True
    if frame.ndim == 3 and frame.shape[2] == 3:
        return frame.copy(), False
    if frame.ndim == 3 and frame.shape[2] == 4:
        return cv2.cvtColor(frame, cv2.COLOR_BGRA2BGR), True
    raise ValueError("The uploaded image has an unsupported channel layout.")


def preprocess_image(frame: np.ndarray) -> list[PreprocessedVariant]:
    """Return the original image as the primary OCR variant.

    The returned array is a detached copy, so EasyOCR cannot mutate the decoded
    upload. No upscaling, CLAHE, denoising or thresholding is applied: those
    operations were verified to fragment or destroy the small numeric table on
    the real nameplate. Variant metadata records that the frame is original.
    """
    if not isinstance(frame, np.ndarray) or frame.size == 0:
        raise ValueError("The uploaded image is empty or unsupported.")

    bgr, converted = _as_bgr(frame)
    steps: tuple[str, ...] = (
        ("original", "bgr_conversion") if converted else ("original",)
    )
    return [(bgr, steps)]
