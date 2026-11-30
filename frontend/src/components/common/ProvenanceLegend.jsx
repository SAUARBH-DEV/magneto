import { PROVENANCE } from '../../constants/provenance';
import { ProvenanceBadge } from './ProvenanceBadge';

const LEGEND_ITEMS = [
  { status: PROVENANCE.OCR_EXTRACTED, label: 'OCR-extracted' },
  { status: PROVENANCE.UNVERIFIED, label: 'User-provided / unverified' },
  { status: PROVENANCE.INDEPENDENTLY_VERIFIED, label: 'Independently verified' },
];

/** Compact reminder used wherever OCR, operator input, and verified data appear together. */
export function ProvenanceLegend({ className = '' }) {
  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 ${className}`}
    >
      <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
        Evidence labels
      </span>
      {LEGEND_ITEMS.map((item) => (
        <span key={item.status}>
          <ProvenanceBadge status={item.status} />
          <span className="sr-only">: {item.label}</span>
        </span>
      ))}
      <span className="text-[11px] text-slate-500">OCR is never passport verification.</span>
    </div>
  );
}
