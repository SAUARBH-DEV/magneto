import { useEffect, useMemo, useRef, useState } from 'react';
import { AppShell, NAV_SCREENS } from './components/common/AppShell';
import { DashboardPage } from './components/dashboard/DashboardPage';
import { DecisionPage } from './components/decision/DecisionPage';
import { IdentifyPage } from './components/identify/IdentifyPage';
import { PassportPage } from './components/passport/PassportPage';
import { ScreeningPage } from './components/screening/ScreeningPage';
import { PROVENANCE } from './constants/provenance';
import { checkApiAvailability, getApiConfig } from './services/apiClient';
import {
  analyzeQrImage,
  extractNameplateOcr,
  identifyImage,
  scanQrCode,
  screenManualMotor,
} from './services/magnetApi';
import {
  ALL_OCR_FIELDS,
  applyFieldReviewAction,
  createInitialReviewDraft,
  normalizeOcrExtractResponse,
} from './utils/ocrReview';
import {
  computePowerToMassRatio,
  extractNumericInput,
  validatePowerMassInputs,
} from './utils/powerToMass';
import { decodeQrFromImageFile } from './utils/qrDecoder';

const IDLE_STATE = { status: 'idle', mode: null, data: null, error: '' };

function isUnavailableError(err) {
  return Boolean(err && (err.code === 'NETWORK_UNAVAILABLE' || err.code === 'TIMEOUT'));
}

export default function App() {
  const [activeScreen, setActiveScreen] = useState('dashboard');
  const [workspaceWorkflow, setWorkspaceWorkflow] = useState('qr');
  const [apiStatus, setApiStatus] = useState('unchecked');
  const [apiCheckMessage, setApiCheckMessage] = useState('');

  // Lifted identification & QR state (survives navigation across screens in memory)
  const [motorFile, setMotorFile] = useState(null);
  const [motorFileError, setMotorFileError] = useState('');
  const [nameplateFile, setNameplateFile] = useState(null);
  const [nameplateFileError, setNameplateFileError] = useState('');

  const [qrFile, setQrFile] = useState(null);
  const [qrFileError, setQrFileError] = useState('');
  const [localDecodedQrText, setLocalDecodedQrText] = useState('');
  const [qrPayloadInput, setQrPayloadInput] = useState('');
  const [qrValidationError, setQrValidationError] = useState('');

  const [motorIdState, setMotorIdState] = useState(IDLE_STATE);
  const [ocrState, setOcrState] = useState(IDLE_STATE);
  const [qrState, setQrState] = useState(IDLE_STATE);
  const [qrResetToken, setQrResetToken] = useState(0);
  const [identifyResetToken, setIdentifyResetToken] = useState(0);

  // Honest session counters & deduplicated activity records
  const [sessionRecords, setSessionRecords] = useState([]);
  const identifySessionCounter = useRef(1);
  const qrSessionCounter = useRef(1);

  // Shared analysis result objects from POST /analyze (or mock fallback)
  const [activePassport, setActivePassport] = useState(null);
  const [activeScreening, setActiveScreening] = useState(null);
  const [activeDecision, setActiveDecision] = useState(null);

  // Non-persistent Nameplate OCR Human Review state inside Motor Workspace (never updates activePassport)
  const [normalizedOcrReview, setNormalizedOcrReview] = useState(null);
  const [ocrReviewDraft, setOcrReviewDraft] = useState(null);

  // Lifted Manual Power-to-Mass Screening state (retains values across workflow & screen tabs)
  const [powerInput, setPowerInput] = useState('');
  const [massInput, setMassInput] = useState('');
  const [powerEdited, setPowerEdited] = useState(false);
  const [massEdited, setMassEdited] = useState(false);
  const [powerMassValidationError, setPowerMassValidationError] = useState('');
  const [powerMassAssessState, setPowerMassAssessState] = useState({
    status: 'idle',
    message: '',
    ratioWPerKg: null,
  });

  useEffect(() => {
    if (!powerEdited) {
      setPowerInput(extractNumericInput(activePassport?.rated_power_kw));
    }
    if (!massEdited) {
      setMassInput(extractNumericInput(activePassport?.motor_mass_kg));
    }
    setPowerMassAssessState({ status: 'idle', message: '', ratioWPerKg: null });
    setPowerMassValidationError('');
  }, [activePassport, powerEdited, massEdited]);

  const handleChangePowerInput = (val) => {
    setPowerEdited(true);
    setPowerInput(val);
    setPowerMassValidationError('');
    setPowerMassAssessState({ status: 'idle', message: '', ratioWPerKg: null });
  };

  const handleChangeMassInput = (val) => {
    setMassEdited(true);
    setMassInput(val);
    setPowerMassValidationError('');
    setPowerMassAssessState({ status: 'idle', message: '', ratioWPerKg: null });
  };

  const handleResetPowerToMass = () => {
    setPowerEdited(false);
    setMassEdited(false);
    setPowerInput(extractNumericInput(activePassport?.rated_power_kw));
    setMassInput(extractNumericInput(activePassport?.motor_mass_kg));
    setPowerMassValidationError('');
    setPowerMassAssessState({ status: 'idle', message: '', ratioWPerKg: null });
  };

  const handleAssessManualPowerToMass = async () => {
    if (powerMassAssessState.status === 'loading') return;

    const check = validatePowerMassInputs(powerInput, massInput);
    if (!check.valid) {
      setPowerMassValidationError(check.error);
      setPowerMassAssessState({
        status: 'idle',
        data: null,
        error: '',
        errorCode: null,
        httpStatus: null,
        ratioWPerKg: null,
      });
      return;
    }

    const previewRatio = computePowerToMassRatio(check.power, check.mass);
    setPowerMassValidationError('');
    setPowerMassAssessState({
      status: 'loading',
      data: null,
      error: '',
      errorCode: null,
      httpStatus: null,
      ratioWPerKg: previewRatio,
    });

    try {
      const response = await screenManualMotor({
        ratedPowerKw: check.power,
        motorMassKg: check.mass,
      });
      syncApiAvailability('ok');

      // Preserve activePassport, activeScreening, and activeDecision untouched.
      setPowerMassAssessState({
        status: 'success',
        data: response,
        error: '',
        errorCode: null,
        httpStatus: null,
        ratioWPerKg: response.calculation?.specific_power_w_per_kg ?? previewRatio,
      });
    } catch (err) {
      syncApiAvailability('error', err);
      const unavailable = isUnavailableError(err);
      setPowerMassAssessState({
        status: unavailable ? 'unavailable' : 'error',
        data: null,
        error: err instanceof Error ? err.message : 'Manual screening request failed.',
        errorCode: err?.code || 'API_ERROR',
        httpStatus: err?.status || null,
        ratioWPerKg: previewRatio,
      });
    }
  };

  const handleOcrReviewFieldAction = (fieldKey, action, correctedValue = null) => {
    if (!normalizedOcrReview || !ocrReviewDraft) return;
    const ocrField = normalizedOcrReview.fields[fieldKey];
    if (!ocrField) return;

    const updatedField = applyFieldReviewAction(ocrField, action, correctedValue);
    setOcrReviewDraft((prev) => {
      if (!prev) return prev;
      const nextFields = { ...prev.fields, [fieldKey]: updatedField };
      const allActed = ALL_OCR_FIELDS.every((def) => nextFields[def.key]?.review_action !== 'pending');
      return {
        ...prev,
        review_completed: action === 'reset' ? false : prev.review_completed && allActed,
        review_status_label:
          prev.review_completed && action !== 'reset' && allActed
            ? 'Reviewed transcription — still unverified'
            : allActed
              ? 'Ready to complete unverified review'
              : 'Pending human review',
        completed_at: action === 'reset' ? null : prev.completed_at,
        fields: nextFields,
      };
    });
  };

  const handleCompleteOcrReview = () => {
    if (!ocrReviewDraft) return;
    const allActed = ALL_OCR_FIELDS.every((def) => ocrReviewDraft.fields[def.key]?.review_action !== 'pending');
    if (!allActed) return;

    setOcrReviewDraft((prev) => ({
      ...prev,
      review_completed: true,
      review_status_label: 'Reviewed transcription — still unverified',
      completed_at: new Date().toISOString(),
    }));
  };

  const validScreen = NAV_SCREENS.some((s) => s.id === activeScreen) ? activeScreen : 'dashboard';

  const summary = useMemo(
    () => ({
      scannedCount: sessionRecords.filter((r) => r.countedScanned).length,
      identifiedCount: sessionRecords.filter((r) => r.countedIdentified).length,
      passportsAvailableCount: sessionRecords.filter((r) => r.countedPassportAvailable).length,
      pendingVerificationCount: sessionRecords.filter((r) => r.countedPending).length,
    }),
    [sessionRecords],
  );

  const upsertSessionRecord = (record) => {
    setSessionRecords((prev) => {
      const filtered = prev.filter((item) => item.sessionKey !== record.sessionKey);
      return [record, ...filtered];
    });
  };

  const syncApiAvailability = (outcome, err = null) => {
    if (getApiConfig().useMockData) return;
    if (outcome === 'ok') {
      setApiStatus('available');
      return;
    }
    if (isUnavailableError(err)) {
      setApiStatus('unavailable');
      setApiCheckMessage(err.message);
    }
  };

  const handleCheckApi = async () => {
    setApiStatus('checking');
    setApiCheckMessage('');
    try {
      await checkApiAvailability();
      setApiStatus('available');
      setApiCheckMessage('Backend health check succeeded.');
    } catch (err) {
      if (err && err.code === 'HEALTH_ENDPOINT_UNCONFIGURED') {
        setApiStatus('unchecked');
        setApiCheckMessage(err.message);
      } else if (isUnavailableError(err)) {
        setApiStatus('unavailable');
        setApiCheckMessage(err instanceof Error ? err.message : 'Unable to reach backend API.');
      } else {
        setApiStatus('available');
        setApiCheckMessage(err instanceof Error ? err.message : 'Backend responded with an HTTP status.');
      }
    }
  };

  // --- Motor & Nameplate Upload Handlers ---
  const handleSelectMotorFile = (file) => {
    identifySessionCounter.current += 1;
    setMotorFile(file);
    setMotorFileError('');
    setMotorIdState(IDLE_STATE);
  };

  const handleRemoveMotorFile = () => {
    identifySessionCounter.current += 1;
    setMotorFile(null);
    setMotorFileError('');
    setMotorIdState(IDLE_STATE);
  };

  const handleSelectNameplateFile = (file) => {
    identifySessionCounter.current += 1;
    setNameplateFile(file);
    setNameplateFileError('');
    setOcrState(IDLE_STATE);
    setNormalizedOcrReview(null);
    setOcrReviewDraft(null);
  };

  const handleRemoveNameplateFile = () => {
    identifySessionCounter.current += 1;
    setNameplateFile(null);
    setNameplateFileError('');
    setOcrState(IDLE_STATE);
    setNormalizedOcrReview(null);
    setOcrReviewDraft(null);
  };

  // --- Independent Motor Identification & POST /ocr/extract Runner ---
  const runMotorIdentification = async ({ runImage = true, runOcr = true } = {}) => {
    if (motorIdState.status === 'loading' || ocrState.status === 'loading') return;

    const shouldRunImage = runImage && Boolean(motorFile) && !motorFileError;
    const shouldRunOcr = runOcr && Boolean(nameplateFile) && !nameplateFileError;
    if (!shouldRunImage && !shouldRunOcr) return;

    const sessionKey = `identify-${identifySessionCounter.current}`;
    const { useMockData } = getApiConfig();

    if (shouldRunImage) setMotorIdState({ status: 'loading', mode: null, data: null, error: '' });
    if (shouldRunOcr) {
      setOcrState({ status: 'loading', mode: 'ocr_extract', data: null, error: '' });
      setNormalizedOcrReview(null);
      setOcrReviewDraft(null);
    }

    const [imgSettled, ocrSettled] = await Promise.all([
      shouldRunImage
        ? identifyImage({ motorFile }).then(
            (data) => ({ ok: true, data }),
            (err) => ({ ok: false, err }),
          )
        : Promise.resolve(null),
      shouldRunOcr
        ? extractNameplateOcr({ file: nameplateFile }).then(
            (data) => ({ ok: true, data }),
            (err) => ({ ok: false, err }),
          )
        : Promise.resolve(null),
    ]);

    let nextImgState = motorIdState;
    if (imgSettled) {
      if (imgSettled.ok) {
        syncApiAvailability('ok');
        nextImgState = { status: 'success', mode: null, data: imgSettled.data, error: '' };
      } else {
        syncApiAvailability('error', imgSettled.err);
        nextImgState = {
          status: isUnavailableError(imgSettled.err) ? 'unavailable' : 'error',
          mode: null,
          data: null,
          error: imgSettled.err?.message || 'Motor image identification failed.',
        };
      }
      setMotorIdState(nextImgState);
    }

    let nextOcrState = ocrState;
    let nextNormalizedOcr = normalizedOcrReview;
    if (ocrSettled) {
      if (ocrSettled.ok) {
        syncApiAvailability('ok');
        const rawOcr = ocrSettled.data;
        if (rawOcr && typeof rawOcr === 'object' && String(rawOcr.status || '').toUpperCase() === 'FAILED') {
          nextOcrState = {
            status: 'error',
            mode: 'ocr_extract',
            data: null,
            error: rawOcr.message || 'Nameplate OCR extraction could not read fields from this image.',
          };
          setNormalizedOcrReview(null);
          setOcrReviewDraft(null);
        } else {
          const normalized = normalizeOcrExtractResponse(rawOcr);
          if (!normalized) {
            nextOcrState = {
              status: 'error',
              mode: 'ocr_extract',
              data: null,
              error: 'Backend /ocr/extract returned an unexpected response structure.',
            };
          } else {
            nextNormalizedOcr = normalized;
            setNormalizedOcrReview(normalized);
            setOcrReviewDraft(createInitialReviewDraft(normalized));
            const toCompatField = (f, unit = '') => ({
              value:
                f && f.isUnknown
                  ? 'UNKNOWN'
                  : f && f.value !== null && f.value !== undefined
                    ? unit
                      ? `${f.value} ${unit}`
                      : String(f.value)
                    : 'UNKNOWN',
              provenance: f && !f.isUnknown ? PROVENANCE.OCR_EXTRACTED : PROVENANCE.UNKNOWN,
            });
            const formattedRawText = Array.isArray(normalized.rawText)
              ? normalized.rawText.join('\n')
              : normalized.rawText;
            nextOcrState = {
              status: 'success',
              mode: 'ocr_extract',
              data: {
                isMock: normalized.isMock,
                status: 'EXTRACTED',
                rawText: formattedRawText,
                confidence: normalized.overallConfidence,
                provenance: PROVENANCE.OCR_EXTRACTED,
                extractedFields: {
                  manufacturer: toCompatField(normalized.fields.manufacturer),
                  model: toCompatField(normalized.fields.model),
                  serialNumber: toCompatField(normalized.fields.serial_number),
                  manufacturingYear: toCompatField(normalized.fields.manufacturing_year),
                  ratedPower: toCompatField(normalized.fields.rated_power_kw, 'kW'),
                  voltage: toCompatField(normalized.fields.rated_voltage_v, 'V'),
                  current: toCompatField(normalized.fields.rated_current_a, 'A'),
                  speed: toCompatField(normalized.fields.rated_speed_rpm, 'RPM'),
                  frequency: toCompatField(normalized.fields.frequency_hz, 'Hz'),
                },
              },
              error: '',
            };
          }
        }
      } else {
        syncApiAvailability('error', ocrSettled.err);
        nextOcrState = {
          status: isUnavailableError(ocrSettled.err) ? 'unavailable' : 'error',
          mode: 'ocr_extract',
          data: null,
          error: ocrSettled.err?.message || 'POST /ocr/extract request failed.',
        };
      }
      setOcrState(nextOcrState);
    }

    const imgSucceeded =
      nextImgState.status === 'success' &&
      nextImgState.data &&
      nextImgState.data.status !== 'UNKNOWN' &&
      nextImgState.data.status !== 'FAILED';
    const ocrSucceeded =
      nextOcrState.status === 'success' &&
      nextOcrState.data &&
      nextOcrState.data.status !== 'UNKNOWN' &&
      nextOcrState.data.status !== 'FAILED';

    const hasValidSuccess = imgSucceeded || ocrSucceeded;
    const subjectParts = [];
    if (imgSucceeded && nextImgState.data.motorType) subjectParts.push(nextImgState.data.motorType);
    else if (motorFile) subjectParts.push(motorFile.name);
    if (ocrSucceeded && nextNormalizedOcr?.fields?.model && !nextNormalizedOcr.fields.model.isUnknown) {
      subjectParts.push(String(nextNormalizedOcr.fields.model.value));
    } else if (nameplateFile && !motorFile) {
      subjectParts.push(nameplateFile.name);
    }

    const provenance = ocrSucceeded
      ? nextOcrState.data.provenance || PROVENANCE.OCR_EXTRACTED
      : imgSucceeded
        ? nextImgState.data.provenance || PROVENANCE.ESTIMATED
        : PROVENANCE.UNKNOWN;

    upsertSessionRecord({
      id: sessionKey,
      sessionKey,
      timestamp: new Date().toLocaleTimeString(),
      action: hasValidSuccess ? 'Motor Identification' : 'Identification Incomplete',
      subject: subjectParts.join(' · ') || 'Uploaded Motor Inputs',
      provenance,
      isDemo: useMockData,
      countedScanned: false,
      countedIdentified: hasValidSuccess,
      countedPassportAvailable: false,
      countedPending: hasValidSuccess,
    });
  };

  const handleResetIdentification = () => {
    identifySessionCounter.current += 1;
    setIdentifyResetToken((n) => n + 1);
    setMotorFile(null);
    setMotorFileError('');
    setNameplateFile(null);
    setNameplateFileError('');
    setMotorIdState(IDLE_STATE);
    setOcrState(IDLE_STATE);
    setNormalizedOcrReview(null);
    setOcrReviewDraft(null);
  };

  // --- QR Upload + /analyze Workflow ---
  const handleSelectQrFile = (file) => {
    qrSessionCounter.current += 1;
    setQrFile(file);
    setQrFileError('');
    setQrValidationError('');
    setLocalDecodedQrText('');
    setQrState(IDLE_STATE);

    // Non-blocking local jsQR preview if readable
    decodeQrFromImageFile(file).then((res) => {
      if (res.decoded && res.payload) {
        setLocalDecodedQrText(res.payload);
      }
    });
  };

  const handleRemoveQrFile = () => {
    qrSessionCounter.current += 1;
    setQrFile(null);
    setQrFileError('');
    setQrValidationError('');
    setLocalDecodedQrText('');
    setQrState(IDLE_STATE);
  };

  const handleChangeQrPayload = (val) => {
    qrSessionCounter.current += 1;
    setQrPayloadInput(val);
    setQrValidationError('');
  };

  /**
   * Submits QR image file to FastAPI POST /analyze (multipart/form-data field "file").
   * Populates Passport, Screening, and Decision states without navigating away.
   */
  const handleAnalyzeQrImage = async (overrideFile = null, detectedText = '') => {
    if (qrState.status === 'loading') return;
    const targetFile = overrideFile || qrFile;
    if (!targetFile) {
      setQrValidationError('Upload or capture a QR image file to submit to /analyze.');
      return;
    }

    setQrValidationError('');
    const { useMockData } = getApiConfig();
    const sessionKey = `analyze-${qrSessionCounter.current}`;

    setActivePassport(null);
    setActiveScreening(null);
    setActiveDecision(null);
    setQrState({ status: 'loading', mode: 'analyze', data: null, error: '' });

    try {
      const response = await analyzeQrImage({ file: targetFile });
      syncApiAvailability('ok');

      const passport = response.passport || null;
      const screening = response.screening || null;
      const decision = response.decision || null;
      const isDemoResult = Boolean(
        response.isMock ||
          useMockData ||
          passport?.data_source === 'demo_record' ||
          passport?.passport_status === 'Demo Record' ||
          decision?.demo_data_warning,
      );

      setActivePassport(passport);
      setActiveScreening(screening);
      setActiveDecision(decision);

      const motorId =
        passport?.motor_id || passport?.motorIdentification?.motorId?.value || detectedText || targetFile.name;

      setQrState({
        status: 'success',
        mode: 'analyze',
        data: {
          sourceEndpoint: '/analyze',
          isMock: isDemoResult,
          status: passport ? 'FOUND' : 'UNKNOWN',
          qrPayload: detectedText || localDecodedQrText || motorId,
          passport,
          screening,
          decision,
        },
        error: '',
      });

      const compVer = String(passport?.composition_verification_status || '').toLowerCase();
      const verificationStatus =
        !isDemoResult && compVer === 'verified' ? PROVENANCE.INDEPENDENTLY_VERIFIED : PROVENANCE.UNVERIFIED;

      upsertSessionRecord({
        id: sessionKey,
        sessionKey,
        timestamp: new Date().toLocaleTimeString(),
        action: 'QR /analyze',
        subject: motorId,
        provenance: verificationStatus,
        isDemo: isDemoResult,
        countedScanned: true,
        countedIdentified: false,
        countedPassportAvailable: Boolean(passport),
        countedPending: verificationStatus !== PROVENANCE.INDEPENDENTLY_VERIFIED,
      });
    } catch (err) {
      syncApiAvailability('error', err);
      setQrState({
        status: isUnavailableError(err) ? 'unavailable' : 'error',
        mode: 'analyze',
        data: null,
        error: err instanceof Error ? err.message : 'Failed to analyze QR image via /analyze.',
      });
    }
  };

  /**
   * Separate manual payload-only lookup (mock/proposed /api/scan/qr),
   * never pretending text alone is a /analyze image upload.
   */
  const handleScanQrPayload = async () => {
    if (qrState.status === 'loading') return;
    setQrValidationError('');

    const resolvedPayload = qrPayloadInput.trim();
    if (!resolvedPayload) {
      setQrValidationError('Enter a QR payload string for payload lookup.');
      return;
    }

    const { useMockData } = getApiConfig();
    const sessionKey = `qr-${qrSessionCounter.current}`;
    setActivePassport(null);
    setActiveScreening(null);
    setActiveDecision(null);
    setQrState({ status: 'loading', mode: 'payload', data: null, error: '' });

    try {
      const result = await scanQrCode({ qrPayload: resolvedPayload });
      syncApiAvailability('ok');
      setQrState({
        status: 'success',
        mode: 'payload',
        data: { ...result, sourceEndpoint: '/api/scan/qr' },
        error: '',
      });

      const foundPassport = result.status === 'FOUND' && result.passport ? result.passport : null;
      setActivePassport(foundPassport);

      const verificationStatus =
        foundPassport?.traceability?.verificationStatus || PROVENANCE.UNKNOWN;
      const isMockRecord = Boolean(result.isMock || useMockData);
      const isVerifiedNonMock = !isMockRecord && verificationStatus === PROVENANCE.INDEPENDENTLY_VERIFIED;

      upsertSessionRecord({
        id: sessionKey,
        sessionKey,
        timestamp: new Date().toLocaleTimeString(),
        action: 'QR Payload Lookup',
        subject: resolvedPayload,
        provenance: verificationStatus,
        isDemo: isMockRecord,
        countedScanned: true,
        countedIdentified: false,
        countedPassportAvailable: Boolean(foundPassport),
        countedPending: !isVerifiedNonMock,
      });
    } catch (err) {
      syncApiAvailability('error', err);
      setQrState({
        status: isUnavailableError(err) ? 'unavailable' : 'error',
        mode: 'payload',
        data: null,
        error: err instanceof Error ? err.message : 'QR payload lookup failed.',
      });
    }
  };

  const handleLiveQrDetected = ({ payload, file }) => {
    if (!file) return;
    qrSessionCounter.current += 1;
    setQrFile(file);
    setQrFileError('');
    setLocalDecodedQrText(payload || '');
    setQrValidationError('');
    handleAnalyzeQrImage(file, payload || '');
  };

  const handleResetQr = () => {
    qrSessionCounter.current += 1;
    setQrResetToken((n) => n + 1);
    setQrFile(null);
    setQrFileError('');
    setLocalDecodedQrText('');
    setQrPayloadInput('');
    setQrValidationError('');
    setQrState(IDLE_STATE);
    setActivePassport(null);
    setActiveScreening(null);
    setActiveDecision(null);
  };

  const workspaceProps = {
    activeWorkflow: workspaceWorkflow,
    onChangeWorkflow: setWorkspaceWorkflow,
    motorFile,
    motorFileError,
    nameplateFile,
    nameplateFileError,
    qrFile,
    qrFileError,
    localDecodedQrText,
    qrPayloadInput,
    qrValidationError,
    motorIdState,
    ocrState,
    qrState,
    qrResetToken,
    identifyResetToken,
    activePassport,
    activeScreening,
    activeDecision,
    normalizedOcr: normalizedOcrReview,
    ocrReviewDraft,
    powerInput,
    massInput,
    powerEdited,
    massEdited,
    assessState: powerMassAssessState,
    validationError: powerMassValidationError,
    onSelectMotorFile: handleSelectMotorFile,
    onMotorFileError: (err) => {
      setMotorFile(null);
      setMotorFileError(err);
    },
    onRemoveMotorFile: handleRemoveMotorFile,
    onSelectNameplateFile: handleSelectNameplateFile,
    onNameplateFileError: (err) => {
      setNameplateFile(null);
      setNameplateFileError(err);
    },
    onRemoveNameplateFile: handleRemoveNameplateFile,
    onSelectQrFile: handleSelectQrFile,
    onQrFileError: (err) => {
      setQrFile(null);
      setQrFileError(err);
    },
    onRemoveQrFile: handleRemoveQrFile,
    onChangeQrPayload: handleChangeQrPayload,
    onAnalyzeQrImage: handleAnalyzeQrImage,
    onScanQrPayload: handleScanQrPayload,
    onLiveQrDetected: handleLiveQrDetected,
    onResetQr: handleResetQr,
    onOpenPassport: () => setActiveScreen('passport'),
    onOpenScreening: () => setActiveScreen('screening'),
    onOpenDecision: () => setActiveScreen('decision'),
    onIdentifyMotor: () => runMotorIdentification({ runImage: true, runOcr: true }),
    onExtractOcr: () => runMotorIdentification({ runImage: false, runOcr: true }),
    onRetryMotorId: () => runMotorIdentification({ runImage: true, runOcr: false }),
    onRetryOcr: () => runMotorIdentification({ runImage: false, runOcr: true }),
    onResetIdentification: handleResetIdentification,
    onOcrReviewFieldAction: handleOcrReviewFieldAction,
    onCompleteOcrReview: handleCompleteOcrReview,
    onChangePower: handleChangePowerInput,
    onChangeMass: handleChangeMassInput,
    onAssessMotor: handleAssessManualPowerToMass,
    onResetManualScreening: handleResetPowerToMass,
  };

  return (
    <AppShell
      activeScreen={validScreen}
      onNavigate={setActiveScreen}
      apiStatus={apiStatus}
      apiCheckMessage={apiCheckMessage}
      onCheckApi={handleCheckApi}
    >
      {validScreen === 'dashboard' && (
        <DashboardPage
          summary={summary}
          recentActivity={sessionRecords}
          activePassport={activePassport}
          activeScreening={activeScreening}
          activeDecision={activeDecision}
          motorIdState={motorIdState}
          ocrState={ocrState}
          onNavigate={setActiveScreen}
        />
      )}

      {validScreen === 'identify' && <IdentifyPage {...workspaceProps} />}

      {validScreen === 'passport' && (
        <PassportPage
          passport={activePassport}
          qrState={qrState}
          motorIdState={motorIdState}
          ocrState={ocrState}
          onNavigate={setActiveScreen}
        />
      )}

      {validScreen === 'screening' && (
        <ScreeningPage
          screening={activeScreening}
          passport={activePassport}
          decision={activeDecision}
          qrState={qrState}
          onNavigate={setActiveScreen}
        />
      )}

      {validScreen === 'decision' && (
        <DecisionPage
          decision={activeDecision}
          passport={activePassport}
          screening={activeScreening}
          qrState={qrState}
          onNavigate={setActiveScreen}
        />
      )}
    </AppShell>
  );
}
