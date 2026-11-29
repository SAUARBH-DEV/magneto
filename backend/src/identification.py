"""Direct OpenCV QR decoding and digital passport lookup.

This module does not use YOLO, OCR, or any network service. It decodes a QR
payload with ``cv2.QRCodeDetector``, extracts the motor ID, loads the local
passport JSON, and returns the matching passport dictionary unchanged.

No authenticity check or magnet-composition inference is performed here.
Demo-record and unverified-composition labels in the stored record are
preserved exactly as written.
"""

from __future__ import annotations

from pathlib import Path

import cv2

from passport_lookup import DEFAULT_PASSPORT_PATH, Passport, load_passports, lookup_passport
from qr_scanner.qr_decoder import ImageInput, QRDecodeResult, decode_qr

__all__ = [
    "IdentificationError",
    "InvalidImageError",
    "InvalidImagePathError",
    "MotorIDNotFoundError",
    "PassportDatabaseError",
    "QRCodeNotDetectedError",
    "QRCodeUnreadableError",
    "identify_passport",
]


class IdentificationError(Exception):
    """Base class for identification failures."""


class InvalidImageError(IdentificationError):
    """The supplied image could not be used."""


class InvalidImagePathError(InvalidImageError):
    """The supplied image path is missing or unreadable."""


class QRCodeNotDetectedError(IdentificationError):
    """OpenCV found no QR geometry in the image."""


class QRCodeUnreadableError(IdentificationError):
    """QR geometry was found, but no payload could be decoded."""


class MotorIDNotFoundError(IdentificationError):
    """The decoded motor ID has no passport record."""


class PassportDatabaseError(IdentificationError):
    """The passport JSON is missing, unreadable, or malformed."""


def identify_passport(
    image: ImageInput,
    passport_path: str | Path = DEFAULT_PASSPORT_PATH,
) -> Passport:
    """Identify a motor from a QR image and return its complete passport.

    Args:
        image: Image file path or OpenCV/NumPy image array containing a QR code.
        passport_path: Path to the passport JSON database. Defaults to the
            project's ``dataset/passports/motors.json``.

    Returns:
        The matching passport record as a plain Python dictionary, exactly as
        stored in the JSON database.

    Raises:
        InvalidImagePathError: Image path does not exist or cannot be read.
        InvalidImageError: Image input is empty or of an unsupported type.
        QRCodeNotDetectedError: No QR code was detected in the image.
        QRCodeUnreadableError: QR code was detected but no text was decoded.
        PassportDatabaseError: Passport JSON is missing or invalid.
        MotorIDNotFoundError: No passport matches the decoded motor ID.
    """
    try:
        qr_result: QRDecodeResult = decode_qr(image)
    except FileNotFoundError as exc:
        raise InvalidImagePathError(f"Image file not found: {exc}") from exc
    except ValueError as exc:
        raise InvalidImageError(f"Invalid or unreadable image: {exc}") from exc
    except TypeError as exc:
        raise InvalidImageError(f"Unsupported image input: {exc}") from exc
    except cv2.error as exc:
        raise QRCodeUnreadableError(f"OpenCV QR decoding failed: {exc}") from exc

    if not qr_result.detected:
        raise QRCodeNotDetectedError("No QR code was detected in the image.")

    motor_id = qr_result.motor_id
    if motor_id is None:
        raise QRCodeUnreadableError(
            "A QR code was detected, but its payload could not be read."
        )

    try:
        passports = load_passports(passport_path)
    except (OSError, ValueError) as exc:
        raise PassportDatabaseError(
            f"Passport database is missing or invalid: {exc}"
        ) from exc

    passport = lookup_passport(motor_id, passports=passports)
    if passport is None:
        raise MotorIDNotFoundError(
            f"No passport found for decoded motor_id: {motor_id}"
        )

    return passport
