import { ArrowLeft, ClipboardCheck, Magnet, QrCode } from 'lucide-react';
import { PROVENANCE } from '../../constants/provenance';
import { STAGE_LABELS } from '../../constants/stages';
import { normalizePassportForDisplay } from '../../utils/analyzeNormalizer';
import { friendlyStatusLabel } from '../../utils/userMessages';
import { recordRetrievalDetail, resolveRecordStatus } from '../../utils/recordStatus';
import { RecordStatusIndicator } from '../common/RecordStatusIndicator';
import { StateBanner } from '../common/StateBanner';
import { resolvePassportField } from './PassportSectionCard';

function FieldRow({ label, field, mono = false }) {
  const resolved = resolvePassportField(field);
  return (
    <div className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
      <div className="font-mono text-[10px] font-medium text-slate-400 uppercase">{label}</div>
      <div
        className={`mt-0.5 break-words text-xs font-semibold ${
          resolved.isMissing ? 'italic text-slate-500' : 'text-slate-100'
        } ${mono ? 'font-mono' : ''}`}
      >
        {resolved.value}
      </div>
    </div>
  );
}

function OperatorReviewDraftPanel({ passportDraft }) {
  const review = passportDraft?.operator_review;
  if (!review) return null;

  const entries = Object.entries(review.fields || {});
  return (
    <section className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-2.5">
        <ClipboardCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
        <h3 className="text-sm font-bold text-white">Operator-review passport draft</h3>
        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
          Not independently verified
        </span>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
        {review.note}
      </p>
      {entries.length > 0 ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {entries.map(([key, entry]) => (
            <div key={key} className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
              <div className="font-mono text-[10px] font-semibold text-slate-400 uppercase">{key}</div>
              <div className="mt-0.5 break-words text-xs font-semibold text-slate-100">
                {String(entry.value)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-emerald-300">
                {entry.verification} · {entry.source}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-400">No confirmed operator values were supplied.</p>
      )}
    </section>
  );
}

/**
 * Stage 1 passport view. Shows only the operator-relevant fields from the
 * existing passport payload. All backend evidence remains untouched; this view
 * simply avoids exposing internal provenance notes and exhaustive field dumps.
 */
export function PassportPage({
  passport,
  qrState,
  motorIdState,
  ocrState,
  passportDraft = null,
  onNavigate,
  embedded = false,
}) {
  const isLoading =
    qrState?.status === 'loading' ||
    motorIdState?.status === 'loading' ||
    ocrState?.status === 'loading';

  const hasIdentificationFallback =
    (motorIdState?.status === 'success' && motorIdState?.data?.status === 'IDENTIFIED') ||
    (ocrState?.status === 'success' && ocrState?.data?.status === 'EXTRACTED');

  if (!passport && !hasIdentificationFallback && !passportDraft) {
    if (isLoading) {
      return (
        <StateBanner
          variant="loading"
          title="Loading motor passport…"
          message="Reading the selected QR code or identification result."
        />
      );
    }

    if (qrState?.status === 'unavailable') {
      return (
        <StateBanner
          variant="unavailable"
          title="Passport service unavailable"
          message={qrState.error}
          action={
            !embedded && onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('identify')}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
              >
                Back to workspace
              </button>
            ) : null
          }
        />
      );
    }

    if (qrState?.status === 'error') {
      return (
        <StateBanner
          variant="error"
          title="Passport could not be loaded"
          message={qrState.error}
          action={
            !embedded && onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('identify')}
                className="rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                Return to workspace
              </button>
            ) : null
          }
        />
      );
    }

    return (
      <section
        data-testid="passport-results-panel"
        className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
              {STAGE_LABELS.stage2}
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-white">
              {qrState?.status === 'success' ? 'No Matching Passport' : 'No Passport Loaded'}
            </h2>
          </div>
          {!embedded && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('identify')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to workspace
            </button>
          )}
        </div>

        <div className="mt-4">
          <StateBanner
            variant="empty"
            title="No passport record to show"
            message={
              qrState?.status === 'success'
                ? qrState.data?.message || 'No matching motor record was found for this QR code.'
                : 'Scan or upload a QR code to load a motor passport.'
            }
          />
        </div>
        <div className="mt-4">
          <OperatorReviewDraftPanel passportDraft={passportDraft} />
        </div>
      </section>
    );
  }

  const normalized = normalizePassportForDisplay(passport);
  const ocrFields = ocrState?.data?.status === 'EXTRACTED' ? ocrState.data.extractedFields || {} : {};

  const isDemoRecord = Boolean(
    normalized?.isDemo || motorIdState?.data?.isMock || ocrState?.data?.isMock,
  );
  const verificationStatus = isDemoRecord
    ? PROVENANCE.UNVERIFIED
    : normalized?.verificationStatus || PROVENANCE.UNKNOWN;
  const recordStatus = resolveRecordStatus({
    passport,
    normalized,
    motorIdState,
    ocrState,
    qrRetrieved: true,
  });

  const idSec = normalized?.identification || {
    motorId: null,
    manufacturer: ocrFields.manufacturer || null,
    model: ocrFields.model || null,
    motorType: motorIdState?.data?.motorType || null,
  };
  const specSec = normalized?.specifications || {
    ratedPower: ocrFields.ratedPower || null,
    motorMass: null,
  };
  const magSec = normalized?.magnet || {};
  const dataSourceField = resolvePassportField(normalized?.traceability?.dataSource || null);
  const dataSourceLabel = friendlyStatusLabel(
    dataSourceField.isMissing ? null : dataSourceField.value,
    'Not supplied',
  );
  const motorId = resolvePassportField(idSec.motorId);

  const magnetFields = [
    { label: 'Magnet type', field: magSec.magnetType },
    { label: 'Composition', field: magSec.magnetComposition },
    { label: 'Magnet mass', field: magSec.magnetMass, mono: true },
    { label: 'Magnet location', field: magSec.magnetLocation },
  ];
  const visibleMagnetFields = magnetFields.filter((item) => !resolvePassportField(item.field).isMissing);

  return (
    <div data-testid="passport-results-panel" className="space-y-3">
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="min-w-0 space-y-1">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
              {STAGE_LABELS.stage2}
            </span>
            <h2 className="text-lg font-bold text-white">
              Motor ID: <span className="font-mono">{motorId.isMissing ? 'Unknown' : motorId.value}</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <RecordStatusIndicator
                status={recordStatus}
                retrievalDetail={recordRetrievalDetail(true)}
              />
            </div>
          </div>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate(embedded ? 'passport' : 'identify')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-slate-500 hover:bg-slate-800"
            >
              {!embedded && <ArrowLeft className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />}
              {embedded ? 'View full passport' : 'Back to workspace'}
            </button>
          )}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          <FieldRow label="Motor ID" field={idSec.motorId} mono />
          <FieldRow label="Manufacturer" field={idSec.manufacturer} />
          <FieldRow label="Model" field={idSec.model} mono />
          <FieldRow label="Motor type" field={idSec.motorType} />
          <FieldRow label="Rated power" field={specSec.ratedPower} mono />
          <FieldRow label="Motor mass" field={specSec.motorMass} mono />
        </div>

        <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center gap-2">
            <Magnet className="h-4 w-4 text-orange-400" aria-hidden="true" />
            <h3 className="text-sm font-bold text-white">Magnet information</h3>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            Magnet details are declared in the passport. Only an independently verified badge means external
            evidence has been recorded.
          </p>
          {visibleMagnetFields.length > 0 ? (
            <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {visibleMagnetFields.map((item) => (
                <FieldRow key={item.label} {...item} />
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">Magnet details were not supplied in this record.</p>
          )}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 uppercase">
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              Data source
            </div>
            <div className="mt-0.5 break-words text-xs font-semibold text-slate-100">
              {dataSourceLabel}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2">
            <div className="font-mono text-[10px] text-slate-400 uppercase">Verification status</div>
            <div className="mt-0.5 text-xs font-semibold text-slate-100">
              {friendlyStatusLabel(verificationStatus, 'Unverified')}
            </div>
          </div>
        </div>

        <p className="mt-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          QR-based record retrieval is not material authentication. Magnet material remains not verified unless
          professional laboratory or independently verified record evidence is supplied.
        </p>
      </section>

      <OperatorReviewDraftPanel passportDraft={passportDraft} />
    </div>
  );
}
