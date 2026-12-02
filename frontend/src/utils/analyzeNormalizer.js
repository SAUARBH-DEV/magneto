import { PROVENANCE } from '../constants/provenance';
import { friendlyMessage, friendlyStatusLabel } from './userMessages';

/**
 * Maps backend `field_provenance[key]` + raw field value into one of the 6
 * frontend provenance states without inventing or upgrading verification.
 */
export function mapBackendFieldProvenance(provEntry, rawValue) {
  if (rawValue === null || rawValue === undefined) return PROVENANCE.UNKNOWN;
  if (typeof rawValue === 'string') {
    const upper = rawValue.trim().toUpperCase();
    if (!upper || upper === 'UNKNOWN' || upper === 'NOT_APPLICABLE') return PROVENANCE.UNKNOWN;
    if (upper === 'UNVERIFIED') return PROVENANCE.UNVERIFIED;
  }

  const verification = String(provEntry?.verification || '').toLowerCase();
  const origin = String(provEntry?.origin || '').toLowerCase();

  if (verification === 'unknown') return PROVENANCE.UNKNOWN;
  if (origin === 'demo_record') return PROVENANCE.UNVERIFIED;
  if (verification === 'verified' || verification === 'independently_verified') {
    return PROVENANCE.INDEPENDENTLY_VERIFIED;
  }
  if (origin === 'manufacturer_declared') return PROVENANCE.MANUFACTURER_DECLARED;
  if (origin === 'ocr_extracted') return PROVENANCE.OCR_EXTRACTED;
  if (origin === 'estimated') return PROVENANCE.ESTIMATED;
  if (!provEntry || (!verification && !origin)) return PROVENANCE.UNKNOWN;
  return PROVENANCE.UNVERIFIED;
}

function makeBackendField(passport, key, { unit = '', booleanLabels = null } = {}) {
  const raw = passport?.[key];
  const provEntry = passport?.field_provenance?.[key] || null;
  const provenance = mapBackendFieldProvenance(provEntry, raw);

  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { value: null, provenance: PROVENANCE.UNKNOWN, note: provEntry?.notes || null };
  }

  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (upper === 'UNKNOWN') {
      return { value: 'Unknown', provenance: PROVENANCE.UNKNOWN, note: provEntry?.notes || null };
    }
    if (upper === 'UNVERIFIED') {
      return { value: 'Unverified', provenance: PROVENANCE.UNVERIFIED, note: provEntry?.notes || null };
    }
    if (upper === 'NOT_APPLICABLE') {
      return { value: 'Not applicable', provenance: PROVENANCE.UNKNOWN, note: provEntry?.notes || null };
    }
    return { value: raw, provenance, note: provEntry?.notes || null };
  }

  if (typeof raw === 'boolean' && booleanLabels) {
    return {
      value: raw ? booleanLabels[0] : booleanLabels[1],
      provenance,
      note: provEntry?.notes || null,
    };
  }

  return {
    value: unit ? `${raw} ${unit}` : String(raw),
    provenance,
    note: provEntry?.notes || null,
  };
}

function fromNestedField(fieldObj, fallbackProvenance = PROVENANCE.UNKNOWN) {
  if (!fieldObj || typeof fieldObj !== 'object') {
    return { value: null, provenance: PROVENANCE.UNKNOWN, note: null };
  }
  const val = fieldObj.value;
  if (val === null || val === undefined || String(val).trim() === '') {
    return { value: null, provenance: PROVENANCE.UNKNOWN, note: null };
  }
  return {
    value: String(val),
    provenance: fieldObj.provenance || fallbackProvenance,
    note: null,
  };
}

/**
 * Normalizes either:
 *   1. Real FastAPI `/analyze` `passport` object (flat snake_case + `field_provenance`)
 *   2. Legacy nested demo passport object (`DEMO_PASSPORTS`)
 * into structured display groups A–F without inventing missing fields.
 */
export function normalizePassportForDisplay(passport) {
  if (!passport || typeof passport !== 'object') return null;

  const isBackendShape =
    'motor_id' in passport ||
    'field_provenance' in passport ||
    'rated_power_kw' in passport ||
    'magnet_type' in passport;

  if (!isBackendShape) {
    const motorId = fromNestedField(passport.motorIdentification?.motorId);
    const manufacturer = fromNestedField(passport.motorIdentification?.manufacturer);
    const model = fromNestedField(passport.motorIdentification?.model);
    const motorType = fromNestedField(passport.motorIdentification?.motorType);
    const isDemo = Boolean(passport.isMock);
    const rawVer = passport.traceability?.verificationStatus || PROVENANCE.UNKNOWN;

    return {
      isBackendShape: false,
      isDemo,
      isVerified: !isDemo && rawVer === PROVENANCE.INDEPENDENTLY_VERIFIED,
      verificationStatus: isDemo ? PROVENANCE.UNVERIFIED : rawVer,
      passportStatusLabel: isDemo ? 'Sample motor record' : passport.traceability?.passportStatus || null,
      compositionVerificationLabel: isDemo
        ? 'unverified'
        : passport.traceability?.verificationStatus
          ? String(rawVer).toLowerCase()
          : null,
      identification: {
        motorId,
        manufacturer,
        model,
        motorType,
        manufacturingYear: { value: null, provenance: PROVENANCE.UNKNOWN },
        serialNumber: { value: null, provenance: PROVENANCE.UNKNOWN },
        identificationMethod: isDemo
          ? { value: 'Sample record lookup', provenance: PROVENANCE.UNVERIFIED }
          : fromNestedField(passport.motorIdentification?.identificationMethod),
      },
      specifications: {
        ratedPower: fromNestedField(passport.electricalPhysical?.ratedPower),
        voltage: fromNestedField(passport.electricalPhysical?.voltage),
        current: fromNestedField(passport.electricalPhysical?.current),
        speed: fromNestedField(passport.electricalPhysical?.speed),
        frequency: fromNestedField(passport.electricalPhysical?.frequency),
        motorMass: fromNestedField(passport.electricalPhysical?.motorMass),
        powerDensity: { value: null, provenance: PROVENANCE.UNKNOWN },
      },
      magnet: {
        permanentMagnetPresent: { value: null, provenance: PROVENANCE.UNKNOWN },
        magnetType: fromNestedField(passport.permanentMagnet?.magnetFamily),
        magnetComposition: fromNestedField(passport.permanentMagnet?.composition),
        magnetGrade: fromNestedField(passport.permanentMagnet?.grade),
        magnetMass: fromNestedField(passport.permanentMagnet?.magnetMass),
        numberOfMagnets: fromNestedField(passport.permanentMagnet?.quantity),
        magnetLocation: fromNestedField(passport.permanentMagnet?.magnetLocation),
        magnetCoating: fromNestedField(passport.permanentMagnet?.coating),
        magnetFixation: fromNestedField(passport.permanentMagnet?.fixation),
        compositionVerificationStatus: isDemo
          ? { value: 'unverified', provenance: PROVENANCE.UNVERIFIED }
          : fromNestedField(passport.permanentMagnet?.compositionVerificationStatus),
      },
      traceability: {
        dataSource: fromNestedField({
          value: passport.traceability?.sourceInformation,
          provenance: isDemo ? PROVENANCE.UNVERIFIED : rawVer,
        }),
        passportStatus: isDemo
          ? { value: 'Sample motor record', provenance: PROVENANCE.UNVERIFIED }
          : fromNestedField({ value: passport.traceability?.passportStatus, provenance: rawVer }),
        demoScenario: isDemo
          ? { value: 'isolated_mock_fixture', provenance: PROVENANCE.UNVERIFIED }
          : { value: null, provenance: PROVENANCE.UNKNOWN },
        lastUpdated: fromNestedField({
          value: passport.traceability?.lastUpdated,
          provenance: isDemo ? PROVENANCE.UNVERIFIED : rawVer,
        }),
        provenanceNote: passport.traceability?.dataProvenance || null,
        rawFieldProvenance: null,
      },
      verification: {
        screeningStatus: isDemo
          ? { value: 'not_screened', provenance: PROVENANCE.UNVERIFIED }
          : fromNestedField(passport.verification?.screeningStatus),
        coggingObservation: isDemo
          ? { value: 'not_tested', provenance: PROVENANCE.UNVERIFIED }
          : fromNestedField(passport.verification?.coggingObservation),
        compositionVerificationStatus: isDemo
          ? { value: 'unverified', provenance: PROVENANCE.UNVERIFIED }
          : fromNestedField(passport.verification?.compositionVerificationStatus),
      },
      disassembly: {
        documentation: fromNestedField(passport.traceability?.disassemblyDocumentation),
        steps: Array.isArray(passport.traceability?.disassemblyInformation)
          ? passport.traceability.disassemblyInformation.filter(Boolean)
          : [],
        recyclingRecommendation: { value: null, provenance: PROVENANCE.UNKNOWN },
        statusLabel: passport.traceability?.disassemblyStatus || (isDemo ? 'Sample record · unverified' : null),
      },
    };
  }

  // Exact FastAPI `/analyze` response mapping
  const isDemo = Boolean(
    passport.data_source === 'demo_record' ||
      String(passport.passport_status || '').toLowerCase().includes('demo') ||
      passport.demo_scenario,
  );
  const compVerRaw = passport.composition_verification_status
    ? String(passport.composition_verification_status).toLowerCase()
    : '';
  const isVerified = !isDemo && compVerRaw === 'verified';
  const overallStatus = isVerified
    ? PROVENANCE.INDEPENDENTLY_VERIFIED
    : compVerRaw || isDemo
      ? PROVENANCE.UNVERIFIED
      : PROVENANCE.UNKNOWN;

  const disassemblySteps = Array.isArray(passport.disassembly_information)
    ? passport.disassembly_information.filter(Boolean)
    : passport.disassembly_information && String(passport.disassembly_information).trim() !== ''
      ? [String(passport.disassembly_information)]
      : [];

  return {
    isBackendShape: true,
    isDemo,
    isVerified,
    verificationStatus: overallStatus,
    passportStatusLabel: passport.passport_status || null,
    compositionVerificationLabel: passport.composition_verification_status || null,
    identification: {
      motorId: makeBackendField(passport, 'motor_id'),
      manufacturer: makeBackendField(passport, 'manufacturer'),
      model: makeBackendField(passport, 'model'),
      motorType: makeBackendField(passport, 'motor_type'),
      manufacturingYear: makeBackendField(passport, 'manufacturing_year'),
      serialNumber: makeBackendField(passport, 'serial_number'),
      identificationMethod: makeBackendField(passport, 'identification_method'),
    },
    specifications: {
      ratedPower: makeBackendField(passport, 'rated_power_kw', { unit: 'kW' }),
      voltage: makeBackendField(passport, 'rated_voltage_v', { unit: 'V' }),
      current: makeBackendField(passport, 'rated_current_a', { unit: 'A' }),
      speed: makeBackendField(passport, 'rated_speed_rpm', { unit: 'RPM' }),
      frequency: makeBackendField(passport, 'frequency_hz', { unit: 'Hz' }),
      motorMass: makeBackendField(passport, 'motor_mass_kg', { unit: 'kg' }),
      powerDensity: makeBackendField(passport, 'power_density_w_per_kg', { unit: 'W/kg' }),
    },
    magnet: {
      permanentMagnetPresent: makeBackendField(passport, 'permanent_magnet_present', {
        booleanLabels: ['Yes (true)', 'No (false)'],
      }),
      magnetType: makeBackendField(passport, 'magnet_type'),
      magnetComposition: makeBackendField(passport, 'magnet_composition'),
      magnetGrade: makeBackendField(passport, 'magnet_grade'),
      magnetMass: makeBackendField(passport, 'magnet_mass_g', { unit: 'g' }),
      numberOfMagnets: makeBackendField(passport, 'number_of_magnets'),
      magnetLocation: makeBackendField(passport, 'magnet_location'),
      magnetCoating: makeBackendField(passport, 'magnet_coating'),
      magnetFixation: { value: null, provenance: PROVENANCE.UNKNOWN },
      compositionVerificationStatus: makeBackendField(passport, 'composition_verification_status'),
    },
    traceability: {
      dataSource: makeBackendField(passport, 'data_source'),
      passportStatus: makeBackendField(passport, 'passport_status'),
      demoScenario: makeBackendField(passport, 'demo_scenario'),
      lastUpdated: makeBackendField(passport, 'last_updated'),
      provenanceNote: null,
      rawFieldProvenance: passport.field_provenance || null,
    },
    verification: {
      screeningStatus: makeBackendField(passport, 'screening_status'),
      coggingObservation: makeBackendField(passport, 'cogging_observation'),
      compositionVerificationStatus: makeBackendField(passport, 'composition_verification_status'),
    },
    disassembly: {
      documentation: makeBackendField(passport, 'disassembly_information'),
      steps: disassemblySteps,
      recyclingRecommendation: makeBackendField(passport, 'recycling_recommendation'),
      statusLabel:
        disassemblySteps.length > 0
          ? isDemo
            ? 'Sample record · unverified'
            : 'PROVIDED'
          : 'MISSING',
    },
  };
}

/* ------------------------------------------------------------------------- *
 * Material-aware recommendation display normalization
 * ------------------------------------------------------------------------- *
 * The additive recommendation response is translated into operator language
 * here. Internal identifiers, status codes, and raw decision summaries are
 * never passed through to the UI.
 */

const RECOMMENDATION_SENTINELS = new Set(['UNKNOWN', 'UNVERIFIED', 'NOT_APPLICABLE', 'NONE']);

const PATHWAY_LABELS = {
  motor_reuse_remanufacturing: 'Motor reuse or repair',
  direct_magnet_recycling: 'Direct magnet recycling',
  rare_earth_recovery: 'Rare-earth material recovery',
  further_inspection: 'More inspection needed',
  conventional_motor_recycling: 'Conventional motor recycling',
};

const DECISION_STATUS_LABELS = {
  insufficient_information: 'Not enough verified information',
  potential_pathway: 'Possible after verification',
  recommended_for_assessment: 'For assessment only',
  confirmed_recovery_route: 'Verified route',
};

const TEST_STATUS_LABELS = {
  recommended: 'Suggested next step',
  conditional: 'Possible after verification',
  blocked: 'Not currently suitable with the available information',
  not_needed: 'Not needed',
  not_applicable: 'Not applicable',
};

const PATHWAY_STATUS_LABELS = {
  recommended: 'Suggested next step',
  conditional: 'Possible after verification',
  blocked: 'Not currently suitable with the available information',
  not_selected: 'Not selected',
  not_applicable: 'Not applicable',
};

const CONFIRMATION_LABELS = {
  not_confirmed: 'No verified result yet',
  recommended_for_assessment: 'For assessment only',
  confirmed_recovery_route: 'Verified route',
  not_applicable: 'Not applicable',
};

const TEST_PRIORITY_LABELS = {
  immediate: 'Next step',
  after_sample_access: 'After a magnet sample is available',
  conditional: 'Possible after verification',
  deferred: 'Later',
};

const TEST_LABELS = {
  VISUAL_INSPECTION: 'Visual inspection',
  COGGING_TEST: 'Physical magnet-presence check (cogging)',
  SPECIFIC_POWER_SCREENING: 'Motor rating consistency check',
  XRF_MATERIAL_ANALYSIS: 'Laboratory elemental screening (XRF)',
  XRD_PHASE_ANALYSIS: 'Laboratory phase analysis (XRD)',
};

const TEST_COPY = {
  VISUAL_INSPECTION: {
    reason: 'Record the motor identity, visible condition, and safe access on a real motor.',
    purpose: 'Provides inspection notes only; it cannot identify magnet material.',
  },
  COGGING_TEST: {
    reason: 'Record whether rotation feels uneven when safely turned by hand (supports presence screening only; cannot identify chemistry).',
    purpose: 'May indicate permanent-magnet presence; it does not verify NdFeB, SmCo, or Ferrite chemistry.',
  },
  SPECIFIC_POWER_SCREENING: {
    reason: 'Check numerical consistency of rated power and motor mass recorded for this motor.',
    purpose: 'Screening consistency indicator only; it never establishes magnet presence or chemistry.',
  },
  XRF_MATERIAL_ANALYSIS: {
    reason: 'Conditional elemental screening on an accessible exposed magnet surface (subject to coating and geometry limits; cannot inspect sealed motors).',
    purpose: 'Identifies elemental composition of a sampled or exposed magnet surface for laboratory review.',
  },
  XRD_PHASE_ANALYSIS: {
    reason: 'Conditional crystalline phase verification requiring a suitable extracted, representative sample (not sealed-motor testing).',
    purpose: 'Verifies crystalline phase on a representative laboratory sample.',
  },
};

const PATHWAY_COPY = {
  motor_reuse_remanufacturing: 'Only after motor condition and material information are verified.',
  direct_magnet_recycling: 'Requires confirmed magnet type and safe access to the magnets.',
  rare_earth_recovery: 'Requires professional laboratory verification of magnet composition.',
  further_inspection: 'Inspect the motor and record what can be confirmed before choosing a route.',
  conventional_motor_recycling: 'Only after the motor is checked for safe processing.',
};

const EVIDENCE_ORIGIN_LABELS = {
  manually_entered: 'Operator entry',
  laboratory_verified: 'Laboratory verification recorded',
  estimated: 'Estimate',
};

const EVIDENCE_VERIFICATION_LABELS = {
  verified: 'Verified',
  entered: 'Entered',
  estimated: 'Estimated',
};

const SAMPLE_STATUS_LABELS = {
  unknown: 'Not recorded',
  accessible_exposed_magnet_surface: 'Exposed magnet surface available',
  extracted_sample_available: 'Magnet sample available',
  no_sample_access: 'No magnet sample available',
};

const SAMPLE_BASIS_LABELS = {
  not_provided: 'No inspection evidence supplied',
  explicit_evidence: 'Inspection evidence supplied',
};

const DATA_SOURCE_LABELS = {
  demo_record: 'Sample / Synthetic demo record',
  operational_record: 'Operational record',
  passport: 'Passport record',
  qr_passport: 'QR passport record',
  ocr_extracted: 'Nameplate OCR draft (unverified)',
  manually_entered: 'Operator-entered draft (unverified)',
  manufacturer_declared: 'Manufacturer-declared (not laboratory verified)',
};

const COGGING_LABELS = {
  observed: 'Observed',
  not_observed: 'Not observed',
  inconclusive: 'Inconclusive',
  not_supplied: 'Not supplied',
  not_tested: 'Not tested',
};

function textValue(value, fallback = 'Not supplied') {
  if (value === null || value === undefined || String(value).trim() === '') return fallback;
  const text = String(value).trim();
  if (text === 'UNKNOWN') return 'Unknown';
  if (text === 'UNVERIFIED') return 'Unverified';
  if (text === 'NOT_APPLICABLE') return 'Not applicable';
  return friendlyMessage(text, fallback);
}

function upperValue(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function labelFromMap(map, value, fallback = 'Not specified') {
  if (value === null || value === undefined || String(value).trim() === '') return fallback;
  const key = String(value);
  return map[key] || textValue(value, fallback);
}

function plainOperatorText(value, fallback) {
  let text = friendlyMessage(value, fallback);
  text = text
    .replace(/Baghel et al\.\s*\(2025\)[^.]*\./gi, '')
    .replace(/\bDOI\s*:?\s*[\d.-]+/gi, '')
    .replace(/\bnon[- ]?REPM\b/gi, 'non-rare-earth magnet')
    .replace(/\bREPM\b/gi, 'permanent magnet motor')
    .replace(/\b\d+(?:\.\d+)?\s*W\/(?:kg|g)\b/gi, '')
    .replace(/\blaboratory composition verification\b/gi, 'professional laboratory material verification')
    .replace(/\bsample accessibility\b|\bsample[- ]access\b/gi, 'magnet sample availability')
    .replace(/\bfurther inspection\b/gi, 'more inspection needed')
    .replace(/\binsufficient information\b/gi, 'not enough verified information')
    .replace(/\b(?:rule[_-]?id|endpoint|payload|snake_case|HTTP|API|JSON|multipart|threshold)\b/gi, 'record')
    .replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, (token) => token.replace(/_/g, ' '));
  return text.replace(/\s{2,}/g, ' ').trim() || fallback;
}

/** Shared display sanitizer for operator-facing reason text. */
export function friendlyOperatorText(value, fallback = 'Not supplied') {
  return plainOperatorText(value, fallback);
}

function operatorRequirementTitle(title) {
  const value = String(title || '').toLowerCase();
  if (/composition|laboratory|lab assay|element/.test(value)) {
    return 'Professional laboratory material verification';
  }
  if (/non[- ]?demo|real motor|operational/.test(value)) return 'Confirm a real motor record';
  if (/condition/.test(value)) return 'Record motor condition';
  if (/magnet presence|permanent magnet/.test(value)) return 'Confirm magnet presence';
  if (/magnet type/.test(value)) return 'Confirm magnet type';
  return plainOperatorText(title, 'Additional verification');
}

function toneForStatus(status, kind = 'test') {
  if (status === 'recommended') return 'positive';
  if (status === 'conditional') return 'caution';
  if (status === 'blocked' || status === 'no_sample_access') return 'negative';
  if (kind === 'pathway' && status === 'not_selected') return 'muted';
  return 'muted';
}

function classifyMaterialLabel(value) {
  const upper = upperValue(value);
  if (!upper || RECOMMENDATION_SENTINELS.has(upper)) return null;
  if (/MIX(?:ED)?|HYBRID|COMPOSITE|MULTI[-\s]?MATERIAL|MULTIMATERIAL/.test(upper)) return 'mixed';

  const classes = new Set();
  if (/ND[-\s]*FEB|NDFEB|SMCO/.test(upper)) classes.add('rareEarth');
  if (/FERRITE|ALNICO|CERAMIC|OTHER/.test(upper)) classes.add('nonRareEarth');
  if (classes.size > 1) return 'mixed';
  if (classes.has('rareEarth')) return 'rareEarth';
  if (classes.has('nonRareEarth')) return 'nonRareEarth';
  return 'unrecognized';
}

function normalizeMaterialCategory(assessment) {
  const typeClass = classifyMaterialLabel(assessment.magnet_type);
  const compositionClass = classifyMaterialLabel(assessment.magnet_composition);
  const classes = [typeClass, compositionClass].filter(Boolean);
  const distinct = [...new Set(classes)];
  const mixedByLabel =
    distinct.length > 1 || distinct.includes('mixed') || distinct.includes('unrecognized');
  const presenceIsFalse = assessment.permanent_magnet_present === false;
  const magnetMass = Number(assessment.magnet_mass_g);
  const conflictingPresence =
    presenceIsFalse &&
    (distinct.some((item) => item === 'rareEarth' || item === 'nonRareEarth') ||
      (Number.isFinite(magnetMass) && magnetMass > 0));

  let categoryKey = 'unknown';
  if (mixedByLabel || conflictingPresence) categoryKey = 'mixed';
  else if (distinct.includes('rareEarth')) categoryKey = 'rareEarth';
  else if (distinct.includes('nonRareEarth')) categoryKey = 'nonRareEarth';
  else if (presenceIsFalse) categoryKey = 'noMagnet';

  const categoryLabels = {
    rareEarth: {
      label: 'Possible rare-earth magnet',
      note: 'The declared rare-earth magnet type is a candidate only. Professional laboratory material verification is needed before claiming rare-earth recovery.',
    },
    nonRareEarth: {
      label: 'Possible non-rare-earth magnet',
      note: 'The declared non-rare-earth magnet type is a candidate, not laboratory verification.',
    },
    noMagnet: {
      label: 'No permanent magnet declared',
      note: 'The record states that no permanent magnet is present. This remains a declaration unless independently documented.',
    },
    unknown: {
      label: 'Magnet material not yet identified',
      note: 'Unknown is not the same as “no magnet”. Inspect or document magnet presence and type before choosing a route.',
    },
    mixed: {
      label: 'Mixed or conflicting material information',
      note: 'Mixed, unrecognized, or conflicting declarations must be resolved before one material route can be selected.',
    },
  };

  const declaredValue =
    typeClass && typeClass !== 'unrecognized' && typeClass !== 'mixed'
      ? assessment.magnet_type
      : compositionClass && compositionClass !== 'unrecognized' && compositionClass !== 'mixed'
        ? assessment.magnet_composition
        : null;

  const declaredLabel =
    categoryKey === 'noMagnet'
      ? 'No permanent magnet'
      : categoryKey === 'mixed'
        ? 'Mixed or conflicting declaration'
        : declaredValue
          ? textValue(declaredValue, 'Unknown')
          : 'Unknown';

  return { categoryKey, ...categoryLabels[categoryKey], declaredLabel };
}

function normalizeEvidence(assessment, scenario) {
  const isDemo = Boolean(scenario.is_demo);
  const status = upperValue(assessment.composition_verification_status);
  const laboratoryVerified = !isDemo && assessment.laboratory_verified === true;
  const evidenceRefPresent = !isDemo && assessment.evidence_ref_present === true;

  let provenance = PROVENANCE.UNKNOWN;
  let statusLabel = 'Not determined';
  if (isDemo) {
    provenance = PROVENANCE.UNVERIFIED;
    statusLabel = 'Not independently verified';
  } else if (laboratoryVerified) {
    provenance = PROVENANCE.INDEPENDENTLY_VERIFIED;
    statusLabel = 'Laboratory evidence recorded';
  } else if (status === 'LABORATORY_VERIFIED') {
    provenance = PROVENANCE.UNVERIFIED;
    statusLabel = 'Verification incomplete';
  } else if (status === 'NOT_APPLICABLE') {
    statusLabel = 'Not applicable';
  } else if (status === 'UNKNOWN') {
    statusLabel = 'Unknown';
  } else if (status) {
    provenance = PROVENANCE.UNVERIFIED;
    statusLabel = 'Declared in passport — unverified';
  }

  return {
    statusLabel,
    provenance,
    laboratoryVerified,
    evidenceRefPresent,
    evidenceReferenceLabel: isDemo
      ? 'Not available for sample record'
      : evidenceRefPresent
        ? 'Evidence reference recorded'
        : 'No evidence reference',
    note: laboratoryVerified
      ? 'Laboratory verification supports a material profile only; it does not by itself confirm a recovery route.'
      : isDemo
        ? 'Sample values are illustrative and cannot support a laboratory or operational claim.'
        : 'Declared values and screening observations do not confirm magnet chemistry.',
  };
}

const PATHWAY_STATUS_EXPLANATIONS = {
  recommended: 'Suggested because it is the strongest supported next step in this response.',
  conditional: 'Possible after verification; the listed evidence gaps still apply.',
  blocked: 'Not currently suitable with the available information.',
  not_selected: 'Not selected for this motor record.',
  not_applicable: 'Not applicable to this motor record.',
};

const NEXT_ACTION_LIBRARY = [
  {
    match: /real non[- ]?demo|operational (?:motor )?(?:record|passport)|use a real passport/i,
    title: 'Add manufacturer documentation',
    detail: 'Attach documentation that identifies the actual motor and its declared details.',
  },
  {
    match: /condition|insulation|functional|bearing/i,
    title: 'Record motor inspection findings',
    detail: 'Note condition, insulation, bearings, and any functional test result.',
  },
  {
    match: /magnet presence|no permanent magnet/i,
    title: 'Confirm whether a permanent magnet is present',
    detail: 'Record the result of a safe physical check, including a no-magnet finding.',
  },
  {
    match: /magnet type/i,
    title: 'Confirm whether a permanent magnet is present',
    detail: 'Record whether a magnet is present and what type is declared.',
  },
  {
    match: /laboratory|composition report|lab report/i,
    title: 'Arrange professional material analysis',
    detail: 'Have a suitable sample examined by a professional laboratory.',
  },
  {
    match: /laboratory|composition report|lab report/i,
    title: 'Attach the laboratory report',
    detail: 'Add the report to the motor passport when it is available.',
  },
  {
    match: /process|feasibility|suitability/i,
    title: 'Assess recovery process suitability',
    detail: 'Check route readiness after material and condition evidence is recorded.',
  },
];

function deriveNextActions(raw) {
  const actions = [];
  const add = (title, detail) => {
    if (title && !actions.some((action) => action.title === title)) {
      actions.push({ title, detail });
    }
  };

  const requirements = Array.isArray(raw?.verification_requirements) ? raw.verification_requirements : [];
  requirements.forEach((requirement) => {
    const title = String(requirement?.title || '');
    NEXT_ACTION_LIBRARY.filter((entry) => entry.match.test(title)).forEach((entry) =>
      add(entry.title, entry.detail),
    );
  });

  const tests = Array.isArray(raw?.recommended_tests) ? raw.recommended_tests : [];
  if (
    tests.some(
      (test) =>
        String(test?.test_id || '').toUpperCase() === 'VISUAL_INSPECTION' &&
        ['recommended', 'conditional'].includes(String(test?.status || '')),
    )
  ) {
    add('Record motor inspection findings', 'Note visible condition, labels, and safe access on the actual motor.');
  }
  if (
    tests.some(
      (test) =>
        String(test?.test_id || '').toUpperCase() === 'COGGING_TEST' &&
        ['recommended', 'conditional'].includes(String(test?.status || '')),
    )
  ) {
    add('Confirm whether a permanent magnet is present', 'Record the result of a safe physical check.');
  }
  const laboratoryReportNeeded = requirements.some((requirement) =>
    /laboratory|composition report|lab report/i.test(String(requirement?.title || '')),
  );
  const laboratoryTestSuggested = tests.some(
    (test) =>
      ['XRF_MATERIAL_ANALYSIS', 'XRD_PHASE_ANALYSIS'].includes(String(test?.test_id || '').toUpperCase()) &&
      ['recommended', 'conditional'].includes(String(test?.status || '')),
  );
  if (laboratoryReportNeeded || laboratoryTestSuggested) {
    add('Arrange professional material analysis', 'Have a suitable sample examined by a professional laboratory.');
    if (laboratoryReportNeeded) {
      add('Attach the laboratory report', 'Add the report to the motor passport when it is available.');
    }
  }

  const pathways = Array.isArray(raw?.recovery_pathways) ? raw.recovery_pathways : [];
  if (pathways.some((pathway) => ['conditional', 'blocked'].includes(String(pathway?.status || '')))) {
    add('Assess recovery process suitability', 'Check route readiness after material and condition evidence is recorded.');
  }

  if (actions.length === 0) {
    add(
      plainOperatorText(raw?.recommended_next_action?.title, 'Record the next missing evidence'),
      'Record the evidence identified by this recommendation response.',
    );
  }

  return actions.slice(0, 6);
}

function verificationMessageFor(material, evidence) {
  const status = upperValue(evidence.statusLabel || evidence.evidenceStatus);
  if (evidence.laboratoryVerified) {
    return 'A laboratory report has been recorded. It supports a material finding only; it does not select a recovery route.';
  }
  if (material.categoryKey === 'noMagnet' || status === 'NOT_APPLICABLE') {
    return 'No permanent magnet is declared for this motor. Not applicable is kept separate from unknown and unverified.';
  }
  if (material.categoryKey === 'unknown' || status === 'UNKNOWN') {
    return 'The material is not identified yet. Inspection and declared values do not confirm composition.';
  }
  return 'Your motor record identifies a possible magnet material, but its composition has not yet been independently confirmed. A professional laboratory analysis can help establish the material composition. The findings can then be added to the motor passport.';
}

/**
 * Converts the additive recommendation response into a fixed set of
 * human-readable display objects. Returns null when the payload is unusable so
 * callers never render partial or mismatched guidance.
 */
export function normalizeRecommendationForDisplay(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const assessment = raw.motor_assessment;
  const scenario = raw.scenario;
  const sample = raw.sample_accessibility;
  if (
    !assessment ||
    typeof assessment !== 'object' ||
    !scenario ||
    typeof scenario !== 'object' ||
    !sample ||
    typeof sample !== 'object' ||
    !Array.isArray(raw.recommended_tests) ||
    !Array.isArray(raw.recovery_pathways) ||
    !Array.isArray(raw.verification_requirements) ||
    !raw.recommended_next_action ||
    typeof raw.recommended_next_action !== 'object'
  ) {
    return null;
  }

  const isDemo = Boolean(scenario.is_demo);
  const isSyntheticShowcase = Boolean(
    isDemo &&
      (String(scenario.demo_scenario || '').startsWith('synthetic_showcase_') ||
        String(scenario.label || '').includes('SYNTHETIC DEMO DATA')),
  );
  const material = normalizeMaterialCategory(assessment);
  const evidence = normalizeEvidence(assessment, scenario);
  const tests = raw.recommended_tests.map((test) => {
    const status = String(test.status || 'not_applicable');
    const testId = String(test.test_id || '').toUpperCase();
    const copy = TEST_COPY[testId] || {};
    return {
      id: testId,
      name: TEST_LABELS[testId] || plainOperatorText(test.name, 'Suggested check'),
      statusLabel: labelFromMap(TEST_STATUS_LABELS, status, 'See explanation'),
      tone: toneForStatus(status),
      timingLabel: labelFromMap(TEST_PRIORITY_LABELS, test.priority, 'As needed'),
      reason: plainOperatorText(test.reason, copy.reason || 'This check depends on the recorded information.'),
      purpose: plainOperatorText(test.purpose, copy.purpose || ''),
    };
  });

  const pathways = raw.recovery_pathways.map((pathway) => {
    const status = String(pathway.status || 'not_applicable');
    const rawConfirmation = isDemo ? 'not_confirmed' : pathway.confirmation_status;
    return {
      name: PATHWAY_LABELS[pathway.pathway_id] || plainOperatorText(pathway.name, 'Recovery route'),
      statusLabel: labelFromMap(PATHWAY_STATUS_LABELS, status, 'Not assessed'),
      tone: toneForStatus(status, 'pathway'),
      confirmationLabel: labelFromMap(CONFIRMATION_LABELS, rawConfirmation, 'No verified result yet'),
      statusExplanation: PATHWAY_STATUS_EXPLANATIONS[status] || 'Availability depends on the recorded information.',
      reason: plainOperatorText(
        pathway.reason,
        PATHWAY_COPY[pathway.pathway_id] || 'Availability depends on the recorded information.',
      ),
    };
  });

  const requirements = raw.verification_requirements.map((requirement) => ({
    title: operatorRequirementTitle(requirement.title),
    reason: plainOperatorText(requirement.reason, 'Evidence is needed before confirmation.'),
    appliesTo: Array.isArray(requirement.applies_to_pathways)
      ? requirement.applies_to_pathways.map((id) => PATHWAY_LABELS[id] || plainOperatorText(id, 'Route'))
      : [],
    blocksConfirmation: Boolean(requirement.blocks_confirmation),
    statusLabel: requirement.status === 'open' ? 'Open' : friendlyStatusLabel(requirement.status, 'Open'),
  }));
  const nextSteps = deriveNextActions(raw);

  return {
    motorId: textValue(raw.motor_id, 'Unknown motor'),
    scenario: {
      isDemo,
      isSyntheticShowcase,
      label: isSyntheticShowcase
        ? 'SYNTHETIC DEMO DATA — Not Laboratory Verified'
        : isDemo
          ? 'Sample motor record'
          : 'Operational motor record',
      warning: isSyntheticShowcase
        ? 'SYNTHETIC DEMO DATA — Illustrative values only. Material composition is unverified and never laboratory verified.'
        : isDemo
          ? 'Sample motor record — unverified demo data only.'
          : null,
      dataSourceLabel: DATA_SOURCE_LABELS[scenario.data_source] || 'Record source not specified',
    },
    material: {
      ...material,
      declaredMaterialLabel: material.declaredLabel,
      magnetTypeLabel: textValue(assessment.magnet_type, 'Unknown'),
      compositionLabel: textValue(assessment.magnet_composition, 'Not supplied'),
      presenceLabel:
        assessment.permanent_magnet_present === true
          ? 'Recorded as present'
          : assessment.permanent_magnet_present === false
            ? 'Recorded as absent'
            : 'Not determined',
    },
    evidence,
    verification: {
      message: verificationMessageFor(material, evidence),
      whatLabCanEstablish:
        material.categoryKey === 'noMagnet'
          ? 'No magnet material claim is made here. Laboratory analysis is only relevant if a magnet is found on the actual motor.'
          : 'Professional laboratory analysis can establish the composition of a sampled or exposed magnet area. It cannot verify sealed internal magnets from an exterior observation.',
      afterReport:
        material.categoryKey === 'noMagnet'
          ? 'If a magnet is later identified, attach the laboratory report to the motor passport. A recovery route still needs separate process-suitability evidence.'
          : 'Attach the laboratory report to the motor passport. The finding supports a material conclusion; a recovery route still needs separate process-suitability evidence.',
    },
    sample: {
      statusLabel: labelFromMap(SAMPLE_STATUS_LABELS, sample.status, 'Not recorded'),
      basisLabel: labelFromMap(SAMPLE_BASIS_LABELS, sample.basis, 'No explicit evidence supplied'),
      explanation: plainOperatorText(
        sample.explanation,
        'No inspection evidence was supplied for a magnet sample.',
      ),
    },
    assessment: (() => {
      const spVal =
        assessment.specific_power?.calculated_w_per_kg ??
        assessment.specific_power?.stored_w_per_kg ??
        assessment.power_density_w_per_kg;
      return {
        motorTypeLabel: textValue(assessment.motor_type, 'Not supplied'),
        manufacturer: textValue(assessment.manufacturer, 'Not supplied'),
        model: textValue(assessment.model, 'Not supplied'),
        coggingLabel: labelFromMap(COGGING_LABELS, assessment.cogging_observation, 'Not tested'),
        specificPowerLabel:
          typeof spVal === 'number' && Number.isFinite(spVal) ? `${spVal} W/kg` : 'Not available',
      };
    })(),
    tests,
    pathways,
    nextAction: {
      title: plainOperatorText(
        raw?.recommended_next_action?.title,
        nextSteps[0]?.title || 'Record the next missing evidence',
      ),
      explanation: plainOperatorText(
        raw?.recommended_next_action?.explanation,
        nextSteps[0]?.detail || 'Record the evidence identified by this recommendation response.',
      ),
      steps: nextSteps,
    },
    requirements,
  };
}
