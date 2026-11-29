"""Focused tests for the POST /analyze integration endpoint in main.py.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\\venv\\Scripts\\python.exe -m pytest -p no:cacheprovider test_api_analyze.py -v

All fixtures are existing image files or in-memory QR images. No test writes to
the passport database.
"""

from __future__ import annotations

import copy
import hashlib
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pytest
import qrcode
from fastapi.testclient import TestClient

PROJECT_DIR = Path(__file__).resolve().parent
SRC_DIR = PROJECT_DIR / "src"
for path in (str(SRC_DIR), str(PROJECT_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from decision_engine.decision_engine import (  # noqa: E402
    DECISION_VERSION,
    PATHWAY_IDS,
    STATUS_IDS,
)
from main import app  # noqa: E402
from passport_lookup import DEFAULT_PASSPORT_PATH, lookup_passport  # noqa: E402
from screening.screening import SCREENING_STATUS, SCREENING_VERSION  # noqa: E402

client = TestClient(app)

QR_DIR = PROJECT_DIR / "dataset" / "raw" / "qr_codes"
QR_IMAGE = QR_DIR / "MAGNETO-MTR-001.png"
NON_QR_IMAGE = PROJECT_DIR / "test_images" / "motor_test.jpg"
LEGACY_DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.legacy.json"

EXPECTED_DB_HASH = "b71a02d4de64b1bbbf033b956ca5066c4025f68f967ff4cecbb87b83bb17562a"
EXPECTED_LEGACY_HASH = "28a9e3738b10d1a390ed81915965997f188ebdbe6faf7d6a3bd4af67582e02c8"

SCREENING_KEYS = {
    "motor_id",
    "screening_version",
    "screening_status",
    "screening_findings",
    "missing_information",
    "evidence_quality",
    "screening_explanation",
}
DECISION_KEYS = {
    "motor_id",
    "decision_version",
    "recommended_pathway",
    "decision_status",
    "alternative_pathways",
    "decision_findings",
    "required_additional_evidence",
    "decision_explanation",
    "demo_data_warning",
}


def _upload(path: Path, content_type: str = "image/png") -> dict:
    """Build a multipart file part from an existing image, without writing."""
    return {"file": (path.name, path.read_bytes(), content_type)}


def _qr_upload(motor_id: str) -> dict:
    """Build an in-memory QR image for a motor ID, without writing a file."""
    pil_image = qrcode.make(motor_id).convert("RGB")
    frame = cv2.cvtColor(np.array(pil_image), cv2.COLOR_RGB2BGR)
    ok, encoded = cv2.imencode(".png", frame)
    assert ok
    return {"file": (f"{motor_id}.png", encoded.tobytes(), "image/png")}


def _analyze(motor_id: str) -> dict[str, Any]:
    response = client.post("/analyze", files=_upload(QR_DIR / f"{motor_id}.png"))
    assert response.status_code == 200, response.text
    return response.json()


def _finding(findings: list[dict[str, Any]], rule_id: str) -> dict[str, Any]:
    matches = [entry for entry in findings if entry.get("rule_id") == rule_id]
    assert len(matches) == 1, rule_id
    return matches[0]


def _assert_error(response: Any, status_code: int, code: str) -> dict[str, Any]:
    assert response.status_code == status_code, response.text
    body = response.json()
    assert set(body) == {"error"}
    assert body["error"]["status_code"] == status_code
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["message"], str)
    assert body["error"]["message"]
    return body


def test_01_successful_analyze_returns_combined_result() -> None:
    body = _analyze("MAGNETO-MTR-001")

    assert set(body) == {"passport", "screening", "decision"}
    assert body["passport"]["motor_id"] == "MAGNETO-MTR-001"
    assert body["screening"]["motor_id"] == "MAGNETO-MTR-001"
    assert body["decision"]["motor_id"] == "MAGNETO-MTR-001"
    assert body["decision"]["recommended_pathway"] == "further_inspection"
    assert body["decision"]["decision_status"] == "insufficient_information"


def test_02_all_32_passport_fields_are_preserved_exactly() -> None:
    stored = lookup_passport("MAGNETO-MTR-001")
    passport = _analyze("MAGNETO-MTR-001")["passport"]

    assert len(passport) == 32
    assert set(passport) == set(stored)
    assert passport == stored
    assert "field_provenance" in passport
    assert "demo_scenario" in passport
    assert passport["field_provenance"] == stored["field_provenance"]
    assert passport["demo_scenario"] == "simulated_manufacturer_declaration"
    assert passport["screening_status"] == "not_screened"
    assert passport["magnet_composition"] == "UNVERIFIED"
    assert passport["rated_current_a"] == "UNKNOWN"
    assert passport["magnet_grade"] == "UNKNOWN"
    assert passport["permanent_magnet_present"] is True
    assert passport["magnet_mass_g"] == 350
    assert passport["field_provenance"]["motor_id"]["confidence"] is None
    assert passport["field_provenance"]["motor_id"]["evidence_ref"] is None


def test_03_screening_output_has_exact_shape_and_closed_gate() -> None:
    screening = _analyze("MAGNETO-MTR-001")["screening"]

    assert set(screening) == SCREENING_KEYS
    assert screening["screening_version"] == SCREENING_VERSION
    assert screening["screening_status"] == SCREENING_STATUS
    assert screening["evidence_quality"]["laboratory_verified"] is False

    gate = _finding(screening["screening_findings"], "COMPOSITION_GATE")
    assert gate["value"]["permitted"] is False
    assert _finding(screening["screening_findings"], "DEMO_LABEL")


def test_04_decision_output_has_exact_shape_and_controlled_values() -> None:
    decision = _analyze("MAGNETO-MTR-001")["decision"]

    assert set(decision) == DECISION_KEYS
    assert decision["decision_version"] == DECISION_VERSION
    assert decision["recommended_pathway"] in PATHWAY_IDS
    assert decision["decision_status"] in STATUS_IDS
    assert decision["decision_status"] != "confirmed_recovery_route"
    assert decision["recommended_pathway"] != "rare_earth_recovery"
    assert decision["required_additional_evidence"]


def test_05_demo_warning_is_visible_in_every_section() -> None:
    body = _analyze("MAGNETO-MTR-001")

    assert body["passport"]["data_source"] == "demo_record"
    assert body["passport"]["passport_status"] == "Demo Record"
    assert "DEMO RECORD" in body["screening"]["screening_explanation"]
    assert "DEMO RECORD" in body["decision"]["demo_data_warning"]
    assert "DEMO RECORD" in body["decision"]["decision_explanation"]
    assert _finding(body["decision"]["decision_findings"], "DEC_DEMO_CAP")


@pytest.mark.parametrize(
    "motor_id",
    ["MAGNETO-MTR-001", "MAGNETO-MTR-002", "MAGNETO-MTR-004", "MAGNETO-MTR-006", "MAGNETO-MTR-008"],
)
def test_06_unverified_rare_earth_labels_are_not_upgraded(motor_id: str) -> None:
    body = _analyze(motor_id)

    assert body["passport"]["magnet_composition"] == "UNVERIFIED"
    assert body["screening"]["evidence_quality"]["laboratory_verified"] is False
    assert (
        _finding(body["screening"]["screening_findings"], "COMPOSITION_GATE")["value"]["permitted"]
        is False
    )
    assert body["decision"]["recommended_pathway"] != "rare_earth_recovery"
    assert body["decision"]["decision_status"] != "confirmed_recovery_route"
    assert all(
        entry["pathway"] != "rare_earth_recovery"
        for entry in body["decision"]["alternative_pathways"]
    )


@pytest.mark.parametrize("motor_id", ["MAGNETO-MTR-007", "MAGNETO-MTR-009"])
def test_07_unknown_magnet_presence_is_not_converted_to_false(motor_id: str) -> None:
    body = _analyze(motor_id)

    assert body["passport"]["permanent_magnet_present"] == "UNKNOWN"
    assert (
        _finding(body["screening"]["screening_findings"], "MAGNET_PRESENCE")["value"]
        == "UNKNOWN"
    )
    assert _finding(body["decision"]["decision_findings"], "DEC_UNKNOWN_PRESENCE")
    assert body["decision"]["recommended_pathway"] == "further_inspection"


def test_08_induction_motor_uses_conventional_recycling() -> None:
    body = _analyze("MAGNETO-MTR-003")

    assert body["passport"]["motor_type"] == "Induction"
    assert body["passport"]["permanent_magnet_present"] is False
    assert body["passport"]["magnet_composition"] == "NOT_APPLICABLE"
    assert body["decision"]["recommended_pathway"] == "conventional_motor_recycling"
    assert body["decision"]["decision_status"] == "potential_pathway"
    assert "DEMO RECORD" in body["decision"]["demo_data_warning"]


def test_09_evidence_objects_are_not_invented_by_the_api() -> None:
    passport = _analyze("MAGNETO-MTR-001")["passport"]

    assert "condition_assessment" not in passport
    assert "process_feasibility" not in passport


def test_10_invalid_image_returns_invalid_image() -> None:
    response = client.post(
        "/analyze",
        files={"file": ("broken.png", b"not an image", "image/png")},
    )

    _assert_error(response, 400, "INVALID_IMAGE")


def test_11_qr_not_detected_returns_not_detected() -> None:
    response = client.post(
        "/analyze", files=_upload(NON_QR_IMAGE, content_type="image/jpeg")
    )

    _assert_error(response, 422, "QR_CODE_NOT_DETECTED")


def test_12_unknown_motor_id_returns_not_found() -> None:
    response = client.post("/analyze", files=_qr_upload("MAGNETO-MTR-999"))

    _assert_error(response, 404, "MOTOR_ID_NOT_FOUND")


def test_13_missing_upload_returns_validation_error() -> None:
    response = client.post("/analyze")

    _assert_error(response, 422, "VALIDATION_ERROR")


def test_14_database_and_passport_are_unchanged_after_analysis() -> None:
    before_main = hashlib.sha256(DEFAULT_PASSPORT_PATH.read_bytes()).hexdigest()
    before_legacy = hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest()
    stored_before = copy.deepcopy(lookup_passport("MAGNETO-MTR-001"))

    body = _analyze("MAGNETO-MTR-001")

    assert body["passport"] == stored_before
    assert lookup_passport("MAGNETO-MTR-001") == stored_before
    assert hashlib.sha256(DEFAULT_PASSPORT_PATH.read_bytes()).hexdigest() == before_main
    assert hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest() == before_legacy
    assert before_main == EXPECTED_DB_HASH
    assert before_legacy == EXPECTED_LEGACY_HASH


def test_15_existing_identify_contract_is_unchanged() -> None:
    response = client.post("/identify", files=_upload(QR_IMAGE))

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == set(lookup_passport("MAGNETO-MTR-001"))
    assert len(body) == 32
    assert body == lookup_passport("MAGNETO-MTR-001")
    assert "field_provenance" in body
    assert "demo_scenario" in body
    assert body["screening_status"] == "not_screened"
