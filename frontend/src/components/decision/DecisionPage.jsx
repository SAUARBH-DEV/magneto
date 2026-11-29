import { AlertTriangle, ArrowLeft, GitMerge, Info, ShieldAlert } from 'lucide-react';
import { StateBanner } from '../common/StateBanner';

function formatLabel(raw) {
  if (!raw) return 'Unknown';
  return String(raw).replace(/_/g, ' ');
}

function renderStructuredValue(val) {
  if (val === null || val === undefined) return 'Unavailable';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'object') return JSON.stringify(val, null, 2);
  return String(val);
}

/**
 * Determines strictly from existing backend `passport`, `screening`, and `decision`
 * outputs whether the motor should display the preliminary unverified rare-earth
 * candidate indicator. Never overrides or computes backend decisions.
 */
function shouldShowRareEarthCandidateIndicator(passport, screening, decision) {
  if (!decision) return false;

  const findings = Array.isArray(decision.decision_findings) ? decision.decision_findings : [];
  const alternatives = Array.isArray(decision.alternative_pathways) ? decision.alternative_pathways : [];
  const screeningFindings = Array.isArray(screening?.screening_findings) ? screening.screening_findings : [];

  const noMagnetRule = findings.find((f) => f.rule_id === 'DEC_NO_MAGNET');
  const topologyRule = screeningFindings.find((f) => f.rule_id === 'TOPOLOGY_APPLICABILITY');
  const compGateRule = findings.find((f) => f.rule_id === 'DEC_COMPOSITION_GATE');

  const motorTypeLower = String(
    passport?.motor_type || topologyRule?.value?.motor_type || '',
  ).toLowerCase();
  const topologyCategory = String(topologyRule?.value?.category || '').toLowerCase();
  const compStatusLower = String(
    passport?.composition_verification_status || compGateRule?.value?.status || '',
  ).toLowerCase();

  // Exclude induction motors or any record where magnet recovery is NOT_APPLICABLE
  if (motorTypeLower.includes('induction') || topologyCategory === 'induction') {
    return false;
  }
  if (
    noMagnetRule ||
    compStatusLower === 'not_applicable' ||
    String(decision.recommended_pathway || '').toLowerCase() === 'conventional_motor_recycling' ||
    passport?.permanent_magnet_present === false
  ) {
    return false;
  }

  // Only show when existing passport / screening / decision data report potential PM context without lab confirmation
  const isVerifiedComposition = compStatusLower === 'verified' && Boolean(compGateRule?.value?.permitted);
  if (isVerifiedComposition) return false;

  const hasPmReport =
    passport?.permanent_magnet_present === true ||
    findings.some((f) => f.rule_id === 'DEC_UNVERIFIED_FALLBACK' && f.value?.permanent_magnet_present === true) ||
    screeningFindings.some((f) => f.rule_id === 'MAGNET_PRESENCE' && f.value === true) ||
    alternatives.some((a) => a.pathway === 'direct_magnet_recycling');

  return hasPmReport;
}

/**
 * Screen E: Recycling Decision Dashboard
 * Strictly renders backend-returned `decision` fields without implementing
 * decision rules or treating alternative possibilities as confirmed routes.
 */
export function DecisionPage({
  decision,
  passport = null,
  screening = null,
  qrState,
  onNavigate,
  embedded = false,
  sourceBadge = null,
}) {
  if (!decision) {
    if (!embedded) {
      if (qrState?.status === 'loading') {
        return (
          <StateBanner
            variant="loading"
            title="Analyzing Recycling Decision..."
            message="Waiting for /analyze response from FastAPI."
          />
        );
      }
      if (qrState?.status === 'unavailable') {
        return (
          <StateBanner
            variant="unavailable"
            title="Decision Service Unavailable"
            message={qrState.error}
            action={
              <button
                type="button"
                onClick={() => onNavigate('identify')}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
              >
                Back to Workspace
              </button>
            }
          />
        );
      }
      if (qrState?.status === 'error') {
        return (
          <StateBanner
            variant="error"
            title="Recycling Decision Analysis Failed"
            message={qrState.error}
            action={
              <button
                type="button"
                onClick={() => onNavigate('identify')}
                className="rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                Back to Workspace
              </button>
            }
          />
        );
      }
    }

    return (
      <div
        data-testid="decision-results-panel"
        className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
              Recovery Decision Support
            </span>
            {embedded ? (
              <h2 className="mt-0.5 text-lg font-bold text-white">Recycling Decision Results</h2>
            ) : (
              <h1 className="mt-0.5 text-xl font-bold text-white">Recycling Decision Dashboard</h1>
            )}
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(embedded ? 'decision' : 'identify')}
              className={
                embedded
                  ? 'inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-slate-500 hover:bg-slate-800'
                  : 'inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-500'
              }
            >
              {!embedded && <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{embedded ? 'Open Full Decision' : 'Go to Motor Workspace'}</span>
            </button>
          )}
        </div>

        <div className="mt-4">
          {embedded && qrState?.status === 'loading' ? (
            <StateBanner
              variant="loading"
              title="Analyzing Recycling Decision..."
              message="Waiting for /analyze decision output from FastAPI."
            />
          ) : (
            <StateBanner
              variant="empty"
              title="No recycling decision loaded yet"
              message={
                embedded
                  ? 'Analyze a QR image in the left column to display backend pathway recommendation, alternative possibilities, and required verification evidence.'
                  : 'Analyze a motor QR image in Motor Workspace to display backend pathway recommendation, alternative possibilities, and required verification evidence.'
              }
            />
          )}
        </div>
      </div>
    );
  }

  const findings = Array.isArray(decision.decision_findings) ? decision.decision_findings : [];
  const alternatives = Array.isArray(decision.alternative_pathways) ? decision.alternative_pathways : [];
  const requiredEvidence = Array.isArray(decision.required_additional_evidence)
    ? decision.required_additional_evidence
    : [];

  const isDemoWarning = Boolean(
    decision.demo_data_warning ||
      decision.isMock ||
      findings.some((f) => f.rule_id === 'DEC_DEMO_CAP' && f.value?.is_demo),
  );
  const isInsufficient =
    decision.decision_status === 'insufficient_information' ||
    decision.recommended_pathway === 'further_inspection';
  const showRareEarthCandidate = shouldShowRareEarthCandidateIndicator(
    passport,
    screening,
    decision,
  );
  const candidateMagnetType =
    passport?.magnet_type ||
    findings.find((f) => f.rule_id === 'DEC_UNVERIFIED_FALLBACK')?.value?.magnet_type ||
    null;

  return (
    <div data-testid="decision-results-panel" className={embedded ? 'space-y-4' : 'space-y-5'}>
      {isDemoWarning && (
        <StateBanner
          variant="demo"
          title="DEMO RECORD — Decision Withheld on Synthetic Data"
          message={
            decision.demo_data_warning ||
            'Synthetic demo values; no laboratory verification and no confirmed operational recovery route.'
          }
        />
      )}

      {/* Visually Prominent Recommended Pathway & Decision Status */}
      <section
        className={`rounded-xl border-2 p-5 sm:p-6 ${
          isInsufficient
            ? 'border-amber-500/50 bg-amber-500/10'
            : 'border-emerald-500/40 bg-emerald-500/10'
        }`}
      >
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-300 uppercase">
                Backend Recommended Pathway
              </span>
              {isDemoWarning && (
                <span className="rounded border border-orange-500/50 bg-orange-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-200">
                  DEMO RECORD
                </span>
              )}
              {decision.decision_version && (
                <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                  v{decision.decision_version}
                </span>
              )}
              {sourceBadge && (
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                  {sourceBadge}
                </span>
              )}
            </div>

            {embedded ? (
              <h2 className="text-xl font-bold capitalize text-white sm:text-2xl">
                {formatLabel(decision.recommended_pathway)}
              </h2>
            ) : (
              <h1 className="text-2xl font-bold capitalize text-white sm:text-3xl">
                {formatLabel(decision.recommended_pathway)}
              </h1>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {decision.recommended_pathway && (
                <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-[11px] text-orange-300">
                  {decision.recommended_pathway}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-slate-950 px-3 py-1 font-mono text-xs font-semibold text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Decision Status: {decision.decision_status || 'unknown'}
              </span>
              {decision.motor_id && (
                <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-300">
                  Motor: {decision.motor_id}
                </span>
              )}
            </div>
          </div>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(embedded ? 'decision' : 'identify')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-white hover:border-slate-500 hover:bg-slate-800"
            >
              {!embedded && <ArrowLeft className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />}
              <span>{embedded ? 'Open Full Decision' : 'Back to Workspace'}</span>
            </button>
          )}
        </div>

        {decision.decision_explanation && (
          <p className="mt-4 rounded-lg border border-slate-800 bg-slate-950/75 p-4 text-sm leading-relaxed text-slate-200">
            {decision.decision_explanation}
          </p>
        )}
      </section>

      {showRareEarthCandidate && (
        <section
          data-testid="rare-earth-candidate-indicator"
          className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 pb-3">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h2 className="text-sm font-bold text-white sm:text-base">
                Potential Rare-Earth Magnet Recovery Candidate — Unverified
              </h2>
            </div>
            <span className="rounded border border-amber-400/40 bg-slate-950 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 uppercase">
              Preliminary Assessment Only
            </span>
          </div>

          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-amber-100">
            <li>Magnet presence is reported in the passport/screening record.</li>
            <li>
              Magnet type ({candidateMagnetType || 'unconfirmed'}) is a candidate label, not independently confirmed.
            </li>
            <li>Composition is not laboratory verified.</li>
            <li>Further inspection and material verification are required before route selection.</li>
            <li>Rare-earth recovery is not confirmed and does not alter the backend recommended pathway.</li>
          </ul>
        </section>
      )}

      <div className={embedded ? 'grid gap-4 md:grid-cols-2' : 'grid gap-5 lg:grid-cols-12'}>
        {/* Required Additional Evidence */}
        <section className={embedded ? 'rounded-xl border border-slate-800 bg-slate-900 p-5' : 'rounded-xl border border-slate-800 bg-slate-900 p-5 lg:col-span-6'}>
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">Required Additional Evidence</h2>
            </div>
            <span className="font-mono text-xs text-slate-400">{requiredEvidence.length} items</span>
          </div>

          {requiredEvidence.length === 0 ? (
            <div className="mt-4">
              <StateBanner
                variant="empty"
                title="No additional evidence listed"
                message="Backend did not flag additional blocking evidence."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-3 text-xs">
              {requiredEvidence.map((item, idx) => (
                <div
                  key={item.evidence_type || idx}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-white">
                      {formatLabel(item.evidence_type)}
                    </span>
                    {item.blocks_confirmation && (
                      <span className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                        BLOCKS CONFIRMATION
                      </span>
                    )}
                  </div>
                  {item.reason && <p className="mt-1.5 leading-relaxed text-slate-300">{item.reason}</p>}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Alternative Pathways (Possibilities Only) */}
        <section className={embedded ? 'rounded-xl border border-slate-800 bg-slate-900 p-5' : 'rounded-xl border border-slate-800 bg-slate-900 p-5 lg:col-span-6'}>
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <GitMerge className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">
                Alternative Pathways (Unconfirmed Possibilities)
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-400">{alternatives.length} options</span>
          </div>

          {alternatives.length === 0 ? (
            <div className="mt-4">
              <StateBanner
                variant="empty"
                title="No alternative pathways listed"
                message="Backend did not return alternative pathway options."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-3 text-xs">
              <div className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[11px] leading-relaxed text-slate-300">
                Alternative pathways below are unconfirmed possibilities for review only — they are{' '}
                <strong className="text-white">not</strong> the backend&apos;s recommended pathway (
                <span className="font-mono text-amber-300">{formatLabel(decision.recommended_pathway)}</span>).
              </div>
              {alternatives.map((alt, idx) => (
                <div
                  key={alt.pathway || idx}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold capitalize text-white">
                      {formatLabel(alt.pathway)} — Unconfirmed Possibility
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      {formatLabel(alt.status)}
                    </span>
                  </div>
                  {alt.reason && <p className="mt-1.5 leading-relaxed text-slate-300">{alt.reason}</p>}
                  {Array.isArray(alt.source_fields) && alt.source_fields.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {alt.source_fields.map((sf) => (
                        <span
                          key={sf}
                          className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
                        >
                          {sf}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Decision Findings */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-base font-bold text-white">Decision Rule Findings</h2>
          <span className="font-mono text-xs text-slate-400">{findings.length} rules</span>
        </div>

        {findings.length === 0 ? (
          <div className="mt-4">
            <StateBanner
              variant="empty"
              title="No decision findings returned"
              message="Backend did not emit decision rule details."
            />
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {findings.map((finding, idx) => (
              <article
                key={finding.rule_id || idx}
                className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-white">
                    {finding.rule_id || `DEC_RULE_${idx + 1}`}
                  </span>
                  <span className="rounded-full border border-orange-500/35 bg-orange-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-orange-300">
                    tier: {finding.evidence_tier || 'unknown'}
                  </span>
                </div>
                {finding.interpretation && (
                  <p className="mt-2 leading-relaxed text-slate-300">{finding.interpretation}</p>
                )}
                {finding.value !== undefined && finding.value !== null && (
                  <div className="mt-2.5 rounded-md border border-slate-800 bg-slate-900 p-2.5 font-mono text-[11px] text-slate-200">
                    <pre className="whitespace-pre-wrap break-words">
                      {renderStructuredValue(finding.value)}
                    </pre>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        <p className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-center font-mono text-[11px] text-slate-400">
          Screening and decision support estimate likelihood only; they do not certify elemental magnet composition.
        </p>
      </section>
    </div>
  );
}
