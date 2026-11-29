"""Focused tests for the pure Task 9.3 recommendation engine.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\\venv\\Scripts\\python.exe -m pytest -p no:cacheprovider test_recommendations.py -v

All fixtures are in-memory deep copies. The canonical passport databases are
read for integration coverage and hash verification only; no test writes to
either database.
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
RECOMMENDATIONS_DIR = SRC_DIR / "recommendations"
for path in (str(PROJECT_DIR), str(SRC_DIR), str(RECOMMENDATIONS_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from decision_engine.decision_engine import decide_pathway  # noqa: E402
from recommendations import (  # noqa: E402
    ACTION_IDS,
    CONFIRMATION_STATUSES,
    OUTPUT_KEYS,
    PATHWAY_IDS,
    PATHWAY_STATUSES,
    TEST_IDS,
    TEST_STATUSES,
    recommend,
    validate_sample_accessibility,
)
from screening.screening import screen_passport  # noqa: E402

DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.json"
LEGACY_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.legacy.json"
EXPECTED_DB_HASH = "b71a02d4de64b1bbbf033b956ca5066c4025f68f967ff4cecbb87b83bb17562a"
EXPECTED_LEGACY_HASH = "28a9e3738b10d1a390ed81915965997f188ebdbe6faf7d6a3bd4af67582e02c8"

RECORDS = json.loads(DB_PATH.read_text(encoding="utf-8"))
DB_HASH_BEFORE = hashlib.sha256(DB_PATH.read_bytes()).hexdigest()
LEGACY_HASH_BEFORE = hashlib.sha256(LEGACY_PATH.read_bytes()).hexdigest()

SCENARIO_KEYS = {
    "kind",
    "label",
    "is_demo",
    "data_source",
    "passport_status",
    "demo_scenario",
    "warning",
}
MOTOR_KEYS = {
    "motor_id",
    "manufacturer",
    "model",
    "motor_type",
    "topology_category",
    "permanent_magnet_present",
    "magnet_type",
    "magnet_composition",
    "composition_verification_status",
    "magnet_mass_g",
    "disassembly_information",
    "specific_power",
    "cogging_observation",
    "screening_status",
    "evidence_tier",
    "laboratory_verified",
    "evidence_ref_present",
    "core_fields_present",
    "core_fields_total",
    "decision_summary",
}
SPECIFIC_POWER_KEYS = {
    "stored_w_per_kg",
    "calculated_w_per_kg",
    "calculation_status",
    "consistent",
}
SAMPLE_KEYS = {"status", "basis", "evidence_ref_present", "explanation"}
TEST_KEYS = {
    "test_id",
    "name",
    "category",
    "priority",
    "status",
    "reason",
    "purpose",
    "can_establish",
    "limitations",
    "expected_evidence",
}
EVIDENCE_KEYS = {
    "artifact",
    "origin",
    "verification",
    "evidence_ref_required",
    "qualifier",
}
PATHWAY_KEYS = {
    "pathway_id",
    "name",
    "status",
    "confirmation_status",
    "reason",
    "evidence_gaps",
}
ACTION_KEYS = {"action_id", "title", "explanation"}
REQUIREMENT_KEYS = {
    "title",
    "reason",
    "blocks_confirmation",
    "status",
    "applies_to_pathways",
}
TEST_PRIORITIES = {
    "immediate",
    "before_teardown",
    "after_sample_access",
    "conditional",
    "deferred",
}
CANONICAL_SCOPES = {
    "Use a real non-demo passport": list(PATHWAY_IDS),
    "Correct motor specifications": list(PATHWAY_IDS),
    "Document motor condition": ["motor_reuse_remanufacturing"],
    "Resolve magnet presence": [
        "direct_magnet_recycling",
        "rare_earth_recovery",
        "further_inspection",
        "conventional_motor_recycling",
    ],
    "Resolve magnet type": [
        "direct_magnet_recycling",
        "rare_earth_recovery",
        "further_inspection",
    ],
    "Obtain a laboratory composition report": [
        "direct_magnet_recycling",
        "rare_earth_recovery",
    ],
    "Document process feasibility": [
        "direct_magnet_recycling",
        "rare_earth_recovery",
    ],
    "Confirm no permanent magnets on a real motor": [
        "direct_magnet_recycling",
        "rare_earth_recovery",
        "conventional_motor_recycling",
    ],
}


def _pipeline(passport: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    source = copy.deepcopy(passport)
    screening = screen_passport(copy.deepcopy(source))
    decision = decide_pathway(copy.deepcopy(source), copy.deepcopy(screening))
    result = recommend(
        copy.deepcopy(source), copy.deepcopy(screening), copy.deepcopy(decision)
    )
    return screening, decision, result


def _base_record(motor_id: str) -> dict[str, Any]:
    for record in RECORDS:
        if record["motor_id"] == motor_id:
            return copy.deepcopy(record)
    raise AssertionError(f"unknown canonical motor id: {motor_id}")


def _set_provenance(
    record: dict[str, Any],
    field: str,
    *,
    origin: str,
    verification: str,
    evidence_ref: str,
) -> None:
    provenance = record.setdefault("field_provenance", {})
    provenance[field] = {
        "origin": origin,
        "verification": verification,
        "confidence": 0.95,
        "evidence_ref": evidence_ref,
        "recorded_at": record["last_updated"],
        "notes": "Synthetic in-memory fixture; no database record was modified.",
    }


def _operational_base(motor_id: str = "MAGNETO-MTR-EXAMPLE-01") -> dict[str, Any]:
    record = _base_record("MAGNETO-MTR-001")
    record["motor_id"] = motor_id
    record["data_source"] = "manufacturer_declared"
    record["passport_status"] = "Active"
    record["demo_scenario"] = None
    record.pop("process_feasibility", None)
    record.pop("condition_assessment", None)
    record.pop("sample_accessibility", None)
    return record


def _lab_record(
    *,
    motor_id: str = "MAGNETO-MTR-EXAMPLE-04",
    magnet_type: str = "NdFeB",
    with_process: bool = True,
    with_condition: bool = False,
    demo: bool = False,
) -> dict[str, Any]:
    record = _operational_base(motor_id)
    if demo:
        record["data_source"] = "demo_record"
        record["passport_status"] = "Demo Record"
        record["demo_scenario"] = "simulated_laboratory_fixture"
    else:
        record["data_source"] = "laboratory_verified"

    record["composition_verification_status"] = "laboratory_verified"
    record["magnet_type"] = magnet_type
    record["magnet_composition"] = magnet_type
    record["magnet_mass_g"] = 350
    record["magnet_grade"] = "N42" if magnet_type == "NdFeB" else "UNKNOWN"
    record["magnet_coating"] = "Nickel"
    record["number_of_magnets"] = 8
    record["disassembly_information"] = "Rotor removal validated (in-memory fixture)."

    for field in ("magnet_composition", "magnet_type", "magnet_grade"):
        _set_provenance(
            record,
            field,
            origin="laboratory_verified",
            verification="verified",
            evidence_ref="lab://synthetic-report/magnet-001",
        )

    if with_process:
        record["process_feasibility"] = {
            "material_quantity": "350 g separated magnet fraction measured",
            "disassembly_feasibility": "Rotor removal validated on one unit",
            "process_compatibility": "Nickel coating compatible with hydrogen decrepitation",
            "recovery_route": "Accredited magnet recovery facility F-01",
            "origin": "laboratory_verified",
            "verification": "verified",
            "evidence_ref": "lab://synthetic-report/process-001",
        }
    if with_condition:
        record["condition_assessment"] = {
            "condition_grade": "B - good",
            "insulation_test": "Megger passed at 500 V",
            "functional_test": "No-load run passed",
            "origin": "manufacturer_declared",
            "verification": "declared",
            "evidence_ref": "doc://synthetic-condition-report/001",
        }
    return record


def _sample_access(status: str) -> dict[str, Any]:
    documented = status != "unknown"
    return {
        "status": status,
        "basis": "explicit_evidence" if documented else "not_provided",
        "evidence_ref_present": documented,
        "explanation": "Synthetic in-memory sample-access evidence.",
    }


def _unverified_record(
    *,
    motor_id: str = "MAGNETO-MTR-EXAMPLE-02",
    presence: Any = True,
    magnet_type: Any = "NdFeB",
) -> dict[str, Any]:
    record = _operational_base(motor_id)
    record["permanent_magnet_present"] = presence
    record["magnet_type"] = magnet_type
    record["magnet_composition"] = "UNVERIFIED"
    record["composition_verification_status"] = "unverified"
    record["cogging_observation"] = "not_tested"
    return record


def _unknown_presence_record() -> dict[str, Any]:
    record = copy.deepcopy(_base_record("MAGNETO-MTR-007"))
    record["data_source"] = "manually_entered"
    record["passport_status"] = "Active"
    record["demo_scenario"] = None
    record.pop("sample_accessibility", None)
    return record


def _no_magnet_record(*, documented: bool, with_condition: bool = False) -> dict[str, Any]:
    record = copy.deepcopy(_base_record("MAGNETO-MTR-003"))
    record["data_source"] = "manufacturer_declared"
    record["passport_status"] = "Active"
    record["demo_scenario"] = None
    record.pop("sample_accessibility", None)
    origin = "manufacturer_declared" if documented else "estimated"
    evidence_ref = "doc://synthetic-absence/001" if documented else ""
    _set_provenance(
        record,
        "permanent_magnet_present",
        origin=origin,
        verification="declared" if documented else "estimated",
        evidence_ref=evidence_ref,
    )
    if with_condition:
        record["condition_assessment"] = {
            "condition_grade": "B - good",
            "insulation_test": "Megger passed at 500 V",
            "functional_test": "No-load run passed",
            "origin": "manufacturer_declared",
            "verification": "declared",
            "evidence_ref": "doc://synthetic-condition-report/002",
        }
    return record


def _test(result: dict[str, Any], test_id: str) -> dict[str, Any]:
    matches = [entry for entry in result["recommended_tests"] if entry["test_id"] == test_id]
    assert len(matches) == 1
    return matches[0]


def _pathway(result: dict[str, Any], pathway_id: str) -> dict[str, Any]:
    matches = [entry for entry in result["recovery_pathways"] if entry["pathway_id"] == pathway_id]
    assert len(matches) == 1
    return matches[0]


def _requirement(result: dict[str, Any], title: str) -> dict[str, Any] | None:
    matches = [entry for entry in result["verification_requirements"] if entry["title"] == title]
    return matches[0] if matches else None


def _all_keys(value: Any) -> set[str]:
    if isinstance(value, dict):
        keys = set(value)
        for nested in value.values():
            keys.update(_all_keys(nested))
        return keys
    if isinstance(value, list):
        keys: set[str] = set()
        for nested in value:
            keys.update(_all_keys(nested))
        return keys
    return set()


def test_01_exact_schema_fixed_order_and_vocabularies() -> None:
    fixtures = RECORDS + [
        _lab_record(),
        _lab_record(with_process=False),
        _lab_record(with_process=True, with_condition=True),
        _unverified_record(),
        _no_magnet_record(documented=True),
    ]
    seen_test_statuses: set[str] = set()
    seen_pathway_statuses: set[str] = set()
    seen_confirmations: set[str] = set()

    for passport in fixtures:
        result = _pipeline(passport)[2]

        assert tuple(result) == OUTPUT_KEYS
        assert len(result) == 8
        assert isinstance(result["motor_id"], str) and result["motor_id"]
        assert set(result["scenario"]) == SCENARIO_KEYS
        assert set(result["motor_assessment"]) == MOTOR_KEYS
        assert set(result["motor_assessment"]["specific_power"]) == SPECIFIC_POWER_KEYS
        assert set(result["sample_accessibility"]) == SAMPLE_KEYS
        assert set(result["recommended_next_action"]) == ACTION_KEYS

        assert [entry["test_id"] for entry in result["recommended_tests"]] == list(TEST_IDS)
        assert [entry["pathway_id"] for entry in result["recovery_pathways"]] == list(PATHWAY_IDS)

        for entry in result["recommended_tests"]:
            assert set(entry) == TEST_KEYS
            assert entry["status"] in TEST_STATUSES
            assert entry["priority"] in TEST_PRIORITIES
            assert set(entry["expected_evidence"]) == EVIDENCE_KEYS
            seen_test_statuses.add(entry["status"])

        for entry in result["recovery_pathways"]:
            assert set(entry) == PATHWAY_KEYS
            assert entry["status"] in PATHWAY_STATUSES
            assert entry["confirmation_status"] in CONFIRMATION_STATUSES
            if entry["status"] == "not_applicable":
                assert entry["confirmation_status"] == "not_applicable"
            else:
                assert entry["confirmation_status"] != "not_applicable"
                if entry["status"] != "recommended":
                    assert entry["confirmation_status"] == "not_confirmed"
            seen_pathway_statuses.add(entry["status"])
            seen_confirmations.add(entry["confirmation_status"])

        for entry in result["verification_requirements"]:
            assert set(entry) == REQUIREMENT_KEYS
            assert entry["status"] == "open"
            assert entry["blocks_confirmation"] is True
            assert entry["applies_to_pathways"]
            assert entry["applies_to_pathways"] == [
                pathway
                for pathway in PATHWAY_IDS
                if pathway in entry["applies_to_pathways"]
            ]

        keys = _all_keys(result)
        assert "condition_assessment" not in keys
        assert "process_feasibility" not in keys

    assert seen_test_statuses == set(TEST_STATUSES)
    assert seen_pathway_statuses == set(PATHWAY_STATUSES)
    assert seen_confirmations == set(CONFIRMATION_STATUSES)
    assert set(ACTION_IDS) == {
        "CORRECT_SPECIFICATIONS",
        "CONFIRM_NON_DEMO_RECORD",
        "RESOLVE_MAGNET_PRESENCE",
        "RESOLVE_MAGNET_TYPE",
        "RUN_COGGING_TEST",
        "OBTAIN_LABORATORY_COMPOSITION_REPORT",
        "ASSESS_PROCESS_FEASIBILITY",
        "DOCUMENT_REUSE_CONDITION",
        "CONFIRM_NO_MAGNETS",
        "VISUAL_INSPECTION",
        "PROCEED_WITH_CONFIRMED_ROUTE",
    }


def test_02_all_ten_records_are_demo_without_confirmation() -> None:
    assert len(RECORDS) == 10
    for passport in RECORDS:
        screening, decision, result = _pipeline(passport)
        assert result["motor_id"] == passport["motor_id"]
        assert result["scenario"]["kind"] == "demo"
        assert result["scenario"]["label"] == "Illustrative demo record"
        assert result["scenario"]["is_demo"] is True
        assert result["scenario"]["data_source"] == passport["data_source"]
        assert result["scenario"]["passport_status"] == passport["passport_status"]
        assert result["scenario"]["demo_scenario"] == passport["demo_scenario"]
        assert isinstance(result["scenario"]["warning"], str)
        assert "DEMO RECORD" in result["scenario"]["warning"]
        assert "DEMO RECORD" in decision["demo_data_warning"]

        assessment = result["motor_assessment"]
        assert assessment["screening_status"] == "inconclusive"
        assert assessment["core_fields_total"] == 30
        assert assessment["core_fields_present"] == screening["evidence_quality"]["core_fields_present"]
        assert assessment["decision_summary"]["recommended_pathway"] == decision["recommended_pathway"]
        assert assessment["decision_summary"]["decision_status"] == decision["decision_status"]

        assert result["sample_accessibility"] == {
            "status": "unknown",
            "basis": "not_provided",
            "evidence_ref_present": False,
            "explanation": (
                "No explicit sample-access evidence was supplied; disassembly "
                "information was not used to infer access."
            ),
        }
        assert all(
            entry["confirmation_status"] != "confirmed_recovery_route"
            for entry in result["recovery_pathways"]
        )
        assert result["recommended_next_action"]["action_id"] != "PROCEED_WITH_CONFIRMED_ROUTE"


def test_03_frozen_f1_f2_f3_patterns() -> None:
    _, _, f1 = _pipeline(_base_record("MAGNETO-MTR-001"))
    assert [entry["status"] for entry in f1["recommended_tests"]] == [
        "recommended",
        "recommended",
        "conditional",
        "blocked",
        "blocked",
    ]
    assert _pathway(f1, "further_inspection")["status"] == "recommended"
    assert _pathway(f1, "direct_magnet_recycling")["status"] == "blocked"
    assert _pathway(f1, "rare_earth_recovery")["status"] == "blocked"
    assert _pathway(f1, "conventional_motor_recycling")["status"] == "conditional"
    presence_scope = _requirement(f1, "Resolve magnet presence")["applies_to_pathways"]
    assert presence_scope == CANONICAL_SCOPES["Resolve magnet presence"]

    screening, _, f2 = _pipeline(_base_record("MAGNETO-MTR-003"))
    assert f2["motor_assessment"]["model"] == "MAG-PMSM-003"
    assert f2["motor_assessment"]["motor_type"] == "Induction"
    assert f2["scenario"]["demo_scenario"] == "simulated_induction_motor"
    assert screening["evidence_quality"]["core_fields_present"] == 22
    assert f2["motor_assessment"]["core_fields_present"] == 22
    assert [entry["status"] for entry in f2["recommended_tests"]] == [
        "recommended",
        "conditional",
        "conditional",
        "blocked",
        "blocked",
    ]
    assert _pathway(f2, "conventional_motor_recycling")["status"] == "conditional"
    assert _pathway(f2, "conventional_motor_recycling")["confirmation_status"] == "not_confirmed"
    assert _pathway(f2, "direct_magnet_recycling")["status"] == "blocked"
    assert _pathway(f2, "rare_earth_recovery")["status"] == "blocked"
    assert _requirement(f2, "Resolve magnet presence") is not None
    assert _requirement(f2, "Confirm no permanent magnets on a real motor") is not None

    screening, _, f3 = _pipeline(_base_record("MAGNETO-MTR-007"))
    assert screening["evidence_quality"]["core_fields_present"] == 22
    assert f3["motor_assessment"]["permanent_magnet_present"] == "UNKNOWN"
    assert f3["motor_assessment"]["magnet_type"] == "UNKNOWN"
    assert _pathway(f3, "direct_magnet_recycling")["status"] == "blocked"
    assert _pathway(f3, "rare_earth_recovery")["status"] == "blocked"
    assert _pathway(f3, "conventional_motor_recycling")["status"] == "blocked"
    assert _pathway(f3, "further_inspection")["status"] == "recommended"
    assert _test(f3, "COGGING_TEST")["status"] == "recommended"


def test_04_specific_power_consistent_inconsistent_unavailable() -> None:
    _, _, consistent = _pipeline(_operational_base("MAGNETO-MTR-EXAMPLE-11"))
    power = consistent["motor_assessment"]["specific_power"]
    assert power["calculation_status"] == "consistent"
    assert power["consistent"] is True
    assert _test(consistent, "SPECIFIC_POWER_SCREENING")["status"] == "conditional"

    mismatch_record = _lab_record(motor_id="MAGNETO-MTR-EXAMPLE-12")
    mismatch_record["power_density_w_per_kg"] = 999.9
    _, decision, inconsistent = _pipeline(mismatch_record)
    power = inconsistent["motor_assessment"]["specific_power"]
    assert decision["recommended_pathway"] == "further_inspection"
    assert power["calculation_status"] == "inconsistent"
    assert power["consistent"] is False
    assert _test(inconsistent, "SPECIFIC_POWER_SCREENING")["status"] == "recommended"
    assert _requirement(inconsistent, "Correct motor specifications") is not None
    assert inconsistent["recommended_next_action"]["action_id"] == "CORRECT_SPECIFICATIONS"

    unavailable_record = _operational_base("MAGNETO-MTR-EXAMPLE-13")
    unavailable_record["rated_power_kw"] = "UNKNOWN"
    _, _, unavailable = _pipeline(unavailable_record)
    power = unavailable["motor_assessment"]["specific_power"]
    assert power["calculation_status"] == "unavailable"
    assert power["consistent"] is None
    assert power["calculated_w_per_kg"] == "UNKNOWN"
    assert _test(unavailable, "SPECIFIC_POWER_SCREENING")["status"] in {"conditional", "blocked"}
    assert _requirement(unavailable, "Correct motor specifications") is not None
    assert unavailable["recommended_next_action"]["action_id"] == "CORRECT_SPECIFICATIONS"


def test_05_sample_accessibility_validation_and_no_inference() -> None:
    assert validate_sample_accessibility(None) == {
        "status": "unknown",
        "basis": "not_provided",
        "evidence_ref_present": False,
        "explanation": (
            "No explicit sample-access evidence was supplied; disassembly "
            "information was not used to infer access."
        ),
    }
    for status in (
        "accessible_exposed_magnet_surface",
        "extracted_sample_available",
        "no_sample_access",
    ):
        validated = validate_sample_accessibility(_sample_access(status))
        assert validated["status"] == status
        assert validated["basis"] == "explicit_evidence"
        assert validated["evidence_ref_present"] is True

    invalid = (
        {"status": "unknown", "basis": "explicit_evidence", "evidence_ref_present": True},
        {"status": "unknown", "basis": "not_provided", "evidence_ref_present": True},
        {
            "status": "accessible_exposed_magnet_surface",
            "basis": "not_provided",
            "evidence_ref_present": False,
        },
        {
            "status": "extracted_sample_available",
            "basis": "explicit_evidence",
            "evidence_ref_present": False,
        },
        {"status": "no_sample_access", "basis": "explicit_evidence", "evidence_ref_present": True, "evidence_ref": ""},
    )
    for value in invalid:
        with pytest.raises((TypeError, ValueError)):
            validate_sample_accessibility(value)
    with pytest.raises(TypeError):
        validate_sample_accessibility("unknown")

    no_inference = _unverified_record(motor_id="MAGNETO-MTR-EXAMPLE-14")
    no_inference["disassembly_information"] = "Rotor removed; exposed magnet surface observed."
    _, _, result = _pipeline(no_inference)
    assert result["sample_accessibility"]["status"] == "unknown"
    assert _test(result, "XRF_MATERIAL_ANALYSIS")["status"] != "recommended"
    assert _test(result, "XRD_PHASE_ANALYSIS")["status"] != "recommended"


def test_06_xrf_xrd_depend_on_explicit_access() -> None:
    exposed = _unverified_record(motor_id="MAGNETO-MTR-EXAMPLE-15")
    exposed["sample_accessibility"] = _sample_access("accessible_exposed_magnet_surface")
    _, _, result = _pipeline(exposed)
    assert _test(result, "XRF_MATERIAL_ANALYSIS")["status"] == "recommended"
    assert _test(result, "XRD_PHASE_ANALYSIS")["status"] == "conditional"

    extracted = _unverified_record(motor_id="MAGNETO-MTR-EXAMPLE-16")
    extracted["sample_accessibility"] = _sample_access("extracted_sample_available")
    _, _, result = _pipeline(extracted)
    assert _test(result, "XRF_MATERIAL_ANALYSIS")["status"] == "conditional"
    assert _test(result, "XRD_PHASE_ANALYSIS")["status"] == "recommended"

    blocked = _unverified_record(motor_id="MAGNETO-MTR-EXAMPLE-17")
    blocked["sample_accessibility"] = _sample_access("no_sample_access")
    _, _, result = _pipeline(blocked)
    assert _test(result, "XRF_MATERIAL_ANALYSIS")["status"] == "blocked"
    assert _test(result, "XRD_PHASE_ANALYSIS")["status"] == "blocked"

    known_lab = _lab_record(with_process=False)
    _, _, f4 = _pipeline(known_lab)
    assert f4["scenario"]["kind"] == "operational"
    assert f4["sample_accessibility"]["status"] == "unknown"
    assert _test(f4, "XRF_MATERIAL_ANALYSIS")["status"] == "not_needed"
    assert _test(f4, "XRD_PHASE_ANALYSIS")["status"] == "not_needed"
    assert _pathway(f4, "rare_earth_recovery")["status"] == "recommended"
    assert _pathway(f4, "rare_earth_recovery")["confirmation_status"] == "recommended_for_assessment"
    assert f4["recommended_next_action"]["action_id"] == "ASSESS_PROCESS_FEASIBILITY"

    for test_id in ("XRF_MATERIAL_ANALYSIS", "XRD_PHASE_ANALYSIS"):
        entry = _test(f4, test_id)
        limitations = " ".join(entry["limitations"]).lower()
        if test_id == "XRF_MATERIAL_ANALYSIS":
            assert "sealed internal" in limitations
            assert "light-element" in limitations
            assert "coatings and geometry" in limitations
            assert "exterior analysis cannot prove sealed internal magnet chemistry" in limitations
        else:
            assert "sample-based" in limitations
            assert "sealed motor" in limitations
            assert "one sample may not represent the whole motor" in limitations
            assert "validated correlation" in limitations


def test_07_real_absence_never_applies_to_demo_false() -> None:
    _, _, demo = _pipeline(_base_record("MAGNETO-MTR-003"))
    assert demo["motor_assessment"]["permanent_magnet_present"] is False
    assert _pathway(demo, "direct_magnet_recycling")["status"] != "not_applicable"
    assert _pathway(demo, "rare_earth_recovery")["status"] != "not_applicable"

    _, decision, real = _pipeline(_no_magnet_record(documented=True))
    assert real["scenario"]["kind"] == "operational"
    assert decision["recommended_pathway"] == "conventional_motor_recycling"
    assert _pathway(real, "direct_magnet_recycling")["status"] == "not_applicable"
    assert _pathway(real, "rare_earth_recovery")["status"] == "not_applicable"
    assert _test(real, "XRF_MATERIAL_ANALYSIS")["status"] == "not_applicable"
    assert _test(real, "XRD_PHASE_ANALYSIS")["status"] == "not_applicable"


def test_08_next_action_ids_and_first_match_priority() -> None:
    confirmed = _lab_record()
    documented_reuse = _lab_record(with_process=False)
    lack_of_condition = _unverified_record(motor_id="MAGNETO-MTR-EXAMPLE-18")
    lack_of_condition["sample_accessibility"] = _sample_access("no_sample_access")
    other_presence = _unverified_record(
        motor_id="MAGNETO-MTR-EXAMPLE-19", presence="NOT_APPLICABLE"
    )
    power_and_presence = _unknown_presence_record()
    power_and_presence["data_source"] = "manually_entered"
    power_and_presence["passport_status"] = "Active"
    power_and_presence["demo_scenario"] = None
    power_and_presence["power_density_w_per_kg"] = 999.9

    cases = [
        (confirmed, "PROCEED_WITH_CONFIRMED_ROUTE"),
        (_lab_record(demo=True), "CONFIRM_NON_DEMO_RECORD"),
        (_lab_record(motor_id="MAGNETO-MTR-EXAMPLE-20") | {"power_density_w_per_kg": 999.9}, "CORRECT_SPECIFICATIONS"),
        (_unknown_presence_record(), "RESOLVE_MAGNET_PRESENCE"),
        (_unverified_record(motor_id="MAGNETO-MTR-EXAMPLE-21", magnet_type="UNKNOWN"), "RESOLVE_MAGNET_TYPE"),
        (other_presence, "RUN_COGGING_TEST"),
        (_unverified_record(motor_id="MAGNETO-MTR-EXAMPLE-22"), "OBTAIN_LABORATORY_COMPOSITION_REPORT"),
        (documented_reuse, "ASSESS_PROCESS_FEASIBILITY"),
        (lack_of_condition, "DOCUMENT_REUSE_CONDITION"),
        (_no_magnet_record(documented=False, with_condition=True), "CONFIRM_NO_MAGNETS"),
        (_lab_record(with_process=True, with_condition=True), "VISUAL_INSPECTION"),
    ]

    seen: set[str] = set()
    for passport, expected in cases:
        result = _pipeline(passport)[2]
        action_id = result["recommended_next_action"]["action_id"]
        assert action_id == expected, (passport["motor_id"], action_id, expected)
        assert set(result["recommended_next_action"]) == ACTION_KEYS
        seen.add(action_id)
    assert seen == set(ACTION_IDS)

    _, _, priority = _pipeline(power_and_presence)
    assert priority["recommended_next_action"]["action_id"] == "CORRECT_SPECIFICATIONS"


def test_09_verification_requirement_scopes() -> None:
    specs_mismatch = _lab_record(motor_id="MAGNETO-MTR-EXAMPLE-23")
    specs_mismatch["power_density_w_per_kg"] = 999.9
    fixtures = RECORDS + [
        _lab_record(),
        _lab_record(with_process=False),
        _unverified_record(),
        _no_magnet_record(documented=True),
        specs_mismatch,
    ]
    seen_titles: set[str] = set()
    for passport in fixtures:
        result = _pipeline(passport)[2]
        for requirement in result["verification_requirements"]:
            title = requirement["title"]
            assert title in CANONICAL_SCOPES
            assert requirement["applies_to_pathways"] == CANONICAL_SCOPES[title]
            seen_titles.add(title)

    assert seen_titles == set(CANONICAL_SCOPES)
    assert "Document motor condition" in seen_titles
    assert CANONICAL_SCOPES["Document motor condition"] == ["motor_reuse_remanufacturing"]


def test_10_determinism_immutability_validation_and_db_integrity() -> None:
    for passport in RECORDS:
        screening = screen_passport(copy.deepcopy(passport))
        decision = decide_pathway(copy.deepcopy(passport), copy.deepcopy(screening))
        passport_before = copy.deepcopy(passport)
        screening_before = copy.deepcopy(screening)
        decision_before = copy.deepcopy(decision)

        first = recommend(copy.deepcopy(passport), copy.deepcopy(screening), copy.deepcopy(decision))
        second = recommend(copy.deepcopy(passport_before), copy.deepcopy(screening_before), copy.deepcopy(decision_before))
        assert first == second
        assert passport == passport_before
        assert screening == screening_before
        assert decision == decision_before

        first["motor_assessment"]["specific_power"]["consistent"] = "mutated"
        first["recovery_pathways"][0]["status"] = "mutated"
        assert passport == passport_before
        assert screening == screening_before
        assert decision == decision_before

    sample = _pipeline(RECORDS[0])
    screening = sample[0]
    decision = sample[1]
    with pytest.raises(TypeError):
        recommend(None, screening, decision)
    with pytest.raises(TypeError):
        recommend(RECORDS[0], None, decision)
    with pytest.raises(TypeError):
        recommend(RECORDS[0], screening, None)

    mismatched_screening = copy.deepcopy(screening)
    mismatched_screening["motor_id"] = "MAGNETO-MTR-999"
    with pytest.raises(ValueError):
        recommend(copy.deepcopy(RECORDS[0]), mismatched_screening, decision)

    mismatched_decision = copy.deepcopy(decision)
    mismatched_decision["motor_id"] = "MAGNETO-MTR-999"
    with pytest.raises(ValueError):
        recommend(copy.deepcopy(RECORDS[0]), screening, mismatched_decision)

    malformed_screening = copy.deepcopy(screening)
    del malformed_screening["evidence_quality"]
    with pytest.raises(ValueError):
        recommend(copy.deepcopy(RECORDS[0]), malformed_screening, decision)

    malformed_decision = copy.deepcopy(decision)
    malformed_decision["recommended_pathway"] = "unknown_route"
    with pytest.raises(ValueError):
        recommend(copy.deepcopy(RECORDS[0]), screening, malformed_decision)

    assert hashlib.sha256(DB_PATH.read_bytes()).hexdigest() == EXPECTED_DB_HASH
    assert hashlib.sha256(LEGACY_PATH.read_bytes()).hexdigest() == EXPECTED_LEGACY_HASH
    assert DB_HASH_BEFORE == EXPECTED_DB_HASH
    assert LEGACY_HASH_BEFORE == EXPECTED_LEGACY_HASH
