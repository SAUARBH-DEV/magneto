import { ArrowRight, Calculator, Camera, FlaskConical, QrCode } from 'lucide-react';
import { STAGE_LABELS, SUPPORTING_CHECK_LABEL } from '../../constants/stages';
import { computePowerToMassRatio, validatePowerMassInputs } from '../../utils/powerToMass';
import { MotorIdentificationWorkflowPage } from './MotorIdentificationWorkflowPage';
import { PowerToMassWorkflowPage } from './PowerToMassWorkflowPage';
import { QrWorkflowPage } from './QrWorkflowPage';

const WORKFLOW_TABS = [
  {
    id: 'qr',
    step: STAGE_LABELS.stage1,
    title: 'QR Scan & Motor Identification',
    shortLabel: 'Stage 1',
    subtitle: 'Scan a code or enter its text to identify the motor',
    icon: QrCode,
  },
  {
    id: 'identification',
    step: SUPPORTING_CHECK_LABEL,
    title: 'Motor Photo & Nameplate Review',
    shortLabel: 'Supporting check',
    subtitle: 'Photo and nameplate text support Stage 1 identification',
    icon: Camera,
  },
  {
    id: 'power_to_mass',
    step: STAGE_LABELS.stage3,
    title: 'Physical Screening',
    shortLabel: 'Stage 3',
    subtitle: 'Motor inspection, magnet presence and available information',
    icon: Calculator,
  },
];

/**
 * Three-Workflow Motor Intelligence Workspace:
 *  Provides segmented sub-navigation between three separate two-column workflow pages:
 *   1. QR Scanner & Passport Extraction
 *   2. Motor Identification (Image + Nameplate OCR & Review)
 *   3. Manual Power-to-Mass Screening
 *  Each workflow maintains consistent Left (Inputs & Controls) / Right (Outputs) alignment
 *  while preserving shared App state across transitions.
 */
export function MotorWorkspace(props) {
  const {
    activeWorkflow = 'qr',
    onChangeWorkflow,
    onOpenDecision,
    activePassport,
    ocrState,
    powerInput,
    massInput,
    demoScenariosState,
    onLoadDemoScenario,
  } = props;

  const currentTab = WORKFLOW_TABS.find((t) => t.id === activeWorkflow) || WORKFLOW_TABS[0];

  const manualCheck = validatePowerMassInputs(powerInput, massInput);
  const manualRatio = manualCheck.valid
    ? computePowerToMassRatio(manualCheck.power, manualCheck.mass)
    : null;

  const getTabBadge = (tabId) => {
    if (tabId === 'qr' && activePassport) return 'Loaded';
    if (tabId === 'identification' && ocrState?.status === 'success') return 'OCR Ready';
    if (tabId === 'power_to_mass' && manualRatio !== null) return 'Ready';
    return null;
  };

  return (
    <div className="space-y-5">
      {/* Sub-Navigation Bar & Active Workflow Indicator */}
      <section
        aria-label="Motor Workspace Workflow Switcher"
        className="rounded-xl border border-slate-800 bg-slate-900 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="active-workflow-indicator"
              className="inline-flex items-center gap-1.5 rounded-md border border-orange-500/40 bg-orange-500/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-orange-300"
            >
              <span>{currentTab.step}</span>
              <span aria-hidden="true">·</span>
              <span>{currentTab.title}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
              Three stages remain active · results are combined at the end
            </span>
            {onOpenDecision && (
              <button
                type="button"
                onClick={() => onOpenDecision()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/10 px-3 py-1.5 font-mono text-[11px] font-semibold text-orange-200 transition-colors hover:border-orange-400 hover:bg-orange-500/20"
              >
                View Final Results
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <nav
          data-testid="workspace-subnav"
          aria-label="Motor Workspace Workflows"
          className="grid gap-3 md:grid-cols-3"
        >
          {WORKFLOW_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === currentTab.id;
            const statusPill = getTabBadge(tab.id);

            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`workflow-tab-${tab.id}`}
                aria-current={isActive ? 'step' : undefined}
                onClick={() => onChangeWorkflow?.(tab.id)}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  isActive
                    ? 'border-orange-500/60 bg-orange-600/15 text-white shadow-xs'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:bg-slate-950 hover:text-white'
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                    isActive
                      ? 'border-orange-500/40 bg-orange-600 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase ${
                        isActive ? 'text-orange-300' : 'text-slate-500'
                      }`}
                    >
                      {tab.step}
                    </span>
                    {statusPill && (
                      <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-300">
                        {statusPill}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate text-sm font-bold">{tab.title}</div>
                  <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">{tab.subtitle}</div>
                </div>
              </button>
            );
          })}
        </nav>

        {demoScenariosState?.scenarios?.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-200 uppercase">
                <FlaskConical className="h-3 w-3" aria-hidden="true" />
                SYNTHETIC DEMO DATA
              </span>
              <span className="text-[11px] text-slate-400">
                Quick-load illustrative scenario:
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {demoScenariosState.scenarios.map((scenario) => {
                const isLoaded = activePassport?.motor_id === scenario.scenario_id;
                return (
                  <button
                    key={scenario.scenario_id}
                    type="button"
                    data-testid={`workspace-demo-${scenario.scenario_id}`}
                    onClick={() => onLoadDemoScenario?.(scenario)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      isLoaded
                        ? 'border-orange-400 bg-orange-600 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-orange-500/60 hover:text-white'
                    }`}
                  >
                    {scenario.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Active Subpage View (strictly one separate two-column workflow active at a time) */}
      {currentTab.id === 'qr' && <QrWorkflowPage {...props} />}
      {currentTab.id === 'identification' && <MotorIdentificationWorkflowPage {...props} />}
      {currentTab.id === 'power_to_mass' && <PowerToMassWorkflowPage {...props} />}
    </div>
  );
}
