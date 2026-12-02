"""Focused tests for POST /api/scan/qr, GET /demo/scenarios, and POST /assess.

Verifies shared-engine integration across Stages 1, 2, and 3, explicit
synthetic showcase gating, ordinary demo-record protection, and strict
scientific boundaries without mutating motors.json.
"""

from __future__ import annotations

import copy
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

PROJECT_DIR = Path(__file__).resolve().parent
SRC_DIR = PROJECT_DIR / "src"
for path in (str(SRC_DIR), str(PROJECT_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from main import app  # noqa: E402
from passport_lookup import DEFAULT_PASSPORT_PATH  # noqa: E402

client = TestClient(app)

DB_PATH = DEFAULT_PASSPORT_PATH
LEGACY_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.legacy.json"
EXPECTED_DB_HASH = "b71a02d4de64b1bbbf033b956ca5066c4025f68f967ff4cecbb87b83bb17562a"
EXPECTED_LEGACY_HASH = "28a9e3738b10d1a390ed81915965997f188ebdbe6faf7d6a3bd4af67582e02c8"
RECOMMENDATION_KEYS = [
    "motor_id",
    "scenario",
    "motor_assessment",
    "sample_accessibility",
    "recommended_tests",
    "recovery_pathways",
    "recommended_next_action",
    "verification_requirements",
]


def _pathway(rec: dict[str, Any], pathway_id: str) -> dict[str, Any]:
    for entry in rec["recovery_pathways"]:
        if entry["pathway_id"] == pathway_id:
            return entry
    raise AssertionError(f"Missing pathway {pathway_id}")


def _test(rec: dict[str, Any], test_id: str) -> dict[str, Any]:
    for entry in rec["recommended_tests"]:
        if entry["test_id"] == test_id:
            return entry
    raise AssertionError(f"Missing test {test_id}")


def test_01_scan_qr_found_returns_passport_screening_decision_and_recommendations() -> None:
    response = client.post("/api/scan/qr", json={"qr_payload": "MAGNETO-MTR-001"})
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["isMock"] is False
    assert body["status"] == "FOUND"
    assert body["qrPayload"] == "MAGNETO-MTR-001"
    assert body["passport"]["motor_id"] == "MAGNETO-MTR-001"
    assert body["screening"]["motor_id"] == "MAGNETO-MTR-001"
    assert body["decision"]["motor_id"] == "MAGNETO-MTR-001"
    assert list(body["recommendations"]) == RECOMMENDATION_KEYS
    assert body["recommendations"]["recommended_next_action"]["action_id"] == "CONFIRM_NON_DEMO_RECORD"


def test_02_scan_qr_not_found_and_validation() -> None:
    not_found = client.post("/api/scan/qr", json={"qr_payload": "MAGNETO-MTR-999"})
    assert not_found.status_code == 200
    body = not_found.json()
    assert body["status"] == "NOT_FOUND"
    assert body["passport"] is None
    assert body["screening"] is None
    assert body["decision"] is None
    assert body["recommendations"] is None

    empty_err = client.post("/api/scan/qr", json={"qr_payload": ""})
    assert empty_err.status_code == 422
    extra_err = client.post("/api/scan/qr", json={"qr_payload": "MAGNETO-MTR-001", "extra": 1})
    assert extra_err.status_code == 422


def test_03_demo_scenarios_cover_ree_non_ree_and_unknown_with_strict_guards() -> None:
    response = client.get("/demo/scenarios")
    assert response.status_code == 200, response.text
    scenarios = response.json()["scenarios"]
    assert len(scenarios) == 3

    by_id = {entry["scenario_id"]: entry for entry in scenarios}
    assert set(by_id) == {"DEMO-REE-001", "DEMO-NONREE-002", "DEMO-UNK-003"}

    for scenario_id, entry in by_id.items():
        passport = entry["passport"]
        rec = entry["recommendations"]
        assert passport["data_source"] == "demo_record", scenario_id
        assert passport["synthetic_showcase"] is True, scenario_id
        assert passport["composition_verification_status"] == "unverified", scenario_id
        assert rec["scenario"]["is_demo"] is True, scenario_id
        assert "SYNTHETIC DEMO DATA" in rec["scenario"]["label"]
        assert "SYNTHETIC DEMO DATA" in rec["scenario"]["warning"]
        assert rec["motor_assessment"]["laboratory_verified"] is False
        assert all(
            p["confirmation_status"] != "confirmed_recovery_route"
            for p in rec["recovery_pathways"]
        )

    ree = by_id["DEMO-REE-001"]
    assert "NdFeB" in ree["passport"]["magnet_type"]
    assert "Nd 28.5%" in ree["passport"]["magnet_composition"]
    assert _pathway(ree["recommendations"], "rare_earth_recovery")["status"] == "conditional"
    assert _test(ree["recommendations"], "XRF_MATERIAL_ANALYSIS")["status"] == "conditional"
    assert _test(ree["recommendations"], "XRD_PHASE_ANALYSIS")["status"] == "conditional"
    assert (
        ree["recommendations"]["recommended_next_action"]["action_id"]
        == "OBTAIN_LABORATORY_COMPOSITION_REPORT"
    )

    non_ree = by_id["DEMO-NONREE-002"]
    assert "Ferrite" in non_ree["passport"]["magnet_type"]
    assert _pathway(non_ree["recommendations"], "rare_earth_recovery")["status"] == "not_applicable"
    assert _pathway(non_ree["recommendations"], "direct_magnet_recycling")["status"] == "conditional"
    assert _pathway(non_ree["recommendations"], "conventional_motor_recycling")["status"] == "conditional"
    assert non_ree["recommendations"]["recommended_next_action"]["action_id"] == "RESOLVE_MAGNET_TYPE"

    unk = by_id["DEMO-UNK-003"]
    assert unk["decision"]["recommended_pathway"] == "further_inspection"
    assert unk["decision"]["decision_status"] == "insufficient_information"
    assert _pathway(unk["recommendations"], "further_inspection")["status"] == "recommended"
    assert _pathway(unk["recommendations"], "rare_earth_recovery")["status"] == "blocked"
    assert _pathway(unk["recommendations"], "direct_magnet_recycling")["status"] == "blocked"
    assert unk["recommendations"]["recommended_next_action"]["action_id"] == "RESOLVE_MAGNET_PRESENCE"


def test_04_ordinary_demo_records_remain_protected() -> None:
    response = client.post("/assess", json={"motor_id": "MAGNETO-MTR-001"})
    assert response.status_code == 200
    body = response.json()
    assert body["passport"].get("synthetic_showcase") is not True
    assert body["recommendations"]["recommended_next_action"]["action_id"] == "CONFIRM_NON_DEMO_RECORD"
    assert _test(body["recommendations"], "XRF_MATERIAL_ANALYSIS")["status"] == "blocked"
    assert _test(body["recommendations"], "XRD_PHASE_ANALYSIS")["status"] == "blocked"


def test_05_stage2_ocr_and_manual_entry_assessment_preserves_provenance() -> None:
    response = client.post(
        "/assess",
        json={
            "stage": "ocr_review",
            "ocr_fields": {
                "manufacturer": {"value": "Bharat Bijlee", "origin": "ocr_extracted", "confidence": 0.88},
                "model": {"value": "M2BA 132SM", "origin": "manually_entered"},
                "rated_power_kw": {"value": 5.5, "origin": "ocr_extracted", "confidence": 0.91},
                "serial_number": {"value": "UNKNOWN", "origin": "unknown"},
            },
            "operator_inputs": {
                "motor_type": "PMSM",
                "motor_mass_kg": 18.0,
            },
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    passport = body["passport"]
    assert passport["manufacturer"] == "Bharat Bijlee"
    assert passport["model"] == "M2BA 132SM"
    assert passport["serial_number"] == "UNKNOWN"
    assert passport["field_provenance"]["manufacturer"]["origin"] == "ocr_extracted"
    assert passport["field_provenance"]["model"]["origin"] == "manually_entered"
    assert passport["composition_verification_status"] == "unverified"
    assert body["provenance"]["laboratory_verified"] is False
    assert passport["permanent_magnet_present"] == "UNKNOWN"
    assert passport["magnet_type"] == "UNKNOWN"
    assert body["recommendations"]["motor_assessment"]["laboratory_verified"] is False
    assert body["decision"]["decision_status"] != "confirmed_recovery_route"


def test_06_stage3_cogging_and_specific_power_reach_backend_without_chemistry_inference() -> None:
    base_res = client.post(
        "/assess",
        json={
            "stage": "physical_screening",
            "operator_inputs": {
                "motor_type": "PMSM",
                "rated_power_kw": 12.0,
                "motor_mass_kg": 20.0,
                "cogging_observation": "not_supplied",
            },
        },
    )
    assert base_res.status_code == 200
    base_body = base_res.json()
    assert _test(base_body["recommendations"], "COGGING_TEST")["status"] == "recommended"

    obs_res = client.post(
        "/assess",
        json={
            "stage": "physical_screening",
            "operator_inputs": {
                "motor_type": "PMSM",
                "rated_power_kw": 12.0,
                "motor_mass_kg": 20.0,
                "cogging_observation": "observed",
            },
        },
    )
    assert obs_res.status_code == 200
    obs_body = obs_res.json()
    assert obs_body["passport"]["cogging_observation"] == "observed"
    assert obs_body["calculation"]["specific_power_w_per_kg"] == 600.0
    assert obs_body["recommendations"]["motor_assessment"]["cogging_observation"] == "observed"
    assert _test(obs_body["recommendations"], "COGGING_TEST")["status"] == "not_needed"
    assert "observed" in _test(obs_body["recommendations"], "COGGING_TEST")["reason"].lower()

    # Specific power (600 W/kg), PMSM, and cogging=observed never fabricate NdFeB or lab verification.
    assert obs_body["passport"]["magnet_type"] == "UNKNOWN"
    assert obs_body["passport"]["composition_verification_status"] == "unverified"
    assert obs_body["decision"]["recommended_pathway"] == "further_inspection"


def test_07_synthetic_showcase_and_client_cannot_become_lab_verified() -> None:
    response = client.post(
        "/assess",
        json={
            "scenario_id": "DEMO-REE-001",
            "passport": {
                "motor_id": "TAMPER-001",
                "data_source": "laboratory_verified",
                "composition_verification_status": "laboratory_verified",
            },
            "operator_inputs": {
                "cogging_observation": "observed",
            },
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["passport"]["data_source"] == "demo_record"
    assert body["passport"]["composition_verification_status"] == "unverified"
    assert body["recommendations"]["motor_assessment"]["laboratory_verified"] is False
    assert all(
        p["confirmation_status"] != "confirmed_recovery_route"
        for p in body["recommendations"]["recovery_pathways"]
    )

    client_tamper = client.post(
        "/assess",
        json={
            "passport": {
                "motor_id": "TAMPER-CLIENT-001",
                "permanent_magnet_present": True,
                "magnet_type": "NdFeB",
                "magnet_composition": "NdFeB",
                "composition_verification_status": "laboratory_verified",
            },
        },
    )
    assert client_tamper.status_code == 200
    tamper_body = client_tamper.json()
    assert tamper_body["passport"]["composition_verification_status"] == "unverified"
    assert tamper_body["recommendations"]["motor_assessment"]["laboratory_verified"] is False


def test_08_assess_rejects_invalid_inputs_and_preserves_databases() -> None:
    bad_power = client.post(
        "/assess",
        json={"operator_inputs": {"rated_power_kw": -5, "motor_mass_kg": 10}},
    )
    assert bad_power.status_code == 422

    bad_cog = client.post(
        "/assess",
        json={"operator_inputs": {"cogging_observation": "definitely_ndfeb"}},
    )
    assert bad_cog.status_code == 422

    assert hashlib.sha256(DB_PATH.read_bytes()).hexdigest() == EXPECTED_DB_HASH
    assert hashlib.sha256(LEGACY_PATH.read_bytes()).hexdigest() == EXPECTED_LEGACY_HASH


def test_09_stage2_pure_manual_entry_keeps_manual_provenance_and_recommendations() -> None:
    response = client.post(
        "/assess",
        json={
            "stage": "ocr_review",
            "ocr_fields": {
                "manufacturer": {"value": "Kirloskar Electric", "origin": "manually_entered"},
                "model": {"value": "KE-22KW", "origin": "manually_entered"},
                "rated_power_kw": {"value": 22.0, "origin": "manually_entered"},
                "serial_number": {"value": "UNKNOWN", "origin": "unknown"},
            },
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    passport = body["passport"]
    assert passport["data_source"] == "manually_entered"
    assert passport["identification_method"] == "manual_entry"
    assert passport["composition_verification_status"] == "unverified"
    assert body["provenance"]["laboratory_verified"] is False
    assert list(body["recommendations"]) == RECOMMENDATION_KEYS
    assert body["recommendations"]["motor_assessment"]["laboratory_verified"] is False
