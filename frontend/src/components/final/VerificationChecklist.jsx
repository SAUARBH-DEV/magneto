import { Check, CircleDashed, ClipboardCheck, Minus } from 'lucide-react';

const STATE_META = {
  recorded: {
    label: 'Recorded',
    icon: Check,
    classes: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
  },
  missing: {
    label: 'Missing',
    icon: CircleDashed,
    classes: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
  },
  recommended: {
    label: 'Recommended · not completed',
    icon: ClipboardCheck,
    classes: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  },
  notApplicable: {
    label: 'Not applicable',
    icon: Minus,
    classes: 'border-slate-700 bg-slate-950/70 text-slate-300',
  },
};

function upperValue(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function hasValue(value) {
  if (value === null || value === undefined) return false;
  const text = String(value).trim();
  return Boolean(text) && !['UNKNOWN', 'UNVERIFIED', 'NOT_APPLICABLE', 'N/A'].includes(text.toUpperCase());
}

function ChecklistItem({ title, state, note }) {
  const meta = STATE_META[state] || STATE_META.missing;
  const Icon = meta.icon;
  return (
    <li className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-white">{title}</span>
        <span
          className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.classes}`}
        >
          <Icon className="h-3 w-3" aria-hidden="true" />
          {meta.label}
        </span>
      </div>
      {note && <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{note}</p>}
    </li>
  );
}

/** One concise checklist; it does not change any recorded or recommended state. */
export function VerificationChecklist({
  passport = null,
  normalized = null,
  screening = null,
  decision = null,
  recommendations = null,
  coggingObservation = 'not_supplied',
}) {
  const tests = Array.isArray(recommendations?.tests) ? recommendations.tests : [];
  const pathways = Array.isArray(recommendations?.pathways) ? recommendations.pathways : [];
  const requirements = Array.isArray(recommendations?.requirements) ? recommendations.requirements : [];
  const evidence = recommendations?.evidence || {};
  const material = recommendations?.material || {};

  const compositionState = upperValue(
    passport?.composition_verification_status ||
      normalized?.magnet?.compositionVerificationStatus?.value ||
      normalized?.verification?.compositionVerificationStatus?.value,
  );
  const noMagnet = material.categoryKey === 'noMagnet' || compositionState === 'NOT_APPLICABLE';
  const laboratoryVerified = Boolean(evidence.laboratoryVerified || normalized?.isVerified);

  const motorFields = [
    normalized?.identification?.manufacturer?.value,
    normalized?.identification?.model?.value,
    normalized?.specifications?.ratedPower?.value,
    normalized?.specifications?.motorMass?.value,
  ];
  const motorInfoRecorded = motorFields.filter(hasValue).length >= 2;

  const operatorInspection =
    coggingObservation && !['not_supplied', 'not_tested', 'unknown'].includes(String(coggingObservation).toLowerCase());
  const passportInspection = hasValue(normalized?.verification?.coggingObservation?.value);
  const inspectionRecorded = Boolean(operatorInspection || passportInspection || screening?.cogging_observation);
  const inspectionRecommended = tests.some((test) =>
    ['VISUAL_INSPECTION', 'COGGING_TEST', 'MOTOR_CONDITION_ASSESSMENT'].includes(test.id),
  );

  const magnetDeclared = hasValue(material.magnetTypeLabel) || hasValue(normalized?.magnet?.magnetType?.value);
  const labRecommended = tests.some((test) =>
    ['XRF_MATERIAL_ANALYSIS', 'XRD_PHASE_ANALYSIS'].includes(test.id),
  ) || requirements.some((requirement) => /laboratory|composition report/i.test(requirement.title));

  const routeConfirmed = pathways.some(
    (pathway) => pathway.confirmationLabel && pathway.confirmationLabel !== 'No verified result yet',
  );
  const routeConsidered = pathways.length > 0;
  const decisionRecorded = Boolean(decision?.recommended_pathway) && routeConfirmed;

  const items = [
    {
      title: 'Motor information',
      state: motorInfoRecorded ? 'recorded' : 'missing',
      note: motorInfoRecorded
        ? 'Declared in the record; this does not independently authenticate the motor.'
        : 'Add identity and rating details before relying on the record.',
    },
    {
      title: 'Physical inspection',
      state: inspectionRecorded ? 'recorded' : inspectionRecommended ? 'recommended' : 'missing',
      note: inspectionRecorded
        ? 'Inspection findings are recorded as screening evidence only.'
        : inspectionRecommended
          ? 'Visual inspection or a physical magnet-presence check is suggested but not completed.'
          : 'No inspection finding was supplied.',
    },
    {
      title: 'Magnet identification',
      state: noMagnet
        ? 'notApplicable'
        : laboratoryVerified
          ? 'recorded'
          : magnetDeclared
            ? 'recorded'
            : 'missing',
      note: noMagnet
        ? 'No permanent magnet is declared; not applicable is distinct from unknown.'
        : laboratoryVerified
          ? 'Magnet identification is supported by recorded independent evidence.'
          : magnetDeclared
            ? 'A magnet type is declared but not independently verified.'
            : 'Magnet presence or type has not been identified.',
    },
    {
      title: 'Laboratory material findings',
      state: noMagnet
        ? 'notApplicable'
        : laboratoryVerified
          ? 'recorded'
          : labRecommended
            ? 'recommended'
            : 'missing',
      note: noMagnet
        ? 'No laboratory material claim is needed for a no-magnet declaration.'
        : laboratoryVerified
          ? 'A laboratory report has been recorded.'
          : labRecommended
            ? 'Professional material analysis is suggested and the report has not been attached.'
            : 'No laboratory finding was requested for this record.',
    },
    {
      title: 'Recovery process suitability',
      state: decisionRecorded ? 'recorded' : routeConsidered ? 'recommended' : 'missing',
      note: decisionRecorded
        ? 'A route has been recorded with supporting evidence.'
        : routeConsidered
          ? 'Routes were reviewed, but process suitability has not been confirmed.'
          : 'No route assessment is available yet.',
    },
  ];

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <div className="border-b border-slate-800 pb-3">
        <div className="text-[10px] font-semibold tracking-wider text-orange-400 uppercase">
          Verification Checklist
        </div>
        <h2 className="mt-0.5 text-sm font-bold text-white">What is recorded and what is still needed</h2>
      </div>
      <ul className="mt-3 grid gap-2 lg:grid-cols-2">
        {items.map((item) => (
          <ChecklistItem key={item.title} {...item} />
        ))}
      </ul>
    </section>
  );
}
