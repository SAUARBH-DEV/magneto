"""Shared read-only assessment and synthetic demo scenario service.

Combines optional stored passports, Stage 2 nameplate OCR/manual-entry drafts,
and Stage 3 physical screening observations (cogging, rated power, motor mass)
into an in-memory 30-field passport snapshot and evaluates it through the
shared screening, decision, and recommendation engines.

Guarantees:
* Never modifies or persists ``dataset/passports/motors.json``.
* Preserves UNKNOWN, UNVERIFIED, and NOT_APPLICABLE sentinels.
* Keeps all field provenance explicit (demo_record, ocr_extracted,
  manually_entered, estimated) and never promotes unverified inputs to
  ``laboratory_verified``.
* Specific power, motor class, and cogging never establish magnet chemistry.
"""

from __future__ import annotations

import copy
import math
from typing import Any

from decision_engine.decision_engine import decide_pathway
from passport_lookup import DEFAULT_PASSPORT_PATH, load_passports, lookup_passport
from recommendations.recommendations import recommend
from screening.screening import REQUIRED_FIELDS, screen_passport

_SENTINELS = frozenset({"UNKNOWN", "UNVERIFIED", "NOT_APPLICABLE"})
_ALLOWED_OCR_FIELDS = frozenset(
    {
        "manufacturer",
        "model",
        "serial_number",
        "manufacturing_year",
        "rated_power_kw",
        "rated_voltage_v",
        "rated_current_a",
        "rated_speed_rpm",
        "frequency_hz",
    }
)
_NUMERIC_POSITIVE_FIELDS = frozenset({"rated_power_kw", "motor_mass_kg"})
_NUMERIC_NON_NEG_FIELDS = frozenset(
    {"rated_voltage_v", "rated_current_a", "rated_speed_rpm", "frequency_hz"}
)
_COGGING_MAP = {
    "observed": "observed",
    "not_observed": "not_observed",
    "inconclusive": "UNVERIFIED",
    "unverified": "UNVERIFIED",
    "unknown": "UNKNOWN",
    "not_tested": "not_tested",
    "not_supplied": "not_tested",
}
_VALID_ORIGINS = frozenset(
    {"demo_record", "ocr_extracted", "manually_entered", "manufacturer_declared", "estimated"}
)
_ORIGIN_VERIFICATION = {
    "demo_record": "unverified",
    "ocr_extracted": "extracted",
    "manually_entered": "entered",
    "manufacturer_declared": "declared",
    "estimated": "estimated",
}

SYNTHETIC_DEMO_DISCLAIMER = (
    "SYNTHETIC DEMO DATA — Illustrative demonstration record only; composition "
    "values are unverified and not laboratory verified."
)

__all__ = [
    "AssessmentInputError",
    "SYNTHETIC_DEMO_DISCLAIMER",
    "assess_motor_evidence",
    "get_demo_scenario",
    "list_demo_scenarios",
]


class AssessmentInputError(ValueError):
    """Raised when an /assess payload contains invalid or unsafe values."""


def _now_iso() -> str:
    return "2026-12-02T00:00:00Z"


def _build_demo_provenance(fields: dict[str, Any], scenario_note: str) -> dict[str, Any]:
    prov: dict[str, Any] = {}
    for key in REQUIRED_FIELDS:
        val = fields.get(key)
        if val == "UNKNOWN":
            ver = "unknown"
        elif val == "NOT_APPLICABLE":
            ver = "not_applicable"
        else:
            ver = "unverified"
        prov[key] = {
            "origin": "demo_record",
            "verification": ver,
            "confidence": None,
            "evidence_ref": None,
            "recorded_at": _now_iso(),
            "notes": scenario_note,
        }
    return prov


def _make_showcase_record(
    *,
    motor_id: str,
    scenario_key: str,
    scenario_title: str,
    scenario_summary: str,
    fields: dict[str, Any],
) -> dict[str, Any]:
    base: dict[str, Any] = {key: "UNKNOWN" for key in REQUIRED_FIELDS}
    base.update(fields)
    base["motor_id"] = motor_id
    base["data_source"] = "demo_record"
    base["passport_status"] = "Demo Record"
    base["composition_verification_status"] = "unverified"
    base["screening_status"] = "not_screened"
    base["cogging_observation"] = base.get("cogging_observation") or "not_tested"
    base["identification_method"] = "database_lookup"
    base["last_updated"] = _now_iso()
    base["demo_scenario"] = scenario_key
    base["synthetic_showcase"] = True
    base["showcase_title"] = scenario_title
    base["showcase_summary"] = scenario_summary
    base["field_provenance"] = _build_demo_provenance(
        base,
        f"SYNTHETIC DEMO DATA ({scenario_title}): illustrative value only; not laboratory verified.",
    )
    return base


SYNTHETIC_SHOWCASE_RECORDS: tuple[dict[str, Any], ...] = (
    _make_showcase_record(
        motor_id="DEMO-REE-001",
        scenario_key="synthetic_showcase_ree_candidate",
        scenario_title="REE Candidate (Declared NdFeB)",
        scenario_summary=(
            "SYNTHETIC DEMO DATA: Permanent-magnet motor with declared NdFeB "
            "rare-earth composition percentages (unverified candidate pending "
            "laboratory analysis)."
        ),
        fields={
            "manufacturer": "Bharat Drive Systems (SYNTHETIC DEMO DATA)",
            "model": "BDS-PMSM-15KW-REE",
            "motor_type": "PMSM",
            "manufacturing_year": 2022,
            "serial_number": "DEMO-REE-2022-001",
            "rated_power_kw": 15.0,
            "rated_voltage_v": 400,
            "rated_current_a": 28.5,
            "rated_speed_rpm": 3000,
            "frequency_hz": 100,
            "motor_mass_kg": 24.0,
            "power_density_w_per_kg": 625.0,
            "permanent_magnet_present": True,
            "magnet_type": "NdFeB",
            "magnet_composition": (
                "Declared illustrative NdFeB: Nd 28.5%, Pr 4.0%, Dy 2.5%, "
                "Fe 64.0%, B 1.0% (SYNTHETIC DEMO DATA — unverified)"
            ),
            "magnet_mass_g": 620,
            "magnet_location": "Rotor",
            "magnet_grade": "N42SH (Declared demo)",
            "magnet_coating": "Ni-Cu-Ni",
            "number_of_magnets": 16,
            "disassembly_information": (
                "SYNTHETIC DEMO DATA: Rotor extraction required before magnet "
                "access; discharge DC bus first."
            ),
            "recycling_recommendation": (
                "Potential rare-earth recovery candidate (illustrative synthetic demo)"
            ),
        },
    ),
    _make_showcase_record(
        motor_id="DEMO-NONREE-002",
        scenario_key="synthetic_showcase_non_ree_ferrite",
        scenario_title="Non-REE Candidate (Declared Ferrite)",
        scenario_summary=(
            "SYNTHETIC DEMO DATA: Brushless motor with declared ceramic ferrite "
            "magnet composition containing no rare-earth elements."
        ),
        fields={
            "manufacturer": "Deccan Appliance Drives (SYNTHETIC DEMO DATA)",
            "model": "DAD-BLDC-2.2KW-FER",
            "motor_type": "BLDC",
            "manufacturing_year": 2021,
            "serial_number": "DEMO-FER-2021-002",
            "rated_power_kw": 2.2,
            "rated_voltage_v": 230,
            "rated_current_a": 10.2,
            "rated_speed_rpm": 1440,
            "frequency_hz": 50,
            "motor_mass_kg": 16.5,
            "power_density_w_per_kg": 133.3,
            "permanent_magnet_present": True,
            "magnet_type": "Ferrite",
            "magnet_composition": (
                "Declared illustrative SrFe12O19 ferrite: Fe2O3 86.0%, SrO 14.0%, "
                "0% rare-earth elements (SYNTHETIC DEMO DATA — unverified)"
            ),
            "magnet_mass_g": 480,
            "magnet_location": "Rotor",
            "magnet_grade": "Y30BH (Declared demo)",
            "magnet_coating": "None",
            "number_of_magnets": 8,
            "disassembly_information": (
                "SYNTHETIC DEMO DATA: End-bell removal exposes ferrite rotor segments."
            ),
            "recycling_recommendation": (
                "Conventional motor and ferrite magnet recycling assessment (illustrative synthetic demo)"
            ),
        },
    ),
    _make_showcase_record(
        motor_id="DEMO-UNK-003",
        scenario_key="synthetic_showcase_unknown_mixed",
        scenario_title="Unknown / Mixed Material Scenario",
        scenario_summary=(
            "SYNTHETIC DEMO DATA: Uncertain motor batch with unresolved magnet "
            "presence and conflicting/uncertain magnet classification."
        ),
        fields={
            "manufacturer": "Regional Fleet Service (SYNTHETIC DEMO DATA)",
            "model": "RFS-MIX-7.5KW-UNK",
            "motor_type": "PMSM",
            "manufacturing_year": "UNKNOWN",
            "serial_number": "DEMO-UNK-003",
            "rated_power_kw": 7.5,
            "rated_voltage_v": 415,
            "rated_current_a": "UNKNOWN",
            "rated_speed_rpm": 1500,
            "frequency_hz": 50,
            "motor_mass_kg": 28.0,
            "power_density_w_per_kg": 267.9,
            "permanent_magnet_present": "UNKNOWN",
            "magnet_type": "NdFeB or Ferrite (Mixed/Uncertain)",
            "magnet_composition": "UNVERIFIED",
            "magnet_mass_g": "UNKNOWN",
            "magnet_location": "UNKNOWN",
            "magnet_grade": "UNKNOWN",
            "magnet_coating": "UNKNOWN",
            "number_of_magnets": "UNKNOWN",
            "disassembly_information": (
                "SYNTHETIC DEMO DATA: Mixed motor batch; magnet presence and chemistry "
                "must be inspected before selecting a route."
            ),
            "recycling_recommendation": (
                "Further inspection required before route selection (illustrative synthetic demo)"
            ),
        },
    ),
)

_SHOWCASE_BY_ID = {
    record["motor_id"].upper(): record for record in SYNTHETIC_SHOWCASE_RECORDS
}


def get_demo_scenario(scenario_id: str) -> dict[str, Any] | None:
    """Return a deep copy of one synthetic showcase scenario by motor_id."""
    if not isinstance(scenario_id, str) or not scenario_id.strip():
        return None
    found = _SHOWCASE_BY_ID.get(scenario_id.strip().upper())
    return copy.deepcopy(found) if found is not None else None


def list_demo_scenarios() -> list[dict[str, Any]]:
    """Return all three synthetic showcase scenarios pre-evaluated via the shared engines."""
    results: list[dict[str, Any]] = []
    for template in SYNTHETIC_SHOWCASE_RECORDS:
        passport = copy.deepcopy(template)
        screening = screen_passport(copy.deepcopy(passport))
        decision = decide_pathway(copy.deepcopy(passport), screening)
        recommendations = recommend(copy.deepcopy(passport), screening, decision)
        results.append(
            {
                "scenario_id": passport["motor_id"],
                "title": passport["showcase_title"],
                "summary": passport["showcase_summary"],
                "disclaimer": SYNTHETIC_DEMO_DISCLAIMER,
                "passport": passport,
                "screening": screening,
                "decision": decision,
                "recommendations": recommendations,
            }
        )
    return results


def _validate_numeric(field: str, value: Any, *, positive_only: bool) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise AssessmentInputError(f"Field '{field}' must be a finite number.")
    num = float(value)
    if not math.isfinite(num):
        raise AssessmentInputError(f"Field '{field}' must be finite.")
    if positive_only and num <= 0:
        raise AssessmentInputError(f"Field '{field}' must be greater than zero.")
    if not positive_only and num < 0:
        raise AssessmentInputError(f"Field '{field}' must not be negative.")
    return num


def _is_number(value: Any) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(float(value))
    )


def _set_provenance(
    passport: dict[str, Any],
    field: str,
    *,
    origin: str,
    confidence: float | None = None,
    notes: str | None = None,
) -> None:
    prov = passport.setdefault("field_provenance", {})
    if not isinstance(prov, dict):
        prov = {}
        passport["field_provenance"] = prov

    safe_origin = origin if origin in _VALID_ORIGINS else "manually_entered"
    val = passport.get(field)
    if val == "UNKNOWN" or val is None:
        verification = "unknown"
    elif val == "NOT_APPLICABLE":
        verification = "not_applicable"
    else:
        verification = _ORIGIN_VERIFICATION[safe_origin]

    prov[field] = {
        "origin": safe_origin,
        "verification": verification,
        "confidence": confidence if _is_number(confidence) else None,
        "evidence_ref": None,
        "recorded_at": _now_iso(),
        "notes": notes
        or "Operator/OCR draft value; not laboratory verified.",
    }


def _empty_draft_passport(*, motor_id: str, data_source: str, method: str) -> dict[str, Any]:
    passport: dict[str, Any] = {key: "UNKNOWN" for key in REQUIRED_FIELDS}
    passport.update(
        {
            "motor_id": motor_id,
            "data_source": data_source,
            "passport_status": "Draft",
            "composition_verification_status": "unverified",
            "screening_status": "not_screened",
            "cogging_observation": "not_tested",
            "identification_method": method,
            "last_updated": _now_iso(),
            "field_provenance": {},
        }
    )
    return passport


def _apply_field_update(
    passport: dict[str, Any],
    field: str,
    raw_value: Any,
    *,
    origin: str,
    confidence: float | None = None,
) -> None:
    if raw_value is None:
        return
    if isinstance(raw_value, str):
        stripped = raw_value.strip()
        if not stripped:
            return
        upper = stripped.upper()
        if upper in _SENTINELS:
            passport[field] = upper
            _set_provenance(passport, field, origin=origin, confidence=confidence)
            return
        if field in _NUMERIC_POSITIVE_FIELDS or field in _NUMERIC_NON_NEG_FIELDS:
            try:
                parsed = float(stripped)
            except ValueError as exc:
                raise AssessmentInputError(f"Field '{field}' must be numeric.") from exc
            passport[field] = _validate_numeric(
                field, parsed, positive_only=field in _NUMERIC_POSITIVE_FIELDS
            )
            _set_provenance(passport, field, origin=origin, confidence=confidence)
            return
        if field == "manufacturing_year":
            try:
                year_val = int(stripped)
            except ValueError as exc:
                raise AssessmentInputError("manufacturing_year must be an integer.") from exc
            if year_val < 1900 or year_val > 2100:
                raise AssessmentInputError("manufacturing_year must be between 1900 and 2100.")
            passport[field] = year_val
            _set_provenance(passport, field, origin=origin, confidence=confidence)
            return
        passport[field] = stripped
        _set_provenance(passport, field, origin=origin, confidence=confidence)
        return

    if field in _NUMERIC_POSITIVE_FIELDS or field in _NUMERIC_NON_NEG_FIELDS:
        passport[field] = _validate_numeric(
            field, raw_value, positive_only=field in _NUMERIC_POSITIVE_FIELDS
        )
        _set_provenance(passport, field, origin=origin, confidence=confidence)
        return

    if field == "manufacturing_year":
        if isinstance(raw_value, bool) or not isinstance(raw_value, int):
            raise AssessmentInputError("manufacturing_year must be an integer.")
        if raw_value < 1900 or raw_value > 2100:
            raise AssessmentInputError("manufacturing_year must be between 1900 and 2100.")
        passport[field] = raw_value
        _set_provenance(passport, field, origin=origin, confidence=confidence)
        return

    passport[field] = raw_value
    _set_provenance(passport, field, origin=origin, confidence=confidence)


def assess_motor_evidence(
    payload: dict[str, Any],
    *,
    passports: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Build an in-memory 30-field passport snapshot and run all three engines.

    Never mutates ``motors.json`` and never promotes operator/OCR inputs to
    ``laboratory_verified``.
    """
    if not isinstance(payload, dict):
        raise AssessmentInputError("Assessment payload must be a JSON object.")

    scenario_id = payload.get("scenario_id")
    motor_id = payload.get("motor_id")
    base_passport_input = payload.get("passport")
    ocr_fields = payload.get("ocr_fields")
    operator_inputs = payload.get("operator_inputs")

    has_ocr_extracted = False
    has_ocr_manual = False
    if isinstance(ocr_fields, dict):
        for entry in ocr_fields.values():
            if isinstance(entry, dict):
                val = entry.get("value")
                if val in (None, "", "UNKNOWN"):
                    continue
                raw_origin = str(entry.get("origin") or "ocr_extracted").strip().lower()
                if raw_origin in {"manually_entered", "operator_confirmed", "operator"}:
                    has_ocr_manual = True
                else:
                    has_ocr_extracted = True
            elif entry not in (None, "", "UNKNOWN"):
                has_ocr_extracted = True

    has_ocr = has_ocr_extracted
    has_operator = (isinstance(operator_inputs, dict) and len(operator_inputs) > 0) or has_ocr_manual

    if scenario_id is not None:
        if not isinstance(scenario_id, str) or not scenario_id.strip():
            raise AssessmentInputError("scenario_id must be a non-empty string.")
        passport = get_demo_scenario(scenario_id)
        if passport is None:
            raise AssessmentInputError(f"Unknown synthetic demo scenario '{scenario_id}'.")
    elif base_passport_input is not None:
        if not isinstance(base_passport_input, dict):
            raise AssessmentInputError("passport must be an object.")
        passport = copy.deepcopy(base_passport_input)
        for req_key in REQUIRED_FIELDS:
            passport.setdefault(req_key, "UNKNOWN")
        if not isinstance(passport.get("motor_id"), str) or not passport["motor_id"].strip():
            passport["motor_id"] = "STAGE2-DRAFT-001"
    elif isinstance(motor_id, str) and motor_id.strip():
        showcase = get_demo_scenario(motor_id)
        if showcase is not None:
            passport = showcase
        else:
            records = passports
            if records is None:
                try:
                    records = load_passports(DEFAULT_PASSPORT_PATH)
                except (OSError, ValueError):
                    records = []
            stored = lookup_passport(motor_id, passports=records) if records else None
            if stored is not None:
                passport = copy.deepcopy(stored)
            else:
                passport = _empty_draft_passport(
                    motor_id=motor_id.strip(),
                    data_source="ocr_extracted" if has_ocr and not has_operator else "manually_entered",
                    method="ocr_nameplate" if has_ocr else "manual_entry",
                )
    else:
        default_id = "STAGE2-DRAFT-001" if (has_ocr or has_ocr_manual) else "STAGE3-MANUAL-001"
        passport = _empty_draft_passport(
            motor_id=default_id,
            data_source="ocr_extracted" if has_ocr and not has_operator else "manually_entered",
            method="ocr_nameplate" if has_ocr and not has_operator else ("multi_evidence" if has_ocr else "manual_entry"),
        )

    # Preserve non-laboratory safeguards on any incoming draft snapshot.
    is_demo = (
        passport.get("data_source") == "demo_record"
        or passport.get("passport_status") == "Demo Record"
    )
    if passport.get("composition_verification_status") == "laboratory_verified":
        # Client payloads on /assess may never self-certify laboratory verification.
        passport["composition_verification_status"] = "unverified"

    power_or_mass_updated = False

    if isinstance(ocr_fields, dict):
        used_manual = False
        used_ocr = False
        for key, entry in ocr_fields.items():
            if key not in _ALLOWED_OCR_FIELDS:
                continue
            if isinstance(entry, dict):
                val = entry.get("value")
                raw_origin = str(entry.get("origin") or "ocr_extracted").strip().lower()
                origin = "manually_entered" if raw_origin in {"manually_entered", "operator_confirmed", "operator"} else "ocr_extracted"
                conf = entry.get("confidence")
            else:
                val = entry
                origin = "ocr_extracted"
                conf = None
            if val not in (None, "", "UNKNOWN"):
                if origin == "manually_entered":
                    used_manual = True
                else:
                    used_ocr = True
            if key in {"rated_power_kw", "motor_mass_kg"} and val not in (None, "", "UNKNOWN"):
                power_or_mass_updated = True
            _apply_field_update(passport, key, val, origin=origin, confidence=conf)
        if used_ocr and used_manual:
            passport["identification_method"] = "multi_evidence"
        elif used_ocr and passport.get("identification_method") in {"UNKNOWN", "not_tested", None}:
            passport["identification_method"] = "ocr_nameplate"
        elif used_manual and passport.get("identification_method") in {"UNKNOWN", "not_tested", None}:
            passport["identification_method"] = "manual_entry"

    if isinstance(operator_inputs, dict):
        if "cogging_observation" in operator_inputs and operator_inputs["cogging_observation"] is not None:
            raw_cog = str(operator_inputs["cogging_observation"]).strip().lower()
            mapped_cog = _COGGING_MAP.get(raw_cog)
            if mapped_cog is None:
                raise AssessmentInputError("Unsupported cogging_observation value.")
            passport["cogging_observation"] = mapped_cog
            _set_provenance(
                passport,
                "cogging_observation",
                origin="manually_entered",
                notes="Operator physical cogging observation (screening only; never proves magnet chemistry).",
            )

        for field in (
            "motor_type",
            "manufacturer",
            "model",
            "serial_number",
            "manufacturing_year",
            "rated_power_kw",
            "rated_voltage_v",
            "rated_current_a",
            "rated_speed_rpm",
            "frequency_hz",
            "motor_mass_kg",
            "magnet_type",
            "magnet_composition",
        ):
            if field in operator_inputs and operator_inputs[field] is not None:
                if field in {"rated_power_kw", "motor_mass_kg"}:
                    power_or_mass_updated = True
                _apply_field_update(
                    passport,
                    field,
                    operator_inputs[field],
                    origin="manually_entered",
                )

        if "permanent_magnet_present" in operator_inputs:
            pm = operator_inputs["permanent_magnet_present"]
            if pm is not None:
                if isinstance(pm, bool) or (isinstance(pm, str) and pm.strip().upper() in _SENTINELS):
                    passport["permanent_magnet_present"] = (
                        pm if isinstance(pm, bool) else pm.strip().upper()
                    )
                    _set_provenance(passport, "permanent_magnet_present", origin="manually_entered")
                else:
                    raise AssessmentInputError("permanent_magnet_present must be boolean or sentinel.")

        if "sample_accessibility" in operator_inputs and operator_inputs["sample_accessibility"] is not None:
            sample = operator_inputs["sample_accessibility"]
            if not isinstance(sample, dict):
                raise AssessmentInputError("sample_accessibility must be an object.")
            passport["sample_accessibility"] = copy.deepcopy(sample)

    # Recompute power density safely if power or mass changed or missing on a draft.
    p_val = passport.get("rated_power_kw")
    m_val = passport.get("motor_mass_kg")
    if _is_number(p_val) and _is_number(m_val) and float(m_val) > 0:
        if power_or_mass_updated or not _is_number(passport.get("power_density_w_per_kg")):
            passport["power_density_w_per_kg"] = round(float(p_val) * 1000.0 / float(m_val), 1)
            _set_provenance(
                passport,
                "power_density_w_per_kg",
                origin="estimated",
                notes="Derived from rated_power_kw and motor_mass_kg (screening metric only; never chemistry evidence).",
            )
    elif power_or_mass_updated:
        passport["power_density_w_per_kg"] = "UNKNOWN"
        _set_provenance(passport, "power_density_w_per_kg", origin="estimated")

    if not is_demo and passport.get("passport_status") in {None, "UNKNOWN", "Draft"}:
        passport["passport_status"] = "Draft"

    passport_for_screen = copy.deepcopy(passport)
    screening_result = screen_passport(passport_for_screen)
    decision_result = decide_pathway(passport_for_screen, screening_result)
    recommendations_result = recommend(passport_for_screen, screening_result, decision_result)

    specific_power_val = (
        passport["power_density_w_per_kg"]
        if _is_number(passport.get("power_density_w_per_kg"))
        else None
    )

    return {
        "passport": passport,
        "screening": screening_result,
        "decision": decision_result,
        "recommendations": recommendations_result,
        "calculation": {
            "specific_power_w_per_kg": specific_power_val,
            "formula": "rated_power_kw * 1000 / motor_mass_kg" if specific_power_val is not None else None,
        },
        "provenance": {
            "data_source": passport.get("data_source"),
            "passport_status": passport.get("passport_status"),
            "synthetic_showcase": bool(passport.get("synthetic_showcase")),
            "laboratory_verified": False,
        },
    }
