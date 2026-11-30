import { ArrowRight, Gauge, ShieldAlert } from 'lucide-react';
import { STAGE_LABELS } from '../../constants/stages';
import {
  friendlyEvidenceTier,
  friendlyScreeningSummary,
  friendlyStatusLabel,
} from '../../utils/userMessages';
import { StateBanner } from '../common/StateBanner';
import { MaterialGuidancePanel } from '../recommendations/RecommendationPanels';

function StatusRow({ label, value }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
      <span className="text-slate-400">{label}</span>
      <span className="font-semibold text-slate-100">{value}</span>
    </div>
  );
}

/**
 * Compact evidence-status view used by the workspace and Stage 3 navigation.
 * It shows the existing backend status only; internal rule findings, raw field
 * lists, and JSON values are intentionally not rendered.
 */
export function ScreeningPage({
  screening = null,
  passport = null,
  decision = null,
  recommendations = null,
  recommendationState = null,
  qrState = null,
  onNavigate,
  embedded = false,
}) {
  if (qrState?.status === 'loading' && !screening) {
    return (
      <StateBanner
        variant="loading"
        title="Reading screening result…"
        message="Loading the result from the selected motor record."
      />
    );
  }

  if (qrState?.status === 'unavailable' && !screening) {
    return (
      <StateBanner
        variant="unavailable"
        title="Screening service unavailable"
        message={qrState.error}
      />
    );
  }

  if (qrState?.status === 'error' && !screening) {
    return (
      <StateBanner
        variant="error"
        title="Screening could not be loaded"
        message={qrState.error}
      />
    );
  }

  const status = friendlyStatusLabel(screening?.screening_status, 'Not run');
  const composition = String(
    passport?.composition_verification_status ||
      passport?.magnet?.composition_verification_status ||
      'UNKNOWN',
  ).trim();
  const compositionLabel = ['UNKNOWN', 'UNVERIFIED', 'NOT_APPLICABLE'].includes(composition.toUpperCase())
    ? composition.toUpperCase()
    : friendlyStatusLabel(composition, 'UNVERIFIED');
  const evidenceTier = screening ? friendlyEvidenceTier(screening.evidence_quality) : 'Unavailable';
  const note = screening ? friendlyScreeningSummary(screening) : '';

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-orange-400">
            <Gauge className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="font-mono text-[10px] font-semibold tracking-wider text-orange-400 uppercase">
              {STAGE_LABELS.stage3}
            </div>
            <h2 className="text-sm font-bold text-white">Evidence Status</h2>
          </div>
        </div>

        {!embedded && onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('identify')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-orange-500/50 hover:text-white"
          >
            Open workspace
            <ArrowRight className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mt-3 space-y-2">
        <StatusRow label="Motor inspection status" value={status} />
        <StatusRow label="Material verification status" value={compositionLabel} />
        <StatusRow label="Evidence status" value={evidenceTier} />
      </div>

      {note && (
        <p className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs leading-relaxed text-slate-300">
          {note}
        </p>
      )}

      <div className="mt-3">
        <MaterialGuidancePanel
          recommendations={recommendations}
          recommendationState={recommendationState}
        />
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
        <p className="text-[11px] leading-relaxed text-amber-100/90">
          Inspection supports screening only. It does not verify magnet material.
        </p>
      </div>
    </section>
  );
}
