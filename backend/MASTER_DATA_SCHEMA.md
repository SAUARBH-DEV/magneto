# MASTER DATA SCHEMA — MAGNET PASSPORT INDIA

**Status:** Structure approved; the targeted clarifications in this revision are submitted for review. **Not yet applied to code or data.**  
**Owner:** TEAM MAGNETO  
**Last updated:** 2026-11-26  
**Applies to:** the target shape of each motor passport record in `dataset/passports/motors.json` and future Supabase/API payloads.

> This document defines the master schema only. `generate_qr.py`, `src/passport_lookup.py`, `src/identification.py`, and the current `dataset/passports/motors.json` are **not changed** by this document. Migration is a separate, reviewed implementation step. This revision is documentation-only: no code, dataset, test, or database change is performed.

---

## 0. Non-negotiable rules

1. **QR codes contain only a unique `motor_id`.** They must never contain the complete passport, a URL, composition data, personal data, a signature, or a checksum.
2. **Exterior images cannot establish internal magnet composition.** Photographs, QR codes, nameplate OCR, manual entry, and estimates must never be presented as proof of magnet chemistry or grade.
3. **Only laboratory verification can assert composition.** A non-sentinel composition or grade may be treated as fact only when `composition_verification_status = "laboratory_verified"` with an evidence reference. Declared, OCR-extracted, manually entered, and estimated values describe **where the value came from**, not proof of the material.
4. **Declared and OCR-extracted compositions are never laboratory verified.** They must be displayed with an explicit unverified qualifier and must not be rendered as "Verified", "Lab verified", "Laboratory verified", or with a verified badge — even when `passport_status = "Verified"`. See §2.5.
5. **Motor class is not chemistry.** A `PMSM` or `BLDC` classification does not establish that the motor contains rare-earth magnets (NdFeB or SmCo). See §2.6.
6. **Screening is not composition evidence.** Power density and cogging observations are screening evidence only and cannot establish NdFeB or SmCo composition, grade, or chemistry. See §2.7.
7. **Demo data stays visibly labelled demo.** Synthetic demo records must be clearly marked as demo in every display and export and must never be presented as actual manufacturer or laboratory data. The current `"NdFeB"` value and `"Unverified - Demo Record"` string in `motors.json` are demo labels, not verified material analysis. See §2.8.
8. **Flat fields are retained.** The master schema keeps top-level flat fields for compatibility with the current lookup code. An optional `field_provenance` object is additive and is not applied yet.
9. **No fabrication.** Missing information must be represented explicitly with `null` or a defined sentinel token, never invented or silently defaulted.
10. **No migration in this document.** Code, dataset, tests, and database state are untouched; migration remains a separate reviewed task.

---

## 1. Value conventions

Every field may use the generic non-factual values below unless its table says otherwise.

| Representation | Meaning | Handling rule |
|---|---|---|
| `null` (JSON null) | No value recorded. | Not a factual claim. Do not coerce to zero, false, or `"NdFeB"`. |
| `"UNKNOWN"` | The field was sought but could not be determined. | Explicitly unresolved. |
| `"UNVERIFIED"` | A candidate value exists but has not been confirmed to an acceptable evidence level. | Must not be presented as fact. |
| `"NOT_APPLICABLE"` | The field does not apply to this motor, e.g. magnet fields on an induction motor. | Distinct from missing data. |

Sentinel strings are **case-sensitive uppercase**. Consumers must check for them before numeric/boolean logic. Numeric fields therefore have the type `number | sentinel-string`, and boolean fields have `boolean | sentinel-string`.

Legacy value mapping for current demo data:

- `"Unverified - Demo Record"` → canonical `"UNVERIFIED"` with `data_source = "demo_record"`.
- Legacy field `coating` → canonical field `magnet_coating`.

---

## 2. Provenance and verification taxonomy

### 2.1 Evidence origin values

`data_source` and `field_provenance[*].origin` use the following controlled vocabulary.

| Origin value | Meaning | May assert verified fact? |
|---|---|---|
| `manufacturer_declared` | Value from a nameplate, datasheet, or manufacturer/owner declaration. | **No.** It is a declaration. |
| `ocr_extracted` | Text extracted by EasyOCR from a nameplate or document image. | **No.** It is extracted text requiring review. |
| `manually_entered` | Value typed or corrected by a human operator. | **No**, unless later laboratory-verified. |
| `estimated` | Value computed or inferred from specifications or screening logic. | **No.** It is an estimate. |
| `laboratory_verified` | Value supported by a teardown, lab report, or material analysis with an evidence reference. | **Yes.** This is the only composition-fact tier. |
| `demo_record` | Synthetic sample value created for the demo dataset. | **No.** |
| `system_generated` | System-produced non-claim values such as generated IDs or timestamps. | **No.** |

The first five values are the required distinctions: **manufacturer-declared, OCR-extracted, manually entered, estimated, laboratory-verified**. The last two are reserved for demo/system values and never count as verification.

### 2.2 Verification levels

`field_provenance[*].verification` uses:

| Verification value | Typical origin |
|---|---|
| `verified` | `laboratory_verified` only |
| `declared` | `manufacturer_declared` |
| `extracted` | `ocr_extracted` |
| `entered` | `manually_entered` |
| `estimated` | `estimated` |
| `unverified` | `demo_record`, conflicting evidence, or unconfirmed candidate value |
| `unknown` | no determination made |

### 2.3 `composition_verification_status`

Allowed values are deliberately explicit:

`laboratory_verified`, `manufacturer_declared`, `ocr_extracted`, `manually_entered`, `estimated`, `unverified`, `unknown`, `not_applicable`.

Only `laboratory_verified` permits a factual composition/grade claim. The other non-sentinel values describe **where the claim came from**, not proof that it is true.

The five non-demo composition origins — `manufacturer_declared`, `ocr_extracted`, `manually_entered`, `estimated`, and `laboratory_verified` — are distinct evidence tiers and must not be collapsed into a single "verified / unverified" label in storage or display. §2.5 defines each tier and how it may be presented.

### 2.4 Per-field provenance object (target, optional)

```json
"field_provenance": {
  "<field_name>": {
    "origin": "manufacturer_declared | ocr_extracted | manually_entered | estimated | laboratory_verified | demo_record | system_generated",
    "verification": "verified | declared | extracted | entered | estimated | unverified | unknown",
    "confidence": "number 0.0-1.0 | null",
    "evidence_ref": "string path/URL/id | null",
    "recorded_at": "ISO 8601 datetime | null",
    "notes": "string | null"
  }
}
```

If a field has no entry, the top-level `data_source` is its default origin. Entries are added per field as evidence becomes available.

### 2.5 Composition-source distinctions (required)

`magnet_type`, `magnet_composition`, and `magnet_grade` must carry the origin of the value. The five composition sources are **not** interchangeable:

| Source | What it is | Typical evidence | How it may be displayed | What it must never be presented as |
|---|---|---|---|---|
| Manufacturer-declared composition | A chemistry/grade stated by the manufacturer on a nameplate, datasheet, or declaration. | Nameplate text, product datasheet, owner-supplied declaration. | "Manufacturer-declared — not laboratory verified"; status `manufacturer_declared`, verification `declared`. | Laboratory-verified fact or independent material analysis. |
| OCR-extracted composition | Text read from an image of a nameplate or document by EasyOCR; a transcription requiring review, not a confirmation. | `ocr_nameplate` output. | "OCR-extracted — not laboratory verified"; status `ocr_extracted`, verification `extracted`. | Manufacturer-confirmed or laboratory-verified data; raw OCR text must not be silently promoted to a declaration. |
| Manually entered composition | A value typed or corrected by a human operator. | Operator keyboard entry or reviewed transcription. | "Manually entered — not laboratory verified"; status `manually_entered`, verification `entered`. | Independent verification merely because a human typed it. |
| Estimated composition | A value inferred from specifications, motor class, or screening logic. | Calculations, rules, model inference. | "Estimated — not laboratory verified"; status `estimated`, verification `estimated`. | A measured, declared, or laboratory-verified composition. |
| Laboratory-verified composition | A chemistry/grade confirmed by teardown, lab report, or material analysis with a citation. | `evidence_ref` pointing to a report or analysis. | "Laboratory verified"; status `laboratory_verified`, verification `verified`, with a non-null evidence reference. | N/A — this is the only tier permitted to assert composition as fact. |

**Presentation rule.** A declared or OCR-extracted composition must **never** be displayed as laboratory verified. UIs, API responses, printed passports, and exports must render the evidence tier alongside the value — for example, "NdFeB — manufacturer-declared, not laboratory verified" or "NdFeB — OCR-extracted, not laboratory verified". They must not use "Verified", "Lab verified", "Laboratory verified", a verification badge, or any equivalent presentation for these sources. `passport_status = "Verified"` is a record-workflow state and does not change this rule. If evidence is conflicting or no tier can be established, display the composition as `UNVERIFIED` until laboratory evidence is recorded.

**Storage rule.** Keep the flat fields. Record the source in `composition_verification_status` and, when used, in `field_provenance.magnet_composition`, `field_provenance.magnet_type`, and `field_provenance.magnet_grade`. Do not add a Boolean "is verified" shortcut that would erase these distinctions.

### 2.6 Motor classification is not composition evidence

`motor_type = "PMSM"` (including the legacy `Permanent Magnet Synchronous Motor`) or `BLDC` describes motor topology/commutation, **not** magnet chemistry. It does not establish that the motor contains rare-earth magnets. PMSM and BLDC designs may use NdFeB, SmCo, AlNiCo, ferrite, or other magnet materials; the classification alone neither confirms a particular material nor identifies whether rare-earth elements are used.

- A PMSM/BLDC label may support only an `estimated`/`unverified` inference that permanent magnets might be present (§C `permanent_magnet_present`).
- It must not set or upgrade `magnet_type`, `magnet_composition`, `magnet_grade`, or `composition_verification_status` to a rare-earth claim or to `laboratory_verified`.
- Keep composition fields as `UNKNOWN`, `UNVERIFIED`, or an explicitly declared/OCR value with its own provenance until composition evidence exists.

### 2.7 Screening observations are not composition evidence

`power_density_w_per_kg` and `cogging_observation` are **screening evidence only**:

- `power_density_w_per_kg` is a derived ratio of rated power to mass. It can flag a motor for further inspection; it cannot establish NdFeB, SmCo, any other composition, a magnet grade, or the presence of rare-earth elements.
- `cogging_observation` is a physical/operational observation. It can support "magnets may be present" but cannot identify material, grade, or chemistry, including NdFeB or SmCo.

Neither field may be used to set `magnet_type`, `magnet_composition`, or `magnet_grade` to a non-sentinel value, nor to raise `composition_verification_status` above `estimated`/`unverified`. Neither may carry `laboratory_verified` verification for composition.

### 2.8 Synthetic demo records: labelling recommendation

**Recommendation:** every synthetic demo record must be visibly labelled as demo wherever it appears — in UIs, lookup responses, printed/exported passports, and documentation examples — and must **not** be presented as actual manufacturer data or laboratory data.

- Set `data_source = "demo_record"` and `passport_status = "Demo Record"`, and show that label to the user; do not rely on hidden metadata alone.
- Keep demo composition values at `UNVERIFIED`/`UNKNOWN` (or the explicitly mapped legacy demo label), with `composition_verification_status` of `unverified` or `unknown` and provenance `origin = "demo_record"`, `verification = "unverified"`.
- Never convert a demo `"NdFeB"` label, a demo nameplate/OCR string, or a demo screening value into a manufacturer declaration or a laboratory result. Demo records must not be used as ground-truth evidence for real composition claims.
- If demo records are shown alongside real records, the demo label must remain visible and unambiguous.

---

## 3. Data groups and fields

### A. Motor identification

| Field | Type / unit | Allowed values / constraints | Provenance notes |
|---|---|---|---|
| `motor_id` | string | Unique, immutable, non-empty. Pattern `^[A-Z0-9][A-Z0-9_-]{2,63}$`. Project convention: `MAGNETO-MTR-NNN`. Lookup is case-insensitive after trim/uppercase. | This is the **only** QR payload. Typically `system_generated`. |
| `manufacturer` | string or sentinel | Non-empty text when known. | Usually `manufacturer_declared` or `ocr_extracted`. |
| `model` | string or sentinel | Non-empty text when known. | Usually `manufacturer_declared` or `ocr_extracted`. |
| `motor_type` | enum or sentinel | `PMSM`, legacy `Permanent Magnet Synchronous Motor`, `BLDC`, `Induction`, `Synchronous Reluctance`, `Brushed DC`, `Other`, plus generic sentinels. | Determines whether group C fields apply. Classification only: a PMSM/BLDC label does **not** establish rare-earth (NdFeB/SmCo) magnets or any composition claim (§2.6). Legacy demo label retained for compatibility. |
| `manufacturing_year` | integer or sentinel | Gregorian year, `1900` to current year + 1. | Declared/OCR/manual. Never infer from a photo alone. |
| `serial_number` | string or sentinel | Non-empty text when known. | Declared/OCR/manual. Not embedded in the QR code. |

### B. Electrical and physical specifications

| Field | Type / unit | Allowed values / constraints | Provenance notes |
|---|---|---|---|
| `rated_power_kw` | number, **kW** | `>= 0`. | Declared/OCR/manual/estimated. |
| `rated_voltage_v` | number, **V** | `> 0`. | Declared/OCR/manual. |
| `rated_current_a` | number, **A** | `>= 0`. New field; current demo data uses sentinel. | Declared/OCR/manual. |
| `rated_speed_rpm` | number, **rpm** | `>= 0`. | Declared/OCR/manual. |
| `frequency_hz` | number, **Hz** | `0` for DC, `50`, `60`, or other `> 0`. New field; current demo data uses sentinel. | Declared/OCR/manual. |
| `motor_mass_kg` | number, **kg** | `> 0`. | Declared/manual/measured. Used by power-density calculation. |

### C. Permanent magnet information

Composition fields below must follow §2.5: the origin of each value is part of its meaning, and declared or OCR-extracted values are never laboratory verified. No field in this group may be upgraded to a laboratory-verified claim by motor class (§2.6) or screening observations (§2.7).

| Field | Type / unit | Allowed values / constraints | Provenance notes |
|---|---|---|---|
| `permanent_magnet_present` | boolean or sentinel | `true`, `false`, or generic sentinels. New field. If `false`, group C magnet detail fields should be `NOT_APPLICABLE` or `null`. | May be inferred from `motor_type`, but inference is `estimated`/`unverified`, not lab proof; PMSM/BLDC does not identify magnet material (§2.6). |
| `magnet_type` | enum or sentinel | `NdFeB`, `SmCo`, `AlNiCo`, `Ferrite`, `Other`, `None`, plus generic sentinels. | Current demo `"NdFeB"` is a synthetic label, not actual manufacturer or laboratory data. Must not be upgraded to fact without `laboratory_verified` evidence; a declared or OCR value must be displayed as unverified (§2.5, §2.8). |
| `magnet_composition` | string or sentinel | Free text only when evidence tier permits it; otherwise `UNVERIFIED`, `UNKNOWN`, or the legacy demo label mapped to `UNVERIFIED`. | **Never inferred from exterior images.** Must agree with `composition_verification_status`. Display the source tier; declared/OCR values must never be shown as laboratory verified (§2.5). |
| `magnet_mass_g` | number, **g** | `>= 0`. | Declared/manual/lab. |
| `magnet_location` | enum or sentinel | `Rotor`, `Stator`, `Housing`, `Other`, plus generic sentinels. | Declared/manual/lab. |
| `magnet_grade` | string or sentinel | Controlled examples: `N35`, `N38`, `N42`, `N45`, `N50`, `N52`, with optional `M/H/SH/UH/EH/AH` suffix; `SmCo5`, `Sm2Co17`; or generic sentinels. New field. | Grade claims require the same evidence tier as composition and the same presentation rule; declared/OCR grades are never laboratory verified (§2.5). |
| `magnet_coating` | enum or sentinel | `Nickel`, `Ni-Cu-Ni`, `Epoxy`, `Zinc`, `None`, `Other`, plus generic sentinels. Replaces legacy `coating`. | Declared/manual/lab. |
| `number_of_magnets` | integer or sentinel | Count `>= 0`. New field. | Lab/teardown or declared; never from exterior photo alone. |
| `composition_verification_status` | enum | `laboratory_verified`, `manufacturer_declared`, `ocr_extracted`, `manually_entered`, `estimated`, `unverified`, `unknown`, `not_applicable`. New field. | Governs any composition/grade claim in this group; keeps the five source distinctions separate (§2.5). Only `laboratory_verified` permits a factual claim. |

### D. Disassembly and recycling

| Field | Type / unit | Allowed values / constraints | Provenance notes |
|---|---|---|---|
| `disassembly_information` | string or sentinel | Non-empty instruction text, e.g. `Rotor removal required`. Existing field. | Declared/manual/lab. |
| `recycling_recommendation` | enum or sentinel | `Direct magnet recovery assessment`, `Manual disassembly and magnet recovery`, `Shredding with magnet separation`, `Reuse / remanufacture`, `Recycle - other`, plus generic sentinels. | Decision support only; not a composition claim. |

### E. AI identification and physical screening

Fields in this group are screening evidence only (§2.7). They may prioritize a motor for inspection but cannot establish NdFeB, SmCo, any composition, or a grade.

| Field | Type / unit | Allowed values / constraints | Provenance notes |
|---|---|---|---|
| `identification_method` | enum | `qr_opencv`, `qr_yolo`, `ocr_nameplate`, `manual_entry`, `database_lookup`, `multi_evidence`, `UNKNOWN`. New field. Current implementation is `qr_opencv` plus lookup; `qr_yolo` is pending custom weights. | Records how `motor_id` was obtained, not how composition was determined. |
| `screening_status` | enum | `not_screened`, `pending`, `estimated`, `measured`, `inconclusive`, `UNKNOWN`. New field. | `measured` requires physical evidence; `estimated` does not. |
| `power_density_w_per_kg` | number, **W/kg** or sentinel | `>= 0`. Derived as `rated_power_kw * 1000 / motor_mass_kg` only when both inputs are numeric and `motor_mass_kg > 0`; otherwise `UNKNOWN`. New field. | Derived value is `estimated` unless both inputs are laboratory-verified. Screening evidence only: **cannot establish NdFeB or SmCo**, rare-earth content, or any composition (§2.7). |
| `cogging_observation` | enum | `observed`, `not_observed`, `not_tested`, `UNKNOWN`, `UNVERIFIED`. New field. | Physical observation. Can support "magnets likely present" but cannot identify material, grade, or chemistry; **cannot establish NdFeB or SmCo** (§2.7). |

### F. Data provenance and verification

| Field | Type / unit | Allowed values / constraints | Provenance notes |
|---|---|---|---|
| `data_source` | enum | Any origin from §2.1: `manufacturer_declared`, `ocr_extracted`, `manually_entered`, `estimated`, `laboratory_verified`, `demo_record`, `system_generated`. New field. | Default origin for fields without a `field_provenance` entry. |
| `passport_status` | enum | `Demo Record` (legacy), `Draft`, `Active`, `Verified`, `Archived`, `Superseded`, `UNKNOWN`. | `Verified` applies to the record workflow; it does **not** override field-level verification, make a declared/OCR composition laboratory verified (§2.5), or turn demo data into manufacturer/laboratory data (§2.8). |
| `last_updated` | ISO 8601 datetime string | `YYYY-MM-DDTHH:MM:SSZ` or explicit offset, e.g. `2026-11-26T00:00:00+05:30`. New field; required. | Update whenever any field or provenance entry changes. |
| `field_provenance` | object (optional) | Map of field name → provenance object defined in §2.4. New field. | Additive; not applied to current code/data yet. |

---

## 4. QR payload contract

- Payload is exactly one string: the unique `motor_id`, e.g. `MAGNETO-MTR-001`.
- No URL, no JSON body, no composition data, no personal data, no signature, no checksum, no full passport.
- `qr_decoder.decode_qr()` reads the payload; `identification.identify_passport()` uses it to look up the local JSON record and returns the stored dictionary unchanged.
- YOLO-based QR detection remains deferred until a custom 3-class model exists; direct OpenCV decoding is the current method.
- QR codes are unsigned and can be copied or spoofed. This is acceptable for the demo only, not for production traceability.

---

## 5. Validation rules

1. `motor_id` is unique and immutable. Existing `normalize_motor_id()` behaviour (trim + uppercase) is retained for matching.
2. A QR decode must resolve to exactly one motor ID; passport data must never be embedded in the QR image.
3. `composition_verification_status = "laboratory_verified"` is permitted only when `field_provenance.magnet_composition.origin = "laboratory_verified"` and `evidence_ref` is non-null.
4. If `magnet_composition` or `magnet_grade` is a non-sentinel value, its status must be one of `laboratory_verified`, `manufacturer_declared`, `ocr_extracted`, `manually_entered`, or `estimated`. If status is `unverified`, `unknown`, or `not_applicable`, the value must be a sentinel or the explicitly labelled legacy demo value.
5. An exterior photograph, QR code, OCR result, manual entry, or estimate must never set `composition_verification_status` to `laboratory_verified`.
6. `permanent_magnet_present = false` implies `magnet_type = "None"` and magnet detail fields use `NOT_APPLICABLE` or `null`.
7. `power_density_w_per_kg` is computed only from valid numeric inputs. Its provenance is `estimated` unless both inputs are laboratory-verified. It is never evidence of magnet chemistry.
8. `last_updated` is mandatory and changes with any record edit.
9. Sentinel strings are case-sensitive and must be handled before numeric, boolean, or enum processing.
10. No missing value may be silently defaulted to `NdFeB`, a grade, a coating, or any other material claim.
11. Declared or OCR-extracted composition/grade values must be displayed with an explicit "not laboratory verified" qualifier and must never be presented as laboratory verified or with a verified badge, regardless of `passport_status` (§2.5).
12. `motor_type = "PMSM"` or `"BLDC"` must not be used to set or upgrade any composition field to a rare-earth claim, and never to `laboratory_verified` (§2.6).
13. `power_density_w_per_kg` and `cogging_observation` are screening only; they must not set or upgrade composition fields to NdFeB/SmCo or `laboratory_verified` (§2.7).
14. Synthetic demo records must be visibly labelled as demo in every display and export and must not be presented as actual manufacturer or laboratory data (§2.8).

---

## 6. Compatibility with the current 16-field demo record

The current `motors.json` records are flat and contain exactly 16 fields. The schema below is the target; no migration is performed by this document.

| Current field | Master field | Planned action |
|---|---|---|
| `motor_id` | `motor_id` | Keep. |
| `manufacturer` | `manufacturer` | Keep. |
| `model` | `model` | Keep. |
| `motor_type` | `motor_type` | Keep legacy label or map to `PMSM` during migration. |
| `rated_power_kw` | `rated_power_kw` | Keep. |
| `rated_voltage_v` | `rated_voltage_v` | Keep. |
| `rated_speed_rpm` | `rated_speed_rpm` | Keep. |
| `motor_mass_kg` | `motor_mass_kg` | Keep. |
| `magnet_type` | `magnet_type` | Keep value but mark provenance `unverified`/`demo_record`. |
| `magnet_composition` | `magnet_composition` | Legacy `"Unverified - Demo Record"` maps to `"UNVERIFIED"`. |
| `magnet_mass_g` | `magnet_mass_g` | Keep. |
| `magnet_location` | `magnet_location` | Keep. |
| `coating` | `magnet_coating` | Rename during migration. |
| `disassembly_information` | `disassembly_information` | Keep. |
| `recycling_recommendation` | `recycling_recommendation` | Keep. |
| `passport_status` | `passport_status` | Keep `"Demo Record"`. |

Fields to add during a later reviewed migration: `manufacturing_year`, `serial_number`, `rated_current_a`, `frequency_hz`, `permanent_magnet_present`, `magnet_grade`, `number_of_magnets`, `composition_verification_status`, `data_source`, `identification_method`, `screening_status`, `power_density_w_per_kg`, `cogging_observation`, `last_updated`, `field_provenance`.

> Existing tests assert `len(passport) == 16`. Those assertions must be updated deliberately when migration is implemented. They are not changed by this document.

---

## 7. Illustrative target record — NOT APPLIED

The following shows the intended shape. It is **not** the current `motors.json` content and must not be copied into the dataset without review. Because this is synthetic demo data, it must be visibly labelled as demo wherever it is displayed or exported; its values are **not** actual manufacturer data or laboratory data (§2.8).

```json
{
  "motor_id": "MAGNETO-MTR-001",
  "manufacturer": "Magneto Industries",
  "model": "MAG-PMSM-001",
  "motor_type": "Permanent Magnet Synchronous Motor",
  "manufacturing_year": "UNKNOWN",
  "serial_number": "UNKNOWN",
  "rated_power_kw": 5.5,
  "rated_voltage_v": 415,
  "rated_current_a": "UNKNOWN",
  "rated_speed_rpm": 1500,
  "frequency_hz": "UNKNOWN",
  "motor_mass_kg": 18,
  "permanent_magnet_present": true,
  "magnet_type": "NdFeB",
  "magnet_composition": "UNVERIFIED",
  "magnet_mass_g": 350,
  "magnet_location": "Rotor",
  "magnet_grade": "UNKNOWN",
  "magnet_coating": "Nickel",
  "number_of_magnets": "UNKNOWN",
  "composition_verification_status": "unverified",
  "disassembly_information": "Rotor removal required",
  "recycling_recommendation": "Direct magnet recovery assessment",
  "identification_method": "qr_opencv",
  "screening_status": "not_screened",
  "power_density_w_per_kg": 305.6,
  "cogging_observation": "not_tested",
  "data_source": "demo_record",
  "passport_status": "Demo Record",
  "last_updated": "2026-11-26T00:00:00Z",
  "field_provenance": {
    "magnet_type": {
      "origin": "demo_record",
      "verification": "unverified",
      "confidence": null,
      "evidence_ref": null,
      "recorded_at": "2026-11-26T00:00:00Z",
      "notes": "Demo label only; not verified composition, not manufacturer or laboratory data."
    },
    "magnet_composition": {
      "origin": "demo_record",
      "verification": "unverified",
      "confidence": null,
      "evidence_ref": null,
      "recorded_at": "2026-11-26T00:00:00Z",
      "notes": "Legacy 'Unverified - Demo Record' maps to UNVERIFIED. Demo record; not manufacturer or laboratory data."
    },
    "power_density_w_per_kg": {
      "origin": "estimated",
      "verification": "estimated",
      "confidence": null,
      "evidence_ref": null,
      "recorded_at": "2026-11-26T00:00:00Z",
      "notes": "Derived: 5.5 kW * 1000 / 18 kg. Screening metric only."
    }
  }
}
```

---

## 8. Review gate and open decisions

This revision changes only this documentation file. No code, dataset, test, or database file was modified; no database migration was performed.

Requested review decisions before implementation:

1. Confirm the sentinel tokens: `null`, `"UNKNOWN"`, `"UNVERIFIED"`, `"NOT_APPLICABLE"`.
2. Confirm that `composition_verification_status` uses the explicit evidence-tier values in §2.3.
3. Confirm the legacy mappings: `coating` → `magnet_coating` and `"Unverified - Demo Record"` → `"UNVERIFIED"`.
4. Confirm the optional `field_provenance` object name and that it remains additive rather than replacing flat fields.
5. Confirm that migration of `motors.json` and the `len(passport) == 16` tests is a separate approved task.
6. Confirm the five composition-source distinctions and the presentation rule that declared/OCR-extracted compositions are never displayed as laboratory verified (§2.5).
7. Confirm that PMSM or BLDC classification is not treated as evidence of rare-earth (NdFeB/SmCo) magnets (§2.6).
8. Confirm that power density and cogging observations are screening evidence only and cannot establish NdFeB or SmCo composition (§2.7).
9. Confirm the visible labelling requirement for synthetic demo records (§2.8), and confirm that the flat-field structure, optional `field_provenance`, `motor_id`-only QR payload contract (§4), and no-migration boundary are unchanged.
