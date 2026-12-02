"""Pure, deterministic Task 9.2D recommendation engine.

This module is a consumer of existing passport, screening, and decision
results. It performs no I/O, has no network or clock access, never mutates its
inputs, and does not repeat screening or decision calculations. It only builds
the additive recommendation response defined by the frozen Task 9.2D contract.

The centralized material-profile resolver is the only material classifier used
here. Its category drives test applicability, pathway eligibility, verification
requirements, and next-action priority without changing the frozen output
vocabularies.

Scientific boundaries are intentional:

* topology, cogging, declared/OCR/manual values, and specific power never
  establish magnet chemistry;
* sample accessibility is never inferred from ``disassembly_information``;
* demo values never prove presence, absence, composition, or operational
  readiness; and
* condition assessment and process feasibility objects are never invented or
  emitted.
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

OUTPUT_KEYS: tuple[str, ...] = (
    "motor_id",
    "scenario",
    "motor_assessment",
    "sample_accessibility",
    "recommended_tests",
    "recovery_pathways",
    "recommended_next_action",
    "verification_requirements",
)

TEST_IDS: tuple[str, ...] = (
    "VISUAL_INSPECTION",
    "COGGING_TEST",
    "SPECIFIC_POWER_SCREENING",
    "XRF_MATERIAL_ANALYSIS",
    "XRD_PHASE_ANALYSIS",
)

PATHWAY_IDS: tuple[str, ...] = (
    "motor_reuse_remanufacturing",
    "direct_magnet_recycling",
    "rare_earth_recovery",
    "further_inspection",
    "conventional_motor_recycling",
)

ACTION_IDS: tuple[str, ...] = (
    "CORRECT_SPECIFICATIONS",
    "CONFIRM_NON_DEMO_RECORD",
    "RESOLVE_MAGNET_PRESENCE",
    "RESOLVE_MAGNET_TYPE",
    "RUN_COGGING_TEST",
    "OBTAIN_LABORATORY_COMPOSITION_REPORT",
    "ASSESS_PROCESS_FEASIBILITY",
    "DOCUMENT_REUSE_CONDITION",
    "CONFIRM_NO_MAGNETS",
    "VISUAL_INSPECTION",
    "PROCEED_WITH_CONFIRMED_ROUTE",
)

TEST_STATUSES = frozenset(
    {"recommended", "conditional", "blocked", "not_needed", "not_applicable"}
)
PATHWAY_STATUSES = frozenset(
    {"recommended", "conditional", "blocked", "not_selected", "not_applicable"}
)
CONFIRMATION_STATUSES = frozenset(
    {
        "not_confirmed",
        "recommended_for_assessment",
        "confirmed_recovery_route",
        "not_applicable",
    }
)
SAMPLE_STATUSES = frozenset(
    {
        "unknown",
        "accessible_exposed_magnet_surface",
        "extracted_sample_available",
        "no_sample_access",
    }
)
SAMPLE_BASES = frozenset({"not_provided", "explicit_evidence"})

_SCREENING_KEYS: tuple[str, ...] = (
    "motor_id",
    "screening_findings",
    "missing_information",
    "evidence_quality",
)
_DECISION_KEYS: tuple[str, ...] = (
    "motor_id",
    "recommended_pathway",
    "decision_status",
    "alternative_pathways",
    "decision_findings",
    "required_additional_evidence",
    "decision_explanation",
    "demo_data_warning",
)
_UNRESOLVED_PRESENCE = frozenset({"UNKNOWN", "UNVERIFIED"})

_MATERIAL_CLASS_BY_CATEGORY = {
    CATEGORY_RARE_EARTH_CANDIDATE: "rare_earth",
    CATEGORY_NON_RARE_EARTH_MAGNET: "non_rare_earth",
    CATEGORY_NO_PERMANENT_MAGNET: "no_magnet",
    CATEGORY_UNKNOWN: "unknown",
    CATEGORY_MIXED_OR_UNRESOLVED: "mixed_or_unresolved",
}

_DEFAULT_SAMPLE_ACCESS = {
    "status": "unknown",
    "basis": "not_provided",
    "evidence_ref_present": False,
    "explanation": (
        "No explicit sample-access evidence was supplied; disassembly "
        "information was not used to infer access."
    ),
}

_DEMO_WARNING = (
    "DEMO RECORD — synthetic demo values; no laboratory verification. "
    "Not actual manufacturer data, not actual OCR evidence, and not "
    "laboratory evidence."
)

_TEST_NAMES = {
    "VISUAL_INSPECTION": "Visual inspection",
    "COGGING_TEST": "Cogging test",
    "SPECIFIC_POWER_SCREENING": "Specific-power screening",
    "XRF_MATERIAL_ANALYSIS": "XRF material analysis",
    "XRD_PHASE_ANALYSIS": "XRD phase analysis",
}
_TEST_CATEGORIES = {
    "VISUAL_INSPECTION": "screening",
    "COGGING_TEST": "screening",
    "SPECIFIC_POWER_SCREENING": "screening",
    "XRF_MATERIAL_ANALYSIS": "material_verification",
    "XRD_PHASE_ANALYSIS": "material_verification",
}
_TEST_CAN_ESTABLISH = {
    "VISUAL_INSPECTION": ["Exterior condition", "Visible labels", "Access observations"],
    "COGGING_TEST": ["Physical indication that magnets may be present"],
    "SPECIFIC_POWER_SCREENING": ["Numerical consistency"],
    "XRF_MATERIAL_ANALYSIS": ["Elemental composition of the sampled or exposed area"],
    "XRD_PHASE_ANALYSIS": ["Crystalline phase of the analyzed sample"],
}
_TEST_LIMITATIONS = {
    "VISUAL_INSPECTION": [
        "Cannot establish internal magnet chemistry",
        "Cannot identify NdFeB or SmCo",
        "Cannot replace laboratory verification",
    ],
    "COGGING_TEST": [
        "Cannot identify NdFeB or SmCo",
        "Cannot establish grade or rare-earth content",
        "Not observing cogging does not prove absence",
    ],
    "SPECIFIC_POWER_SCREENING": [
        "Cannot prove magnet presence",
        "Cannot prove composition",
        "No W/kg threshold is applied",
    ],
    "XRF_MATERIAL_ANALYSIS": [
        "Cannot analyze sealed internal magnets from an exterior scan",
        "Light-element determination may be weak",
        "Coatings and geometry can affect results",
        "Exterior analysis cannot prove sealed internal magnet chemistry",
    ],
    "XRD_PHASE_ANALYSIS": [
        "Generally sample-based",
        "Not non-destructive testing of a sealed motor",
        "One sample may not represent the whole motor",
        "Grade claims require validated correlation",
    ],
}

_PATHWAY_NAMES = {
    "motor_reuse_remanufacturing": "Motor reuse or remanufacturing",
    "direct_magnet_recycling": "Direct magnet recycling",
    "rare_earth_recovery": "Rare-earth material recovery",
    "further_inspection": "Further inspection",
    "conventional_motor_recycling": "Conventional motor recycling",
}

_ACTION_CONTENT = {
    "CORRECT_SPECIFICATIONS": (
        "Correct motor specifications",
        "Correct the power, mass, and stored specific-power values before "
        "using this assessment for an end-of-life route.",
    ),
    "CONFIRM_NON_DEMO_RECORD": (
        "Confirm a real non-demo motor record",
        "Illustrative demo values cannot support an operational end-of-life "
        "decision. Use a real passport before collecting decision evidence.",
    ),
    "RESOLVE_MAGNET_PRESENCE": (
        "Resolve magnet presence",
        "UNKNOWN, UNVERIFIED, or null presence must be resolved by documented "
        "inspection or teardown; it must not be treated as false.",
    ),
    "RESOLVE_MAGNET_TYPE": (
        "Resolve magnet type",
        "Resolve the magnet type from evidence; do not infer it from motor "
        "class, cogging, or specific power. For mixed or conflicting "
        "declarations, inspect heterogeneity and define a representative "
        "sampling and separation strategy.",
    ),
    "RUN_COGGING_TEST": (
        "Run a cogging test",
        "A low-cost cogging observation may indicate that magnets could be "
        "present, but it cannot identify chemistry or prove absence.",
    ),
    "OBTAIN_LABORATORY_COMPOSITION_REPORT": (
        "Obtain a laboratory composition report",
        "For an NdFeB/SmCo rare-earth candidate, obtain laboratory composition "
        "verification with provenance and an evidence reference before a "
        "recovery route can be confirmed. XRF/XRD or ICP-OES/ICP-MS may be "
        "appropriate depending on sample access and analytical purpose; none "
        "is automatically required for every motor.",
    ),
    "ASSESS_PROCESS_FEASIBILITY": (
        "Assess process feasibility",
        "Document material quantity, disassembly feasibility, process "
        "compatibility, and a recovery route/facility before treating this "
        "as a confirmed route.",
    ),
    "DOCUMENT_REUSE_CONDITION": (
        "Document motor condition",
        "Condition, insulation, and functional-test evidence are needed "
        "before reuse or remanufacturing can be recommended.",
    ),
    "CONFIRM_NO_MAGNETS": (
        "Confirm no permanent magnets on a real motor",
        "Confirm the absence of permanent magnets on a real motor before "
        "treating conventional recycling as operational evidence.",
    ),
    "VISUAL_INSPECTION": (
        "Perform visual inspection",
        "Collect reviewed exterior identity, label, and access observations "
        "as the next non-invasive evidence step. For a documented no-magnet "
        "motor, also confirm construction consistency before conventional "
        "recycling assessment.",
    ),
    "PROCEED_WITH_CONFIRMED_ROUTE": (
        "Proceed with confirmed recovery route",
        "The existing decision output and all composition and process-feasibility "
        "gates support proceeding with the confirmed route.",
    ),
}

__all__ = [
    "ACTION_IDS",
    "CONFIRMATION_STATUSES",
    "OUTPUT_KEYS",
    "PATHWAY_IDS",
    "PATHWAY_STATUSES",
    "SAMPLE_BASES",
    "SAMPLE_STATUSES",
    "TEST_IDS",
    "TEST_STATUSES",
    "recommend",
    "validate_sample_accessibility",
]


def _finding(findings: Any, rule_id: str) -> dict[str, Any] | None:
    if not isinstance(findings, list):
        return None
    for entry in findings:
        if isinstance(entry, dict) and entry.get("rule_id") == rule_id:
            return entry
    return None


def _is_number(value: Any) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _has_text(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _string_or_none(value: Any) -> str | None:
    return copy.deepcopy(value) if isinstance(value, str) else None


def _motor_id(source: dict[str, Any], label: str) -> str:
    value = source.get("motor_id")
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{label} 'motor_id' must be a non-empty string.")
    return value


def _validate_inputs(passport: Any, screening_result: Any, decision_result: Any) -> None:
    if not isinstance(passport, dict):
        raise TypeError("recommend expects a passport dictionary.")
    if not isinstance(screening_result, dict):
        raise TypeError("recommend expects a screening-result dictionary.")
    if not isinstance(decision_result, dict):
        raise TypeError("recommend expects a decision-result dictionary.")

    passport_id = _motor_id(passport, "Passport")
    screening_id = _motor_id(screening_result, "Screening result")
    decision_id = _motor_id(decision_result, "Decision result")

    if screening_id != passport_id:
        raise ValueError("Screening result 'motor_id' does not match the passport.")
    if decision_id != passport_id:
        raise ValueError("Decision result 'motor_id' does not match the passport.")

    missing_screening = [key for key in _SCREENING_KEYS if key not in screening_result]
    if missing_screening:
        raise ValueError(
            "Screening result is missing required key(s): "
            + ", ".join(missing_screening)
        )
    if not isinstance(screening_result["screening_findings"], list):
        raise ValueError("Screening 'screening_findings' must be a list.")
    if not isinstance(screening_result["evidence_quality"], dict):
        raise ValueError("Screening 'evidence_quality' must be a dictionary.")

    missing_decision = [key for key in _DECISION_KEYS if key not in decision_result]
    if missing_decision:
        raise ValueError(
            "Decision result is missing required key(s): " + ", ".join(missing_decision)
        )
    if decision_result["recommended_pathway"] not in PATHWAY_IDS:
        raise ValueError("Decision result has an unknown 'recommended_pathway'.")
    if decision_result["decision_status"] not in {
        "insufficient_information",
        "potential_pathway",
        "recommended_for_assessment",
        "confirmed_recovery_route",
    }:
        raise ValueError("Decision result has an unknown 'decision_status'.")
    if not isinstance(decision_result["decision_findings"], list):
        raise ValueError("Decision 'decision_findings' must be a list.")
    if not isinstance(decision_result["required_additional_evidence"], list):
        raise ValueError("Decision 'required_additional_evidence' must be a list.")


def validate_sample_accessibility(data: Any) -> dict[str, Any]:
    """Validate an explicit sample-accessibility evidence object.

    ``None`` returns the contract default. Explicit objects must follow the
    Task 9.2D valid combinations. This helper never reads
    ``disassembly_information`` or any other passport field.
    """
    if data is None:
        return copy.deepcopy(_DEFAULT_SAMPLE_ACCESS)
    if not isinstance(data, dict):
        raise TypeError("sample accessibility must be an object.")

    status = data.get("status")
    basis = data.get("basis")
    evidence_ref_present = data.get("evidence_ref_present")
    explanation = data.get("explanation", _DEFAULT_SAMPLE_ACCESS["explanation"])

    if status not in SAMPLE_STATUSES:
        raise ValueError("sample accessibility has an invalid status.")
    if basis not in SAMPLE_BASES:
        raise ValueError("sample accessibility has an invalid basis.")
    if not isinstance(evidence_ref_present, bool):
        raise ValueError("sample accessibility 'evidence_ref_present' must be boolean.")
    if not isinstance(explanation, str):
        raise ValueError("sample accessibility 'explanation' must be a string.")

    if status == "unknown":
        if basis != "not_provided" or evidence_ref_present:
            raise ValueError(
                "status 'unknown' requires basis 'not_provided' and no evidence reference."
            )
    elif basis != "explicit_evidence" or not evidence_ref_present:
        raise ValueError(
            "documented sample accessibility requires explicit evidence and a "
            "supporting evidence reference."
        )

    if "evidence_ref" in data and status != "unknown":
        if not _has_text(data.get("evidence_ref")):
            raise ValueError(
                "documented sample accessibility requires a non-empty evidence reference."
            )

    return {
        "status": status,
        "basis": basis,
        "evidence_ref_present": evidence_ref_present,
        "explanation": explanation,
    }


def _get_sample_accessibility(passport: dict[str, Any]) -> dict[str, Any]:
    """Return explicit evidence only; never infer access from disassembly text."""
    evidence = passport.get("sample_accessibility")
    if evidence is None:
        return copy.deepcopy(_DEFAULT_SAMPLE_ACCESS)
    return validate_sample_accessibility(evidence)


def _specific_power(
    passport: dict[str, Any], screening_result: dict[str, Any]
) -> tuple[dict[str, Any], str]:
    finding = _finding(
        screening_result["screening_findings"], "POWER_DENSITY_CONSISTENCY"
    )
    value = finding.get("value") if finding else None
    value = value if isinstance(value, dict) else {}

    stored = copy.deepcopy(value.get("stored", passport.get("power_density_w_per_kg")))
    calculated = copy.deepcopy(value.get("calculated"))
    if "calculated" not in value:
        calculated = "UNKNOWN"

    numeric_pair = _is_number(stored) and _is_number(calculated)
    if numeric_pair and value.get("consistent") is True:
        status = "consistent"
        consistent: bool | None = True
    elif numeric_pair and value.get("consistent") is False:
        status = "inconsistent"
        consistent = False
    else:
        status = "unavailable"
        consistent = None
        if calculated is None:
            calculated = "UNKNOWN"

    return {
        "stored_w_per_kg": stored,
        "calculated_w_per_kg": calculated,
        "calculation_status": status,
        "consistent": consistent,
    }, status


def _is_unresolved_presence(presence: Any) -> bool:
    return presence is None or (
        isinstance(presence, str) and presence in _UNRESOLVED_PRESENCE
    )


def _is_other_unresolved_presence(presence: Any) -> bool:
    return (
        not isinstance(presence, bool)
        and presence is not None
        and not (isinstance(presence, str) and presence in _UNRESOLVED_PRESENCE)
    )


def _state(
    passport: dict[str, Any],
    screening_result: dict[str, Any],
    decision_result: dict[str, Any],
    sample_accessibility: dict[str, Any],
    specific_power: dict[str, Any],
    power_status: str,
) -> dict[str, Any]:
    findings = screening_result["screening_findings"]
    decision_findings = decision_result["decision_findings"]
    evidence_quality = screening_result["evidence_quality"]

    material_profile = resolve_material_profile(passport)
    material_category = material_profile["category"]
    if material_category not in CATEGORY_IDS:
        raise ValueError("Material profile returned an unsupported category.")
    material_class = _MATERIAL_CLASS_BY_CATEGORY[material_category]

    is_demo = (
        passport.get("data_source") == "demo_record"
        or passport.get("passport_status") == "Demo Record"
        or _finding(findings, "DEMO_LABEL") is not None
        or _has_text(decision_result.get("demo_data_warning"))
    )
    is_synthetic_showcase = is_demo and passport.get("synthetic_showcase") is True

    presence_finding = _finding(findings, "MAGNET_PRESENCE")
    presence = (
        copy.deepcopy(presence_finding.get("value"))
        if presence_finding is not None
        else copy.deepcopy(passport.get("permanent_magnet_present"))
    )
    topology_finding = _finding(findings, "TOPOLOGY_APPLICABILITY")
    topology_value = (
        topology_finding.get("value")
        if topology_finding is not None
        and isinstance(topology_finding.get("value"), dict)
        else {}
    )
    topology_category = topology_value.get("category", "unrecognized")

    gate_finding = _finding(decision_findings, "DEC_COMPOSITION_GATE")
    gate_value = gate_finding.get("value") if gate_finding else None
    gate_value = gate_value if isinstance(gate_value, dict) else {}
    composition_open = (
        gate_value.get("permitted") is True
        and material_profile["laboratory_verified"] is True
        and not is_demo
        and material_class in {"rare_earth", "non_rare_earth"}
    )

    process_finding = _finding(decision_findings, "DEC_PROCESS_FEASIBILITY")
    process_value = process_finding.get("value") if process_finding else None
    process_value = process_value if isinstance(process_value, dict) else {}
    process_complete = process_value.get("complete") is True and not is_demo

    condition_complete = _finding(decision_findings, "DEC_REUSE_GAP") is None
    documented_candidate = (
        _finding(decision_findings, "DEC_DOCUMENTED_CANDIDATE") is not None
    )

    documented_absence = (
        material_profile["documented_absence"] is True and not is_demo
    )
    real_no_magnet = (
        documented_absence
        and presence is False
        and material_category == CATEGORY_NO_PERMANENT_MAGNET
    )

    magnet_type = passport.get("magnet_type")
    type_unresolved = (
        material_category in {CATEGORY_UNKNOWN, CATEGORY_MIXED_OR_UNRESOLVED}
        or magnet_type is None
        or (
            isinstance(magnet_type, str)
            and (magnet_type in {"UNKNOWN", "UNVERIFIED"} or not magnet_type.strip())
        )
    )

    return {
        "is_demo": is_demo,
        "is_synthetic_showcase": is_synthetic_showcase,
        "presence": presence,
        "presence_unknown": _is_unresolved_presence(presence),
        "presence_other_unresolved": _is_other_unresolved_presence(presence),
        "type_unresolved": type_unresolved,
        "material_profile": material_profile,
        "material_category": material_category,
        "material_class": material_class,
        "material_label": copy.deepcopy(material_profile["material_label"]),
        "material_evidence_state": material_profile["evidence_state"],
        "material_laboratory_verified": material_profile["laboratory_verified"],
        "topology_category": topology_category,
        "cogging": passport.get("cogging_observation"),
        "composition_open": composition_open,
        "process_complete": process_complete,
        "condition_complete": condition_complete,
        "documented_candidate": documented_candidate,
        "documented_absence": documented_absence,
        "real_no_magnet": real_no_magnet,
        "decision_primary": decision_result["recommended_pathway"],
        "decision_status": decision_result["decision_status"],
        "sample_accessibility": sample_accessibility,
        "specific_power": specific_power,
        "power_status": power_status,
        "evidence_tier": evidence_quality.get("overall_tier", "unknown"),
    }


def _expected(
    artifact: str,
    origin: str | None,
    verification: str | None,
    evidence_ref_required: bool,
    qualifier: str,
) -> dict[str, Any]:
    return {
        "artifact": artifact,
        "origin": origin,
        "verification": verification,
        "evidence_ref_required": evidence_ref_required,
        "qualifier": qualifier,
    }


def _test_entry(
    test_id: str,
    status: str,
    priority: str,
    reason: str,
    purpose: str,
    expected: dict[str, Any],
) -> dict[str, Any]:
    if status not in TEST_STATUSES:
        raise ValueError("Internal recommendation status violation.")
    return {
        "test_id": test_id,
        "name": _TEST_NAMES[test_id],
        "category": _TEST_CATEGORIES[test_id],
        "priority": priority,
        "status": status,
        "reason": reason,
        "purpose": purpose,
        "can_establish": copy.deepcopy(_TEST_CAN_ESTABLISH[test_id]),
        "limitations": copy.deepcopy(_TEST_LIMITATIONS[test_id]),
        "expected_evidence": expected,
    }


def _manual_evidence(artifact: str, qualifier: str) -> dict[str, Any]:
    return _expected(artifact, "manually_entered", "entered", True, qualifier)


def _estimated_evidence(artifact: str, qualifier: str) -> dict[str, Any]:
    return _expected(artifact, "estimated", "estimated", False, qualifier)


def _lab_evidence(artifact: str, qualifier: str) -> dict[str, Any]:
    return _expected(artifact, "laboratory_verified", "verified", True, qualifier)


def _none_evidence(qualifier: str) -> dict[str, Any]:
    return _expected("None under the current scenario", None, None, False, qualifier)


def _visual_test(state: dict[str, Any]) -> dict[str, Any]:
    if state["real_no_magnet"]:
        return _test_entry(
            "VISUAL_INSPECTION",
            "not_applicable",
            "deferred",
            "A real documented induction motor with verified magnet absence "
            "leaves no magnet-related visual question.",
            "No immediate purpose in this evidence state.",
            _none_evidence("Real documented absence resolves the visual question."),
        )
    if state["composition_open"] and not state["is_demo"]:
        return _test_entry(
            "VISUAL_INSPECTION",
            "not_needed",
            "deferred",
            "Existing laboratory evidence resolves the material question; "
            "visual inspection would not add chemistry evidence.",
            "No immediate purpose in this evidence state.",
            _none_evidence("No new evidence is required for composition."),
        )
    if state["is_demo"]:
        category = state["material_category"]
        if state["topology_category"] == "induction":
            reason = (
                "The illustrative induction record needs real-motor identity and "
                "topology confirmation before any operational route is considered."
            )
        elif category == CATEGORY_RARE_EARTH_CANDIDATE:
            reason = (
                "The demo NdFeB/SmCo candidate is illustrative; visual "
                "inspection on a real motor must document identity and access "
                "before laboratory verification."
            )
        elif category == CATEGORY_NON_RARE_EARTH_MAGNET:
            reason = (
                "The demo Ferrite/AlNiCo label is illustrative; visual "
                "inspection on a real motor must document identity and access "
                "before non-rare-earth verification."
            )
        elif category in {CATEGORY_UNKNOWN, CATEGORY_MIXED_OR_UNRESOLVED}:
            reason = (
                "The demo material profile is unresolved; visual inspection on "
                "a real motor must document physical identity and heterogeneity."
            )
        else:
            reason = (
                "This is an illustrative record, so real physical evidence "
                "must be collected before operational use."
            )
        return _test_entry(
            "VISUAL_INSPECTION",
            "recommended",
            "immediate",
            reason,
            "Confirm exterior identity, visible labels, and safe access on a "
            "real motor.",
            _manual_evidence(
                "Reviewed inspection record",
                "Manual observation, not laboratory verification.",
            ),
        )
    if state["presence_unknown"] or state["type_unresolved"]:
        category = state["material_category"]
        if category in {CATEGORY_UNKNOWN, CATEGORY_MIXED_OR_UNRESOLVED}:
            visual_reason = (
                "Magnet presence, identity, or material consistency is "
                "unresolved; documented physical inspection is the first safe "
                "step before any chemistry-specific recommendation."
            )
        elif category == CATEGORY_NON_RARE_EARTH_MAGNET:
            visual_reason = (
                "The Ferrite/AlNiCo label is not laboratory verified; visual "
                "inspection documents physical identity and safe access before "
                "appropriate non-rare-earth verification."
            )
        else:
            visual_reason = (
                "Magnet presence or type is unresolved, so documented physical "
                "inspection is the first safe step."
            )
        return _test_entry(
            "VISUAL_INSPECTION",
            "recommended",
            "immediate",
            visual_reason,
            "Document physical evidence and safe access before teardown.",
            _manual_evidence(
                "Reviewed inspection record",
                "Manual observation, not laboratory verification.",
            ),
        )
    category = state["material_category"]
    if category in {CATEGORY_RARE_EARTH_CANDIDATE, CATEGORY_NON_RARE_EARTH_MAGNET}:
        material_word = (
            "NdFeB/SmCo rare-earth candidate"
            if category == CATEGORY_RARE_EARTH_CANDIDATE
            else "Ferrite/AlNiCo non-rare-earth profile"
        )
        return _test_entry(
            "VISUAL_INSPECTION",
            "recommended",
            "immediate",
            f"The {material_word} is not laboratory verified; visual "
            "inspection documents physical identity and safe access before "
            "targeted material verification.",
            "Confirm exterior identity, visible labels, and safe access on a "
            "real motor.",
            _manual_evidence(
                "Reviewed inspection record",
                "Manual observation, not laboratory verification.",
            ),
        )
    return _test_entry(
        "VISUAL_INSPECTION",
        "conditional",
        "conditional",
        "Visual inspection remains available if the current evidence state is "
        "later disputed.",
        "Collect reviewed exterior observations when needed.",
        _manual_evidence(
            "Reviewed inspection record",
            "Manual observation, not laboratory verification.",
        ),
    )


def _cogging_test(state: dict[str, Any]) -> dict[str, Any]:
    if state["real_no_magnet"]:
        return _test_entry(
            "COGGING_TEST",
            "not_applicable",
            "deferred",
            "A real documented no-magnet induction motor does not present a "
            "magnet-presence question.",
            "No immediate purpose in this evidence state.",
            _none_evidence("Real documented absence resolves the screening question."),
        )
    if state["composition_open"] and state["presence"] is True:
        return _test_entry(
            "COGGING_TEST",
            "not_needed",
            "deferred",
            "Presence and composition are already resolved by stronger evidence.",
            "No immediate purpose in this evidence state.",
            _none_evidence("Screening result is not needed."),
        )
    if state["is_demo"] and state["topology_category"] == "induction":
        return _test_entry(
            "COGGING_TEST",
            "conditional",
            "conditional",
            "The demo record states no magnets, but that value is illustrative "
            "and must not be treated as verified absence.",
            "Only if needed, support presence/absence screening on a real motor.",
            _manual_evidence(
                "Recorded physical observation", "Screening observation only."
            ),
        )
    if state["cogging"] in {"not_tested", "UNKNOWN", "UNVERIFIED", None}:
        return _test_entry(
            "COGGING_TEST",
            "recommended",
            "before_teardown",
            "Cogging has not been resolved and can provide a physical "
            "indication that magnets may be present.",
            "Support or challenge the stated magnet-presence value before "
            "teardown.",
            _manual_evidence(
                "Recorded physical observation", "Screening observation only."
            ),
        )
    if state["cogging"] == "observed":
        return _test_entry(
            "COGGING_TEST",
            "not_needed",
            "deferred",
            "Cogging was observed during physical screening; this supports "
            "possible permanent-magnet presence as screening evidence only and "
            "never identifies magnet chemistry.",
            "Screening observation already recorded.",
            _none_evidence("Cogging observation is already recorded as screening evidence."),
        )
    if state["cogging"] == "not_observed":
        return _test_entry(
            "COGGING_TEST",
            "not_needed",
            "deferred",
            "Cogging was recorded as not observed during screening; this does "
            "not rule out permanent magnets and never identifies magnet chemistry.",
            "Screening observation already recorded.",
            _none_evidence("Cogging observation is already recorded as screening evidence."),
        )
    return _test_entry(
        "COGGING_TEST",
        "not_needed",
        "deferred",
        "The current cogging observation does not add a decision-relevant "
        "presence indication.",
        "No immediate purpose in this evidence state.",
        _none_evidence("Screening result is not needed."),
    )


def _specific_power_test(state: dict[str, Any]) -> dict[str, Any]:
    status = state["power_status"]
    if status == "inconsistent":
        return _test_entry(
            "SPECIFIC_POWER_SCREENING",
            "recommended",
            "immediate",
            "Stored and calculated specific-power values conflict; the "
            "specifications must be corrected before route selection.",
            "Check numerical consistency of rated power, mass, and the stored "
            "W/kg value.",
            _estimated_evidence(
                "Numerical consistency result",
                "Estimated screening value, not chemistry evidence.",
            ),
        )
    if status == "unavailable":
        return _test_entry(
            "SPECIFIC_POWER_SCREENING",
            "conditional",
            "conditional",
            "A usable W/kg calculation is unavailable because numeric inputs "
            "are missing or non-finite; no value was coerced to zero.",
            "Check numerical inputs only after they are corrected.",
            _estimated_evidence(
                "Unavailable calculation note",
                "Unavailable is never represented as consistent: false.",
            ),
        )
    if state["composition_open"] and not state["is_demo"]:
        return _test_entry(
            "SPECIFIC_POWER_SCREENING",
            "not_needed",
            "deferred",
            "Stored and calculated values agree and the route is not based on "
            "W/kg magnitude.",
            "No immediate purpose unless specifications change.",
            _none_evidence("Check only if source specifications are revised."),
        )
    return _test_entry(
        "SPECIFIC_POWER_SCREENING",
        "conditional",
        "conditional",
        "Stored and calculated values agree; this remains a data-quality "
        "check only.",
        "Confirm that rated power and mass support the stored W/kg value.",
        _estimated_evidence(
            "Numerical consistency result",
            "Estimated screening value, not chemistry evidence.",
        ),
    )


def _xrf_test(state: dict[str, Any]) -> dict[str, Any]:
    if state["real_no_magnet"]:
        return _test_entry(
            "XRF_MATERIAL_ANALYSIS",
            "not_applicable",
            "deferred",
            "A real documented no-magnet induction motor has no magnet surface "
            "to analyze.",
            "No material-verification purpose in this scenario.",
            _none_evidence("Real documented absence excludes XRF."),
        )
    if state["composition_open"] and not state["is_demo"]:
        return _test_entry(
            "XRF_MATERIAL_ANALYSIS",
            "not_needed",
            "deferred",
            "Existing laboratory composition evidence already satisfies the "
            "composition gate.",
            "No immediate purpose in this evidence state.",
            _none_evidence("Existing laboratory report is the relevant evidence."),
        )
    access = state["sample_accessibility"]["status"]
    if state["is_demo"] and not state["is_synthetic_showcase"]:
        category = state["material_category"]
        category_reason = {
            CATEGORY_RARE_EARTH_CANDIDATE: (
                "The demo NdFeB/SmCo candidate is illustrative and cannot "
                "support laboratory verification."
            ),
            CATEGORY_NON_RARE_EARTH_MAGNET: (
                "The demo Ferrite/AlNiCo label is illustrative and cannot "
                "support laboratory verification."
            ),
            CATEGORY_UNKNOWN: (
                "The demo material profile is UNKNOWN and cannot support "
                "chemistry-specific verification."
            ),
            CATEGORY_MIXED_OR_UNRESOLVED: (
                "The demo material profile is mixed or conflicting and cannot "
                "support a single-material verification claim."
            ),
        }.get(category, "This is a demo-only record with no real exposed magnet surface.")
        return _test_entry(
            "XRF_MATERIAL_ANALYSIS",
            "blocked",
            "deferred",
            "This is a demo-only record and no real exposed magnet surface is "
            "explicitly available. " + category_reason,
            "No operational material-verification purpose until a real exposed "
            "magnet surface is identified.",
            _lab_evidence(
                "XRF report with evidence reference",
                "Applies to the sampled or exposed area only.",
            ),
        )
    if access == "no_sample_access":
        return _test_entry(
            "XRF_MATERIAL_ANALYSIS",
            "blocked",
            "deferred",
            "Explicit evidence states that neither an exposed magnet surface "
            "nor an extracted sample is available.",
            "No operational material-verification purpose without surface access.",
            _none_evidence("Blocked by explicit no-sample-access evidence."),
        )
    category = state["material_category"]
    if access == "accessible_exposed_magnet_surface":
        if category in {CATEGORY_RARE_EARTH_CANDIDATE, CATEGORY_UNKNOWN}:
            status = "recommended"
            reason = (
                "An exposed magnet surface is explicitly accessible on a "
                "non-demo record; XRF is an appropriate verification step for "
                f"the {category.lower()} profile."
            )
            purpose = "Determine elemental composition of the accessible surface area."
        elif category == CATEGORY_MIXED_OR_UNRESOLVED:
            status = "conditional"
            reason = (
                "The material declaration is mixed or conflicting; XRF on one "
                "surface cannot resolve heterogeneity without representative "
                "sampling and separation assessment."
            )
            purpose = (
                "Support a sampling plan; do not select a specific recovery route."
            )
        else:
            status = "conditional"
            reason = (
                "The Ferrite/AlNiCo profile is non-rare-earth; XRF is justified "
                "only by explicit sample access and an analytical purpose, and "
                "it cannot support rare-earth recovery."
            )
            purpose = "Verify non-rare-earth identity of the accessible area."
        return _test_entry(
            "XRF_MATERIAL_ANALYSIS",
            status,
            "after_sample_access",
            reason,
            purpose,
            _lab_evidence(
                "XRF report with evidence reference",
                "Applies to the sampled or exposed area only.",
            ),
        )
    conditional_reason = (
        "Sample access is unknown or only extracted-sample access is "
        "documented, so surface-method applicability is not established."
    )
    if category == CATEGORY_MIXED_OR_UNRESOLVED:
        conditional_reason += (
            " Resolve heterogeneity with representative sampling before "
            "interpreting any surface result."
        )
    elif category == CATEGORY_NON_RARE_EARTH_MAGNET:
        conditional_reason += (
            " Use XRF only if the non-rare-earth verification purpose justifies it."
        )
    return _test_entry(
        "XRF_MATERIAL_ANALYSIS",
        "conditional",
        "after_sample_access",
        conditional_reason,
        "Determine elemental composition only if exposed-surface access is "
        "explicitly documented.",
        _lab_evidence(
            "XRF report with evidence reference",
            "Applies to the sampled or exposed area only.",
        ),
    )


def _xrd_test(state: dict[str, Any]) -> dict[str, Any]:
    if state["real_no_magnet"]:
        return _test_entry(
            "XRD_PHASE_ANALYSIS",
            "not_applicable",
            "deferred",
            "A real documented no-magnet induction motor has no extracted "
            "magnet sample to analyze.",
            "No phase-analysis purpose in this scenario.",
            _none_evidence("Real documented absence excludes XRD."),
        )
    if state["composition_open"] and not state["is_demo"]:
        return _test_entry(
            "XRD_PHASE_ANALYSIS",
            "not_needed",
            "deferred",
            "Existing laboratory evidence already satisfies the composition "
            "question; no unresolved phase question is shown.",
            "No immediate purpose in this evidence state.",
            _none_evidence("Existing laboratory report is the relevant evidence."),
        )
    access = state["sample_accessibility"]["status"]
    if state["is_demo"] and not state["is_synthetic_showcase"]:
        category = state["material_category"]
        category_reason = {
            CATEGORY_RARE_EARTH_CANDIDATE: (
                "A demo NdFeB/SmCo label cannot establish rare-earth chemistry."
            ),
            CATEGORY_NON_RARE_EARTH_MAGNET: (
                "A demo Ferrite/AlNiCo label cannot establish non-rare-earth chemistry."
            ),
            CATEGORY_UNKNOWN: (
                "A demo UNKNOWN profile cannot establish a material identity."
            ),
            CATEGORY_MIXED_OR_UNRESOLVED: (
                "A demo mixed profile cannot establish a single representative phase."
            ),
        }.get(category, "Demo values cannot be used as laboratory evidence.")
        return _test_entry(
            "XRD_PHASE_ANALYSIS",
            "blocked",
            "deferred",
            "A real extracted sample and laboratory report are required; demo "
            "values cannot be used as laboratory evidence. " + category_reason,
            "No operational phase-analysis purpose until a real sample exists.",
            _lab_evidence(
                "XRD report with evidence reference",
                "Sample-based phase analysis, not sealed-motor testing.",
            ),
        )
    if access == "no_sample_access":
        return _test_entry(
            "XRD_PHASE_ANALYSIS",
            "blocked",
            "deferred",
            "Explicit evidence states that no extracted sample is available.",
            "No operational phase-analysis purpose without a sample.",
            _none_evidence("Blocked by explicit no-sample-access evidence."),
        )
    category = state["material_category"]
    if access == "extracted_sample_available":
        if category in {CATEGORY_RARE_EARTH_CANDIDATE, CATEGORY_UNKNOWN}:
            status = "recommended"
            reason = (
                "Phase or grade is unresolved and an extracted sample is "
                "explicitly available on a non-demo record; XRD is appropriate "
                f"for the {category.lower()} profile."
            )
            purpose = "Identify the crystalline phase of the analyzed sample."
        elif category == CATEGORY_MIXED_OR_UNRESOLVED:
            status = "conditional"
            reason = (
                "Material declarations are mixed or conflicting; a single "
                "extracted sample may not represent the whole motor. Use "
                "representative sampling and separation assessment."
            )
            purpose = "Support a sampling plan without selecting a recovery route."
        else:
            status = "conditional"
            reason = (
                "The Ferrite/AlNiCo profile is non-rare-earth; XRD is justified "
                "only by explicit sample access and an analytical purpose, and "
                "it cannot support rare-earth recovery."
            )
            purpose = "Verify the non-rare-earth phase of the analyzed sample."
        return _test_entry(
            "XRD_PHASE_ANALYSIS",
            status,
            "after_sample_access",
            reason,
            purpose,
            _lab_evidence(
                "XRD report with evidence reference",
                "Sample-based phase analysis, not sealed-motor testing.",
            ),
        )
    conditional_reason = (
        "Sample access is unknown or only an exposed surface is available, so "
        "sample-based phase analysis is not yet actionable."
    )
    if category == CATEGORY_MIXED_OR_UNRESOLVED:
        conditional_reason += (
            " Resolve heterogeneity with representative sampling before "
            "interpreting any phase result."
        )
    elif category == CATEGORY_NON_RARE_EARTH_MAGNET:
        conditional_reason += (
            " Use XRD only if the non-rare-earth verification purpose justifies it."
        )
    return _test_entry(
        "XRD_PHASE_ANALYSIS",
        "conditional",
        "after_sample_access",
        conditional_reason,
        "Identify crystalline phase only if an extracted sample becomes "
        "explicitly available.",
        _lab_evidence(
            "XRD report with evidence reference",
            "Sample-based phase analysis, not sealed-motor testing.",
        ),
    )


def _build_tests(state: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        _visual_test(state),
        _cogging_test(state),
        _specific_power_test(state),
        _xrf_test(state),
        _xrd_test(state),
    ]


def _build_requirements(state: dict[str, Any]) -> list[dict[str, Any]]:
    requirements: list[dict[str, Any]] = []

    def add(title: str, reason: str, applies: tuple[str, ...]) -> None:
        if not applies:
            return
        requirements.append(
            {
                "title": title,
                "reason": reason,
                "blocks_confirmation": True,
                "status": "open",
                "applies_to_pathways": list(applies),
            }
        )

    all_pathways = PATHWAY_IDS
    magnet_and_inspection = (
        "direct_magnet_recycling",
        "rare_earth_recovery",
        "further_inspection",
        "conventional_motor_recycling",
    )
    magnet_routes = ("direct_magnet_recycling", "rare_earth_recovery")
    type_scope = (
        "direct_magnet_recycling",
        "rare_earth_recovery",
        "further_inspection",
    )
    absence_scope = (
        "direct_magnet_recycling",
        "rare_earth_recovery",
        "conventional_motor_recycling",
    )

    if state["is_demo"]:
        add(
            "Use a real non-demo passport",
            "Synthetic demo values cannot support an operational end-of-life decision.",
            all_pathways,
        )

    if state["power_status"] in {"inconsistent", "unavailable"}:
        add(
            "Correct motor specifications",
            "A power-density mismatch or unavailable calculation makes route "
            "selection unreliable; correct the specifications before relying "
            "on this assessment.",
            all_pathways,
        )

    if not state["condition_complete"]:
        add(
            "Document motor condition",
            "Condition, insulation, and functional-test evidence are needed "
            "before reuse can be recommended.",
            ("motor_reuse_remanufacturing",),
        )

    if state["is_demo"] or state["presence_unknown"]:
        if state["is_demo"] and state["presence"] is False:
            reason = (
                "The demo false value is illustrative and cannot prove magnet "
                "absence. Presence or absence must be resolved on a real motor."
            )
        elif state["is_demo"] and state["presence"] is True:
            reason = (
                "The demo true value is illustrative and cannot prove magnet "
                "presence. Presence must be confirmed on a real motor before "
                "excluding a no-magnet route."
            )
        elif state["material_category"] in {
            CATEGORY_UNKNOWN,
            CATEGORY_MIXED_OR_UNRESOLVED,
        }:
            reason = (
                "Resolve permanent magnet presence from explicit evidence; "
                "UNKNOWN is not false, and mixed declarations require "
                "heterogeneity assessment before any route is selected."
            )
        else:
            reason = (
                "Resolve permanent magnet presence by documented inspection or "
                "teardown; UNKNOWN is not false."
            )
        add("Resolve magnet presence", reason, magnet_and_inspection)

    category = state["material_category"]
    if (
        state["type_unresolved"]
        or (
            category == CATEGORY_NON_RARE_EARTH_MAGNET
            and not state["composition_open"]
        )
    ) and not state["real_no_magnet"]:
        if category == CATEGORY_MIXED_OR_UNRESOLVED:
            type_reason = (
                "Resolve the conflicting or mixed material declaration with "
                "explicit evidence, representative sampling, and material "
                "separation assessment; do not infer one chemistry."
            )
        elif category == CATEGORY_NON_RARE_EARTH_MAGNET:
            type_reason = (
                "Verify the Ferrite/AlNiCo identity with appropriate "
                "non-rare-earth evidence; do not infer composition from motor "
                "class, cogging, or specific power."
            )
        elif category == CATEGORY_UNKNOWN:
            type_reason = (
                "Resolve magnet identity and presence from explicit evidence; "
                "UNKNOWN must not be treated as a chemistry-specific route."
            )
        else:
            type_reason = (
                "Resolve magnet type; do not infer composition from motor class, "
                "power density, or cogging."
            )
        add("Resolve magnet type", type_reason, type_scope)

    material_category = state["material_category"]
    if (
        not state["composition_open"]
        and not state["real_no_magnet"]
        and material_category
        in {CATEGORY_RARE_EARTH_CANDIDATE, CATEGORY_UNKNOWN, CATEGORY_MIXED_OR_UNRESOLVED}
        and (state["presence"] is True or state["presence_unknown"])
    ):
        if material_category == CATEGORY_RARE_EARTH_CANDIDATE:
            lab_reason = (
                "For an NdFeB/SmCo candidate, laboratory composition "
                "verification with provenance and an evidence reference is "
                "required before rare-earth recovery can be selected."
            )
        elif material_category == CATEGORY_MIXED_OR_UNRESOLVED:
            lab_reason = (
                "Material declarations conflict or mix; laboratory verification "
                "of representative samples is needed before any chemistry-specific "
                "route is considered."
            )
        else:
            lab_reason = (
                "Magnet identity is UNKNOWN; laboratory verification with an "
                "evidence reference is needed before any chemistry-specific "
                "route is considered."
            )
        add("Obtain a laboratory composition report", lab_reason, magnet_routes)

    if (
        not state["process_complete"]
        and not state["is_demo"]
        and state["presence"] is True
        and (state["composition_open"] or state["documented_candidate"])
    ):
        add(
            "Document process feasibility",
            "Provide evidenced material quantity, disassembly feasibility, "
            "process compatibility, and recovery route/facility.",
            magnet_routes,
        )

    if state["presence"] is False and (
        state["is_demo"] or not state["documented_absence"]
    ):
        add(
            "Confirm no permanent magnets on a real motor",
            "A real induction motor with documented absence is required before "
            "treating the no-magnet route as operational evidence.",
            absence_scope,
        )

    return requirements


def _requirement_blocks(requirements: list[dict[str, Any]], pathway: str) -> bool:
    for requirement in requirements:
        if requirement.get("blocks_confirmation") is not True:
            continue
        if pathway in requirement.get("applies_to_pathways", []):
            return True
    return False


def _confirmation_status(
    pathway: str,
    status: str,
    state: dict[str, Any],
    requirements: list[dict[str, Any]],
) -> str:
    if status == "not_applicable":
        return "not_applicable"
    if status in {"conditional", "blocked", "not_selected"}:
        return "not_confirmed"

    if state["is_demo"] or pathway == "further_inspection":
        return "not_confirmed"
    if (
        state["decision_status"] == "confirmed_recovery_route"
        and state["composition_open"]
        and state["process_complete"]
        and not _requirement_blocks(requirements, pathway)
    ):
        return "confirmed_recovery_route"
    if state["decision_status"] == "recommended_for_assessment":
        return "recommended_for_assessment"
    return "not_confirmed"


def _pathway(
    pathway: str,
    status: str,
    reason: str,
    evidence_gaps: list[str],
    state: dict[str, Any],
    requirements: list[dict[str, Any]],
) -> dict[str, Any]:
    if status not in PATHWAY_STATUSES:
        raise ValueError("Internal pathway status violation.")
    confirmation = _confirmation_status(pathway, status, state, requirements)
    if confirmation not in CONFIRMATION_STATUSES:
        raise ValueError("Internal confirmation-status violation.")
    if status == "not_applicable" and confirmation != "not_applicable":
        raise ValueError("Invalid not_applicable confirmation combination.")
    if status != "not_applicable" and confirmation == "not_applicable":
        raise ValueError("Invalid confirmation combination.")
    return {
        "pathway_id": pathway,
        "name": _PATHWAY_NAMES[pathway],
        "status": status,
        "confirmation_status": confirmation,
        "reason": reason,
        "evidence_gaps": copy.deepcopy(evidence_gaps),
    }


def _build_pathways(
    state: dict[str, Any], requirements: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    primary = state["decision_primary"]
    presence = state["presence"]

    if primary == "motor_reuse_remanufacturing" and state["condition_complete"]:
        reuse_status = "recommended"
        reuse_reason = (
            "Credible condition evidence exists and the existing decision "
            "selects reuse or remanufacturing for assessment."
        )
    elif state["condition_complete"]:
        reuse_status = "not_selected"
        reuse_reason = (
            "Condition evidence exists, but the existing decision selects "
            "another primary route."
        )
    elif primary == "motor_reuse_remanufacturing":
        reuse_status = "blocked"
        reuse_reason = (
            "Reuse is the intended consideration, but credible condition "
            "evidence is unavailable."
        )
    else:
        reuse_status = "conditional"
        reuse_reason = (
            "Reuse remains a waste-hierarchy option, but no credible "
            "motor-condition evidence exists."
        )
    reuse = _pathway(
        "motor_reuse_remanufacturing",
        reuse_status,
        reuse_reason,
        [] if state["condition_complete"] else ["Document motor condition"],
        state,
        requirements,
    )

    if state["real_no_magnet"]:
        direct_status = "not_applicable"
        direct_reason = (
            "Real documented evidence establishes that this induction motor "
            "has no permanent magnets."
        )
        direct_gaps: list[str] = []
    elif state["is_demo"] and not state["is_synthetic_showcase"]:
        direct_status = "blocked"
        direct_reason = (
            "The demo record says magnets are absent, but a demo value cannot "
            "prove absence. Magnet recycling cannot be operationally excluded "
            "or selected until presence is resolved on a real motor."
            if presence is False
            else "Demo magnet values are illustrative and cannot establish "
            "operational presence, composition, or route readiness."
        )
        direct_gaps = [
            "Resolve magnet presence on a real motor",
            "Confirm no permanent magnets on a real motor",
        ]
    elif state["is_synthetic_showcase"]:
        category = state["material_category"]
        if presence is False:
            direct_status = "blocked"
            direct_reason = (
                "SYNTHETIC DEMO DATA: Magnet absence is stated only as an "
                "illustrative record; confirm absence on a real motor."
            )
            direct_gaps = ["Confirm no permanent magnets on a real motor"]
        elif state["presence_unknown"] or category in {
            CATEGORY_UNKNOWN,
            CATEGORY_MIXED_OR_UNRESOLVED,
        }:
            direct_status = "blocked"
            direct_reason = (
                "SYNTHETIC DEMO DATA: Magnet presence, type, or composition is "
                "uncertain or mixed; direct magnet recycling is blocked until "
                "inspection and laboratory verification."
            )
            direct_gaps = [
                "Resolve magnet presence",
                "Resolve magnet type",
                "Laboratory composition report",
            ]
        elif category == CATEGORY_NON_RARE_EARTH_MAGNET and presence is True:
            direct_status = "conditional"
            direct_reason = (
                "SYNTHETIC DEMO DATA (Non-REE Ferrite candidate): direct magnet "
                "recycling and non-rare-earth magnet handling may be assessed "
                "once identity and disassembly are confirmed. Rare-earth "
                "recovery does not apply."
            )
            direct_gaps = [
                "Verify non-rare-earth identity",
                "Use a real non-demo passport",
            ]
        else:
            direct_status = "conditional"
            direct_reason = (
                "SYNTHETIC DEMO DATA (NdFeB candidate): direct magnet recycling "
                "remains a conditional option if disassembly preserves magnets, "
                "pending laboratory composition verification."
            )
            direct_gaps = [
                "Laboratory composition report",
                "Use a real non-demo passport",
            ]
    elif state["presence_unknown"]:
        direct_status = "blocked"
        direct_reason = (
            "Magnet presence is UNKNOWN and must be resolved before any magnet "
            "route can advance."
        )
        direct_gaps = ["Resolve magnet presence", "Resolve magnet type"]
    elif state["composition_open"] and presence is True:
        if primary == "direct_magnet_recycling" or state["material_class"] == "non_rare_earth":
            direct_status = "recommended"
            direct_reason = (
                "Laboratory-verified magnet evidence supports direct magnet "
                "recycling assessment for the "
                + state["material_category"].lower()
                + " profile."
            )
        else:
            direct_status = "conditional"
            direct_reason = (
                "Generic magnet recycling remains an alternative if rare-earth "
                "separation is not economical."
            )
        direct_gaps = [] if state["process_complete"] else ["Process-feasibility evidence"]
    elif state["documented_candidate"] and presence is True:
        direct_status = (
            "recommended" if primary == "direct_magnet_recycling" else "conditional"
        )
        direct_reason = (
            "Documented composition evidence supports assessment, but it is "
            "not laboratory verification."
        )
        direct_gaps = ["Laboratory composition report"]
    elif presence is True:
        category = state["material_category"]
        if category == CATEGORY_MIXED_OR_UNRESOLVED:
            direct_gaps = [
                "Resolve conflicting material declaration",
                "Representative sampling and separation assessment",
            ]
            direct_reason = (
                "The material profile is mixed or conflicting; direct magnet "
                "recycling cannot be selected until heterogeneity is resolved."
            )
        elif category == CATEGORY_UNKNOWN:
            direct_gaps = ["Resolve magnet presence", "Resolve magnet type"]
            direct_reason = (
                "Magnet identity is UNKNOWN; direct recycling cannot be selected "
                "without resolving presence and material identity."
            )
        elif category == CATEGORY_NON_RARE_EARTH_MAGNET:
            direct_gaps = ["Verify non-rare-earth identity"]
            direct_reason = (
                "The Ferrite/AlNiCo profile is non-rare-earth; verification of "
                "identity and sample access is needed before direct recycling."
            )
        else:
            direct_gaps = ["Laboratory composition report"]
            direct_reason = (
                "The NdFeB/SmCo candidate has no laboratory composition "
                "verification, so the composition gate is closed."
            )
        direct_status = "blocked"
    else:
        direct_status = "not_selected"
        direct_reason = (
            "Magnet presence is not established for this assessment; another "
            "route is primary."
        )
        direct_gaps = []
    direct = _pathway(
        "direct_magnet_recycling",
        direct_status,
        direct_reason,
        direct_gaps,
        state,
        requirements,
    )

    category = state["material_category"]
    if state["real_no_magnet"]:
        rare_status = "not_applicable"
        rare_reason = (
            "Real evidence establishes documented magnet absence, so "
            "rare-earth recovery does not apply."
        )
        rare_gaps: list[str] = []
    elif state["is_demo"] and not state["is_synthetic_showcase"]:
        rare_status = "blocked"
        rare_reason = (
            "The demo material value is illustrative and cannot exclude or "
            "select a magnet route operationally. Presence, type, and "
            "composition require real evidence."
        )
        rare_gaps = [
            "Resolve magnet presence on a real motor",
            "Resolve magnet type on a real motor",
            "Obtain laboratory composition report if magnets are found",
        ]
    elif state["presence_unknown"]:
        rare_status = "blocked"
        rare_reason = (
            "Composition and presence are unresolved; the existing "
            "composition gate is closed."
        )
        rare_gaps = ["Resolve magnet presence", "Resolve magnet type", "Laboratory composition report"]
    elif category == CATEGORY_NON_RARE_EARTH_MAGNET:
        rare_status = "not_applicable"
        rare_reason = (
            "The material profile is Ferrite/AlNiCo (non-rare-earth); it cannot "
            "trigger rare-earth recovery."
        )
        rare_gaps = []
    elif category in {CATEGORY_UNKNOWN, CATEGORY_MIXED_OR_UNRESOLVED}:
        rare_status = "blocked"
        if category == CATEGORY_MIXED_OR_UNRESOLVED:
            rare_reason = (
                "The material declaration is mixed or conflicting; no "
                "chemistry-specific recovery route is selected before "
                "representative sampling and separation assessment."
            )
            rare_gaps = [
                "Resolve conflicting material declaration",
                "Representative sampling and separation assessment",
            ]
        else:
            rare_reason = (
                "Magnet identity is UNKNOWN; no chemistry-specific recovery "
                "route is selected."
            )
            rare_gaps = ["Resolve magnet presence", "Resolve magnet type"]
    elif (
        state["composition_open"]
        and presence is True
        and state["material_class"] == "rare_earth"
    ):
        rare_status = "recommended" if primary == "rare_earth_recovery" else "conditional"
        rare_reason = (
            "Laboratory-verified NdFeB/SmCo composition and magnet presence "
            "support a rare-earth recovery assessment."
        )
        rare_gaps = [] if state["process_complete"] else ["Process-feasibility evidence"]
    elif presence is True and state["material_class"] == "rare_earth":
        if state["is_synthetic_showcase"]:
            rare_status = "conditional"
            rare_reason = (
                "SYNTHETIC DEMO DATA: Declared NdFeB candidate is highlighted "
                "for potential rare-earth recovery assessment only (conditional). "
                "Material composition remains unverified and requires real-motor "
                "laboratory verification."
            )
            rare_gaps = [
                "Laboratory composition report",
                "Use a real non-demo passport",
            ]
        else:
            rare_status = "blocked"
            rare_reason = (
                "The NdFeB/SmCo candidate suggests a possible rare-earth route, "
                "but laboratory composition verification and the process gate "
                "have not been satisfied."
            )
            rare_gaps = ["Laboratory composition report"]
    else:
        rare_status = "not_selected"
        rare_reason = "No rare-earth route is supported by the current material profile."
        rare_gaps = []
    rare = _pathway(
        "rare_earth_recovery",
        rare_status,
        rare_reason,
        rare_gaps,
        state,
        requirements,
    )

    if primary == "further_inspection":
        further_status = "recommended"
        if category == CATEGORY_MIXED_OR_UNRESOLVED:
            further_reason = (
                "The material profile is mixed or conflicting; further "
                "inspection with representative sampling and material "
                "separation assessment is required."
            )
        elif category == CATEGORY_UNKNOWN:
            further_reason = (
                "Magnet presence or identity is UNKNOWN; further inspection "
                "must resolve both before any recovery route is selected."
            )
        elif category == CATEGORY_NON_RARE_EARTH_MAGNET:
            further_reason = (
                "The Ferrite/AlNiCo profile requires appropriate material "
                "verification; no rare-earth recovery route is supported."
            )
        else:
            further_reason = (
                "The NdFeB/SmCo candidate lacks laboratory composition "
                "verification, so further inspection precedes a recovery route."
            )
    elif (
        state["is_demo"]
        or state["presence_unknown"]
        or not state["composition_open"]
        or not state["process_complete"]
        or not state["condition_complete"]
    ):
        further_status = "conditional"
        further_reason = (
            "Further inspection remains available while evidence gaps are open."
        )
    else:
        further_status = "not_selected"
        further_reason = "A stronger route is primary and no inspection gap remains."
    further_gaps: list[str] = []
    if state["presence_unknown"]:
        further_gaps.extend(["Resolve magnet presence", "Resolve magnet type"])
    elif state["is_demo"]:
        further_gaps.append("Confirm the current pattern outside demo data")
    if category == CATEGORY_MIXED_OR_UNRESOLVED:
        further_gaps.append("Representative sampling and separation assessment")
    elif category == CATEGORY_UNKNOWN:
        further_gaps.append("Resolve magnet identity")
    further = _pathway(
        "further_inspection",
        further_status,
        further_reason,
        further_gaps,
        state,
        requirements,
    )

    if state["is_demo"] and presence is False:
        conventional_status = "conditional"
        conventional_reason = (
            "The demo induction/no-magnet pattern points to conventional "
            "recycling, but this illustrative record is not operationally "
            "approved. Real absence evidence is required."
        )
        conventional_gaps = ["Confirm absence of permanent magnets on a real motor"]
    elif presence is False:
        if state["documented_absence"]:
            conventional_status = (
                "recommended" if primary == "conventional_motor_recycling" else "conditional"
            )
            conventional_reason = (
                "A real documented induction/no-magnet pattern supports "
                "conventional recycling."
            )
            conventional_gaps = []
        else:
            conventional_status = "blocked"
            conventional_reason = (
                "Magnet absence is stated but not documented as real absence "
                "evidence."
            )
            conventional_gaps = ["Confirm no permanent magnets on a real motor"]
    elif state["presence_unknown"]:
        conventional_status = "blocked"
        conventional_reason = (
            "Magnet presence is UNKNOWN, not documented as false. Absence must "
            "be resolved before a no-magnet route applies."
        )
        conventional_gaps = ["Confirm no permanent magnets on a real motor"]
    elif state["is_demo"]:
        conventional_status = "conditional"
        if (
            state["is_synthetic_showcase"]
            and category == CATEGORY_NON_RARE_EARTH_MAGNET
        ):
            conventional_reason = (
                "SYNTHETIC DEMO DATA (Non-REE Ferrite candidate): conventional "
                "motor and non-rare-earth magnet recycling assessment is "
                "appropriate after confirming condition and disassembly; no "
                "rare-earth recovery applies."
            )
            conventional_gaps = [
                "Verify non-rare-earth identity",
                "Use a real non-demo passport",
            ]
        else:
            conventional_reason = (
                "The demo record states magnets are present, but demo values "
                "cannot operationally prove presence. A real motor must be "
                "checked before excluding a no-magnet route."
            )
            conventional_gaps = ["Resolve magnet presence on a real motor"]
    elif state["composition_open"] and presence is True:
        conventional_status = "not_applicable"
        conventional_reason = (
            "Established magnet presence and composition exclude a no-magnet "
            "route."
        )
        conventional_gaps = []
    else:
        conventional_status = "conditional"
        conventional_reason = (
            "Magnet presence is stated but not established by operational "
            "evidence; a no-magnet route remains conditional."
        )
        conventional_gaps = ["Resolve magnet presence"]
    conventional = _pathway(
        "conventional_motor_recycling",
        conventional_status,
        conventional_reason,
        conventional_gaps,
        state,
        requirements,
    )

    return [reuse, direct, rare, further, conventional]


def _next_action(
    state: dict[str, Any],
    pathways: list[dict[str, Any]],
    requirements: list[dict[str, Any]],
) -> dict[str, Any]:
    confirmed = any(
        entry["status"] == "recommended"
        and entry["confirmation_status"] == "confirmed_recovery_route"
        and not _requirement_blocks(requirements, entry["pathway_id"])
        for entry in pathways
    )
    if not state["is_demo"] and confirmed:
        action_id = "PROCEED_WITH_CONFIRMED_ROUTE"
    elif state["is_demo"] and not state["is_synthetic_showcase"]:
        action_id = "CONFIRM_NON_DEMO_RECORD"
    elif state["power_status"] in {"inconsistent", "unavailable"}:
        action_id = "CORRECT_SPECIFICATIONS"
    elif state["presence_unknown"]:
        action_id = "RESOLVE_MAGNET_PRESENCE"
    elif state["presence"] is True and state["type_unresolved"]:
        action_id = "RESOLVE_MAGNET_TYPE"
    elif state["presence_other_unresolved"] and state["cogging"] in {
        "not_tested",
        "UNKNOWN",
        "UNVERIFIED",
        None,
    }:
        action_id = "RUN_COGGING_TEST"
    elif (
        state["material_category"] == CATEGORY_NON_RARE_EARTH_MAGNET
        and not state["composition_open"]
        and state["presence"] is True
    ):
        action_id = "RESOLVE_MAGNET_TYPE"
    elif (
        not state["composition_open"]
        and state["sample_accessibility"]["status"] != "no_sample_access"
        and state["presence"] is not False
    ):
        action_id = "OBTAIN_LABORATORY_COMPOSITION_REPORT"
    elif state["composition_open"] and not state["process_complete"]:
        action_id = "ASSESS_PROCESS_FEASIBILITY"
    elif not state["condition_complete"] and any(
        entry["pathway_id"] == "motor_reuse_remanufacturing"
        and entry["status"] in {"recommended", "conditional", "blocked"}
        for entry in pathways
    ):
        action_id = "DOCUMENT_REUSE_CONDITION"
    elif state["presence"] is False and not state["documented_absence"]:
        action_id = "CONFIRM_NO_MAGNETS"
    else:
        action_id = "VISUAL_INSPECTION"

    if action_id not in ACTION_IDS:
        raise ValueError("Internal next-action violation.")
    title, explanation = _ACTION_CONTENT[action_id]
    return {
        "action_id": action_id,
        "title": title,
        "explanation": explanation,
    }


def _build_scenario(
    passport: dict[str, Any], decision_result: dict[str, Any], is_demo: bool
) -> dict[str, Any]:
    is_showcase = is_demo and passport.get("synthetic_showcase") is True
    warning = _string_or_none(decision_result.get("demo_data_warning"))
    if is_showcase:
        label = "SYNTHETIC DEMO DATA — Illustrative scenario"
        warning = (
            "SYNTHETIC DEMO DATA — illustrative demonstration values only; "
            "composition is UNVERIFIED and never laboratory verified."
        )
    elif is_demo:
        label = "Illustrative demo record"
        if not _has_text(warning):
            warning = _DEMO_WARNING
    else:
        label = "Operational assessment"
        warning = None
    return {
        "kind": "demo" if is_demo else "operational",
        "label": label,
        "is_demo": is_demo,
        "data_source": _string_or_none(passport.get("data_source")),
        "passport_status": _string_or_none(passport.get("passport_status")),
        "demo_scenario": _string_or_none(passport.get("demo_scenario")),
        "warning": warning,
    }


def _build_motor_assessment(
    passport: dict[str, Any],
    screening_result: dict[str, Any],
    decision_result: dict[str, Any],
    state: dict[str, Any],
    specific_power: dict[str, Any],
) -> dict[str, Any]:
    evidence_quality = screening_result["evidence_quality"]
    findings = screening_result["screening_findings"]

    topology_finding = _finding(findings, "TOPOLOGY_APPLICABILITY")
    topology_value = (
        topology_finding.get("value")
        if topology_finding is not None
        and isinstance(topology_finding.get("value"), dict)
        else {}
    )
    topology_category = topology_value.get("category", "unrecognized")
    if topology_category not in {"permanent_magnet_pathway", "induction", "unrecognized"}:
        topology_category = "unrecognized"

    presence_finding = _finding(findings, "MAGNET_PRESENCE")
    presence = (
        copy.deepcopy(presence_finding.get("value"))
        if presence_finding is not None
        else copy.deepcopy(passport.get("permanent_magnet_present"))
    )

    disassembly = passport.get("disassembly_information")

    return {
        "motor_id": decision_result["motor_id"],
        "manufacturer": _string_or_none(passport.get("manufacturer")),
        "model": _string_or_none(passport.get("model")),
        "motor_type": _string_or_none(passport.get("motor_type")),
        "topology_category": topology_category,
        "permanent_magnet_present": presence,
        "magnet_type": copy.deepcopy(passport.get("magnet_type")),
        "magnet_composition": copy.deepcopy(passport.get("magnet_composition")),
        "composition_verification_status": copy.deepcopy(
            passport.get("composition_verification_status")
        ),
        "magnet_mass_g": copy.deepcopy(passport.get("magnet_mass_g")),
        "disassembly_information": (
            copy.deepcopy(disassembly) if isinstance(disassembly, str) else None
        ),
        "specific_power": copy.deepcopy(specific_power),
        "cogging_observation": copy.deepcopy(passport.get("cogging_observation")),
        "screening_status": "inconclusive",
        "evidence_tier": evidence_quality.get("overall_tier", "unknown"),
        "laboratory_verified": evidence_quality.get("laboratory_verified") is True,
        "evidence_ref_present": evidence_quality.get("evidence_ref_present") is True,
        "core_fields_present": evidence_quality.get("core_fields_present", 0),
        "core_fields_total": evidence_quality.get("core_fields_total", 30),
        "decision_summary": {
            "recommended_pathway": decision_result["recommended_pathway"],
            "decision_status": decision_result["decision_status"],
            "summary": (
                f"Motor {decision_result['motor_id']}: material profile "
                f"{state['material_category']}; existing decision selects "
                f"{decision_result['recommended_pathway']} with status "
                f"{decision_result['decision_status']}. "
                f"{decision_result['decision_explanation']}"
            ),
        },
    }


def _validate_result(result: dict[str, Any]) -> None:
    if tuple(result) != OUTPUT_KEYS:
        raise ValueError("Internal recommendation key-order violation.")
    if len(result["recommended_tests"]) != len(TEST_IDS):
        raise ValueError("Internal test-count violation.")
    if [entry["test_id"] for entry in result["recommended_tests"]] != list(TEST_IDS):
        raise ValueError("Internal test-order violation.")
    if len(result["recovery_pathways"]) != len(PATHWAY_IDS):
        raise ValueError("Internal pathway-count violation.")
    if [entry["pathway_id"] for entry in result["recovery_pathways"]] != list(PATHWAY_IDS):
        raise ValueError("Internal pathway-order violation.")
    for entry in result["recommended_tests"]:
        if entry["status"] not in TEST_STATUSES:
            raise ValueError("Internal test-status violation.")
    for entry in result["recovery_pathways"]:
        status = entry["status"]
        confirmation = entry["confirmation_status"]
        if status not in PATHWAY_STATUSES or confirmation not in CONFIRMATION_STATUSES:
            raise ValueError("Internal pathway-status violation.")
        if status == "not_applicable" and confirmation != "not_applicable":
            raise ValueError("Internal confirmation violation.")
        if status != "not_applicable" and confirmation == "not_applicable":
            raise ValueError("Internal confirmation violation.")
    if result["recommended_next_action"]["action_id"] not in ACTION_IDS:
        raise ValueError("Internal next-action violation.")
    sample = result["sample_accessibility"]
    if sample["status"] == "unknown":
        if sample["basis"] != "not_provided" or sample["evidence_ref_present"]:
            raise ValueError("Internal sample-accessibility violation.")
    elif sample["basis"] != "explicit_evidence" or not sample["evidence_ref_present"]:
        raise ValueError("Internal sample-accessibility violation.")
    for requirement in result["verification_requirements"]:
        applies = requirement["applies_to_pathways"]
        if not applies or len(applies) != len(set(applies)):
            raise ValueError("Internal verification-scope violation.")
        if any(pathway not in PATHWAY_IDS for pathway in applies):
            raise ValueError("Internal verification-scope violation.")
        if list(PATHWAY_IDS[index] for index in range(len(PATHWAY_IDS)) if PATHWAY_IDS[index] in applies) != applies:
            raise ValueError("Internal verification-order violation.")


def recommend(
    passport: dict, screening_result: dict, decision_result: dict
) -> dict:
    """Return the Task 9.2D additive recommendation response.

    All three inputs are validated and deep-copied. The function is pure and
    deterministic: identical inputs always produce identical output, and no
    input object is mutated.
    """
    _validate_inputs(passport, screening_result, decision_result)

    passport_copy = copy.deepcopy(passport)
    screening_copy = copy.deepcopy(screening_result)
    decision_copy = copy.deepcopy(decision_result)

    sample_accessibility = _get_sample_accessibility(passport_copy)
    specific_power, power_status = _specific_power(passport_copy, screening_copy)
    state = _state(
        passport_copy,
        screening_copy,
        decision_copy,
        sample_accessibility,
        specific_power,
        power_status,
    )
    requirements = _build_requirements(state)
    tests = _build_tests(state)
    pathways = _build_pathways(state, requirements)
    next_action = _next_action(state, pathways, requirements)

    result = {
        "motor_id": decision_copy["motor_id"],
        "scenario": _build_scenario(passport_copy, decision_copy, state["is_demo"]),
        "motor_assessment": _build_motor_assessment(
            passport_copy, screening_copy, decision_copy, state, specific_power
        ),
        "sample_accessibility": sample_accessibility,
        "recommended_tests": tests,
        "recovery_pathways": pathways,
        "recommended_next_action": next_action,
        "verification_requirements": requirements,
    }
    _validate_result(result)
    return result
