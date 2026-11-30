"""Transparent, deterministic preliminary screening for motor passports.

This module is deliberately narrow. It classifies stored values, checks the
internal consistency of the power-density calculation, and reports evidence
limitations. It never infers magnet chemistry, never upgrades a composition
claim, never writes to a passport, and has no I/O or network access.

The canonical 30-field list below is copied verbatim from
``scripts/migrate_passports.py::REQUIRED_FIELDS``. Keep the copy in sync with
that migration source; tests compare the two lists explicitly.
"""

from __future__ import annotations

import copy
import math
from typing import Any

from material_profile import resolve_material_profile

SCREENING_VERSION = "0.1.0"
SCREENING_STATUS = "inconclusive"
MATERIAL_PROFILE_RULE_ID = "MATERIAL_PROFILE"

# Copied verbatim from scripts/migrate_passports.py (canonical REQUIRED_FIELDS).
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

SENTINELS = frozenset({"UNKNOWN", "UNVERIFIED", "NOT_APPLICABLE"})
_SENTINEL_CATEGORY = {
    "UNKNOWN": "unresolved",
    "UNVERIFIED": "unverified_candidate",
    "NOT_APPLICABLE": "not_applicable",
}
_EVIDENCE_TIERS = frozenset(
    {
        "laboratory_verified",
        "manufacturer_declared",
        "ocr_extracted",
        "manually_entered",
        "estimated",
        "unverified",
        "unknown",
        "not_applicable",
    }
)
_MAGNET_PATHWAY_TYPES = frozenset(
    {"PMSM", "PERMANENT MAGNET SYNCHRONOUS MOTOR", "BLDC"}
)
_INDUCTION_TYPES = frozenset({"INDUCTION"})
_COGGING_VALUES = frozenset(
    {"observed", "not_observed", "not_tested", "UNKNOWN", "UNVERIFIED"}
)

__all__ = [
    "MATERIAL_PROFILE_RULE_ID",
    "REQUIRED_FIELDS",
    "SCREENING_STATUS",
    "SCREENING_VERSION",
    "screen_passport",
]


def _sentinel_label(value: Any) -> str | None:
    """Return a stable label for a sentinel, or ``None`` for factual values."""
    if value is None:
        return "null"
    if isinstance(value, str) and value in SENTINELS:
        return value
    return None


def _is_number(value: Any) -> bool:
    """True only for finite real numbers; bool is explicitly rejected."""
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _finding(
    rule_id: str,
    source_fields: list[str],
    value: Any,
    interpretation: str,
    evidence_tier: str,
) -> dict[str, Any]:
    """Build one auditable finding with the stable rule-result shape."""
    return {
        "rule_id": rule_id,
        "source_fields": list(source_fields),
        "value": copy.deepcopy(value),
        "interpretation": interpretation,
        "evidence_tier": evidence_tier,
    }


def _add_missing(
    entries: list[dict[str, Any]],
    seen: set[str],
    field: str,
    value: Any,
    category: str,
    reason: str,
) -> None:
    """Append a missing/sentinel entry once, preserving the actual value."""
    if field in seen:
        return
    label = _sentinel_label(value)
    entries.append(
        {
            "field": field,
            "value": label if label is not None else copy.deepcopy(value),
            "category": category,
            "is_missing": category in {"absent", "null", "unresolved", "invalid_numeric"},
            "reason": reason,
        }
    )
    seen.add(field)


def _scan_completeness(passport: dict[str, Any]) -> tuple[int, list[tuple[str, Any, str]]]:
    """Return factual-field count and every sentinel-bearing required field."""
    sentinels: list[tuple[str, Any, str]] = []
    for field in REQUIRED_FIELDS:
        if field not in passport:
            sentinels.append((field, None, "absent"))
            continue
        label = _sentinel_label(passport[field])
        if label is not None:
            category = "null" if label == "null" else _SENTINEL_CATEGORY[label]
            sentinels.append((field, copy.deepcopy(passport[field]), category))
    return len(REQUIRED_FIELDS) - len(sentinels), sentinels


def _power_density_finding(
    passport: dict[str, Any],
    evidence_tier: str,
    missing: list[dict[str, Any]],
    seen: set[str],
) -> tuple[dict[str, Any], str]:
    """Check numeric consistency only; never treat the result as chemistry evidence."""
    power = passport.get("rated_power_kw")
    mass = passport.get("motor_mass_kg")
    stored = passport.get("power_density_w_per_kg")
    fields = ["rated_power_kw", "motor_mass_kg", "power_density_w_per_kg"]

    if not _is_number(power):
        _add_missing(
            missing,
            seen,
            "rated_power_kw",
            power,
            "invalid_numeric",
            "rated_power_kw is not a usable number; it was not converted to zero.",
        )
    if not _is_number(mass):
        _add_missing(
            missing,
            seen,
            "motor_mass_kg",
            mass,
            "invalid_numeric",
            "motor_mass_kg is not a usable number; it was not converted to zero.",
        )

    if not _is_number(power) or not _is_number(mass):
        value = {
            "calculated": "UNKNOWN",
            "stored": copy.deepcopy(stored),
            "consistent": False,
            "reason": "Numeric inputs are missing or sentinel-bearing.",
        }
        interpretation = (
            "Power density could not be calculated because rated_power_kw or "
            "motor_mass_kg is not a usable number; missing values were not coerced "
            "to zero. This is a numerical consistency check only and is not "
            "evidence of magnet chemistry."
        )
        return _finding("POWER_DENSITY_CONSISTENCY", fields, value, interpretation, evidence_tier), interpretation

    if mass <= 0:
        _add_missing(
            missing,
            seen,
            "motor_mass_kg",
            mass,
            "invalid_numeric",
            "motor_mass_kg must be greater than zero for power density.",
        )
        value = {
            "calculated": "UNKNOWN",
            "stored": copy.deepcopy(stored),
            "consistent": False,
            "reason": "motor_mass_kg must be greater than zero.",
        }
        interpretation = (
            "Power density could not be calculated because motor_mass_kg is not "
            "greater than zero; no division by zero was attempted. This is a "
            "numerical consistency check only and is not evidence of magnet chemistry."
        )
        return _finding("POWER_DENSITY_CONSISTENCY", fields, value, interpretation, evidence_tier), interpretation

    calculated = round(power * 1000 / mass, 1)

    if not _is_number(stored):
        label = _sentinel_label(stored)
        _add_missing(
            missing,
            seen,
            "power_density_w_per_kg",
            stored,
            "null" if label == "null" else (_SENTINEL_CATEGORY.get(label, "invalid_numeric") if label else "invalid_numeric"),
            "Stored power density is not a usable number; calculation is still reported.",
        )
        value = {
            "calculated": calculated,
            "stored": label if label is not None else copy.deepcopy(stored),
            "consistent": False,
            "reason": "Stored power density is missing or sentinel-bearing.",
        }
        interpretation = (
            f"Recomputed power density is {calculated} W/kg, but the stored value "
            "is unavailable, so consistency could not be confirmed. This is a "
            "numerical consistency check only and is not evidence of magnet chemistry."
        )
        return _finding("POWER_DENSITY_CONSISTENCY", fields, value, interpretation, evidence_tier), interpretation

    consistent = math.isclose(calculated, stored, abs_tol=0.05)
    verdict = "matches" if consistent else "does not match"
    value = {"calculated": calculated, "stored": stored, "consistent": consistent}
    interpretation = (
        f"Stored power density {stored} W/kg {verdict} the recomputed value "
        f"{calculated} W/kg from {power} kW and {mass} kg. This is a numerical "
        "consistency check only and is not evidence of magnet chemistry."
    )
    return _finding("POWER_DENSITY_CONSISTENCY", fields, value, interpretation, evidence_tier), interpretation


def _topology_finding(
    passport: dict[str, Any], evidence_tier: str
) -> tuple[dict[str, Any], str]:
    """Report topology applicability; classification is never chemistry evidence."""
    motor_type = passport.get("motor_type")
    key = motor_type.strip().upper() if isinstance(motor_type, str) else None
    if key in _MAGNET_PATHWAY_TYPES:
        category = "permanent_magnet_pathway"
        interpretation = (
            "Motor classification is consistent with a permanent-magnet pathway. "
            "Classification alone neither proves magnet presence nor identifies "
            "magnet chemistry or grade."
        )
    elif key in _INDUCTION_TYPES:
        category = "induction"
        interpretation = (
            "Induction topology. Stored magnet information is reported as recorded: "
            f"permanent_magnet_present={passport.get('permanent_magnet_present')!r}, "
            f"magnet_type={passport.get('magnet_type')!r}, "
            f"magnet_composition={passport.get('magnet_composition')!r}, "
            f"composition_verification_status={passport.get('composition_verification_status')!r}. "
            "No composition was inferred from motor type."
        )
    else:
        category = "unrecognized"
        interpretation = (
            "Motor type is unrecognized or sentinel-bearing; no applicability "
            "inference was made and no composition claim was produced."
        )

    value = {
        "motor_type": copy.deepcopy(motor_type),
        "category": category,
        "permanent_magnet_present": copy.deepcopy(passport.get("permanent_magnet_present")),
        "magnet_type": copy.deepcopy(passport.get("magnet_type")),
        "magnet_composition": copy.deepcopy(passport.get("magnet_composition")),
        "composition_verification_status": copy.deepcopy(
            passport.get("composition_verification_status")
        ),
    }
    fields = [
        "motor_type",
        "permanent_magnet_present",
        "magnet_type",
        "magnet_composition",
        "composition_verification_status",
    ]
    return _finding("TOPOLOGY_APPLICABILITY", fields, value, interpretation, evidence_tier), interpretation


def _magnet_presence_finding(
    passport: dict[str, Any], evidence_tier: str
) -> tuple[dict[str, Any], str]:
    """Preserve the three stated presence states without class-based inference."""
    value = copy.deepcopy(passport.get("permanent_magnet_present"))
    if value is True:
        interpretation = (
            "Stored permanent_magnet_present=True is preserved as stated. It was "
            "not inferred from motor_type and says nothing about chemistry."
        )
    elif value is False:
        interpretation = (
            "Stored permanent_magnet_present=False is preserved as stated. It was "
            "not inferred from motor_type and says nothing about chemistry."
        )
    else:
        interpretation = (
            "Stored permanent_magnet_present is UNKNOWN/unresolved. Missing presence "
            "was not treated as False and was not inferred from motor_type."
        )
    finding = _finding(
        "MAGNET_PRESENCE",
        ["permanent_magnet_present", "motor_type"],
        value,
        interpretation,
        evidence_tier,
    )
    return finding, interpretation


def _composition_gate(
    passport: dict[str, Any], is_demo: bool
) -> tuple[bool, bool, dict[str, Any] | None, Any, Any]:
    """Return (permitted, evidence_ref_present, provenance, origin, confidence)."""
    status = passport.get("composition_verification_status")
    provenance = passport.get("field_provenance")
    comp_prov = (
        provenance.get("magnet_composition") if isinstance(provenance, dict) else None
    )
    if not isinstance(comp_prov, dict):
        comp_prov = None

    origin = comp_prov.get("origin") if comp_prov is not None else None
    confidence = comp_prov.get("confidence") if comp_prov is not None else None
    evidence_ref = comp_prov.get("evidence_ref") if comp_prov is not None else None
    evidence_ref_present = isinstance(evidence_ref, str) and bool(evidence_ref.strip())

    gate = (
        status == "laboratory_verified"
        and origin == "laboratory_verified"
        and evidence_ref_present
    )
    permitted = gate and not is_demo
    return permitted, evidence_ref_present, comp_prov, origin, confidence


def _overall_tier(
    passport: dict[str, Any], is_demo: bool, laboratory_verified: bool
) -> str:
    status = passport.get("composition_verification_status")
    if is_demo:
        return "not_applicable" if status == "not_applicable" else "unverified"
    if laboratory_verified:
        return "laboratory_verified"
    if isinstance(status, str) and status in _EVIDENCE_TIERS:
        return status
    return "unknown"


def _material_evidence_tier(profile: dict[str, Any]) -> str:
    """Report only evidence the material profile itself actually supports."""
    if profile["laboratory_verified"]:
        return "laboratory_verified"
    state = profile["evidence_state"]
    if state == "NOT_APPLICABLE":
        return "not_applicable"
    if state == "UNKNOWN":
        return "unknown"
    return "unverified"


def _material_profile_finding(
    passport: dict[str, Any],
) -> tuple[dict[str, Any], str]:
    """Report the resolver's material scenario without claiming chemistry proof."""
    profile = resolve_material_profile(passport)
    interpretation = (
        f"Material profile: {profile['category']}. {profile['reason']} "
        "Screening reports the stored material scenario only; this is a "
        "preliminary assessment, not laboratory confirmation. Motor topology, "
        "cogging, power density, QR codes, OCR, and photographs were not used "
        "to infer chemistry."
    )
    finding = _finding(
        MATERIAL_PROFILE_RULE_ID,
        profile["source_fields"],
        profile,
        interpretation,
        _material_evidence_tier(profile),
    )
    return finding, interpretation


def screen_passport(passport: dict) -> dict:
    """Return a deterministic, additive screening result for one passport.

    The input dictionary is never mutated. Invalid inputs are rejected with
    ``TypeError`` (non-dictionary input) or ``ValueError`` (missing/empty
    ``motor_id``). The result is a new dictionary containing only the seven
    documented output keys.
    """
    if not isinstance(passport, dict):
        raise TypeError("screen_passport expects a passport dictionary.")
    if "motor_id" not in passport:
        raise ValueError("Passport is missing required field 'motor_id'.")

    motor_id = passport["motor_id"]
    if not isinstance(motor_id, str) or not motor_id.strip():
        raise ValueError("Passport 'motor_id' must be a non-empty string.")

    is_demo = (
        passport.get("data_source") == "demo_record"
        or passport.get("passport_status") == "Demo Record"
    )
    permitted, evidence_ref_present, _comp_prov, origin, confidence = _composition_gate(
        passport, is_demo
    )
    overall_tier = _overall_tier(passport, is_demo, permitted)

    missing: list[dict[str, Any]] = []
    seen: set[str] = set()
    core_present, sentinels = _scan_completeness(passport)
    for field, value, category in sentinels:
        reason = {
            "unresolved": "Value was sought but not determined (UNKNOWN).",
            "unverified_candidate": "Candidate value exists but is not confirmed (UNVERIFIED).",
            "not_applicable": "Field is not applicable to this motor (NOT_APPLICABLE).",
            "null": "No value was recorded (null).",
            "absent": "Required field is absent from the passport.",
        }[category]
        _add_missing(missing, seen, field, value, category, reason)

    findings: list[dict[str, Any]] = []

    sentinel_values = {
        field: (_sentinel_label(value) or copy.deepcopy(value))
        for field, value, _category in sentinels
    }
    findings.append(
        _finding(
            "SENTINEL_HANDLING",
            [field for field, _value, _category in sentinels],
            sentinel_values,
            "Sentinel values were classified before numeric or boolean logic. "
            "UNKNOWN was not treated as False, NOT_APPLICABLE was kept distinct "
            "from UNKNOWN, UNVERIFIED was not treated as verified, and missing "
            "numeric values were not converted to zero.",
            overall_tier,
        )
    )

    power_finding, power_text = _power_density_finding(
        passport, "estimated", missing, seen
    )
    findings.append(power_finding)

    topology_finding, topology_text = _topology_finding(passport, overall_tier)
    findings.append(topology_finding)

    presence_finding, presence_text = _magnet_presence_finding(passport, overall_tier)
    findings.append(presence_finding)

    material_finding, material_text = _material_profile_finding(passport)
    findings.append(material_finding)

    composition_value = {
        "permitted": permitted,
        "composition_verification_status": copy.deepcopy(
            passport.get("composition_verification_status")
        ),
        "provenance_origin": copy.deepcopy(origin),
        "evidence_ref_present": evidence_ref_present,
    }
    if is_demo:
        composition_text = (
            "DEMO RECORD: laboratory-verified composition claims are suppressed. "
            "The composition gate is not satisfied for demo data; composition "
            "remains unverified/unresolved and the stored status is never upgraded."
        )
    elif permitted:
        composition_text = (
            "The composition gate is satisfied: status and per-field origin are "
            "laboratory_verified and an evidence reference is present. Screening "
            "reports this but does not modify or upgrade the stored passport."
        )
    else:
        composition_text = (
            "The composition gate is not satisfied: laboratory_verified status, "
            "laboratory_verified origin, and a non-empty evidence reference must "
            "all be present. Composition remains unverified/unresolved; screening "
            "never upgrades composition status."
        )
    findings.append(
        _finding(
            "COMPOSITION_GATE",
            [
                "composition_verification_status",
                "field_provenance.magnet_composition",
                "magnet_composition",
                "magnet_grade",
            ],
            composition_value,
            composition_text,
            overall_tier,
        )
    )

    if is_demo:
        findings.append(
            _finding(
                "DEMO_LABEL",
                ["data_source", "passport_status", "demo_scenario"],
                "DEMO RECORD",
                "This result is visibly labelled DEMO RECORD. Synthetic demo "
                "values are not actual manufacturer data, not actual OCR evidence, "
                "and not laboratory evidence; no laboratory-verified claim is emitted.",
                "demo_record",
            )
        )

    cogging = passport.get("cogging_observation")
    if cogging == "observed":
        cogging_text = (
            "Cogging was observed. This is a physical observation that may support "
            "'magnets may be present' but never identifies chemistry, grade, or "
            "rare-earth content."
        )
    elif cogging == "not_observed":
        cogging_text = (
            "Cogging was not observed. This does not rule out magnets and is not "
            "evidence of any material or composition."
        )
    elif cogging == "not_tested":
        cogging_text = (
            "Cogging was not tested. No physical observation is available and no "
            "chemistry conclusion is drawn."
        )
    elif cogging in {"UNKNOWN", "UNVERIFIED"}:
        cogging_text = (
            "Cogging is unresolved or unverified; it provides no composition evidence."
        )
    else:
        cogging_text = (
            "Cogging value is unrecognized or sentinel-bearing; no chemistry "
            "conclusion is drawn."
        )
    findings.append(
        _finding(
            "COGGING_OBSERVATION",
            ["cogging_observation"],
            copy.deepcopy(cogging),
            cogging_text,
            overall_tier,
        )
    )

    completeness_value = {
        "core_fields_present": core_present,
        "core_fields_total": len(REQUIRED_FIELDS),
        "sentinel_field_count": len(sentinels),
        "unresolved_count": sum(1 for entry in missing if entry["is_missing"]),
    }
    findings.append(
        _finding(
            "COMPLETENESS",
            list(REQUIRED_FIELDS),
            completeness_value,
            "Completeness is reported from the canonical 30 required fields. "
            "UNKNOWN, UNVERIFIED, NOT_APPLICABLE, null, and absent values are "
            "distinguished; NOT_APPLICABLE is not treated the same as UNKNOWN.",
            overall_tier,
        )
    )

    findings.append(
        _finding(
            "RECYCLING_CONTEXT",
            ["recycling_recommendation", "disassembly_information"],
            {
                "recycling_recommendation": copy.deepcopy(
                    passport.get("recycling_recommendation")
                ),
                "disassembly_information": copy.deepcopy(
                    passport.get("disassembly_information")
                ),
            },
            "Recycling recommendation and disassembly information are carried as "
            "decision-support context only. They are not proof of composition.",
            overall_tier,
        )
    )

    explanation_parts = []
    if is_demo:
        explanation_parts.append(
            "DEMO RECORD — synthetic demo values; no laboratory verification."
        )
    explanation_parts.append(
        f"Motor {motor_id}: screening status {SCREENING_STATUS}; evidence tier "
        f"{overall_tier}."
    )
    explanation_parts.extend(
        [
            power_text,
            topology_text,
            presence_text,
            material_text,
            composition_text,
            cogging_text,
        ]
    )
    explanation_parts.append(
        f"Completeness is {core_present}/{len(REQUIRED_FIELDS)} factual core fields; "
        f"{len(missing)} sentinel-bearing field(s) are reported with their actual "
        "values."
    )
    explanation_parts.append(
        "Recycling and disassembly information is context only, not composition evidence."
    )

    return {
        "motor_id": motor_id,
        "screening_version": SCREENING_VERSION,
        "screening_status": SCREENING_STATUS,
        "screening_findings": findings,
        "missing_information": missing,
        "evidence_quality": {
            "overall_tier": overall_tier,
            "origin": origin if isinstance(origin, str) and origin else passport.get("data_source"),
            "passport_status": copy.deepcopy(passport.get("passport_status")),
            "demo_scenario": copy.deepcopy(passport.get("demo_scenario")),
            "laboratory_verified": permitted,
            "evidence_ref_present": evidence_ref_present,
            "confidence": copy.deepcopy(confidence),
            "core_fields_present": core_present,
            "core_fields_total": len(REQUIRED_FIELDS),
        },
        "screening_explanation": " ".join(explanation_parts),
    }
