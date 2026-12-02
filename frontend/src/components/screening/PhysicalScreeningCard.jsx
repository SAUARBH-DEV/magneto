import { useId } from 'react';
import { Gauge, Info } from 'lucide-react';
import { STAGE_LABELS } from '../../constants/stages';
import { friendlyStatusLabel } from '../../utils/userMessages';

const INSPECTION_OPTIONS = [
  {
    value: 'observed',
    label: 'Observed',
    note: 'Uneven rotation was seen. This does not verify magnet material.',
  },
  {
    value: 'not_observed',
    label: 'Not observed',
    note: 'No uneven rotation was seen. This does not rule out a magnet.',
  },
  {
    value: 'inconclusive',
    label: 'Not clear',
    note: 'The observation was unclear. More inspection is needed.',
  },
  {
    value: 'not_supplied',
    label: 'Not supplied',
    note: 'No observation was recorded for this motor.',
  },
];

function sentinelLabel(value, fallback) {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  return friendlyStatusLabel(raw, fallback);
}

function magnetPresenceLabel(passport) {
  if (passport?.permanent_magnet_present === true) return 'Recorded as present';
  if (passport?.permanent_magnet_present === false) return 'Recorded as absent';
  return sentinelLabel(passport?.permanent_magnet_present ?? passport?.magnet_presence, 'Not determined');
}

function materialLabel(passport) {
  const declared = passport?.magnet_type || passport?.magnet_composition;
  return sentinelLabel(declared, 'Not determined');
}

function numericDisplay(val, unit) {
  if (typeof val === 'number' && Number.isFinite(val)) return `${val} ${unit}`;
  const str = String(val ?? '').trim();
  if (!str || ['UNKNOWN', 'UNVERIFIED', 'NOT_APPLICABLE'].includes(str.toUpperCase())) return null;
  const num = Number(str);
  return Number.isFinite(num) ? `${num} ${unit}` : null;
}

/**
 * Stage 3 operator view. Records one simple inspection observation and shows
 * only the existing screening result, magnet presence, available material
 * information, verification status, recorded motor ratings, and next action.
 * No research thresholds or laboratory claims are rendered here.
 */
export function PhysicalScreeningCard({
  coggingObservation = 'not_supplied',
  onCoggingChange,
  passport = null,
  screening = null,
  decision = null,
}) {
  const groupId = useId();
  const selectedInspection =
    INSPECTION_OPTIONS.find((option) => option.value === coggingObservation) || INSPECTION_OPTIONS[3];
  const inspectionStatus = selectedInspection.label;
  const screeningStatus = friendlyStatusLabel(screening?.screening_status, 'Not run');
  const verificationStatus = sentinelLabel(
    passport?.composition_verification_status,
    passport ? 'Unverified' : 'Not determined',
  );
  const needsMoreInspection = ['inconclusive', 'uncertain', 'insufficient_information'].some((key) =>
    String(screening?.screening_status || '')
      .toLowerCase()
      .includes(key),
  )
    ? 'Yes'
    : screening
      ? 'Follow the next action below'
      : 'Not assessed';
  const nextAction = friendlyStatusLabel(decision?.recommended_pathway, 'Not available');

  const storedPower = numericDisplay(passport?.rated_power_kw, 'kW');
  const storedMass = numericDisplay(passport?.motor_mass_kg, 'kg');
  const storedSpecificPower = numericDisplay(passport?.power_density_w_per_kg, 'W/kg');

  const summaryRows = [
    { label: 'Motor inspection status', value: inspectionStatus },
    { label: 'Screening status', value: screeningStatus },
    { label: 'Magnet presence', value: magnetPresenceLabel(passport) },
    { label: 'Available material information', value: materialLabel(passport) },
    { label: 'Material verification status', value: verificationStatus },
    { label: 'More inspection needed', value: needsMoreInspection },
    { label: 'Suggested next step', value: nextAction },
    ...(storedPower ? [{ label: 'Recorded rated power', value: storedPower }] : []),
    ...(storedMass ? [{ label: 'Recorded motor mass', value: storedMass }] : []),
    ...(storedSpecificPower
      ? [{ label: 'Recorded specific power', value: storedSpecificPower }]
      : []),
  ];

  return (
    <section
      aria-labelledby="physical-screening-heading"
      className="rounded-xl border border-orange-500/35 bg-slate-900 p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
        <div className="min-w-0 flex-1">
          <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
            {STAGE_LABELS.stage3}
          </span>
          <h2 id="physical-screening-heading" className="mt-0.5 text-base font-bold text-white sm:text-lg">
            Physical Screening
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Record what you can observe. Inspection supports screening; it does not verify magnet material.
          </p>
        </div>
        <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
          Operator observation
        </span>
      </div>

      <div className="mt-4">
        <h3 className="text-sm font-bold text-white">Motor inspection</h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
          With the motor safely de-energised, note whether rotation feels uneven.
        </p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {INSPECTION_OPTIONS.map((option) => {
            const checked = option.value === coggingObservation;
            return (
              <label
                key={option.value}
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                  checked
                    ? 'border-orange-500/60 bg-orange-500/10 text-white'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                }`}
              >
                <input
                  type="radio"
                  name={`inspection-${groupId}`}
                  value={option.value}
                  checked={checked}
                  disabled={!onCoggingChange}
                  onChange={() => onCoggingChange?.(option.value)}
                  className="mt-0.5 accent-orange-500"
                />
                <span>
                  <span className="block font-semibold">{option.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">{option.note}</span>
                </span>
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-amber-200/90">{selectedInspection.note}</p>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {summaryRows.map((row) => (
          <div
            key={row.label}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
          >
            <span className="text-slate-400">{row.label}</span>
            <span className="font-semibold text-slate-100">{row.value}</span>
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-300" aria-hidden="true" />
        <p className="text-[11px] leading-relaxed text-slate-400">
          Declared magnet details and inspection observations are not laboratory verification. Unknown,
          Unverified, and Not applicable remain distinct recorded states.
        </p>
      </div>
    </section>
  );
}
