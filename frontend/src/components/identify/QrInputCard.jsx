import { useId } from 'react';
import { Loader2, QrCode, RotateCcw, Search, Upload } from 'lucide-react';
import { PROVENANCE } from '../../constants/provenance';
import { STAGE_LABELS } from '../../constants/stages';
import { friendlyMessage, friendlyStatusLabel } from '../../utils/userMessages';
import { recordRetrievalDetail, resolveRecordStatus } from '../../utils/recordStatus';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { RecordStatusIndicator } from '../common/RecordStatusIndicator';
import { StateBanner } from '../common/StateBanner';
import { ImageUploadCard } from './ImageUploadCard';
import { LiveQrScanner } from './LiveQrScanner';

/**
 * QR Code section supporting image upload, live camera capture, and optional
 * manual code text entry. All outputs are presented as motor-identification results.
 */
export function QrInputCard({
  qrFile,
  qrFileError,
  localDecodedQrText,
  qrPayloadInput,
  qrValidationError,
  qrState,
  qrResetToken,
  showResult = true,
  onSelectQrFile,
  onQrFileValidationError,
  onRemoveQrFile,
  onChangeQrPayload,
  onAnalyzeQrImage,
  onScanQrPayload,
  onLiveQrDetected,
  onResetQr,
  onOpenPassport,
}) {
  const payloadInputId = useId();
  const isLoading = qrState.status === 'loading';
  const hasQrImage = Boolean(qrFile) && !qrFileError;
  const hasManualText = qrPayloadInput.trim().length > 0;

  const renderQrResult = () => {
    if (qrState.status === 'idle') return null;

    if (qrState.status === 'loading') {
      return (
        <StateBanner
          variant="loading"
          title="Scanning QR Code..."
          message={
            qrState.mode === 'analyze'
              ? 'Reading the QR code and loading the motor record.'
              : 'Looking up the motor record.'
          }
        />
      );
    }

    if (qrState.status === 'unavailable') {
      return (
        <StateBanner
          variant="unavailable"
          title="QR Service Unavailable"
          message={qrState.error}
          action={
            hasQrImage && (
              <button
                type="button"
                onClick={() => onAnalyzeQrImage()}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
              >
                Retry
              </button>
            )
          }
        />
      );
    }

    if (qrState.status === 'error') {
      return (
        <StateBanner
          variant="error"
          title="QR Scan Could Not Complete"
          message={qrState.error}
          action={
            <button
              type="button"
              onClick={onResetQr}
              className="rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
            >
              Reset QR
            </button>
          }
        />
      );
    }

    if (qrState.status === 'success' && qrState.data) {
      const { isMock, status, qrPayload, message, passport } = qrState.data;
      const found = status === 'FOUND' && passport;
      const recordStatus = resolveRecordStatus({
        passport,
        motorIdState: isMock ? { data: { isMock: true } } : null,
        qrRetrieved: Boolean(found),
      });
      const motorId = passport?.motor_id || passport?.motorIdentification?.motorId?.value || qrPayload;
      const manufacturer = passport?.manufacturer || passport?.motorIdentification?.manufacturer?.value;
      const model = passport?.model || passport?.motorIdentification?.model?.value;
      const verificationStatus =
        passport?.traceability?.verificationStatus ||
        (passport?.composition_verification_status === 'unverified' ? PROVENANCE.UNVERIFIED : PROVENANCE.UNKNOWN);

      return (
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-white uppercase">Scan Result</span>
              <RecordStatusIndicator status={recordStatus} compact />
              <span
                className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  found
                    ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : 'border border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {friendlyStatusLabel(status, 'Unknown')}
              </span>
            </div>

            <ProvenanceBadge status={found ? verificationStatus : PROVENANCE.UNKNOWN} />
          </div>

          <div className="mt-3 text-xs">
            {found ? (
              <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
                <div className="font-semibold text-white">Motor record loaded: {motorId}</div>
                {manufacturer && (
                  <div className="mt-1 text-slate-300">
                    {manufacturer}
                    {model ? ` · ${model}` : ''}
                  </div>
                )}
                {recordRetrievalDetail(Boolean(found)) && (
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {recordRetrievalDetail(Boolean(found))}
                  </p>
                )}
                {onOpenPassport && (
                  <button
                    type="button"
                    onClick={onOpenPassport}
                    className="mt-3 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:border-orange-500/50 hover:bg-slate-700"
                  >
                    View passport
                  </button>
                )}
              </div>
            ) : (
              <p className="text-slate-300">
                {friendlyMessage(message, 'No matching motor record was found for this QR code.')}
              </p>
            )}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <section
      aria-labelledby="qr-section-heading"
      className="rounded-xl border border-slate-800 bg-slate-900 p-5"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="min-w-0 flex-1">
          <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
            {STAGE_LABELS.stage1}
          </span>
          <h2 id="qr-section-heading" className="mt-0.5 text-base font-bold text-white sm:text-lg">
            Scan or Upload a QR Code
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Use the live camera or upload a clear QR / Data Matrix image.
          </p>
        </div>

        <button
          type="button"
          onClick={onResetQr}
          disabled={isLoading}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset QR</span>
        </button>
      </div>

      <div className="mt-4">
        <LiveQrScanner
          disabled={isLoading}
          resetToken={qrResetToken}
          onDetectedPayload={onLiveQrDetected}
        />
      </div>

      <div className="mt-4 grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
        <div className="min-w-0">
          <ImageUploadCard
            badgeText="QR image"
            title="Upload QR Image"
            subtitle="Use a sharp image with the full code visible."
            file={qrFile}
            error={qrFileError}
            disabled={isLoading}
            onSelectFile={onSelectQrFile}
            onValidationError={onQrFileValidationError}
            onRemoveFile={onRemoveQrFile}
            footer={
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onAnalyzeQrImage()}
                  disabled={!hasQrImage || isLoading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                >
                  {isLoading && qrState.mode === 'analyze' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {isLoading && qrState.mode === 'analyze' ? 'Scanning QR Image...' : 'Scan QR Image'}
                  </span>
                </button>
              </div>
            }
          />
        </div>

        <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Optional
                </span>
                <label
                  htmlFor={payloadInputId}
                  className="mt-0.5 block text-sm font-bold text-white"
                >
                  Manual Code Entry
                </label>
              </div>
              <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                Text only
              </span>
            </div>

            <p className="mt-1 min-h-[2.25rem] text-xs leading-relaxed text-slate-400">
              Use this only when the QR text is already readable.
            </p>

            <div className="mt-3">
              <div className="relative">
                <QrCode
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  id={payloadInputId}
                  type="text"
                  value={qrPayloadInput}
                  disabled={isLoading}
                  onChange={(e) => onChangeQrPayload(e.target.value)}
                  placeholder="Enter QR text"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2.5 pr-3 pl-9 font-mono text-xs text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:opacity-60"
                />
              </div>

              {qrValidationError && (
                <div className="mt-3">
                  <StateBanner variant="error" title="QR Input Validation" message={qrValidationError} />
                </div>
              )}
            </div>
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={() => onScanQrPayload()}
              disabled={!hasManualText || isLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-orange-500/50 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading && qrState.mode === 'payload' ? (
                <Loader2 className="h-4 w-4 animate-spin text-orange-400" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4 text-orange-400" aria-hidden="true" />
              )}
              <span>Look Up Code</span>
            </button>
          </div>
        </div>
      </div>

      {showResult && qrState.status !== 'idle' && <div className="mt-4">{renderQrResult()}</div>}
    </section>
  );
}
