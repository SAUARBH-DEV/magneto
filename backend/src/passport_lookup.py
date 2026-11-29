"""Read-only lookup of motor digital passports from the local JSON database.

This module does not infer, verify, or upgrade magnet composition claims.
It returns records exactly as stored, including their provenance/status fields.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

DEFAULT_PASSPORT_PATH = (
    Path(__file__).resolve().parents[1] / "dataset" / "passports" / "motors.json"
)

Passport = dict[str, Any]

__all__ = [
    "DEFAULT_PASSPORT_PATH",
    "Passport",
    "load_passports",
    "lookup_passport",
    "normalize_motor_id",
]


def load_passports(path: str | Path = DEFAULT_PASSPORT_PATH) -> list[Passport]:
    """Load passport records from a JSON file.

    Args:
        path: Path to the passport JSON database. Defaults to the project's
            ``dataset/passports/motors.json`` resolved relative to this file.

    Returns:
        A list of passport records in file order.

    Raises:
        FileNotFoundError: If the database file does not exist.
        json.JSONDecodeError: If the file is not valid JSON.
        ValueError: If the JSON root is not a list of objects.
    """
    passport_path = Path(path)

    with passport_path.open("r", encoding="utf-8") as file:
        data = json.load(file)

    if not isinstance(data, list) or not all(isinstance(item, dict) for item in data):
        raise ValueError("Passport database must be a JSON list of objects.")

    return data


def normalize_motor_id(motor_id: str) -> str:
    """Normalize a motor identifier for lookup.

    Stored demo IDs are uppercase, but trimming whitespace and uppercasing
    input makes QR/OCR-derived values more forgiving without modifying records.
    """
    return str(motor_id).strip().upper()


def lookup_passport(
    motor_id: str,
    passports: list[Passport] | None = None,
    path: str | Path = DEFAULT_PASSPORT_PATH,
) -> Passport | None:
    """Find a passport by ``motor_id``.

    Args:
        motor_id: Identifier to look up.
        passports: Optional preloaded records; avoids re-reading the JSON file.
        path: Database path used only when ``passports`` is ``None``.

    Returns:
        The matching record as stored, or ``None`` if no record matches.
        No composition, verification, or confidence claim is inferred here.
    """
    target = normalize_motor_id(motor_id)
    records = load_passports(path) if passports is None else passports

    for record in records:
        stored_id = record.get("motor_id")
        if stored_id is not None and normalize_motor_id(stored_id) == target:
            return record

    return None
