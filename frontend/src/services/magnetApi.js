import { apiRequest, ApiError, getApiConfig } from './apiClient';
import { DEMO_FIXTURES } from '../mocks/demoData';

/**
 * Centralized Magnet Passport India API Service Layer
 * ----------------------------------------------------
 * Confirmed FastAPI endpoints:
 *   - POST /analyze          (multipart/form-data, field name: "file", response: { passport, screening, decision })
 *   - POST /ocr/extract      (multipart/form-data, field name: "file", response: { extracted_fields, raw_text, extraction_summary })
 *   - POST /screening/manual (application/json, { rated_power_kw, motor_mass_kg })
 *
 * Provisional / unconfirmed endpoints (preserved for mock/vision workflows):
 *   - POST /api/scan/qr
 *   - POST /api/identify/image
 *   - POST /api/screening/calculate
 *   - POST /api/decision/analyze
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

/**
 * Manual / payload-only QR lookup [PROPOSED — NOT /analyze]
 * Preserved for mock/manual payload demonstration. Never pretends text payload is an image upload for /analyze.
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
 * POST /api/identify/image  [PROPOSED — CONTRACT UNCONFIRMED]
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
  return apiRequest('/api/identify/image', { method: 'POST', body: formData });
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
