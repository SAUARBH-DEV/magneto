import { ArrowRight, GitMerge, ShieldAlert } from 'lucide-react';
import { friendlyDecisionSummary, friendlyStatusLabel } from '../../utils/userMessages';
import { StateBanner } from '../common/StateBanner';
import { PathwayGuidancePanel } from '../recommendations/RecommendationPanels';

/**
 * Compact pathway preview shown inside the three stages. The full seven-part
 * operator summary is rendered by FinalResultsPage.
 */
export function DecisionPage({
  decision = null,
  passport = null,
  screening = null,
  recommendations = null,
  recommendationState = null,
  qrState = null,
  onNavigate,
  embedded = false,
}) {
  if (qrState?.status === 'loading' && !decision) {
    return (
      <StateBanner
        variant="loading"
        title="Preparing recovery pathway…"
        message="Loading the recommendation from the selected motor record."
      />
    );
  }

  if (qrState?.status === 'unavailable' && !decision) {
    return (
      <StateBanner
        variant="unavailable"
        title="Recovery pathway unavailable"
        message={qrState.error}
      />
    );
  }

  if (qrState?.status === 'error' && !decision) {
    return (
      <StateBanner
        variant="error"
        title="Recovery pathway could not be loaded"
        message={qrState.error}
      />
    );
  }

  const pathway = friendlyStatusLabel(decision?.recommended_pathway, 'Not assessed');
  const status = friendlyStatusLabel(decision?.decision_status, 'No verified result yet');
  const explanation = friendlyDecisionSummary(
    decision,
    'Complete the three stages to see a suggested recovery route.',
  );

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-orange-400">
            <GitMerge className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="font-mono text-[10px] font-semibold tracking-wider text-orange-400 uppercase">
              Final Results · Preview
            </div>
            <h2 className="text-sm font-bold text-white">Suggested Recovery Route</h2>
          </div>
        </div>

        {!embedded && onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('decision')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-orange-500/50 hover:text-white"
          >
            Open final results
            <ArrowRight className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mt-3 rounded-lg border border-orange-500/35 bg-orange-500/10 p-3">
        <div className="font-mono text-[10px] font-semibold text-orange-300 uppercase">
          Suggested route
        </div>
        <div className="mt-0.5 text-base font-bold text-white">{pathway}</div>
        <div className="mt-1 text-[11px] text-slate-300">Status: {status}</div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-300">{explanation}</p>

      <div className="mt-3">
        <PathwayGuidancePanel
          recommendations={recommendations}
          recommendationState={recommendationState}
        />
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
        <p className="text-[11px] leading-relaxed text-amber-100/90">
          This is guidance only. Magnet material is not verified by screening or appearance.
        </p>
      </div>
    </section>
  );
}
