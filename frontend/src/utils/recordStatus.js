import { PROVENANCE } from '../constants/provenance';

/**
 * Display-only record status. It only upgrades a record when the supplied
 * provenance actually supports the label. Sample records are never presented
 * as real, mobile-captured, or independently verified.
 */
export const RECORD_STATUS = {
  SAMPLE: 'Sample motor record',
  USER_PROVIDED: 'User-provided motor record',
  MANUFACTURER: 'Manufacturer documentation available',
  LAB_REPORT: 'Laboratory report provided',
  INDEPENDENT: 'Independently verified record',
};

const TONES = {
  sample: 'border-orange-500/45 bg-orange-500/10 text-orange-200',
  user: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
  manufacturer: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200',
  lab: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
  independent: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200',
};

function isSampleRecord({ passport, normalized, recommendations, screening, decision, motorIdState, ocrState }) {
  const scenario = recommendations?.scenario || {};
  return Boolean(
    scenario.isDemo ||
      normalized?.isDemo ||
      passport?.demo_scenario ||
      passport?.data_source === 'demo_record' ||
      String(passport?.passport_status || '').toLowerCase().includes('demo') ||
      screening?.evidence_quality?.origin === 'demo_record' ||
      decision?.demo_data_warning ||
      motorIdState?.data?.isMock ||
      ocrState?.data?.isMock,
  );
}

function sourceValue({ passport, recommendations, screening }) {
  return String(
    passport?.data_source ||
      recommendations?.scenario?.data_source ||
      screening?.evidence_quality?.origin ||
      '',
  ).toLowerCase();
}

export function resolveRecordStatus(context = {}) {
  const {
    passport = null,
    normalized = null,
    recommendations = null,
    screening = null,
    decision = null,
    motorIdState = null,
    ocrState = null,
    qrRetrieved = false,
  } = context;

  if (
    isSampleRecord({ passport, normalized, recommendations, screening, decision, motorIdState, ocrState })
  ) {
    const isSyntheticShowcase = Boolean(
      passport?.synthetic_showcase ||
        recommendations?.scenario?.isSyntheticShowcase ||
        String(passport?.demo_scenario || '').startsWith('synthetic_showcase_'),
    );
    return {
      label: isSyntheticShowcase ? 'SYNTHETIC DEMO DATA' : RECORD_STATUS.SAMPLE,
      detail: isSyntheticShowcase
        ? 'Illustrative demonstration scenario only. Composition is unverified and never laboratory verified.'
        : 'Sample values only. The recorded provenance is unverified.',
      tone: 'sample',
      toneClass: TONES.sample,
      provenance: PROVENANCE.UNVERIFIED,
    };
  }

  const evidence = recommendations?.evidence || {};
  const source = sourceValue({ passport, recommendations, screening });
  const manufacturerProvenance = normalized?.identification?.manufacturer?.provenance;

  if (
    normalized?.isVerified ||
    evidence.laboratoryVerified ||
    normalized?.verificationStatus === PROVENANCE.INDEPENDENTLY_VERIFIED ||
    passport?.traceability?.verificationStatus === PROVENANCE.INDEPENDENTLY_VERIFIED
  ) {
    return {
      label: RECORD_STATUS.INDEPENDENT,
      detail: 'Independent evidence has been recorded for this motor record.',
      tone: 'independent',
      toneClass: TONES.independent,
      provenance: PROVENANCE.INDEPENDENTLY_VERIFIED,
    };
  }

  if (
    evidence.evidenceRefPresent ||
    String(passport?.composition_verification_status || '').toLowerCase() === 'laboratory_verified'
  ) {
    return {
      label: RECORD_STATUS.LAB_REPORT,
      detail: 'A laboratory report has been provided; it supports a material finding only.',
      tone: 'lab',
      toneClass: TONES.lab,
      provenance: PROVENANCE.UNVERIFIED,
    };
  }

  if (manufacturerProvenance === PROVENANCE.MANUFACTURER_DECLARED || source === 'manufacturer_declared') {
    return {
      label: RECORD_STATUS.MANUFACTURER,
      detail: 'Declared by the manufacturer in the record; not independently audited.',
      tone: 'manufacturer',
      toneClass: TONES.manufacturer,
      provenance: PROVENANCE.MANUFACTURER_DECLARED,
    };
  }

  if (source === 'manual_input' || source === 'user_provided' || source === 'ocr_extracted') {
    return {
      label: RECORD_STATUS.USER_PROVIDED,
      detail: 'Supplied for this session; it has not been independently verified.',
      tone: 'user',
      toneClass: TONES.user,
      provenance: PROVENANCE.UNVERIFIED,
    };
  }

  if (qrRetrieved) {
    return {
      label: RECORD_STATUS.USER_PROVIDED,
      detail: 'Supplied for this session; it has not been independently verified.',
      tone: 'user',
      toneClass: TONES.user,
      provenance: PROVENANCE.UNVERIFIED,
    };
  }

  return null;
}

export function sampleRecordStatus() {
  return {
    label: RECORD_STATUS.SAMPLE,
    detail: 'Sample values only. The recorded provenance is unverified.',
    tone: 'sample',
    toneClass: TONES.sample,
    provenance: PROVENANCE.UNVERIFIED,
  };
}

export function recordRetrievalDetail(qrRetrieved = false) {
  return qrRetrieved
    ? 'QR-based record retrieval retrieves a stored record; it does not establish how the record was created.'
    : null;
}
