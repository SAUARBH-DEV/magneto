"""Standalone tests for src/identification.py.

Run with the project virtual environment:
    .\\venv\\Scripts\\python.exe test_identification.py
"""

from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np
import qrcode

PROJECT_DIR = Path(__file__).resolve().parent
SRC_DIR = PROJECT_DIR / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

import identification  # noqa: E402
from identification import (  # noqa: E402
    IdentificationError,
    InvalidImageError,
    InvalidImagePathError,
    MotorIDNotFoundError,
    PassportDatabaseError,
    QRCodeNotDetectedError,
    QRCodeUnreadableError,
    identify_passport,
)
from qr_scanner.qr_decoder import QRDecodeResult  # noqa: E402

QR_DIR = PROJECT_DIR / "dataset" / "raw" / "qr_codes"
NON_QR_IMAGE = PROJECT_DIR / "test_images" / "motor_test.jpg"


def test_identify_magneto_mtr_001_returns_complete_dict() -> None:
    passport = identify_passport(QR_DIR / "MAGNETO-MTR-001.png")

    assert isinstance(passport, dict)
    assert passport["motor_id"] == "MAGNETO-MTR-001"
    assert passport["model"] == "MAG-PMSM-001"
    assert passport["passport_status"] == "Demo Record"
    assert passport["magnet_composition"] == "UNVERIFIED"
    assert {
        "motor_id", "manufacturer", "model", "motor_type", "manufacturing_year",
        "serial_number", "rated_power_kw", "rated_voltage_v", "rated_current_a",
        "rated_speed_rpm", "frequency_hz", "motor_mass_kg",
        "permanent_magnet_present", "magnet_type", "magnet_composition",
        "magnet_mass_g", "magnet_location", "magnet_grade", "magnet_coating",
        "number_of_magnets", "composition_verification_status",
        "disassembly_information", "recycling_recommendation",
        "identification_method", "screening_status", "power_density_w_per_kg",
        "cogging_observation", "data_source", "passport_status", "last_updated",
    }.issubset(passport)


def test_identify_magneto_mtr_002_returns_complete_dict() -> None:
    passport = identify_passport(QR_DIR / "MAGNETO-MTR-002.png")

    assert isinstance(passport, dict)
    assert passport["motor_id"] == "MAGNETO-MTR-002"
    assert passport["model"] == "MAG-PMSM-002"
    assert passport["passport_status"] == "Demo Record"
    assert {
        "motor_id", "manufacturer", "model", "motor_type", "manufacturing_year",
        "serial_number", "rated_power_kw", "rated_voltage_v", "rated_current_a",
        "rated_speed_rpm", "frequency_hz", "motor_mass_kg",
        "permanent_magnet_present", "magnet_type", "magnet_composition",
        "magnet_mass_g", "magnet_location", "magnet_grade", "magnet_coating",
        "number_of_magnets", "composition_verification_status",
        "disassembly_information", "recycling_recommendation",
        "identification_method", "screening_status", "power_density_w_per_kg",
        "cogging_observation", "data_source", "passport_status", "last_updated",
    }.issubset(passport)


def test_invalid_image_path_raises() -> None:
    try:
        identify_passport(QR_DIR / "DOES-NOT-EXIST.png")
    except InvalidImagePathError:
        return
    except IdentificationError as exc:  # pragma: no cover - defensive
        raise AssertionError(f"Wrong exception type: {type(exc).__name__}") from exc

    raise AssertionError("Invalid image path should raise InvalidImagePathError.")


def test_non_qr_image_raises_not_detected() -> None:
    assert NON_QR_IMAGE.is_file()

    try:
        identify_passport(NON_QR_IMAGE)
    except QRCodeNotDetectedError:
        return

    raise AssertionError("Non-QR image should raise QRCodeNotDetectedError.")


def test_unreadable_qr_raises() -> None:
    original_decode_qr = identification.decode_qr
    identification.decode_qr = lambda image: QRDecodeResult(
        raw_text=None, detected=True
    )

    try:
        try:
            identify_passport(QR_DIR / "MAGNETO-MTR-001.png")
        except QRCodeUnreadableError:
            return
    finally:
        identification.decode_qr = original_decode_qr

    raise AssertionError("Detected-but-empty QR should raise QRCodeUnreadableError.")


def test_unknown_motor_id_raises() -> None:
    pil_image = qrcode.make("MAGNETO-MTR-999").convert("RGB")
    image_array = cv2.cvtColor(np.array(pil_image), cv2.COLOR_RGB2BGR)

    try:
        identify_passport(image_array)
    except MotorIDNotFoundError:
        return
    except InvalidImageError as exc:  # pragma: no cover - defensive
        raise AssertionError(f"Unexpected image error: {exc}") from exc

    raise AssertionError("Unknown motor ID should raise MotorIDNotFoundError.")


def test_missing_passport_json_raises() -> None:
    with tempfile.TemporaryDirectory() as temp_dir:
        missing_path = Path(temp_dir) / "missing.json"

        try:
            identify_passport(
                QR_DIR / "MAGNETO-MTR-001.png", passport_path=missing_path
            )
        except PassportDatabaseError:
            return

    raise AssertionError("Missing passport JSON should raise PassportDatabaseError.")


def test_invalid_passport_json_raises() -> None:
    with tempfile.TemporaryDirectory() as temp_dir:
        invalid_path = Path(temp_dir) / "invalid.json"
        invalid_path.write_text("{not valid json", encoding="utf-8")

        try:
            identify_passport(
                QR_DIR / "MAGNETO-MTR-001.png", passport_path=invalid_path
            )
        except PassportDatabaseError:
            return

    raise AssertionError("Invalid passport JSON should raise PassportDatabaseError.")


if __name__ == "__main__":
    test_identify_magneto_mtr_001_returns_complete_dict()
    test_identify_magneto_mtr_002_returns_complete_dict()
    test_invalid_image_path_raises()
    test_non_qr_image_raises_not_detected()
    test_unreadable_qr_raises()
    test_unknown_motor_id_raises()
    test_missing_passport_json_raises()
    test_invalid_passport_json_raises()

    print("All identification tests passed.")
