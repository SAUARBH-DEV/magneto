import { PROVENANCE, RECOVERY_PATHWAYS } from '../constants/provenance';

/**
 * ISOLATED MOCK / DEMO FIXTURES
 * -----------------------------
 * Used ONLY when VITE_USE_MOCK_DATA=true.
 * Every record returned here carries `isMock: true` so the UI always labels
 * demo data transparently and never presents it as certified laboratory data.
 *
 * Note: This file does NOT implement real backend algorithms; it returns
 * static placeholder responses for UI development while backend contracts
 * are finalized.
 */

function field(value, provenance = PROVENANCE.UNKNOWN) {
  return {
    value: value === undefined || value === null || value === '' ? null : value,
    provenance: value === undefined || value === null || value === '' ? PROVENANCE.UNKNOWN : provenance,
  };
}

export const DEMO_PASSPORTS = {
  'MPI-DEMO-001': {
    isMock: true,
    passportFound: true,
    motorIdentification: {
      motorId: field('MPI-DEMO-001', PROVENANCE.UNVERIFIED),
      manufacturer: field('BharatDrive Mobility (Demo Record)', PROVENANCE.MANUFACTURER_DECLARED),
      model: field('BD-HUB-1200-48V', PROVENANCE.MANUFACTURER_DECLARED),
      motorType: field('Outer-Rotor BLDC Hub Motor', PROVENANCE.MANUFACTURER_DECLARED),
    },
    electricalPhysical: {
      ratedPower: field('1200 W', PROVENANCE.MANUFACTURER_DECLARED),
      voltage: field('48 V DC', PROVENANCE.MANUFACTURER_DECLARED),
      current: field('28 A', PROVENANCE.MANUFACTURER_DECLARED),
      speed: field('480 RPM', PROVENANCE.MANUFACTURER_DECLARED),
      frequency: field(null, PROVENANCE.UNKNOWN),
      motorMass: field('4.21 kg', PROVENANCE.UNVERIFIED),
    },
    permanentMagnet: {
      magnetFamily: field('NdFeB', PROVENANCE.MANUFACTURER_DECLARED),
      composition: field('Nd 29.0%, Pr 4.1%, Dy 2.4%, Fe bal., B 1.0%', PROVENANCE.MANUFACTURER_DECLARED),
      grade: field('N38SH', PROVENANCE.MANUFACTURER_DECLARED),
      quantity: field('24 arc segments', PROVENANCE.MANUFACTURER_DECLARED),
      magnetMass: field('310 g', PROVENANCE.MANUFACTURER_DECLARED),
      magnetLocation: field('Outer-rotor inner circumference', PROVENANCE.MANUFACTURER_DECLARED),
      coating: field('Ni-Cu-Ni (18 µm)', PROVENANCE.MANUFACTURER_DECLARED),
      fixation: field('Epoxy adhesive + mechanical slot lip', PROVENANCE.MANUFACTURER_DECLARED),
    },
    traceability: {
      verificationStatus: PROVENANCE.UNVERIFIED,
      dataProvenance: 'Demo fixture simulating a manufacturer-declared QR passport (not lab-verified).',
      sourceInformation: 'Simulated QR Carrier (CEN/TS 18263:2026 demo schema)',
      disassemblyDocumentation: field('OEM Disassembly Sheet BD-HUB-1200 (Demo)', PROVENANCE.UNVERIFIED),
      disassemblyStatus: 'PROVIDED_UNVERIFIED',
      disassemblyInformation: [
        'Isolate phase leads and confirm rotor temperature < 40 °C.',
        'Apply controlled thermal release (130–145 °C) in ventilated fixture to soften epoxy.',
        'Extract magnet segments using non-magnetic wedge and store in shielded tray.',
      ],
      lastUpdated: '2026-11-28 (Demo Fixture)',
    },
  },
  'MPI-DEMO-002': {
    isMock: true,
    passportFound: true,
    motorIdentification: {
      motorId: field('MPI-DEMO-002', PROVENANCE.UNVERIFIED),
      manufacturer: field('Deccan Precision Drives (Demo Record)', PROVENANCE.MANUFACTURER_DECLARED),
      model: field('DPD-SRV-220M', PROVENANCE.MANUFACTURER_DECLARED),
      motorType: field('Internal Permanent Magnet AC Servo', PROVENANCE.MANUFACTURER_DECLARED),
    },
    electricalPhysical: {
      ratedPower: field('2200 W', PROVENANCE.MANUFACTURER_DECLARED),
      voltage: field('380 V AC', PROVENANCE.MANUFACTURER_DECLARED),
      current: field('5.8 A', PROVENANCE.MANUFACTURER_DECLARED),
      speed: field('3000 RPM', PROVENANCE.MANUFACTURER_DECLARED),
      frequency: field('50 / 60 Hz', PROVENANCE.MANUFACTURER_DECLARED),
      motorMass: field('7.02 kg', PROVENANCE.UNVERIFIED),
    },
    permanentMagnet: {
      magnetFamily: field('NdFeB', PROVENANCE.MANUFACTURER_DECLARED),
      composition: field('Nd 27.2%, Pr 4.8%, Dy 4.1%, Tb 0.4%, Fe bal.', PROVENANCE.MANUFACTURER_DECLARED),
      grade: field('N42SH', PROVENANCE.MANUFACTURER_DECLARED),
      quantity: field('16 V-slot blocks', PROVENANCE.MANUFACTURER_DECLARED),
      magnetMass: field('480 g', PROVENANCE.MANUFACTURER_DECLARED),
      magnetLocation: field('Internal rotor V-slot pockets', PROVENANCE.MANUFACTURER_DECLARED),
      coating: field('Zinc-chromate + Kevlar sleeve', PROVENANCE.MANUFACTURER_DECLARED),
      fixation: field('Interference pocket + structural acrylate', PROVENANCE.MANUFACTURER_DECLARED),
    },
    traceability: {
      verificationStatus: PROVENANCE.UNVERIFIED,
      dataProvenance: 'Demo fixture record — unverified placeholder until backend registry confirms authenticity.',
      sourceInformation: 'Simulated QR Carrier (Demo Record #2)',
      disassemblyDocumentation: field(null, PROVENANCE.UNKNOWN),
      disassemblyStatus: 'MISSING',
      disassemblyInformation: [],
      lastUpdated: '2026-11-20 (Demo Fixture)',
    },
  },
};

export const DEMO_FIXTURES = {
  getAnalyzeDemoResponse(filename = '') {
    const basePassport = DEMO_PASSPORTS['MPI-DEMO-001'];
    return {
      isMock: true,
      passport: {
        ...basePassport,
        sourceFileHint: filename || 'demo-qr-image.png',
      },
      screening: this.getScreeningResponse({
        motorId: 'MPI-DEMO-001',
        ratedPowerW: 1200,
        motorMassKg: 4.21,
        coggingObservation: 'not_observed',
      }),
      decision: this.getDecisionResponse({
        motorId: 'MPI-DEMO-001',
        screeningResult: { screeningStatus: 'INCOMPLETE_INPUTS', missingInputs: ['De-energised shaft cogging observation'] },
      }),
    };
  },

  getQrLookupResponse(qrPayload) {
    const raw = String(qrPayload || '').trim();
    const record = DEMO_PASSPORTS[raw] || null;
    if (!record) {
      return {
        isMock: true,
        status: 'NOT_FOUND',
        qrPayload: raw,
        message: 'No matching passport found in isolated demo registry for this QR payload.',
        passport: null,
      };
    }
    return {
      isMock: true,
      status: 'FOUND',
      qrPayload: raw,
      confidence: null,
      passport: record,
    };
  },

  getOcrResponse(filename = '') {
    if (filename.toLowerCase().includes('fail') || filename.toLowerCase().includes('blur')) {
      return {
        isMock: true,
        status: 'FAILED',
        message: 'Demo OCR simulation: nameplate text too abraded or blurry to extract reliably.',
        extractedFields: null,
        confidence: null,
      };
    }
    return {
      isMock: true,
      status: 'EXTRACTED',
      rawText: 'DEMO OCR: 72V 2000W BLDC TRACTION MOTOR | 3500 RPM',
      confidence: 0.84,
      provenance: PROVENANCE.OCR_EXTRACTED,
      extractedFields: {
        manufacturer: field(null, PROVENANCE.UNKNOWN),
        model: field('EV-72V-2KW (Partial)', PROVENANCE.OCR_EXTRACTED),
        ratedPower: field('2000 W', PROVENANCE.OCR_EXTRACTED),
        voltage: field('72 V', PROVENANCE.OCR_EXTRACTED),
        current: field(null, PROVENANCE.UNKNOWN),
        speed: field('3500 RPM', PROVENANCE.OCR_EXTRACTED),
      },
    };
  },

  getImageIdentifyResponse(filename = '') {
    if (filename.toLowerCase().includes('unknown')) {
      return {
        isMock: true,
        status: 'UNKNOWN',
        motorType: null,
        confidence: 0.38,
        provenance: PROVENANCE.UNKNOWN,
        message: 'Demo visual classifier could not confidently identify the motor housing.',
      };
    }
    return {
      isMock: true,
      status: 'IDENTIFIED',
      motorType: 'Radial-Flux BLDC Traction Motor',
      confidence: 0.87,
      provenance: PROVENANCE.ESTIMATED,
      message: 'Demo visual identification result (unverified AI estimate).',
    };
  },

  getScreeningResponse({ ratedPowerW, motorMassKg, coggingObservation }) {
    const missingInputs = [];
    if (!ratedPowerW) missingInputs.push('Rated power (W)');
    if (!motorMassKg) missingInputs.push('Motor mass (kg)');
    if (!coggingObservation || coggingObservation === 'not_observed') {
      missingInputs.push('De-energised shaft cogging observation');
    }

    const powerDensityWPerKg =
      ratedPowerW && motorMassKg && Number(motorMassKg) > 0
        ? Number((Number(ratedPowerW) / Number(motorMassKg)).toFixed(1))
        : null;

    return {
      isMock: true,
      ratedPowerW: ratedPowerW ?? null,
      motorMassKg: motorMassKg ?? null,
      powerDensityDisplay: powerDensityWPerKg !== null ? `${powerDensityWPerKg} W/kg` : null,
      coggingObservation: coggingObservation || 'not_observed',
      screeningStatus: missingInputs.length > 0 ? 'INCOMPLETE_INPUTS' : 'DEMO_SCREEN_COMPLETED',
      provenance: PROVENANCE.ESTIMATED,
      supportingEvidence: [
        powerDensityWPerKg !== null
          ? `Demo ratio returned: ${powerDensityWPerKg} W/kg (actual classification thresholds are owned by backend).`
          : 'Power density unavailable until both rated power and mass are supplied.',
        `Cogging observation recorded: ${coggingObservation || 'Not observed'}.`,
      ],
      missingInputs,
      limitations: [
        'Non-destructive screening estimates likelihood only and does not certify elemental magnet composition.',
        'Study-specific power-density bands depend on motor frame size and topology.',
      ],
    };
  },

  getDecisionResponse({ motorId, screeningResult }) {
    const incomplete = screeningResult && screeningResult.screeningStatus === 'INCOMPLETE_INPUTS';
    return {
      isMock: true,
      recommendedPathway: incomplete
        ? RECOVERY_PATHWAYS.PENDING_VERIFICATION
        : RECOVERY_PATHWAYS.DIRECT_MAGNET_RECYCLING,
      reason: incomplete
        ? 'Demo decision: required physical screening or passport inputs are missing.'
        : `Demo decision placeholder for ${motorId || 'unlabelled motor'}: awaiting real FastAPI decision rules.`,
      supportingEvidence: [
        'Demo placeholder response — replace with POST /api/decision/analyze backend output.',
      ],
      missingInformation: incomplete
        ? screeningResult.missingInputs
        : ['Verified elemental composition (e.g., handheld XRF / lab assay) if passport is absent.'],
      verificationRequirements: [
        'Confirm magnet presence and alloy grade before committing batch to direct re-sintering or hydrometallurgical line.',
      ],
      suggestedNextSteps: [
        'Complete physical inspection or scan verified passport if available.',
        'Confirm backend FastAPI contract to replace demo decision payload.',
      ],
      disclaimer:
        'Screening and decision support estimate likelihood only; they do not certify elemental composition.',
    };
  },

  getOcrExtractDemoResponse(filename = '') {
    if (filename.toLowerCase().includes('fail')) {
      return {
        isMock: true,
        status: 'FAILED',
        message: 'Demo OCR simulation: nameplate photograph unreadable.',
      };
    }
    return {
      isMock: true,
      data_source: 'demo_record',
      status: 'EXTRACTED',
      raw_text: 'DEMO NAMEPLATE: MAGNETO IND | MAG-PMSM-001 | 5.5 kW | 415 V | 50 Hz | 1500 RPM',
      confidence: 0.78,
      evidence_ref: `demo-upload://${filename || 'nameplate.png'}`,
      fields: {
        manufacturer: {
          value: 'Magneto Industries (DEMO)',
          confidence: 0.89,
          ocr_extraction_status: 'extracted',
          verification_status: 'unverified',
          notes: 'Demo nameplate fixture string.',
          evidence_ref: `demo-upload://${filename || 'nameplate.png'}`,
        },
        model: {
          value: 'MAG-PMSM-001',
          confidence: 0.86,
          ocr_extraction_status: 'extracted',
          verification_status: 'unverified',
          notes: null,
          evidence_ref: `demo-upload://${filename || 'nameplate.png'}`,
        },
        serial_number: {
          value: 'DEMO-SN-001',
          confidence: 0.71,
          ocr_extraction_status: 'extracted',
          verification_status: 'unverified',
          notes: null,
          evidence_ref: `demo-upload://${filename || 'nameplate.png'}`,
        },
        manufacturing_year: {
          value: 'UNKNOWN',
          confidence: null,
          ocr_extraction_status: 'UNKNOWN',
          verification_status: 'unknown',
          notes: 'Year stamping obscured in demo fixture.',
          evidence_ref: null,
        },
        rated_power_kw: {
          value: 5.5,
          confidence: 0.91,
          ocr_extraction_status: 'extracted',
          verification_status: 'unverified',
          notes: null,
          evidence_ref: `demo-upload://${filename || 'nameplate.png'}`,
        },
        rated_voltage_v: {
          value: 415,
          confidence: 0.88,
          ocr_extraction_status: 'extracted',
          verification_status: 'unverified',
          notes: null,
          evidence_ref: `demo-upload://${filename || 'nameplate.png'}`,
        },
        rated_current_a: {
          value: 'UNKNOWN',
          confidence: null,
          ocr_extraction_status: 'UNKNOWN',
          verification_status: 'unknown',
          notes: 'Multiple delta/star ratings on fixture nameplate.',
          evidence_ref: null,
        },
        rated_speed_rpm: {
          value: 1500,
          confidence: 0.85,
          ocr_extraction_status: 'extracted',
          verification_status: 'unverified',
          notes: null,
          evidence_ref: `demo-upload://${filename || 'nameplate.png'}`,
        },
        frequency_hz: {
          value: 50,
          confidence: 0.94,
          ocr_extraction_status: 'extracted',
          verification_status: 'unverified',
          notes: null,
          evidence_ref: `demo-upload://${filename || 'nameplate.png'}`,
        },
      },
    };
  },
};
