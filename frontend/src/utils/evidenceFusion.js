import { PROVENANCE, PROVENANCE_META } from '../constants/provenance';
import { normalizePassportForDisplay } from './analyzeNormalizer';
import {
  ALL_OCR_FIELDS,
  formatConfidenceDisplay,
  isUnknownSentinel,
} from './ocrReview';

/**
 * Frontend-only evidence fusion for Stage 1 motor identification.
 *
 * It never infers magnet chemistry, internal construction, or a recovery route.
 * A motor photograph is treated as evidence only when an existing service
 * actually identifies a record from a QR marker in that photograph. Nameplate
 * OCR remains an unverified transcription until an operator explicitly confirms
 * the reviewed draft, and operator confirmation is never laboratory verification.
 */

export const OPERATOR_CONFIRMED = 'OPERATOR_CONFIRMED';

export const PHOTO_INCONCLUSIVE_MESSAGE =
  'Motor photograph received. Automatic identification was inconclusive. Review the nameplate information or enter the motor details manually.';

const PHOTO_UNAVAILABLE_MESSAGE =
  'Automatic photograph identification is unavailable. Review the nameplate information or enter the motor details manually.';

const SOURCE_LABELS = {
  PHOTOGRAPH: 'Photograph / QR record retrieval',
  OCR: 'Nameplate OCR',
  OPERATOR: 'Operator-entered',
  OPERATOR_REVIEW: 'Operator review of OCR',
  UNKNOWN: 'Not supplied',
};

const PASSPORT_FIELD_MAP = {
  manufacturer: (display) => display?.identification?.manufacturer,
  model: (display) => display?.identification?.model,
  serial_number: (display) => display?.identification?.serialNumber,
  manufacturing_year: (display) => display?.identification?.manufacturingYear,
  rated_power_kw: (display) => display?.specifications?.ratedPower,
  rated_voltage_v: (display) => display?.specifications?.voltage,
  rated_current_a: (display) => display?.specifications?.current,
  rated_speed_rpm: (display) => display?.specifications?.speed,
  frequency_hz: (display) => display?.specifications?.frequency,
};

function hasValue(value) {
  return !isUnknownSentinel(value) && String(value).trim() !== '';
}

function provenanceLabel(provenance) {
  return PROVENANCE_META[provenance]?.label || 'Record-declared';
}

function numericValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const match = String(value).trim().match(/^-?\d+(?:\.\d+)?$/);
  return match ? Number(match[0]) : null;
}

function comparableValue(value, key) {
  if (!hasValue(value)) return null;
  const raw = String(value).trim();
  const numeric = numericValue(raw);
  if (numeric !== null) {
    if (key === 'rated_power_kw' && /\bW(?:att)?s?\b/i.test(raw) && !/\bkW\b/i.test(raw)) {
      return `kw:${numeric / 1000}`;
    }
    return `num:${numeric}`;
  }
  return `text:${raw.toLowerCase()}`;
}

/**
 * Turns the existing /identify response into an honest photograph status.
 * A 404 from the old, non-existent visual endpoint or a 422 from the real QR
 * endpoint is reported as inconclusive rather than as a fabricated type.
 */
export function normalizeVisualIdentification({ response = null, error = null } = {}) {
  if (error) {
    const status = Number(error?.status || 0);
    const code = String(error?.code || '');
    const serviceUnavailable =
      status >= 500 ||
      ['NETWORK_UNAVAILABLE', 'TIMEOUT', 'SERVER_ERROR', 'IDENTIFICATION_ERROR'].includes(code);

    return Object.freeze({
      status: serviceUnavailable ? 'UNAVAILABLE' : 'INCONCLUSIVE',
      identificationMethod: null,
      motorId: null,
      motorType: null,
      manufacturer: null,
      provenance: PROVENANCE.UNKNOWN,
      confidence: null,
      message: serviceUnavailable ? PHOTO_UNAVAILABLE_MESSAGE : PHOTO_INCONCLUSIVE_MESSAGE,
      serviceUnavailable,
      failureCode: code || null,
    });
  }

  const passport = response?.passport || (response?.motor_id ? response : null);
  if (passport && typeof passport === 'object') {
    const display = normalizePassportForDisplay(passport);
    const motorType = display?.identification?.motorType || { value: null, provenance: PROVENANCE.UNKNOWN };
    const manufacturer =
      display?.identification?.manufacturer || { value: null, provenance: PROVENANCE.UNKNOWN };
    return Object.freeze({
      status: 'IDENTIFIED',
      identificationMethod: 'QR marker in photograph',
      motorId: display?.identification?.motorId?.value || null,
      motorType: hasValue(motorType.value) ? motorType.value : null,
      manufacturer: hasValue(manufacturer.value) ? manufacturer.value : null,
      provenance: motorType.provenance !== PROVENANCE.UNKNOWN
        ? motorType.provenance
        : manufacturer.provenance,
      confidence: null,
      message:
        'A QR marker in the photograph was decoded and matched a motor passport. This is record retrieval, not visual classification or material verification.',
      serviceUnavailable: false,
      failureCode: null,
    });
  }

  const hasServiceEvidence = Boolean(
    response?.evidence_ref || response?.evidenceRef || response?.evidenceRefId,
  );
  const statedType = response?.motorType || response?.motor_type || null;
  if (hasServiceEvidence && hasValue(statedType)) {
    return Object.freeze({
      status: 'IDENTIFIED',
      identificationMethod: String(response?.identificationMethod || 'Model-assisted photograph result'),
      motorId: response?.motorId || response?.motor_id || null,
      motorType: statedType,
      manufacturer: response?.manufacturer || null,
      provenance: response?.provenance || PROVENANCE.ESTIMATED,
      confidence:
        typeof response?.confidence === 'number' && Number.isFinite(response.confidence)
          ? response.confidence
          : null,
      message:
        'A photograph identification service supplied this result. It is not proof of internal construction or magnet composition.',
      serviceUnavailable: false,
      failureCode: null,
    });
  }

  return Object.freeze({
    status: 'INCONCLUSIVE',
    identificationMethod: null,
    motorId: null,
    motorType: null,
    manufacturer: null,
    provenance: PROVENANCE.UNKNOWN,
    confidence: null,
    message: PHOTO_INCONCLUSIVE_MESSAGE,
    serviceUnavailable: false,
    failureCode: null,
  });
}

function passportCandidates(passport) {
  if (!passport) return {};
  const display = normalizePassportForDisplay(passport);
  const candidates = {};
  for (const [key, select] of Object.entries(PASSPORT_FIELD_MAP)) {
    const field = select(display);
    if (field && hasValue(field.value)) {
      candidates[key] = {
        value: field.value,
        source: SOURCE_LABELS.PHOTOGRAPH,
        sourceKind: 'PHOTOGRAPH',
        confidence: null,
        verification: provenanceLabel(field.provenance),
        provenance: field.provenance,
      };
    }
  }
  return candidates;
}

function operatorCandidate(draftEntry, operatorConfirmed) {
  if (!draftEntry || draftEntry.review_action === 'pending') return null;
  if (!hasValue(draftEntry.reviewed_value)) return null;
  const corrected = Boolean(draftEntry.manually_corrected);
  return {
    value: draftEntry.reviewed_value,
    source: corrected ? SOURCE_LABELS.OPERATOR : SOURCE_LABELS.OPERATOR_REVIEW,
    sourceKind: corrected ? 'OPERATOR_ENTERED' : 'OPERATOR_CONFIRMED',
    confidence: null,
    verification: operatorConfirmed ? 'Operator-confirmed' : 'Awaiting operator confirmation',
    provenance: operatorConfirmed ? OPERATOR_CONFIRMED : PROVENANCE.UNVERIFIED,
  };
}

/**
 * Builds one normalized summary across photograph, OCR, and operator sources.
 * Conflicting candidates are retained and surfaced instead of being merged.
 */
export function buildEvidenceSummary({
  motorIdState = null,
  normalizedOcr = null,
  reviewDraft = null,
  passport = null,
} = {}) {
  const photoData = motorIdState?.data || null;
  const photoStatus =
    motorIdState?.status === 'success' && photoData?.status === 'IDENTIFIED'
      ? 'identified'
      : motorIdState?.status === 'unavailable' || photoData?.status === 'UNAVAILABLE'
        ? 'unavailable'
        : 'inconclusive';

  const photo = Object.freeze({
    status: photoStatus,
    method: photoData?.identificationMethod || null,
    motorId: photoData?.motorId || null,
    motorType: photoData?.motorType || null,
    message: photoData?.message || PHOTO_INCONCLUSIVE_MESSAGE,
    confidence: photoData?.confidence ?? null,
    provenance: photoData?.provenance || PROVENANCE.UNKNOWN,
  });

  const fromPassport = passportCandidates(passport);
  const operatorConfirmed = Boolean(reviewDraft?.operator_confirmed);
  const allReviewed = ALL_OCR_FIELDS.every(
    (def) => reviewDraft?.fields?.[def.key]?.review_action !== 'pending',
  );

  const fields = ALL_OCR_FIELDS.map((def) => {
    const ocr = normalizedOcr?.fields?.[def.key] || null;
    const draftEntry = reviewDraft?.fields?.[def.key] || null;
    const candidates = [];

    if (fromPassport[def.key]) candidates.push(fromPassport[def.key]);
    if (ocr && hasValue(ocr.value)) {
      candidates.push({
        value: ocr.value,
        source: SOURCE_LABELS.OCR,
        sourceKind: 'OCR_EXTRACTED',
        confidence: ocr.confidence ?? null,
        verification: 'Unverified transcription',
        provenance: PROVENANCE.OCR_EXTRACTED,
      });
    }
    const operator = operatorCandidate(draftEntry, operatorConfirmed);
    if (operator) candidates.push(operator);

    const distinct = [...new Set(candidates.map((c) => comparableValue(c.value, def.key)).filter(Boolean))];
    const conflict = distinct.length > 1;
    const reviewed = Boolean(draftEntry && draftEntry.review_action !== 'pending');
    const missing = candidates.length === 0;
    const reviewRequired = !missing && (conflict || !reviewed || !operatorConfirmed);
    const selected =
      operator ||
      candidates.find((c) => c.sourceKind === 'OCR_EXTRACTED') ||
      candidates.find((c) => c.sourceKind === 'PHOTOGRAPH') ||
      null;

    return Object.freeze({
      key: def.key,
      label: def.label,
      unit: def.unit || '',
      extractedValue: ocr && hasValue(ocr.value) ? ocr.value : 'UNKNOWN',
      extractedSource: ocr ? SOURCE_LABELS.OCR : SOURCE_LABELS.UNKNOWN,
      confidence: ocr?.confidence ?? null,
      confidenceLabel: formatConfidenceDisplay(ocr?.confidence ?? null),
      verificationStatus: selected?.verification || 'Not supplied',
      reviewRequired,
      conflict,
      missing,
      reviewed,
      selectedValue: selected?.value ?? 'UNKNOWN',
      selectedSource: selected?.source || SOURCE_LABELS.UNKNOWN,
      candidates: Object.freeze(candidates),
    });
  });

  return Object.freeze({
    photo,
    fields: Object.freeze(fields),
    missing: Object.freeze(fields.filter((f) => f.missing).map((f) => f.label)),
    conflicts: Object.freeze(fields.filter((f) => f.conflict)),
    reviewRequired: Object.freeze(fields.filter((f) => f.reviewRequired)),
    operatorConfirmed,
    operatorCanConfirm: Boolean(reviewDraft && allReviewed && !operatorConfirmed),
    allReviewed,
    safetyNote:
      'Photograph, OCR, and operator review do not establish internal motor construction or magnet chemistry. No composition is inferred from these fields.',
  });
}

/**
 * Produces an in-memory passport draft with field-level provenance. Existing
 * passport fields are never overwritten and no payload or database is written.
 */
export function buildPassportDraft({ passport = null, reviewDraft = null } = {}) {
  if (!reviewDraft?.operator_confirmed) return null;

  const reviewedFields = {};
  for (const def of ALL_OCR_FIELDS) {
    const entry = reviewDraft.fields?.[def.key];
    if (!entry || entry.review_action === 'pending') continue;
    if (!hasValue(entry.reviewed_value)) continue;
    reviewedFields[def.key] = Object.freeze({
      value: entry.reviewed_value,
      source: entry.manually_corrected ? SOURCE_LABELS.OPERATOR : SOURCE_LABELS.OPERATOR_REVIEW,
      verification: 'Operator-confirmed',
      provenance: OPERATOR_CONFIRMED,
      confidence: null,
      original_ocr_value: entry.original_ocr_value ?? null,
      reviewed_at: entry.reviewed_at || reviewDraft.confirmed_at || null,
    });
  }

  let base = {};
  if (passport && typeof passport === 'object') {
    try {
      base = structuredClone(passport);
    } catch {
      base = JSON.parse(JSON.stringify(passport));
    }
  }

  return Object.freeze({
    ...base,
    operator_review: Object.freeze({
      status: 'OPERATOR_CONFIRMED_NOT_INDEPENDENTLY_VERIFIED',
      confirmed_at: reviewDraft.confirmed_at || null,
      note: 'Operator-confirmed transcription in local memory only. Not laboratory-verified; stored passport and QR payload were not changed.',
      fields: Object.freeze(reviewedFields),
    }),
  });
}
