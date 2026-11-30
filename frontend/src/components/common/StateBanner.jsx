import { AlertTriangle, Info, Loader2, WifiOff } from 'lucide-react';
import { friendlyMessage } from '../../utils/userMessages';

const VARIANTS = {
  loading: {
    container: 'border-slate-700 bg-slate-900/90 text-slate-200',
    icon: Loader2,
    iconClass: 'text-orange-400 animate-spin',
  },
  error: {
    container: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
    icon: AlertTriangle,
    iconClass: 'text-rose-400',
  },
  unavailable: {
    container: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
    icon: WifiOff,
    iconClass: 'text-amber-400',
  },
  demo: {
    container: 'border-orange-500/35 bg-orange-500/10 text-orange-200',
    icon: Info,
    iconClass: 'text-orange-400',
  },
  empty: {
    container: 'border-slate-700 border-dashed bg-slate-900/60 text-slate-300',
    icon: Info,
    iconClass: 'text-slate-400',
  },
};

const MESSAGE_FALLBACKS = {
  loading: 'Please wait.',
  error: 'This step could not be completed. Please try again.',
  unavailable: 'The service is unavailable right now. Please try again.',
  demo: 'Sample data is being shown for this record.',
  empty: 'No result to display yet.',
};

export function StateBanner({ variant = 'empty', title, message, action = null }) {
  const style = VARIANTS[variant] || VARIANTS.empty;
  const Icon = style.icon;
  const fallback = MESSAGE_FALLBACKS[variant] || MESSAGE_FALLBACKS.empty;
  const safeTitle = title ? friendlyMessage(title, fallback) : null;
  const safeMessage = message ? friendlyMessage(message, fallback) : null;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3.5 text-xs sm:text-sm ${style.container}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconClass}`} aria-hidden="true" />
        <div>
          {safeTitle && <div className="font-semibold">{safeTitle}</div>}
          {safeMessage && <p className="mt-0.5 text-xs leading-relaxed opacity-85">{safeMessage}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
