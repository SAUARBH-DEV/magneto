"""Focused tests for the pure material-profile resolver (Task 9.17).

Run with the project virtual environment:

    $env:PYTHONDONTWRITEBYTECODE='1'
    .\\venv\\Scripts\\python.exe -m pytest -p no:cacheprovider test_material_profile.py -v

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
for path in (str(SRC_DIR), str(PROJECT_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from material_profile import (  # noqa: E402
    CATEGORY_IDS,
    CATEGORY_MIXED_OR_UNRESOLVED,
    CATEGORY_NO_PERMANENT_MAGNET,
    CATEGORY_NON_RARE_EARTH_MAGNET,
    CATEGORY_RARE_EARTH_CANDIDATE,
    CATEGORY_UNKNOWN,
    PROFILE_KEYS,
    resolve_material_profile,
)

DB_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.json"
LEGACY_PATH = PROJECT_DIR / "dataset" / "passports" / "motors.legacy.json"
EXPECTED_DB_HASH = "b71a02d4de64b1bbbf033b956ca5066c4025f68f967ff4cecbb87b83bb17562a"
EXPECTED_LEGACY_HASH = "28a9e3738b10d1a390ed81915965997f188ebdbe6faf7d6a3bd4af67582e02c8"

RECORDS = json.loads(DB_PATH.read_text(encoding="utf-8"))

EXPECTED_DEMO_CATEGORIES = {
    "MAGNETO-MTR-001": CATEGORY_RARE_EARTH_CANDIDATE,
    "MAGNETO-MTR-002": CATEGORY_RARE_EARTH_CANDIDATE,
    "MAGNETO-MTR-003": CATEGORY_NO_PERMANENT_MAGNET,
    "MAGNETO-MTR-004": CATEGORY_RARE_EARTH_CANDIDATE,
    "MAGNETO-MTR-005": CATEGORY_NON_RARE_EARTH_MAGNET,
    "MAGNETO-MTR-006": CATEGORY_RARE_EARTH_CANDIDATE,
    "MAGNETO-MTR-007": CATEGORY_UNKNOWN,
    "MAGNETO-MTR-008": CATEGORY_RARE_EARTH_CANDIDATE,
    "MAGNETO-MTR-009": CATEGORY_UNKNOWN,
    "MAGNETO-MTR-010": CATEGORY_NON_RARE_EARTH_MAGNET,
}


def _provenance_entry(
    origin: str = "manufacturer_declared",
    verification: str = "declared",
    evidence_ref: str | None = "doc://supplier/001",
) -> dict[str, Any]:
    return {
        "origin": origin,
        "verification": verification,
        "confidence": None,
        "evidence_ref": evidence_ref,
        "recorded_at": "2026-11-30T00:00:00Z",
        "notes": "In-memory test fixture; not written to any database.",
    }


def _passport(**overrides: Any) -> dict[str, Any]:
    """Build a non-demo passport with realistic provenance shape."""
    passport: dict[str, Any] = {
        "motor_id": "MAGNETO-MTR-TEST",
        "data_source": "manufacturer_declaration",
        "passport_status": "Verified Record",
        "motor_type": "Permanent Magnet Synchronous Motor",
        "cogging_observation": "observed",
        "power_density_w_per_kg": 999.9,
        "permanent_magnet_present": True,
        "magnet_type": "NdFeB",
        "magnet_composition": "UNVERIFIED",
        "composition_verification_status": "unverified",
        "magnet_mass_g": 100,
        "field_provenance": {
            "permanent_magnet_present": _provenance_entry(),
            "magnet_type": _provenance_entry(),
            "magnet_composition": _provenance_entry(
                origin="demo_record", verification="unverified", evidence_ref=None
            ),
        },
    }
    for key, value in overrides.items():
        if key == "composition_provenance":
            passport["field_provenance"]["magnet_composition"] = value
        elif key == "presence_provenance":
            passport["field_provenance"]["permanent_magnet_present"] = value
        else:
            passport[key] = value
    return passport


def _lab_provenance(evidence_ref: str | None = "lab://report/2026-001") -> dict[str, Any]:
    return _provenance_entry(
        origin="laboratory_verified",
        verification="verified",
        evidence_ref=evidence_ref,
    )


def test_01_unverified_ndfeb_is_candidate_but_not_confirmed() -> None:
    profile = resolve_material_profile(_passport(magnet_type="NdFeB"))

    assert profile["category"] == CATEGORY_RARE_EARTH_CANDIDATE
    assert profile["material_label"] == "NdFeB"
    assert profile["evidence_state"] == "UNVERIFIED"
    assert profile["laboratory_verified"] is False
    assert profile["is_demo"] is False
    assert "does not confirm rare-earth chemistry" in profile["reason"]


def test_02_unverified_smco_is_candidate_but_not_confirmed() -> None:
    profile = resolve_material_profile(_passport(magnet_type="SmCo"))

    assert profile["category"] == CATEGORY_RARE_EARTH_CANDIDATE
    assert profile["material_label"] == "SmCo"
    assert profile["evidence_state"] == "UNVERIFIED"
    assert profile["laboratory_verified"] is False


def test_03_unverified_ferrite_is_not_rare_earth() -> None:
    profile = resolve_material_profile(_passport(magnet_type="Ferrite"))

    assert profile["category"] == CATEGORY_NON_RARE_EARTH_MAGNET
    assert profile["evidence_state"] == "UNVERIFIED"
    assert profile["laboratory_verified"] is False
    assert "not rare-earth" in profile["reason"]


def test_04_alnico_is_not_rare_earth() -> None:
    profile = resolve_material_profile(_passport(magnet_type="AlNiCo"))

    assert profile["category"] == CATEGORY_NON_RARE_EARTH_MAGNET
    assert profile["material_label"] == "AlNiCo"
    assert profile["evidence_state"] == "UNVERIFIED"


def test_05_documented_induction_no_magnet_is_distinct() -> None:
    passport = _passport(
        motor_type="Induction Motor",
        permanent_magnet_present=False,
        magnet_type=None,
        magnet_composition="NOT_APPLICABLE",
        composition_verification_status="not_applicable",
        magnet_mass_g=None,
        presence_provenance=_provenance_entry(
            origin="manufacturer_declared",
            verification="declared",
            evidence_ref="doc://teardown/003",
        ),
    )

    profile = resolve_material_profile(passport)

    assert profile["category"] == CATEGORY_NO_PERMANENT_MAGNET
    assert profile["presence"] is False
    assert profile["documented_absence"] is True
    assert profile["evidence_state"] == "NOT_APPLICABLE"
    assert "trusted origin and evidence reference" in profile["reason"]


def test_06_undocumented_no_magnet_is_not_treated_as_verified_absence() -> None:
    passport = _passport(
        permanent_magnet_present=False,
        magnet_type=None,
        magnet_composition="NOT_APPLICABLE",
        composition_verification_status="not_applicable",
        magnet_mass_g=None,
        presence_provenance=_provenance_entry(
            origin="demo_record", verification="unverified", evidence_ref=None
        ),
    )

    profile = resolve_material_profile(passport)

    assert profile["category"] == CATEGORY_NO_PERMANENT_MAGNET
    assert profile["documented_absence"] is False
    assert "not independently documented" in profile["reason"]


def test_07_unknown_presence_is_never_converted_to_false() -> None:
    profile = resolve_material_profile(
        _passport(
            permanent_magnet_present="UNKNOWN",
            magnet_type="UNKNOWN",
            magnet_composition="UNKNOWN",
        )
    )

    assert profile["category"] == CATEGORY_UNKNOWN
    assert profile["presence"] == "UNKNOWN"
    assert profile["presence"] is not False
    assert profile["presence_unresolved"] is True
    assert profile["evidence_state"] == "UNKNOWN"


def test_08_unknown_magnet_type_remains_unknown() -> None:
    profile = resolve_material_profile(_passport(magnet_type="UNKNOWN"))

    assert profile["category"] == CATEGORY_UNKNOWN
    assert profile["presence"] is True
    assert profile["magnet_type"] == "UNKNOWN"
    assert profile["evidence_state"] == "UNVERIFIED"


def test_09_explicit_mixed_material_is_unresolved() -> None:
    profile = resolve_material_profile(_passport(magnet_type="NdFeB+Ferrite"))

    assert profile["category"] == CATEGORY_MIXED_OR_UNRESOLVED
    assert profile["is_mixed"] is True
    assert "mixed-material declaration" in profile["reason"]


@pytest.mark.parametrize("label", ["Mixed", "Hybrid NdFeB", "Composite magnet"])
def test_10_mixed_declaration_tokens_are_unresolved(label: str) -> None:
    profile = resolve_material_profile(_passport(magnet_type=label))

    assert profile["category"] == CATEGORY_MIXED_OR_UNRESOLVED
    assert profile["is_mixed"] is True


def test_11_conflicting_presence_and_material_is_unresolved() -> None:
    profile = resolve_material_profile(
        _passport(permanent_magnet_present=False, magnet_type="NdFeB", magnet_mass_g=350)
    )

    assert profile["category"] == CATEGORY_MIXED_OR_UNRESOLVED
    assert profile["is_conflicting"] is True
    assert "conflicting" in profile["reason"]


def test_12_unrecognized_classification_is_unresolved() -> None:
    profile = resolve_material_profile(_passport(magnet_type="Unobtainium"))

    assert profile["category"] == CATEGORY_MIXED_OR_UNRESOLVED
    assert profile["is_mixed"] is False
    assert "unrecognized" in profile["reason"]


def test_13_laboratory_verified_material_with_valid_evidence() -> None:
    passport = _passport(
        composition_verification_status="laboratory_verified",
        composition_provenance=_lab_provenance(),
    )

    profile = resolve_material_profile(passport)

    assert profile["category"] == CATEGORY_RARE_EARTH_CANDIDATE
    assert profile["evidence_state"] == "LABORATORY_VERIFIED"
    assert profile["laboratory_verified"] is True
    assert profile["evidence_checks"]["evidence_ref_present"] is True
    assert "not a recovery decision" in profile["reason"]


def test_14_laboratory_claim_with_missing_evidence_is_incomplete() -> None:
    passport = _passport(
        composition_verification_status="laboratory_verified",
        composition_provenance=_lab_provenance(evidence_ref=None),
    )

    profile = resolve_material_profile(passport)

    assert profile["category"] == CATEGORY_RARE_EARTH_CANDIDATE
    assert profile["laboratory_verified"] is False
    assert profile["evidence_state"] == "LAB_EVIDENCE_INCOMPLETE"
    assert "not laboratory verified" in profile["reason"]


def test_15_demo_record_with_laboratory_like_labels_is_suppressed() -> None:
    passport = copy.deepcopy(RECORDS[0])
    passport["composition_verification_status"] = "laboratory_verified"
    passport["field_provenance"]["magnet_composition"] = _lab_provenance()

    profile = resolve_material_profile(passport)

    assert profile["is_demo"] is True
    assert profile["category"] == CATEGORY_RARE_EARTH_CANDIDATE
    assert profile["evidence_state"] == "DEMO_SUPPRESSED"
    assert profile["laboratory_verified"] is False
    assert "demo" in profile["reason"].lower()


def test_16_topology_cogging_and_power_do_not_change_profile() -> None:
    baseline = resolve_material_profile(_passport(magnet_type="NdFeB"))
    altered = resolve_material_profile(
        _passport(
            magnet_type="NdFeB",
            motor_type="Induction Motor",
            cogging_observation="observed",
            power_density_w_per_kg=12345.6,
        )
    )

    assert altered == baseline


def test_17_output_shape_and_purity() -> None:
    passport = _passport()
    before = copy.deepcopy(passport)

    profile = resolve_material_profile(passport)

    assert set(profile) == set(PROFILE_KEYS)
    assert profile["category"] in CATEGORY_IDS
    assert passport == before

    profile["evidence_checks"]["status_laboratory_verified"] = "injected"
    assert passport == before

    with pytest.raises(TypeError):
        resolve_material_profile("not-a-passport")


def test_18_all_ten_demo_records_produce_profiles() -> None:
    assert len(RECORDS) == 10
    assert {record["motor_id"] for record in RECORDS} == set(EXPECTED_DEMO_CATEGORIES)

    for record in RECORDS:
        profile = resolve_material_profile(record)
        assert profile["motor_id"] == record["motor_id"]
        assert profile["category"] == EXPECTED_DEMO_CATEGORIES[record["motor_id"]]
        assert profile["is_demo"] is True
        assert profile["laboratory_verified"] is False


def test_19_databases_are_unchanged() -> None:
    assert hashlib.sha256(DB_PATH.read_bytes()).hexdigest() == EXPECTED_DB_HASH
    assert hashlib.sha256(LEGACY_PATH.read_bytes()).hexdigest() == EXPECTED_LEGACY_HASH
