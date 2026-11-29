import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  FileBadge2,
  Gauge,
  GitMerge,
  QrCode,
  ShieldAlert,
} from 'lucide-react';
import { getApiConfig } from '../../services/apiClient';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { StateBanner } from '../common/StateBanner';

/**
 * Screen A: Overview-Only Dashboard
 * Displays honest session metrics, quick access to Motor Workspace,
 * compact Screening / Recycling summaries from active backend results,
 * and Recent Motor Activity.
 */
export function DashboardPage({
  summary,
  recentActivity,
  activePassport,
  activeScreening,
  activeDecision,
  motorIdState,
  ocrState,
  onNavigate,
}) {
  const { baseUrl, useMockData } = getApiConfig();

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
      hint: 'Unverified, estimated, or demo records',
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
          title="Demo / Mock Mode Active (VITE_USE_MOCK_DATA=true)"
          message={`Session metrics reflect only actions run in this browser session using isolated demo fixtures instead of ${baseUrl}.`}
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
              Traceable Rare-Earth Magnet Screening Overview
            </h2>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Upload or scan a motor QR code to call FastAPI <span className="font-mono text-slate-200">/analyze</span>{' '}
              and review passport, screening, and recovery decision results without inventing missing fields.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('identify')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-orange-500"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>Open Motor Workspace</span>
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
                        DEMO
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
                  DEMO
                </span>
              )}
            </div>

            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="text-slate-400">Status</span>
                <span className="font-mono font-semibold text-amber-300 uppercase">
                  {activeScreening?.screening_status || 'Not Run'}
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
            Open Screening View
          </button>
        </section>

        {/* Recycling Assessment Status */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-3">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <GitMerge className="h-4 w-4 text-orange-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-white">Recycling Assessment</h2>
              </div>
              {activeDecision?.demo_data_warning && (
                <span className="rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-orange-300">
                  DEMO
                </span>
              )}
            </div>

            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="text-slate-400">Pathway</span>
                <span className="font-mono font-semibold text-slate-200">
                  {activeDecision?.recommended_pathway
                    ? activeDecision.recommended_pathway.replace(/_/g, ' ')
                    : 'Not Assessed'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                <span className="text-slate-400">Decision Status</span>
                <span className="font-mono text-amber-300">
                  {activeDecision?.decision_status || (hasMotorContext ? 'Pending' : 'None')}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('decision')}
            className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
          >
            Open Decision View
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
                    <th className="py-2 pr-3">Target</th>
                    <th className="py-2">Provenance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {recentActivity.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-950/50">
                      <td className="py-2 pr-3 font-mono text-slate-400">{entry.timestamp}</td>
                      <td className="py-2 pr-3 font-medium text-slate-200">
                        <span>{entry.action}</span>
                        {entry.isDemo && (
                          <span className="ml-2 inline-block rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-orange-300">
                            DEMO
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-slate-300">{entry.subject}</td>
                      <td className="py-2">
                        <ProvenanceBadge status={entry.provenance} />
                      </td>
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
