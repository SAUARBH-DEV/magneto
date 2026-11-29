import { PROVENANCE } from '../constants/provenance';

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
      return { value: 'UNKNOWN', provenance: PROVENANCE.UNKNOWN, note: provEntry?.notes || null };
    }
    if (upper === 'UNVERIFIED') {
      return { value: 'UNVERIFIED', provenance: PROVENANCE.UNVERIFIED, note: provEntry?.notes || null };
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
      passportStatusLabel: isDemo ? 'Demo Record' : passport.traceability?.passportStatus || null,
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
          ? { value: 'Demo QR Lookup', provenance: PROVENANCE.UNVERIFIED }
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
          ? { value: 'Demo Record', provenance: PROVENANCE.UNVERIFIED }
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
        statusLabel: passport.traceability?.disassemblyStatus || (isDemo ? 'DEMO_UNVERIFIED' : null),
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
            ? 'DEMO_UNVERIFIED'
            : 'PROVIDED'
          : 'MISSING',
    },
  };
}
