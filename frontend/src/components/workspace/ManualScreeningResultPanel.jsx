import { Calculator, Info, RefreshCw, ShieldAlert } from 'lucide-react';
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

const INSPECTION_LABELS = {
  observed: 'Observed',
  not_observed: 'Not observed',
  inconclusive: 'Not clear',
  not_supplied: 'Not supplied',
};

function displayNumber(value, unit) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return 'Not available';
  }
  const upper = String(value).trim().toUpperCase();
  if (['UNKNOWN', 'UNVERIFIED', 'NOT_APPLICABLE'].includes(upper)) {
    return 'Not available';
  }
  return `${value} ${unit}`;
}

function MetricCard({ label, value, note = null, testId = undefined }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
      <div className="font-mono text-[10px] font-semibold text-slate-400 uppercase">{label}</div>
      <div data-testid={testId} className="mt-1 break-words text-sm font-bold text-white">
        {value}
      </div>
      {note && <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{note}</div>}
    </div>
  );
}

/**
 * Operator-facing result for a manual motor assessment. The stored analysis
 * response is unchanged; results are shown as unverified screening information
 * and never as magnet-material verification.
 */
export function ManualScreeningResultPanel({
  assessState,
  liveRatioWPerKg,
  parsedCheck,
  hasAnyInput,
  passport = null,
  coggingObservation = 'not_supplied',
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

  const resultPassport = result?.passport || passport || null;
  const findingValue = screening?.screening_findings?.[0]?.value || null;
  const provenance = result?.provenance || {};
  const ratedPower =
    provenance?.rated_power_kw?.value ??
    resultPassport?.rated_power_kw ??
    findingValue?.rated_power_kw ??
    (parsedCheck?.valid ? parsedCheck.power : null);
  const motorMass =
    provenance?.motor_mass_kg?.value ??
    resultPassport?.motor_mass_kg ??
    findingValue?.motor_mass_kg ??
    (parsedCheck?.valid ? parsedCheck.mass : null);
  const specificPower = result?.calculation?.specific_power_w_per_kg ?? null;

  const missingInfo = Array.isArray(screening?.missing_information) ? screening.missing_information : [];
  const missingValue = (field) => missingInfo.find((item) => item?.field === field)?.value;
  const rawPresence = resultPassport?.permanent_magnet_present ?? missingValue('permanent_magnet_present');
  const magnetPresence =
    rawPresence === true
      ? 'Present'
      : rawPresence === false
        ? 'Absent'
        : friendlyStatusLabel(rawPresence, 'Unknown');
  const magnetType = friendlyStatusLabel(
    resultPassport?.magnet_type ?? missingValue('magnet_type'),
    'Unknown',
  );
  const magnetComposition = friendlyStatusLabel(
    resultPassport?.composition_verification_status ?? missingValue('magnet_composition'),
    'Unverified',
  );

  const inspectionLabel = INSPECTION_LABELS[coggingObservation] || 'Not supplied';
  const pathway = friendlyStatusLabel(decision?.recommended_pathway, 'Not available');
  const pathwayStatus = friendlyStatusLabel(decision?.decision_status, 'No verified result yet');
  const insufficientInformation = String(decision?.decision_status || '')
    .toLowerCase()
    .includes('insufficient');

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
                  {displayNumber(parsedCheck?.power, 'kW')} · {displayNumber(parsedCheck?.mass, 'kg')}
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-300">
                  <Calculator className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                  <span>
                    Calculated specific power from these inputs:{' '}
                    <strong className="text-white">{liveRatioWPerKg} W/kg</strong> (not yet recorded).
                  </span>
                </p>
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
                  : resultPassport?.motor_id
                    ? `${resultPassport.motor_id}${resultPassport.synthetic_showcase ? ' (SYNTHETIC DEMO DATA)' : ''}`
                    : 'Session physical screening draft'}
              </div>
              <div className="mt-1.5 text-slate-400">
                Rated power and motor mass were supplied by the operator. They are not independently
                verified and are not merged into any stored passport record.
              </div>
            </div>

            {showScreeningAndDecision && (
              <div className="grid gap-3 sm:grid-cols-2">
                <MetricCard
                  label="Rated power"
                  value={displayNumber(ratedPower, 'kW')}
                  note="Operator-supplied · not independently verified"
                />
                <MetricCard
                  label="Motor mass"
                  value={displayNumber(motorMass, 'kg')}
                  note="Operator-supplied · not independently verified"
                />
                <MetricCard
                  label="Calculated specific power"
                  testId="power-to-mass-value"
                  value={
                    specificPower !== null && specificPower !== undefined
                      ? `${specificPower} W/kg`
                      : 'Not available'
                  }
                  note="Supporting screening indicator only; no composition is inferred"
                />
                <MetricCard
                  label="Screening status"
                  testId="manual-screening-status"
                  value={friendlyStatusLabel(screening?.screening_status, 'Not screened')}
                  note={friendlyEvidenceTier(evidenceQuality)}
                />
                <MetricCard
                  label="Motor inspection status"
                  value={inspectionLabel}
                  note="Operator observation; it does not verify magnet material"
                />
                <MetricCard
                  label="Magnet evidence status"
                  value={`Presence: ${magnetPresence} · Type: ${magnetType} · Composition: ${magnetComposition}`}
                  note="Unknown, Unverified, and Not applicable remain separate states"
                />
              </div>
            )}

            {showScreeningAndDecision && (screening || decision) && (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
                <h3 className="font-mono text-[10px] font-semibold tracking-wider text-slate-300 uppercase">
                  What this result means
                </h3>
                {screening && (
                  <p className="leading-relaxed text-slate-200">{friendlyScreeningSummary(screening)}</p>
                )}
                {decision && (
                  <p className="leading-relaxed text-slate-300">
                    {friendlyDecisionSummary(decision, 'Guidance is available.')}
                  </p>
                )}
              </div>
            )}

            {showScreeningAndDecision && (
              <div
                data-testid="manual-recommended-pathway"
                className="rounded-xl border border-orange-500/35 bg-orange-500/10 p-4"
              >
                <div className="font-mono text-[10px] font-semibold text-orange-300 uppercase">
                  Preliminary recovery pathway
                </div>
                <div className="mt-1 text-base font-bold text-white">{pathway}</div>
                <div
                  data-testid="manual-decision-status"
                  className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-amber-200"
                >
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{pathwayStatus}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-200">
                  {insufficientInformation
                    ? 'No recovery route is selected yet because the available information is not enough to confirm magnet presence, magnet material, or motor condition.'
                    : 'This is preliminary guidance only. Magnet material remains unverified unless independent evidence is supplied.'}
                </p>
              </div>
            )}

            {showScreeningAndDecision && requiredEvidence.length > 0 && (
              <div data-testid="manual-required-evidence" className="space-y-2">
                <h3 className="font-mono text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
                  Recommended next inspection / test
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

            {showScreeningAndDecision && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-100/90">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  Evidence limitation: specific power is calculated from operator-supplied rated power and
                  motor mass. It does not establish magnet presence, NdFeB or SmCo chemistry, magnet grade,
                  rare-earth content, or laboratory verification. This result stays inconclusive until
                  independent evidence is supplied.
                </span>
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
