import { Check, CheckCircle2, Cpu, FileText, Loader2, RotateCcw } from 'lucide-react';
import { ALL_OCR_FIELDS } from '../../utils/ocrReview';
import { DecisionPage } from '../decision/DecisionPage';
import { IdentificationResults } from '../identify/IdentificationResults';
import { ImageUploadCard } from '../identify/ImageUploadCard';
import { LivePhotoCaptureCard } from '../identify/LivePhotoCaptureCard';
import { ScreeningPage } from '../screening/ScreeningPage';
import { InlineOcrReviewPanel } from './InlineOcrReviewPanel';
import {
  WORKSPACE_LEFT_COL,
  WORKSPACE_RIGHT_COL,
  WORKSPACE_TWO_COL_GRID,
} from './WorkflowContextCards';

/**
 * Motor Workspace Subpage 2: Motor Identification (Image + Nameplate OCR & Review)
 *  - Left Column: Motor/Nameplate photo uploads, live camera capture, OCR review actions,
 *    and Screening (controls + results)
 *  - Right Column: Visual identification results, Nameplate OCR extraction/review output,
 *    and Recycling Decision (controls + results)
 */
export function MotorIdentificationWorkflowPage({
  motorFile,
  motorFileError,
  nameplateFile,
  nameplateFileError,
  motorIdState,
  ocrState,
  qrState,
  identifyResetToken = 0,
  activePassport,
  activeScreening,
  activeDecision,
  activeRecommendations,
  recommendationState,
  normalizedOcr,
  ocrReviewDraft,
  passportDraft,
  onStartManualOcrEntry,
  onMarkRemainingOcrUnknown,
  onConfirmOperatorReview,
  onApplyReviewToPassportDraft,
  onSelectMotorFile,
  onMotorFileError,
  onRemoveMotorFile,
  onSelectNameplateFile,
  onNameplateFileError,
  onRemoveNameplateFile,
  onIdentifyMotor,
  onExtractOcr,
  onRetryMotorId,
  onRetryOcr,
  onResetIdentification,
  onOcrReviewFieldAction,
  onCompleteOcrReview,
  onOpenScreening,
  onOpenDecision,
  onOpenPassport,
}) {
  const isIdentifying = motorIdState.status === 'loading' || ocrState.status === 'loading';
  const hasMotorInput = Boolean(motorFile) && !motorFileError;
  const hasNameplateInput = Boolean(nameplateFile) && !nameplateFileError;
  const canIdentify = !isIdentifying && (hasMotorInput || hasNameplateInput);

  const reviewedCount = ocrReviewDraft
    ? ALL_OCR_FIELDS.filter((def) => ocrReviewDraft.fields[def.key]?.review_action !== 'pending').length
    : 0;
  const allReviewed = Boolean(ocrReviewDraft) && reviewedCount === ALL_OCR_FIELDS.length;

  const handleCameraCaptured = (target, file) => {
    if (target === 'motor') onSelectMotorFile(file);
    else onSelectNameplateFile(file);
  };

  const handleCameraValidationError = (target, err) => {
    if (target === 'motor') onMotorFileError(err);
    else onNameplateFileError(err);
  };

  return (
    <div data-testid="workflow-page-identification" className={WORKSPACE_TWO_COL_GRID}>
      {/* LEFT COLUMN — Input & Actions */}
      <div data-testid="workspace-left-col" className={WORKSPACE_LEFT_COL}>
        <section
          aria-labelledby="identify-motor-heading"
          className="rounded-xl border border-slate-800 bg-slate-900 p-5"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="min-w-0 flex-1">
              <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
                Visual &amp; Nameplate Identification
              </span>
              <h2 id="identify-motor-heading" className="mt-0.5 text-base font-bold text-white sm:text-lg">
                Identify Motor &amp; Extract Nameplate
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Upload or capture a motor photograph, a nameplate photograph, or both.
              </p>
            </div>

            <button
              type="button"
              onClick={onResetIdentification}
              disabled={isIdentifying}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Workflow</span>
            </button>
          </div>

          <div className="mt-4">
            <LivePhotoCaptureCard
              disabled={isIdentifying}
              resetToken={identifyResetToken}
              onCapturedFile={handleCameraCaptured}
              onValidationError={handleCameraValidationError}
            />
          </div>

          <div className="mt-4 grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            <ImageUploadCard
              badgeText="Motor photo"
              title="Motor Photograph"
              subtitle="Motor housing or rotor view for identification."
              file={motorFile}
              error={motorFileError}
              disabled={isIdentifying}
              onSelectFile={onSelectMotorFile}
              onValidationError={onMotorFileError}
              onRemoveFile={onRemoveMotorFile}
            />

            <ImageUploadCard
              badgeText="Nameplate image"
              title="Nameplate Photograph"
              subtitle="Rating plate close-up; text is used only as a transcription."
              file={nameplateFile}
              error={nameplateFileError}
              disabled={isIdentifying}
              onSelectFile={onSelectNameplateFile}
              onValidationError={onNameplateFileError}
              onRemoveFile={onRemoveNameplateFile}
            />
          </div>

          <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-[11px] text-slate-400 uppercase">Inputs:</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                  hasMotorInput
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-800 bg-slate-900 text-slate-500'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Motor {hasMotorInput ? 'Ready' : 'Missing'}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                  hasNameplateInput
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-800 bg-slate-900 text-slate-500'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Nameplate {hasNameplateInput ? 'Ready' : 'Missing'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onExtractOcr && (
                <button
                  type="button"
                  onClick={onExtractOcr}
                  disabled={!hasNameplateInput || isIdentifying}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-orange-500/50 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {ocrState.status === 'loading' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-400" aria-hidden="true" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                  )}
                  <span>{ocrState.status === 'loading' ? 'Extracting OCR...' : 'Extract Nameplate (OCR)'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onIdentifyMotor}
                disabled={!canIdentify}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                {isIdentifying ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Cpu className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isIdentifying ? 'Identifying Motor...' : 'Identify Motor'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Integrated Nameplate OCR Review Controls */}
        <section
          data-testid="ocr-review-controls-card"
          aria-label="Nameplate OCR Human Review Controls"
          className="rounded-xl border border-slate-800 bg-slate-900 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-orange-400 uppercase">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nameplate Review</span>
              </span>
              <h3 className="mt-0.5 text-sm font-bold text-white">Review Extracted Fields</h3>
            </div>
            <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {ocrReviewDraft ? `Reviewed ${reviewedCount} of ${ALL_OCR_FIELDS.length}` : '0 of 9 fields'}
            </span>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
            Accept, edit, or mark fields <span className="font-mono text-amber-300">UNKNOWN</span> in the right
            output column. Local transcription choices never alter passport records.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {!ocrReviewDraft && onStartManualOcrEntry && (
              <button
                type="button"
                onClick={onStartManualOcrEntry}
                disabled={isIdentifying}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-orange-500/45 bg-orange-500/10 px-3 py-2 text-xs font-semibold text-orange-200 transition-colors hover:bg-orange-600 hover:text-white disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Enter Manually</span>
              </button>
            )}

            <button
              type="button"
              onClick={onCompleteOcrReview}
              disabled={!allReviewed}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Complete Local Review</span>
            </button>

            <button
              type="button"
              onClick={onResetIdentification}
              disabled={isIdentifying}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>

          {ocrReviewDraft?.review_completed && (
            <div className="mt-2.5 flex flex-wrap gap-2 border-t border-slate-800 pt-2.5">
              {!ocrReviewDraft.operator_confirmed && onConfirmOperatorReview && (
                <button
                  type="button"
                  onClick={onConfirmOperatorReview}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-500"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Confirm Reviewed Values</span>
                </button>
              )}
              {ocrReviewDraft.operator_confirmed && onApplyReviewToPassportDraft && (
                <button
                  type="button"
                  onClick={onApplyReviewToPassportDraft}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Apply &amp; Assess Draft</span>
                </button>
              )}
            </div>
          )}
        </section>

        <ScreeningPage
          screening={activeScreening}
          passport={activePassport}
          decision={activeDecision}
          recommendations={activeRecommendations}
          recommendationState={recommendationState}
          qrState={qrState}
          onNavigate={onOpenScreening ? () => onOpenScreening() : undefined}
          embedded
        />
      </div>

      {/* RIGHT COLUMN — Output */}
      <div data-testid="workspace-right-col" className={WORKSPACE_RIGHT_COL}>
        <section
          data-testid="identification-results-panel"
          aria-label="Visual and OCR Identification Results"
          className="rounded-xl border border-slate-800 bg-slate-900 p-5"
        >
          <IdentificationResults
            motorFile={motorFile}
            motorIdState={motorIdState}
            ocrState={ocrState}
            normalizedOcr={normalizedOcr}
            reviewDraft={ocrReviewDraft}
            passport={activePassport}
            passportDraft={passportDraft}
            onRetryMotorId={hasMotorInput ? onRetryMotorId : null}
            onRetryOcr={hasNameplateInput ? onRetryOcr : null}
            onResetAll={onResetIdentification}
            onConfirmOperatorReview={onConfirmOperatorReview}
            onApplyReviewToPassportDraft={onApplyReviewToPassportDraft}
            onOpenPassport={onOpenPassport}
          />
        </section>

        <InlineOcrReviewPanel
          ocrState={ocrState}
          normalizedOcr={normalizedOcr}
          reviewDraft={ocrReviewDraft}
          onFieldAction={onOcrReviewFieldAction}
          onCompleteReview={onCompleteOcrReview}
          onStartManualEntry={onStartManualOcrEntry}
          onMarkRemainingUnknown={onMarkRemainingOcrUnknown}
        />

        <DecisionPage
          decision={activeDecision}
          passport={activePassport}
          screening={activeScreening}
          recommendations={activeRecommendations}
          recommendationState={recommendationState}
          qrState={qrState}
          onNavigate={onOpenDecision ? () => onOpenDecision() : undefined}
          embedded
        />
      </div>
    </div>
  );
}
