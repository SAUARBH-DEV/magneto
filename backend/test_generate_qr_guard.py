"""Focused pytest checks for the generate_qr.py safety guard.

The generator is copied into pytest's temporary directory before it is run, so
these tests never execute the project copy against the real passport database.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

PROJECT_GENERATOR = Path(__file__).resolve().parent / "generate_qr.py"


def _snapshot(root: Path) -> set[str]:
    """Return every file and directory under root as a relative-path set."""
    return {str(path.relative_to(root)) for path in root.rglob("*")}


def _run_generator(script: Path, cwd: Path) -> subprocess.CompletedProcess[str]:
    """Run a copied generator in an isolated working directory."""
    env = os.environ.copy()
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    return subprocess.run(
        [sys.executable, str(script)],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
    )


def test_guard_refuses_migrated_database_without_writes(tmp_path: Path) -> None:
    script = tmp_path / "generate_qr.py"
    shutil.copy2(PROJECT_GENERATOR, script)

    database = tmp_path / "dataset" / "passports" / "motors.json"
    database.parent.mkdir(parents=True)
    migrated_record = {
        "motor_id": "MAGNETO-MTR-001",
        "magnet_composition": "UNVERIFIED",
        "data_source": "demo_record",
        "composition_verification_status": "unverified",
        "field_provenance": {
            "magnet_composition": {"origin": "demo_record"},
        },
        "demo_scenario": "simulated_manufacturer_declaration",
    }
    original_bytes = json.dumps([migrated_record], indent=4).encode("utf-8")
    database.write_bytes(original_bytes)

    before = _snapshot(tmp_path)

    result = _run_generator(script, tmp_path)
    output = result.stdout + result.stderr

    assert result.returncode != 0, output
    assert "REFUSING TO RUN" in output
    assert "legacy generator cannot be used" in output
    assert "Migrated database detected" in output
    assert "No files were modified" in output

    assert database.read_bytes() == original_bytes
    assert not (tmp_path / "dataset" / "raw" / "qr_codes").exists()
    assert _snapshot(tmp_path) == before


def test_legacy_generator_still_works_in_isolated_temp_dir(tmp_path: Path) -> None:
    script = tmp_path / "generate_qr.py"
    shutil.copy2(PROJECT_GENERATOR, script)

    result = _run_generator(script, tmp_path)
    output = result.stdout + result.stderr

    assert result.returncode == 0, output
    assert "SUCCESS!" in output
    assert "10 QR codes generated." in output

    qr_files = sorted((tmp_path / "dataset" / "raw" / "qr_codes").glob("*.png"))
    assert [path.stem for path in qr_files] == [
        f"MAGNETO-MTR-{number:03d}" for number in range(1, 11)
    ]

    records = json.loads(
        (tmp_path / "dataset" / "passports" / "motors.json").read_text(encoding="utf-8")
    )
    assert len(records) == 10
    assert set(records[0]) == {
        "motor_id",
        "manufacturer",
        "model",
        "motor_type",
        "rated_power_kw",
        "rated_voltage_v",
        "rated_speed_rpm",
        "motor_mass_kg",
        "magnet_type",
        "magnet_composition",
        "magnet_mass_g",
        "magnet_location",
        "coating",
        "disassembly_information",
        "recycling_recommendation",
        "passport_status",
    }
