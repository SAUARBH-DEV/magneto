import { useEffect, useMemo, useRef, useState } from 'react';
import { AppShell, NAV_SCREENS } from './components/common/AppShell';
import { DashboardPage } from './components/dashboard/DashboardPage';
import { FinalResultsPage } from './components/final/FinalResultsPage';
import { IdentifyPage } from './components/identify/IdentifyPage';
import { PassportPage } from './components/passport/PassportPage';
import { ScreeningPage } from './components/screening/ScreeningPage';
import { PROVENANCE } from './constants/provenance';
import { checkApiAvailability, getApiConfig } from './services/apiClient';
import {
  analyzeQrImage,
  analyzeQrRecommendations,
  assessMotorEvidence,
  extractNameplateOcr,
  fetchDemoScenarios,
  identifyImage,
  scanQrCode,
} from './services/magnetApi';
import {
  ALL_OCR_FIELDS,
  applyFieldReviewAction,
  confirmReviewedDraft,
  createInitialReviewDraft,
  createManualEntryBaseline,
  invalidateOperatorConfirmation,
  normalizeOcrExtractResponse,
} from './utils/ocrReview';
import {
  buildPassportDraft,
  normalizeVisualIdentification,
} from './utils/evidenceFusion';
import {
  computePowerToMassRatio,
  extractNumericInput,
  validatePowerMassInputs,
} from './utils/powerToMass';
import { decodeQrFromImageFile } from './utils/qrDecoder';
import { clearSessionState, loadSessionState, saveSessionState } from './utils/sessionStorage';
import { normalizeRecommendationForDisplay } from './utils/analyzeNormalizer';
import { friendlyMessage } from './utils/userMessages';

const IDLE_STATE = { status: 'idle', mode: null, data: null, error: '' };

function isUnavailableError(err) {
  return Boolean(err && (err.code === 'NETWORK_UNAVAILABLE' || err.code === 'TIMEOUT'));
}

function buildAssessOcrFields(reviewDraft) {
  if (!reviewDraft?.fields) return null;
  const payload = {};
  for (const def of ALL_OCR_FIELDS) {
    const entry = reviewDraft.fields[def.key];
    if (!entry) continue;
    const rawVal = entry.reviewed_value;
    const str = rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();
    if (!str || str.toUpperCase() === 'UNKNOWN') {
      payload[def.key] = { value: 'UNKNOWN', origin: 'unknown', confidence: null };
    } else {
      payload[def.key] = {
        value: rawVal,
        origin:
          entry.manually_corrected || entry.origin === 'manually_entered'
            ? 'manually_entered'
            : 'ocr_extracted',
        confidence: typeof entry.confidence === 'number' ? entry.confidence : null,
      };
    }
  }
  return payload;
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

  // Honest session counters & deduplicated activity records, restored safely after refresh
  const restoredSessionRef = useRef(null);
  if (restoredSessionRef.current === null) {
    restoredSessionRef.current = loadSessionState();
  }
  const [sessionRecords, setSessionRecords] = useState(restoredSessionRef.current.sessionRecords);
  const [lastSuccessfulMotor, setLastSuccessfulMotor] = useState(
    restoredSessionRef.current.lastSuccessfulMotor,
  );
  const identifySessionCounter = useRef(restoredSessionRef.current.nextIdentifyCounter);
  const qrSessionCounter = useRef(restoredSessionRef.current.nextQrCounter);

  useEffect(() => {
    saveSessionState({
      sessionRecords,
      lastSuccessfulMotor,
      nextIdentifyCounter: identifySessionCounter.current,
      nextQrCounter: qrSessionCounter.current,
    });
  }, [sessionRecords, lastSuccessfulMotor]);

  // Shared analysis result objects from POST /analyze (or mock fallback)
  const [activePassport, setActivePassport] = useState(null);
  const [activeScreening, setActiveScreening] = useState(null);
  const [activeDecision, setActiveDecision] = useState(null);

  // Additive material-aware guidance from POST /analyze/recommendations.
  // It is request-scoped and never persisted with dashboard session state.
  const [activeRecommendations, setActiveRecommendations] = useState(null);
  const [recommendationState, setRecommendationState] = useState(IDLE_STATE);
  const recommendationRequestRef = useRef(0);
  const qrAnalysisInFlightRef = useRef(null);

  // Non-persistent Nameplate OCR Human Review state inside Motor Workspace (never updates activePassport)
  const [normalizedOcrReview, setNormalizedOcrReview] = useState(null);
  const [ocrReviewDraft, setOcrReviewDraft] = useState(null);

  // Explicit, in-memory passport draft built only from operator-confirmed fields.
  // It never writes to the stored passport or changes the QR payload.
  const [passportDraft, setPassportDraft] = useState(null);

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

  // Operator-supplied Stage 3 observation; never inferred from photos or passport fields.
  const [coggingObservation, setCoggingObservation] = useState('not_supplied');

  // Explicit synthetic demonstration scenarios loaded from GET /demo/scenarios.
  const [demoScenariosState, setDemoScenariosState] = useState({
    status: 'idle',
    scenarios: [],
    error: '',
  });

  const loadDemoScenarios = async () => {
    if (getApiConfig().useMockData) {
      setDemoScenariosState({ status: 'idle', scenarios: [], error: '' });
      return;
    }
    setDemoScenariosState((prev) => ({ ...prev, status: 'loading', error: '' }));
    try {
      const scenarios = await fetchDemoScenarios();
      syncApiAvailability('ok');
      setDemoScenariosState({ status: 'success', scenarios, error: '' });
    } catch (err) {
      syncApiAvailability('error', err);
      setDemoScenariosState({
        status: isUnavailableError(err) ? 'unavailable' : 'error',
        scenarios: [],
        error: err instanceof Error ? err.message : 'Synthetic demo scenarios could not be loaded.',
      });
    }
  };

  useEffect(() => {
    loadDemoScenarios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applySharedAssessment = (response) => {
    const nextScreening = response?.screening || null;
    const nextDecision = response?.decision || null;
    const normalizedRecs = normalizeRecommendationForDisplay(response?.recommendations);
    setActiveScreening(nextScreening);
    setActiveDecision(nextDecision);
    if (normalizedRecs) {
      setActiveRecommendations(normalizedRecs);
      setRecommendationState({
        status: 'success',
        mode: 'recommendations',
        data: normalizedRecs,
        error: '',
      });
    } else {
      setActiveRecommendations(null);
      setRecommendationState({
        status: 'error',
        mode: 'recommendations',
        data: null,
        error: 'Material guidance was incomplete and was not shown.',
      });
    }
    return normalizedRecs;
  };

  const resetMotorEvidenceForNewSubject = () => {
    setMotorFile(null);
    setMotorFileError('');
    setNameplateFile(null);
    setNameplateFileError('');
    setMotorIdState(IDLE_STATE);
    setOcrState(IDLE_STATE);
    setNormalizedOcrReview(null);
    setOcrReviewDraft(null);
    setPassportDraft(null);
    setPowerEdited(false);
    setMassEdited(false);
    setPowerMassValidationError('');
    setPowerMassAssessState({ status: 'idle', message: '', ratioWPerKg: null });
    setCoggingObservation('not_supplied');
  };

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

  const runSharedPhysicalAssessment = async ({ powerVal, massVal, coggingVal }) => {
    const previewRatio =
      powerVal !== null && massVal !== null ? computePowerToMassRatio(powerVal, massVal) : null;

    setPowerMassValidationError('');
    setPowerMassAssessState({
      status: 'loading',
      data: null,
      error: '',
      errorCode: null,
      httpStatus: null,
      ratioWPerKg: previewRatio,
    });

    const operatorInputs = { cogging_observation: coggingVal || 'not_supplied' };
    if (powerVal !== null && massVal !== null) {
      operatorInputs.rated_power_kw = powerVal;
      operatorInputs.motor_mass_kg = massVal;
    }

    const ocrFieldsPayload = ocrReviewDraft?.operator_confirmed
      ? buildAssessOcrFields(ocrReviewDraft)
      : null;

    try {
      const response = await assessMotorEvidence({
        stage: 'physical_screening',
        motorId: activePassport?.motor_id || null,
        scenarioId: activePassport?.synthetic_showcase ? activePassport.motor_id : null,
        passport: activePassport || null,
        ocrFields: ocrFieldsPayload,
        operatorInputs,
      });
      syncApiAvailability('ok');
      applySharedAssessment(response);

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
        error: err instanceof Error ? err.message : 'Physical screening assessment failed.',
        errorCode: err?.code || 'API_ERROR',
        httpStatus: err?.status || null,
        ratioWPerKg: previewRatio,
      });
    }
  };

  const handleResetPowerToMass = () => {
    setPowerEdited(false);
    setMassEdited(false);
    setPowerInput(extractNumericInput(activePassport?.rated_power_kw));
    setMassInput(extractNumericInput(activePassport?.motor_mass_kg));
    setPowerMassValidationError('');
    setPowerMassAssessState({ status: 'idle', message: '', ratioWPerKg: null });
    setCoggingObservation('not_supplied');
  };

  const handleAssessManualPowerToMass = async () => {
    if (powerMassAssessState.status === 'loading') return;

    const hasPowerOrMassText =
      String(powerInput ?? '').trim() !== '' || String(massInput ?? '').trim() !== '';

    if (!hasPowerOrMassText && coggingObservation === 'not_supplied') {
      setPowerMassValidationError('Enter rated power and motor mass, or select a cogging observation.');
      return;
    }

    let powerVal = null;
    let massVal = null;
    if (hasPowerOrMassText) {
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
      powerVal = check.power;
      massVal = check.mass;
    }

    await runSharedPhysicalAssessment({
      powerVal,
      massVal,
      coggingVal: coggingObservation,
    });
  };

  const handleCoggingChange = (nextCogging) => {
    setCoggingObservation(nextCogging);
    const hasPowerOrMassText =
      String(powerInput ?? '').trim() !== '' || String(massInput ?? '').trim() !== '';
    const check = hasPowerOrMassText ? validatePowerMassInputs(powerInput, massInput) : { valid: false };
    const shouldReassess =
      check.valid ||
      powerMassAssessState.status === 'success' ||
      Boolean(activePassport) ||
      Boolean(ocrReviewDraft?.operator_confirmed) ||
      nextCogging !== 'not_supplied';

    if (shouldReassess && !getApiConfig().useMockData) {
      runSharedPhysicalAssessment({
        powerVal: check.valid ? check.power : null,
        massVal: check.valid ? check.mass : null,
        coggingVal: nextCogging,
      });
    }
  };

  const handleStartManualOcrEntry = () => {
    const baseline = createManualEntryBaseline();
    setNormalizedOcrReview(baseline);
    setOcrReviewDraft(createInitialReviewDraft(baseline));
    setPassportDraft(null);
    setOcrState({
      status: 'manual',
      mode: 'manual_entry',
      data: {
        isMock: false,
        status: 'MANUAL_ENTRY',
        rawText: null,
        confidence: null,
        provenance: PROVENANCE.UNVERIFIED,
        extractedFields: {},
      },
      error: '',
    });
  };

  const handleMarkRemainingOcrUnknown = () => {
    if (!normalizedOcrReview || !ocrReviewDraft) return;
    setOcrReviewDraft((prev) => {
      if (!prev) return prev;
      const nextFields = { ...prev.fields };
      for (const def of ALL_OCR_FIELDS) {
        if (nextFields[def.key]?.review_action === 'pending') {
          const ocrField = normalizedOcrReview.fields[def.key];
          nextFields[def.key] = applyFieldReviewAction(ocrField, 'keep_unknown');
        }
      }
      return invalidateOperatorConfirmation({
        ...prev,
        review_completed: false,
        review_status_label: 'Ready to complete unverified review',
        completed_at: null,
        fields: nextFields,
      });
    });
    setPassportDraft(null);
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
      const stillCompleted = action !== 'reset' && prev.review_completed && allActed;
      return invalidateOperatorConfirmation({
        ...prev,
        review_completed: stillCompleted,
        review_status_label: stillCompleted
          ? 'Reviewed transcription — still unverified'
          : allActed
            ? 'Ready to complete unverified review'
            : 'Pending human review',
        completed_at: action === 'reset' ? null : prev.completed_at,
        fields: nextFields,
      });
    });
    setPassportDraft(null);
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
    setPassportDraft(null);
  };

  /** Explicit confirmation is a deliberate second step after field review. */
  const handleConfirmOcrReview = () => {
    if (!ocrReviewDraft || !ocrReviewDraft.review_completed) return;
    const allActed = ALL_OCR_FIELDS.every(
      (def) => ocrReviewDraft.fields[def.key]?.review_action !== 'pending',
    );
    if (!allActed) return;
    setOcrReviewDraft((prev) => confirmReviewedDraft(prev));
    setPassportDraft(null);
  };

  /**
   * Creates an in-memory draft and evaluates it through the shared backend /assess
   * service so Stage 2 produces screening, decision, and recommendations while
   * preserving OCR/manual-entry provenance and unverified status.
   */
  const handleApplyReviewToPassportDraft = async () => {
    if (!ocrReviewDraft?.operator_confirmed) return;
    const localDraft = buildPassportDraft({ passport: activePassport, reviewDraft: ocrReviewDraft });
    setPassportDraft(localDraft);

    if (getApiConfig().useMockData) return;

    const ocrFieldsPayload = buildAssessOcrFields(ocrReviewDraft);
    const hasPowerMassText =
      String(powerInput ?? '').trim() !== '' || String(massInput ?? '').trim() !== '';
    const powerMassCheck = hasPowerMassText
      ? validatePowerMassInputs(powerInput, massInput)
      : { valid: false };
    const operatorInputs = {};
    if (coggingObservation && coggingObservation !== 'not_supplied') {
      operatorInputs.cogging_observation = coggingObservation;
    }
    if (powerMassCheck.valid && (powerEdited || massEdited)) {
      operatorInputs.rated_power_kw = powerMassCheck.power;
      operatorInputs.motor_mass_kg = powerMassCheck.mass;
    }

    const requestToken = ++recommendationRequestRef.current;
    setRecommendationState({ status: 'loading', mode: 'recommendations', data: null, error: '' });

    try {
      const response = await assessMotorEvidence({
        stage: 'ocr_review',
        motorId: activePassport?.motor_id || null,
        scenarioId: activePassport?.synthetic_showcase ? activePassport.motor_id : null,
        passport: activePassport || null,
        ocrFields: ocrFieldsPayload,
        operatorInputs: Object.keys(operatorInputs).length > 0 ? operatorInputs : null,
      });
      if (requestToken !== recommendationRequestRef.current) return;
      syncApiAvailability('ok');
      applySharedAssessment(response);

      const mergedDraft = response.passport
        ? { ...response.passport, operator_review: localDraft.operator_review }
        : localDraft;
      setPassportDraft(mergedDraft);

      if (!powerEdited && response.passport) {
        setPowerInput(extractNumericInput(response.passport.rated_power_kw));
      }
      if (!massEdited && response.passport) {
        setMassInput(extractNumericInput(response.passport.motor_mass_kg));
      }
    } catch (err) {
      if (requestToken !== recommendationRequestRef.current) return;
      syncApiAvailability('error', err);
      const unavailable = isUnavailableError(err);
      setActiveRecommendations(null);
      setRecommendationState({
        status: unavailable ? 'unavailable' : 'error',
        mode: 'recommendations',
        data: null,
        error: err instanceof Error ? err.message : 'Passport draft assessment could not be completed.',
      });
    }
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
    const succeeded = Boolean(record.countedScanned || record.countedIdentified);
    if (succeeded && record.subject) {
      setLastSuccessfulMotor({
        motorId: record.subject,
        source: record.action,
        timestamp: record.timestamp,
        provenance: record.provenance,
        isDemo: Boolean(record.isDemo),
        pathway: record.pathway || null,
      });
    }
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

  /** Invalidates any in-flight guidance request and removes its result. */
  const clearRecommendations = () => {
    recommendationRequestRef.current += 1;
    qrAnalysisInFlightRef.current = null;
    setActiveRecommendations(null);
    setRecommendationState(IDLE_STATE);
  };

  const handleCheckApi = async () => {
    setApiStatus('checking');
    setApiCheckMessage('');
    try {
      await checkApiAvailability();
      setApiStatus('available');
      setApiCheckMessage('Backend health check succeeded.');
      if (demoScenariosState.status !== 'success') {
        loadDemoScenarios();
      }
    } catch (err) {
      if (err && err.code === 'HEALTH_ENDPOINT_UNCONFIGURED') {
        setApiStatus('unchecked');
        setApiCheckMessage(err.message);
      } else if (isUnavailableError(err)) {
        setApiStatus('unavailable');
        setApiCheckMessage(err instanceof Error ? err.message : 'Connection could not be confirmed.');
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
    setPassportDraft(null);
    setOcrReviewDraft(null);
  };

  const handleRemoveNameplateFile = () => {
    identifySessionCounter.current += 1;
    setNameplateFile(null);
    setNameplateFileError('');
    setOcrState(IDLE_STATE);
    setNormalizedOcrReview(null);
    setPassportDraft(null);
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
      setPassportDraft(null);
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
        const visual = normalizeVisualIdentification({ response: imgSettled.data });
        nextImgState = {
          status: visual.status === 'IDENTIFIED'
            ? 'success'
            : visual.serviceUnavailable
              ? 'unavailable'
              : 'inconclusive',
          mode: 'photo_qr',
          data: visual,
          error: '',
        };
      } else {
        syncApiAvailability('error', imgSettled.err);
        const visual = normalizeVisualIdentification({ error: imgSettled.err });
        nextImgState = {
          status: visual.serviceUnavailable ? 'unavailable' : 'inconclusive',
          mode: 'photo_qr',
          data: visual,
          error: '',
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
          setPassportDraft(null);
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
          error: ocrSettled.err?.message || 'Nameplate reading could not be completed.',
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
    if (imgSucceeded && nextImgState.data.motorId) subjectParts.push(nextImgState.data.motorId);
    else if (imgSucceeded && nextImgState.data.motorType) subjectParts.push(nextImgState.data.motorType);
    else if (motorFile) subjectParts.push(motorFile.name);
    if (ocrSucceeded && nextNormalizedOcr?.fields?.model && !nextNormalizedOcr.fields.model.isUnknown) {
      subjectParts.push(String(nextNormalizedOcr.fields.model.value));
    } else if (nameplateFile && !motorFile) {
      subjectParts.push(nameplateFile.name);
    }

    const provenance = ocrSucceeded
      ? nextOcrState.data.provenance || PROVENANCE.OCR_EXTRACTED
      : imgSucceeded
        ? nextImgState.data.provenance || PROVENANCE.UNKNOWN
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
      pathway: null,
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
    setPassportDraft(null);
    setOcrReviewDraft(null);
  };

  // --- QR Upload + /analyze Workflow ---
  const handleSelectQrFile = (file) => {
    qrSessionCounter.current += 1;
    clearRecommendations();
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
    clearRecommendations();
    setQrFile(null);
    setQrFileError('');
    setQrValidationError('');
    setLocalDecodedQrText('');
    setQrState(IDLE_STATE);
  };

  const handleChangeQrPayload = (val) => {
    qrSessionCounter.current += 1;
    clearRecommendations();
    setQrPayloadInput(val);
    setQrValidationError('');
  };

  /** Requests additive guidance once and rejects late or mismatched results. */
  const loadRecommendationsForScan = async ({ file, motorId, requestToken }) => {
    try {
      const raw = await analyzeQrRecommendations({ file });
      if (requestToken !== recommendationRequestRef.current) return;

      const expectedId = String(motorId || '').trim();
      if (!expectedId || String(raw.motor_id || '').trim() !== expectedId) {
        setActiveRecommendations(null);
        setRecommendationState({
          status: 'error',
          mode: 'recommendations',
          data: null,
          error: 'Guidance did not match this motor and was not shown.',
        });
        return;
      }

      const normalized = normalizeRecommendationForDisplay(raw);
      if (!normalized) {
        setActiveRecommendations(null);
        setRecommendationState({
          status: 'error',
          mode: 'recommendations',
          data: null,
          error: 'Material guidance was incomplete and was not shown.',
        });
        return;
      }

      syncApiAvailability('ok');
      setActiveRecommendations(normalized);
      setRecommendationState({ status: 'success', mode: 'recommendations', data: normalized, error: '' });
    } catch (err) {
      if (requestToken !== recommendationRequestRef.current) return;
      syncApiAvailability('error', err);
      const unavailable = isUnavailableError(err) || err?.code === 'DEMO_UNAVAILABLE';
      setActiveRecommendations(null);
      setRecommendationState({
        status: unavailable ? 'unavailable' : 'error',
        mode: 'recommendations',
        data: null,
        error: friendlyMessage(
          err?.message,
          unavailable
            ? 'Material guidance is unavailable for this scan.'
            : 'Material guidance could not be loaded for this motor.',
        ),
      });
    }
  };

  /**
   * Submits QR image file to FastAPI POST /analyze (multipart/form-data field "file").
   * Populates Passport, Screening, and Decision states without navigating away.
   */
  const handleAnalyzeQrImage = async (overrideFile = null, detectedText = '') => {
    const targetFile = overrideFile || qrFile;
    if (!targetFile) {
      setQrValidationError('Upload or capture a QR image file to scan.');
      return;
    }
    // Ignore repeat clicks for the same file, but allow a newly selected scan
    // to supersede one that is still in flight.
    if (qrAnalysisInFlightRef.current?.file === targetFile) return;

    setQrValidationError('');
    const { useMockData } = getApiConfig();
    const sessionKey = `analyze-${qrSessionCounter.current}`;
    const requestToken = ++recommendationRequestRef.current;
    qrAnalysisInFlightRef.current = { file: targetFile, token: requestToken };

    setActivePassport(null);
    setActiveScreening(null);
    setActiveDecision(null);
    setActiveRecommendations(null);
    resetMotorEvidenceForNewSubject();
    setRecommendationState({ status: 'loading', mode: 'recommendations', data: null, error: '' });
    setQrState({ status: 'loading', mode: 'analyze', data: null, error: '' });

    try {
      const response = await analyzeQrImage({ file: targetFile });
      if (requestToken !== recommendationRequestRef.current) return;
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
        pathway: decision?.recommended_pathway || null,
      });

      await loadRecommendationsForScan({ file: targetFile, motorId, requestToken });
      if (qrAnalysisInFlightRef.current?.token === requestToken) {
        qrAnalysisInFlightRef.current = null;
      }
    } catch (err) {
      if (requestToken !== recommendationRequestRef.current) return;
      if (qrAnalysisInFlightRef.current?.token === requestToken) {
        qrAnalysisInFlightRef.current = null;
      }
      syncApiAvailability('error', err);
      setActiveRecommendations(null);
      setRecommendationState(IDLE_STATE);
      setQrState({
        status: isUnavailableError(err) ? 'unavailable' : 'error',
        mode: 'analyze',
        data: null,
        error: err instanceof Error ? err.message : 'QR scan could not be completed.',
      });
    }
  };

  /**
   * Separate manual payload-only lookup (confirmed /api/scan/qr),
   * never pretending text alone is a /analyze image upload.
   */
  const handleScanQrPayload = async () => {
    if (qrState.status === 'loading') return;
    setQrValidationError('');

    const resolvedPayload = qrPayloadInput.trim();
    if (!resolvedPayload) {
      setQrValidationError('Enter the QR code text to look up.');
      return;
    }

    const { useMockData } = getApiConfig();
    const sessionKey = `qr-${qrSessionCounter.current}`;
    clearRecommendations();
    setActivePassport(null);
    setActiveScreening(null);
    setActiveDecision(null);
    resetMotorEvidenceForNewSubject();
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
      const foundScreening = foundPassport ? result.screening || null : null;
      const foundDecision = foundPassport ? result.decision || null : null;

      setActivePassport(foundPassport);
      setActiveScreening(foundScreening);
      setActiveDecision(foundDecision);

      if (foundPassport && result.recommendations) {
        const normalizedRecs = normalizeRecommendationForDisplay(result.recommendations);
        if (normalizedRecs) {
          setActiveRecommendations(normalizedRecs);
          setRecommendationState({
            status: 'success',
            mode: 'recommendations',
            data: normalizedRecs,
            error: '',
          });
        } else {
          setActiveRecommendations(null);
          setRecommendationState({
            status: 'error',
            mode: 'recommendations',
            data: null,
            error: 'Material guidance was incomplete and was not shown.',
          });
        }
      } else if (foundPassport && useMockData) {
        setActiveRecommendations(null);
        setRecommendationState({
          status: 'unavailable',
          mode: 'recommendations',
          data: null,
          error: 'Material guidance is unavailable while sample demo data is active.',
        });
      } else {
        clearRecommendations();
      }

      const compVer = String(foundPassport?.composition_verification_status || '').toLowerCase();
      const isMockRecord = Boolean(
        result.isMock ||
          useMockData ||
          foundPassport?.data_source === 'demo_record' ||
          foundPassport?.passport_status === 'Demo Record',
      );
      const verificationStatus =
        !isMockRecord && compVer === 'verified'
          ? PROVENANCE.INDEPENDENTLY_VERIFIED
          : foundPassport
            ? PROVENANCE.UNVERIFIED
            : PROVENANCE.UNKNOWN;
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
        pathway: foundDecision?.recommended_pathway || null,
      });
    } catch (err) {
      syncApiAvailability('error', err);
      setActiveRecommendations(null);
      setRecommendationState(IDLE_STATE);
      setQrState({
        status: isUnavailableError(err) ? 'unavailable' : 'error',
        mode: 'payload',
        data: null,
        error: err instanceof Error ? err.message : 'QR code text lookup could not be completed.',
      });
    }
  };

  /** Loads one of the three backend synthetic showcase scenarios without mutating motors.json. */
  const handleLoadDemoScenario = (scenario) => {
    if (!scenario || !scenario.passport) return;
    recommendationRequestRef.current += 1;
    qrAnalysisInFlightRef.current = null;
    resetMotorEvidenceForNewSubject();
    setQrResetToken((n) => n + 1);
    setQrFile(null);
    setQrFileError('');
    setLocalDecodedQrText('');
    setQrPayloadInput('');
    setQrValidationError('');
    setQrState(IDLE_STATE);

    setActivePassport(scenario.passport);
    setActiveScreening(scenario.screening || null);
    setActiveDecision(scenario.decision || null);

    const normalizedRecs = normalizeRecommendationForDisplay(scenario.recommendations);
    if (normalizedRecs) {
      setActiveRecommendations(normalizedRecs);
      setRecommendationState({
        status: 'success',
        mode: 'recommendations',
        data: normalizedRecs,
        error: '',
      });
    } else {
      setActiveRecommendations(null);
      setRecommendationState(IDLE_STATE);
    }

    const sessionKey = `demo-${scenario.scenario_id}-${Date.now()}`;
    upsertSessionRecord({
      id: sessionKey,
      sessionKey,
      timestamp: new Date().toLocaleTimeString(),
      action: 'Synthetic Demo Scenario',
      subject: `${scenario.scenario_id} (SYNTHETIC DEMO DATA)`,
      provenance: PROVENANCE.UNVERIFIED,
      isDemo: true,
      countedScanned: false,
      countedIdentified: false,
      countedPassportAvailable: true,
      countedPending: true,
      pathway: scenario.decision?.recommended_pathway || null,
    });
  };

  const handleLiveQrDetected = ({ payload, file }) => {
    if (!file) return;
    qrSessionCounter.current += 1;
    clearRecommendations();
    setQrFile(file);
    setQrFileError('');
    setLocalDecodedQrText(payload || '');
    setQrValidationError('');
    handleAnalyzeQrImage(file, payload || '');
  };

  const handleResetQr = () => {
    qrSessionCounter.current += 1;
    clearRecommendations();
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

  /** Clears only real app-generated session data; no stats are inferred or invented. */
  const handleResetDemoSession = () => {
    clearSessionState();
    setSessionRecords([]);
    setLastSuccessfulMotor(null);
    identifySessionCounter.current = 1;
    qrSessionCounter.current = 1;
    clearRecommendations();

    setQrResetToken((n) => n + 1);
    setIdentifyResetToken((n) => n + 1);
    setMotorFile(null);
    setMotorFileError('');
    setNameplateFile(null);
    setNameplateFileError('');
    setMotorIdState(IDLE_STATE);
    setOcrState(IDLE_STATE);
    setQrFile(null);
    setQrFileError('');
    setLocalDecodedQrText('');
    setQrPayloadInput('');
    setQrValidationError('');
    setQrState(IDLE_STATE);
    setNormalizedOcrReview(null);
    setPassportDraft(null);
    setOcrReviewDraft(null);
    setActivePassport(null);
    setActiveScreening(null);
    setActiveDecision(null);
    setPowerEdited(false);
    setMassEdited(false);
    setPowerInput('');
    setMassInput('');
    setPowerMassValidationError('');
    setPowerMassAssessState({ status: 'idle', message: '', ratioWPerKg: null });
    setCoggingObservation('not_supplied');
  };

  /** Opens a specific stage directly instead of always landing on Stage 1. */
  const openWorkspaceStage = (stageId) => {
    setWorkspaceWorkflow(stageId);
    setActiveScreen('identify');
  };

  const effectivePassport = activePassport || passportDraft;

  const workspaceProps = {
    activeWorkflow: workspaceWorkflow,
    onChangeWorkflow: setWorkspaceWorkflow,
    demoScenariosState,
    onLoadDemoScenario: (scenario) => {
      handleLoadDemoScenario(scenario);
    },
    onRetryDemoScenarios: loadDemoScenarios,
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
    activePassport: effectivePassport,
    activeScreening,
    activeDecision,
    activeRecommendations,
    recommendationState,
    normalizedOcr: normalizedOcrReview,
    ocrReviewDraft,
    passportDraft,
    powerInput,
    massInput,
    powerEdited,
    massEdited,
    assessState: powerMassAssessState,
    validationError: powerMassValidationError,
    coggingObservation,
    onCoggingChange: handleCoggingChange,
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
    onStartManualOcrEntry: handleStartManualOcrEntry,
    onMarkRemainingOcrUnknown: handleMarkRemainingOcrUnknown,
    onOcrReviewFieldAction: handleOcrReviewFieldAction,
    onCompleteOcrReview: handleCompleteOcrReview,
    onConfirmOperatorReview: handleConfirmOcrReview,
    onApplyReviewToPassportDraft: handleApplyReviewToPassportDraft,
    onChangePower: handleChangePowerInput,
    onChangeMass: handleChangeMassInput,
    onAssessMotor: handleAssessManualPowerToMass,
    onResetManualScreening: handleResetPowerToMass,
  };

  // Final Results mirrors the workspace's manual-screening precedence without mutating /analyze state.
  const finalScreening = powerMassAssessState.data?.screening || activeScreening;
  const finalDecision = powerMassAssessState.data?.decision || activeDecision;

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
          lastSuccessfulMotor={lastSuccessfulMotor}
          activePassport={effectivePassport}
          activeScreening={activeScreening}
          activeDecision={activeDecision}
          activeRecommendations={activeRecommendations}
          recommendationState={recommendationState}
          motorIdState={motorIdState}
          ocrState={ocrState}
          demoScenariosState={demoScenariosState}
          onLoadDemoScenario={(scenario) => {
            handleLoadDemoScenario(scenario);
            setWorkspaceWorkflow('qr');
            setActiveScreen('identify');
          }}
          onRetryDemoScenarios={loadDemoScenarios}
          onNavigate={setActiveScreen}
          onOpenWorkspaceStage={openWorkspaceStage}
          onResetSession={handleResetDemoSession}
        />
      )}

      {validScreen === 'identify' && <IdentifyPage {...workspaceProps} />}

      {validScreen === 'passport' && (
        <PassportPage
          passport={activePassport}
          qrState={qrState}
          motorIdState={motorIdState}
          ocrState={ocrState}
          passportDraft={passportDraft}
          onNavigate={setActiveScreen}
        />
      )}

      {validScreen === 'screening' && (
        <ScreeningPage
          screening={activeScreening}
          passport={effectivePassport}
          decision={activeDecision}
          recommendations={activeRecommendations}
          recommendationState={recommendationState}
          qrState={qrState}
          onNavigate={setActiveScreen}
        />
      )}

      {validScreen === 'decision' && (
        <FinalResultsPage
          passport={effectivePassport}
          qrRetrieved={Boolean(activePassport)}
          screening={finalScreening}
          decision={finalDecision}
          recommendations={activeRecommendations}
          recommendationState={recommendationState}
          motorIdState={motorIdState}
          ocrState={ocrState}
          normalizedOcr={normalizedOcrReview}
          ocrReviewDraft={ocrReviewDraft}
          coggingObservation={coggingObservation}
          assessState={powerMassAssessState}
          onNavigate={setActiveScreen}
        />
      )}
    </AppShell>
  );
}
