import { useState } from 'react';
import { Check, Edit3, FileText, HelpCircle, RotateCcw, ShieldAlert } from 'lucide-react';
import { StateBanner } from '../common/StateBanner';
import {
  ALL_OCR_FIELDS,
  OCR_REVIEW_GROUPS,
  formatConfidenceDisplay,
  isUnknownSentinel,
  validateCorrectedValue,
} from '../../utils/ocrReview';

function getActionBadge(action) {
  if (action === 'accepted') {
    return {
      label: 'Accepted as read',
      classes: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300',
    };
  }
  if (action === 'corrected') {
    return {
      label: 'Manually corrected',
      classes: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    };
  }
  if (action === 'keep_unknown') {
    return {
      label: 'Kept UNKNOWN',
      classes: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    };
  }
  return {
    label: 'Pending review',
    classes: 'border-slate-700 bg-slate-900 text-slate-400',
  };
}

function renderValuePill(val, unit = '') {
  if (isUnknownSentinel(val)) {
    return (
      <span className="inline-flex items-center rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
        UNKNOWN
      </span>
    );
  }
  return (
    <span className="font-mono text-xs font-semibold text-white">
      {String(val)}
      {unit ? ` ${unit}` : ''}
    </span>
  );
}

/**
 * Nameplate OCR Human Review Panel rendered inside the right-hand output column
 * of the Motor Identification workflow (Page 2).
 * Displays an honest empty/loading/error state before extraction, and preserves immutable
 * POST /ocr/extract readings alongside the unverified local review draft after extraction.
 */
export function InlineOcrReviewPanel({
  ocrState = null,
  normalizedOcr,
  reviewDraft,
  onFieldAction,
  onCompleteReview,
  onStartManualEntry,
  onMarkRemainingUnknown,
}) {
  const [editingKey, setEditingKey] = useState(null);
  const [editInputs, setEditInputs] = useState({});
  const [editErrors, setEditErrors] = useState({});

  if (!normalizedOcr || !reviewDraft) {
    return (
      <section
        data-testid="inline-ocr-review-panel"
        aria-label="Nameplate OCR Human Review Panel"
        className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-orange-400 uppercase">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nameplate OCR Human Review</span>
            </span>
            <h3 className="mt-0.5 text-base font-bold text-white">Local Transcription Review</h3>
          </div>
          <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-400">
            0 of {ALL_OCR_FIELDS.length} fields
          </span>
        </div>

        {ocrState?.status === 'loading' ? (
          <StateBanner
            variant="loading"
            title="Extracting Nameplate Fields..."
            message="Reading the nameplate photograph. Review controls will appear once extraction completes."
          />
        ) : ocrState?.status === 'unavailable' ? (
          <StateBanner
            variant="unavailable"
            title="OCR Extraction Service Unavailable"
            message={ocrState.error || 'The nameplate service could not be reached.'}
            action={
              onStartManualEntry && (
                <button
                  type="button"
                  data-testid="start-manual-ocr-btn"
                  onClick={onStartManualEntry}
                  className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
                >
                  Enter Nameplate Fields Manually
                </button>
              )
            }
          />
        ) : ocrState?.status === 'error' ? (
          <StateBanner
            variant="error"
            title="Nameplate OCR Extraction Failed"
            message={ocrState.error || 'Nameplate text could not be extracted from this image.'}
            action={
              onStartManualEntry && (
                <button
                  type="button"
                  data-testid="start-manual-ocr-btn"
                  onClick={onStartManualEntry}
                  className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
                >
                  Enter Nameplate Fields Manually
                </button>
              )
            }
          />
        ) : (
          <StateBanner
            variant="empty"
            title="No Nameplate OCR Extraction Yet"
            message="Upload or capture a nameplate photograph and extract OCR, or start manual entry if no readable nameplate photo is available."
            action={
              onStartManualEntry && (
                <button
                  type="button"
                  data-testid="start-manual-ocr-btn"
                  onClick={onStartManualEntry}
                  className="rounded-lg border border-orange-500/50 bg-orange-500/15 px-3 py-1.5 text-xs font-semibold text-orange-200 hover:bg-orange-600 hover:text-white"
                >
                  Enter Nameplate Fields Manually
                </button>
              )
            }
          />
        )}
      </section>
    );
  }

  const reviewedCount = ALL_OCR_FIELDS.filter(
    (def) => reviewDraft.fields[def.key]?.review_action !== 'pending',
  ).length;
  const allReviewed = reviewedCount === ALL_OCR_FIELDS.length;

  const extractionSummary = normalizedOcr?.rawResponse?.extraction_summary || null;
  const unknownLabels = Array.isArray(extractionSummary?.unknown_fields)
    ? extractionSummary.unknown_fields.map(
        (key) => ALL_OCR_FIELDS.find((def) => def.key === key)?.label || String(key).replace(/_/g, ' '),
      )
    : [];

  const openEditor = (fieldDef, draftEntry) => {
    setEditingKey(fieldDef.key);
    const seed = isUnknownSentinel(draftEntry.reviewed_value) ? '' : String(draftEntry.reviewed_value);
    setEditInputs((prev) => ({ ...prev, [fieldDef.key]: seed }));
    setEditErrors((prev) => ({ ...prev, [fieldDef.key]: '' }));
  };

  const cancelEditor = (key) => {
    setEditingKey(null);
    setEditErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const submitCorrection = (fieldDef) => {
    const check = validateCorrectedValue(fieldDef, editInputs[fieldDef.key]);
    if (!check.valid) {
      setEditErrors((prev) => ({ ...prev, [fieldDef.key]: check.error }));
      return;
    }
    setEditErrors((prev) => ({ ...prev, [fieldDef.key]: '' }));
    setEditingKey(null);
    onFieldAction?.(fieldDef.key, 'corrected', check.value);
  };

  const handleFieldReset = (key) => {
    if (editingKey === key) setEditingKey(null);
    setEditErrors((prev) => ({ ...prev, [key]: '' }));
    onFieldAction?.(key, 'reset');
  };

  return (
    <section
      data-testid="inline-ocr-review-panel"
      aria-label="Nameplate OCR Human Review Panel"
      className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5"
    >
      {/* Header & Complete Action */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-orange-400 uppercase">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nameplate OCR Human Review</span>
            </span>
            {normalizedOcr.isMock && (
              <span className="rounded border border-orange-500/40 bg-orange-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-orange-300">
                Sample
              </span>
            )}
            <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              Reviewed {reviewedCount} of {ALL_OCR_FIELDS.length} fields
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Review the nine extracted fields. A separate explicit confirmation is required before values count as
            operator-confirmed; draft changes remain unverified and do not modify the motor record.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!allReviewed && onMarkRemainingUnknown && (
            <button
              type="button"
              data-testid="mark-remaining-unknown-btn"
              onClick={onMarkRemainingUnknown}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500/60 hover:text-white"
            >
              <HelpCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>Keep Remaining Unknown</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCompleteReview}
            disabled={!allReviewed}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Complete Local Review</span>
          </button>
        </div>
      </div>

      {extractionSummary && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px] leading-relaxed text-slate-300">
          <span className="font-semibold text-white">Extraction result:</span>{' '}
          {extractionSummary.fields_extracted ?? 0} of{' '}
          {extractionSummary.fields_requested ?? ALL_OCR_FIELDS.length} fields had a reading.
          {unknownLabels.length > 0 ? (
            <span className="text-amber-200">
              {' '}
              Could not reliably read: {unknownLabels.join(', ')}. These stay UNKNOWN unless you enter a value.
            </span>
          ) : (
            <span className="text-slate-400"> All requested fields produced a reading; review is still required.</span>
          )}
        </div>
      )}

      {/* Completion Status Banner */}
      {reviewDraft.review_completed && (
        <div
          data-testid="ocr-review-complete-banner"
          className="rounded-lg border border-amber-500/45 bg-amber-500/10 p-3.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-white">
              <ShieldAlert className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>Reviewed transcription — still unverified</span>
            </div>
            <span className="rounded border border-amber-400/40 bg-slate-950 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 uppercase">
              Local draft
            </span>
          </div>
          <p className="mt-1.5 leading-relaxed text-amber-100">
            Transcription choices are kept in local memory only. No passport record was updated, user review does not
            provide lab verification, and magnet chemistry is not inferred.
          </p>
        </div>
      )}

      {/* Groups */}
      <div className="space-y-4">
        {OCR_REVIEW_GROUPS.map((group) => (
          <div key={group.id} className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-1.5">
              <h4 className="font-mono text-xs font-bold text-slate-200 uppercase">{group.title}</h4>
              <span className="font-mono text-[10px] text-slate-500">{group.fields.length} fields</span>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {group.fields.map((fieldDef) => {
                const ocrField = normalizedOcr.fields[fieldDef.key];
                const draftEntry = reviewDraft.fields[fieldDef.key];
                const isEditing = editingKey === fieldDef.key;
                const actionBadge = getActionBadge(draftEntry.review_action);
                const reviewedIsUnknown = isUnknownSentinel(draftEntry.reviewed_value);

                return (
                  <article
                    key={fieldDef.key}
                    data-testid={`ocr-field-${fieldDef.key}`}
                    className="flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-950/75 p-3 text-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-1.5 border-b border-slate-800 pb-2">
                        <h5 className="font-bold text-white">{fieldDef.label}</h5>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${actionBadge.classes}`}
                        >
                          {actionBadge.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded border border-slate-800 bg-slate-950/70 p-2">
                          <div className="font-mono text-[9px] text-slate-400 uppercase">Original OCR</div>
                          <div className="mt-1">{renderValuePill(ocrField.value, fieldDef.unit)}</div>
                        </div>
                        <div className="rounded border border-slate-800 bg-slate-950/70 p-2">
                          <div className="font-mono text-[9px] text-slate-400 uppercase">Draft Value</div>
                          <div className="mt-1">{renderValuePill(draftEntry.reviewed_value, fieldDef.unit)}</div>
                        </div>
                      </div>

                      <div className="grid gap-1 rounded border border-slate-800/80 bg-slate-950/40 p-2 text-[10px]">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Confidence:</span>
                          <span className="font-mono text-slate-200">
                            {formatConfidenceDisplay(draftEntry.confidence)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Verification:</span>
                          <span className="font-mono text-amber-300">Unverified transcription</span>
                        </div>
                      </div>

                      {(ocrField.isUnknown || reviewedIsUnknown) && (
                        <div className="rounded border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] leading-relaxed text-amber-200">
                          Value could not be reliably determined (e.g., illegible stamping or multiple configurations).
                          Alternative ratings are not invented.
                        </div>
                      )}

                      {isEditing && (
                        <div className="space-y-1.5 rounded border border-orange-500/40 bg-slate-950 p-2">
                          <label
                            htmlFor={`inline-correct-${fieldDef.key}`}
                            className="block font-mono text-[10px] font-semibold text-orange-300 uppercase"
                          >
                            Correct {fieldDef.label}
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            <input
                              id={`inline-correct-${fieldDef.key}`}
                              type={fieldDef.type === 'text' ? 'text' : 'number'}
                              step={fieldDef.type === 'positive_number' ? 'any' : undefined}
                              value={editInputs[fieldDef.key] ?? ''}
                              onChange={(e) => {
                                setEditInputs((prev) => ({ ...prev, [fieldDef.key]: e.target.value }));
                                setEditErrors((prev) => ({ ...prev, [fieldDef.key]: '' }));
                              }}
                              placeholder={fieldDef.placeholder}
                              className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-white focus:border-orange-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => submitCorrection(fieldDef)}
                              className="rounded bg-orange-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-orange-500"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => cancelEditor(fieldDef.key)}
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                          {editErrors[fieldDef.key] && (
                            <p className="font-mono text-[10px] text-rose-300">{editErrors[fieldDef.key]}</p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          cancelEditor(fieldDef.key);
                          onFieldAction?.(fieldDef.key, 'accepted');
                        }}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-semibold transition-colors ${
                          draftEntry.review_action === 'accepted'
                            ? 'border-indigo-400 bg-indigo-600 text-white'
                            : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-indigo-500/60'
                        }`}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>Accept as read</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditor(fieldDef, draftEntry)}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-semibold transition-colors ${
                          draftEntry.review_action === 'corrected' || isEditing
                            ? 'border-orange-400 bg-orange-600 text-white'
                            : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-orange-500/60'
                        }`}
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        <span>{ocrField.isUnknown ? 'Enter value' : 'Correct value'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          cancelEditor(fieldDef.key);
                          onFieldAction?.(fieldDef.key, 'keep_unknown');
                        }}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-semibold transition-colors ${
                          draftEntry.review_action === 'keep_unknown'
                            ? 'border-amber-400 bg-amber-600 text-white'
                            : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-500/60'
                        }`}
                      >
                        <HelpCircle className="h-3 w-3" aria-hidden="true" />
                        <span>Keep UNKNOWN</span>
                      </button>

                      {draftEntry.review_action !== 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleFieldReset(fieldDef.key)}
                          className="ml-auto inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-semibold text-slate-300 hover:text-white"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Reset to Original</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
