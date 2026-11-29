import json
import os
import sys
from pathlib import Path

# Fields introduced by the approved 30-field master-schema migration. Their
# presence means this legacy 16-field generator must not overwrite the file.
MIGRATION_MARKERS = frozenset(
    {
        "field_provenance",
        "demo_scenario",
        "composition_verification_status",
        "power_density_w_per_kg",
        "magnet_coating",
        "last_updated",
    }
)


def _is_migrated_database(data: object) -> bool:
    """Return True when the JSON looks like the migrated master-schema data."""
    if not isinstance(data, list):
        return False
    for record in data:
        if isinstance(record, dict) and MIGRATION_MARKERS.intersection(record):
            return True
    return False


def _guard_against_migrated_database() -> None:
    """Fail closed before any filesystem modification if motors.json is migrated."""
    script_target = Path(__file__).resolve().parent / "dataset" / "passports" / "motors.json"
    cwd_target = Path.cwd() / "dataset" / "passports" / "motors.json"

    targets = [script_target]
    try:
        if cwd_target.resolve() != script_target.resolve():
            targets.append(cwd_target)
    except OSError:
        targets.append(cwd_target)

    for target in targets:
        if not target.exists():
            continue
        try:
            with target.open("r", encoding="utf-8") as file:
                data = json.load(file)
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            print(
                "REFUSING TO RUN: existing passport database could not be verified "
                f"as legacy-safe: {target} ({exc}). No files were modified.",
                file=sys.stderr,
            )
            raise SystemExit(1)

        if _is_migrated_database(data):
            print(
                "REFUSING TO RUN: the legacy generator cannot be used with the "
                "migrated passport database.\n"
                f"Migrated database detected at: {target}\n"
                "Master-schema fields such as field_provenance, demo_scenario and "
                "composition_verification_status are present. Running this "
                "16-field generator would overwrite them.\n"
                "No files were modified. Use an isolated temporary directory with "
                "dataset/passports/motors.legacy.json for legacy regeneration.",
                file=sys.stderr,
            )
            raise SystemExit(1)


_guard_against_migrated_database()

# Import qrcode only after the guard has passed, so no optional work happens
# before the safety check.
import qrcode  # noqa: E402

# Create output folders
os.makedirs("dataset/raw/qr_codes", exist_ok=True)
os.makedirs("dataset/passports", exist_ok=True)

# Sample motor passport database
motors = []

for i in range(1, 11):

    motor_id = f"MAGNETO-MTR-{i:03d}"

    motor = {
        "motor_id": motor_id,
        "manufacturer": "Magneto Industries",
        "model": f"MAG-PMSM-{i:03d}",
        "motor_type": "Permanent Magnet Synchronous Motor",
        "rated_power_kw": 5.5,
        "rated_voltage_v": 415,
        "rated_speed_rpm": 1500,
        "motor_mass_kg": 18,
        "magnet_type": "NdFeB",
        "magnet_composition": "Unverified - Demo Record",
        "magnet_mass_g": 350,
        "magnet_location": "Rotor",
        "coating": "Nickel",
        "disassembly_information": "Rotor removal required",
        "recycling_recommendation": "Direct magnet recovery assessment",
        "passport_status": "Demo Record"
    }

    motors.append(motor)

    # QR contains unique motor ID only
    qr = qrcode.QRCode(
        version=1,
        box_size=12,
        border=4
    )

    qr.add_data(motor_id)
    qr.make(fit=True)

    image = qr.make_image(
        fill_color="black",
        back_color="white"
    )

    image.save(
        f"dataset/raw/qr_codes/{motor_id}.png"
    )

# Save complete passport database
with open(
    "dataset/passports/motors.json",
    "w",
    encoding="utf-8"
) as file:

    json.dump(motors, file, indent=4)

print("SUCCESS!")
print("10 QR codes generated.")
print("10 motor passports created.")