"""Pure material-profile resolver for explicit passport data.

This helper identifies the available material scenario from fields that are
actually present in a passport. It is deliberately small and has no I/O,
network, clock, or random access. It never mutates its input.

Scientific boundaries are enforced here:

* motor topology, cogging, specific power, QR payloads, and OCR text are never
  used to infer magnet chemistry;
* UNKNOWN, UNVERIFIED, and NOT_APPLICABLE remain distinct;
* demo records remain demo records and cannot carry laboratory verification;
* laboratory verification requires the existing status, provenance origin,
  provenance verification, evidence-reference, and non-demo conditions; and
* even valid laboratory evidence produces a material profile, not a confirmed
  recovery route.
"""

from __future__ import annotations

import copy
import re
from typing import Any

CATEGORY_RARE_EARTH_CANDIDATE = "RARE_EARTH_CANDIDATE"
CATEGORY_NON_RARE_EARTH_MAGNET = "NON_RARE_EARTH_MAGNET"
CATEGORY_NO_PERMANENT_MAGNET = "NO_PERMANENT_MAGNET"
CATEGORY_UNKNOWN = "UNKNOWN"
CATEGORY_MIXED_OR_UNRESOLVED = "MIXED_OR_UNRESOLVED"

CATEGORY_IDS = frozenset(
    {
        CATEGORY_RARE_EARTH_CANDIDATE,
        CATEGORY_NON_RARE_EARTH_MAGNET,
        CATEGORY_NO_PERMANENT_MAGNET,
        CATEGORY_UNKNOWN,
        CATEGORY_MIXED_OR_UNRESOLVED,
    }
)

_SENTINELS = frozenset({"UNKNOWN", "UNVERIFIED", "NOT_APPLICABLE"})
_RARE_EARTH_LABELS = frozenset({"NDFEB", "ND-FEB", "SMCO"})
_NON_RARE_EARTH_LABELS = frozenset({"FERRITE", "ALNICO", "CERAMIC", "OTHER"})
_NO_MAGNET_LABELS = frozenset({"NONE"})
_MIXED_LABEL_TOKENS = frozenset(
    {"MIXED", "MIX", "HYBRID", "COMPOSITE", "MULTI-MATERIAL", "MULTIMATERIAL"}
)

_TRUSTED_ORIGINS = frozenset(
    {"laboratory_verified", "manufacturer_declared", "manually_entered"}
)
_DOCUMENTED_STATUSES = frozenset(
    {
        "laboratory_verified",
        "manufacturer_declared",
        "ocr_extracted",
        "manually_entered",
        "estimated",
    }
)

_SOURCE_FIELDS = (
    "motor_id",
    "permanent_magnet_present",
    "magnet_type",
    "magnet_composition",
    "composition_verification_status",
    "magnet_mass_g",
    "field_provenance",
    "data_source",
    "passport_status",
    "demo_scenario",
)
PROFILE_KEYS = (
    "motor_id",
    "category",
    "is_demo",
    "demo_scenario",
    "presence",
    "presence_unresolved",
    "magnet_type",
    "magnet_composition",
    "material_label",
    "composition_verification_status",
    "evidence_state",
    "laboratory_verified",
    "documented_absence",
    "is_mixed",
    "is_conflicting",
    "reason",
    "evidence_checks",
    "source_fields",
)

__all__ = [
    "CATEGORY_IDS",
    "CATEGORY_MIXED_OR_UNRESOLVED",
    "CATEGORY_NO_PERMANENT_MAGNET",
    "CATEGORY_NON_RARE_EARTH_MAGNET",
    "CATEGORY_RARE_EARTH_CANDIDATE",
    "CATEGORY_UNKNOWN",
    "PROFILE_KEYS",
    "resolve_material_profile",
]


def _has_text(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _label_pattern(label: str) -> re.Pattern[str]:
    """Build a separator-tolerant, bounded pattern for a material label."""
    parts = [re.escape(part) for part in re.split(r"[-_\s]+", label)]
    body = r"[-\s]*".join(parts)
    return re.compile(r"(?<![A-Z0-9])" + body + r"(?![A-Z0-9])")


_RARE_PATTERNS = {label: _label_pattern(label) for label in _RARE_EARTH_LABELS}
_NON_RARE_PATTERNS = {label: _label_pattern(label) for label in _NON_RARE_EARTH_LABELS}
_MIXED_PATTERNS = {label: _label_pattern(label) for label in _MIXED_LABEL_TOKENS}


def _classify_material_label(value: Any) -> str | None:
    """Classify one explicit material label without inventing chemistry."""
    if not isinstance(value, str) or not value.strip():
        return None
    upper = value.strip().upper()
    if upper in _SENTINELS or upper in _NO_MAGNET_LABELS:
        return None
    if any(pattern.search(upper) for pattern in _MIXED_PATTERNS.values()):
        return "mixed"

    classes: set[str] = set()
    if any(pattern.search(upper) for pattern in _RARE_PATTERNS.values()):
        classes.add("rare_earth")
    if any(pattern.search(upper) for pattern in _NON_RARE_PATTERNS.values()):
        classes.add("non_rare_earth")
    if len(classes) > 1:
        return "mixed"
    if "rare_earth" in classes:
        return "rare_earth"
    if "non_rare_earth" in classes:
        return "non_rare_earth"
    return "unrecognized"


def _provenance(passport: dict[str, Any], field: str) -> dict[str, Any]:
    provenance = passport.get("field_provenance")
    if not isinstance(provenance, dict):
        return {}
    entry = provenance.get(field)
    return entry if isinstance(entry, dict) else {}


def _has_positive_mass(value: Any) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and value > 0
    )


def _evidence_checks(passport: dict[str, Any], is_demo: bool) -> dict[str, Any]:
    """Mirror the existing composition-evidence requirements."""
    status = passport.get("composition_verification_status")
    entry = _provenance(passport, "magnet_composition")
    origin = entry.get("origin")
    verification = entry.get("verification")
    evidence_ref = entry.get("evidence_ref")

    checks = {
        "status_laboratory_verified": status == "laboratory_verified",
        "origin_laboratory_verified": origin == "laboratory_verified",
        "verification_verified": verification == "verified",
        "evidence_ref_present": _has_text(evidence_ref),
        "not_demo": not is_demo,
    }
    checks["laboratory_verified"] = all(checks.values())
    checks["status"] = copy.deepcopy(status)
    checks["origin"] = copy.deepcopy(origin)
    checks["verification"] = copy.deepcopy(verification)
    return checks


def _absence_documented(passport: dict[str, Any], is_demo: bool) -> bool:
    """Mirror the existing trusted-origin rule for recorded magnet absence."""
    entry = _provenance(passport, "permanent_magnet_present")
    return (
        not is_demo
        and entry.get("origin") in _TRUSTED_ORIGINS
        and _has_text(entry.get("evidence_ref"))
    )


def _evidence_state(
    passport: dict[str, Any], is_demo: bool, checks: dict[str, Any]
) -> str:
    """Return a stable evidence state without upgrading unverified claims."""
    status = passport.get("composition_verification_status")
    composition = passport.get("magnet_composition")

    if status == "not_applicable" or composition == "NOT_APPLICABLE":
        return "NOT_APPLICABLE"
    if checks["laboratory_verified"]:
        return "LABORATORY_VERIFIED"
    if is_demo:
        if status == "laboratory_verified" or checks["origin_laboratory_verified"]:
            return "DEMO_SUPPRESSED"
        return "UNVERIFIED"
    if status == "laboratory_verified":
        return "LAB_EVIDENCE_INCOMPLETE"
    if status in _DOCUMENTED_STATUSES and checks["evidence_ref_present"]:
        return "DOCUMENTED"
    if status == "UNKNOWN" or composition == "UNKNOWN":
        return "UNKNOWN"
    return "UNVERIFIED"


def _reason(
    category: str,
    evidence_state: str,
    *,
    is_mixed: bool,
    is_conflicting: bool,
    presence_unresolved: bool,
    documented_absence: bool,
) -> str:
    if category == CATEGORY_MIXED_OR_UNRESOLVED:
        if is_mixed:
            return "An explicit mixed-material declaration is present."
        if is_conflicting:
            return (
                "Material information is conflicting; no single material "
                "category is assigned."
            )
        return "Material classification is unrecognized; no chemistry is inferred."

    if category == CATEGORY_RARE_EARTH_CANDIDATE:
        if evidence_state == "LABORATORY_VERIFIED":
            return (
                "NdFeB/SmCo material label has valid laboratory evidence. "
                "This is a material profile only, not a recovery decision."
            )
        if evidence_state == "DEMO_SUPPRESSED":
            return (
                "Demo record carries laboratory-like labels, but demo "
                "restrictions preserve it as unverified."
            )
        suffix = (
            "; magnet presence remains unresolved"
            if presence_unresolved
            else "; presence is stated as recorded"
        )
        return (
            "NdFeB/SmCo material label is present but not laboratory verified"
            + suffix
            + ". It does not confirm rare-earth chemistry."
        )

    if category == CATEGORY_NON_RARE_EARTH_MAGNET:
        return "Ferrite/AlNiCo material label is present; it is not rare-earth material."

    if category == CATEGORY_NO_PERMANENT_MAGNET:
        if documented_absence:
            return (
                "Permanent magnet absence is explicitly recorded with trusted "
                "origin and evidence reference."
            )
        return (
            "Permanent magnet absence is recorded as stated, but it is not "
            "independently documented."
        )

    return (
        "Magnet presence or material information is missing or UNKNOWN; "
        "UNKNOWN was not treated as absence."
    )


def resolve_material_profile(passport: dict[str, Any]) -> dict[str, Any]:
    """Return a consistent material profile derived only from explicit data.

    ``passport`` is never mutated. Invalid input raises ``TypeError`` to match
    the existing screening and decision helpers.
    """
    if not isinstance(passport, dict):
        raise TypeError("resolve_material_profile expects a passport dictionary.")

    presence = copy.deepcopy(passport.get("permanent_magnet_present"))
    presence_is_false = presence is False
    presence_unresolved = not (presence is True or presence_is_false)

    magnet_type = copy.deepcopy(passport.get("magnet_type"))
    composition = copy.deepcopy(passport.get("magnet_composition"))
    type_class = _classify_material_label(magnet_type)
    composition_class = _classify_material_label(composition)
    classes = [item for item in (type_class, composition_class) if item is not None]

    is_mixed = "mixed" in classes or len(set(classes)) > 1
    conflicting_presence = presence_is_false and (
        any(item in {"rare_earth", "non_rare_earth"} for item in classes)
        or _has_positive_mass(passport.get("magnet_mass_g"))
    )
    is_conflicting = is_mixed or conflicting_presence
    unrecognized = "unrecognized" in classes

    is_demo = (
        passport.get("data_source") == "demo_record"
        or passport.get("passport_status") == "Demo Record"
    )
    checks = _evidence_checks(passport, is_demo)
    evidence_state = _evidence_state(passport, is_demo, checks)
    absence_documented = presence_is_false and _absence_documented(passport, is_demo)

    has_rare_label = "rare_earth" in classes
    has_non_rare_label = "non_rare_earth" in classes

    if is_conflicting or unrecognized:
        category = CATEGORY_MIXED_OR_UNRESOLVED
    elif has_rare_label:
        category = CATEGORY_RARE_EARTH_CANDIDATE
    elif has_non_rare_label:
        category = CATEGORY_NON_RARE_EARTH_MAGNET
    elif presence_is_false:
        category = CATEGORY_NO_PERMANENT_MAGNET
    else:
        category = CATEGORY_UNKNOWN

    material_label = magnet_type
    if type_class is None and composition_class is not None:
        material_label = composition

    return {
        "motor_id": copy.deepcopy(passport.get("motor_id")),
        "category": category,
        "is_demo": is_demo,
        "demo_scenario": copy.deepcopy(passport.get("demo_scenario")),
        "presence": presence,
        "presence_unresolved": presence_unresolved,
        "magnet_type": magnet_type,
        "magnet_composition": composition,
        "material_label": copy.deepcopy(material_label),
        "composition_verification_status": copy.deepcopy(
            passport.get("composition_verification_status")
        ),
        "evidence_state": evidence_state,
        "laboratory_verified": checks["laboratory_verified"],
        "documented_absence": absence_documented,
        "is_mixed": is_mixed,
        "is_conflicting": is_conflicting,
        "reason": _reason(
            category,
            evidence_state,
            is_mixed=is_mixed,
            is_conflicting=is_conflicting,
            presence_unresolved=presence_unresolved,
            documented_absence=absence_documented,
        ),
        "evidence_checks": checks,
        "source_fields": list(_SOURCE_FIELDS),
    }
