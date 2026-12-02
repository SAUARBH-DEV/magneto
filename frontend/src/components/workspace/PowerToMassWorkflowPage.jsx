import { useId } from 'react';
import { Loader2, RotateCcw, ShieldAlert } from 'lucide-react';
import { STAGE_LABELS } from '../../constants/stages';
import {
  computePowerToMassRatio,
  extractNumericInput,
  validatePowerMassInputs,
} from '../../utils/powerToMass';
import { StateBanner } from '../common/StateBanner';
import { DecisionPage } from '../decision/DecisionPage';
import { PhysicalScreeningCard } from '../screening/PhysicalScreeningCard';
import { ScreeningPage } from '../screening/ScreeningPage';
import { ManualScreeningResultPanel } from './ManualScreeningResultPanel';
import {
  WORKSPACE_LEFT_COL,
  WORKSPACE_RIGHT_COL,
  WORKSPACE_TWO_COL_GRID,
} from './WorkflowContextCards';

/**
 * Motor Workspace Subpage 3: Manual Power-to-Mass Screening
 *  - Left Column: Rated Power (kW) & Motor Mass (kg) inputs, Assess Motor action,
 *    and Screening (controls + results)
 *  - Right Column: Calculated Specific Power / Power-to-Mass Ratio & provenance output,
 *    and Recycling Decision (controls + results)
 */
export function PowerToMassWorkflowPage({
  powerInput,
  massInput,
  powerEdited = false,
  massEdited = false,
  assessState = { status: 'idle', message: '', ratioWPerKg: null },
  validationError = '',
  coggingObservation = 'not_supplied',
  onCoggingChange,
  activePassport,
  activeScreening,
  activeDecision,
  activeRecommendations,
  recommendationState,
  qrState,
  onChangePower,
  onChangeMass,
  onAssessMotor,
  onResetManualScreening,
  onOpenScreening,
  onOpenDecision,
}) {
  const powerInputId = useId();
  const massInputId = useId();

  const prefilledPower = extractNumericInput(activePassport?.rated_power_kw);
  const prefilledMass = extractNumericInput(activePassport?.motor_mass_kg);
  const hasPrefilledValues = prefilledPower !== '' || prefilledMass !== '';

  const hasAnyInput = String(powerInput ?? '').trim() !== '' || String(massInput ?? '').trim() !== '';
  const hasUserEdit = powerEdited || massEdited;

  const parsedCheck = validatePowerMassInputs(powerInput, massInput);
  const liveRatioWPerKg = parsedCheck.valid
    ? computePowerToMassRatio(parsedCheck.power, parsedCheck.mass)
    : null;

  const isLoading = assessState.status === 'loading';
  const showInlineFieldError = hasAnyInput && !parsedCheck.valid;
  const stagePassport = assessState?.data?.passport || activePassport;

  return (
    <div data-testid="workflow-page-power-to-mass" className={WORKSPACE_TWO_COL_GRID}>
      {/* LEFT COLUMN — Input & Actions */}
      <div data-testid="workspace-left-col" className={WORKSPACE_LEFT_COL}>
        <PhysicalScreeningCard
          coggingObservation={coggingObservation}
          onCoggingChange={onCoggingChange}
          passport={stagePassport}
          screening={assessState?.data?.screening || activeScreening}
          decision={assessState?.data?.decision || activeDecision}
        />

        <section
          aria-labelledby="manual-screening-fallback-heading"
          className="rounded-xl border border-slate-800 bg-slate-900 p-5"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
                  {STAGE_LABELS.stage3}
                </span>
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                  {hasUserEdit
                    ? 'Operator-entered · not verified'
                    : hasPrefilledValues
                      ? 'From passport · unverified'
                      : 'Not verified'}
                </span>
              </div>
              <h2
                id="manual-screening-fallback-heading"
                className="mt-1 text-base font-bold text-white sm:text-lg"
              >
                Rated Power &amp; Motor Mass
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Enter rated power and motor mass when neither a QR code nor a readable nameplate is available.
              </p>
            </div>

            <button
              type="button"
              onClick={onResetManualScreening}
              disabled={isLoading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Inputs</span>
            </button>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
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
                onChange={(e) => onChangePower(e.target.value)}
                placeholder="e.g. 5.5"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:opacity-60"
              />
              <div className="mt-1 font-mono text-[10px] text-slate-500">
                {powerEdited
                  ? 'Operator-entered · not verified'
                  : prefilledPower !== ''
                    ? 'From passport · unverified'
                    : 'Waiting for a value above 0 kW'}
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
                onChange={(e) => onChangeMass(e.target.value)}
                placeholder="e.g. 18"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:opacity-60"
              />
              <div className="mt-1 font-mono text-[10px] text-slate-500">
                {massEdited
                  ? 'Operator-entered · not verified'
                  : prefilledMass !== ''
                    ? 'From passport · unverified'
                    : 'Waiting for a value above 0 kg'}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3.5">
            <div className="text-[11px] text-slate-400">
              Used to support screening only. These values are never treated as material verification.
            </div>

            <button
              type="button"
              onClick={onAssessMotor}
              disabled={isLoading || (!hasAnyInput && coggingObservation === 'not_supplied')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isLoading ? 'Assessing...' : 'Assess Motor'}</span>
            </button>
          </div>

          {(validationError || showInlineFieldError) && assessState.status !== 'error' && (
            <div className="mt-3">
              <StateBanner
                variant="error"
                title="Invalid Manual Screening Inputs"
                message={validationError || parsedCheck.error}
              />
            </div>
          )}
        </section>

        <ScreeningPage
          screening={assessState?.data?.screening || activeScreening}
          passport={stagePassport}
          decision={assessState?.data?.decision || activeDecision}
          recommendations={activeRecommendations}
          recommendationState={recommendationState}
          qrState={qrState}
          onNavigate={onOpenScreening ? () => onOpenScreening() : undefined}
          embedded
        />
      </div>

      {/* RIGHT COLUMN — Output */}
      <div data-testid="workspace-right-col" className={WORKSPACE_RIGHT_COL}>
        <ManualScreeningResultPanel
          assessState={assessState}
          liveRatioWPerKg={liveRatioWPerKg}
          parsedCheck={parsedCheck}
          hasAnyInput={hasAnyInput}
          passport={stagePassport}
          coggingObservation={coggingObservation}
          onRetry={onAssessMotor}
          showScreeningAndDecision
        />

        <DecisionPage
          decision={assessState?.data?.decision || activeDecision}
          passport={stagePassport}
          screening={assessState?.data?.screening || activeScreening}
          recommendations={activeRecommendations}
          recommendationState={recommendationState}
          qrState={qrState}
          onNavigate={onOpenDecision ? () => onOpenDecision() : undefined}
          embedded
        />
      </div>
    </div>
  );
}
