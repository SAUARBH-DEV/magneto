import { FlaskConical, ShieldCheck } from 'lucide-react';
import { normalizePassportForDisplay } from '../../utils/analyzeNormalizer';

function upperValue(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function verificationState(compositionState, independentlyVerified) {
  if (compositionState === 'NOT_APPLICABLE') return 'Not applicable — no magnet declared';
  if (compositionState === 'UNKNOWN') return 'Unknown — not yet identified';
  if (independentlyVerified) return 'Yes — independent evidence recorded';
  return 'No — not independently verified';
}

/**
 * One operator-facing section explaining material verification without
 * changing stored states or implying that a laboratory report selects a route.
 */
export function MaterialVerificationPanel({ passport = null, recommendations = null }) {
  const normalized = normalizePassportForDisplay(passport);
  const evidence = recommendations?.evidence || {};
  const material = recommendations?.material || {};
  const verification = recommendations?.verification || {};
  const compositionState = upperValue(
    passport?.composition_verification_status ||
      normalized?.magnet?.compositionVerificationStatus?.value ||
      normalized?.verification?.compositionVerificationStatus?.value,
  );
  const independentlyVerified = Boolean(evidence.laboratoryVerified || normalized?.isVerified);

  const declaredMaterial =
    material.declaredMaterialLabel ||
    (normalized?.magnet?.magnetType?.value &&
    !['UNKNOWN', 'UNVERIFIED', 'NOT_APPLICABLE'].includes(
      String(normalized.magnet.magnetType.value).toUpperCase(),
    )
      ? normalized.magnet.magnetType.value
      : null) ||
    (compositionState === 'NOT_APPLICABLE' ? 'No permanent magnet declared' : 'Not yet identified');

  const materialGaps = Array.isArray(recommendations?.requirements)
    ? recommendations.requirements
        .filter((requirement) =>
          /laboratory|composition|magnet type|magnet presence|no permanent magnet/i.test(requirement.title),
        )
        .map((requirement) => requirement.title)
    : [];

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-orange-400">
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="text-[10px] font-semibold tracking-wider text-orange-400 uppercase">
              Material Verification
            </div>
            <h2 className="text-sm font-bold text-white">Declared material and evidence</h2>
          </div>
        </div>
        <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-medium text-slate-300">
          {recommendations?.scenario?.isSyntheticShowcase
            ? 'SYNTHETIC DEMO DATA — Not verified'
            : 'Declared material never implies lab proof'}
        </span>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
          <div className="font-mono text-[10px] text-slate-400 uppercase">Currently declared</div>
          <div className="mt-0.5 break-words text-xs font-semibold text-white">{declaredMaterial}</div>
          {material.compositionLabel &&
            !['Not supplied', 'Unknown', 'Unverified', 'Not applicable'].includes(
              material.compositionLabel,
            ) && (
              <div className="mt-0.5 break-words text-[11px] text-slate-200">
                {material.compositionLabel}
              </div>
            )}
          {material.label && (
            <div className="mt-0.5 text-[11px] text-slate-400">{material.label}</div>
          )}
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
          <div className="font-mono text-[10px] text-slate-400 uppercase">Independently verified</div>
          <div className="mt-0.5 break-words text-xs font-semibold text-white">
            {verificationState(compositionState, independentlyVerified)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">{evidence.statusLabel || 'Not determined'}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
          <div className="font-mono text-[10px] text-slate-400 uppercase">Missing material evidence</div>
          <div className="mt-0.5 break-words text-xs font-semibold text-white">
            {materialGaps.length === 0
              ? compositionState === 'NOT_APPLICABLE'
                ? 'No magnet material claim to verify'
                : 'Professional laboratory finding not yet recorded'
              : materialGaps.slice(0, 3).join(' · ')}
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-2 lg:grid-cols-2">
        <p className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs leading-relaxed text-slate-200">
          {verification.message ||
            'Your motor record identifies a possible magnet material, but its composition has not yet been independently confirmed. A professional laboratory analysis can help establish the material composition. The findings can then be added to the motor passport.'}
        </p>
        <div className="space-y-2">
          <div className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
            <p className="text-xs leading-relaxed text-slate-300">
              {verification.whatLabCanEstablish ||
                'Professional laboratory analysis can establish the composition of a sampled or exposed magnet area.'}
            </p>
          </div>
          <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 px-3 py-2.5 text-xs leading-relaxed text-orange-100/90">
            {verification.afterReport ||
              'Attach the laboratory report to the motor passport. A recovery route still needs separate process-suitability evidence.'}
          </div>
        </div>
      </div>
    </section>
  );
}
