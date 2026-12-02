/**
 * Canonical schema, immutable normalization, typed validation, and provenance
 * helpers for non-persistent Nameplate OCR Human Review (Task 7.4B).
 *
 * Strictly:
 *   - Keeps the original POST /ocr/extract response immutable.
 *   - Never converts UNKNOWN into 0, false, blank, or NOT_APPLICABLE.
 *   - Never upgrades unverified/manual entries into confirmed lab facts.
 */

export const OCR_REVIEW_GROUPS = [
  {
    id: 'identification',
    title: 'Identification',
    fields: [
      { key: 'manufacturer', label: 'Manufacturer', type: 'text', placeholder: 'e.g. Bharat Bijlee', aliases: ['manufacturer'] },
      { key: 'model', label: 'Model', type: 'text', placeholder: 'e.g. M2BA 132SM', aliases: ['model', 'model_number'] },
      { key: 'serial_number', label: 'Serial Number', type: 'text', placeholder: 'e.g. SN-2024-8812', aliases: ['serial_number', 'serialNumber'] },
      { key: 'manufacturing_year', label: 'Manufacturing Year', type: 'year', placeholder: 'e.g. 2021', aliases: ['manufacturing_year', 'manufacturingYear', 'year'] },
    ],
  },
  {
    id: 'electrical',
    title: 'Electrical Ratings',
    fields: [
      { key: 'rated_power_kw', label: 'Rated Power (kW)', type: 'positive_number', unit: 'kW', placeholder: 'e.g. 5.5', aliases: ['rated_power_kw', 'ratedPowerKw', 'ratedPower'] },
      { key: 'rated_voltage_v', label: 'Rated Voltage (V)', type: 'positive_number', unit: 'V', placeholder: 'e.g. 415', aliases: ['rated_voltage_v', 'ratedVoltageV', 'voltage'] },
      { key: 'rated_current_a', label: 'Rated Current (A)', type: 'positive_number', unit: 'A', placeholder: 'e.g. 10.8', aliases: ['rated_current_a', 'ratedCurrentA', 'current'] },
      { key: 'rated_speed_rpm', label: 'Rated Speed (RPM)', type: 'positive_number', unit: 'RPM', placeholder: 'e.g. 1500', aliases: ['rated_speed_rpm', 'ratedSpeedRpm', 'speed'] },
      { key: 'frequency_hz', label: 'Frequency (Hz)', type: 'positive_number', unit: 'Hz', placeholder: 'e.g. 50', aliases: ['frequency_hz', 'frequencyHz', 'frequency'] },
    ],
  },
];

export const ALL_OCR_FIELDS = OCR_REVIEW_GROUPS.flatMap((g) => g.fields);

export function deepFreeze(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object' && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}

export function isUnknownSentinel(val) {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') {
    const t = val.trim();
    if (!t) return true;
    return t.toUpperCase() === 'UNKNOWN';
  }
  return false;
}

function normalizeRawFieldEntry(rawEntry, provEntry, topLevelStatus) {
  if (rawEntry && typeof rawEntry === 'object' && !Array.isArray(rawEntry)) {
    const rawVal = 'value' in rawEntry ? rawEntry.value : rawEntry.text ?? null;
    const isUnk = isUnknownSentinel(rawVal);
    const val = isUnk ? 'UNKNOWN' : rawVal;

    const rawConf = rawEntry.confidence ?? provEntry?.confidence ?? null;
    const confidence =
      typeof rawConf === 'number' && Number.isFinite(rawConf) ? rawConf : null;

    const extractionStatus =
      rawEntry.ocr_extraction_status ||
      rawEntry.extraction_status ||
      (isUnk
        ? 'UNKNOWN'
        : rawEntry.verification === 'extracted'
          ? 'extracted'
          : rawEntry.status || topLevelStatus || 'extracted');

    const rawVer =
      rawEntry.verification_status ||
      (String(rawEntry.status || '').toLowerCase() === 'unverified' ? 'unverified' : null) ||
      rawEntry.verification ||
      provEntry?.verification ||
      (isUnk ? 'unknown' : 'unverified');

    return Object.freeze({
      value: val,
      isUnknown: isUnk,
      confidence,
      extractionStatus: String(extractionStatus),
      verificationStatus:
        String(rawVer).toLowerCase() === 'verified' ? 'unverified' : String(rawVer),
      origin: rawEntry.origin || provEntry?.origin || (isUnk ? 'unknown' : 'ocr_extracted'),
      notes: rawEntry.notes ?? provEntry?.notes ?? null,
      evidenceRef: rawEntry.evidence_ref ?? rawEntry.evidenceRef ?? provEntry?.evidence_ref ?? null,
    });
  }

  const isUnk = isUnknownSentinel(rawEntry);
  const rawConf = provEntry?.confidence ?? null;
  const confidence = typeof rawConf === 'number' && Number.isFinite(rawConf) ? rawConf : null;
  const rawVer = provEntry?.verification || (isUnk ? 'unknown' : 'unverified');

  return Object.freeze({
    value: isUnk ? 'UNKNOWN' : rawEntry,
    isUnknown: isUnk,
    confidence,
    extractionStatus: isUnk ? 'UNKNOWN' : topLevelStatus || 'extracted',
    verificationStatus: String(rawVer).toLowerCase() === 'verified' ? 'unverified' : String(rawVer),
    origin: provEntry?.origin || (isUnk ? 'unknown' : 'ocr_extracted'),
    notes: provEntry?.notes ?? null,
    evidenceRef: provEntry?.evidence_ref ?? null,
  });
}

/**
 * Extracts a deep-frozen immutable snapshot of all nine canonical OCR fields
 * from POST /ocr/extract response without altering backend keys or values.
 */
export function normalizeOcrExtractResponse(rawResponse) {
  if (!rawResponse || typeof rawResponse !== 'object') return null;

  const frozenRaw = deepFreeze(structuredClone(rawResponse));
  const fieldContainer =
    frozenRaw.fields ||
    frozenRaw.extracted_fields ||
    frozenRaw.extractedFields ||
    frozenRaw.ocr_fields ||
    frozenRaw;
  const provMap = frozenRaw.field_provenance || {};
  const topStatus = frozenRaw.ocr_status || frozenRaw.extraction_status || frozenRaw.status || null;
  const topEvidenceRef = frozenRaw.evidence_ref || frozenRaw.evidenceRef || null;

  const normalizedFields = {};
  for (const def of ALL_OCR_FIELDS) {
    let rawEntry;
    for (const alias of def.aliases) {
      if (fieldContainer && typeof fieldContainer === 'object' && alias in fieldContainer) {
        rawEntry = fieldContainer[alias];
        break;
      }
      if (alias in frozenRaw) {
        rawEntry = frozenRaw[alias];
        break;
      }
    }

    const provEntry =
      provMap[def.key] ||
      def.aliases.map((a) => provMap[a]).find(Boolean) ||
      null;

    const entry = normalizeRawFieldEntry(rawEntry, provEntry, topStatus);
    normalizedFields[def.key] = Object.freeze({
      ...entry,
      evidenceRef: entry.evidenceRef ?? topEvidenceRef,
    });
  }

  return Object.freeze({
    isMock: Boolean(frozenRaw.isMock || frozenRaw.data_source === 'demo_record'),
    status: topStatus ? String(topStatus) : 'EXTRACTED',
    rawText: frozenRaw.raw_text || frozenRaw.rawText || null,
    overallConfidence:
      typeof frozenRaw.confidence === 'number' && Number.isFinite(frozenRaw.confidence)
        ? frozenRaw.confidence
        : null,
    evidenceRef: topEvidenceRef,
    notes: frozenRaw.notes || frozenRaw.message || null,
    fields: Object.freeze(normalizedFields),
    rawResponse: frozenRaw,
  });
}

/**
 * Validates typed user corrections per canonical field type.
 * Explicitly rejects empty strings, UNKNOWN/NOT_APPLICABLE text, and invalid numbers.
 */
export function validateCorrectedValue(fieldDef, rawInput) {
  const str = String(rawInput ?? '').trim();
  if (!str) {
    return { valid: false, error: `${fieldDef.label} cannot be blank. Use "Keep UNKNOWN" if unreadable.` };
  }

  const upper = str.toUpperCase();
  if (upper === 'UNKNOWN' || upper === 'NOT_APPLICABLE' || upper === 'N/A') {
    return {
      valid: false,
      error: `Use the "Keep UNKNOWN" action rather than entering "${str}" as a correction.`,
    };
  }

  if (fieldDef.type === 'year') {
    if (!/^\d{4}$/.test(str)) {
      return { valid: false, error: 'Manufacturing year must be a 4-digit year (1900–2100).' };
    }
    const yearNum = Number(str);
    if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 2100) {
      return { valid: false, error: 'Manufacturing year must be between 1900 and 2100.' };
    }
    return { valid: true, value: yearNum, error: '' };
  }

  if (fieldDef.type === 'positive_number') {
    const num = Number(str);
    if (!Number.isFinite(num) || num <= 0) {
      return { valid: false, error: `${fieldDef.label} must be a positive number greater than 0.` };
    }
    return { valid: true, value: num, error: '' };
  }

  if (str.length > 120) {
    return { valid: false, error: `${fieldDef.label} must be 120 characters or fewer.` };
  }
  return { valid: true, value: str, error: '' };
}

export function createInitialFieldDraft(ocrField) {
  return {
    original_ocr_value: ocrField.value,
    original_ocr_confidence: ocrField.confidence,
    original_ocr_evidence_ref: ocrField.evidenceRef,
    reviewed_value: ocrField.value,
    review_action: 'pending',
    reviewed_at: null,
    origin: ocrField.origin,
    verification: ocrField.verificationStatus,
    confidence: ocrField.confidence,
    manually_corrected: false,
    evidence_ref: ocrField.evidenceRef,
  };
}

export function createInitialReviewDraft(normalizedOcr) {
  if (!normalizedOcr) return null;
  const fields = {};
  for (const def of ALL_OCR_FIELDS) {
    fields[def.key] = createInitialFieldDraft(normalizedOcr.fields[def.key]);
  }
  return {
    non_persistent: true,
    review_completed: false,
    operator_confirmed: false,
    review_status_label: 'Pending human review',
    completed_at: null,
    confirmed_at: null,
    fields,
  };
}

/**
 * Builds an immutable empty/UNKNOWN nine-field baseline so an operator can
 * enter nameplate fields manually when OCR cannot extract fields or no photo
 * is available. Never invents values or marks fields verified.
 */
export function createManualEntryBaseline() {
  const fields = {};
  for (const def of ALL_OCR_FIELDS) {
    fields[def.key] = {
      value: 'UNKNOWN',
      confidence: null,
      ocr_extraction_status: 'UNKNOWN',
      verification_status: 'unknown',
      origin: 'unknown',
      notes: 'Manual nameplate entry started because OCR fields were unavailable.',
      evidence_ref: null,
    };
  }
  return normalizeOcrExtractResponse({
    isMock: false,
    status: 'MANUAL_ENTRY',
    data_source: 'manually_entered',
    raw_text: null,
    confidence: null,
    fields,
  });
}

/**
 * Explicit operator confirmation is a separate action from completing review.
 * It never upgrades an OCR transcription to independently verified data.
 */
export function confirmReviewedDraft(reviewDraft, nowIso = new Date().toISOString()) {
  if (!reviewDraft || !reviewDraft.review_completed) return reviewDraft;
  const allActed = ALL_OCR_FIELDS.every(
    (def) => reviewDraft.fields?.[def.key]?.review_action !== 'pending',
  );
  if (!allActed) return reviewDraft;

  const fields = {};
  for (const def of ALL_OCR_FIELDS) {
    const entry = reviewDraft.fields[def.key];
    fields[def.key] = Object.freeze({
      ...entry,
      verification: entry.review_action === 'keep_unknown' ? 'unknown' : 'operator_confirmed',
    });
  }

  return Object.freeze({
    ...reviewDraft,
    operator_confirmed: true,
    review_status_label: 'Confirmed by operator — not independently verified',
    confirmed_at: nowIso,
    fields: Object.freeze(fields),
  });
}

/** Invalidates a previous confirmation when the operator changes any field. */
export function invalidateOperatorConfirmation(reviewDraft) {
  if (!reviewDraft || !reviewDraft.operator_confirmed) return reviewDraft;
  return {
    ...reviewDraft,
    operator_confirmed: false,
    confirmed_at: null,
    review_status_label: reviewDraft.review_completed
      ? 'Reviewed transcription — confirmation was reset after an edit'
      : 'Pending human review',
  };
}

export function applyFieldReviewAction(ocrField, action, correctedValue = null, nowIso = new Date().toISOString()) {
  if (action === 'accepted') {
    const isUnk = isUnknownSentinel(ocrField.value);
    return {
      original_ocr_value: ocrField.value,
      original_ocr_confidence: ocrField.confidence,
      original_ocr_evidence_ref: ocrField.evidenceRef,
      reviewed_value: ocrField.value,
      review_action: 'accepted',
      reviewed_at: nowIso,
      origin: isUnk ? 'unknown' : 'ocr_extracted',
      verification: isUnk ? 'unknown' : 'unverified',
      confidence: ocrField.confidence,
      manually_corrected: false,
      evidence_ref: ocrField.evidenceRef,
    };
  }

  if (action === 'corrected') {
    return {
      original_ocr_value: ocrField.value,
      original_ocr_confidence: ocrField.confidence,
      original_ocr_evidence_ref: ocrField.evidenceRef,
      reviewed_value: correctedValue,
      review_action: 'corrected',
      reviewed_at: nowIso,
      origin: 'manually_entered',
      verification: 'entered',
      confidence: null,
      manually_corrected: true,
      evidence_ref: ocrField.evidenceRef,
    };
  }

  if (action === 'keep_unknown') {
    return {
      original_ocr_value: ocrField.value,
      original_ocr_confidence: ocrField.confidence,
      original_ocr_evidence_ref: ocrField.evidenceRef,
      reviewed_value: 'UNKNOWN',
      review_action: 'keep_unknown',
      reviewed_at: nowIso,
      origin: 'unknown',
      verification: 'unknown',
      confidence: ocrField.confidence,
      manually_corrected: false,
      evidence_ref: ocrField.evidenceRef,
    };
  }

  // 'reset' returns field back to unmodified original OCR state
  return createInitialFieldDraft(ocrField);
}

export function formatConfidenceDisplay(confidence) {
  if (confidence === null || confidence === undefined || !Number.isFinite(confidence)) {
    return 'Unavailable';
  }
  const pct = confidence <= 1 ? Math.round(confidence * 100) : Math.round(confidence);
  return `${pct}%`;
}
