/**
 * Six-state provenance & verification taxonomy required across
 * Identification, Digital Material Passport, Screening, and Decision screens.
 *
 * Strictly keeps unverified, extracted, estimated, and unknown data visually
 * distinct from independently verified data.
 */
export const PROVENANCE = {
  INDEPENDENTLY_VERIFIED: 'INDEPENDENTLY_VERIFIED',
  MANUFACTURER_DECLARED: 'MANUFACTURER_DECLARED',
  OCR_EXTRACTED: 'OCR_EXTRACTED',
  ESTIMATED: 'ESTIMATED',
  UNVERIFIED: 'UNVERIFIED',
  UNKNOWN: 'UNKNOWN',
};

export const PROVENANCE_META = {
  [PROVENANCE.INDEPENDENTLY_VERIFIED]: {
    label: 'Independently Verified',
    description: 'Confirmed by an accredited audit, lab test, or verified registry record.',
    badgeClasses: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    dotClasses: 'bg-emerald-400',
  },
  [PROVENANCE.MANUFACTURER_DECLARED]: {
    label: 'Manufacturer-Declared',
    description: 'Declared by the OEM in the digital material passport; not independently audited.',
    badgeClasses: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    dotClasses: 'bg-sky-400',
  },
  [PROVENANCE.OCR_EXTRACTED]: {
    label: 'OCR-Extracted',
    description: 'Read from motor nameplate photograph via OCR; subject to optical/wear errors.',
    badgeClasses: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
    dotClasses: 'bg-indigo-400',
  },
  [PROVENANCE.ESTIMATED]: {
    label: 'Estimated',
    description: 'Inferred by AI vision or physical screening; probabilistic likelihood, not certified.',
    badgeClasses: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    dotClasses: 'bg-amber-400',
  },
  [PROVENANCE.UNVERIFIED]: {
    label: 'Unverified',
    description: 'Present in demo/fallback or unconfirmed user input; requires verification.',
    badgeClasses: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    dotClasses: 'bg-orange-400',
  },
  [PROVENANCE.UNKNOWN]: {
    label: 'Unknown',
    description: 'Information unavailable or unreadable; missing fields are never fabricated.',
    badgeClasses: 'bg-slate-800 text-slate-300 border-slate-700',
    dotClasses: 'bg-slate-400',
  },
};

export const RECOVERY_PATHWAYS = {
  REUSE: 'Reuse',
  DIRECT_MAGNET_RECYCLING: 'Direct Magnet Recycling',
  METALLURGICAL_RECOVERY: 'Metallurgical Recovery',
  NON_REE_STANDARD_RECOVERY: 'Standard Non-REE Recovery',
  PENDING_VERIFICATION: 'Hold / Verification Required',
};
