"""Transparent, deterministic end-of-life pathway decisions for motor passports.

This module is a pure consumer of a passport and its screening result. It does
no filesystem, database, network, clock, or random access. It never mutates
either input and deep-copies every mutable value placed in its output.

Screening remains the evidence gatekeeper. This engine ranks pathways from
already-screened evidence; it never upgrades a composition claim and never
overrides a closed screening composition gate.
"""

from __future__ import annotations

import copy
import math
from typing import Any

from material_profile import (
    CATEGORY_IDS,
    CATEGORY_MIXED_OR_UNRESOLVED,
    CATEGORY_NO_PERMANENT_MAGNET,
    CATEGORY_NON_RARE_EARTH_MAGNET,
    CATEGORY_RARE_EARTH_CANDIDATE,
    CATEGORY_UNKNOWN,
    resolve_material_profile,
)

DECISION_VERSION = "0.1.0"

PATHWAY_MOTOR_REUSE = "motor_reuse_remanufacturing"
PATHWAY_DIRECT_MAGNET_RECYCLING = "direct_magnet_recycling"
PATHWAY_RARE_EARTH_RECOVERY = "rare_earth_recovery"
PATHWAY_FURTHER_INSPECTION = "further_inspection"
PATHWAY_CONVENTIONAL_RECYCLING = "conventional_motor_recycling"

STATUS_INSUFFICIENT = "insufficient_information"
STATUS_POTENTIAL = "potential_pathway"
STATUS_RECOMMENDED = "recommended_for_assessment"
STATUS_CONFIRMED = "confirmed_recovery_route"

PATHWAY_IDS = frozenset(
    {
        PATHWAY_MOTOR_REUSE,
        PATHWAY_DIRECT_MAGNET_RECYCLING,
        PATHWAY_RARE_EARTH_RECOVERY,
        PATHWAY_FURTHER_INSPECTION,
        PATHWAY_CONVENTIONAL_RECYCLING,
    }
)
STATUS_IDS = frozenset(
    {STATUS_INSUFFICIENT, STATUS_POTENTIAL, STATUS_RECOMMENDED, STATUS_CONFIRMED}
)

_OUTPUT_KEYS = (
    "motor_id",
    "decision_version",
    "recommended_pathway",
    "decision_status",
    "alternative_pathways",
    "decision_findings",
    "required_additional_evidence",
    "decision_explanation",
    "demo_data_warning",
)
_SCREENING_KEYS = (
    "motor_id",
    "screening_version",
    "screening_status",
    "screening_findings",
    "missing_information",
    "evidence_quality",
    "screening_explanation",
)
_SENTINELS = frozenset({"UNKNOWN", "UNVERIFIED", "NOT_APPLICABLE"})
_DOCUMENTED_STATUSES = frozenset(
    {
        "laboratory_verified",
        "manufacturer_declared",
        "ocr_extracted",
        "manually_entered",
        "estimated",
    }
)
_TRUSTED_ORIGINS = frozenset(
    {"laboratory_verified", "manufacturer_declared", "manually_entered"}
)
_TRUSTED_VERIFICATIONS = frozenset({"verified", "declared", "entered"})
_PROCESS_KEYS = (
    "material_quantity",
    "disassembly_feasibility",
    "process_compatibility",
    "recovery_route",
)
_CONDITION_KEYS = (
    "condition_grade",
    "insulation_test",
    "functional_test",
)
_NO_MAGNET_DETAIL_FIELDS = (
    "magnet_type",
    "magnet_composition",
    "magnet_mass_g",
    "magnet_location",
    "magnet_grade",
    "magnet_coating",
    "number_of_magnets",
)

DEMO_WARNING = (
    "DEMO RECORD — synthetic demo values; no laboratory verification. "
    "Not actual manufacturer data, not actual OCR evidence, and not "
    "laboratory evidence."
)

__all__ = [
    "DECISION_VERSION",
    "PATHWAY_IDS",
    "STATUS_IDS",
    "decide_pathway",
]


def _has_text(value: Any) -> bool:
    """True for a non-sentinel, non-empty string."""
    return isinstance(value, str) and bool(value.strip()) and value not in _SENTINELS


def _positive_number(value: Any) -> bool:
    """True only for a finite number greater than zero; bool is rejected."""
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        and value > 0
    )


def _is_sentinel(value: Any) -> bool:
    return value is None or (isinstance(value, str) and value in _SENTINELS)


def _is_absent_magnet_detail(value: Any) -> bool:
    return value is None or value == "None" or value == "NOT_APPLICABLE"


def _credible_value(value: Any) -> bool:
    return _positive_number(value) or _has_text(value)


def _finding(findings: list[dict[str, Any]], rule_id: str) -> dict[str, Any] | None:
    for finding in findings:
        if isinstance(finding, dict) and finding.get("rule_id") == rule_id:
            return finding
    return None


def _provenance(passport: dict[str, Any], field: str) -> dict[str, Any]:
    provenance = passport.get("field_provenance")
    if not isinstance(provenance, dict):
        return {}
    entry = provenance.get(field)
    return entry if isinstance(entry, dict) else {}


def _add_finding(
    findings: list[dict[str, Any]],
    rule_id: str,
    source_fields: list[str],
    value: Any,
    interpretation: str,
    evidence_tier: str,
) -> None:
    findings.append(
        {
            "rule_id": rule_id,
            "source_fields": copy.deepcopy(source_fields),
            "value": copy.deepcopy(value),
            "interpretation": interpretation,
            "evidence_tier": evidence_tier,
        }
    )


def _add_requirement(
    requirements: list[dict[str, Any]],
    seen: set[str],
    evidence_type: str,
    reason: str,
    blocks_confirmation: bool,
) -> None:
    if evidence_type in seen:
        return
    requirements.append(
        {
            "evidence_type": evidence_type,
            "reason": reason,
            "blocks_confirmation": bool(blocks_confirmation),
        }
    )
    seen.add(evidence_type)


def _add_alternative(
    alternatives: list[dict[str, Any]],
    pathway: str,
    status: str,
    reason: str,
    source_fields: list[str],
    primary_pathway: str,
) -> None:
    if pathway == primary_pathway:
        return
    if any(entry["pathway"] == pathway for entry in alternatives):
        return
    alternatives.append(
        {
            "pathway": pathway,
            "status": status,
            "reason": reason,
            "source_fields": copy.deepcopy(source_fields),
        }
    )


def _validate_inputs(passport: Any, screening_result: Any) -> None:
    if not isinstance(passport, dict):
        raise TypeError("decide_pathway expects a passport dictionary.")
    if not isinstance(screening_result, dict):
        raise TypeError("decide_pathway expects a screening-result dictionary.")

    motor_id = passport.get("motor_id")
    if not isinstance(motor_id, str) or not motor_id.strip():
        raise ValueError("Passport 'motor_id' must be a non-empty string.")

    missing_keys = [key for key in _SCREENING_KEYS if key not in screening_result]
    if missing_keys:
        raise ValueError(
            "Screening result is missing required key(s): " + ", ".join(missing_keys)
        )

    screening_id = screening_result["motor_id"]
    if not isinstance(screening_id, str) or not screening_id.strip():
        raise ValueError("Screening result 'motor_id' must be a non-empty string.")
    if screening_id != motor_id:
        raise ValueError("Screening result 'motor_id' does not match the passport.")

    findings = screening_result["screening_findings"]
    if not isinstance(findings, list) or any(
        not isinstance(item, dict) or "rule_id" not in item for item in findings
    ):
        raise ValueError("Screening 'screening_findings' must be a list of findings.")
    if not isinstance(screening_result["missing_information"], list):
        raise ValueError("Screening 'missing_information' must be a list.")
    if not isinstance(screening_result["evidence_quality"], dict):
        raise ValueError("Screening 'evidence_quality' must be a dictionary.")


def _composition_gate_state(
    passport: dict[str, Any],
    screening_result: dict[str, Any],
    is_demo: bool,
) -> dict[str, Any]:
    """Combine screening's gate with the stricter provenance checks."""
    findings = screening_result["screening_findings"]
    gate_finding = _finding(findings, "COMPOSITION_GATE")
    gate_value = gate_finding.get("value") if gate_finding else None
    gate_value = gate_value if isinstance(gate_value, dict) else {}
    screening_permitted = gate_value.get("permitted") is True

    evidence_quality = screening_result["evidence_quality"]
    screening_lab = evidence_quality.get("laboratory_verified") is True

    status = passport.get("composition_verification_status")
    comp_prov = _provenance(passport, "magnet_composition")
    origin = comp_prov.get("origin")
    verification = comp_prov.get("verification")
    evidence_ref = comp_prov.get("evidence_ref")

    status_ok = status == "laboratory_verified"
    origin_ok = origin == "laboratory_verified"
    verification_ok = verification == "verified"
    evidence_ref_ok = _has_text(evidence_ref)

    permitted = (
        gate_finding is not None
        and screening_permitted
        and screening_lab
        and status_ok
        and origin_ok
        and verification_ok
        and evidence_ref_ok
        and not is_demo
    )

    return {
        "permitted": permitted,
        "screening_finding_present": gate_finding is not None,
        "screening_permitted": screening_permitted,
        "screening_laboratory_verified": screening_lab,
        "status_ok": status_ok,
        "origin_ok": origin_ok,
        "verification_ok": verification_ok,
        "evidence_ref_present": evidence_ref_ok,
        "demo_suppressed": bool(is_demo and (screening_permitted or screening_lab)),
        "status": copy.deepcopy(status),
        "origin": copy.deepcopy(origin),
        "verification": copy.deepcopy(verification),
        "source": "screening.COMPOSITION_GATE",
    }


def _process_feasibility(passport: dict[str, Any], is_demo: bool) -> dict[str, Any]:
    """Check optional, additive process-feasibility evidence.

    The stored schema has no process-feasibility fields. Confirmation therefore
    requires an explicit in-memory evidence object with all four feasibility
    aspects and a credible evidence reference. Absence is never inferred.
    """
    evidence = passport.get("process_feasibility")
    if not isinstance(evidence, dict):
        return {
            "complete": False,
            "missing": list(_PROCESS_KEYS),
            "origin": None,
            "verification": None,
            "evidence_ref_present": False,
        }

    origin = evidence.get("origin")
    verification = evidence.get("verification")
    evidence_ref = evidence.get("evidence_ref")
    credible_source = (
        origin in _TRUSTED_ORIGINS
        and verification in _TRUSTED_VERIFICATIONS
        and _has_text(evidence_ref)
    )
    missing = [
        key for key in _PROCESS_KEYS if not _credible_value(evidence.get(key))
    ]
    complete = credible_source and not missing and not is_demo
    return {
        "complete": complete,
        "missing": missing,
        "origin": copy.deepcopy(origin),
        "verification": copy.deepcopy(verification),
        "evidence_ref_present": _has_text(evidence_ref),
    }


def _condition_assessment(passport: dict[str, Any], is_demo: bool) -> dict[str, Any]:
    """Check optional, additive motor-condition evidence for reuse decisions."""
    evidence = passport.get("condition_assessment")
    if not isinstance(evidence, dict):
        return {
            "complete": False,
            "missing": list(_CONDITION_KEYS),
            "evidence_ref_present": False,
        }

    origin = evidence.get("origin")
    verification = evidence.get("verification")
    evidence_ref = evidence.get("evidence_ref")
    credible_source = (
        origin in _TRUSTED_ORIGINS
        and verification in _TRUSTED_VERIFICATIONS
        and _has_text(evidence_ref)
    )
    missing = [key for key in _CONDITION_KEYS if not _credible_value(evidence.get(key))]
    return {
        "complete": credible_source and not missing and not is_demo,
        "missing": missing,
        "evidence_ref_present": _has_text(evidence_ref),
    }


_MATERIAL_CLASS_BY_CATEGORY = {
    CATEGORY_RARE_EARTH_CANDIDATE: "rare_earth",
    CATEGORY_NON_RARE_EARTH_MAGNET: "non_rare_earth",
    CATEGORY_NO_PERMANENT_MAGNET: "no_magnet",
    CATEGORY_UNKNOWN: "unknown",
    CATEGORY_MIXED_OR_UNRESOLVED: "mixed_or_unresolved",
}


def _material_profile_state(passport: dict[str, Any]) -> tuple[dict[str, Any], str]:
    """Return the resolver profile and its decision-internal class label."""
    profile = resolve_material_profile(passport)
    category = profile["category"]
    if category not in CATEGORY_IDS or category not in _MATERIAL_CLASS_BY_CATEGORY:
        raise ValueError("Material profile returned an unsupported category.")
    return profile, _MATERIAL_CLASS_BY_CATEGORY[category]


def _has_power_mismatch(findings: list[dict[str, Any]]) -> bool:
    """True only for a stored-vs-calculated numeric mismatch, not missing data."""
    finding = _finding(findings, "POWER_DENSITY_CONSISTENCY")
    if not finding:
        return False
    value = finding.get("value")
    if not isinstance(value, dict) or value.get("consistent") is not False:
        return False
    calculated = value.get("calculated")
    stored = value.get("stored")
    return (
        isinstance(calculated, (int, float))
        and not isinstance(calculated, bool)
        and math.isfinite(calculated)
        and isinstance(stored, (int, float))
        and not isinstance(stored, bool)
        and math.isfinite(stored)
    )


def decide_pathway(passport: dict, screening_result: dict) -> dict:
    """Return an additive, deterministic end-of-life pathway decision.

    ``passport`` and ``screening_result`` are never mutated. Invalid inputs
    raise ``TypeError`` or ``ValueError`` before any decision is produced.
    """
    _validate_inputs(passport, screening_result)

    motor_id = passport["motor_id"]
    findings_in = screening_result["screening_findings"]
    evidence_quality = screening_result["evidence_quality"]
    overall_tier = evidence_quality.get("overall_tier", "unknown")
    screening_status = screening_result.get("screening_status", "unknown")

    is_demo = (
        passport.get("data_source") == "demo_record"
        or passport.get("passport_status") == "Demo Record"
        or _finding(findings_in, "DEMO_LABEL") is not None
    )

    gate = _composition_gate_state(passport, screening_result, is_demo)
    process = _process_feasibility(passport, is_demo)
    condition = _condition_assessment(passport, is_demo)

    profile, material_class = _material_profile_state(passport)
    material_category = profile["category"]
    presence = copy.deepcopy(profile["presence"])

    topology_finding = _finding(findings_in, "TOPOLOGY_APPLICABILITY")
    topology_value = (
        topology_finding.get("value")
        if topology_finding is not None
        and isinstance(topology_finding.get("value"), dict)
        else {}
    )
    topology_category = topology_value.get("category", "unrecognized")

    magnet_type = profile["magnet_type"]
    composition_status = profile["composition_verification_status"]
    disassembly_ok = _has_text(passport.get("disassembly_information"))
    power_mismatch = _has_power_mismatch(findings_in)

    absence_documented = profile["documented_absence"]

    documented_candidate = (
        not is_demo
        and material_class in {"rare_earth", "non_rare_earth"}
        and isinstance(composition_status, str)
        and composition_status in _DOCUMENTED_STATUSES
        and _has_text(_provenance(passport, "magnet_composition").get("evidence_ref"))
    )

    findings: list[dict[str, Any]] = []
    requirements: list[dict[str, Any]] = []
    seen_requirements: set[str] = set()
    alternatives: list[dict[str, Any]] = []
    explanation_parts: list[str] = []

    if is_demo:
        _add_requirement(
            requirements,
            seen_requirements,
            "real_non_demo_passport",
            "Synthetic demo values cannot support an operational EOL decision.",
            True,
        )

    _add_finding(
        findings,
        "DEC_SCREENING_INPUT",
        ["screening_version", "screening_status", "evidence_quality"],
        {
            "screening_version": copy.deepcopy(screening_result["screening_version"]),
            "screening_status": copy.deepcopy(screening_status),
            "overall_tier": copy.deepcopy(overall_tier),
            "laboratory_verified": evidence_quality.get("laboratory_verified"),
        },
        "Decision consumed the supplied screening result. Screening supplies "
        "evidence classification only; it does not make the pathway decision.",
        "demo_record" if is_demo else str(overall_tier),
    )

    _add_finding(
        findings,
        "DEC_DEMO_CAP",
        ["data_source", "passport_status"],
        {"is_demo": is_demo, "warning": DEMO_WARNING if is_demo else None},
        (
            "DEMO RECORD cap applied: no confirmed route and no factual "
            "composition claim can be issued."
            if is_demo
            else "Record is not labelled as demo; demo cap was not applied."
        ),
        "demo_record" if is_demo else str(overall_tier),
    )

    material_profile_value = {
        **profile,
        "material_class": material_class,
        "classification_source": "material_profile.resolve_material_profile",
    }
    if profile["laboratory_verified"]:
        material_tier = "laboratory_verified"
    elif profile["evidence_state"] == "NOT_APPLICABLE":
        material_tier = "not_applicable"
    elif profile["evidence_state"] == "UNKNOWN":
        material_tier = "unknown"
    elif is_demo:
        material_tier = "demo_record"
    else:
        material_tier = str(overall_tier)
    _add_finding(
        findings,
        "DEC_MATERIAL_PROFILE",
        profile["source_fields"],
        material_profile_value,
        f"Material profile: {material_category}. {profile['reason']} "
        "Decision classification came only from the centralized resolver and "
        "explicit passport fields; topology, cogging, power density, QR, OCR, "
        "and photographs were not used to infer chemistry.",
        material_tier,
    )

    _add_finding(
        findings,
        "DEC_COMPOSITION_GATE",
        [
            "composition_verification_status",
            "field_provenance.magnet_composition",
            "screening.COMPOSITION_GATE",
        ],
        gate,
        (
            "Composition gate is open only because the screening gate is open "
            "and laboratory status, provenance origin, verification, and "
            "evidence reference all agree."
            if gate["permitted"]
            else "Composition gate is closed. Screening's closed gate was not "
            "overridden; no composition claim is treated as fact."
        ),
        "laboratory_verified" if gate["permitted"] else str(overall_tier),
    )

    _add_finding(
        findings,
        "DEC_PROCESS_FEASIBILITY",
        ["process_feasibility", "disassembly_information"],
        process,
        (
            "Process feasibility evidence is complete: material quantity, "
            "disassembly feasibility, process compatibility, and a recovery "
            "route/facility are all evidenced."
            if process["complete"]
            else "Process feasibility evidence is incomplete. Confirmation of a "
            "material recovery route requires all four feasibility aspects "
            "with a credible evidence reference."
        ),
        "laboratory_verified" if process["complete"] else str(overall_tier),
    )

    if not condition["complete"]:
        _add_finding(
            findings,
            "DEC_REUSE_GAP",
            ["condition_assessment"],
            {"complete": False, "missing": list(condition["missing"])},
            "No credible motor-condition evidence exists. Reuse or "
            "remanufacturing cannot be selected from the passport alone.",
            str(overall_tier),
        )
        _add_requirement(
            requirements,
            seen_requirements,
            "motor_condition_assessment",
            "Operating hours, insulation, bearings, functional test, and "
            "inspection evidence are needed before reuse can be recommended.",
            True,
        )

    if not disassembly_ok:
        _add_finding(
            findings,
            "DEC_DISASSEMBLY_GAP",
            ["disassembly_information"],
            {"usable": False, "value": copy.deepcopy(passport.get("disassembly_information"))},
            "Disassembly information is missing or sentinel-bearing; no "
            "disassembly feasibility is claimed.",
            str(overall_tier),
        )
        _add_requirement(
            requirements,
            seen_requirements,
            "disassembly_procedure",
            "A reviewed disassembly and safe-discharge procedure is required.",
            True,
        )

    if power_mismatch:
        _add_finding(
            findings,
            "DEC_DATA_QUALITY",
            ["rated_power_kw", "motor_mass_kg", "power_density_w_per_kg"],
            {"power_density_mismatch": True},
            "Stored and recomputed power density disagree. This data-quality "
            "issue forces further inspection; power density is never chemistry "
            "evidence.",
            str(overall_tier),
        )
        _add_requirement(
            requirements,
            seen_requirements,
            "corrected_specifications",
            "Correct rated power, mass, and derived power density before "
            "selecting an EOL route.",
            True,
        )

    if presence is False and material_category == CATEGORY_NO_PERMANENT_MAGNET:
        no_magnet_details = all(
            _is_absent_magnet_detail(passport.get(field))
            for field in _NO_MAGNET_DETAIL_FIELDS
        )
        no_magnet = (
            topology_category == "induction"
            and composition_status == "not_applicable"
            and no_magnet_details
        )
    else:
        no_magnet = False

    unknown_presence = profile["presence_unresolved"]
    unknown_type = presence is not False and (
        material_category == CATEGORY_UNKNOWN
        or magnet_type is None
        or (isinstance(magnet_type, str) and magnet_type in {"UNKNOWN", "UNVERIFIED"})
    )

    # ---- Priority-ordered pathway selection --------------------------------
    if power_mismatch:
        recommended_pathway = PATHWAY_FURTHER_INSPECTION
        decision_status = STATUS_INSUFFICIENT
        primary_reason = "Numeric specifications are inconsistent; no EOL route is selected."
        _add_finding(
            findings,
            "DEC_FORCED_INSPECTION",
            ["POWER_DENSITY_CONSISTENCY"],
            {"reason": primary_reason},
            primary_reason,
            str(overall_tier),
        )
    elif condition["complete"]:
        recommended_pathway = PATHWAY_MOTOR_REUSE
        decision_status = STATUS_RECOMMENDED
        primary_reason = (
            "Credible condition-assessment evidence supports reuse/remanufacturing "
            "assessment; confirmation still requires a documented reuse route."
        )
        _add_finding(
            findings,
            "DEC_REUSE_ASSESSMENT",
            ["condition_assessment"],
            {"complete": True},
            primary_reason,
            "laboratory_verified",
        )
    elif no_magnet:
        recommended_pathway = PATHWAY_CONVENTIONAL_RECYCLING
        decision_status = (
            STATUS_RECOMMENDED if absence_documented and not is_demo else STATUS_POTENTIAL
        )
        primary_reason = (
            "Stored induction topology, absent magnet details, and "
            "not_applicable composition indicate conventional recycling; "
            "magnet recovery is not applicable."
        )
        _add_finding(
            findings,
            "DEC_NO_MAGNET",
            ["motor_type", "permanent_magnet_present", "magnet_type", "composition_verification_status"],
            {
                "permanent_magnet_present": copy.deepcopy(presence),
                "magnet_type": copy.deepcopy(magnet_type),
                "composition_verification_status": copy.deepcopy(composition_status),
                "absence_documented": absence_documented,
            },
            primary_reason,
            "demo_record" if is_demo else str(overall_tier),
        )
        _add_requirement(
            requirements,
            seen_requirements,
            "non_demo_absence_confirmation",
            "Confirm no permanent magnets are present in a real motor before "
            "committing to conventional recycling.",
            True,
        )
    elif material_category == CATEGORY_MIXED_OR_UNRESOLVED:
        recommended_pathway = PATHWAY_FURTHER_INSPECTION
        decision_status = STATUS_INSUFFICIENT
        primary_reason = (
            "Material declaration is mixed, conflicting, or unrecognized; "
            "no specific recovery route is selected."
        )
        _add_finding(
            findings,
            "DEC_MIXED_MATERIAL",
            ["magnet_type", "magnet_composition", "permanent_magnet_present"],
            {
                "material_category": material_category,
                "is_mixed": profile["is_mixed"],
                "is_conflicting": profile["is_conflicting"],
                "reason": copy.deepcopy(profile["reason"]),
            },
            primary_reason,
            str(overall_tier),
        )
        _add_requirement(
            requirements,
            seen_requirements,
            "material_declaration_resolution",
            "Resolve magnet presence and material declaration from explicit "
            "evidence; do not infer chemistry from topology or physical cues.",
            True,
        )
    elif unknown_presence or unknown_type:
        recommended_pathway = PATHWAY_FURTHER_INSPECTION
        decision_status = STATUS_INSUFFICIENT
        primary_reason = (
            "Magnet presence or type is UNKNOWN/unresolved; UNKNOWN was not "
            "treated as False and no class-based inference was made."
        )
        _add_finding(
            findings,
            "DEC_UNKNOWN_PRESENCE",
            ["permanent_magnet_present", "magnet_type", "motor_type"],
            {
                "permanent_magnet_present": copy.deepcopy(presence),
                "magnet_type": copy.deepcopy(magnet_type),
            },
            primary_reason,
            str(overall_tier),
        )
        _add_requirement(
            requirements,
            seen_requirements,
            "magnet_presence_inspection",
            "Resolve permanent_magnet_present by teardown or documented inspection.",
            True,
        )
        if unknown_type:
            _add_requirement(
                requirements,
                seen_requirements,
                "magnet_type_resolution",
                "Resolve magnet_type; do not infer composition from PMSM/BLDC "
                "classification, power density, or cogging.",
                True,
            )
    elif gate["permitted"] and presence is True and material_class in {
        "rare_earth",
        "non_rare_earth",
    }:
        if material_class == "rare_earth":
            recommended_pathway = PATHWAY_RARE_EARTH_RECOVERY
            quantity_ok = _positive_number(passport.get("magnet_mass_g"))
            confirmation_ready = (
                quantity_ok
                and process["complete"]
                and disassembly_ok
            )
            decision_status = (
                STATUS_CONFIRMED if confirmation_ready else STATUS_RECOMMENDED
            )
            if confirmation_ready:
                primary_reason = (
                    "Laboratory-verified NdFeB/SmCo composition and complete "
                    "process-feasibility evidence support a recovery route."
                )
            else:
                primary_reason = (
                    "Composition is laboratory verified, but material quantity, "
                    "disassembly, compatibility, or recovery-route evidence is "
                    "insufficient for confirmation."
                )
                _add_requirement(
                    requirements,
                    seen_requirements,
                    "process_feasibility_evidence",
                    "Provide evidenced material quantity, disassembly feasibility, "
                    "process compatibility, and recovery route/facility.",
                    True,
                )
            _add_finding(
                findings,
                "DEC_RARE_EARTH_ROUTE",
                ["magnet_type", "magnet_mass_g", "process_feasibility"],
                {
                    "material_class": material_class,
                    "quantity_ok": quantity_ok,
                    "process_complete": process["complete"],
                    "confirmation_ready": confirmation_ready,
                },
                primary_reason,
                "laboratory_verified",
            )
        elif material_class == "non_rare_earth":
            recommended_pathway = PATHWAY_DIRECT_MAGNET_RECYCLING
            decision_status = STATUS_RECOMMENDED
            primary_reason = (
                "Laboratory-verified non-rare-earth magnet material supports a "
                "direct magnet recycling assessment. Rare-earth recovery is not "
                "applicable. Status is capped below confirmation."
            )
            _add_finding(
                findings,
                "DEC_NON_RARE_EARTH_ROUTE",
                ["magnet_type", "composition_verification_status"],
                {"material_class": material_class, "rare_earth_recovery": False},
                primary_reason,
                "laboratory_verified",
            )
            if not process["complete"]:
                _add_requirement(
                    requirements,
                    seen_requirements,
                    "process_feasibility_evidence",
                    "Provide evidenced material quantity, disassembly feasibility, "
                    "process compatibility, and recovery route/facility.",
                    True,
                )
        else:
            recommended_pathway = PATHWAY_FURTHER_INSPECTION
            decision_status = STATUS_INSUFFICIENT
            primary_reason = (
                "Composition evidence is present but magnet_type is not a "
                "recognised material class; no recovery route is selected."
            )
            _add_finding(
                findings,
                "DEC_UNRECOGNISED_MATERIAL",
                ["magnet_type"],
                {"material_class": material_class},
                primary_reason,
                str(overall_tier),
            )
    elif documented_candidate and presence is True:
        recommended_pathway = PATHWAY_DIRECT_MAGNET_RECYCLING
        decision_status = STATUS_RECOMMENDED
        primary_reason = (
            "Documented non-laboratory composition evidence with an evidence "
            "reference supports a direct magnet recycling assessment. It is not "
            "laboratory verification and cannot be confirmed."
        )
        _add_finding(
            findings,
            "DEC_DOCUMENTED_CANDIDATE",
            ["composition_verification_status", "magnet_type", "field_provenance.magnet_composition"],
            {
                "composition_verification_status": copy.deepcopy(composition_status),
                "magnet_type": copy.deepcopy(magnet_type),
                "laboratory_verified": False,
            },
            primary_reason,
            str(overall_tier),
        )
        _add_requirement(
            requirements,
            seen_requirements,
            "laboratory_composition_report",
            "Laboratory confirmation is required before any composition fact "
            "or rare-earth route can be asserted.",
            True,
        )
    elif presence is True:
        recommended_pathway = PATHWAY_FURTHER_INSPECTION
        decision_status = STATUS_INSUFFICIENT
        primary_reason = (
            "Magnet presence is stated, but composition is UNVERIFIED/unknown and "
            "the composition gate is closed. Unverified NdFeB/SmCo labels do not "
            "trigger rare-earth recovery."
        )
        _add_finding(
            findings,
            "DEC_UNVERIFIED_FALLBACK",
            ["permanent_magnet_present", "magnet_type", "composition_verification_status"],
            {
                "permanent_magnet_present": copy.deepcopy(presence),
                "magnet_type": copy.deepcopy(magnet_type),
                "composition_verification_status": copy.deepcopy(composition_status),
                "rare_earth_route_triggered": False,
            },
            primary_reason,
            str(overall_tier),
        )
        _add_requirement(
            requirements,
            seen_requirements,
            "laboratory_composition_report",
            "Laboratory-confirmed composition with an evidence reference is "
            "required before selecting a material recovery route.",
            True,
        )
    else:
        recommended_pathway = PATHWAY_FURTHER_INSPECTION
        decision_status = STATUS_INSUFFICIENT
        primary_reason = (
            "Magnet presence is False without the complete induction/no-magnet "
            "evidence pattern; further inspection is required."
        )
        _add_finding(
            findings,
            "DEC_INCOMPLETE_NO_MAGNET",
            ["permanent_magnet_present", "composition_verification_status"],
            {"permanent_magnet_present": copy.deepcopy(presence)},
            primary_reason,
            str(overall_tier),
        )

    # Demo records can never reach a confirmed status, even with synthetic
    # laboratory or process evidence in an in-memory fixture.
    if is_demo and decision_status in {STATUS_CONFIRMED, STATUS_RECOMMENDED}:
        decision_status = STATUS_POTENTIAL
        _add_finding(
            findings,
            "DEC_DEMO_STATUS_CAP",
            ["data_source", "passport_status"],
            {"capped_from": STATUS_CONFIRMED, "capped_to": STATUS_POTENTIAL},
            "Demo cap reduced the decision status; no confirmed route is issued "
            "for synthetic data.",
            "demo_record",
        )

    if not condition["complete"]:
        _add_alternative(
            alternatives,
            PATHWAY_MOTOR_REUSE,
            STATUS_POTENTIAL,
            "Reuse/remanufacturing is plausible as a waste-hierarchy option, but "
            "no credible motor-condition evidence exists.",
            ["motor_type", "condition_assessment"],
            recommended_pathway,
        )
    if (
        presence is True
        and material_class not in {"unknown", "mixed_or_unresolved"}
        and recommended_pathway != PATHWAY_DIRECT_MAGNET_RECYCLING
    ):
        _add_alternative(
            alternatives,
            PATHWAY_DIRECT_MAGNET_RECYCLING,
            STATUS_POTENTIAL,
            "Stated magnet presence supports assessment only; composition is "
            "not treated as fact.",
            ["permanent_magnet_present", "composition_verification_status"],
            recommended_pathway,
        )
    if (
        recommended_pathway == PATHWAY_RARE_EARTH_RECOVERY
        and process["complete"]
    ):
        _add_alternative(
            alternatives,
            PATHWAY_DIRECT_MAGNET_RECYCLING,
            STATUS_RECOMMENDED,
            "Generic magnet recycling remains an alternative if rare-earth "
            "separation is not economical.",
            ["magnet_type", "process_feasibility"],
            recommended_pathway,
        )
    if presence is False and recommended_pathway != PATHWAY_CONVENTIONAL_RECYCLING:
        _add_alternative(
            alternatives,
            PATHWAY_CONVENTIONAL_RECYCLING,
            STATUS_POTENTIAL,
            "Stored absence of permanent magnets suggests conventional "
            "recycling, subject to non-demo confirmation.",
            ["permanent_magnet_present", "composition_verification_status"],
            recommended_pathway,
        )
    if (
        recommended_pathway in {PATHWAY_RARE_EARTH_RECOVERY, PATHWAY_DIRECT_MAGNET_RECYCLING}
        and decision_status != STATUS_CONFIRMED
    ):
        _add_alternative(
            alternatives,
            PATHWAY_FURTHER_INSPECTION,
            STATUS_POTENTIAL,
            "Further inspection remains available while recovery evidence is "
            "incomplete.",
            ["DEC_PROCESS_FEASIBILITY"],
            recommended_pathway,
        )

    if is_demo:
        explanation_parts.append(DEMO_WARNING)
    explanation_parts.append(
        f"Motor {motor_id}: recommended pathway {recommended_pathway}; decision "
        f"status {decision_status}. {primary_reason}"
    )
    explanation_parts.append(
        f"Material profile: {material_category}. {profile['reason']} "
        "Classification came from explicit passport fields through the "
        "centralized resolver only."
    )
    if gate["permitted"]:
        explanation_parts.append(
            "The composition gate is open because screening and provenance agree; "
            "no screening gate was overridden."
        )
    else:
        explanation_parts.append(
            "The composition gate is closed; no composition claim is treated as "
            "fact."
        )
    if process["complete"]:
        explanation_parts.append(
            "Process feasibility is evidenced for quantity, disassembly, "
            "compatibility, and recovery route/facility."
        )
    else:
        explanation_parts.append(
            "Process feasibility is incomplete; confirmation is withheld."
        )
    explanation_parts.append(
        f"Screening status is {screening_status} with evidence tier "
        f"{overall_tier}. Power density and cogging were not used as chemistry "
        "evidence."
    )

    if recommended_pathway not in PATHWAY_IDS or decision_status not in STATUS_IDS:
        raise ValueError("Internal decision vocabulary violation.")

    return {
        "motor_id": motor_id,
        "decision_version": DECISION_VERSION,
        "recommended_pathway": recommended_pathway,
        "decision_status": decision_status,
        "alternative_pathways": alternatives,
        "decision_findings": findings,
        "required_additional_evidence": requirements,
        "decision_explanation": " ".join(explanation_parts),
        "demo_data_warning": DEMO_WARNING if is_demo else None,
    }
