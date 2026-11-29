"""Focused tests for the preliminary screening engine.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\\venv\\Scripts\\python.exe -m pytest -p no:cacheprovider test_screening.py -v

The screening engine is intentionally read-only; these tests use in-memory deep
copies only and never write to the passport database.
"""

from __future__ import annotations

import copy
import hashlib
import json
import sys
from pathlib import Path

import pytest

PROJECT_DIR = Path(__file__).resolve().parent
SCREENING_DIR = PROJECT_DIR / "src" / "screening"
for path in (str(SCREENING_DIR), str(PROJECT_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from screening import (  # noqa: E402
    REQUIRED_FIELDS,
    SCREENING_STATUS,
    SCREENING_VERSION,
    screen_passport,
)
from scripts.migrate_passports import (  # noqa: E402
    REQUIRED_FIELDS as CANONICAL_REQUIRED_FIELDS,
)

DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.json"
DB_HASH_BEFORE = hashlib.sha256(DB_PATH.read_bytes()).hexdigest()
RECORDS = json.loads(DB_PATH.read_text(encoding="utf-8"))

EXPECTED_KEYS = {
    "motor_id",
    "screening_version",
    "screening_status",
    "screening_findings",
    "missing_information",
    "evidence_quality",
    "screening_explanation",
}
FINDING_KEYS = {
    "rule_id",
    "source_fields",
    "value",
    "interpretation",
    "evidence_tier",
}
SENTINELS = {"UNKNOWN", "UNVERIFIED", "NOT_APPLICABLE"}


def _finding(result: dict, rule_id: str) -> dict:
    matches = [f for f in result["screening_findings"] if f["rule_id"] == rule_id]
    assert len(matches) == 1, rule_id
    return matches[0]


def _missing_entry(result: dict, field: str) -> dict:
    matches = [entry for entry in result["missing_information"] if entry["field"] == field]
    assert matches, field
    return matches[0]


def test_01_all_ten_demo_records_screen_successfully() -> None:
    assert len(RECORDS) == 10

    for record in RECORDS:
        result = screen_passport(record)
        assert result["motor_id"] == record["motor_id"]
        assert result["screening_version"] == SCREENING_VERSION
        assert result["screening_version"] == "0.1.0"


def test_02_output_structure_is_exact() -> None:
    for record in RECORDS:
        result = screen_passport(record)

        assert set(result) == EXPECTED_KEYS
        assert isinstance(result["screening_findings"], list)
        assert isinstance(result["missing_information"], list)
        assert isinstance(result["evidence_quality"], dict)
        assert isinstance(result["screening_explanation"], str)

        for finding in result["screening_findings"]:
            assert set(finding) == FINDING_KEYS
            assert isinstance(finding["source_fields"], list)
            assert isinstance(finding["interpretation"], str)
            assert isinstance(finding["evidence_tier"], str)


def test_03_all_results_are_inconclusive() -> None:
    for record in RECORDS:
        result = screen_passport(record)

        assert result["screening_status"] == SCREENING_STATUS
        assert result["screening_status"] == "inconclusive"
        assert "measured" not in result["screening_explanation"].lower()


def test_04_demo_record_labelling_is_visible() -> None:
    for record in RECORDS:
        result = screen_passport(record)

        assert "DEMO RECORD" in result["screening_explanation"]
        assert _finding(result, "DEMO_LABEL")["value"] == "DEMO RECORD"
        assert result["evidence_quality"]["origin"] == "demo_record"
        assert result["evidence_quality"]["passport_status"] == "Demo Record"
        assert isinstance(result["evidence_quality"]["demo_scenario"], str)


def test_05_composition_is_never_upgraded() -> None:
    for record in RECORDS:
        result = screen_passport(record)
        gate = _finding(result, "COMPOSITION_GATE")

        assert gate["value"]["permitted"] is False
        assert result["evidence_quality"]["laboratory_verified"] is False
        assert result["evidence_quality"]["overall_tier"] in {
            "unverified",
            "not_applicable",
        }
        assert "laboratory_verified" not in result["evidence_quality"]["overall_tier"]
        assert "magnet_composition" not in result
        assert "composition_verification_status" not in result


def test_06_power_density_calculations_are_consistent() -> None:
    for record in RECORDS:
        result = screen_passport(record)
        finding = _finding(result, "POWER_DENSITY_CONSISTENCY")
        expected = round(
            record["rated_power_kw"] * 1000 / record["motor_mass_kg"], 1
        )

        assert finding["value"]["calculated"] == expected
        assert finding["value"]["stored"] == record["power_density_w_per_kg"]
        assert finding["value"]["consistent"] is True
        assert "not evidence of magnet chemistry" in finding["interpretation"]


def test_07_missing_numeric_values_are_handled() -> None:
    unknown_power = copy.deepcopy(RECORDS[0])
    unknown_power["rated_power_kw"] = "UNKNOWN"
    result = screen_passport(unknown_power)

    finding = _finding(result, "POWER_DENSITY_CONSISTENCY")
    assert finding["value"]["calculated"] == "UNKNOWN"
    assert "not coerced" in finding["interpretation"]
    entry = _missing_entry(result, "rated_power_kw")
    assert entry["value"] == "UNKNOWN"
    assert entry["category"] == "unresolved"

    null_mass = copy.deepcopy(RECORDS[0])
    null_mass["motor_mass_kg"] = None
    result = screen_passport(null_mass)

    finding = _finding(result, "POWER_DENSITY_CONSISTENCY")
    assert finding["value"]["calculated"] == "UNKNOWN"
    assert _missing_entry(result, "motor_mass_kg")["value"] == "null"


def test_08_zero_motor_mass_is_safe() -> None:
    record = copy.deepcopy(RECORDS[0])
    record["motor_mass_kg"] = 0

    result = screen_passport(record)
    finding = _finding(result, "POWER_DENSITY_CONSISTENCY")

    assert finding["value"]["calculated"] == "UNKNOWN"
    assert "greater than zero" in finding["interpretation"]
    entry = _missing_entry(result, "motor_mass_kg")
    assert entry["value"] == 0
    assert entry["category"] == "invalid_numeric"


def test_09_unknown_magnet_presence_is_preserved() -> None:
    for index in (6, 8):  # MAGNETO-MTR-007 and MAGNETO-MTR-009
        result = screen_passport(RECORDS[index])
        finding = _finding(result, "MAGNET_PRESENCE")

        assert RECORDS[index]["permanent_magnet_present"] == "UNKNOWN"
        assert finding["value"] == "UNKNOWN"
        assert "not inferred from motor_type" in finding["interpretation"]
        entry = _missing_entry(result, "permanent_magnet_present")
        assert entry["value"] == "UNKNOWN"
        assert entry["category"] == "unresolved"


def test_10_true_and_false_magnet_presence_are_preserved() -> None:
    true_result = screen_passport(RECORDS[0])
    false_result = screen_passport(RECORDS[2])

    assert _finding(true_result, "MAGNET_PRESENCE")["value"] is True
    assert _finding(false_result, "MAGNET_PRESENCE")["value"] is False
    assert (
        "not inferred from motor_type"
        in _finding(true_result, "MAGNET_PRESENCE")["interpretation"]
    )
    assert (
        "not inferred from motor_type"
        in _finding(false_result, "MAGNET_PRESENCE")["interpretation"]
    )


def test_11_not_applicable_is_distinct_from_unknown() -> None:
    result = screen_passport(RECORDS[2])  # MAGNETO-MTR-003, Induction

    for field in (
        "magnet_composition",
        "magnet_grade",
        "magnet_mass_g",
        "magnet_location",
        "magnet_coating",
        "number_of_magnets",
    ):
        entry = _missing_entry(result, field)
        assert entry["value"] == "NOT_APPLICABLE"
        assert entry["category"] == "not_applicable"
        assert entry["is_missing"] is False

    assert result["evidence_quality"]["overall_tier"] == "not_applicable"
    topology = _finding(result, "TOPOLOGY_APPLICABILITY")
    assert "Induction topology" in topology["interpretation"]
    assert "No composition was inferred from motor type" in topology["interpretation"]


def test_12_cogging_not_tested_provides_no_evidence() -> None:
    for record in RECORDS:
        result = screen_passport(record)
        finding = _finding(result, "COGGING_OBSERVATION")

        assert record["cogging_observation"] == "not_tested"
        assert finding["value"] == "not_tested"
        assert "not tested" in finding["interpretation"]
        assert "no chemistry conclusion" in finding["interpretation"]


def test_13_passport_completeness_uses_canonical_fields() -> None:
    assert REQUIRED_FIELDS == CANONICAL_REQUIRED_FIELDS
    assert len(REQUIRED_FIELDS) == 30

    for record in RECORDS:
        sentinel_count = sum(
            1
            for field in REQUIRED_FIELDS
            if field not in record
            or record[field] is None
            or (isinstance(record[field], str) and record[field] in SENTINELS)
        )
        expected_present = len(REQUIRED_FIELDS) - sentinel_count
        result = screen_passport(record)

        assert result["evidence_quality"]["core_fields_total"] == 30
        assert result["evidence_quality"]["core_fields_present"] == expected_present
        assert (
            _finding(result, "COMPLETENESS")["value"]["core_fields_present"]
            == expected_present
        )


def test_14_missing_information_is_enumerated_with_actual_values() -> None:
    result = screen_passport(RECORDS[0])

    for field in ("magnet_composition", "magnet_grade", "rated_current_a", "number_of_magnets"):
        entry = _missing_entry(result, field)
        assert entry["value"] in SENTINELS | {"null"}
        assert {"field", "value", "category", "is_missing", "reason"} <= set(entry)

    assert _missing_entry(result, "magnet_composition")["value"] == "UNVERIFIED"
    assert _missing_entry(result, "magnet_grade")["value"] == "UNKNOWN"
    assert _missing_entry(result, "rated_current_a")["value"] == "UNKNOWN"
    assert _missing_entry(result, "number_of_magnets")["value"] == "UNKNOWN"


def test_15_input_passport_is_not_mutated() -> None:
    for record in RECORDS:
        before = copy.deepcopy(record)
        screen_passport(record)
        assert record == before
        assert set(record) == set(before)


def test_16_invalid_input_is_rejected() -> None:
    for bad_input in ([], "not a dict", None, 42):
        with pytest.raises(TypeError):
            screen_passport(bad_input)

    with pytest.raises(ValueError):
        screen_passport({"model": "MAG-PMSM-001"})

    for bad_id in ("", "   ", None):
        with pytest.raises(ValueError):
            screen_passport({"motor_id": bad_id})


def test_17_evidence_gate_with_synthetic_laboratory_fixture() -> None:
    fixture = copy.deepcopy(RECORDS[0])
    fixture["data_source"] = "laboratory_verified"
    fixture["passport_status"] = "Verified"
    fixture["demo_scenario"] = "synthetic_laboratory_fixture"
    fixture["composition_verification_status"] = "laboratory_verified"
    fixture["magnet_composition"] = "NdFeB"
    fixture["magnet_grade"] = "N42"
    provenance = fixture["field_provenance"]["magnet_composition"]
    provenance["origin"] = "laboratory_verified"
    provenance["verification"] = "verified"
    provenance["evidence_ref"] = "lab-report-LAB-123"
    provenance["confidence"] = 0.95
    before = copy.deepcopy(fixture)

    result = screen_passport(fixture)
    gate = _finding(result, "COMPOSITION_GATE")

    assert result["screening_status"] == "inconclusive"
    assert "DEMO RECORD" not in result["screening_explanation"]
    assert result["evidence_quality"]["laboratory_verified"] is True
    assert result["evidence_quality"]["evidence_ref_present"] is True
    assert result["evidence_quality"]["overall_tier"] == "laboratory_verified"
    assert result["evidence_quality"]["origin"] == "laboratory_verified"
    assert result["evidence_quality"]["confidence"] == 0.95
    assert gate["value"]["permitted"] is True
    assert fixture == before


def test_18_database_file_unchanged() -> None:
    assert hashlib.sha256(DB_PATH.read_bytes()).hexdigest() == DB_HASH_BEFORE
