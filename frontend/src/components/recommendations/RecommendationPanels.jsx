import { AlertTriangle, ClipboardList, GitMerge, ShieldCheck } from 'lucide-react';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { StateBanner } from '../common/StateBanner';
import { friendlyMessage } from '../../utils/userMessages';

const TONE_STYLES = {
  positive: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
  caution: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  negative: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
  muted: 'border-slate-700 bg-slate-950/70 text-slate-300',
};

const LOADING_COPY = {
  title: 'Preparing material guidance…',
  message: 'Checking suggested checks, routes, and next steps for this motor.',
};

function StatusPill({ label, tone = 'muted' }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-semibold ${TONE_STYLES[tone] || TONE_STYLES.muted}`}
    >
      {label}
    </span>
  );
}

function GuidanceState({ state, title, fallback, children }) {
  if (state?.status === 'loading') {
    return <StateBanner variant="loading" title={LOADING_COPY.title} message={LOADING_COPY.message} />;
  }
  if (state?.status === 'unavailable' || state?.status === 'error') {
    return (
      <StateBanner
        variant={state.status === 'unavailable' ? 'unavailable' : 'error'}
        title={title}
        message={friendlyMessage(state.error, fallback)}
      />
    );
  }
  return children;
}

function CompactShell({ children, className = '' }) {
  return <div className={`rounded-lg border border-slate-800 bg-slate-950/60 p-3 ${className}`}>{children}</div>;
}

function firstStep(recommendations) {
  return recommendations?.nextAction?.steps?.[0] || null;
}

function isRecommendedPathway(pathway) {
  return pathway?.statusLabel === 'Suggested next step';
}

/** Compact material/evidence view used by the Stage 3 screening card. */
export function MaterialGuidancePanel({
  recommendations = null,
  recommendationState = null,
  showNextAction = true,
}) {
  const content = recommendations ? (
    <CompactShell>
      <div className="flex items-start gap-2">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-[10px] font-semibold tracking-wider text-orange-300 uppercase">
            Material verification
          </div>
          <div className="mt-0.5 text-xs font-bold text-white">{recommendations.material.label}</div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <ProvenanceBadge status={recommendations.evidence.provenance} />
        <StatusPill label={recommendations.evidence.statusLabel} tone="caution" />
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
        Declared material: {recommendations.material.declaredMaterialLabel}. {recommendations.material.note}
      </p>

      {showNextAction && firstStep(recommendations) && (
        <div className="mt-2 rounded border border-orange-500/30 bg-orange-500/10 px-2.5 py-2">
          <div className="text-[9px] font-semibold tracking-wider text-orange-300 uppercase">Next step</div>
          <div className="mt-0.5 text-[11px] font-semibold text-orange-100">{firstStep(recommendations).title}</div>
        </div>
      )}
    </CompactShell>
  ) : null;

  return (
    <GuidanceState
      state={recommendationState}
      title="Material guidance unavailable"
      fallback="Material guidance could not be loaded for this motor."
    >
      {content}
    </GuidanceState>
  );
}

/** Compact route view used by the decision preview card. */
export function PathwayGuidancePanel({
  recommendations = null,
  recommendationState = null,
}) {
  const highlighted = recommendations?.pathways?.find(isRecommendedPathway) || null;

  const content = recommendations ? (
    <CompactShell>
      <div className="flex items-start gap-2">
        <GitMerge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-300" aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-[10px] font-semibold tracking-wider text-orange-300 uppercase">
            Recovery guidance
          </div>
          {highlighted ? (
            <div className="mt-0.5 text-xs font-bold text-white">
              Suggested route: {highlighted.name}
            </div>
          ) : (
            <div className="mt-0.5 text-xs font-bold text-white">Next action: {recommendations.nextAction.title}</div>
          )}
        </div>
      </div>

      <div className="mt-2 space-y-1.5">
        {recommendations.pathways.map((pathway) => (
          <div
            key={pathway.name}
            className={`flex flex-wrap items-center justify-between gap-1.5 rounded border px-2 py-1.5 text-[11px] ${
              isRecommendedPathway(pathway)
                ? 'border-orange-500/45 bg-orange-500/10'
                : 'border-slate-800 bg-slate-950'
            }`}
          >
            <span className="font-semibold text-slate-100">{pathway.name}</span>
            <span className="flex flex-wrap items-center gap-1.5">
              <StatusPill label={pathway.statusLabel} tone={pathway.tone} />
              <StatusPill label={pathway.confirmationLabel} tone="muted" />
            </span>
          </div>
        ))}
      </div>

      {firstStep(recommendations) && (
        <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
          Next action: {firstStep(recommendations).title}. {firstStep(recommendations).detail}
        </p>
      )}
    </CompactShell>
  ) : null;

  return (
    <GuidanceState
      state={recommendationState}
      title="Material guidance unavailable"
      fallback="Recovery routes could not be checked for this motor."
    >
      {content}
    </GuidanceState>
  );
}

/** Full recovery guidance card used by the final results screen. */
export function RecommendationDetailsPanel({
  recommendations = null,
  recommendationState = null,
}) {
  const steps = recommendations?.nextAction?.steps || [];
  const highlighted = recommendations?.pathways?.find(isRecommendedPathway) || null;

  const content = recommendations ? (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-orange-400">
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="text-[10px] font-semibold tracking-wider text-orange-400 uppercase">
              Recovery guidance
            </div>
            <h2 className="text-sm font-bold text-white">Five pathways and the next evidence step</h2>
          </div>
        </div>
        <ProvenanceBadge status={recommendations.evidence.provenance} />
      </div>

      <div className="mt-3 rounded-xl border border-orange-500/35 bg-orange-500/10 p-4">
        <div className="text-[10px] font-semibold tracking-wider text-orange-300 uppercase">
          Highlighted next action
        </div>
        <div className="mt-1 text-lg font-bold text-white">{recommendations.nextAction.title}</div>
        <p className="mt-1 text-xs leading-relaxed text-orange-100/85">
          {recommendations.nextAction.explanation}
        </p>
        {steps.length > 0 && (
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {steps.map((step) => (
              <li
                key={step.title}
                className="rounded-lg border border-orange-500/20 bg-slate-950/60 px-2.5 py-2 text-[11px] leading-relaxed text-slate-200"
              >
                <span className="font-semibold text-orange-200">{step.title}</span>
                <span className="mt-0.5 block text-slate-400">{step.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 border-t border-slate-800 pt-3">
        <div className="text-[10px] font-semibold tracking-wider text-orange-300 uppercase">
          Suggested checks
        </div>
        <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {recommendations.tests.map((test) => (
            <div key={test.name} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-1.5">
                <span className="font-semibold text-white">{test.name}</span>
                <StatusPill label={test.statusLabel} tone={test.tone} />
              </div>
              <div className="mt-1 text-[10px] text-slate-400">{test.timingLabel}</div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">{test.reason}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 border-t border-slate-800 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[10px] font-semibold tracking-wider text-orange-300 uppercase">
            Recovery pathways
          </div>
          {highlighted && (
            <span className="rounded border border-orange-500/45 bg-orange-500/10 px-2 py-0.5 text-[10px] font-semibold text-orange-200">
              Suggested route: {highlighted.name}
            </span>
          )}
        </div>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          {recommendations.pathways.map((pathway) => (
            <div
              key={pathway.name}
              className={`rounded-lg border p-3 text-xs ${
                isRecommendedPathway(pathway)
                  ? 'border-orange-500/45 bg-orange-500/10'
                  : 'border-slate-800 bg-slate-950/70'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-1.5">
                <span className="font-semibold text-white">{pathway.name}</span>
                <span className="flex flex-wrap gap-1.5">
                  <StatusPill label={pathway.statusLabel} tone={pathway.tone} />
                  <StatusPill label={pathway.confirmationLabel} tone="muted" />
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">{pathway.statusExplanation}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{pathway.reason}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-2">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
        <p className="text-[11px] leading-relaxed text-amber-100/90">
          Suggested checks are not completed tests, and no recovery outcome is confirmed by this guidance.
        </p>
      </div>
    </section>
  ) : null;

  return (
    <GuidanceState
      state={recommendationState}
      title="Material guidance unavailable"
      fallback="Material guidance could not be loaded for this motor."
    >
      {content}
    </GuidanceState>
  );
}

/** Short status line for the dashboard guidance card. */
export function recommendationStatusLine(recommendations, recommendationState) {
  if (recommendationState?.status === 'loading') return 'Preparing guidance…';
  if (recommendationState?.status === 'unavailable' || recommendationState?.status === 'error') {
    return 'Guidance unavailable';
  }
  if (!recommendations) return 'Not available';
  return `${recommendations.material.label} · ${recommendations.nextAction.title}`;
}
