"""Standalone tests for src/passport_lookup.py.

Run with the project virtual environment:
    .\\venv\\Scripts\\python.exe test_passport_lookup.py
"""

from __future__ import annotations

import sys
from pathlib import Path

SRC_DIR = Path(__file__).resolve().parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from passport_lookup import (  # noqa: E402
    DEFAULT_PASSPORT_PATH,
    load_passports,
    lookup_passport,
    normalize_motor_id,
)


def test_default_path_resolves_to_project_database() -> None:
    assert DEFAULT_PASSPORT_PATH.name == "motors.json"
    assert DEFAULT_PASSPORT_PATH.parent.name == "passports"
    assert DEFAULT_PASSPORT_PATH.exists()


def test_database_loads_with_ten_unique_ids() -> None:
    records = load_passports()
    ids = [record["motor_id"] for record in records]

    assert len(records) == 10
    assert len(set(ids)) == 10
    assert ids[0] == "MAGNETO-MTR-001"
    assert ids[-1] == "MAGNETO-MTR-010"


def test_normalize_motor_id() -> None:
    assert normalize_motor_id("  magneto-mtr-007  ") == "MAGNETO-MTR-007"


def test_exact_lookup_preserves_stored_provenance() -> None:
    record = lookup_passport("MAGNETO-MTR-003")

    assert record is not None
    assert record["model"] == "MAG-PMSM-003"
    assert record["passport_status"] == "Demo Record"
    assert record["magnet_composition"] == "NOT_APPLICABLE"


def test_normalized_lookup() -> None:
    record = lookup_passport("  magneto-mtr-007  ")

    assert record is not None
    assert record["motor_id"] == "MAGNETO-MTR-007"


def test_lookup_magneto_mtr_001() -> None:
    record = lookup_passport("MAGNETO-MTR-001")

    assert isinstance(record, dict)
    assert record["motor_id"] == "MAGNETO-MTR-001"
    assert record["model"] == "MAG-PMSM-001"
    assert record["passport_status"] == "Demo Record"
    assert record["magnet_composition"] == "UNVERIFIED"


def test_lookup_magneto_mtr_002() -> None:
    record = lookup_passport("MAGNETO-MTR-002")

    assert isinstance(record, dict)
    assert record["motor_id"] == "MAGNETO-MTR-002"
    assert record["model"] == "MAG-PMSM-002"
    assert record["passport_status"] == "Demo Record"
    assert record["magnet_composition"] == "UNVERIFIED"


def test_unknown_lookup_returns_none() -> None:
    assert lookup_passport("MAGNETO-MTR-999") is None


def test_lookup_accepts_preloaded_records() -> None:
    records = load_passports()
    record = lookup_passport("MAGNETO-MTR-010", passports=records)

    assert record is records[-1]


if __name__ == "__main__":
    test_default_path_resolves_to_project_database()
    test_database_loads_with_ten_unique_ids()
    test_normalize_motor_id()
    test_exact_lookup_preserves_stored_provenance()
    test_normalized_lookup()
    test_lookup_magneto_mtr_001()
    test_lookup_magneto_mtr_002()
    test_unknown_lookup_returns_none()
    test_lookup_accepts_preloaded_records()

    print("All passport lookup tests passed.")
