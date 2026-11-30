import { PROVENANCE, PROVENANCE_META } from '../../constants/provenance';

/**
 * Reusable 6-state provenance badge.
 * Always falls back to UNKNOWN if an unexpected status is passed so
 * unverified or missing data is never rendered as verified.
 */
export function ProvenanceBadge({ status = PROVENANCE.UNKNOWN }) {
  const meta = PROVENANCE_META[status] || PROVENANCE_META[PROVENANCE.UNKNOWN];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClasses}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClasses}`} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
