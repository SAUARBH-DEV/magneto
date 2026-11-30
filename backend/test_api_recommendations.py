r"""Focused tests for the additive POST /analyze/recommendations endpoint.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\venv\Scripts\python.exe -m pytest -p no:cacheprovider test_api_recommendations.py -v

All QR images are either existing project fixtures or generated in memory.
No test writes to a passport database, and no synthetic operational passport is
persisted.
"""

from __future__ import annotations

import copy
import hashlib
import sys
from pathlib import Path
from typing import Any

import cv2
import easyocr
import numpy as np
import pytest
import qrcode
from fastapi.testclient import TestClient

PROJECT_DIR = Path(__file__).resolve().parent
SRC_DIR = PROJECT_DIR / "src"
for path in (str(SRC_DIR), str(PROJECT_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

import main as main_module  # noqa: E402
import ocr.ocr as ocr_module  # noqa: E402
from main import app  # noqa: E402
from material_profile import resolve_material_profile  # noqa: E402
from passport_lookup import DEFAULT_PASSPORT_PATH, lookup_passport  # noqa: E402

client = TestClient(app)

ENDPOINT = "/analyze/recommendations"
QR_DIR = PROJECT_DIR / "dataset" / "raw" / "qr_codes"
QR_IMAGE = QR_DIR / "MAGNETO-MTR-001.png"
NON_QR_IMAGE = PROJECT_DIR / "test_images" / "motor_test.jpg"
LEGACY_DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.legacy.json"

EXPECTED_DB_HASH = "b71a02d4de64b1bbbf033b956ca5066c4025f68f967ff4cecbb87b83bb17562a"
EXPECTED_LEGACY_HASH = "28a9e3738b10d1a390ed81915965997f188ebdbe6faf7d6a3bd4af67582e02c8"

EXPECTED_TOP_LEVEL_KEYS = (
    "motor_id",
    "scenario",
    "motor_assessment",
    "sample_accessibility",
    "recommended_tests",
    "recovery_pathways",
    "recommended_next_action",
    "verification_requirements",
)
EXPECTED_TEST_IDS = (
    "VISUAL_INSPECTION",
    "COGGING_TEST",
    "SPECIFIC_POWER_SCREENING",
    "XRF_MATERIAL_ANALYSIS",
    "XRD_PHASE_ANALYSIS",
)
EXPECTED_PATHWAY_IDS = (
    "motor_reuse_remanufacturing",
    "direct_magnet_recycling",
    "rare_earth_recovery",
    "further_inspection",
    "conventional_motor_recycling",
)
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
DEFAULT_SAMPLE_ACCESS = {
    "status": "unknown",
    "basis": "not_provided",
    "evidence_ref_present": False,
    "explanation": (
        "No explicit sample-access evidence was supplied; disassembly "
        "information was not used to infer access."
    ),
}


def _upload(path: Path, content_type: str = "image/png") -> dict[str, Any]:
    """Build a multipart file part from an existing image, without writing."""
    return {"file": (path.name, path.read_bytes(), content_type)}


def _qr_upload(motor_id: str) -> dict[str, Any]:
    """Build an in-memory QR image for a motor ID, without writing a file."""
    pil_image = qrcode.make(motor_id).convert("RGB")
    frame = cv2.cvtColor(np.array(pil_image), cv2.COLOR_RGB2BGR)
    ok, encoded = cv2.imencode(".png", frame)
    assert ok
    return {"file": (f"{motor_id}.png", encoded.tobytes(), "image/png")}


def _post(motor_id: str) -> dict[str, Any]:
    response = client.post(ENDPOINT, files=_upload(QR_DIR / f"{motor_id}.png"))
    assert response.status_code == 200, response.text
    return response.json()


def _assert_error(response: Any, status_code: int, code: str) -> dict[str, Any]:
    assert response.status_code == status_code, response.text
    body = response.json()
    assert set(body) == {"error"}
    assert body["error"]["status_code"] == status_code
    assert body["error"]["code"] == code
    assert isinstance(body["error"]["message"], str)
    assert body["error"]["message"]
    return body


def _test_entry(body: dict[str, Any], test_id: str) -> dict[str, Any]:
    matches = [entry for entry in body["recommended_tests"] if entry["test_id"] == test_id]
    assert len(matches) == 1
    return matches[0]


def _pathway_entry(body: dict[str, Any], pathway_id: str) -> dict[str, Any]:
    matches = [
        entry for entry in body["recovery_pathways"] if entry["pathway_id"] == pathway_id
    ]
    assert len(matches) == 1
    return matches[0]


def _project_snapshot() -> dict[str, str]:
    """Return a path/hash snapshot of project files, excluding caches and venv."""
    snapshot: dict[str, str] = {}
    for path in PROJECT_DIR.rglob("*"):
        if not path.is_file():
            continue
        if "venv" in path.parts or "__pycache__" in path.parts:
            continue
        if ".pytest_cache" in path.parts:
            continue
        rel = path.relative_to(PROJECT_DIR).as_posix()
        snapshot[rel] = hashlib.sha256(path.read_bytes()).hexdigest()
    return snapshot


class _FakeOCRReader:
    """Deterministic EasyOCR stand-in used only for the endpoint regression check."""

    def __init__(self, *_args: Any, **_kwargs: Any) -> None:
        self.lines: list[tuple[str, float]] = [
            ("MANUFACTURER: MAGNETO INDUSTRIES", 0.98),
            ("MODEL: MAG-PMSM-001", 0.97),
            ("S/N: DEMO-SN-001", 0.96),
            ("MFG YEAR: 2021", 0.95),
            ("RATED POWER 5.5 kW", 0.94),
            ("RATED VOLTAGE 415 V", 0.93),
            ("RATED CURRENT 12.5 A", 0.92),
            ("RATED SPEED 1500 RPM", 0.91),
            ("FREQUENCY 50 Hz", 0.90),
        ]

    def readtext(self, _image: Any, **_kwargs: Any) -> list[tuple[str, float]]:
        return list(self.lines)


def test_01_endpoint_exists_and_accepts_multipart_file() -> None:
    routes = [
        route
        for route in app.routes
        if route.path == ENDPOINT and "POST" in (getattr(route, "methods", set()) or set())
    ]
    assert len(routes) == 1
    assert routes[0].endpoint.__name__ == "analyze_recommendations"

    response = client.post(ENDPOINT, files=_upload(QR_IMAGE))
    assert response.status_code == 200, response.text


def test_02_valid_qr_image_returns_http_200() -> None:
    body = _post("MAGNETO-MTR-001")
    assert body["motor_id"] == "MAGNETO-MTR-001"


def test_03_exact_eight_top_level_keys_and_order() -> None:
    body = _post("MAGNETO-MTR-001")
    assert tuple(body) == EXPECTED_TOP_LEVEL_KEYS
    assert len(body) == 8


def test_04_all_five_tests_appear_in_required_order() -> None:
    body = _post("MAGNETO-MTR-001")
    assert tuple(entry["test_id"] for entry in body["recommended_tests"]) == EXPECTED_TEST_IDS
    assert len(body["recommended_tests"]) == 5


def test_05_all_five_pathways_appear_in_required_order() -> None:
    body = _post("MAGNETO-MTR-001")
    assert (
        tuple(entry["pathway_id"] for entry in body["recovery_pathways"])
        == EXPECTED_PATHWAY_IDS
    )
    assert len(body["recovery_pathways"]) == 5


def test_06_mtr001_demo_is_visible_and_not_confirmed() -> None:
    body = _post("MAGNETO-MTR-001")
    scenario = body["scenario"]

    assert scenario["kind"] == "demo"
    assert scenario["is_demo"] is True
    assert scenario["demo_scenario"] == "simulated_manufacturer_declaration"
    assert scenario["data_source"] == "demo_record"
    assert scenario["passport_status"] == "Demo Record"
    assert "DEMO RECORD" in scenario["warning"]

    assessment = body["motor_assessment"]
    assert assessment["screening_status"] == "inconclusive"
    assert assessment["decision_summary"]["decision_status"] == "insufficient_information"
    assert all(
        entry["confirmation_status"] != "confirmed_recovery_route"
        for entry in body["recovery_pathways"]
    )
    assert body["recommended_next_action"]["action_id"] != "PROCEED_WITH_CONFIRMED_ROUTE"


def test_07_mtr003_demo_false_is_not_operational_absence() -> None:
    body = _post("MAGNETO-MTR-003")

    assert body["motor_assessment"]["model"] == "MAG-PMSM-003"
    assert body["motor_assessment"]["motor_type"] == "Induction"
    assert body["motor_assessment"]["permanent_magnet_present"] is False
    assert body["scenario"]["is_demo"] is True
    assert body["scenario"]["demo_scenario"] == "simulated_induction_motor"

    for pathway_id in ("direct_magnet_recycling", "rare_earth_recovery"):
        assert _pathway_entry(body, pathway_id)["status"] != "not_applicable"

    assert any(
        entry["title"] == "Confirm no permanent magnets on a real motor"
        for entry in body["verification_requirements"]
    )


def test_08_mtr007_preserves_unknown_presence() -> None:
    body = _post("MAGNETO-MTR-007")
    assessment = body["motor_assessment"]

    assert assessment["permanent_magnet_present"] == "UNKNOWN"
    assert assessment["magnet_type"] == "UNKNOWN"
    assert _pathway_entry(body, "direct_magnet_recycling")["status"] != "not_applicable"
    assert _pathway_entry(body, "further_inspection")["status"] == "recommended"


def test_09_sample_accessibility_defaults_to_unknown() -> None:
    body = _post("MAGNETO-MTR-001")
    assert body["sample_accessibility"] == DEFAULT_SAMPLE_ACCESS

    disassembly = body["motor_assessment"]["disassembly_information"]
    assert isinstance(disassembly, str) and disassembly
    assert body["sample_accessibility"]["status"] == "unknown"


def test_10_invalid_image_returns_established_400_error() -> None:
    response = client.post(
        ENDPOINT,
        files={"file": ("broken.png", b"not an image", "image/png")},
    )
    _assert_error(response, 400, "INVALID_IMAGE")


def test_11_missing_qr_returns_established_422_error() -> None:
    response = client.post(ENDPOINT, files=_upload(NON_QR_IMAGE, content_type="image/jpeg"))
    _assert_error(response, 422, "QR_CODE_NOT_DETECTED")


def test_12_unknown_motor_id_returns_established_404_error() -> None:
    response = client.post(ENDPOINT, files=_qr_upload("MAGNETO-MTR-999"))
    _assert_error(response, 404, "MOTOR_ID_NOT_FOUND")


def test_13_database_error_uses_established_mapping(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _fail(_frame: Any) -> dict[str, Any]:
        raise main_module.PassportDatabaseError("database unavailable")

    monkeypatch.setattr(main_module, "identify_passport", _fail)
    response = client.post(ENDPOINT, files=_upload(QR_IMAGE))
    _assert_error(response, 503, "PASSPORT_DATABASE_ERROR")


def test_14_unexpected_error_uses_established_envelope(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _fail(_frame: Any) -> dict[str, Any]:
        raise RuntimeError("unexpected")

    monkeypatch.setattr(main_module, "identify_passport", _fail)
    local_client = TestClient(app, raise_server_exceptions=False)
    response = local_client.post(ENDPOINT, files=_upload(QR_IMAGE))
    _assert_error(response, 500, "INTERNAL_ERROR")


def test_15_no_passport_database_mutation() -> None:
    db_before = hashlib.sha256(DEFAULT_PASSPORT_PATH.read_bytes()).hexdigest()
    legacy_before = hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest()
    stored_before = copy.deepcopy(lookup_passport("MAGNETO-MTR-001"))

    body = _post("MAGNETO-MTR-001")

    assert body["motor_id"] == "MAGNETO-MTR-001"
    assert lookup_passport("MAGNETO-MTR-001") == stored_before
    assert hashlib.sha256(DEFAULT_PASSPORT_PATH.read_bytes()).hexdigest() == db_before
    assert hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest() == legacy_before
    assert db_before == EXPECTED_DB_HASH
    assert legacy_before == EXPECTED_LEGACY_HASH


def test_16_no_uploaded_image_is_written_to_disk(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _fail_imwrite(*_args: Any, **_kwargs: Any) -> bool:
        raise AssertionError("cv2.imwrite must not be called by the API")

    monkeypatch.setattr(cv2, "imwrite", _fail_imwrite)
    before = _project_snapshot()

    response = client.post(ENDPOINT, files=_upload(QR_IMAGE))

    after = _project_snapshot()
    assert response.status_code == 200, response.text
    assert after == before


def test_17_existing_analyze_response_remains_exact() -> None:
    response = client.post("/analyze", files=_upload(QR_IMAGE))
    assert response.status_code == 200, response.text
    body = response.json()

    assert tuple(body) == ("passport", "screening", "decision")
    assert body["passport"] == lookup_passport("MAGNETO-MTR-001")
    assert set(body["screening"]) == SCREENING_KEYS
    assert set(body["decision"]) == DECISION_KEYS


def test_18_identify_ocr_and_manual_endpoints_remain_unaffected(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    identify_response = client.post("/identify", files=_upload(QR_IMAGE))
    assert identify_response.status_code == 200, identify_response.text
    assert identify_response.json() == lookup_passport("MAGNETO-MTR-001")

    monkeypatch.setattr(ocr_module, "_READER", None)
    monkeypatch.setattr(easyocr, "Reader", lambda *_args, **_kwargs: _FakeOCRReader())
    ocr_response = client.post("/ocr/extract", files=_upload(NON_QR_IMAGE, "image/jpeg"))
    assert ocr_response.status_code == 200, ocr_response.text
    assert set(ocr_response.json()) == {
        "extracted_fields",
        "raw_text",
        "extraction_summary",
    }

    manual_response = client.post(
        "/screening/manual", json={"rated_power_kw": 6, "motor_mass_kg": 18}
    )
    assert manual_response.status_code == 200, manual_response.text
    assert set(manual_response.json()) == {
        "subject",
        "calculation",
        "screening",
        "decision",
        "provenance",
    }


def test_19_all_ten_demo_passports_keep_contract_and_material_summary() -> None:
    expected_pathways = {
        "MAGNETO-MTR-001": "RARE_EARTH_CANDIDATE",
        "MAGNETO-MTR-002": "RARE_EARTH_CANDIDATE",
        "MAGNETO-MTR-003": "NO_PERMANENT_MAGNET",
        "MAGNETO-MTR-004": "RARE_EARTH_CANDIDATE",
        "MAGNETO-MTR-005": "NON_RARE_EARTH_MAGNET",
        "MAGNETO-MTR-006": "RARE_EARTH_CANDIDATE",
        "MAGNETO-MTR-007": "UNKNOWN",
        "MAGNETO-MTR-008": "RARE_EARTH_CANDIDATE",
        "MAGNETO-MTR-009": "UNKNOWN",
        "MAGNETO-MTR-010": "NON_RARE_EARTH_MAGNET",
    }

    for motor_id, expected_category in expected_pathways.items():
        body = _post(motor_id)
        passport = lookup_passport(motor_id)
        category = resolve_material_profile(passport)["category"]

        assert tuple(body) == EXPECTED_TOP_LEVEL_KEYS
        assert category == expected_category
        assert (
            f"material profile {expected_category};"
            in body["motor_assessment"]["decision_summary"]["summary"]
        )
        assert body["scenario"]["is_demo"] is True
        assert all(
            entry["confirmation_status"] != "confirmed_recovery_route"
            for entry in body["recovery_pathways"]
        )
        assert body["recommended_next_action"]["action_id"] == "CONFIRM_NON_DEMO_RECORD"


def test_20_api_pathway_and_test_vocabularies_are_unchanged() -> None:
    body = _post("MAGNETO-MTR-005")

    assert tuple(entry["test_id"] for entry in body["recommended_tests"]) == EXPECTED_TEST_IDS
    assert tuple(
        entry["pathway_id"] for entry in body["recovery_pathways"]
    ) == EXPECTED_PATHWAY_IDS
    assert _pathway_entry(body, "rare_earth_recovery")["status"] == "blocked"
    assert set(body["recommended_next_action"]) == {
        "action_id",
        "title",
        "explanation",
    }
