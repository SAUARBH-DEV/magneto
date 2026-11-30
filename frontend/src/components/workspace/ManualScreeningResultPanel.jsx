import { Info, RefreshCw, ShieldAlert } from 'lucide-react';
import { STAGE_LABELS } from '../../constants/stages';
import { friendlyOperatorText } from '../../utils/analyzeNormalizer';
import {
  friendlyDecisionSummary,
  friendlyEvidenceLabel,
  friendlyEvidenceTier,
  friendlyScreeningSummary,
  friendlyStatusLabel,
} from '../../utils/userMessages';
import { StateBanner } from '../common/StateBanner';

/**
 * Operator-facing result for a manual motor assessment. The stored analysis
 * response is unchanged; calculated power values and study units are not shown.
 */
export function ManualScreeningResultPanel({
  assessState,
  liveRatioWPerKg,
  parsedCheck,
  hasAnyInput,
  onRetry,
  showScreeningAndDecision = false,
}) {
  const status = assessState?.status || 'idle';
  const result = assessState?.data || null;
  const subject = result?.subject || null;
  const screening = result?.screening || null;
  const decision = result?.decision || null;
  const evidenceQuality = screening?.evidence_quality || {};
  const requiredEvidence = Array.isArray(decision?.required_additional_evidence)
    ? decision.required_additional_evidence
    : [];
  const valuesReady = liveRatioWPerKg !== null;

  return (
    <section
      data-testid="power-to-mass-output-panel"
      aria-label="Motor assessment result panel"
      className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
        <div>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
            {STAGE_LABELS.stage3}
          </span>
          <h2 className="mt-0.5 text-lg font-bold text-white">
            {status === 'success' ? 'Motor Assessment Recorded' : 'Motor Assessment'}
          </h2>
        </div>

        <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-amber-300">
          Operator-supplied · not verified
        </span>
      </div>

      <div className="mt-4 space-y-4">
        {status === 'loading' && (
          <StateBanner
            variant="loading"
            title="Assessing motor..."
            message="Checking the rated power and motor mass you supplied."
          />
        )}

        {status === 'unavailable' && (
          <StateBanner
            variant="unavailable"
            title="Assessment service unavailable"
            message={assessState.error || 'The assessment service could not be reached.'}
            action={
              onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )
            }
          />
        )}

        {status === 'error' && (
          <StateBanner
            variant="error"
            title="Assessment could not be completed"
            message={assessState.error || 'The supplied values could not be assessed.'}
            action={
              onRetry &&
              parsedCheck?.valid && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )
            }
          />
        )}

        {status !== 'success' && (
          <>
            {valuesReady ? (
              <div className="rounded-xl border border-orange-500/35 bg-slate-950 p-4">
                <div className="font-mono text-[10px] text-slate-400 uppercase">Values ready</div>
                <div data-testid="power-to-mass-value" className="mt-1.5 text-sm font-semibold text-white">
                  Rated power and motor mass are ready to assess.
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  Select <strong className="text-white">Assess Motor</strong> to record this screening input.
                </p>
              </div>
            ) : (
              status === 'idle' && (
                <StateBanner
                  variant="empty"
                  title="No assessment yet"
                  message={
                    hasAnyInput
                      ? parsedCheck?.error || 'Enter positive values for both fields.'
                      : 'Enter rated power and motor mass to assess the motor.'
                  }
                />
              )
            )}
          </>
        )}

        {status === 'success' && result && (
          <div data-testid="manual-screening-backend-result" className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
              <div className="font-mono text-[10px] text-slate-400 uppercase">Assessment basis</div>
              <div className="mt-1 font-semibold text-white">
                {subject?.motor_id && subject.motor_id !== 'NO PASSPORT (UNKNOWN)'
                  ? subject.motor_id
                  : 'No passport linked'}
              </div>
              <div className="mt-1.5 text-slate-400">Operator-supplied values · not independently verified</div>
            </div>

            {showScreeningAndDecision && (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
                  <div className="font-mono text-[10px] text-amber-300 uppercase">Motor inspection status</div>
                  <div
                    data-testid="manual-screening-status"
                    className="mt-1 text-base font-bold text-white"
                  >
                    {friendlyStatusLabel(screening?.screening_status, 'Not screened')}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-300">
                    {friendlyEvidenceTier(evidenceQuality)}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <div className="font-mono text-[10px] text-slate-400 uppercase">Suggested route</div>
                  <div data-testid="manual-recommended-pathway" className="mt-1 text-sm font-bold text-white">
                    {friendlyStatusLabel(decision?.recommended_pathway, 'Not available')}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                  <div className="font-mono text-[10px] text-slate-400 uppercase">Guidance status</div>
                  <div
                    data-testid="manual-decision-status"
                    className="mt-1 flex items-center gap-1.5 text-sm font-bold text-amber-300"
                  >
                    <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{friendlyStatusLabel(decision?.decision_status, 'No verified result yet')}</span>
                  </div>
                </div>

                {(screening || decision) && (
                  <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs sm:col-span-3">
                    {screening && (
                      <p className="leading-relaxed text-slate-200">
                        {friendlyScreeningSummary(screening)}
                      </p>
                    )}
                    {decision && (
                      <p className="leading-relaxed text-slate-300">
                        {friendlyDecisionSummary(decision, 'Guidance is available.')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {showScreeningAndDecision && requiredEvidence.length > 0 && (
              <div data-testid="manual-required-evidence" className="space-y-2">
                <h3 className="font-mono text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
                  Verification still required
                </h3>
                {requiredEvidence.map((item, idx) => (
                  <div
                    key={item.evidence_type || idx}
                    className="rounded-lg border border-slate-800 bg-slate-950/75 p-3 text-xs"
                  >
                    <span className="font-semibold text-white">
                      {friendlyEvidenceLabel(item.evidence_type, 'Additional verification')}
                    </span>
                    {item.reason && (
                      <p className="mt-1 leading-relaxed text-slate-300">
                        {friendlyOperatorText(item.reason, 'Verification is required before a material claim.')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
        <span>
          Motor rating and mass support screening only. They do not identify magnet composition or turn
          unverified information into laboratory evidence.
        </span>
      </div>
    </section>
  );
}
