import { AlertTriangle, FlaskConical, Play } from 'lucide-react';
import { StateBanner } from './StateBanner';

/**
 * Explicit selector for the three backend synthetic demonstration scenarios
 * (REE candidate, Non-REE Ferrite, Unknown/Mixed). Always visibly labelled
 * SYNTHETIC DEMO DATA and never presented as manufacturer or lab records.
 */
export function DemoScenariosPanel({
  scenariosState = { status: 'idle', scenarios: [], error: '' },
  activeMotorId = null,
  onLoadScenario,
  onRetry,
  compact = false,
}) {
  const { status, scenarios = [], error = '' } = scenariosState || {};

  return (
    <section
      aria-label="Synthetic Demo Scenarios"
      className="rounded-xl border border-orange-500/35 bg-slate-900 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded border border-orange-500/45 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-200 uppercase">
              <FlaskConical className="h-3 w-3" aria-hidden="true" />
              SYNTHETIC DEMO DATA
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              Illustrative scenarios only · never laboratory verified
            </span>
          </div>
          <h2 className="mt-1.5 text-sm font-bold text-white sm:text-base">
            Synthetic Demonstration Scenarios
          </h2>
          {!compact && (
            <p className="mt-0.5 text-xs text-slate-400">
              Load one of the three illustrative scenarios to explore rare-earth, non-rare-earth, and
              unknown/mixed guidance without modifying stored records.
            </p>
          )}
        </div>
      </div>

      {status === 'loading' && (
        <div className="mt-3">
          <StateBanner
            variant="loading"
            title="Loading synthetic scenarios..."
            message="Fetching the three illustrative demonstration scenarios from the backend."
          />
        </div>
      )}

      {(status === 'error' || status === 'unavailable') && (
        <div className="mt-3">
          <StateBanner
            variant={status === 'unavailable' ? 'unavailable' : 'error'}
            title="Synthetic demo scenarios unavailable"
            message={error || 'Could not load synthetic demonstration scenarios.'}
            action={
              onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
                >
                  Retry
                </button>
              )
            }
          />
        </div>
      )}

      {scenarios.length > 0 && (
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {scenarios.map((scenario) => {
            const isActive = activeMotorId && activeMotorId === scenario.scenario_id;
            return (
              <article
                key={scenario.scenario_id}
                data-testid={`demo-scenario-${scenario.scenario_id}`}
                className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                  isActive
                    ? 'border-orange-500/70 bg-orange-500/10'
                    : 'border-slate-800 bg-slate-950/70'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-mono text-[10px] font-bold text-orange-300">
                      {scenario.scenario_id}
                    </span>
                    <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-200 uppercase">
                      Unverified Demo
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-xs font-bold text-white sm:text-sm">
                    {scenario.title}
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                    {scenario.summary}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                    <AlertTriangle className="h-3 w-3 text-amber-300" aria-hidden="true" />
                    Not lab verified
                  </span>
                  <button
                    type="button"
                    onClick={() => onLoadScenario?.(scenario)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      isActive
                        ? 'border border-orange-400 bg-orange-600 text-white'
                        : 'border border-slate-700 bg-slate-900 text-slate-100 hover:border-orange-500/60 hover:bg-orange-600 hover:text-white'
                    }`}
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>{isActive ? 'Loaded' : 'Load Scenario'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
