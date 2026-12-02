import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  FileBadge2,
  Gauge,
  GitMerge,
  QrCode,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { STAGE_LABELS } from '../../constants/stages';
import { getApiConfig } from '../../services/apiClient';
import {
  friendlyActionLabel,
  friendlyStatusLabel,
} from '../../utils/userMessages';
import { sampleRecordStatus } from '../../utils/recordStatus';
import { RecordStatusIndicator } from '../common/RecordStatusIndicator';
import { DemoScenariosPanel } from '../common/DemoScenariosPanel';
import { StateBanner } from '../common/StateBanner';
import { recommendationStatusLine } from '../recommendations/RecommendationPanels';

/**
 * Screen A: Overview-Only Dashboard
 * Displays honest session metrics, quick access to Motor Workspace,
 * compact Screening / Recycling summaries from active backend results,
 * and Recent Motor Activity.
 */
export function DashboardPage({
  summary,
  recentActivity,
  lastSuccessfulMotor,
  activePassport,
  activeScreening,
  activeDecision,
  activeRecommendations,
  recommendationState,
  motorIdState,
  ocrState,
  demoScenariosState,
  onLoadDemoScenario,
  onRetryDemoScenarios,
  onNavigate,
  onOpenWorkspaceStage,
  onResetSession,
}) {
  const { useMockData } = getApiConfig();

  const overviewCards = [
    {
      label: 'Motors Scanned',
      value: summary.scannedCount,
      hint: 'QR scans completed this session',
      icon: QrCode,
      iconColor: 'text-slate-300',
    },
    {
      label: 'Motors Identified',
      value: summary.identifiedCount,
      hint: 'Identification sessions succeeded',
      icon: CheckCircle2,
      iconColor: 'text-emerald-400',
    },
    {
      label: 'Passports Available',
      value: summary.passportsAvailableCount,
      hint: 'Passport records retrieved',
      icon: FileBadge2,
      iconColor: 'text-sky-400',
    },
    {
      label: 'Pending Verification',
      value: summary.pendingVerificationCount,
      hint: 'Sample, unverified, or estimated records',
      icon: ShieldAlert,
      iconColor: 'text-amber-400',
    },
  ];

  const hasPowerInput = Boolean(
    activePassport?.rated_power_kw !== undefined && activePassport?.rated_power_kw !== null ||
      activePassport?.electricalPhysical?.ratedPower?.value ||
      ocrState?.data?.extractedFields?.ratedPower?.value,
  );
  const hasMassInput = Boolean(
    (activePassport?.motor_mass_kg !== undefined && activePassport?.motor_mass_kg !== null) ||
      activePassport?.electricalPhysical?.motorMass?.value,
  );
  const hasMotorContext = Boolean(
    activePassport ||
      motorIdState?.data?.status === 'IDENTIFIED' ||
      ocrState?.data?.status === 'EXTRACTED',
  );

  return (
    <div className="space-y-5">
      {useMockData && (
        <StateBanner
          variant="demo"
          title="Demo session"
          message="Sample records are shown. Session counts and activity are saved in this browser only."
        />
      )}

      {/* System Overview & Quick Access to Motor Workspace */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
              Digital Material Passport &amp; Recovery Intelligence
            </span>
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              Motor Screening Overview
            </h2>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Scan a QR code, review the motor passport, complete physical screening, then check the final summary.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('identify')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-orange-500"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Open Three-Stage Workspace</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            {activePassport && (
              <button
                type="button"
                onClick={() => onNavigate('passport')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800"
              >
                <FileBadge2 className="h-4 w-4 text-orange-400" aria-hidden="true" />
                <span>View Active Passport</span>
              </button>
            )}

            {onResetSession && (
              <button
                type="button"
                onClick={onResetSession}
                title="Clear saved demo statistics and activity from this browser"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-semibold text-slate-300 transition-colors hover:border-rose-500/60 hover:text-rose-200"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Reset Demo Session</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Compact Overview Metric Cards */}
      <section aria-label="Session Overview Metrics">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {overviewCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-400">{card.label}</span>
                  <div className="flex items-center gap-1.5">
                    {useMockData && (
                      <span className="rounded border border-orange-500/35 bg-orange-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-orange-300">
                        Sample
                      </span>
                    )}
                    <Icon className={`h-4 w-4 ${card.iconColor}`} aria-hidden="true" />
                  </div>
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-white">{card.value}</div>
                <div className="mt-1 text-[11px] text-slate-500">{card.hint}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Always-visible three-stage workflow selector */}
      {onOpenWorkspaceStage && (
        <section
          aria-label="Three-Stage Operator Workflow"
          className="rounded-xl border border-slate-800 bg-slate-900 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <h2 className="text-sm font-bold text-white">Three-Stage Operator Workflow</h2>
            <span className="font-mono text-[10px] text-slate-400">
              QR scan &amp; identification → Digital passport → Physical screening → Final results
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { id: 'qr', label: STAGE_LABELS.stage1, screen: 'identify', icon: QrCode },
              { id: 'passport', label: STAGE_LABELS.stage2, screen: 'passport', icon: FileBadge2 },
              { id: 'power_to_mass', label: STAGE_LABELS.stage3, screen: 'identify', icon: Gauge },
            ].map((stage) => {
              const Icon = stage.icon;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() =>
                    stage.screen === 'passport'
                      ? onNavigate('passport')
                      : onOpenWorkspaceStage(stage.id)
                  }
                  className="inline-flex items-start justify-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-left text-xs font-semibold leading-snug text-slate-200 transition-colors hover:border-orange-500/50 hover:text-white"
                >
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-400" aria-hidden="true" />
                  <span>{stage.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onNavigate('decision')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-orange-500/40 bg-orange-500/10 px-3 py-2 text-xs font-semibold text-orange-200 transition-colors hover:border-orange-400 hover:bg-orange-500/20"
            >
              <GitMerge className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
              Final Results
            </button>
          </div>
        </section>
      )}

      {/* Synthetic Demonstration Scenarios */}
      {!useMockData && (
        <DemoScenariosPanel
          scenariosState={demoScenariosState}
          activeMotorId={activePassport?.synthetic_showcase ? activePassport.motor_id : null}
          onLoadScenario={onLoadDemoScenario}
          onRetry={onRetryDemoScenarios}
        />
      )}

      {/* Last Successfully Processed Motor (persisted across refresh) */}
      <section
        aria-label="Last Successfully Processed Motor"
        className="rounded-xl border border-slate-800 bg-slate-900 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Last Successfully Processed Motor</h2>
            <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[9px] text-slate-400">
              Saved in this browser
            </span>
          </div>
          {lastSuccessfulMotor ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-white">{lastSuccessfulMotor.motorId}</span>
              <span className="text-slate-400">{friendlyActionLabel(lastSuccessfulMotor.source)}</span>
              {lastSuccessfulMotor.isDemo && (
                <RecordStatusIndicator status={sampleRecordStatus()} compact />
              )}
            </div>
          ) : (
            <span className="text-xs text-slate-500">No successful motor processed yet</span>
          )}
        </div>
        {lastSuccessfulMotor?.pathway && (
          <p className="mt-2 text-[11px] text-slate-400">
            Last pathway:{' '}
            <span className="font-semibold text-slate-200">
              {friendlyStatusLabel(lastSuccessfulMotor.pathway, 'Not assessed')}
            </span>
          </p>
        )}
      </section>

      {/* Status Summaries + Recent Motor Activity */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Screening Status */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-3">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 text-orange-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-white">Screening Status</h2>
              </div>
              {activeScreening?.evidence_quality?.origin === 'demo_record' && (
                <span className="rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-orange-300">
                  Sample
                </span>
              )}
            </div>

            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="text-slate-400">Status</span>
                <span className="font-mono font-semibold text-amber-300 uppercase">
                  {friendlyStatusLabel(activeScreening?.screening_status, 'Not run')}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="text-slate-400">Rated Power Input</span>
                <span className="font-mono text-slate-200">{hasPowerInput ? 'Available' : 'Missing'}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="text-slate-400">Motor Mass Input</span>
                <span className="font-mono text-slate-200">{hasMassInput ? 'Available' : 'Missing'}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('screening')}
            className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
          >
            Open Stage 3 Physical Screening
          </button>
        </section>

        {/* Recycling Assessment Status */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-3">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <GitMerge className="h-4 w-4 text-orange-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-white">Recovery Guidance</h2>
              </div>
              {activeDecision?.demo_data_warning && (
                <span className="rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-orange-300">
                  Sample
                </span>
              )}
            </div>

            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="text-slate-400">Suggested route</span>
                <span className="font-mono font-semibold text-slate-200">
                  {friendlyStatusLabel(activeDecision?.recommended_pathway, 'Not assessed')}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="text-slate-400">Guidance status</span>
                <span className="font-mono text-amber-300">
                  {friendlyStatusLabel(
                    activeDecision?.decision_status,
                    hasMotorContext ? 'Pending' : 'Not assessed',
                  )}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="shrink-0 text-slate-400">Material Guidance</span>
                <span className="text-right font-mono text-slate-200">
                  {recommendationStatusLine(activeRecommendations, recommendationState)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('decision')}
            className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
          >
            Open Final Results
          </button>
        </section>

        {/* Recent Motor Activity */}
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <h2 className="text-sm font-bold text-white">Recent Motor Activity</h2>
            </div>
            <span className="font-mono text-xs text-slate-400">{recentActivity.length} entries</span>
          </div>

          {recentActivity.length === 0 ? (
            <div className="mt-3">
              <StateBanner
                variant="empty"
                title="No motors processed in this session yet"
                message="Open Motor Workspace to scan a QR code or upload motor/nameplate photos. Real session actions will appear here."
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('identify')}
                    className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
                  >
                    Go to Motor Workspace
                  </button>
                }
              />
            </div>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 font-mono text-[10px] text-slate-400 uppercase">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2">Motor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {recentActivity.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-950/50">
                      <td className="py-2 pr-3 font-mono text-slate-400">{entry.timestamp}</td>
                      <td className="py-2 pr-3 font-medium text-slate-200">
                        <span>{friendlyActionLabel(entry.action)}</span>
                        {entry.isDemo && (
                          <span className="ml-2 inline-block rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-orange-300">
                            Sample
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-slate-300">{entry.subject}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
