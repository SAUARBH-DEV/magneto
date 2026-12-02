import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Layers,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { PROVENANCE } from '../../constants/provenance';
import {
  buildEvidenceSummary,
  OPERATOR_CONFIRMED,
} from '../../utils/evidenceFusion';
import { formatConfidenceDisplay } from '../../utils/ocrReview';
import { friendlyStatusLabel } from '../../utils/userMessages';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { StateBanner } from '../common/StateBanner';

function statusClasses(status) {
  if (status === 'identified') {
    return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  }
  if (status === 'unavailable') {
    return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
  }
  return 'border-slate-600 bg-slate-800 text-slate-300';
}

function statusLabel(status) {
  if (status === 'identified') return 'Identified from QR marker';
  if (status === 'unavailable') return 'Identification unavailable';
  return 'Inconclusive';
}

function useImageDimensions(file) {
  const [dimensions, setDimensions] = useState(null);

  useEffect(() => {
    let active = true;
    if (!file) {
      setDimensions(null);
      return undefined;
    }

    if (typeof createImageBitmap === 'function') {
      createImageBitmap(file)
        .then((bitmap) => {
          if (!active) return;
          setDimensions({ width: bitmap.width, height: bitmap.height });
          bitmap.close?.();
        })
        .catch(() => {
          if (active) setDimensions(null);
        });
      return () => {
        active = false;
      };
    }

    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (active) setDimensions({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(objectUrl);
    };
    image.onerror = () => {
      if (active) setDimensions(null);
      URL.revokeObjectURL(objectUrl);
    };
    image.src = objectUrl;
    return () => {
      active = false;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  return dimensions;
}

function CandidateList({ candidates }) {
  if (candidates.length === 0) {
    return <p className="text-[11px] text-slate-500">No value supplied by any evidence source.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {candidates.map((candidate, index) => (
        <li
          key={`${candidate.source}-${index}`}
          className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/60 px-2 py-1.5"
        >
          <span className="min-w-0 break-words font-mono text-[11px] font-semibold text-slate-100">
            {String(candidate.value)}
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {candidate.source} · {candidate.verification}
            {candidate.confidence !== null
              ? ` · confidence ${formatConfidenceDisplay(candidate.confidence)}`
              : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Unified Stage 1 identification summary. The photograph preview remains in
 * the upload card; this panel explains what each evidence source actually says.
 */
export function IdentificationResults({
  motorFile = null,
  motorIdState,
  ocrState,
  normalizedOcr = null,
  reviewDraft = null,
  passport = null,
  passportDraft = null,
  onRetryMotorId,
  onRetryOcr,
  onResetAll,
  onConfirmOperatorReview,
  onApplyReviewToPassportDraft,
  onOpenPassport = null,
}) {
  const dimensions = useImageDimensions(motorFile);
  const summary = buildEvidenceSummary({
    motorIdState,
    normalizedOcr,
    reviewDraft,
    passport,
  });
  const hasAnyActivity = motorIdState?.status !== 'idle' || ocrState?.status !== 'idle';

  if (!hasAnyActivity) {
    return (
      <StateBanner
        variant="empty"
        title="No identification evidence yet"
        message="Upload a motor photograph, a nameplate photograph, or both, then identify the motor. Photograph results and OCR readings stay separate until you review them."
      />
    );
  }

  const ocrStatus =
    ocrState?.status === 'success' && ocrState?.data?.status === 'EXTRACTED'
      ? 'Fields extracted — unverified'
      : ocrState?.status === 'loading'
        ? 'Reading nameplate…'
        : ocrState?.status === 'unavailable'
          ? 'OCR service unavailable'
          : ocrState?.status === 'error'
            ? 'OCR extraction failed'
            : 'Not submitted';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-mono text-xs font-semibold tracking-wider text-slate-400 uppercase">
            Motor Identification &amp; Evidence Fusion
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Sources stay separate until an operator reviews and explicitly confirms values.
          </p>
        </div>
        {onResetAll && (
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Identification</span>
          </button>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-orange-400" aria-hidden="true" />
              <h4 className="text-sm font-bold text-white">1 · Motor photograph</h4>
            </div>
            <span
              className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusClasses(summary.photo.status)}`}
            >
              {statusLabel(summary.photo.status)}
            </span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            <p className="leading-relaxed text-slate-300">{summary.photo.message}</p>
            {dimensions ? (
              <div className="rounded border border-slate-800 bg-slate-900 px-2.5 py-2 font-mono text-[11px] text-slate-300">
                {dimensions.width} × {dimensions.height} px · resolution read from the uploaded file
              </div>
            ) : (
              <div className="rounded border border-slate-800 bg-slate-900 px-2.5 py-2 font-mono text-[11px] text-slate-400">
                Resolution not measured · no automated image-quality score was produced
              </div>
            )}
            {motorFile && (
              <p className="truncate font-mono text-[10px] text-slate-500" title={motorFile.name}>
                {motorFile.name}
              </p>
            )}
            {summary.photo.status === 'identified' && (
              <div className="space-y-1 rounded border border-slate-800 bg-slate-900 px-2.5 py-2">
                {summary.photo.motorId && (
                  <p className="text-[11px] text-slate-300">
                    Motor ID: <span className="font-mono font-semibold text-white">{summary.photo.motorId}</span>
                  </p>
                )}
                {summary.photo.motorType && (
                  <p className="text-[11px] text-slate-300">
                    Motor type: <span className="font-semibold text-white">{summary.photo.motorType}</span>
                    <span className="ml-1 text-slate-500">(declared in the retrieved record)</span>
                  </p>
                )}
                <ProvenanceBadge status={summary.photo.provenance || PROVENANCE.UNKNOWN} />
              </div>
            )}
            {onRetryMotorId && motorFile && (
              <button
                type="button"
                onClick={onRetryMotorId}
                className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
              >
                Retry photograph retrieval
              </button>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-orange-400" aria-hidden="true" />
              <h4 className="text-sm font-bold text-white">2 · Nameplate OCR</h4>
            </div>
            <span className="rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-300">
              {ocrStatus}
            </span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            <p className="leading-relaxed text-slate-300">
              Extracted text is an unverified transcription. It is never treated as independent verification.
            </p>
            {summary.fields.filter((field) => field.extractedSource !== 'Not supplied').length === 0 ? (
              <div className="rounded border border-slate-800 bg-slate-900 px-2.5 py-2 text-[11px] text-slate-400">
                No nameplate fields were extracted. Missing fields remain UNKNOWN.
              </div>
            ) : (
              <div className="grid gap-1.5">
                {summary.fields
                  .filter((field) => field.extractedSource !== 'Not supplied')
                  .map((field) => (
                    <div
                      key={field.key}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5"
                    >
                      <span className="text-slate-400">{field.label}</span>
                      <span className="font-mono text-[11px] font-semibold text-slate-100">
                        {String(field.extractedValue)}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        Confidence {field.confidenceLabel}
                      </span>
                    </div>
                  ))}
              </div>
            )}
            {onRetryOcr && nameplateSubmitted(ocrState) && (
              <button
                type="button"
                onClick={onRetryOcr}
                className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
              >
                Retry OCR extraction
              </button>
            )}
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-orange-400" aria-hidden="true" />
            <h4 className="text-sm font-bold text-white">3 · Fused identification summary</h4>
          </div>
          <span className="font-mono text-[10px] text-slate-400">
            {summary.fields.length} canonical fields · {summary.conflicts.length} conflict(s)
          </span>
        </div>

        <div className="mt-3 space-y-2.5">
          {summary.fields.map((field) => (
            <article
              key={field.key}
              className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h5 className="text-xs font-bold text-white">{field.label}</h5>
                  <p className="mt-0.5 break-words font-mono text-[11px] text-slate-200">
                    Working value: {field.selectedValue === 'UNKNOWN' ? 'Unknown' : String(field.selectedValue)}
                    {field.unit && field.selectedValue !== 'UNKNOWN' ? ` ${field.unit}` : ''}
                  </p>
                  <p className="font-mono text-[10px] text-slate-500">
                    Source: {field.selectedSource} · {field.verificationStatus}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {field.missing && (
                    <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                      Not supplied
                    </span>
                  )}
                  {field.conflict && (
                    <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Conflicting values
                    </span>
                  )}
                  {field.reviewRequired && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                      Review required
                    </span>
                  )}
                  {field.verificationStatus === 'Operator-confirmed' && (
                    <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                      Operator-confirmed
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2">
                <CandidateList candidates={field.candidates} />
              </div>
            </article>
          ))}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="font-mono text-[10px] font-semibold text-slate-400 uppercase">
              Missing information
            </div>
            {summary.missing.length > 0 ? (
              <p className="mt-1 text-[11px] leading-relaxed text-amber-200">
                {summary.missing.join(', ')} — kept UNKNOWN until supplied.
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-slate-300">
                No field is completely absent from the available evidence.
              </p>
            )}
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="font-mono text-[10px] font-semibold text-slate-400 uppercase">
              Values requiring review
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              {summary.reviewRequired.length > 0
                ? `${summary.reviewRequired.map((f) => f.label).join(', ')} — resolve conflicts or confirm in the review panel.`
                : 'All supplied values have been explicitly confirmed by the operator.'}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-orange-400" aria-hidden="true" />
              <h4 className="text-sm font-bold text-white">4 · Operator confirmation</h4>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              {summary.operatorConfirmed
                ? 'You explicitly confirmed the reviewed transcription. This is operator-confirmed information, not independent or laboratory verification.'
                : summary.allReviewed
                  ? 'All fields have been reviewed. Confirm explicitly if these values should be treated as operator-confirmed.'
                  : 'Review each field in the Nameplate OCR Human Review panel before confirming.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {summary.operatorCanConfirm && onConfirmOperatorReview && (
              <button
                type="button"
                onClick={onConfirmOperatorReview}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm reviewed values
              </button>
            )}
            {summary.operatorConfirmed && onApplyReviewToPassportDraft && (
              <button
                type="button"
                onClick={onApplyReviewToPassportDraft}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Apply to passport draft
              </button>
            )}
            {passportDraft && onOpenPassport && (
              <button
                type="button"
                onClick={onOpenPassport}
                className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
              >
                Passport draft ready · open Passport
              </button>
            )}
            {passportDraft && !onOpenPassport && (
              <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-emerald-300">
                Passport draft ready · view Passport
              </span>
            )}
          </div>
        </div>
        {passportDraft && (
          <p className="mt-2 text-[11px] leading-relaxed text-emerald-100/90">
            The reviewed values are shown in a separate draft. The stored passport record is not
            changed; open the Passport screen to review the draft and what is still unverified.
          </p>
        )}
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          <p>{summary.safetyNote}</p>
        </div>
        <p className="mt-2 font-mono text-[10px] text-slate-500">
          Confirmation state: {friendlyStatusLabel(summary.operatorConfirmed ? OPERATOR_CONFIRMED : null, 'Not confirmed')}
        </p>
      </section>
    </div>
  );
}

function nameplateSubmitted(ocrState) {
  return Boolean(
    ocrState?.status !== 'idle' || ocrState?.data || ocrState?.error,
  );
}
