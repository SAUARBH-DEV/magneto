"""One-time migration of the legacy 16-field demo passports.

Reads the immutable backup created before migration and writes the approved
target shape to ``dataset/passports/motors.json``. Every record is synthetic
demo data: source and per-field provenance are always ``demo_record``, and no
laboratory claim is produced.

Run from the project root with the project virtual environment.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
BACKUP = ROOT / "dataset" / "passports" / "motors.legacy.json"
TARGET = ROOT / "dataset" / "passports" / "motors.json"

REQUIRED_FIELDS: tuple[str, ...] = (
    "motor_id",
    "manufacturer",
    "model",
    "motor_type",
    "manufacturing_year",
    "serial_number",
    "rated_power_kw",
    "rated_voltage_v",
    "rated_current_a",
    "rated_speed_rpm",
    "frequency_hz",
    "motor_mass_kg",
    "permanent_magnet_present",
    "magnet_type",
    "magnet_composition",
    "magnet_mass_g",
    "magnet_location",
    "magnet_grade",
    "magnet_coating",
    "number_of_magnets",
    "composition_verification_status",
    "disassembly_information",
    "recycling_recommendation",
    "identification_method",
    "screening_status",
    "power_density_w_per_kg",
    "cogging_observation",
    "data_source",
    "passport_status",
    "last_updated",
)

DEMO_SCENARIOS: dict[str, str] = {
    "MAGNETO-MTR-001": "simulated_manufacturer_declaration",
    "MAGNETO-MTR-002": "simulated_ocr_extraction",
    "MAGNETO-MTR-003": "simulated_induction_motor",
    "MAGNETO-MTR-004": "simulated_manufacturer_declaration",
    "MAGNETO-MTR-005": "simulated_manufacturer_declaration",
    "MAGNETO-MTR-006": "simulated_ocr_extraction",
    "MAGNETO-MTR-007": "simulated_class_based_estimate",
    "MAGNETO-MTR-008": "simulated_manufacturer_declaration",
    "MAGNETO-MTR-009": "simulated_unverified_candidate",
    "MAGNETO-MTR-010": "simulated_manufacturer_declaration",
}

# Final approved 30-field matrix. The eight common fields are supplied by
# build_record(); every other required value is explicit below.
PROFILES: dict[str, dict[str, Any]] = {
    "MAGNETO-MTR-001": {
        "model": "MAG-PMSM-001",
        "motor_type": "Permanent Magnet Synchronous Motor",
        "manufacturing_year": 2021,
        "serial_number": "DEMO-SN-001",
        "rated_power_kw": 5.5,
        "rated_voltage_v": 415,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1500,
        "frequency_hz": 50,
        "motor_mass_kg": 18,
        "permanent_magnet_present": True,
        "magnet_type": "NdFeB",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": 350,
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "Nickel",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "Rotor removal required; discharge capacitors (demo).",
        "recycling_recommendation": "Direct magnet recovery assessment",
        "power_density_w_per_kg": 305.6,
    },
    "MAGNETO-MTR-002": {
        "model": "MAG-PMSM-002",
        "motor_type": "PMSM",
        "manufacturing_year": "UNKNOWN",
        "serial_number": "DEMO-SN-002",
        "rated_power_kw": 4.0,
        "rated_voltage_v": 415,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1440,
        "frequency_hz": 50,
        "motor_mass_kg": 15,
        "permanent_magnet_present": True,
        "magnet_type": "SmCo",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": 280,
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "Epoxy",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "End-bell removal to access rotor magnets (demo).",
        "recycling_recommendation": "Manual disassembly and magnet recovery",
        "power_density_w_per_kg": 266.7,
    },
    "MAGNETO-MTR-003": {
        "model": "MAG-PMSM-003",
        "motor_type": "Induction",
        "manufacturing_year": "UNKNOWN",
        "serial_number": "DEMO-SN-003",
        "rated_power_kw": 3.0,
        "rated_voltage_v": 415,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1440,
        "frequency_hz": 50,
        "motor_mass_kg": 22,
        "permanent_magnet_present": False,
        "magnet_type": "None",
        "magnet_composition": "NOT_APPLICABLE",
        "magnet_mass_g": "NOT_APPLICABLE",
        "magnet_location": "NOT_APPLICABLE",
        "magnet_grade": "NOT_APPLICABLE",
        "magnet_coating": "NOT_APPLICABLE",
        "number_of_magnets": "NOT_APPLICABLE",
        "composition_verification_status": "not_applicable",
        "disassembly_information": "Stator/bearing access; no magnet recovery (demo).",
        "recycling_recommendation": "Recycle - other",
        "power_density_w_per_kg": 136.4,
    },
    "MAGNETO-MTR-004": {
        "model": "MAG-PMSM-004",
        "motor_type": "PMSM",
        "manufacturing_year": 2020,
        "serial_number": "DEMO-SN-004",
        "rated_power_kw": 7.5,
        "rated_voltage_v": 415,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1440,
        "frequency_hz": 50,
        "motor_mass_kg": 30,
        "permanent_magnet_present": True,
        "magnet_type": "NdFeB",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": 500,
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "Ni-Cu-Ni",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "End-bell separation then rotor removal (demo).",
        "recycling_recommendation": "Manual disassembly and magnet recovery",
        "power_density_w_per_kg": 250.0,
    },
    "MAGNETO-MTR-005": {
        "model": "MAG-PMSM-005",
        "motor_type": "PMSM",
        "manufacturing_year": 2019,
        "serial_number": "DEMO-SN-005",
        "rated_power_kw": 2.2,
        "rated_voltage_v": 230,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1400,
        "frequency_hz": 50,
        "motor_mass_kg": 12,
        "permanent_magnet_present": True,
        "magnet_type": "Ferrite",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": 400,
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "None",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "Rotor removal required (demo).",
        "recycling_recommendation": "Shredding with magnet separation",
        "power_density_w_per_kg": 183.3,
    },
    "MAGNETO-MTR-006": {
        "model": "MAG-PMSM-006",
        "motor_type": "PMSM",
        "manufacturing_year": "UNKNOWN",
        "serial_number": "DEMO-SN-006",
        "rated_power_kw": 3.7,
        "rated_voltage_v": 415,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1440,
        "frequency_hz": 50,
        "motor_mass_kg": 17,
        "permanent_magnet_present": True,
        "magnet_type": "SmCo",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": 280,
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "Epoxy",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "End-bell removal to access rotor magnets (demo).",
        "recycling_recommendation": "Manual disassembly and magnet recovery",
        "power_density_w_per_kg": 217.6,
    },
    "MAGNETO-MTR-007": {
        "model": "MAG-PMSM-007",
        "motor_type": "PMSM",
        "manufacturing_year": 2018,
        "serial_number": "DEMO-SN-007",
        "rated_power_kw": 1.1,
        "rated_voltage_v": 230,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1400,
        "frequency_hz": 50,
        "motor_mass_kg": 8,
        "permanent_magnet_present": "UNKNOWN",
        "magnet_type": "UNKNOWN",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": "UNKNOWN",
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "UNKNOWN",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "Rotor removal required; count unknown (demo).",
        "recycling_recommendation": "Direct magnet recovery assessment",
        "power_density_w_per_kg": 137.5,
    },
    "MAGNETO-MTR-008": {
        "model": "MAG-PMSM-008",
        "motor_type": "PMSM",
        "manufacturing_year": 2022,
        "serial_number": "DEMO-SN-008",
        "rated_power_kw": 11,
        "rated_voltage_v": 415,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1480,
        "frequency_hz": 50,
        "motor_mass_kg": 42,
        "permanent_magnet_present": True,
        "magnet_type": "NdFeB",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": 700,
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "Nickel",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "Coupling separation then rotor removal (demo).",
        "recycling_recommendation": "Manual disassembly and magnet recovery",
        "power_density_w_per_kg": 261.9,
    },
    "MAGNETO-MTR-009": {
        "model": "MAG-PMSM-009",
        "motor_type": "PMSM",
        "manufacturing_year": "UNKNOWN",
        "serial_number": "DEMO-SN-009",
        "rated_power_kw": 5.5,
        "rated_voltage_v": 415,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1500,
        "frequency_hz": 50,
        "motor_mass_kg": 19,
        "permanent_magnet_present": "UNKNOWN",
        "magnet_type": "UNKNOWN",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": "UNKNOWN",
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "UNKNOWN",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "Rotor access required (demo).",
        "recycling_recommendation": "Direct magnet recovery assessment",
        "power_density_w_per_kg": 289.5,
    },
    "MAGNETO-MTR-010": {
        "model": "MAG-PMSM-010",
        "motor_type": "PMSM",
        "manufacturing_year": 2021,
        "serial_number": "DEMO-SN-010",
        "rated_power_kw": 0.75,
        "rated_voltage_v": 230,
        "rated_current_a": "UNKNOWN",
        "rated_speed_rpm": 1400,
        "frequency_hz": 50,
        "motor_mass_kg": 5,
        "permanent_magnet_present": True,
        "magnet_type": "AlNiCo",
        "magnet_composition": "UNVERIFIED",
        "magnet_mass_g": 90,
        "magnet_location": "Rotor",
        "magnet_grade": "UNKNOWN",
        "magnet_coating": "None",
        "number_of_magnets": "UNKNOWN",
        "composition_verification_status": "unverified",
        "disassembly_information": "Rotor removal required (demo).",
        "recycling_recommendation": "Recycle - other",
        "power_density_w_per_kg": 150.0,
    },
}


def compute_power_density(power_kw: Any, mass_kg: Any) -> float | str:
    """Return the calculated power-to-mass indicator, or UNKNOWN."""
    if isinstance(power_kw, bool) or isinstance(mass_kg, bool):
        return "UNKNOWN"
    if not isinstance(power_kw, (int, float)) or not isinstance(mass_kg, (int, float)):
        return "UNKNOWN"
    if mass_kg <= 0:
        return "UNKNOWN"
    return round(power_kw * 1000 / mass_kg, 1)


def build_provenance(record: dict[str, Any], scenario: str) -> dict[str, Any]:
    """Build per-field provenance for a fully synthetic demo record."""
    common = (
        f"Synthetic demo value; simulated pathway {scenario}; not actual "
        "manufacturer data, not actual OCR evidence, not laboratory evidence."
    )
    unresolved_fields = {
        "manufacturing_year",
        "rated_current_a",
        "magnet_composition",
        "magnet_mass_g",
        "magnet_grade",
        "magnet_coating",
        "number_of_magnets",
        "permanent_magnet_present",
    }
    provenance: dict[str, Any] = {}

    for field in REQUIRED_FIELDS:
        value = record[field]

        if field == "power_density_w_per_kg":
            if value == "UNKNOWN":
                note = common + (
                    " Calculated power-to-mass screening indicator unavailable: "
                    "synthetic demo inputs are not numerically valid; not a "
                    "laboratory measurement; not proof of rare-earth content."
                )
            else:
                note = common + (
                    " Calculated power-to-mass screening indicator from synthetic "
                    f"demo inputs ({record['rated_power_kw']} kW, "
                    f"{record['motor_mass_kg']} kg); inputs are synthetic demo "
                    "values, not declared and not measured; not proof of "
                    "rare-earth content; not a laboratory measurement."
                )
        elif value in {"UNKNOWN", "UNVERIFIED", "NOT_APPLICABLE"}:
            note = common
            if value == "UNKNOWN" and field in unresolved_fields:
                note += " Value explicitly unresolved."
            elif value == "NOT_APPLICABLE":
                note += " Field not applicable to this simulated motor."
            else:
                note += " Candidate value not confirmed."
        else:
            note = common

        verification = "unknown" if value in {"UNKNOWN", "NOT_APPLICABLE"} else "unverified"
        if field == "power_density_w_per_kg" and value == "UNKNOWN":
            verification = "unknown"

        provenance[field] = {
            "origin": "demo_record",
            "verification": verification,
            "confidence": None,
            "evidence_ref": None,
            "recorded_at": record["last_updated"],
            "notes": note,
        }

    return provenance


def build_record(motor_id: str, profile: dict[str, Any]) -> dict[str, Any]:
    """Build one complete target record from the approved matrix."""
    record: dict[str, Any] = {
        "motor_id": motor_id,
        "manufacturer": "Magneto Industries (DEMO)",
        "identification_method": "qr_opencv",
        "screening_status": "not_screened",
        "cogging_observation": "not_tested",
        "data_source": "demo_record",
        "passport_status": "Demo Record",
        "last_updated": "2026-11-26T00:00:00Z",
    }
    record.update(profile)

    computed = compute_power_density(record["rated_power_kw"], record["motor_mass_kg"])
    expected = profile["power_density_w_per_kg"]
    if computed != expected:
        raise ValueError(
            f"{motor_id}: calculated power density {computed!r} does not match "
            f"approved value {expected!r}"
        )
    record["power_density_w_per_kg"] = computed

    if set(record) != set(REQUIRED_FIELDS):
        raise ValueError(
            f"{motor_id}: required-field mismatch. "
            f"missing={sorted(set(REQUIRED_FIELDS) - set(record))}, "
            f"extra={sorted(set(record) - set(REQUIRED_FIELDS))}"
        )

    record["field_provenance"] = build_provenance(record, DEMO_SCENARIOS[motor_id])
    record["demo_scenario"] = DEMO_SCENARIOS[motor_id]
    return record


def main() -> None:
    if not BACKUP.is_file():
        raise FileNotFoundError(f"Required pre-migration backup is missing: {BACKUP}")

    legacy = json.loads(BACKUP.read_text(encoding="utf-8"))
    if not isinstance(legacy, list) or len(legacy) != 10:
        raise ValueError("Backup must contain exactly 10 records")

    ids = [record["motor_id"] for record in legacy]
    if len(set(ids)) != 10 or set(ids) != set(PROFILES):
        raise ValueError("Backup IDs do not match the approved 10 motor IDs")

    for record in legacy:
        motor_id = record["motor_id"]
        if record.get("model") != PROFILES[motor_id]["model"]:
            raise ValueError(f"{motor_id}: legacy model changed unexpectedly")

    migrated = [build_record(record["motor_id"], PROFILES[record["motor_id"]]) for record in legacy]
    TARGET.write_text(
        json.dumps(migrated, indent=4, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    print(f"Migrated {len(migrated)} records from {BACKUP.name} to {TARGET.name}.")
    print(f"Required fields per record: {len(REQUIRED_FIELDS)}.")
    print("QR payloads were not touched.")


if __name__ == "__main__":
    main()
