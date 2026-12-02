import { PROVENANCE } from '../../constants/provenance';
import { ProvenanceBadge } from '../common/ProvenanceBadge';

/**
 * Normalizes either a `{ value, provenance }` object or a plain scalar value
 * into a safe display pair without inventing values.
 */
function normalizeSentinelDisplay(val, fallbackProvenance) {
  const str = String(val).trim();
  const upper = str.toUpperCase();
  if (upper === 'UNKNOWN') {
    return { value: 'Unknown', isMissing: true, provenance: PROVENANCE.UNKNOWN };
  }
  if (upper === 'UNVERIFIED') {
    return { value: 'Unverified', isMissing: false, provenance: PROVENANCE.UNVERIFIED };
  }
  if (upper === 'NOT_APPLICABLE') {
    return { value: 'Not applicable', isMissing: false, provenance: PROVENANCE.UNKNOWN };
  }
  return { value: str, isMissing: false, provenance: fallbackProvenance };
}

export function resolvePassportField(rawField, fallbackProvenance = PROVENANCE.UNKNOWN) {
  if (rawField === null || rawField === undefined) {
    return { value: 'Unknown', isMissing: true, provenance: PROVENANCE.UNKNOWN };
  }

  if (typeof rawField === 'object' && !Array.isArray(rawField)) {
    const val = rawField.value;
    const isEmpty = val === null || val === undefined || String(val).trim() === '';
    if (isEmpty) {
      return { value: 'Unknown', isMissing: true, provenance: PROVENANCE.UNKNOWN };
    }
    return normalizeSentinelDisplay(val, rawField.provenance || fallbackProvenance);
  }

  const isEmpty = String(rawField).trim() === '';
  if (isEmpty) {
    return { value: 'Unknown', isMissing: true, provenance: PROVENANCE.UNKNOWN };
  }
  return normalizeSentinelDisplay(rawField, fallbackProvenance);
}

export function PassportSectionCard({ title, kicker, icon: Icon, badge = null, children }) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-start gap-2.5">
          {Icon && (
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-orange-400">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <div>
            {kicker && (
              <div className="font-mono text-[10px] font-semibold tracking-wider text-orange-400 uppercase">
                {kicker}
              </div>
            )}
            <h2 className="text-base font-bold text-white">{title}</h2>
          </div>
        </div>
        {badge}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function PassportFieldRow({ label, field, mono = false, compact = false }) {
  const resolved = resolvePassportField(field);

  if (compact) {
    return (
      <div className="flex min-w-0 flex-col justify-between gap-1 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-xs">
        <span className="font-mono text-[10px] font-medium text-slate-400 uppercase">{label}</span>
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span
            className={`min-w-0 break-words ${mono ? 'font-mono text-[11px]' : ''} ${
              resolved.isMissing ? 'italic text-slate-500' : 'font-semibold text-slate-100'
            }`}
          >
            {resolved.value}
          </span>
          <ProvenanceBadge status={resolved.provenance} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs">
      <span className="font-medium text-slate-400">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`${mono ? 'font-mono' : ''} ${
            resolved.isMissing ? 'italic text-slate-500' : 'font-semibold text-slate-100'
          }`}
        >
          {resolved.value}
        </span>
        <ProvenanceBadge status={resolved.provenance} />
      </div>
    </div>
  );
}
