"""Focused tests for the transparent decision engine.

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\\venv\\Scripts\\python.exe -m pytest -p no:cacheprovider test_decision_engine.py -v

Only this file should be collected. All fixtures are in-memory deep copies;
no test fixture is written to the passport database.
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

from decision_engine.decision_engine import (  # noqa: E402
    DECISION_VERSION,
    PATHWAY_IDS,
    STATUS_IDS,
    decide_pathway,
)
from screening.screening import screen_passport  # noqa: E402

DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.json"
LEGACY_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.legacy.json"

EXPECTED_DB_HASH = "b71a02d4de64b1bbbf033b956ca5066c4025f68f967ff4cecbb87b83bb17562a"
EXPECTED_LEGACY_HASH = "28a9e3738b10d1a390ed81915965997f188ebdbe6faf7d6a3bd4af67582e02c8"
# Baseline for files that remain protected. Authorized project changes are
# recorded separately in AUTHORIZED_FILE_HASHES and are never folded into this
# protected snapshot. This baseline was refreshed for the cleaned monorepo
# assembly, where intentionally excluded local artifacts are absent.
EXPECTED_PROTECTED_SNAPSHOT = "DDE5A11D488AAEECD3C8D43BD88DEB1F3A97C143E7964597BC70C70ED8BDAD65"

# Files intentionally added or changed by completed implementation tasks. They
# are excluded from the protected snapshot but still verified by exact hash.
# This test file cannot hash itself reliably, so it is handled separately.
AUTHORIZED_FILE_HASHES = {
    "src/decision_engine/decision_engine.py": "0c7f97ee61fb98f66be83aa3b0ff4152177fad0c455b539ecef3162471dd0c86",
    "main.py": "438ba042e70e3d2be9a64cbad2e11411d8d0bdf50c28466d0eabf64094680415",
    "test_api_analyze.py": "f3c34c2b5dd5608d13b45fdead69f71aafd3bd092d71b2144591f1f5b78e8731",
    "src/ocr/__init__.py": "cd6fde8d3c15ba72fab60a317eb368039a620e6854f1bc6264ede47608f5bfbf",
    "src/ocr/preprocessing.py": "fd9701f24a8542eb7c54d2eaa03213c5f93f8f083bd7227f64ee4028efffc18a",
    "src/ocr/field_extraction.py": "c14978dc90567d1a9639b2f6b1c44d5fa39bbfa6a9ec34402fe1c911798fbbfa",
    "src/ocr/ocr.py": "a46b5a40f27e3de5475dd805d5ba2e583bf5c9a439da9be7932825900cb34b32",
    "test_api_ocr.py": "7d5741bee02a399bdc4bcf028ad7afcd6cb54905ecf907ad1067111360be60e5",
    "test_images/nameplate_test.jpg.jpg": "31a42dc5f2109dfcdb8ded19d5b4d7e3fb273da1c8681ab01eaca3f2350a9ba1",
    "test_images/motar_nameplate2.webp": "6552fd8268c744b4f0e665e0bd7ffef9cb44e33e3659d773746f756b6ef5d484",
    "src/screening/manual_screening.py": "ce203de9b221af229c6de08652c1822e1729038eee5333dd664a70e39f294823",
    "test_screening_manual.py": "b09b201f8c282837507004d0a8dcf0fe99e640872508c274c94bcecbc0969d7c",
    "test_api_screening_manual.py": "6c763c5c0bd3471a2a46c60f7ee38d7be56a70d90a2e6e3e1acc61e091003e5e",
    "src/recommendations/recommendations.py": "c9c22a03728746ccb4168247a25fa1f0f9672a927d3d127c8a795c6cb59ffb72",
    "test_recommendations.py": "ad07921c81fb1de2acb6d005778c9a6afceb82bea76c6f984756cae2c8ec11ff",
    "test_api_recommendations.py": "f4856d8f0b55506f1c843fc075caed6084d5473ae7101b5491f0e46b8e94b4dd",
    "README.md": "a6ed50317fa5cf4e88b49c7ca0d6a0db48e59b9cab3f5148201d016249d5e2fa",
    ".gitignore": "342c4bd9d6a4152eb7f8363db6f9fd2d099ef8dcff7db59b6e0475809cc64754",
    "PROJECT_STATUS.md": "8b136fc5982e1f403798a192091b07696f78f29caad701a4e9e64085514fd530",
}
SELF_RELATIVE_PATH = "test_decision_engine.py"

DB_HASH_BEFORE = hashlib.sha256(DB_PATH.read_bytes()).hexdigest()
LEGACY_HASH_BEFORE = hashlib.sha256(LEGACY_PATH.read_bytes()).hexdigest()
PROTECTED_SNAPSHOT_BEFORE = None  # computed lazily by test_24

RECORDS = json.loads(DB_PATH.read_text(encoding="utf-8"))

EXPECTED_KEYS = {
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
FINDING_KEYS = {
    "rule_id",
    "source_fields",
    "value",
    "interpretation",
    "evidence_tier",
}
ALTERNATIVE_KEYS = {"pathway", "status", "reason", "source_fields"}
REQUIREMENT_KEYS = {"evidence_type", "reason", "blocks_confirmation"}

EXPECTED_DECISIONS = {
    "MAGNETO-MTR-001": ("further_inspection", "insufficient_information"),
    "MAGNETO-MTR-002": ("further_inspection", "insufficient_information"),
    "MAGNETO-MTR-003": ("conventional_motor_recycling", "potential_pathway"),
    "MAGNETO-MTR-004": ("further_inspection", "insufficient_information"),
    "MAGNETO-MTR-005": ("further_inspection", "insufficient_information"),
    "MAGNETO-MTR-006": ("further_inspection", "insufficient_information"),
    "MAGNETO-MTR-007": ("further_inspection", "insufficient_information"),
    "MAGNETO-MTR-008": ("further_inspection", "insufficient_information"),
    "MAGNETO-MTR-009": ("further_inspection", "insufficient_information"),
    "MAGNETO-MTR-010": ("further_inspection", "insufficient_information"),
}
UNVERIFIED_RARE_EARTH_IDS = {
    "MAGNETO-MTR-001",
    "MAGNETO-MTR-002",
    "MAGNETO-MTR-004",
    "MAGNETO-MTR-006",
    "MAGNETO-MTR-008",
}
UNKNOWN_PRESENCE_IDS = {"MAGNETO-MTR-007", "MAGNETO-MTR-009"}


def _decide(record: dict[str, Any]) -> dict[str, Any]:
    """Screen a deep copy, then decide using deep copies of both inputs."""
    passport = copy.deepcopy(record)
    screening = screen_passport(copy.deepcopy(passport))
    return decide_pathway(copy.deepcopy(passport), copy.deepcopy(screening))


def _finding(result: dict[str, Any], rule_id: str) -> dict[str, Any]:
    matches = [f for f in result["decision_findings"] if f["rule_id"] == rule_id]
    assert len(matches) == 1, rule_id
    return matches[0]


def _requirement(result: dict[str, Any], evidence_type: str) -> dict[str, Any] | None:
    matches = [
        entry
        for entry in result["required_additional_evidence"]
        if entry["evidence_type"] == evidence_type
    ]
    return matches[0] if matches else None


def _alternative(result: dict[str, Any], pathway: str) -> dict[str, Any] | None:
    matches = [
        entry
        for entry in result["alternative_pathways"]
        if entry["pathway"] == pathway
    ]
    return matches[0] if matches else None


def _set_provenance(
    record: dict[str, Any],
    field: str,
    *,
    origin: str,
    verification: str,
    evidence_ref: str,
) -> None:
    record["field_provenance"][field] = {
        "origin": origin,
        "verification": verification,
        "confidence": 0.95,
        "evidence_ref": evidence_ref,
        "recorded_at": record["last_updated"],
        "notes": "Synthetic in-memory fixture; no database record was modified.",
    }


def _lab_record(
    magnet_type: str = "NdFeB",
    *,
    with_process: bool = True,
    with_condition: bool = False,
    demo: bool = False,
    disassembly: str = "Rotor removal validated (synthetic fixture).",
) -> dict[str, Any]:
    """Build a non-persisted laboratory-verified fixture."""
    record = copy.deepcopy(RECORDS[0])
    record["data_source"] = "demo_record" if demo else "laboratory_verified"
    record["passport_status"] = "Demo Record" if demo else "Verified"
    record["composition_verification_status"] = "laboratory_verified"
    record["magnet_type"] = magnet_type
    record["magnet_composition"] = magnet_type
    record["magnet_mass_g"] = 350
    record["magnet_location"] = "Rotor"
    record["magnet_coating"] = "Nickel"
    record["magnet_grade"] = "N42" if magnet_type == "NdFeB" else "UNKNOWN"
    record["number_of_magnets"] = 8
    record["disassembly_information"] = disassembly
    record["recycling_recommendation"] = "Manual disassembly and magnet recovery"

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
            "confidence": 0.9,
        }
    else:
        record.pop("process_feasibility", None)

    if with_condition:
        record["condition_assessment"] = {
            "condition_grade": "B - good",
            "insulation_test": "Megger passed at 500 V",
            "functional_test": "No-load run passed",
            "origin": "manufacturer_declared",
            "verification": "declared",
            "evidence_ref": "doc://synthetic-condition-report/001",
            "confidence": 0.8,
        }
    else:
        record.pop("condition_assessment", None)

    return record


def _documented_record(
    status: str,
    *,
    origin: str,
    verification: str,
) -> dict[str, Any]:
    """Build a non-persisted declared/OCR-style fixture with an evidence ref."""
    record = copy.deepcopy(RECORDS[0])
    record["data_source"] = origin
    record["passport_status"] = "Verified"
    record["composition_verification_status"] = status
    record["magnet_composition"] = record["magnet_type"]
    for field in ("magnet_composition", "magnet_type"):
        _set_provenance(
            record,
            field,
            origin=origin,
            verification=verification,
            evidence_ref=f"doc://synthetic-{status}/001",
        )
    record.pop("process_feasibility", None)
    record.pop("condition_assessment", None)
    return record


def _protected_snapshot_hash() -> str:
    """Hash protected files, excluding caches and explicitly authorized changes."""
    excluded = set(AUTHORIZED_FILE_HASHES) | {SELF_RELATIVE_PATH}
    files = []
    for path in PROJECT_DIR.rglob("*"):
        if not path.is_file():
            continue
        text = path.as_posix()
        if "venv" in path.parts or "__pycache__" in path.parts or ".pytest_cache" in text:
            continue
        rel = path.relative_to(PROJECT_DIR).as_posix()
        if rel in excluded:
            continue
        files.append(path)

    lines = []
    # Use a stable, deterministic order for this in-test snapshot.
    for path in sorted(files, key=lambda p: str(p)):
        rel = path.relative_to(PROJECT_DIR).as_posix()
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        lines.append(f"{rel}|{digest}")
    payload = "\n".join(lines).encode("utf-8")
    return hashlib.sha256(payload).hexdigest().upper()


def test_01_all_ten_demo_records_decide_successfully() -> None:
    assert len(RECORDS) == 10
    for record in RECORDS:
        result = _decide(record)
        assert result["motor_id"] == record["motor_id"]
        assert result["decision_version"] == DECISION_VERSION == "0.1.0"
        assert result["recommended_pathway"] in PATHWAY_IDS
        assert result["decision_status"] in STATUS_IDS


def test_02_output_structure_is_exact() -> None:
    for record in RECORDS:
        result = _decide(record)
        assert set(result) == EXPECTED_KEYS
        assert isinstance(result["alternative_pathways"], list)
        assert isinstance(result["decision_findings"], list)
        assert isinstance(result["required_additional_evidence"], list)
        assert isinstance(result["decision_explanation"], str)
        assert isinstance(result["decision_version"], str)

        for entry in result["decision_findings"]:
            assert set(entry) == FINDING_KEYS
            assert isinstance(entry["source_fields"], list)
            assert isinstance(entry["interpretation"], str)
            assert isinstance(entry["evidence_tier"], str)

        for entry in result["alternative_pathways"]:
            assert set(entry) == ALTERNATIVE_KEYS
            assert entry["pathway"] in PATHWAY_IDS
            assert entry["status"] in STATUS_IDS

        for entry in result["required_additional_evidence"]:
            assert set(entry) == REQUIREMENT_KEYS
            assert isinstance(entry["evidence_type"], str)
            assert isinstance(entry["reason"], str)
            assert isinstance(entry["blocks_confirmation"], bool)


def test_03_controlled_vocabularies_cover_all_values() -> None:
    assert PATHWAY_IDS == {
        "motor_reuse_remanufacturing",
        "direct_magnet_recycling",
        "rare_earth_recovery",
        "further_inspection",
        "conventional_motor_recycling",
    }
    assert STATUS_IDS == {
        "insufficient_information",
        "potential_pathway",
        "recommended_for_assessment",
        "confirmed_recovery_route",
    }

    fixtures = [
        *RECORDS,
        _lab_record("NdFeB", with_process=True),
        _lab_record("NdFeB", with_process=False),
        _documented_record("manufacturer_declared", origin="manufacturer_declared", verification="declared"),
        _lab_record("NdFeB", with_process=True, with_condition=True),
    ]
    seen_pathways: set[str] = set()
    seen_statuses: set[str] = set()
    for record in fixtures:
        result = _decide(record)
        seen_pathways.add(result["recommended_pathway"])
        seen_statuses.add(result["decision_status"])
        for entry in result["alternative_pathways"]:
            seen_pathways.add(entry["pathway"])
            seen_statuses.add(entry["status"])

    assert PATHWAY_IDS <= seen_pathways
    assert STATUS_IDS <= seen_statuses


def test_04_demo_warnings_are_visible_for_all_ten() -> None:
    for record in RECORDS:
        result = _decide(record)
        assert "DEMO RECORD" in result["demo_data_warning"]
        assert "DEMO RECORD" in result["decision_explanation"]
        assert _finding(result, "DEC_DEMO_CAP")["value"]["is_demo"] is True


def test_05_no_demo_confirmed_or_rare_earth_route() -> None:
    for record in RECORDS:
        result = _decide(record)
        assert result["decision_status"] != "confirmed_recovery_route"
        assert result["recommended_pathway"] != "rare_earth_recovery"
        assert all(
            entry["pathway"] != "rare_earth_recovery"
            for entry in result["alternative_pathways"]
        )
        assert _finding(result, "DEC_COMPOSITION_GATE")["value"]["permitted"] is False


def test_06_expected_decisions_for_all_ten_records() -> None:
    for record in RECORDS:
        result = _decide(record)
        expected = EXPECTED_DECISIONS[record["motor_id"]]
        assert (result["recommended_pathway"], result["decision_status"]) == expected


def test_07_unverified_ndfeb_and_smco_do_not_trigger_rare_earth_recovery() -> None:
    for record in RECORDS:
        if record["motor_id"] not in UNVERIFIED_RARE_EARTH_IDS:
            continue
        result = _decide(record)
        assert result["recommended_pathway"] != "rare_earth_recovery"
        assert all(
            entry["pathway"] != "rare_earth_recovery"
            for entry in result["alternative_pathways"]
        )
        finding = _finding(result, "DEC_UNVERIFIED_FALLBACK")
        assert finding["value"]["rare_earth_route_triggered"] is False
        assert finding["value"]["magnet_type"] in {"NdFeB", "SmCo"}


def test_08_unknown_presence_is_never_false() -> None:
    for record in RECORDS:
        if record["motor_id"] not in UNKNOWN_PRESENCE_IDS:
            continue
        result = _decide(record)
        finding = _finding(result, "DEC_UNKNOWN_PRESENCE")
        assert finding["value"]["permanent_magnet_present"] == "UNKNOWN"
        assert result["recommended_pathway"] == "further_inspection"
        assert result["decision_status"] == "insufficient_information"
        assert _requirement(result, "magnet_presence_inspection") is not None
        assert _alternative(result, "direct_magnet_recycling") is None
        assert _alternative(result, "rare_earth_recovery") is None


def test_09_induction_motor_handling() -> None:
    record = next(r for r in RECORDS if r["motor_id"] == "MAGNETO-MTR-003")
    result = _decide(record)

    assert result["recommended_pathway"] == "conventional_motor_recycling"
    assert result["decision_status"] == "potential_pathway"
    assert "magnet recovery is not applicable" in result["decision_explanation"].lower()

    finding = _finding(result, "DEC_NO_MAGNET")
    assert finding["value"]["permanent_magnet_present"] is False
    assert finding["value"]["magnet_type"] == "None"
    assert finding["value"]["composition_verification_status"] == "not_applicable"
    assert _alternative(result, "rare_earth_recovery") is None


def test_10_reuse_requires_condition_evidence() -> None:
    for record in RECORDS:
        result = _decide(record)
        assert result["recommended_pathway"] != "motor_reuse_remanufacturing"
        assert _finding(result, "DEC_REUSE_GAP")
        assert _requirement(result, "motor_condition_assessment") is not None
        reuse = _alternative(result, "motor_reuse_remanufacturing")
        assert reuse is not None and reuse["status"] == "potential_pathway"

    condition_fixture = _lab_record("NdFeB", with_process=True, with_condition=True)
    result = _decide(condition_fixture)
    assert result["recommended_pathway"] == "motor_reuse_remanufacturing"
    assert result["decision_status"] == "recommended_for_assessment"


def test_11_screening_composition_gate_is_enforced() -> None:
    record = _lab_record("NdFeB", with_process=True)
    screening = screen_passport(copy.deepcopy(record))
    gate = next(f for f in screening["screening_findings"] if f["rule_id"] == "COMPOSITION_GATE")
    assert gate["value"]["permitted"] is True

    closed = copy.deepcopy(screening)
    closed_gate = next(f for f in closed["screening_findings"] if f["rule_id"] == "COMPOSITION_GATE")
    closed_gate["value"]["permitted"] = False

    result = decide_pathway(copy.deepcopy(record), closed)
    gate_finding = _finding(result, "DEC_COMPOSITION_GATE")
    assert gate_finding["value"]["permitted"] is False
    assert gate_finding["value"]["screening_permitted"] is False
    assert gate_finding["value"]["screening_finding_present"] is True
    assert result["recommended_pathway"] != "rare_earth_recovery"
    assert result["decision_status"] != "confirmed_recovery_route"


def test_12_missing_composition_gate_finding_closes_gate() -> None:
    record = _lab_record("NdFeB", with_process=True)
    screening = screen_passport(copy.deepcopy(record))
    screening["screening_findings"] = [
        f
        for f in screening["screening_findings"]
        if f["rule_id"] != "COMPOSITION_GATE"
    ]

    result = decide_pathway(copy.deepcopy(record), screening)
    assert _finding(result, "DEC_COMPOSITION_GATE")["value"] == {
        "permitted": False,
        "screening_finding_present": False,
        "screening_permitted": False,
        "screening_laboratory_verified": True,
        "status_ok": True,
        "origin_ok": True,
        "verification_ok": True,
        "evidence_ref_present": True,
        "demo_suppressed": False,
        "status": "laboratory_verified",
        "origin": "laboratory_verified",
        "verification": "verified",
        "source": "screening.COMPOSITION_GATE",
    }
    assert result["decision_status"] != "confirmed_recovery_route"


def test_13_lab_verified_ndfeb_with_process_is_confirmed() -> None:
    result = _decide(_lab_record("NdFeB", with_process=True))
    assert result["recommended_pathway"] == "rare_earth_recovery"
    assert result["decision_status"] == "confirmed_recovery_route"
    assert _finding(result, "DEC_RARE_EARTH_ROUTE")["value"]["confirmation_ready"] is True
    assert result["demo_data_warning"] is None


def test_14_lab_verified_smco_with_process_is_confirmed() -> None:
    result = _decide(_lab_record("SmCo", with_process=True))
    assert result["recommended_pathway"] == "rare_earth_recovery"
    assert result["decision_status"] == "confirmed_recovery_route"
    assert _finding(result, "DEC_RARE_EARTH_ROUTE")["value"]["material_class"] == "rare_earth"


def test_15_lab_verified_ferrite_is_not_rare_earth() -> None:
    result = _decide(_lab_record("Ferrite", with_process=True))
    assert result["recommended_pathway"] == "direct_magnet_recycling"
    assert result["decision_status"] == "recommended_for_assessment"
    assert _finding(result, "DEC_NON_RARE_EARTH_ROUTE")["value"]["rare_earth_recovery"] is False
    assert all(
        entry["pathway"] != "rare_earth_recovery"
        for entry in result["alternative_pathways"]
    )


def test_16_missing_process_feasibility_caps_status() -> None:
    result = _decide(_lab_record("NdFeB", with_process=False))
    assert result["recommended_pathway"] == "rare_earth_recovery"
    assert result["decision_status"] == "recommended_for_assessment"
    assert _finding(result, "DEC_RARE_EARTH_ROUTE")["value"]["confirmation_ready"] is False
    assert _requirement(result, "process_feasibility_evidence") is not None


def test_17_missing_disassembly_caps_status() -> None:
    result = _decide(_lab_record("NdFeB", with_process=True, disassembly="UNKNOWN"))
    assert result["decision_status"] != "confirmed_recovery_route"
    assert _finding(result, "DEC_DISASSEMBLY_GAP")
    assert _requirement(result, "disassembly_procedure") is not None
    assert _finding(result, "DEC_RARE_EARTH_ROUTE")["value"]["confirmation_ready"] is False


def test_18_declared_fixture_is_not_laboratory_verified() -> None:
    record = _documented_record(
        "manufacturer_declared",
        origin="manufacturer_declared",
        verification="declared",
    )
    result = _decide(record)
    assert result["recommended_pathway"] == "direct_magnet_recycling"
    assert result["decision_status"] == "recommended_for_assessment"
    finding = _finding(result, "DEC_DOCUMENTED_CANDIDATE")
    assert finding["value"]["laboratory_verified"] is False
    assert "not laboratory verification" in result["decision_explanation"].lower()
    assert result["decision_status"] != "confirmed_recovery_route"
    assert result["recommended_pathway"] != "rare_earth_recovery"


def test_19_ocr_fixture_is_not_laboratory_verified() -> None:
    record = _documented_record(
        "ocr_extracted",
        origin="ocr_extracted",
        verification="extracted",
    )
    result = _decide(record)
    assert result["recommended_pathway"] == "direct_magnet_recycling"
    assert result["decision_status"] == "recommended_for_assessment"
    assert _finding(result, "DEC_DOCUMENTED_CANDIDATE")["value"]["laboratory_verified"] is False
    assert result["decision_status"] != "confirmed_recovery_route"


def test_20_demo_override_of_lab_and_process_fixture() -> None:
    result = _decide(_lab_record("NdFeB", with_process=True, demo=True))
    assert "DEMO RECORD" in result["demo_data_warning"]
    assert result["decision_status"] != "confirmed_recovery_route"
    assert result["recommended_pathway"] != "rare_earth_recovery"
    assert _finding(result, "DEC_COMPOSITION_GATE")["value"]["permitted"] is False
    assert _finding(result, "DEC_DEMO_CAP")["value"]["is_demo"] is True


def test_21_power_density_mismatch_forces_further_inspection() -> None:
    record = _lab_record("NdFeB", with_process=True)
    record["power_density_w_per_kg"] = 999.9
    result = _decide(record)
    assert result["recommended_pathway"] == "further_inspection"
    assert result["decision_status"] == "insufficient_information"
    assert _finding(result, "DEC_DATA_QUALITY")["value"]["power_density_mismatch"] is True
    assert _requirement(result, "corrected_specifications") is not None


def test_22_input_validation() -> None:
    record = copy.deepcopy(RECORDS[0])
    screening = screen_passport(copy.deepcopy(record))

    with pytest.raises(TypeError):
        decide_pathway(None, screening)
    with pytest.raises(TypeError):
        decide_pathway(record, None)
    with pytest.raises(ValueError):
        decide_pathway({}, screening)

    mismatched = copy.deepcopy(screening)
    mismatched["motor_id"] = "MAGNETO-MTR-999"
    with pytest.raises(ValueError):
        decide_pathway(copy.deepcopy(record), mismatched)

    malformed = copy.deepcopy(screening)
    del malformed["evidence_quality"]
    with pytest.raises(ValueError):
        decide_pathway(copy.deepcopy(record), malformed)

    malformed_findings = copy.deepcopy(screening)
    malformed_findings["screening_findings"] = [{"value": {}}]
    with pytest.raises(ValueError):
        decide_pathway(copy.deepcopy(record), malformed_findings)


def test_23_determinism_and_immutability() -> None:
    for record in RECORDS:
        passport = copy.deepcopy(record)
        screening = screen_passport(copy.deepcopy(passport))
        passport_before = copy.deepcopy(passport)
        screening_before = copy.deepcopy(screening)

        first = decide_pathway(passport, screening)
        second = decide_pathway(copy.deepcopy(passport_before), copy.deepcopy(screening_before))

        assert first == second
        assert passport == passport_before
        assert screening == screening_before

        first["decision_findings"][0]["value"]["injected"] = True
        assert screening == screening_before
        assert passport == passport_before


def test_24_databases_and_protected_files_are_unchanged() -> None:
    assert hashlib.sha256(DB_PATH.read_bytes()).hexdigest() == EXPECTED_DB_HASH
    assert hashlib.sha256(LEGACY_PATH.read_bytes()).hexdigest() == EXPECTED_LEGACY_HASH
    assert DB_HASH_BEFORE == EXPECTED_DB_HASH
    assert LEGACY_HASH_BEFORE == EXPECTED_LEGACY_HASH

    for relative_path, expected_hash in AUTHORIZED_FILE_HASHES.items():
        path = PROJECT_DIR / relative_path
        assert path.is_file(), relative_path
        actual_hash = hashlib.sha256(path.read_bytes()).hexdigest()
        assert actual_hash == expected_hash, relative_path

    snapshot = _protected_snapshot_hash()
    assert snapshot == EXPECTED_PROTECTED_SNAPSHOT
