import { useId } from 'react';
import { Loader2, QrCode, RotateCcw, Search, Upload } from 'lucide-react';
import { PROVENANCE } from '../../constants/provenance';
import { getApiConfig } from '../../services/apiClient';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { StateBanner } from '../common/StateBanner';
import { ImageUploadCard } from './ImageUploadCard';
import { LiveQrScanner } from './LiveQrScanner';

/**
 * QR Code Section supporting:
 *   1. QR Image Upload -> submits original image file to POST /analyze (multipart/form-data field "file")
 *   2. Live Webcam Scanner -> captures detected frame as File and submits to POST /analyze
 *   3. Manual QR Payload Entry -> preserved clearly as Mock / Payload-Only Lookup (distinct from /analyze)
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
  const { useMockData } = getApiConfig();
  const isLoading = qrState.status === 'loading';
  const hasQrImage = Boolean(qrFile) && !qrFileError;
  const hasManualText = qrPayloadInput.trim().length > 0;

  const renderQrResult = () => {
    if (qrState.status === 'idle') return null;

    if (qrState.status === 'loading') {
      return (
        <StateBanner
          variant="loading"
          title="Analyzing QR Code..."
          message={
            qrState.mode === 'analyze'
              ? 'Uploading QR image to POST /analyze and retrieving passport, screening, and decision data.'
              : 'Querying payload lookup...'
          }
        />
      );
    }

    if (qrState.status === 'unavailable') {
      return (
        <StateBanner
          variant="unavailable"
          title="Backend /analyze Service Unavailable"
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
          title="QR Analysis Could Not Complete"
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
      const { isMock, status, qrPayload, message, passport, sourceEndpoint } = qrState.data;
      const found = status === 'FOUND' && passport;
      const isAnalyzeDemo =
        Boolean(isMock) ||
        passport?.data_source === 'demo_record' ||
        passport?.passport_status === 'Demo Record';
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
              <span className="font-mono text-xs font-bold text-white uppercase">
                {sourceEndpoint === '/analyze' ? '/analyze Response' : 'QR Scan Result'}
              </span>
              {isAnalyzeDemo && (
                <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-300">
                  DEMO RECORD
                </span>
              )}
              <span
                className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  found
                    ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                    : 'border border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {status || 'UNKNOWN'}
              </span>
            </div>

            <ProvenanceBadge status={found ? verificationStatus : PROVENANCE.UNKNOWN} />
          </div>

          <div className="mt-3 space-y-2 text-xs">
            {(qrPayload || localDecodedQrText) && (
              <div className="flex flex-wrap justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
                <span className="text-slate-400">Local / Scanned Text</span>
                <span className="font-mono font-semibold text-white">
                  {qrPayload || localDecodedQrText}
                </span>
              </div>
            )}

            {found ? (
              <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
                <div className="font-semibold text-white">Motor Record Loaded: {motorId}</div>
                {manufacturer && (
                  <div className="mt-1 text-slate-300">
                    {manufacturer}
                    {model ? ` · ${model}` : ''}
                  </div>
                )}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    Full Passport updated beside this scanner; Screening &amp; Decision pages are populated.
                  </span>
                  {onOpenPassport && (
                    <button
                      type="button"
                      onClick={onOpenPassport}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:border-orange-500/50 hover:bg-slate-700"
                    >
                      Expand Full View
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-slate-300">
                {message || 'No matching passport record returned for this QR input.'}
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
            FastAPI QR Integration ({useMockData ? 'Demo Mode' : 'POST /analyze'})
          </span>
          <h2 id="qr-section-heading" className="mt-0.5 text-base font-bold text-white sm:text-lg">
            QR Code Scan &amp; Analysis
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Upload a QR image or use the live webcam scanner to submit the QR image file to{' '}
            <span className="font-mono text-slate-300">/analyze</span>.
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
            badgeText="POST /analyze · Field: file"
            title="Upload QR Image"
            subtitle="Sends the original QR image file to FastAPI /analyze."
            file={qrFile}
            error={qrFileError}
            disabled={isLoading}
            onSelectFile={onSelectQrFile}
            onValidationError={onQrFileValidationError}
            onRemoveFile={onRemoveQrFile}
            footer={
              <div className="space-y-2.5">
                {localDecodedQrText && (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-[11px]">
                    <span className="text-slate-400">Local jsQR preview: </span>
                    <span className="font-mono break-all text-slate-200">{localDecodedQrText}</span>
                  </div>
                )}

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
                    {isLoading && qrState.mode === 'analyze' ? 'Analyzing QR Image...' : 'Analyze QR Image'}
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
                  {useMockData ? 'Demo Registry' : 'Separate from /analyze'}
                </span>
                <label
                  htmlFor={payloadInputId}
                  className="mt-0.5 block text-sm font-bold text-white"
                >
                  Manual Payload Lookup
                </label>
              </div>
              <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                Text Only
              </span>
            </div>

            <p className="mt-1 min-h-[2.25rem] text-xs leading-relaxed text-slate-400">
              {useMockData
                ? 'Demo mode supports MPI-DEMO-001 and MPI-DEMO-002 text lookup.'
                : 'Backend /analyze accepts QR image files only; text lookup queries /api/scan/qr if available.'}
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
                  placeholder="e.g. MPI-DEMO-001"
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
              <span>Lookup Payload</span>
            </button>
          </div>
        </div>
      </div>

      {showResult && qrState.status !== 'idle' && <div className="mt-4">{renderQrResult()}</div>}
    </section>
  );
}
