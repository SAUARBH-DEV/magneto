import { apiRequest, ApiError, getApiConfig } from './apiClient';
import { DEMO_FIXTURES } from '../mocks/demoData';

/**
 * Centralized Magnet Passport India API Service Layer
 * ----------------------------------------------------
 * Confirmed FastAPI endpoints:
 *   - POST /analyze          (multipart/form-data, field name: "file", response: { passport, screening, decision })
 *   - POST /analyze/recommendations (multipart/form-data, field name: "file", additive material guidance)
 *   - POST /ocr/extract      (multipart/form-data, field name: "file", response: { extracted_fields, raw_text, extraction_summary })
 *   - POST /screening/manual (application/json, { rated_power_kw, motor_mass_kg })
 *   - POST /api/scan/qr      (application/json, { qr_payload }, passport lookup + screening/decision/recommendations)
 *   - GET  /demo/scenarios   (three synthetic demonstration scenarios)
 *   - POST /assess           (application/json, shared Stage 1/2/3/demo assessment)
 *
 * Provisional / unconfirmed endpoints (preserved for mock/manual workflows):
 *   - POST /api/screening/calculate
 *   - POST /api/decision/analyze
 *
 * Motor photograph identification is routed through the confirmed POST /identify
 * QR passport lookup. There is no visual-classification model in this project;
 * a photograph without a readable QR marker is reported as inconclusive.
 */

function simulateDelay(ms = 350) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getMockFlag() {
  return getApiConfig().useMockData;
}

/**
 * POST /analyze  [CONFIRMED CONTRACT]
 * Sends a QR code image file as multipart/form-data under the exact field name "file".
 * Returns { passport, screening, decision } from FastAPI without mixing mock data.
 */
export async function analyzeQrImage({ file }) {
  if (!file) {
    throw new ApiError('Please upload or capture a QR code image file first.', {
      code: 'VALIDATION_ERROR',
    });
  }

  if (getMockFlag()) {
    await simulateDelay(350);
    return DEMO_FIXTURES.getAnalyzeDemoResponse(file.name);
  }

  const formData = new FormData();
  formData.append('file', file, file.name || 'qr-code.png');

  const data = await apiRequest('/analyze', {
    method: 'POST',
    body: formData,
  });

  if (!data || typeof data !== 'object' || !data.passport || !data.screening || !data.decision) {
    throw new ApiError(
      'Backend /analyze response did not contain the expected passport, screening, and decision objects.',
      { code: 'INVALID_RESPONSE_SHAPE', details: data },
    );
  }

  return data;
}

function isRecommendationResponse(data) {
  return Boolean(
    data &&
      typeof data === 'object' &&
      typeof data.motor_id === 'string' &&
      data.motor_id.trim() &&
      data.scenario &&
      typeof data.scenario === 'object' &&
      data.motor_assessment &&
      typeof data.motor_assessment === 'object' &&
      data.sample_accessibility &&
      typeof data.sample_accessibility === 'object' &&
      Array.isArray(data.recommended_tests) &&
      data.recommended_tests.length > 0 &&
      Array.isArray(data.recovery_pathways) &&
      data.recovery_pathways.length > 0 &&
      data.recommended_next_action &&
      typeof data.recommended_next_action === 'object' &&
      Array.isArray(data.verification_requirements),
  );
}

/**
 * POST /analyze/recommendations [CONFIRMED CONTRACT]
 * Reuses the same QR image upload as /analyze and returns additive,
 * material-aware guidance. It never changes the passport, screening, or
 * decision contracts. In sample-fixture mode there is no matching backend
 * recommendation result, so the caller is told that guidance is unavailable
 * instead of being shown invented values.
 */
export async function analyzeQrRecommendations({ file }) {
  if (!file) {
    throw new ApiError('Upload or capture a QR image before requesting guidance.', {
      code: 'VALIDATION_ERROR',
    });
  }

  if (getMockFlag()) {
    throw new ApiError('Material guidance is unavailable while sample demo data is active.', {
      code: 'DEMO_UNAVAILABLE',
    });
  }

  const formData = new FormData();
  formData.append('file', file, file.name || 'qr-code.png');

  const data = await apiRequest('/analyze/recommendations', {
    method: 'POST',
    body: formData,
  });

  if (!isRecommendationResponse(data)) {
    throw new ApiError('Material guidance was incomplete or unexpected.', {
      code: 'INVALID_RESPONSE_SHAPE',
      details: data,
    });
  }

  return data;
}

/**
 * Manual / payload-only QR lookup via the confirmed POST /api/scan/qr.
 * Never pretends text payload is an image upload for /analyze.
 */
export async function scanQrCode({ qrPayload, qrImageFile = null }) {
  const normalizedPayload = typeof qrPayload === 'string' ? qrPayload.trim() : '';
  if (!normalizedPayload && !qrImageFile) {
    throw new ApiError('Provide a scanned QR value or QR image to query.', { code: 'VALIDATION_ERROR' });
  }

  if (getMockFlag()) {
    await simulateDelay(300);
    return DEMO_FIXTURES.getQrLookupResponse(normalizedPayload);
  }

  if (qrImageFile) {
    const formData = new FormData();
    formData.append('file', qrImageFile);
    return apiRequest('/api/scan/qr', { method: 'POST', body: formData });
  }
  return apiRequest('/api/scan/qr', { method: 'POST', body: { qr_payload: normalizedPayload } });
}

/**
 * Compatibility alias routing legacy nameplate OCR callers directly to POST /ocr/extract.
 */
export async function identifyOcr({ nameplateFile }) {
  return extractNameplateOcr({ file: nameplateFile });
}

/**
 * Motor photograph identification via the existing confirmed POST /identify.
 * The endpoint decodes a QR marker and returns the matching passport. It is not
 * a visual motor-type classifier and does not inspect magnet composition.
 */
export async function identifyImage({ motorFile }) {
  if (!motorFile) {
    throw new ApiError('Please select or capture a motor photograph first.', { code: 'VALIDATION_ERROR' });
  }

  if (getMockFlag()) {
    await simulateDelay(450);
    return DEMO_FIXTURES.getImageIdentifyResponse(motorFile.name);
  }

  const formData = new FormData();
  formData.append('file', motorFile);
  return apiRequest('/identify', { method: 'POST', body: formData });
}

/**
 * POST /ocr/extract [CONFIRMED CONTRACT — Task 7.4B]
 * Sends a nameplate photograph under multipart/form-data field "file".
 * Lets the browser set multipart Content-Type boundary automatically.
 */
export async function extractNameplateOcr({ file }) {
  if (!file) {
    throw new ApiError('Please select a motor nameplate photograph first.', {
      code: 'VALIDATION_ERROR',
    });
  }

  if (getMockFlag()) {
    await simulateDelay(350);
    return DEMO_FIXTURES.getOcrExtractDemoResponse(file.name);
  }

  const formData = new FormData();
  formData.append('file', file, file.name || 'nameplate.png');
  return apiRequest('/ocr/extract', { method: 'POST', body: formData });
}

/**
 * POST /screening/manual [CONFIRMED CONTRACT]
 * Sends manual { rated_power_kw, motor_mass_kg } JSON without creating or
 * mutating any passport record. Never falls back to mock/fake results.
 */
export async function screenManualMotor({ ratedPowerKw, motorMassKg }) {
  const powerNum = Number(ratedPowerKw);
  const massNum = Number(motorMassKg);

  if (!Number.isFinite(powerNum) || powerNum <= 0 || !Number.isFinite(massNum) || massNum <= 0) {
    throw new ApiError('Rated Power (kW) and Motor Mass (kg) must both be positive finite numbers.', {
      code: 'VALIDATION_ERROR',
    });
  }

  const data = await apiRequest('/screening/manual', {
    method: 'POST',
    body: {
      rated_power_kw: powerNum,
      motor_mass_kg: massNum,
    },
  });

  if (
    !data ||
    typeof data !== 'object' ||
    !data.calculation ||
    typeof data.calculation.specific_power_w_per_kg !== 'number' ||
    !data.screening ||
    !data.decision ||
    !data.provenance
  ) {
    throw new ApiError(
      'Backend /screening/manual response was malformed or missing expected fields.',
      { code: 'INVALID_RESPONSE_SHAPE', details: data },
    );
  }

  return data;
}

/**
 * GET /demo/scenarios [CONFIRMED CONTRACT]
 * Loads the three explicit synthetic demonstration records (REE, Non-REE, Unknown/Mixed).
 */
export async function fetchDemoScenarios() {
  const data = await apiRequest('/demo/scenarios', { method: 'GET' });
  if (!data || !Array.isArray(data.scenarios)) {
    throw new ApiError('Demo scenarios could not be loaded.', {
      code: 'INVALID_RESPONSE_SHAPE',
      details: data,
    });
  }
  return data.scenarios;
}

/**
 * POST /assess [CONFIRMED CONTRACT]
 * Evaluates combined Stage 1/2/3/demo evidence through the shared backend
 * screening, decision, and recommendation engines without mutating motors.json.
 */
export async function assessMotorEvidence({
  stage = 'combined',
  motorId = null,
  scenarioId = null,
  passport = null,
  ocrFields = null,
  operatorInputs = null,
} = {}) {
  const body = { stage };
  if (motorId) body.motor_id = motorId;
  if (scenarioId) body.scenario_id = scenarioId;
  if (passport && typeof passport === 'object') body.passport = passport;
  if (ocrFields && typeof ocrFields === 'object') body.ocr_fields = ocrFields;
  if (operatorInputs && typeof operatorInputs === 'object') body.operator_inputs = operatorInputs;

  const data = await apiRequest('/assess', {
    method: 'POST',
    body,
  });

  if (
    !data ||
    typeof data !== 'object' ||
    !data.passport ||
    !data.screening ||
    !data.decision ||
    !isRecommendationResponse(data.recommendations)
  ) {
    throw new ApiError(
      'Shared assessment response was incomplete or missing expected recommendation fields.',
      { code: 'INVALID_RESPONSE_SHAPE', details: data },
    );
  }

  return data;
}
