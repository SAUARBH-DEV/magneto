"""Standalone tests for src/qr_scanner/qr_decoder.py.

Run with the project virtual environment:
    .\\venv\\Scripts\\python.exe test_qr_decoding.py
"""

from __future__ import annotations

import sys
from pathlib import Path

import cv2

PROJECT_DIR = Path(__file__).resolve().parent
SRC_DIR = PROJECT_DIR / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from qr_scanner.qr_decoder import (  # noqa: E402
    QRDecodeResult,
    decode_motor_id,
    decode_qr,
)

QR_DIR = PROJECT_DIR / "dataset" / "raw" / "qr_codes"
NON_QR_IMAGE = PROJECT_DIR / "test_images" / "motor_test.jpg"


def test_all_generated_qr_codes_decode_to_their_ids() -> None:
    qr_files = sorted(QR_DIR.glob("*.png"))

    assert len(qr_files) == 10

    for qr_file in qr_files:
        expected_id = qr_file.stem
        result = decode_qr(qr_file)

        assert isinstance(result, QRDecodeResult)
        assert result.detected is True
        assert result.raw_text == expected_id
        assert result.motor_id == expected_id
        assert decode_motor_id(qr_file) == expected_id


def test_array_input_decodes() -> None:
    sample = QR_DIR / "MAGNETO-MTR-005.png"
    image = cv2.imread(str(sample))

    assert image is not None
    assert decode_motor_id(image) == "MAGNETO-MTR-005"


def test_non_qr_image_returns_none() -> None:
    assert NON_QR_IMAGE.is_file()

    result = decode_qr(NON_QR_IMAGE)

    assert result.raw_text is None
    assert result.motor_id is None


def test_missing_file_raises() -> None:
    try:
        decode_qr(QR_DIR / "DOES-NOT-EXIST.png")
    except FileNotFoundError:
        return

    raise AssertionError("Missing image should raise FileNotFoundError.")


if __name__ == "__main__":
    test_all_generated_qr_codes_decode_to_their_ids()
    test_array_input_decodes()
    test_non_qr_image_returns_none()
    test_missing_file_raises()

    print("All QR decoding tests passed.")
