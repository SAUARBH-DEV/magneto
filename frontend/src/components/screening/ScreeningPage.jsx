import { ArrowLeft, ClipboardList, FileWarning, Gauge, ShieldAlert, ShieldCheck } from 'lucide-react';
import { StateBanner } from '../common/StateBanner';

function formatTierClasses(tier) {
  const t = String(tier || '').toLowerCase();
  if (t === 'verified' || t === 'laboratory_verified') {
    return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300';
  }
  if (t === 'estimated') {
    return 'border-amber-500/35 bg-amber-500/15 text-amber-300';
  }
  if (t === 'demo_record' || t === 'unverified') {
    return 'border-orange-500/35 bg-orange-500/15 text-orange-300';
  }
  return 'border-slate-700 bg-slate-800 text-slate-300';
}

function classifyEvidenceValue(val) {
  if (val === null || val === undefined || String(val).trim() === '') {
    return {
      text: 'Missing data',
      state: 'MISSING_DATA',
      badgeClass: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
    };
  }
  const upper = String(val).trim().toUpperCase();
  if (upper === 'UNKNOWN') {
    return {
      text: 'UNKNOWN',
      state: 'UNKNOWN',
      badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    };
  }
  if (upper === 'UNVERIFIED') {
    return {
      text: 'UNVERIFIED',
      state: 'UNVERIFIED',
      badgeClass: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    };
  }
  if (upper === 'NOT_APPLICABLE') {
    return {
      text: 'NOT_APPLICABLE',
      state: 'NOT_APPLICABLE',
      badgeClass: 'border-slate-600 bg-slate-800 text-slate-300',
    };
  }
  return {
    text: String(val),
    state: 'PROVIDED',
    badgeClass: null,
  };
}

function formatMissingCategoryStyle(item) {
  const valUpper = String(item?.value || '').trim().toUpperCase();
  const catLower = String(item?.category || '').toLowerCase();
  if (valUpper === 'NOT_APPLICABLE' || catLower === 'not_applicable') {
    return {
      label: 'NOT_APPLICABLE',
      cardClass: 'border-slate-700 bg-slate-950/70 text-slate-300',
      badgeClass: 'border-slate-600 bg-slate-900 text-slate-300',
      subClass: 'text-slate-400',
    };
  }
  if (valUpper === 'UNVERIFIED' || catLower === 'unverified_candidate') {
    return {
      label: 'UNVERIFIED',
      cardClass: 'border-orange-500/35 bg-orange-500/10 text-orange-100',
      badgeClass: 'border-orange-400/45 bg-slate-950 text-orange-300',
      subClass: 'text-orange-200/90',
    };
  }
  if (valUpper === 'UNKNOWN' || catLower === 'unresolved') {
    return {
      label: 'UNKNOWN',
      cardClass: 'border-amber-500/35 bg-amber-500/10 text-amber-100',
      badgeClass: 'border-amber-400/45 bg-slate-950 text-amber-300',
      subClass: 'text-amber-200/90',
    };
  }
  return {
    label: 'Missing data',
    cardClass: 'border-rose-500/35 bg-rose-500/10 text-rose-100',
    badgeClass: 'border-rose-400/45 bg-slate-950 text-rose-300',
    subClass: 'text-rose-200/90',
  };
}

function renderStructuredValue(val) {
  if (val === null || val === undefined) return 'Unavailable';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'object') return JSON.stringify(val, null, 2);
  return String(val);
}

/**
 * Screen D: Preliminary Passport-Based Screening
 * Strictly renders backend-returned `screening` fields alongside read-only
 * `/analyze` passport/decision summary context without computing rules in React.
 */
export function ScreeningPage({
  screening,
  passport = null,
  decision = null,
  qrState,
  onNavigate,
  embedded = false,
  sourceBadge = null,
}) {
  if (!screening) {
    if (!embedded) {
      if (qrState?.status === 'loading') {
        return (
          <StateBanner
            variant="loading"
            title="Running Screening Analysis..."
            message="Waiting for /analyze response from FastAPI."
          />
        );
      }
      if (qrState?.status === 'unavailable') {
        return (
          <StateBanner
            variant="unavailable"
            title="Screening Service Unavailable"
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
            title="Screening Analysis Failed"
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
        data-testid="screening-results-panel"
        className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
          <div>
            <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
              Backend Screening Report
            </span>
            {embedded ? (
              <h2 className="mt-0.5 text-lg font-bold text-white">Screening Results</h2>
            ) : (
              <h1 className="mt-0.5 text-xl font-bold text-white">Screening Dashboard</h1>
            )}
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(embedded ? 'screening' : 'identify')}
              className={
                embedded
                  ? 'inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-slate-500 hover:bg-slate-800'
                  : 'inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-500'
              }
            >
              {!embedded && <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{embedded ? 'Open Full Screening' : 'Go to Motor Workspace'}</span>
            </button>
          )}
        </div>

        <div className="mt-4">
          {embedded && qrState?.status === 'loading' ? (
            <StateBanner
              variant="loading"
              title="Running Screening Analysis..."
              message="Waiting for /analyze screening output from FastAPI."
            />
          ) : (
            <StateBanner
              variant="empty"
              title="No screening result loaded yet"
              message={
                embedded
                  ? 'Analyze a QR image or perform QR lookup in the left column to populate backend screening status, findings, evidence quality, and missing information.'
                  : 'Analyze a motor QR image in Motor Workspace to populate backend screening status, findings, evidence quality, and missing information.'
              }
            />
          )}
        </div>
      </div>
    );
  }

  const eq = screening.evidence_quality || {};
  const findings = Array.isArray(screening.screening_findings) ? screening.screening_findings : [];
  const missingItems = Array.isArray(screening.missing_information) ? screening.missing_information : [];

  const topologyRule = findings.find((f) => f.rule_id === 'TOPOLOGY_APPLICABILITY');
  const compGateRule = findings.find((f) => f.rule_id === 'COMPOSITION_GATE');
  const completenessRule = findings.find((f) => f.rule_id === 'COMPLETENESS');

  const isDemoRecord = Boolean(
    screening.isMock ||
      eq.origin === 'demo_record' ||
      String(eq.passport_status || '').toLowerCase().includes('demo') ||
      findings.some((f) => f.rule_id === 'DEMO_LABEL'),
  );

  const isLabVerified = Boolean(!isDemoRecord && eq.laboratory_verified);

  const unknownCount = missingItems.filter(
    (m) => String(m?.value || '').trim().toUpperCase() === 'UNKNOWN' || m?.category === 'unresolved',
  ).length;
  const unverifiedCount = missingItems.filter(
    (m) => String(m?.value || '').trim().toUpperCase() === 'UNVERIFIED' || m?.category === 'unverified_candidate',
  ).length;
  const notApplicableCount = missingItems.filter(
    (m) => String(m?.value || '').trim().toUpperCase() === 'NOT_APPLICABLE' || m?.category === 'not_applicable',
  ).length;
  const missingDataCount = Math.max(
    0,
    missingItems.length - unknownCount - unverifiedCount - notApplicableCount,
  );

  const pmRaw =
    passport?.permanent_magnet_present !== undefined
      ? passport.permanent_magnet_present
      : topologyRule?.value?.permanent_magnet_present;
  const pmEvidence =
    pmRaw === true
      ? classifyEvidenceValue('Reported (true)')
      : pmRaw === false
        ? classifyEvidenceValue('Reported Absent (false)')
        : classifyEvidenceValue(pmRaw);

  const magnetTypeEvidence = classifyEvidenceValue(
    passport?.magnet_type !== undefined ? passport.magnet_type : topologyRule?.value?.magnet_type,
  );
  const compStatusEvidence = classifyEvidenceValue(
    passport?.composition_verification_status !== undefined
      ? passport.composition_verification_status
      : compGateRule?.value?.composition_verification_status ?? topologyRule?.value?.composition_verification_status,
  );
  const motorIdMethod = passport?.identification_method || screening.motor_id || null;
  const motorIdStatusText = passport?.motor_id
    ? `${passport.motor_id}${passport.identification_method ? ` (${passport.identification_method})` : ''}`
    : motorIdMethod;

  const evidenceSummaryRows = [
    {
      label: 'Motor Identification Status',
      value: motorIdStatusText ? `${motorIdStatusText}${passport?.motor_type ? ` · ${passport.motor_type}` : ''}` : 'Missing data',
      state: motorIdStatusText ? 'PROVIDED' : 'MISSING_DATA',
    },
    {
      label: 'Permanent Magnet Presence',
      value: pmEvidence.text,
      state: pmEvidence.state,
      badgeClass: pmEvidence.badgeClass,
    },
    {
      label: 'Magnet Type',
      value: magnetTypeEvidence.text,
      state: magnetTypeEvidence.state,
      badgeClass: magnetTypeEvidence.badgeClass,
    },
    {
      label: 'Composition Verification Status',
      value: compStatusEvidence.text,
      state: compStatusEvidence.state,
      badgeClass: compStatusEvidence.badgeClass,
    },
    {
      label: 'Laboratory Evidence Availability',
      value: isLabVerified
        ? 'Laboratory Verified'
        : eq.evidence_ref_present
          ? 'Evidence Reference Present (Unverified)'
          : 'Not Available',
      state: isLabVerified ? 'PROVIDED' : 'UNVERIFIED',
    },
    {
      label: 'Evidence Quality',
      value: `${eq.overall_tier || 'UNKNOWN'} · origin: ${eq.origin || 'UNKNOWN'}${
        typeof eq.core_fields_present === 'number' && typeof eq.core_fields_total === 'number'
          ? ` · ${eq.core_fields_present}/${eq.core_fields_total} core fields`
          : ''
      }`,
      state: 'PROVIDED',
    },
    {
      label: 'Missing Information Breakdown',
      value: `UNKNOWN: ${unknownCount} · UNVERIFIED: ${unverifiedCount} · NOT_APPLICABLE: ${notApplicableCount} · Missing data: ${missingDataCount}`,
      state: 'PROVIDED',
    },
    {
      label: 'Recovery Eligibility Status',
      value: decision?.recommended_pathway
        ? `${decision.recommended_pathway}${decision.decision_status ? ` (${decision.decision_status})` : ''}`
        : completenessRule?.value?.core_fields_total
          ? 'Pending backend decision payload'
          : 'Unavailable',
      state: decision?.recommended_pathway ? 'PROVIDED' : 'UNKNOWN',
    },
  ];

  return (
    <div data-testid="screening-results-panel" className={embedded ? 'space-y-4' : 'space-y-5'}>
      {isDemoRecord && (
        <StateBanner
          variant="demo"
          title="DEMO RECORD — Screening Results Use Synthetic Demo Data"
          message="Laboratory-verified composition claims are suppressed. Screening status is inconclusive and never upgraded to verified."
        />
      )}

      {/* Header */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
                Preliminary Passport-Based Screening Result
              </span>
              {isDemoRecord && (
                <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-300">
                  DEMO RECORD
                </span>
              )}
              {screening.screening_version && (
                <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                  v{screening.screening_version}
                </span>
              )}
              {sourceBadge && (
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                  {sourceBadge}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {embedded ? (
                <h2 className="text-lg font-bold text-white sm:text-xl">
                  Status:{' '}
                  <span className="font-mono uppercase text-amber-300">
                    {screening.screening_status || 'unknown'}
                  </span>
                </h2>
              ) : (
                <h1 className="text-xl font-bold text-white sm:text-2xl">
                  Status:{' '}
                  <span className="font-mono uppercase text-amber-300">
                    {screening.screening_status || 'unknown'}
                  </span>
                </h1>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  isLabVerified
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                }`}
              >
                {isLabVerified ? (
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isLabVerified ? 'Laboratory Verified' : 'Not Laboratory Verified'}</span>
              </span>
            </div>

            <p className="text-xs text-slate-400">
              Evaluates stored passport information and evidence quality only; does not perform physical non-destructive
              testing.
            </p>

            {screening.motor_id && (
              <p className="font-mono text-xs text-slate-400">Motor ID: {screening.motor_id}</p>
            )}
          </div>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(embedded ? 'screening' : 'identify')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white hover:border-slate-500 hover:bg-slate-800"
            >
              {!embedded && <ArrowLeft className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />}
              <span>{embedded ? 'Open Full Screening' : 'Back to Workspace'}</span>
            </button>
          )}
        </div>

        {/* Evidence Quality Summary Grid */}
        <div className={embedded ? 'mt-4 grid gap-3 sm:grid-cols-2' : 'mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4'}>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="font-mono text-[10px] text-slate-400 uppercase">Overall Evidence Tier</div>
            <div className="mt-1 font-mono text-sm font-bold text-amber-300">
              {eq.overall_tier || 'unknown'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="font-mono text-[10px] text-slate-400 uppercase">Origin / Status</div>
            <div className="mt-1 font-mono text-sm font-bold text-white">
              {eq.origin || 'unknown'} · {eq.passport_status || 'unknown'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="font-mono text-[10px] text-slate-400 uppercase">Core Fields Present</div>
            <div className="mt-1 font-mono text-sm font-bold text-white">
              {typeof eq.core_fields_present === 'number' && typeof eq.core_fields_total === 'number'
                ? `${eq.core_fields_present} / ${eq.core_fields_total}`
                : 'Unavailable'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="font-mono text-[10px] text-slate-400 uppercase">Evidence Reference</div>
            <div className="mt-1 font-mono text-sm font-bold text-slate-200">
              {eq.evidence_ref_present ? 'Present' : 'Not Present'}
            </div>
          </div>
        </div>
      </section>

      {/* Structured Evidence Summary (/analyze) */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-orange-400" aria-hidden="true" />
            <h2 className="text-base font-bold text-white">Evidence Summary</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-amber-300">
              UNKNOWN: {unknownCount}
            </span>
            <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 text-orange-300">
              UNVERIFIED: {unverifiedCount}
            </span>
            <span className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-slate-300">
              NOT_APPLICABLE: {notApplicableCount}
            </span>
            <span className="rounded border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-rose-300">
              Missing data: {missingDataCount}
            </span>
          </div>
        </div>

        <div className={embedded ? 'mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2' : 'mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4'}>
          {evidenceSummaryRows.map((row) => (
            <div key={row.label} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <div className="font-mono text-[10px] text-slate-400 uppercase">{row.label}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {row.badgeClass ? (
                  <span className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${row.badgeClass}`}>
                    {row.value}
                  </span>
                ) : (
                  <span className="font-mono text-xs font-semibold text-slate-100">{row.value}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Explanation */}
      {screening.screening_explanation && (
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center gap-2 font-mono text-xs font-semibold text-orange-400 uppercase">
            <Gauge className="h-4 w-4" aria-hidden="true" />
            <span>Screening Explanation</span>
          </div>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-200">
            {screening.screening_explanation}
          </p>
        </section>
      )}

      <div className={embedded ? 'grid gap-4' : 'grid gap-5 lg:grid-cols-12'}>
        {/* Screening Findings */}
        <section className={embedded ? 'rounded-xl border border-slate-800 bg-slate-900 p-5' : 'rounded-xl border border-slate-800 bg-slate-900 p-5 lg:col-span-7'}>
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-base font-bold text-white">Screening Findings</h2>
            <span className="font-mono text-xs text-slate-400">{findings.length} rules</span>
          </div>

          {findings.length === 0 ? (
            <div className="mt-4">
              <StateBanner
                variant="empty"
                title="No screening findings returned"
                message="Backend did not emit rule findings for this record."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {findings.map((finding, idx) => (
                <article
                  key={finding.rule_id || idx}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-white">
                      {finding.rule_id || `RULE_${idx + 1}`}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${formatTierClasses(
                        finding.evidence_tier,
                      )}`}
                    >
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

                  {Array.isArray(finding.source_fields) && finding.source_fields.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {finding.source_fields.map((sf) => (
                        <span
                          key={sf}
                          className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
                        >
                          {sf}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Missing Information */}
        <section className={embedded ? 'rounded-xl border border-slate-800 bg-slate-900 p-5' : 'rounded-xl border border-slate-800 bg-slate-900 p-5 lg:col-span-5'}>
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <FileWarning className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-white">Missing &amp; Unresolved Inputs</h2>
            </div>
            <span className="font-mono text-xs text-slate-400">{missingItems.length} fields</span>
          </div>

          {missingItems.length === 0 ? (
            <div className="mt-4">
              <StateBanner
                variant="empty"
                title="No missing inputs reported"
                message="All fields checked by screening were resolved."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-2.5 text-xs">
              {missingItems.map((item, idx) => {
                const style = formatMissingCategoryStyle(item);
                const rawVal =
                  item.value === null || item.value === undefined || String(item.value).trim() === ''
                    ? 'Missing data'
                    : String(item.value);
                return (
                  <div key={item.field || idx} className={`rounded-lg border p-3.5 ${style.cardClass}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-white">{item.field}</span>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${style.badgeClass}`}
                      >
                        {rawVal}
                      </span>
                    </div>
                    {item.category && (
                      <div className={`mt-1 font-mono text-[10px] uppercase ${style.subClass}`}>
                        Classification: {style.label} · Category: {item.category}
                      </div>
                    )}
                    {item.reason && <p className={`mt-1 leading-relaxed ${style.subClass}`}>{item.reason}</p>}
                  </div>
                );
              })}
            </div>
          )}

          <p className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] leading-relaxed text-slate-400">
            Screening classifies evidence consistency and missing fields only; it does not certify rare-earth magnet
            composition.
          </p>
        </section>
      </div>
    </div>
  );
}
