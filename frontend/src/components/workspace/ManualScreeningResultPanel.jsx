import {
  AlertTriangle,
  Calculator,
  FileWarning,
  Gauge,
  Info,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { StateBanner } from '../common/StateBanner';

function formatToken(raw) {
  if (!raw) return 'unknown';
  const words = String(raw).replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function sentinelBadgeClasses(val) {
  const upper = String(val || '').trim().toUpperCase();
  if (upper === 'NOT_APPLICABLE') return 'border-slate-600 bg-slate-800 text-slate-300';
  if (upper === 'UNVERIFIED') return 'border-orange-500/40 bg-orange-500/15 text-orange-300';
  if (upper === 'UNKNOWN') return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
  return 'border-slate-700 bg-slate-900 text-slate-300';
}

function ProvenanceEntryCard({ title, entry, valueUnit = '' }) {
  if (!entry) return null;
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/75 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 pb-2">
        <span className="font-bold text-white">{title}</span>
        <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-orange-300">
          {entry.verification || entry.status || 'unverified'}
        </span>
      </div>
      <div className="mt-2 space-y-1 font-mono text-[11px]">
        <div className="flex justify-between gap-2">
          <span className="text-slate-400">Origin:</span>
          <span className="text-slate-200">{entry.origin || 'UNKNOWN'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-400">Verification:</span>
          <span className="text-amber-300">{entry.verification || 'unverified'}</span>
        </div>
        {entry.value !== undefined && entry.value !== null && (
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Value:</span>
            <span className="text-white">
              {entry.value}
              {valueUnit ? ` ${valueUnit}` : ''}
            </span>
          </div>
        )}
        {Array.isArray(entry.derived_from) && entry.derived_from.length > 0 && (
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Derived From:</span>
            <span className="text-slate-300">{entry.derived_from.join(', ')}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Shared output display for Manual Power-to-Mass Screening (POST /screening/manual).
 * Used cleanly in both PowerToMassWorkflowPage (Right Column) and ManualScreeningFallbackCard.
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
  const calculation = result?.calculation || null;
  const screening = result?.screening || null;
  const decision = result?.decision || null;
  const provenance = result?.provenance || null;

  const eq = screening?.evidence_quality || {};
  const requiredEvidence = Array.isArray(decision?.required_additional_evidence)
    ? decision.required_additional_evidence
    : [];
  const missingInfo = Array.isArray(screening?.missing_information)
    ? screening.missing_information
    : [];
  const screeningFindings = Array.isArray(screening?.screening_findings)
    ? screening.screening_findings
    : [];

  return (
    <section
      data-testid="power-to-mass-output-panel"
      aria-label="Manual Specific Power Output Panel"
      className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
        <div>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Specific Power / Manual Screening Output</span>
          </span>
          <h2 className="mt-0.5 text-lg font-bold text-white">
            {status === 'success' ? 'Calculated Power-to-Mass Output' : 'Power-to-Mass Calculation'}
          </h2>
        </div>

        <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-amber-300">
          User-Provided · Not Verified
        </span>
      </div>

      <div className="mt-4 space-y-4">
        {/* Loading State */}
        {status === 'loading' && (
          <StateBanner
            variant="loading"
            title="Running Manual Screening via POST /screening/manual..."
            message="Sending rated power (kW) and motor mass (kg) to FastAPI without modifying passport records."
          />
        )}

        {/* Unavailable / Network / Timeout Error State */}
        {status === 'unavailable' && (
          <StateBanner
            variant="unavailable"
            title="Manual Screening Service Unavailable"
            message={assessState.error || 'Unable to reach POST /screening/manual.'}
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

        {/* HTTP 422 / HTTP 500 / Validation / Malformed Response Error State */}
        {status === 'error' && (
          <StateBanner
            variant="error"
            title={
              assessState.httpStatus
                ? `Backend Screening Request Failed (HTTP ${assessState.httpStatus})`
                : 'Manual Screening Request Failed'
            }
            message={assessState.error || 'POST /screening/manual failed.'}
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

        {/* Live Local Preview (shown cleanly before backend call, or alongside error so user keeps preview) */}
        {status !== 'success' && (
          <>
            {liveRatioWPerKg !== null ? (
              <div className="rounded-xl border border-orange-500/35 bg-slate-950 p-4">
                <div className="font-mono text-[10px] text-slate-400 uppercase">
                  Local Preview — Specific Power / Power-to-Mass Ratio
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
                  <span data-testid="power-to-mass-value" className="font-mono text-2xl font-bold text-amber-300">
                    {liveRatioWPerKg} W/kg
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    ({parsedCheck.power} kW × 1000 / {parsedCheck.mass} kg)
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  Click <strong className="text-white">Assess Motor</strong> in the left column to run backend
                  screening (<span className="font-mono text-slate-300">POST /screening/manual</span>).
                </p>
              </div>
            ) : (
              status === 'idle' && (
                <StateBanner
                  variant="empty"
                  title="No Power-to-Mass Screening Run Yet"
                  message={
                    hasAnyInput
                      ? parsedCheck?.error || 'Enter positive numeric values for both fields.'
                      : 'Enter positive Rated Power (kW) and Motor Mass (kg) in the left column and click Assess Motor to call POST /screening/manual.'
                  }
                />
              )
            )}
          </>
        )}

        {/* Confirmed Backend Response (POST /screening/manual) */}
        {status === 'success' && result && (
          <div data-testid="manual-screening-backend-result" className="space-y-4">
            {/* Primary Calculated Output */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-orange-500/35 bg-slate-950 p-4">
                <div className="font-mono text-[10px] text-slate-400 uppercase">
                  Backend Specific Power (W/kg)
                </div>
                <div
                  data-testid="power-to-mass-value"
                  className="mt-1 font-mono text-2xl font-bold text-amber-300"
                >
                  {calculation.specific_power_w_per_kg} W/kg
                </div>
                {calculation.formula && (
                  <div className="mt-1 font-mono text-[10px] text-slate-400">
                    Formula: {calculation.formula}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
                <div className="font-mono text-[10px] text-slate-400 uppercase">Assessment Subject</div>
                <div className="mt-1 font-mono text-sm font-bold text-white">
                  {subject?.type || 'manual_input'} · {subject?.motor_id || 'NO PASSPORT (UNKNOWN)'}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                    User-Provided · Unverified
                  </span>
                  <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    Lab Verified: {eq.laboratory_verified ? 'Yes' : 'No (false)'}
                  </span>
                </div>
              </div>
            </div>

            {showScreeningAndDecision && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
                    <div className="font-mono text-[10px] text-amber-300 uppercase">
                      Screening Status
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span
                        data-testid="manual-screening-status"
                        className="font-mono text-base font-bold uppercase text-white"
                      >
                        {screening.screening_status || 'unknown'}
                      </span>
                      <span className="rounded border border-amber-400/40 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                        {eq.overall_tier || 'unverified'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div className="font-mono text-[10px] text-slate-400 uppercase">
                      Recommended Pathway
                    </div>
                    <div data-testid="manual-recommended-pathway" className="mt-1 text-sm font-bold text-white">
                      {formatToken(decision.recommended_pathway)}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-orange-300">
                      {decision.recommended_pathway}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div className="font-mono text-[10px] text-slate-400 uppercase">
                      Decision Status
                    </div>
                    <div
                      data-testid="manual-decision-status"
                      className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-amber-300"
                    >
                      <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{decision.decision_status || 'unknown'}</span>
                    </div>
                  </div>
                </div>

                {(screening.screening_explanation || decision.decision_explanation) && (
                  <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-orange-400 uppercase">
                      <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Screening &amp; Decision Explanation</span>
                    </div>
                    {screening.screening_explanation && (
                      <p className="leading-relaxed text-slate-200">{screening.screening_explanation}</p>
                    )}
                    {decision.decision_explanation && (
                      <p className="leading-relaxed text-slate-300">{decision.decision_explanation}</p>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Provenance of Inputs & Calculated Specific Power */}
            <div>
              <h3 className="font-mono text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
                Field Provenance (POST /screening/manual)
              </h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <ProvenanceEntryCard
                  title="Rated Power"
                  entry={provenance.rated_power_kw}
                  valueUnit="kW"
                />
                <ProvenanceEntryCard
                  title="Motor Mass"
                  entry={provenance.motor_mass_kg}
                  valueUnit="kg"
                />
                <ProvenanceEntryCard
                  title="Calculated Specific Power"
                  entry={provenance.specific_power_w_per_kg}
                />
              </div>
            </div>

            {showScreeningAndDecision && (
              <>
                <div data-testid="manual-required-evidence">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      <span>Required Additional Evidence</span>
                    </h3>
                    <span className="font-mono text-[10px] text-slate-400">
                      {requiredEvidence.length} items
                    </span>
                  </div>

                  {requiredEvidence.length > 0 && (
                    <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                      {requiredEvidence.map((item, idx) => (
                        <div
                          key={item.evidence_type || idx}
                          className="rounded-lg border border-slate-800 bg-slate-950/75 p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-semibold text-white">{formatToken(item.evidence_type)}</span>
                            {item.blocks_confirmation && (
                              <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-rose-300">
                                BLOCKS CONFIRMATION
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-400">{item.evidence_type}</div>
                          {item.reason && (
                            <p className="mt-1.5 leading-relaxed text-slate-300">{item.reason}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(missingInfo.length > 0 || screeningFindings.length > 0) && (
                  <div className="grid gap-4 md:grid-cols-2">
                    {missingInfo.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-amber-300 uppercase">
                          <FileWarning className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Preserved Unknown / Unverified Fields</span>
                        </div>
                        <div className="space-y-2">
                          {missingInfo.map((m, idx) => (
                            <div
                              key={m.field || idx}
                              className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono font-bold text-white">{m.field}</span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${sentinelBadgeClasses(
                                    m.value,
                                  )}`}
                                >
                                  {m.value}
                                </span>
                              </div>
                              {m.reason && <p className="mt-1 text-[11px] text-slate-400">{m.reason}</p>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {screeningFindings.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs">
                        <div className="font-mono text-[11px] font-semibold text-slate-300 uppercase">
                          Screening Rule Findings
                        </div>
                        <div className="space-y-2">
                          {screeningFindings.map((f, idx) => (
                            <div
                              key={f.rule_id || idx}
                              className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono font-bold text-white">{f.rule_id}</span>
                                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                  {f.evidence_tier}
                                </span>
                              </div>
                              {f.interpretation && (
                                <p className="mt-1 leading-relaxed text-slate-300">{f.interpretation}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Scientific & Data Safeguard Notice */}
      <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
        <span>
          Specific power (power-to-mass ratio) is a supporting screening factor only — it never classifies a motor
          as a rare-earth candidate, never implies NdFeB or SmCo composition, and never upgrades laboratory
          verification. Manual assessments do not alter stored passport, screening, or decision records.
        </span>
      </div>
    </section>
  );
}
