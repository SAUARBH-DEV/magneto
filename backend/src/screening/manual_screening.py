"""Pure, conservative screening for manually supplied power and mass.

This module is deliberately independent of the passport database, the existing
``screen_passport`` engine, and the existing ``decide_pathway`` engine. It
accepts only two numeric inputs, computes a specific-power indication, and
returns screening/decision-shaped results that remain inconclusive.

Specific power is a supporting screening indicator only. It never establishes
magnet presence, composition, grade, rare-earth content, or laboratory
verification. There is no I/O, network access, threshold, or passport mutation.
"""

from __future__ import annotations

import math
from typing import Any

MANUAL_SCREENING_VERSION = "0.1.0"
MANUAL_SCREENING_STATUS = "inconclusive"
MANUAL_DECISION_VERSION = "0.1.0"

INPUT_FIELDS = ("rated_power_kw", "motor_mass_kg")
_INPUT_KEY_SET = frozenset(INPUT_FIELDS)

_INTERPRETATION = (
    "User-provided specific power is a supporting screening indicator only. "
    "It does not establish magnet presence, NdFeB or SmCo composition, magnet "
    "grade, rare-earth content, or laboratory verification."
)

_CANONICAL_FIELD_COUNT = 30

__all__ = [
    "MANUAL_DECISION_VERSION",
    "MANUAL_SCREENING_STATUS",
    "MANUAL_SCREENING_VERSION",
    "ManualScreeningInputError",
    "build_manual_screening_response",
    "calculate_specific_power_w_per_kg",
    "decide_manual_screening",
    "screen_manual_inputs",
    "validate_manual_inputs",
]


class ManualScreeningInputError(ValueError):
    """Raised when manual screening inputs are absent, malformed, or unsafe."""


def _validate_one(name: str, value: Any) -> float:
    """Return a finite float greater than zero, or raise a validation error."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ManualScreeningInputError(
            f"{name} must be a finite numeric value greater than zero."
        )
    number = float(value)
    if not math.isfinite(number) or number <= 0:
        raise ManualScreeningInputError(
            f"{name} must be a finite numeric value greater than zero."
        )
    return number


def validate_manual_inputs(data: Any) -> tuple[float, float]:
    """Validate manual inputs and return ``(rated_power_kw, motor_mass_kg)``.

    Only the two documented keys are accepted. Booleans, numeric strings,
    sentinels, ``None``, non-finite values, and non-positive values are rejected.
    """
    if not isinstance(data, dict):
        raise ManualScreeningInputError("Manual screening input must be an object.")

    keys = set(data)
    if keys != _INPUT_KEY_SET:
        if keys - _INPUT_KEY_SET:
            raise ManualScreeningInputError("Unexpected manual screening input field(s).")
        raise ManualScreeningInputError("Required manual screening input field(s) are missing.")

    return (
        _validate_one("rated_power_kw", data["rated_power_kw"]),
        _validate_one("motor_mass_kg", data["motor_mass_kg"]),
    )


def calculate_specific_power_w_per_kg(
    rated_power_kw: float, motor_mass_kg: float
) -> float:
    """Return W/kg rounded to one decimal place; mass is validated first."""
    power, mass = validate_manual_inputs(
        {"rated_power_kw": rated_power_kw, "motor_mass_kg": motor_mass_kg}
    )
    return round(power * 1000 / mass, 1)


def _input_provenance(value: float) -> dict[str, Any]:
    return {
        "origin": "user_provided",
        "verification": "unverified",
        "status": "unverified",
        "confidence": None,
        "evidence_ref": None,
        "value": value,
    }


def screen_manual_inputs(data: Any) -> dict[str, Any]:
    """Return a screening-shaped, inconclusive result for manual inputs."""
    power, mass = validate_manual_inputs(data)
    specific_power = round(power * 1000 / mass, 1)

    finding_value = {
        "rated_power_kw": power,
        "motor_mass_kg": mass,
        "specific_power_w_per_kg": specific_power,
    }
    finding = {
        "rule_id": "MANUAL_POWER_TO_MASS",
        "source_fields": ["rated_power_kw", "motor_mass_kg"],
        "value": finding_value,
        "interpretation": _INTERPRETATION,
        "evidence_tier": "user_provided",
    }

    missing_information = [
        {
            "field": "motor_id",
            "value": "UNKNOWN",
            "category": "unresolved",
            "is_missing": True,
            "reason": "No motor identifier was supplied; manual values are not a passport.",
        },
        {
            "field": "permanent_magnet_present",
            "value": "UNKNOWN",
            "category": "unresolved",
            "is_missing": True,
            "reason": "Specific power does not establish magnet presence; UNKNOWN is preserved.",
        },
        {
            "field": "magnet_type",
            "value": "UNKNOWN",
            "category": "unresolved",
            "is_missing": True,
            "reason": "Specific power does not establish magnet material; UNKNOWN is preserved.",
        },
        {
            "field": "magnet_composition",
            "value": "UNVERIFIED",
            "category": "unverified_candidate",
            "is_missing": False,
            "reason": "No composition evidence was supplied; UNVERIFIED is preserved.",
        },
        {
            "field": "composition_verification_status",
            "value": "UNKNOWN",
            "category": "unresolved",
            "is_missing": True,
            "reason": "No composition verification evidence was supplied.",
        },
    ]

    explanation = (
        f"Manual power-to-mass screening produced {specific_power} W/kg from "
        f"user-provided {power} kW and {mass} kg. Screening status is "
        f"{MANUAL_SCREENING_STATUS}; no magnet, composition, rare-earth, or "
        "laboratory-verification claim was made. No W/kg threshold was applied."
    )

    return {
        "motor_id": None,
        "screening_version": MANUAL_SCREENING_VERSION,
        "screening_status": MANUAL_SCREENING_STATUS,
        "screening_findings": [finding],
        "missing_information": missing_information,
        "evidence_quality": {
            "overall_tier": "unverified",
            "origin": "user_provided",
            "passport_status": None,
            "demo_scenario": None,
            "laboratory_verified": False,
            "evidence_ref_present": False,
            "confidence": None,
            "core_fields_present": 2,
            "core_fields_total": _CANONICAL_FIELD_COUNT,
        },
        "screening_explanation": explanation,
    }


def decide_manual_screening() -> dict[str, Any]:
    """Return the fixed conservative decision for manual-only input."""
    findings = [
        {
            "rule_id": "DEC_SCREENING_INPUT",
            "source_fields": ["screening_status", "evidence_quality"],
            "value": {
                "screening_status": MANUAL_SCREENING_STATUS,
                "overall_tier": "unverified",
                "laboratory_verified": False,
            },
            "interpretation": (
                "Decision consumed manual-only screening; no passport evidence "
                "was available."
            ),
            "evidence_tier": "unverified",
        },
        {
            "rule_id": "DEC_COMPOSITION_GATE",
            "source_fields": ["composition_verification_status"],
            "value": {
                "permitted": False,
                "screening_finding_present": False,
                "laboratory_verified": False,
            },
            "interpretation": (
                "Composition gate is closed; no composition claim is treated as fact."
            ),
            "evidence_tier": "unverified",
        },
        {
            "rule_id": "DEC_MANUAL_ONLY",
            "source_fields": ["rated_power_kw", "motor_mass_kg"],
            "value": {"specific_power_changes_outcome": False},
            "interpretation": (
                "Manual specific power is not chemistry evidence and never "
                "changes the conservative outcome."
            ),
            "evidence_tier": "user_provided",
        },
    ]

    requirements = [
        {
            "evidence_type": "motor_identification",
            "reason": "Provide a motor ID or passport to associate manual values with a real record.",
            "blocks_confirmation": True,
        },
        {
            "evidence_type": "magnet_presence_inspection",
            "reason": "Resolve permanent_magnet_present by inspection or teardown.",
            "blocks_confirmation": True,
        },
        {
            "evidence_type": "magnet_type_resolution",
            "reason": "Resolve magnet_type; do not infer it from specific power.",
            "blocks_confirmation": True,
        },
        {
            "evidence_type": "laboratory_composition_report",
            "reason": "Laboratory-confirmed composition with an evidence reference is required before any recovery route.",
            "blocks_confirmation": True,
        },
    ]

    return {
        "motor_id": None,
        "decision_version": MANUAL_DECISION_VERSION,
        "recommended_pathway": "further_inspection",
        "decision_status": "insufficient_information",
        "alternative_pathways": [],
        "decision_findings": findings,
        "required_additional_evidence": requirements,
        "decision_explanation": (
            "Manual inputs alone are insufficient. Further inspection is "
            "required; no recovery route is selected. Specific power is not "
            "composition evidence."
        ),
        "demo_data_warning": None,
    }


def build_manual_screening_response(data: Any) -> dict[str, Any]:
    """Build the complete additive response for validated manual inputs."""
    power, mass = validate_manual_inputs(data)
    specific_power = round(power * 1000 / mass, 1)
    screening = screen_manual_inputs({"rated_power_kw": power, "motor_mass_kg": mass})
    decision = decide_manual_screening()

    return {
        "subject": {"type": "manual_input", "motor_id": None},
        "calculation": {
            "specific_power_w_per_kg": specific_power,
            "formula": "round(rated_power_kw * 1000 / motor_mass_kg, 1)",
            "rounded_to_decimals": 1,
        },
        "screening": screening,
        "decision": decision,
        "provenance": {
            "rated_power_kw": _input_provenance(power),
            "motor_mass_kg": _input_provenance(mass),
            "specific_power_w_per_kg": {
                "origin": "estimated",
                "verification": "unverified",
                "status": "unverified",
                "confidence": None,
                "evidence_ref": None,
                "derived_from": ["rated_power_kw", "motor_mass_kg"],
            },
        },
    }
