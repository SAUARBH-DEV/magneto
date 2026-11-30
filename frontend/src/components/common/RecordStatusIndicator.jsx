/** One compact, provenance-aware status indicator for a motor record. */
export function RecordStatusIndicator({ status, retrievalDetail = null, compact = false, className = '' }) {
  if (!status) return null;

  return (
    <div className={`min-w-0 ${className}`}>
      <span
        title={status.detail}
        className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${status.toneClass}`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.tone === 'sample' ? 'bg-orange-300' : 'bg-current'}`} />
        <span className="truncate">{status.label}</span>
      </span>
      {!compact && (
        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
          {status.detail}
          {retrievalDetail ? ` ${retrievalDetail}` : ''}
        </p>
      )}
    </div>
  );
}
