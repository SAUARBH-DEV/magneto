"""Focused tests for the additive POST /screening/manual endpoint.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\\venv\\Scripts\\python.exe -m pytest -p no:cacheprovider test_api_screening_manual.py -v

EasyOCR, YOLO, QR decoding, and passport lookup are not used by this endpoint.
No test writes to the passport database or to disk.
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

PROJECT_DIR = Path(__file__).resolve().parent
SRC_DIR = PROJECT_DIR / "src"
for path in (str(SRC_DIR), str(PROJECT_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from main import app  # noqa: E402

client = TestClient(app)
ENDPOINT = "/screening/manual"

DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.json"
LEGACY_DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.legacy.json"
EXPECTED_DB_HASH = "b71a02d4de64b1bbbf033b956ca5066c4025f68f967ff4cecbb87b83bb17562a"
EXPECTED_LEGACY_HASH = "28a9e3738b10d1a390ed81915965997f188ebdbe6faf7d6a3bd4af67582e02c8"

RESPONSE_KEYS = {"subject", "calculation", "screening", "decision", "provenance"}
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
REQUIRED_EVIDENCE_TYPES = {
    "motor_identification",
    "magnet_presence_inspection",
    "magnet_type_resolution",
    "laboratory_composition_report",
}
INTERPRETATION = (
    "User-provided specific power is a supporting screening indicator only. "
    "It does not establish magnet presence, NdFeB or SmCo composition, magnet "
    "grade, rare-earth content, or laboratory verification."
)
EXPECTED_ROUTES = {
    "/": {"methods": {"GET"}, "endpoint": "root"},
    "/health": {"methods": {"GET"}, "endpoint": "health"},
    "/identify": {"methods": {"POST"}, "endpoint": "identify"},
    "/api/scan/qr": {"methods": {"POST"}, "endpoint": "scan_qr_payload"},
    "/analyze": {"methods": {"POST"}, "endpoint": "analyze"},
    "/analyze/recommendations": {
        "methods": {"POST"},
        "endpoint": "analyze_recommendations",
    },
    "/ocr/extract": {"methods": {"POST"}, "endpoint": "ocr_extract"},
    "/screening/manual": {"methods": {"POST"}, "endpoint": "screening_manual"},
    "/demo/scenarios": {"methods": {"GET"}, "endpoint": "demo_scenarios"},
    "/assess": {"methods": {"POST"}, "endpoint": "assess"},
}


def _post(payload: Any) -> Any:
    try:
        return client.post(ENDPOINT, json=payload)
    except ValueError:
        # httpx refuses to encode non-finite floats. Send the non-standard
        # JSON literal explicitly so the endpoint's own validator is tested.
        return client.post(
            ENDPOINT,
            content=json.dumps(payload, allow_nan=True),
            headers={"Content-Type": "application/json"},
        )


def _success(payload: dict[str, Any]) -> dict[str, Any]:
    response = _post(payload)
    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == RESPONSE_KEYS
    return body


def _assert_validation_error(response: Any) -> dict[str, Any]:
    assert response.status_code == 422, response.text
    body = response.json()
    assert body == {
        "error": {
            "code": "VALIDATION_ERROR",
            "message": "Invalid manual screening input.",
            "status_code": 422,
        }
    }
    return body


def _missing_field(body: dict[str, Any], field: str) -> dict[str, Any]:
    for entry in body["screening"]["missing_information"]:
        if entry["field"] == field:
            return entry
    raise AssertionError(f"Missing information entry: {field}")


def _decision_finding(body: dict[str, Any], rule_id: str) -> dict[str, Any]:
    for finding in body["decision"]["decision_findings"]:
        if finding["rule_id"] == rule_id:
            return finding
    raise AssertionError(f"Missing decision finding: {rule_id}")


def test_01_six_kw_eighteen_kg_returns_333_3() -> None:
    body = _success({"rated_power_kw": 6, "motor_mass_kg": 18})
    value = body["calculation"]["specific_power_w_per_kg"]
    assert value == 333.3
    assert value == round(value, 1)
    assert body["calculation"]["formula"] == (
        "round(rated_power_kw * 1000 / motor_mass_kg, 1)"
    )
    assert body["calculation"]["rounded_to_decimals"] == 1
    assert body["screening"]["screening_findings"][0]["value"][
        "specific_power_w_per_kg"
    ] == 333.3


def test_02_five_point_five_kw_eighteen_kg_returns_305_6() -> None:
    body = _success({"rated_power_kw": 5.5, "motor_mass_kg": 18})
    value = body["calculation"]["specific_power_w_per_kg"]
    assert value == 305.6
    assert value == round(value, 1)


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({}, id="missing-fields"),
        pytest.param({"rated_power_kw": 6}, id="missing-mass"),
        pytest.param({"motor_mass_kg": 18}, id="missing-power"),
        pytest.param({"rated_power_kw": None, "motor_mass_kg": 18}, id="null-power"),
        pytest.param({"rated_power_kw": 6, "motor_mass_kg": None}, id="null-mass"),
        pytest.param({"rated_power_kw": 0, "motor_mass_kg": 18}, id="zero-power"),
        pytest.param({"rated_power_kw": -1, "motor_mass_kg": 18}, id="negative-power"),
        pytest.param({"rated_power_kw": -0.0, "motor_mass_kg": 18}, id="negative-zero-power"),
        pytest.param({"rated_power_kw": 6, "motor_mass_kg": 0}, id="zero-mass"),
        pytest.param({"rated_power_kw": 6, "motor_mass_kg": -1}, id="negative-mass"),
        pytest.param({"rated_power_kw": True, "motor_mass_kg": 18}, id="bool-power"),
        pytest.param({"rated_power_kw": 6, "motor_mass_kg": False}, id="bool-mass"),
        pytest.param({"rated_power_kw": "6", "motor_mass_kg": 18}, id="string-power"),
        pytest.param({"rated_power_kw": 6, "motor_mass_kg": "18"}, id="string-mass"),
        pytest.param(
            {"rated_power_kw": float("nan"), "motor_mass_kg": 18}, id="nan-power"
        ),
        pytest.param(
            {"rated_power_kw": 6, "motor_mass_kg": float("nan")}, id="nan-mass"
        ),
        pytest.param(
            {"rated_power_kw": float("inf"), "motor_mass_kg": 18}, id="inf-power"
        ),
        pytest.param(
            {"rated_power_kw": 6, "motor_mass_kg": float("-inf")}, id="neg-inf-mass"
        ),
        pytest.param(
            {
                "rated_power_kw": 6,
                "motor_mass_kg": 18,
                "motor_id": "MAGNETO-MTR-001",
            },
            id="unexpected-motor-id",
        ),
        pytest.param(
            {"rated_power_kw": 6, "motor_mass_kg": 18, "threshold": 500},
            id="unexpected-threshold",
        ),
        pytest.param([6, 18], id="non-object"),
    ],
)
def test_03_invalid_inputs_use_shared_validation_envelope(payload: Any) -> None:
    body = _assert_validation_error(_post(payload))
    assert set(body) == {"error"}
    assert "calculation" not in body
    assert "screening" not in body
    assert "decision" not in body


def test_04_malformed_json_uses_shared_validation_envelope() -> None:
    response = client.post(
        ENDPOINT, content=b"{", headers={"Content-Type": "application/json"}
    )
    _assert_validation_error(response)


def test_05_response_shapes_and_no_fabricated_passport() -> None:
    body = _success({"rated_power_kw": 6, "motor_mass_kg": 18})
    assert body["subject"] == {"type": "manual_input", "motor_id": None}
    assert set(body["screening"]) == SCREENING_KEYS
    assert set(body["decision"]) == DECISION_KEYS
    assert body["screening"]["motor_id"] is None
    assert body["decision"]["motor_id"] is None
    assert "passport" not in body


def test_06_screening_finding_uses_existing_structure_and_safeguard_text() -> None:
    body = _success({"rated_power_kw": 6, "motor_mass_kg": 18})
    finding = body["screening"]["screening_findings"][0]
    assert set(finding) == {
        "rule_id",
        "source_fields",
        "value",
        "interpretation",
        "evidence_tier",
    }
    assert finding["rule_id"] == "MANUAL_POWER_TO_MASS"
    assert finding["source_fields"] == ["rated_power_kw", "motor_mass_kg"]
    assert finding["interpretation"] == INTERPRETATION
    assert finding["evidence_tier"] == "user_provided"
    assert body["screening"]["screening_status"] == "inconclusive"


def test_07_input_provenance_is_user_provided_and_unverified() -> None:
    body = _success({"rated_power_kw": 6, "motor_mass_kg": 18})
    for field in ("rated_power_kw", "motor_mass_kg"):
        provenance = body["provenance"][field]
        assert provenance["origin"] == "user_provided"
        assert provenance["verification"] == "unverified"
        assert provenance["status"] == "unverified"
        assert provenance["confidence"] is None
        assert provenance["evidence_ref"] is None


def test_08_derived_power_provenance_is_estimated_and_unverified() -> None:
    provenance = _success({"rated_power_kw": 6, "motor_mass_kg": 18})["provenance"][
        "specific_power_w_per_kg"
    ]
    assert provenance["origin"] == "estimated"
    assert provenance["verification"] == "unverified"
    assert provenance["status"] == "unverified"
    assert provenance["confidence"] is None
    assert provenance["evidence_ref"] is None
    assert provenance["derived_from"] == ["rated_power_kw", "motor_mass_kg"]


def test_09_unknown_magnet_presence_and_composition_are_preserved() -> None:
    body = _success({"rated_power_kw": 6, "motor_mass_kg": 18})
    assert _missing_field(body, "permanent_magnet_present")["value"] == "UNKNOWN"
    assert _missing_field(body, "magnet_type")["value"] == "UNKNOWN"
    assert _missing_field(body, "magnet_composition")["value"] == "UNVERIFIED"
    assert _missing_field(body, "composition_verification_status")["value"] == (
        "UNKNOWN"
    )
    assert body["screening"]["evidence_quality"]["laboratory_verified"] is False


def test_10_high_specific_power_never_infers_rare_earth_or_confirms_recovery() -> None:
    body = _success({"rated_power_kw": 1000, "motor_mass_kg": 1})
    assert body["calculation"]["specific_power_w_per_kg"] == 1000000.0
    decision = body["decision"]
    assert decision["recommended_pathway"] == "further_inspection"
    assert decision["decision_status"] == "insufficient_information"
    assert decision["alternative_pathways"] == []
    assert "rare_earth_recovery" not in json.dumps(body)
    assert "confirmed_recovery_route" not in json.dumps(body)
    assert {
        item["evidence_type"] for item in decision["required_additional_evidence"]
    } == REQUIRED_EVIDENCE_TYPES


def test_11_no_laboratory_verification_upgrade() -> None:
    body = _success({"rated_power_kw": 1000, "motor_mass_kg": 1})
    quality = body["screening"]["evidence_quality"]
    assert quality["overall_tier"] == "unverified"
    assert quality["origin"] == "user_provided"
    assert quality["laboratory_verified"] is False
    assert quality["evidence_ref_present"] is False
    assert quality["confidence"] is None
    assert _decision_finding(body, "DEC_COMPOSITION_GATE")["value"]["permitted"] is False
    assert _decision_finding(body, "DEC_COMPOSITION_GATE")["value"][
        "laboratory_verified"
    ] is False


def test_12_no_confirmed_recovery_route_from_manual_inputs() -> None:
    body = _success({"rated_power_kw": 6, "motor_mass_kg": 18})
    decision = body["decision"]
    assert decision["recommended_pathway"] == "further_inspection"
    assert decision["decision_status"] == "insufficient_information"
    assert decision["alternative_pathways"] == []
    assert decision["required_additional_evidence"]
    assert all(
        item["blocks_confirmation"] is True
        for item in decision["required_additional_evidence"]
    )


def test_13_passport_databases_are_unchanged() -> None:
    before = (
        hashlib.sha256(DB_PATH.read_bytes()).hexdigest(),
        hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest(),
    )
    _success({"rated_power_kw": 6, "motor_mass_kg": 18})
    _success({"rated_power_kw": 1000, "motor_mass_kg": 1})
    _assert_validation_error(_post({"rated_power_kw": 0, "motor_mass_kg": 18}))
    after = (
        hashlib.sha256(DB_PATH.read_bytes()).hexdigest(),
        hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest(),
    )
    assert before == (EXPECTED_DB_HASH, EXPECTED_LEGACY_HASH)
    assert after == before


def test_14_existing_api_routes_and_contracts_are_unchanged() -> None:
    built_in_paths = {"/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"}
    actual: dict[str, dict[str, Any]] = {}
    for route in app.routes:
        if route.path in built_in_paths:
            continue
        actual[route.path] = {
            "methods": set(getattr(route, "methods", []) or []),
            "endpoint": getattr(route, "endpoint", None).__name__,
        }
    assert set(actual) == set(EXPECTED_ROUTES)
    for path, expected in EXPECTED_ROUTES.items():
        assert actual[path] == expected
