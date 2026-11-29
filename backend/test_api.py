"""Focused tests for the initial FastAPI backend in main.py.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\\venv\\Scripts\\python.exe -m pytest -p no:cacheprovider test_api.py -v

Only this file should be collected: test_detection.py has filesystem side
effects at import time.
"""

from __future__ import annotations

import hashlib
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest
import qrcode
from fastapi.testclient import TestClient

PROJECT_DIR = Path(__file__).resolve().parent
if str(PROJECT_DIR) not in sys.path:
    sys.path.insert(0, str(PROJECT_DIR))

from main import app  # noqa: E402
from passport_lookup import DEFAULT_PASSPORT_PATH, lookup_passport  # noqa: E402

client = TestClient(app)

QR_IMAGE = PROJECT_DIR / "dataset" / "raw" / "qr_codes" / "MAGNETO-MTR-001.png"
NON_QR_IMAGE = PROJECT_DIR / "test_images" / "motor_test.jpg"


def _upload(path: Path, content_type: str = "image/png") -> dict:
    """Build a multipart file part from an existing image, without writing."""
    return {"file": (path.name, path.read_bytes(), content_type)}


def _assert_error(response, status_code: int, code: str) -> dict:
    """Assert the shared error envelope and return its contents."""
    assert response.status_code == status_code, response.text
    body = response.json()
    assert set(body) == {"error"}
    assert body["error"]["status_code"] == status_code
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["message"], str)
    assert body["error"]["message"]
    return body


def test_a_root_returns_service_info() -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert response.json() == {
        "service": "Magnet Passport India",
        "version": "0.1.0",
    }


def test_b_health_returns_ok() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_c_successful_identification_returns_complete_passport() -> None:
    response = client.post("/identify", files=_upload(QR_IMAGE))

    assert response.status_code == 200, response.text
    body = response.json()

    assert body["motor_id"] == "MAGNETO-MTR-001"
    assert len(body) == 32
    assert "field_provenance" in body
    assert "demo_scenario" in body
    assert body["passport_status"] == "Demo Record"
    assert body["magnet_composition"] == "UNVERIFIED"
    assert body == lookup_passport("MAGNETO-MTR-001")


def test_d_non_qr_image_returns_not_detected() -> None:
    response = client.post(
        "/identify", files=_upload(NON_QR_IMAGE, content_type="image/jpeg")
    )

    _assert_error(response, 422, "QR_CODE_NOT_DETECTED")


def test_e_missing_upload_returns_validation_error() -> None:
    response = client.post("/identify")

    _assert_error(response, 422, "VALIDATION_ERROR")


def test_f_invalid_image_bytes_returns_invalid_image() -> None:
    response = client.post(
        "/identify",
        files={"file": ("broken.png", b"not an image", "image/png")},
    )

    _assert_error(response, 400, "INVALID_IMAGE")


def test_g_unknown_motor_id_returns_not_found() -> None:
    pil_image = qrcode.make("MAGNETO-MTR-999").convert("RGB")
    frame = cv2.cvtColor(np.array(pil_image), cv2.COLOR_RGB2BGR)
    ok, encoded = cv2.imencode(".png", frame)
    assert ok

    response = client.post(
        "/identify",
        files={"file": ("MAGNETO-MTR-999.png", encoded.tobytes(), "image/png")},
    )

    _assert_error(response, 404, "MOTOR_ID_NOT_FOUND")


@pytest.mark.parametrize(
    "origin", ["http://localhost:5173", "http://localhost:3000"]
)
def test_h_cors_preflight_allows_react_origin(origin: str) -> None:
    response = client.options(
        "/identify",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin
    assert "POST" in response.headers["access-control-allow-methods"]
    assert "content-type" in response.headers["access-control-allow-headers"].lower()


def test_i_database_unchanged_after_successful_identification() -> None:
    before = hashlib.sha256(DEFAULT_PASSPORT_PATH.read_bytes()).hexdigest()

    response = client.post("/identify", files=_upload(QR_IMAGE))

    after = hashlib.sha256(DEFAULT_PASSPORT_PATH.read_bytes()).hexdigest()
    assert response.status_code == 200, response.text
    assert before == after
