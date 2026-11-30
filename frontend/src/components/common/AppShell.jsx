import { useState } from 'react';
import {
  Activity,
  Camera,
  FileBadge2,
  Gauge,
  GitMerge,
  LayoutDashboard,
  Menu,
  RefreshCw,
  X,
} from 'lucide-react';
import { STAGE_LABELS } from '../../constants/stages';
import { getApiConfig } from '../../services/apiClient';
import { friendlyMessage } from '../../utils/userMessages';

export const NAV_SCREENS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'Industrial Intelligence Overview',
    icon: LayoutDashboard,
  },
  {
    id: 'identify',
    label: STAGE_LABELS.stage1,
    title: STAGE_LABELS.stage1,
    icon: Camera,
  },
  {
    id: 'passport',
    label: STAGE_LABELS.stage2,
    title: STAGE_LABELS.stage2,
    icon: FileBadge2,
  },
  {
    id: 'screening',
    label: STAGE_LABELS.stage3,
    title: STAGE_LABELS.stage3,
    icon: Gauge,
  },
  {
    id: 'decision',
    label: 'Final Results',
    title: 'Combined Operator Results',
    icon: GitMerge,
  },
];

const API_BADGE_STYLES = {
  unchecked: {
    label: 'Not checked',
    classes: 'border-slate-700 bg-slate-900 text-slate-300',
    dot: 'bg-slate-400',
  },
  checking: {
    label: 'Checking…',
    classes: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
    dot: 'bg-sky-400 animate-pulse',
  },
  available: {
    label: 'Connected',
    classes: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  unavailable: {
    label: 'Connection issue',
    classes: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
    dot: 'bg-rose-400',
  },
};

export function AppShell({
  activeScreen,
  onNavigate,
  apiStatus = 'unchecked',
  apiCheckMessage = '',
  onCheckApi,
  children,
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { useMockData } = getApiConfig();

  const currentMeta = NAV_SCREENS.find((s) => s.id === activeScreen) || NAV_SCREENS[0];

  const badge = useMockData
    ? {
        label: 'Demo mode',
        classes: 'border-orange-500/40 bg-orange-500/10 text-orange-300',
        dot: 'bg-orange-400',
      }
    : API_BADGE_STYLES[apiStatus] || API_BADGE_STYLES.unchecked;

  const handleSelectScreen = (id) => {
    onNavigate(id);
    setMobileNavOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-slate-950 text-slate-200">
      <div>
        {/* Brand */}
        <div className="flex items-center justify-between border-b border-slate-800/90 px-4 py-4">
          <button
            type="button"
            onClick={() => handleSelectScreen('dashboard')}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-600 text-white shadow-xs">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-white">
                Magnet Passport India
              </div>
              <div className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                Magnet Traceability
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary Sidebar Navigation" className="space-y-1 px-3 py-4">
          <div className="px-2 pb-1.5 font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Operator screens
          </div>
          {NAV_SCREENS.map((item) => {
            const Icon = item.icon;
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectScreen(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={item.title}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors sm:text-sm ${
                  isActive
                    ? 'border border-orange-500/30 bg-orange-600/15 text-orange-300'
                    : 'border border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-orange-400' : 'text-slate-500'}`}
                  aria-hidden="true"
                />
                <span className="truncate" title={item.label}>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Compact Sidebar Footer */}
      <div className="border-t border-slate-800/90 p-3">
        <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 font-mono text-[10px] text-slate-400">
          <div className="font-semibold text-slate-300">Team Magneto · NIT-AP</div>
          <div className="mt-0.5 text-slate-500">Three-stage screening workflow</div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      {/* Desktop Fixed Compact Left Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-slate-800 lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] border-r border-slate-800 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:border-slate-700 hover:text-white lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-bold tracking-tight text-white sm:text-base">
                  {currentMeta.title}
                </h1>
                <div className="hidden font-mono text-[11px] text-slate-400 sm:block">
                  Magnet Passport India · End-of-Life Motor Intelligence
                </div>
              </div>
            </div>

            {/* Mode & API Availability Indicator */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium ${badge.classes}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} aria-hidden="true" />
                <span>{badge.label}</span>
              </span>

              {!useMockData && onCheckApi && (
                <button
                  type="button"
                  onClick={onCheckApi}
                  disabled={apiStatus === 'checking'}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${apiStatus === 'checking' ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Check connection</span>
                </button>
              )}
            </div>
          </div>

          {!useMockData && apiCheckMessage && (
            <div className="border-t border-slate-800 bg-slate-900/90 px-4 py-1.5 font-mono text-[11px] text-slate-300 sm:px-6">
              {friendlyMessage(
                apiCheckMessage,
                apiStatus === 'available'
                  ? 'Connection is working.'
                  : 'Connection could not be confirmed.',
              )}
            </div>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1680px] flex-1 px-4 py-5 sm:px-6">
          {children}
        </main>

        <footer className="border-t border-slate-800/80 bg-slate-950 px-4 py-3 text-xs text-slate-500 sm:px-6">
          <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2">
            <span>Magnet Passport India · Industrial Material Traceability Platform</span>
            <span className="font-mono text-[11px] text-slate-400">
              Screening estimates likelihood; it does not certify elemental composition.
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
