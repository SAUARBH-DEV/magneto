import { ArrowLeft, Camera, FileBadge2, Gauge, Info } from 'lucide-react';
import { PROVENANCE } from '../../constants/provenance';
import { STAGE_LABELS, SUPPORTING_CHECK_LABEL } from '../../constants/stages';
import { friendlyOperatorText, normalizePassportForDisplay } from '../../utils/analyzeNormalizer';
import { formatConfidenceDisplay } from '../../utils/ocrReview';
import { friendlyStatusLabel } from '../../utils/userMessages';
import { recordRetrievalDetail, resolveRecordStatus } from '../../utils/recordStatus';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { RecordStatusIndicator } from '../common/RecordStatusIndicator';
import { StateBanner } from '../common/StateBanner';
import { RecommendationDetailsPanel } from '../recommendations/RecommendationPanels';
import { resolvePassportField } from '../passport/PassportSectionCard';
import { MaterialVerificationPanel } from './MaterialVerificationPanel';
import { VerificationChecklist } from './VerificationChecklist';

const COGGING_LABELS = {
  observed: 'Observed',
  not_observed: 'Not observed',
  inconclusive: 'Inconclusive',
  not_supplied: 'Not supplied',
  not_tested: 'Not tested',
};

const INTERPRETATIONS = [
  { key: 'rareEarth', label: 'Possible rare-earth magnet' },
  { key: 'nonRareEarth', label: 'Possible non-rare-earth magnet' },
  { key: 'unknown', label: 'Magnet material not yet identified' },
];

function rawDisplay(value) {
  if (value === null || value === undefined || String(value).trim() === '') return 'Unknown';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

function interpretationFromScreening(screening) {
  if (!screening) {
    return {
      key: 'unknown',
      label: 'Magnet material not yet identified',
      note: 'No screening result is loaded yet.',
    };
  }
  const status = String(screening.screening_status || '').toLowerCase();
  if (status.includes('likely_repm')) {
    return {
      key: 'rareEarth',
      label: 'Possible rare-earth magnet',
      note: 'Screening only. Professional laboratory verification is still needed.',
    };
  }
  if (status.includes('ferrite') || status.includes('non_repm')) {
    return {
      key: 'nonRareEarth',
      label: 'Possible non-rare-earth magnet',
      note: 'Screening only. Professional laboratory verification is still needed.',
    };
  }
  return {
    key: 'unknown',
    label: 'Magnet material not yet identified',
    note: 'Not enough verified information to identify the magnet material yet.',
  };
}

function getCoggingEvidence(coggingObservation, normalized) {
  const operatorValue = COGGING_LABELS[coggingObservation];
  if (operatorValue && coggingObservation !== 'not_supplied') {
    return { value: operatorValue, source: 'Operator-supplied' };
  }

  const passportValue = normalized?.verification?.coggingObservation?.value;
  if (passportValue !== null && passportValue !== undefined && String(passportValue).trim() !== '') {
    const raw = String(passportValue).trim();
    return {
      value: COGGING_LABELS[raw] || friendlyStatusLabel(raw, 'Not supplied'),
      source: 'Recorded value · not independently verified',
    };
  }

  return { value: 'Not supplied', source: 'No operator observation recorded' };
}

function ocrDisplayValue(key, normalizedOcr, ocrReviewDraft) {
  const draftField = ocrReviewDraft?.fields?.[key];
  if (draftField && draftField.review_action && draftField.review_action !== 'pending') {
    if (draftField.review_action === 'keep_unknown') {
      return { value: 'UNKNOWN', provenance: PROVENANCE.UNKNOWN, action: 'Kept UNKNOWN', operatorConfirmed: false };
    }
    const operatorConfirmed = Boolean(
      ocrReviewDraft.operator_confirmed && draftField.verification === 'operator_confirmed',
    );
    return {
      value: rawDisplay(draftField.reviewed_value),
      provenance: draftField.manually_corrected ? PROVENANCE.UNVERIFIED : PROVENANCE.OCR_EXTRACTED,
      action: operatorConfirmed
        ? 'Operator-confirmed transcription — not independently verified'
        : draftField.manually_corrected
          ? 'User-corrected transcription'
          : 'Accepted OCR transcription',
      operatorConfirmed,
    };
  }

  const field = normalizedOcr?.fields?.[key];
  if (!field) return { value: 'Unknown', provenance: PROVENANCE.UNKNOWN, action: 'Not extracted' };
  if (field.isUnknown) return { value: 'UNKNOWN', provenance: PROVENANCE.UNKNOWN, action: 'OCR returned UNKNOWN' };
  return { value: rawDisplay(field.value), provenance: PROVENANCE.OCR_EXTRACTED, action: 'OCR-extracted' };
}

function SummaryCard({ eyebrow, title, icon: Icon, badge = null, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-slate-800 bg-slate-900 p-4 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-orange-400">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            {eyebrow && (
              <div className="font-mono text-[10px] font-semibold tracking-wider text-orange-400 uppercase">
                {eyebrow}
              </div>
            )}
            <h2 className="text-sm font-bold text-white">{title}</h2>
          </div>
        </div>
        {badge}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function FieldRow({ label, field, mono = false }) {
  const resolved = resolvePassportField(field);
  return (
    <div className="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-xs">
      <span className="font-mono text-[10px] font-medium text-slate-400 uppercase">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
        <span
          className={`min-w-0 break-words ${mono ? 'font-mono text-[11px]' : ''} ${
            resolved.isMissing ? 'italic text-slate-500' : 'font-semibold text-slate-100'
          }`}
        >
          {resolved.value}
        </span>
        {!resolved.isMissing && <ProvenanceBadge status={resolved.provenance} />}
      </div>
    </div>
  );
}

function SimpleRow({ label, value, strong = false }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-xs">
      <span className="font-mono text-[10px] text-slate-400 uppercase">{label}</span>
      <span className={`font-mono ${strong ? 'font-semibold text-white' : 'text-slate-200'}`}>{value}</span>
    </div>
  );
}

/**
 * Final operator-facing results screen. It only reshapes existing backend
 * outputs plus explicit operator inputs; it never upgrades OCR or screening
 * observations into verified material facts.
 */
export function FinalResultsPage({
  passport = null,
  screening = null,
  decision = null,
  recommendations = null,
  recommendationState = null,
  motorIdState = null,
  ocrState = null,
  normalizedOcr = null,
  ocrReviewDraft = null,
  coggingObservation = 'not_supplied',
  assessState = null,
  onNavigate,
}) {
  const normalized = normalizePassportForDisplay(passport);
  const id = normalized?.identification || {};
  const specs = normalized?.specifications || {};
  const magnet = normalized?.magnet || {};

  const hasAnyResult = Boolean(
    passport ||
      screening ||
      decision ||
      motorIdState?.data ||
      ocrState?.data ||
      normalizedOcr ||
      assessState?.data,
  );

  const visual = motorIdState?.status === 'success' ? motorIdState.data : null;
  const ocrConfidence = formatConfidenceDisplay(
    normalizedOcr?.overallConfidence ?? ocrState?.data?.confidence ?? null,
  );
  const visualConfidence = formatConfidenceDisplay(visual?.confidence ?? null);

  const cogging = getCoggingEvidence(coggingObservation, normalized);
  const interpretation = interpretationFromScreening(screening);
  const recordStatus = resolveRecordStatus({
    passport,
    normalized,
    recommendations,
    screening,
    decision,
    motorIdState,
    ocrState,
    qrRetrieved: Boolean(passport),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="min-w-0">
          <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
            Final Results
          </span>
          <h1 className="mt-0.5 text-lg font-bold text-white sm:text-xl">Combined Operator Summary</h1>
          <p className="mt-1 text-xs text-slate-400">
            Stage 1 scan, Stage 2 passport, Stage 3 screening, and suggested next steps.
          </p>
          <div className="mt-2">
            <RecordStatusIndicator
              status={recordStatus}
              retrievalDetail={recordRetrievalDetail(Boolean(passport))}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate?.('identify')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
          Back to Three-Stage Workspace
        </button>
      </div>

      {!hasAnyResult && (
        <StateBanner
          variant="empty"
          title="Nothing to summarize yet"
          message="Complete any stage to see its evidence here."
          action={
            onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('identify')}
                className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
              >
                Open Workspace
              </button>
            )
          }
        />
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <SummaryCard
          eyebrow={STAGE_LABELS.stage2}
          title="Digital Motor Passport"
          icon={FileBadge2}
          badge={<ProvenanceBadge status={normalized?.verificationStatus || PROVENANCE.UNKNOWN} />}
        >
          <div className="grid gap-1.5 sm:grid-cols-2">
            <FieldRow label="Motor ID" field={id.motorId} mono />
            <FieldRow label="Manufacturer" field={id.manufacturer} />
            <FieldRow label="Model" field={id.model} mono />
            <FieldRow label="Motor type" field={id.motorType} />
            <FieldRow label="Rated power" field={specs.ratedPower} mono />
            <FieldRow label="Motor mass" field={specs.motorMass} mono />
            <FieldRow label="Magnet type" field={magnet.magnetType} />
            <FieldRow label="Magnet composition" field={magnet.magnetComposition} />
            <FieldRow label="Magnet mass" field={magnet.magnetMass} mono />
            <FieldRow label="Magnet location" field={magnet.magnetLocation} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            QR-based retrieval loads a stored record. It does not authenticate the motor or prove magnet chemistry.
          </p>
        </SummaryCard>

        <SummaryCard
          eyebrow={STAGE_LABELS.stage1}
          title="Motor Photo & Nameplate Review"
          icon={Camera}
          badge={
            <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {SUPPORTING_CHECK_LABEL}
            </span>
          }
        >
          <div className="space-y-1.5">
            <SimpleRow
              label="Visual identification"
              value={visual?.motorType ? friendlyStatusLabel(visual.motorType, 'Not identified') : 'Not identified'}
            />
            <SimpleRow label="Visual confidence" value={visualConfidence} />
            <SimpleRow label="OCR confidence" value={ocrConfidence} />
          </div>

          <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {[
              ['manufacturer', 'Manufacturer'],
              ['model', 'Model'],
              ['rated_power_kw', 'Rated power'],
              ['rated_voltage_v', 'Voltage'],
              ['rated_current_a', 'Current'],
              ['rated_speed_rpm', 'Speed'],
            ].map(([key, label]) => {
              const item = ocrDisplayValue(key, normalizedOcr, ocrReviewDraft);
              return (
                <div
                  key={key}
                  className="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-xs"
                >
                  <span className="font-mono text-[10px] text-slate-400 uppercase">{label}</span>
                  <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                    <span className="min-w-0 break-words font-semibold text-slate-100">{item.value}</span>
                    {item.operatorConfirmed && (
                      <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-300">
                        Operator-confirmed
                      </span>
                    )}
                    {!['UNKNOWN', 'Unknown'].includes(item.value) && <ProvenanceBadge status={item.provenance} />}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
            OCR and human review are transcriptions only, not material verification.
          </p>
        </SummaryCard>

        <SummaryCard
          eyebrow={STAGE_LABELS.stage3}
          title="Physical Screening Evidence"
          icon={Gauge}
          badge={
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
              Screening only
            </span>
          }
        >
          <div className="space-y-1.5">
            <SimpleRow label="Motor inspection" value={cogging.value} strong />
            <SimpleRow label="Inspection source" value={cogging.source} />
            <SimpleRow label="Screening status" value={friendlyStatusLabel(screening?.screening_status, 'Not run')} />
          </div>

          <div className="mt-3">
            <div className="font-mono text-[10px] font-semibold text-slate-400 uppercase">Screening interpretation</div>
            <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
              {INTERPRETATIONS.map((item) => (
                <div
                  key={item.key}
                  className={`rounded-md border px-2 py-1.5 text-[11px] ${
                    item.key === interpretation.key
                      ? 'border-amber-500/55 bg-amber-500/10 text-amber-100'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400'
                  }`}
                >
                  {item.label}
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{interpretation.note}</p>
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
            <p className="text-[11px] leading-relaxed text-slate-400">
              Inspection and motor ratings support screening only. They do not verify magnet material.
            </p>
          </div>
        </SummaryCard>

        <div className="lg:col-span-2">
          <MaterialVerificationPanel passport={passport} recommendations={recommendations} />
        </div>

        <div className="lg:col-span-2">
          <VerificationChecklist
            passport={passport}
            normalized={normalized}
            screening={screening}
            decision={decision}
            recommendations={recommendations}
            coggingObservation={coggingObservation}
          />
        </div>

        <RecommendationDetailsPanel
          recommendations={recommendations}
          recommendationState={recommendationState}
        />

        {recommendations?.material?.note && (
          <p className="text-[11px] leading-relaxed text-slate-500 lg:col-span-2">
            {friendlyOperatorText(recommendations.material.note, '')}
          </p>
        )}
      </div>
    </div>
  );
}
