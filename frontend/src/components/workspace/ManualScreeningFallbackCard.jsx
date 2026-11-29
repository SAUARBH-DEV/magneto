import { useEffect, useId, useState } from 'react';
import { Calculator, Loader2, RotateCcw, ShieldAlert } from 'lucide-react';
import { screenManualMotor } from '../../services/magnetApi';
import {
  computePowerToMassRatio,
  extractNumericInput,
  validatePowerMassInputs,
} from '../../utils/powerToMass';
import { StateBanner } from '../common/StateBanner';
import { ManualScreeningResultPanel } from './ManualScreeningResultPanel';

const IDLE_ASSESS_STATE = {
  status: 'idle',
  data: null,
  error: '',
  errorCode: null,
  httpStatus: null,
  ratioWPerKg: null,
};

/**
 * Manual Motor Screening / Power-to-Mass component connected to POST /screening/manual.
 * Prefills numeric values from activePassport when available without overwriting user edits,
 * calculates local specific power preview, submits manual inputs to FastAPI without mutating
 * activePassport/activeScreening/activeDecision, and renders full unverified results.
 */
export function ManualScreeningFallbackCard({ activePassport, activeScreening }) {
  const powerInputId = useId();
  const massInputId = useId();

  const [powerInput, setPowerInput] = useState(() => extractNumericInput(activePassport?.rated_power_kw));
  const [massInput, setMassInput] = useState(() => extractNumericInput(activePassport?.motor_mass_kg));
  const [powerEdited, setPowerEdited] = useState(false);
  const [massEdited, setMassEdited] = useState(false);

  const [validationError, setValidationError] = useState('');
  const [assessState, setAssessState] = useState(IDLE_ASSESS_STATE);

  // Sync non-edited fields when activePassport updates without overwriting user edits
  useEffect(() => {
    if (!powerEdited) {
      setPowerInput(extractNumericInput(activePassport?.rated_power_kw));
    }
    if (!massEdited) {
      setMassInput(extractNumericInput(activePassport?.motor_mass_kg));
    }
    setAssessState(IDLE_ASSESS_STATE);
    setValidationError('');
  }, [activePassport, powerEdited, massEdited]);

  const prefilledPower = extractNumericInput(activePassport?.rated_power_kw);
  const prefilledMass = extractNumericInput(activePassport?.motor_mass_kg);
  const hasPrefilledValues = prefilledPower !== '' || prefilledMass !== '';

  const hasAnyInput = powerInput.trim() !== '' || massInput.trim() !== '';
  const hasUserEdit = powerEdited || massEdited;

  const parsedCheck = validatePowerMassInputs(powerInput, massInput);
  const liveRatioWPerKg = parsedCheck.valid
    ? computePowerToMassRatio(parsedCheck.power, parsedCheck.mass)
    : null;

  const handlePowerChange = (val) => {
    setPowerEdited(true);
    setPowerInput(val);
    setValidationError('');
    setAssessState(IDLE_ASSESS_STATE);
  };

  const handleMassChange = (val) => {
    setMassEdited(true);
    setMassInput(val);
    setValidationError('');
    setAssessState(IDLE_ASSESS_STATE);
  };

  const handleReset = () => {
    setPowerEdited(false);
    setMassEdited(false);
    setPowerInput(extractNumericInput(activePassport?.rated_power_kw));
    setMassInput(extractNumericInput(activePassport?.motor_mass_kg));
    setValidationError('');
    setAssessState(IDLE_ASSESS_STATE);
  };

  const handleAssessMotor = async () => {
    if (assessState.status === 'loading') return;

    const check = validatePowerMassInputs(powerInput, massInput);
    if (!check.valid) {
      setValidationError(check.error);
      setAssessState(IDLE_ASSESS_STATE);
      return;
    }

    const previewRatio = computePowerToMassRatio(check.power, check.mass);
    setValidationError('');
    setAssessState({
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
      setAssessState({
        status: 'success',
        data: response,
        error: '',
        errorCode: null,
        httpStatus: null,
        ratioWPerKg: response.calculation?.specific_power_w_per_kg ?? previewRatio,
      });
    } catch (err) {
      const unavailable = Boolean(err && (err.code === 'NETWORK_UNAVAILABLE' || err.code === 'TIMEOUT'));
      setAssessState({
        status: unavailable ? 'unavailable' : 'error',
        data: null,
        error: err instanceof Error ? err.message : 'Manual screening request failed.',
        errorCode: err?.code || 'API_ERROR',
        httpStatus: err?.status || null,
        ratioWPerKg: previewRatio,
      });
    }
  };

  const isLoading = assessState.status === 'loading';
  const showInlineFieldError = hasAnyInput && !parsedCheck.valid;

  return (
    <section
      aria-labelledby="manual-screening-fallback-heading"
      className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
              Manual Motor Screening / POST /screening/manual
            </span>
            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
              {hasUserEdit
                ? 'User-Provided · Not Verified'
                : hasPrefilledValues
                  ? 'Prefilled · Unverified'
                  : 'Not Verified'}
            </span>
          </div>
          <h2 id="manual-screening-fallback-heading" className="mt-1 text-base font-bold text-white sm:text-lg">
            Manual Power-to-Mass Screening
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Fallback when neither a QR code nor a nameplate is available. Computes local preview and calls FastAPI{' '}
            <span className="font-mono text-slate-300">POST /screening/manual</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          disabled={isLoading}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Inputs</span>
        </button>
      </div>

      {/* Input Fields */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={powerInputId}
            className="block font-mono text-[11px] font-semibold text-slate-300 uppercase"
          >
            Rated Power (kW)
          </label>
          <input
            id={powerInputId}
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            value={powerInput}
            disabled={isLoading}
            onChange={(e) => handlePowerChange(e.target.value)}
            placeholder="e.g. 6"
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:opacity-60"
          />
          <div className="mt-1 font-mono text-[10px] text-slate-500">
            {powerEdited
              ? 'User-Provided (Not Verified)'
              : prefilledPower !== ''
                ? 'Prefilled from Passport (Unverified)'
                : 'Awaiting user input (> 0 kW)'}
          </div>
        </div>

        <div>
          <label
            htmlFor={massInputId}
            className="block font-mono text-[11px] font-semibold text-slate-300 uppercase"
          >
            Motor Mass (kg)
          </label>
          <input
            id={massInputId}
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            value={massInput}
            disabled={isLoading}
            onChange={(e) => handleMassChange(e.target.value)}
            placeholder="e.g. 18"
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:opacity-60"
          />
          <div className="mt-1 font-mono text-[10px] text-slate-500">
            {massEdited
              ? 'User-Provided (Not Verified)'
              : prefilledMass !== ''
                ? 'Prefilled from Passport (Unverified)'
                : 'Awaiting user input (> 0 kg)'}
          </div>
        </div>
      </div>

      {/* Live Preview Bar + Assess Action */}
      <div className="grid gap-3 sm:grid-cols-12 sm:items-stretch">
        <div className="flex flex-col justify-center rounded-xl border border-orange-500/30 bg-slate-950 px-3.5 py-2.5 sm:col-span-8">
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 uppercase">
            <Calculator className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
            <span>Local Preview (Specific Power / Power-to-Mass)</span>
          </div>
          {liveRatioWPerKg !== null ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="font-mono text-lg font-bold text-amber-300">{liveRatioWPerKg} W/kg</span>
              <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                User-Provided / Unverified
              </span>
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-400">
              {hasAnyInput ? parsedCheck.error : 'Enter valid power (> 0 kW) and mass (> 0 kg).'}
            </p>
          )}
          {activeScreening?.screening_status && (
            <div className="mt-1 font-mono text-[10px] text-slate-400">
              Active /analyze screening status: <strong className="text-slate-200">{activeScreening.screening_status}</strong>
            </div>
          )}
        </div>

        <div className="flex sm:col-span-4">
          <button
            type="button"
            onClick={handleAssessMotor}
            disabled={isLoading || !hasAnyInput}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isLoading ? 'Assessing...' : 'Assess Motor'}</span>
          </button>
        </div>
      </div>

      {/* Inline Client Validation Error */}
      {(validationError || showInlineFieldError) && assessState.status !== 'error' && (
        <StateBanner
          variant="error"
          title="Invalid Manual Screening Inputs"
          message={validationError || parsedCheck.error}
        />
      )}

      {/* Backend Output Panel */}
      <ManualScreeningResultPanel
        assessState={assessState}
        liveRatioWPerKg={liveRatioWPerKg}
        parsedCheck={parsedCheck}
        hasAnyInput={hasAnyInput}
        onRetry={handleAssessMotor}
        showScreeningAndDecision
      />
    </section>
  );
}
