/**
 * Display-only helpers that translate internal backend/API wording into short
 * operator language. They never alter stored evidence, backend payloads, or
 * uncertainty sentinels such as UNKNOWN, UNVERIFIED, and NOT_APPLICABLE.
 */

const TECHNICAL_MESSAGE_PATTERN =
  /(\{[\s\S]*\}|JSON\.stringify|FastAPI|Backend|VITE_[A-Z0-9_]+|\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/|https?:\/\/|\/(?:api|analyze|ocr|screening|health|v\d)(?:[A-Za-z0-9_/-]*)\b|\b(?:endpoint|payload|multipart|rule[_-]?id|source_fields|evidence_tier|field_provenance|missing_information|screening_findings|decision_findings|composition[_-]gate|sentinel|core[_-]field|HTTP(?:\s+\d+|\s+status)|API)\b|\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b)/i;

const STATUS_LABELS = {
  inconclusive: 'More inspection needed',
  uncertain: 'Not enough verified information',
  likely_repm: 'Possible permanent magnet motor',
  likely_non_repm: 'Possible non-rare-earth magnet',
  non_repm: 'Possible non-rare-earth magnet',
  ferrite: 'Possible non-rare-earth magnet',
  not_screened: 'Not screened',
  not_run: 'Not run',
  not_started: 'Not started',
  idle: 'Not started',
  pending: 'Pending',
  pending_verification: 'Verification required',
  unconfirmed: 'No verified result yet',
  confirmed: 'Verified',
  success: 'Complete',
  extracted: 'Recorded',
  identified: 'Identified',
  failed: 'Not identified',
  unavailable: 'Unavailable',
  demo_record: 'Sample motor record',
  manual_input: 'Manual entry',
  further_inspection: 'More inspection needed',
  insufficient_information: 'Not enough verified information',
  recommended: 'Suggested next step',
  conditional: 'Possible after verification',
  blocked: 'Not currently suitable with the available information',
  not_confirmed: 'No verified result yet',
  potential_pathway: 'Possible after verification',
  recommended_for_assessment: 'For assessment only',
  confirmed_recovery_route: 'Verified route',
  motor_reuse: 'Motor reuse or repair',
  direct_magnet_recycling: 'Direct magnet recycling',
  rare_earth_recovery: 'Rare-earth material recovery',
  metallurgical_recovery: 'Rare-earth material recovery',
  conventional_recycling: 'Conventional motor recycling',
  non_ree_standard_recovery: 'Conventional motor recycling',
};

const ACTION_LABELS = {
  'QR /analyze': 'QR scan',
  'QR Scan': 'QR scan',
  'QR Payload Lookup': 'QR text lookup',
  'Motor Identification': 'Motor identification',
  'Identification Incomplete': 'Identification incomplete',
  'Manual Screening': 'Physical screening',
};

const EVIDENCE_LABELS = {
  composition_lab_report: 'Professional laboratory material verification',
  laboratory_composition_report: 'Professional laboratory material verification',
  laboratory_composition_analysis: 'Professional laboratory material verification',
  real_non_demo_passport: 'Manufacturer documentation',
  motor_condition_assessment: 'Motor condition assessment',
  composition_verification: 'Material verification status',
  independent_registry_record: 'Verified motor record',
  motor_identification: 'Motor identification',
  magnet_presence_inspection: 'Magnet presence inspection',
  magnet_type_resolution: 'Magnet type confirmation',
  nameplate_photo: 'Nameplate photograph',
  power_and_mass: 'Rated power and motor mass',
  specific_power_data: 'Rated power and motor mass',
  rated_power_kw: 'Rated power',
  motor_mass_kg: 'Motor mass',
};

function preservedSentinels(value) {
  const found = value.match(/\b(UNKNOWN|UNVERIFIED|NOT_APPLICABLE|DEMO)\b/g);
  return found ? [...new Set(found)] : [];
}

export function friendlyMessage(raw, fallback = 'This step could not be completed. Please try again.') {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return fallback;
  if (!TECHNICAL_MESSAGE_PATTERN.test(value)) return value;

  const sentinels = preservedSentinels(value);
  return sentinels.length > 0 ? `${fallback} (${sentinels.join(', ')})` : fallback;
}

export function friendlyStatusLabel(raw, fallback = 'Not assessed') {
  if (raw === null || raw === undefined || String(raw).trim() === '') return fallback;
  const value = String(raw).trim();
  const upper = value.toUpperCase();
  if (upper === 'UNKNOWN') return 'Unknown';
  if (upper === 'UNVERIFIED') return 'Unverified';
  if (upper === 'NOT_APPLICABLE') return 'Not applicable';
  const key = value.toLowerCase();
  if (STATUS_LABELS[key]) return STATUS_LABELS[key];
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function friendlyActionLabel(raw, fallback = 'Session activity') {
  if (!raw) return fallback;
  const value = String(raw).trim();
  if (ACTION_LABELS[value]) return ACTION_LABELS[value];
  return friendlyMessage(value.replace(/_/g, ' '), fallback);
}

export function friendlyEvidenceLabel(raw, fallback = 'Additional verification') {
  if (!raw) return fallback;
  const value = String(raw).trim();
  if (EVIDENCE_LABELS[value]) return EVIDENCE_LABELS[value];
  const cleaned = value
    .replace(/_/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return friendlyMessage(cleaned, fallback);
}

export function friendlyEvidenceTier(evidenceQuality = {}) {
  const origin = String(evidenceQuality.origin || '').toLowerCase();
  const tier = String(evidenceQuality.overall_tier || evidenceQuality.tier || '').toLowerCase();
  if (origin === 'demo_record') return 'Sample motor record';
  if (tier.includes('laboratory')) return 'Laboratory verification recorded';
  if (tier.includes('unverified') || tier.includes('estimated')) return 'Not verified';
  if (tier.includes('verified')) return 'Verified record';
  if (tier) return friendlyStatusLabel(tier);
  return 'Unavailable';
}

/**
 * Short operator summaries derived from structured screening/decision status.
 * The verbose raw explanation strings are intentionally not rendered because
 * they expose internal rule findings and metadata.
 */
export function friendlyScreeningSummary(screening = null, fallback = 'Screening result is available.') {
  if (!screening) return fallback;
  const raw = String(screening.screening_status || '').toLowerCase();
  if (!raw || raw === 'not_screened' || raw === 'not_run') {
    return 'No screening result is available yet.';
  }

  const evidence = friendlyEvidenceTier(screening.evidence_quality || {});
  const prefix = evidence && evidence !== 'Unavailable' ? `${evidence}. ` : '';

  if (raw.includes('likely_repm')) {
    return `${prefix}Screening suggests a possible rare-earth magnet. Material verification is still needed.`;
  }
  if (raw.includes('ferrite') || raw.includes('non_repm')) {
    return `${prefix}Screening suggests a possible non-rare-earth magnet. Material verification is still needed.`;
  }
  if (raw.includes('inconclusive') || raw.includes('uncertain') || raw.includes('insufficient')) {
    return `${prefix}Not enough verified information. More inspection is needed before choosing a route.`;
  }
  return `${prefix}Screening status: ${friendlyStatusLabel(screening.screening_status, 'Unavailable')}. Material verification is still needed.`;
}

export function friendlyDecisionSummary(decision = null, fallback = 'Complete the three stages to see why a route is suggested.') {
  if (!decision) return fallback;

  const pathway = friendlyStatusLabel(decision.recommended_pathway, 'Not available');
  const parts = [];

  if (decision.demo_data_warning) {
    parts.push('Sample values are for illustration only.');
  }
  if (String(decision.decision_status || '').toLowerCase().includes('insufficient')) {
    parts.push('Not enough verified information is available to choose a route.');
  }

  const required = Array.isArray(decision.required_additional_evidence)
    ? decision.required_additional_evidence
    : [];
  if (required.length > 0) {
    parts.push('Verification is still required before any material claim.');
  }

  if (parts.length === 0) {
    parts.push('This guidance follows the recorded screening information.');
  }

  return `${pathway}: ${parts.join(' ')} Magnet material remains unverified unless independent evidence is supplied.`;
}
