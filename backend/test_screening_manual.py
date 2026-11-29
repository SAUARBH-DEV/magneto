"""Focused tests for the pure manual specific-power screening module.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\\venv\\Scripts\\python.exe -m pytest -p no:cacheprovider test_screening_manual.py -v

No test writes to the passport database or to disk.
"""

from __future__ import annotations

import copy
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

import pytest

PROJECT_DIR = Path(__file__).resolve().parent
SRC_DIR = PROJECT_DIR / "src"
for path in (str(SRC_DIR), str(PROJECT_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from screening.manual_screening import (  # noqa: E402
    MANUAL_DECISION_VERSION,
    MANUAL_SCREENING_STATUS,
    MANUAL_SCREENING_VERSION,
    ManualScreeningInputError,
    build_manual_screening_response,
    calculate_specific_power_w_per_kg,
    decide_manual_screening,
    screen_manual_inputs,
    validate_manual_inputs,
)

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
FINDING_KEYS = {"rule_id", "source_fields", "value", "interpretation", "evidence_tier"}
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


def _result(power: float = 6, mass: float = 18) -> dict[str, Any]:
    return build_manual_screening_response(
        {"rated_power_kw": power, "motor_mass_kg": mass}
    )


def _finding(result: dict[str, Any], rule_id: str) -> dict[str, Any]:
    for finding in result["screening"]["screening_findings"]:
        if finding["rule_id"] == rule_id:
            return finding
    raise AssertionError(f"Missing screening finding: {rule_id}")


def _decision_finding(result: dict[str, Any], rule_id: str) -> dict[str, Any]:
    for finding in result["decision"]["decision_findings"]:
        if finding["rule_id"] == rule_id:
            return finding
    raise AssertionError(f"Missing decision finding: {rule_id}")


def _missing_field(result: dict[str, Any], field: str) -> dict[str, Any]:
    for entry in result["screening"]["missing_information"]:
        if entry["field"] == field:
            return entry
    raise AssertionError(f"Missing information entry: {field}")


def test_01_six_kw_eighteen_kg_returns_333_3() -> None:
    result = _result()
    value = result["calculation"]["specific_power_w_per_kg"]
    assert value == 333.3
    assert isinstance(value, float)
    assert value == round(value, 1)
    assert _finding(result, "MANUAL_POWER_TO_MASS")["value"][
        "specific_power_w_per_kg"
    ] == 333.3
    assert result["calculation"]["formula"] == (
        "round(rated_power_kw * 1000 / motor_mass_kg, 1)"
    )
    assert result["calculation"]["rounded_to_decimals"] == 1


def test_02_five_point_five_kw_eighteen_kg_returns_305_6() -> None:
    result = _result(5.5, 18)
    value = result["calculation"]["specific_power_w_per_kg"]
    assert value == 305.6
    assert value == round(value, 1)


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({}, id="missing-both"),
        pytest.param({"rated_power_kw": 6}, id="missing-mass"),
        pytest.param({"motor_mass_kg": 18}, id="missing-power"),
        pytest.param({"rated_power_kw": None, "motor_mass_kg": 18}, id="null-power"),
        pytest.param({"rated_power_kw": 6, "motor_mass_kg": None}, id="null-mass"),
        pytest.param({"rated_power_kw": 0, "motor_mass_kg": 18}, id="zero-power"),
        pytest.param({"rated_power_kw": -1, "motor_mass_kg": 18}, id="negative-power"),
        pytest.param({"rated_power_kw": 6, "motor_mass_kg": 0}, id="zero-mass"),
        pytest.param({"rated_power_kw": 6, "motor_mass_kg": -1}, id="negative-mass"),
        pytest.param(
            {"rated_power_kw": True, "motor_mass_kg": 18}, id="boolean-power"
        ),
        pytest.param(
            {"rated_power_kw": 6, "motor_mass_kg": False}, id="boolean-mass"
        ),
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
        pytest.param([6, 18], id="non-object-input"),
    ],
)
def test_03_invalid_inputs_are_rejected(payload: Any) -> None:
    with pytest.raises(ManualScreeningInputError):
        build_manual_screening_response(payload)


def test_04_zero_mass_never_reaches_division() -> None:
    with pytest.raises(ManualScreeningInputError):
        calculate_specific_power_w_per_kg(6, 0)


def test_05_validate_manual_inputs_returns_finite_floats() -> None:
    power, mass = validate_manual_inputs({"rated_power_kw": 6, "motor_mass_kg": 18})
    assert power == 6.0
    assert mass == 18.0
    assert isinstance(power, float)
    assert isinstance(mass, float)


def test_06_input_provenance_is_user_provided_and_unverified() -> None:
    result = _result()
    for field in ("rated_power_kw", "motor_mass_kg"):
        provenance = result["provenance"][field]
        assert provenance["origin"] == "user_provided"
        assert provenance["verification"] == "unverified"
        assert provenance["status"] == "unverified"
        assert provenance["confidence"] is None
        assert provenance["evidence_ref"] is None


def test_07_derived_power_provenance_is_estimated_and_unverified() -> None:
    provenance = _result()["provenance"]["specific_power_w_per_kg"]
    assert provenance["origin"] == "estimated"
    assert provenance["verification"] == "unverified"
    assert provenance["status"] == "unverified"
    assert provenance["confidence"] is None
    assert provenance["evidence_ref"] is None
    assert provenance["derived_from"] == ["rated_power_kw", "motor_mass_kg"]


def test_08_screening_shape_is_inconclusive_without_a_motor_id() -> None:
    result = _result()
    assert set(result) == RESPONSE_KEYS
    screening = result["screening"]
    assert set(screening) == SCREENING_KEYS
    assert screening["motor_id"] is None
    assert screening["screening_version"] == MANUAL_SCREENING_VERSION == "0.1.0"
    assert screening["screening_status"] == MANUAL_SCREENING_STATUS == "inconclusive"
    assert len(screening["screening_findings"]) == 1
    assert set(screening["screening_findings"][0]) == FINDING_KEYS


def test_09_manual_finding_has_exact_safeguard_interpretation() -> None:
    finding = _finding(_result(), "MANUAL_POWER_TO_MASS")
    assert finding["source_fields"] == ["rated_power_kw", "motor_mass_kg"]
    assert finding["interpretation"] == INTERPRETATION
    assert finding["evidence_tier"] == "user_provided"
    assert finding["value"]["rated_power_kw"] == 6.0
    assert finding["value"]["motor_mass_kg"] == 18.0


def test_10_evidence_quality_is_explicitly_unverified() -> None:
    quality = _result()["screening"]["evidence_quality"]
    assert quality["overall_tier"] == "unverified"
    assert quality["origin"] == "user_provided"
    assert quality["passport_status"] is None
    assert quality["demo_scenario"] is None
    assert quality["laboratory_verified"] is False
    assert quality["evidence_ref_present"] is False
    assert quality["confidence"] is None
    assert quality["core_fields_present"] == 2
    assert quality["core_fields_total"] == 30


def test_11_unknown_magnet_and_composition_states_are_preserved() -> None:
    result = _result()
    assert _missing_field(result, "motor_id")["value"] == "UNKNOWN"
    assert _missing_field(result, "permanent_magnet_present")["value"] == "UNKNOWN"
    assert _missing_field(result, "magnet_type")["value"] == "UNKNOWN"
    assert _missing_field(result, "magnet_composition")["value"] == "UNVERIFIED"
    assert _missing_field(result, "composition_verification_status")["value"] == (
        "UNKNOWN"
    )
    assert result["subject"] == {"type": "manual_input", "motor_id": None}
    assert result["decision"]["motor_id"] is None
    assert "passport" not in result


def test_12_decision_shape_is_fixed_and_conservative() -> None:
    result = _result()
    decision = result["decision"]
    assert set(decision) == DECISION_KEYS
    assert decision["motor_id"] is None
    assert decision["decision_version"] == MANUAL_DECISION_VERSION == "0.1.0"
    assert decision["recommended_pathway"] == "further_inspection"
    assert decision["decision_status"] == "insufficient_information"
    assert decision["alternative_pathways"] == []
    assert decision["demo_data_warning"] is None
    assert {
        item["evidence_type"] for item in decision["required_additional_evidence"]
    } == REQUIRED_EVIDENCE_TYPES
    assert all(
        item["blocks_confirmation"] is True
        for item in decision["required_additional_evidence"]
    )


def test_13_composition_gate_remains_closed() -> None:
    result = _result()
    gate = _decision_finding(result, "DEC_COMPOSITION_GATE")
    assert gate["value"]["permitted"] is False
    assert gate["value"]["screening_finding_present"] is False
    assert gate["value"]["laboratory_verified"] is False


def test_14_high_specific_power_does_not_infer_rare_earth_or_confirm_recovery() -> None:
    result = _result(1000, 1)
    assert result["calculation"]["specific_power_w_per_kg"] == 1000000.0
    decision = result["decision"]
    assert decision["recommended_pathway"] == "further_inspection"
    assert decision["decision_status"] == "insufficient_information"
    assert decision["alternative_pathways"] == []
    assert "rare_earth_recovery" not in json.dumps(result)
    assert "confirmed_recovery_route" not in json.dumps(result)
    rule_ids = {finding["rule_id"] for finding in decision["decision_findings"]}
    assert "DEC_RARE_EARTH_ROUTE" not in rule_ids
    assert "DEC_DIRECT_MAGNET_RECYCLING" not in rule_ids


def test_15_no_laboratory_verification_upgrade() -> None:
    result = _result(1000, 1)
    quality = result["screening"]["evidence_quality"]
    assert quality["laboratory_verified"] is False
    assert quality["overall_tier"] != "laboratory_verified"
    assert quality["origin"] != "laboratory_verified"
    for field in ("rated_power_kw", "motor_mass_kg", "specific_power_w_per_kg"):
        assert result["provenance"][field]["verification"] == "unverified"
        assert result["provenance"][field]["origin"] != "laboratory_verified"
    assert _decision_finding(result, "DEC_COMPOSITION_GATE")["value"][
        "laboratory_verified"
    ] is False


def test_16_pure_helpers_are_deterministic_and_do_not_mutate_input() -> None:
    payload = {"rated_power_kw": 6, "motor_mass_kg": 18}
    payload_before = copy.deepcopy(payload)
    first = build_manual_screening_response(payload)
    second = build_manual_screening_response(copy.deepcopy(payload))
    assert first == second
    assert payload == payload_before

    screening = screen_manual_inputs(payload)
    decision = decide_manual_screening()
    assert screen_manual_inputs(payload) == screening
    assert decide_manual_screening() == decision
    assert payload == payload_before


def test_17_passport_databases_are_unchanged() -> None:
    before = (
        hashlib.sha256(DB_PATH.read_bytes()).hexdigest(),
        hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest(),
    )
    _result()
    _result(1000, 1)
    after = (
        hashlib.sha256(DB_PATH.read_bytes()).hexdigest(),
        hashlib.sha256(LEGACY_DB_PATH.read_bytes()).hexdigest(),
    )
    assert before == (EXPECTED_DB_HASH, EXPECTED_LEGACY_HASH)
    assert after == before
