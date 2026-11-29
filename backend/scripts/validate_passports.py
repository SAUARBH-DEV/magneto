"""Validate the migrated passport database against the approved contract.

Checks required-key presence (not exact length), exact enum membership, exact
provenance values, sentinel handling, the power-density calculation, and that
every QR PNG still decodes to its unchanged motor_id.

Run from the project root with the project virtual environment.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = Path(__file__).resolve().parent
SRC = ROOT / "src"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

import migrate_passports as mp  # noqa: E402
from qr_scanner.qr_decoder import decode_qr  # noqa: E402

TARGET = ROOT / "dataset" / "passports" / "motors.json"
BACKUP = ROOT / "dataset" / "passports" / "motors.legacy.json"
QR_DIR = ROOT / "dataset" / "raw" / "qr_codes"

SENTINELS = {"UNKNOWN", "UNVERIFIED", "NOT_APPLICABLE"}

ALLOWED_ORIGINS = {
    "manufacturer_declared",
    "ocr_extracted",
    "manually_entered",
    "estimated",
    "laboratory_verified",
    "demo_record",
    "system_generated",
}
ALLOWED_VERIFICATIONS = {
    "verified",
    "declared",
    "extracted",
    "entered",
    "estimated",
    "unverified",
    "unknown",
}
ALLOWED_COMPOSITION_STATUSES = {
    "laboratory_verified",
    "manufacturer_declared",
    "ocr_extracted",
    "manually_entered",
    "estimated",
    "unverified",
    "unknown",
    "not_applicable",
}
ALLOWED_SCREENING_STATUSES = {
    "not_screened",
    "pending",
    "estimated",
    "measured",
    "inconclusive",
    "UNKNOWN",
}
ALLOWED_COGGING = {"observed", "not_observed", "not_tested", "UNKNOWN", "UNVERIFIED"}
ALLOWED_IDENTIFICATION = {
    "qr_opencv",
    "qr_yolo",
    "ocr_nameplate",
    "manual_entry",
    "database_lookup",
    "multi_evidence",
    "UNKNOWN",
}
ALLOWED_MOTOR_TYPES = {
    "PMSM",
    "Permanent Magnet Synchronous Motor",
    "BLDC",
    "Induction",
    "Synchronous Reluctance",
    "Brushed DC",
    "Other",
}
ALLOWED_MAGNET_TYPES = {"NdFeB", "SmCo", "AlNiCo", "Ferrite", "Other", "None"}
ALLOWED_MAGNET_LOCATIONS = {"Rotor", "Stator", "Housing", "Other"}
ALLOWED_MAGNET_COATINGS = {"Nickel", "Ni-Cu-Ni", "Epoxy", "Zinc", "None", "Other"}
ALLOWED_RECYCLING = {
    "Direct magnet recovery assessment",
    "Manual disassembly and magnet recovery",
    "Shredding with magnet separation",
    "Reuse / remanufacture",
    "Recycle - other",
}
ALLOWED_PASSPORT_STATUSES = {
    "Demo Record",
    "Draft",
    "Active",
    "Verified",
    "Archived",
    "Superseded",
    "UNKNOWN",
}
ALLOWED_DATA_SOURCES = ALLOWED_ORIGINS
ALLOWED_OPTIONAL_KEYS = {"field_provenance", "demo_scenario"}
ALLOWED_PROVENANCE_KEYS = {
    "origin",
    "verification",
    "confidence",
    "evidence_ref",
    "recorded_at",
    "notes",
}
ISO_DATETIME = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$")
MOTOR_ID_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,63}$")

ERRORS: list[str] = []
CHECK_COUNT = 0


def check(condition: bool, message: str) -> None:
    global CHECK_COUNT
    CHECK_COUNT += 1
    if not condition:
        ERRORS.append(message)


def is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def is_sentinel(value: Any) -> bool:
    return isinstance(value, str) and value in SENTINELS


def enum_or_sentinel(value: Any, allowed: set[str], label: str, where: str) -> None:
    check(
        (isinstance(value, str) and value in allowed) or is_sentinel(value),
        f"{where}: {label} has invalid value {value!r}",
    )


def non_empty_string(value: Any, label: str, where: str) -> None:
    check(
        isinstance(value, str) and bool(value.strip()),
        f"{where}: {label} must be non-empty text, got {value!r}",
    )


def check_isotime(value: Any, label: str, where: str) -> None:
    check(
        isinstance(value, str) and bool(ISO_DATETIME.match(value)),
        f"{where}: {label} is not ISO 8601, got {value!r}",
    )


def check_numeric_field(
    value: Any,
    label: str,
    where: str,
    *,
    minimum: float | None = None,
    strict_minimum: float | None = None,
) -> None:
    if is_sentinel(value):
        return
    check(is_number(value), f"{where}: {label} must be number or sentinel, got {value!r}")
    if not is_number(value):
        return
    if minimum is not None:
        check(value >= minimum, f"{where}: {label} below {minimum}: {value!r}")
    if strict_minimum is not None:
        check(value > strict_minimum, f"{where}: {label} must be > {strict_minimum}: {value!r}")


def validate_provenance(record: dict[str, Any], expected_scenario: str, where: str) -> None:
    if "field_provenance" not in record:
        return

    provenance = record["field_provenance"]
    check(isinstance(provenance, dict), f"{where}: field_provenance must be an object")
    if not isinstance(provenance, dict):
        return

    check(
        set(provenance) == set(mp.REQUIRED_FIELDS),
        f"{where}: field_provenance must cover exactly the 30 required fields; "
        f"missing={sorted(set(mp.REQUIRED_FIELDS) - set(provenance))}, "
        f"extra={sorted(set(provenance) - set(mp.REQUIRED_FIELDS))}",
    )

    for field, entry in provenance.items():
        label = f"{where}: field_provenance[{field!r}]"
        check(isinstance(entry, dict), f"{label} must be an object")
        if not isinstance(entry, dict):
            continue

        check(
            set(entry) == ALLOWED_PROVENANCE_KEYS,
            f"{label} must have exactly {sorted(ALLOWED_PROVENANCE_KEYS)}, got {sorted(entry)}",
        )

        origin = entry.get("origin")
        check(
            origin in ALLOWED_ORIGINS,
            f"{label}: origin {origin!r} outside exact §2.1 enum",
        )
        check(
            origin == "demo_record",
            f"{label}: synthetic migration requires origin 'demo_record', got {origin!r}",
        )
        check(
            origin not in {
                "manufacturer_declared",
                "ocr_extracted",
                "manually_entered",
                "estimated",
                "laboratory_verified",
            },
            f"{label}: forbidden origin {origin!r}",
        )

        verification = entry.get("verification")
        check(
            verification in ALLOWED_VERIFICATIONS,
            f"{label}: verification {verification!r} outside exact §2.2 enum",
        )
        check(
            verification in {"unverified", "unknown"},
            f"{label}: synthetic migration requires unverified/unknown, got {verification!r}",
        )
        check(verification != "verified", f"{label}: verification must never be 'verified'")

        check(entry.get("confidence") is None, f"{label}: confidence must be null")
        check(entry.get("evidence_ref") is None, f"{label}: evidence_ref must be null")
        check(
            entry.get("recorded_at") == record.get("last_updated"),
            f"{label}: recorded_at must equal last_updated",
        )

        notes = entry.get("notes")
        non_empty_string(notes, "notes", label)
        if isinstance(notes, str):
            check("Synthetic demo value" in notes, f"{label}: notes must state synthetic demo")
            check(expected_scenario in notes, f"{label}: notes must state {expected_scenario}")
            check(
                "not laboratory evidence" in notes,
                f"{label}: notes must deny laboratory evidence",
            )
            if field == "power_density_w_per_kg":
                check(
                    "power-to-mass" in notes
                    and "not a laboratory measurement" in notes
                    and "not proof of rare-earth content" in notes,
                    f"{label}: power-density note is missing required screening wording",
                )


def validate_record(record: Any, expected_id: str, legacy_model: str) -> None:
    where = expected_id
    check(isinstance(record, dict), f"{where}: record must be an object")
    if not isinstance(record, dict):
        return

    keys = set(record)
    check(
        set(mp.REQUIRED_FIELDS) <= keys,
        f"{where}: missing required fields: {sorted(set(mp.REQUIRED_FIELDS) - keys)}",
    )
    check(
        keys <= set(mp.REQUIRED_FIELDS) | ALLOWED_OPTIONAL_KEYS,
        f"{where}: unexpected keys: {sorted(keys - set(mp.REQUIRED_FIELDS) - ALLOWED_OPTIONAL_KEYS)}",
    )

    profile = mp.PROFILES[expected_id]
    expected_common = {
        "motor_id": expected_id,
        "manufacturer": "Magneto Industries (DEMO)",
        "identification_method": "qr_opencv",
        "screening_status": "not_screened",
        "cogging_observation": "not_tested",
        "data_source": "demo_record",
        "passport_status": "Demo Record",
        "last_updated": "2026-11-26T00:00:00Z",
    }
    expected_scenario = mp.DEMO_SCENARIOS[expected_id]

    # Exact approved-matrix comparison, including calculated power density.
    for field in mp.REQUIRED_FIELDS:
        expected = expected_common.get(field, profile.get(field))
        if field == "power_density_w_per_kg":
            expected = mp.compute_power_density(
                record.get("rated_power_kw"), record.get("motor_mass_kg")
            )
        check(
            record.get(field) == expected,
            f"{where}: {field} is {record.get(field)!r}, expected {expected!r}",
        )

    # Exact enum and type checks.
    motor_id = record.get("motor_id")
    check(
        isinstance(motor_id, str) and bool(MOTOR_ID_PATTERN.match(motor_id)),
        f"{where}: motor_id violates pattern, got {motor_id!r}",
    )
    check(record.get("model") == legacy_model, f"{where}: model changed from backup")
    for field in ("manufacturer", "model", "serial_number", "disassembly_information"):
        non_empty_string(record.get(field), field, where)

    enum_or_sentinel(record.get("motor_type"), ALLOWED_MOTOR_TYPES, "motor_type", where)
    manufacturing_year = record.get("manufacturing_year")
    if not is_sentinel(manufacturing_year):
        check(
            isinstance(manufacturing_year, int)
            and not isinstance(manufacturing_year, bool)
            and 1900 <= manufacturing_year <= 2027,
            f"{where}: manufacturing_year invalid: {manufacturing_year!r}",
        )

    check_numeric_field(record.get("rated_power_kw"), "rated_power_kw", where, minimum=0)
    check_numeric_field(record.get("rated_voltage_v"), "rated_voltage_v", where, strict_minimum=0)
    check_numeric_field(record.get("rated_current_a"), "rated_current_a", where, minimum=0)
    check_numeric_field(record.get("rated_speed_rpm"), "rated_speed_rpm", where, minimum=0)
    frequency = record.get("frequency_hz")
    if not is_sentinel(frequency):
        check(
            is_number(frequency) and (frequency == 0 or frequency > 0),
            f"{where}: frequency_hz invalid: {frequency!r}",
        )
    check_numeric_field(record.get("motor_mass_kg"), "motor_mass_kg", where, strict_minimum=0)
    check_numeric_field(record.get("magnet_mass_g"), "magnet_mass_g", where, minimum=0)

    presence = record.get("permanent_magnet_present")
    check(
        presence is True or presence is False or presence in (None, *SENTINELS),
        f"{where}: permanent_magnet_present must be boolean or sentinel, got {presence!r}",
    )

    magnet_type = record.get("magnet_type")
    check(
        (isinstance(magnet_type, str) and magnet_type in ALLOWED_MAGNET_TYPES)
        or is_sentinel(magnet_type),
        f"{where}: magnet_type outside exact enum, got {magnet_type!r}",
    )
    check(
        not (isinstance(magnet_type, str) and "(synthetic candidate)" in magnet_type),
        f"{where}: magnet_type must be a plain label",
    )
    enum_or_sentinel(
        record.get("magnet_composition"), set(), "magnet_composition", where
    )
    enum_or_sentinel(record.get("magnet_location"), ALLOWED_MAGNET_LOCATIONS, "magnet_location", where)
    enum_or_sentinel(record.get("magnet_grade"), set(), "magnet_grade", where)
    enum_or_sentinel(record.get("magnet_coating"), ALLOWED_MAGNET_COATINGS, "magnet_coating", where)
    enum_or_sentinel(record.get("recycling_recommendation"), ALLOWED_RECYCLING, "recycling_recommendation", where)

    count = record.get("number_of_magnets")
    if not is_sentinel(count):
        check(
            isinstance(count, int) and not isinstance(count, bool) and count >= 0,
            f"{where}: number_of_magnets invalid: {count!r}",
        )

    status = record.get("composition_verification_status")
    check(
        status in ALLOWED_COMPOSITION_STATUSES,
        f"{where}: composition_verification_status outside exact §2.3 enum: {status!r}",
    )
    check(
        status in {"unverified", "not_applicable"},
        f"{where}: forbidden composition status {status!r}",
    )
    check(
        record.get("screening_status") in ALLOWED_SCREENING_STATUSES,
        f"{where}: screening_status outside exact enum: {record.get('screening_status')!r}",
    )
    check(
        record.get("screening_status") == "not_screened",
        f"{where}: screening_status must be 'not_screened' for demos",
    )
    check(
        record.get("cogging_observation") in ALLOWED_COGGING,
        f"{where}: cogging_observation outside exact enum: {record.get('cogging_observation')!r}",
    )
    check(
        record.get("identification_method") in ALLOWED_IDENTIFICATION,
        f"{where}: identification_method outside exact enum: {record.get('identification_method')!r}",
    )
    check(
        record.get("data_source") in ALLOWED_DATA_SOURCES,
        f"{where}: data_source outside exact §2.1 enum: {record.get('data_source')!r}",
    )
    check(record.get("data_source") == "demo_record", f"{where}: data_source must be demo_record")
    check(
        record.get("passport_status") in ALLOWED_PASSPORT_STATUSES,
        f"{where}: passport_status outside exact enum: {record.get('passport_status')!r}",
    )
    check(record.get("passport_status") == "Demo Record", f"{where}: passport_status must be Demo Record")
    check_isotime(record.get("last_updated"), "last_updated", where)

    density = record.get("power_density_w_per_kg")
    if is_sentinel(density):
        check(density == "UNKNOWN", f"{where}: only UNKNOWN sentinel allowed for density")
    else:
        check(is_number(density) and density >= 0, f"{where}: invalid density {density!r}")
        check(
            density == mp.compute_power_density(record.get("rated_power_kw"), record.get("motor_mass_kg")),
            f"{where}: density is not the calculated power-to-mass indicator",
        )

    # Explicit final-state invariants.
    if expected_id in {"MAGNETO-MTR-007", "MAGNETO-MTR-009"}:
        check(
            presence == "UNKNOWN",
            f"{where}: permanent_magnet_present must be UNKNOWN for this scenario",
        )
    if expected_id == "MAGNETO-MTR-003":
        check(presence is False, f"{where}: induction demo must have permanent_magnet_present false")
        check(
            record.get("magnet_type") == "None",
            f"{where}: induction demo magnet_type must be None",
        )
        for field in (
            "magnet_composition",
            "magnet_mass_g",
            "magnet_location",
            "magnet_grade",
            "magnet_coating",
            "number_of_magnets",
        ):
            check(record.get(field) == "NOT_APPLICABLE", f"{where}: {field} must be NOT_APPLICABLE")

    blob = json.dumps(record, ensure_ascii=False)
    check("Unverified - Demo Record" not in blob, f"{where}: legacy demo label still present")
    check("laboratory_verified" not in blob, f"{where}: forbidden laboratory_verified claim")
    check("(synthetic candidate)" not in blob, f"{where}: forbidden annotation in value")

    if "demo_scenario" in record:
        scenario = record["demo_scenario"]
        check(
            scenario in set(mp.DEMO_SCENARIOS.values()),
            f"{where}: demo_scenario outside simulated vocabulary: {scenario!r}",
        )
        check(scenario == expected_scenario, f"{where}: unexpected demo_scenario {scenario!r}")

    validate_provenance(record, expected_scenario, where)


def main() -> None:
    if not TARGET.is_file() or not BACKUP.is_file():
        check(False, "target or backup passport file is missing")
        finish()
        return

    legacy = json.loads(BACKUP.read_text(encoding="utf-8"))
    migrated = json.loads(TARGET.read_text(encoding="utf-8"))

    check(isinstance(legacy, list) and len(legacy) == 10, "backup must hold 10 records")
    check(isinstance(migrated, list) and len(migrated) == 10, "target must hold 10 records")
    if not isinstance(legacy, list) or not isinstance(migrated, list):
        finish()
        return

    legacy_ids = [r.get("motor_id") for r in legacy if isinstance(r, dict)]
    target_ids = [r.get("motor_id") for r in migrated if isinstance(r, dict)]
    check(
        legacy_ids == target_ids == [f"MAGNETO-MTR-{i:03d}" for i in range(1, 11)],
        "ID order or set changed from backup",
    )

    legacy_models = {
        r["motor_id"]: r.get("model") for r in legacy if isinstance(r, dict) and "motor_id" in r
    }
    for record in migrated:
        if not isinstance(record, dict):
            continue
        motor_id = record.get("motor_id")
        if motor_id in legacy_models:
            validate_record(record, motor_id, legacy_models[motor_id])

    qr_files = sorted(QR_DIR.glob("*.png"))
    check(len(qr_files) == 10, f"expected 10 QR PNGs, found {len(qr_files)}")
    for qr_file in qr_files:
        expected_id = qr_file.stem
        result = decode_qr(qr_file)
        check(result.detected is True, f"{qr_file.name}: QR not detected")
        check(result.raw_text == expected_id, f"{qr_file.name}: payload is {result.raw_text!r}")
        check(result.motor_id == expected_id, f"{qr_file.name}: motor_id is {result.motor_id!r}")
        check(
            expected_id in mp.PROFILES,
            f"{qr_file.name}: QR ID has no approved passport record",
        )

    finish()


def finish() -> None:
    if ERRORS:
        print(f"MIGRATION VALIDATION FAILED: {len(ERRORS)} error(s) in {CHECK_COUNT} checks")
        for error in ERRORS:
            print(f" - {error}")
        raise SystemExit(1)
    print(f"MIGRATION VALIDATION PASSED: {CHECK_COUNT} checks")
    print("30 required fields present; field_provenance/demo_scenario optional and valid")
    print("All provenance origins are demo_record; no verified/laboratory claims")
    print("Power density is calculated; QR payloads are motor_id only")


if __name__ == "__main__":
    main()
