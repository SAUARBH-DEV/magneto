"""QR code decoding for motor identifiers using OpenCV.

This module only decodes QR payloads. It does not verify that a decoded
identifier is authentic, and it makes no claim about internal magnet material.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np

ImageInput = str | Path | np.ndarray

__all__ = [
    "ImageInput",
    "QRDecodeResult",
    "decode_motor_id",
    "decode_qr",
]


@dataclass(frozen=True)
class QRDecodeResult:
    """Result of one QR decoding attempt.

    Attributes:
        raw_text: Decoded text, or ``None`` when no QR payload was read.
        detected: Whether OpenCV located QR geometry in the image.
        points: Corner points from OpenCV, or ``None`` when not detected.
    """

    raw_text: str | None
    detected: bool
    points: Any = None

    @property
    def motor_id(self) -> str | None:
        """Return the decoded identifier with surrounding whitespace removed."""
        if self.raw_text is None:
            return None

        text = self.raw_text.strip()
        return text or None


def _load_image(image: ImageInput) -> np.ndarray:
    """Normalize a path or in-memory array into a non-empty OpenCV image."""
    if isinstance(image, (str, Path)):
        image_path = Path(image)
        if not image_path.is_file():
            raise FileNotFoundError(f"Image not found: {image_path}")

        loaded = cv2.imread(str(image_path))
        if loaded is None:
            raise ValueError(f"Could not read image: {image_path}")
        return loaded

    if isinstance(image, np.ndarray):
        if image.size == 0:
            raise ValueError("Image array is empty.")
        return image

    raise TypeError("image must be a file path or a numpy array.")


def decode_qr(image: ImageInput) -> QRDecodeResult:
    """Decode a QR payload from an image path or OpenCV/NumPy image array.

    Args:
        image: Path to an image file, or an already-loaded BGR array.

    Returns:
        A ``QRDecodeResult`` describing the decoding attempt.
    """
    frame = _load_image(image)
    detector = cv2.QRCodeDetector()
    raw_text, points, _straight_qrcode = detector.detectAndDecode(frame)

    text = raw_text if raw_text else None
    detected = points is not None and len(points) > 0

    return QRDecodeResult(raw_text=text, detected=detected, points=points)


def decode_motor_id(image: ImageInput) -> str | None:
    """Return the decoded motor identifier, or ``None`` if no QR was read."""
    return decode_qr(image).motor_id
