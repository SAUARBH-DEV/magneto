import { Camera, FileText, RotateCcw } from 'lucide-react';
import { PROVENANCE } from '../../constants/provenance';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { StateBanner } from '../common/StateBanner';

function renderFieldValue(fieldObj) {
  if (!fieldObj || typeof fieldObj !== 'object') {
    return { text: 'Unknown', provenance: PROVENANCE.UNKNOWN };
  }
  const hasVal = fieldObj.value !== null && fieldObj.value !== undefined && String(fieldObj.value).trim() !== '';
  return {
    text: hasVal ? String(fieldObj.value) : 'Unknown',
    provenance: fieldObj.provenance || PROVENANCE.UNKNOWN,
  };
}

/**
 * Presents independent results from Motor Image Identification and Nameplate OCR.
 * Displays only backend/mock-returned fields; never invents missing specifications.
 */
export function IdentificationResults({
  motorIdState,
  ocrState,
  onRetryMotorId,
  onRetryOcr,
  onResetAll,
}) {
  const hasAnyActivity = motorIdState.status !== 'idle' || ocrState.status !== 'idle';

  if (!hasAnyActivity) {
    return (
      <StateBanner
        variant="empty"
        title="No motor identification run yet"
        message="Upload a motor photograph, a nameplate photograph, or both, then click Identify Motor."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-xs font-semibold tracking-wider text-slate-400 uppercase">
          Identification Results
        </h3>
        <button
          type="button"
          onClick={onResetAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Identification</span>
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Visual Motor Identification Panel */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-orange-400" aria-hidden="true" />
              <h4 className="text-sm font-bold text-white">Motor Image Identification</h4>
            </div>
            {motorIdState.data?.isMock && (
              <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-300">
                DEMO
              </span>
            )}
          </div>

          <div className="mt-3">
            {motorIdState.status === 'idle' && (
              <StateBanner
                variant="empty"
                title="Motor photograph not submitted"
                message="Upload a motor photograph for visual classification."
              />
            )}

            {motorIdState.status === 'loading' && (
              <StateBanner
                variant="loading"
                title="Analyzing motor photograph..."
                message="Sending motor photograph to visual identification endpoint."
              />
            )}

            {motorIdState.status === 'unavailable' && (
              <StateBanner
                variant="unavailable"
                title="Visual Identification API Unavailable"
                message={motorIdState.error}
                action={
                  onRetryMotorId && (
                    <button
                      type="button"
                      onClick={onRetryMotorId}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
                    >
                      Retry
                    </button>
                  )
                }
              />
            )}

            {motorIdState.status === 'error' && (
              <StateBanner
                variant="error"
                title="Motor Identification Error"
                message={motorIdState.error}
                action={
                  onRetryMotorId && (
                    <button
                      type="button"
                      onClick={onRetryMotorId}
                      className="rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                    >
                      Retry
                    </button>
                  )
                }
              />
            )}

            {motorIdState.status === 'success' && motorIdState.data && (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-400">
                    STATUS: {motorIdState.data.status || 'UNKNOWN'}
                  </span>
                  <ProvenanceBadge status={motorIdState.data.provenance || PROVENANCE.UNKNOWN} />
                </div>

                {motorIdState.data.status === 'UNKNOWN' || motorIdState.data.status === 'FAILED' ? (
                  <StateBanner
                    variant="empty"
                    title="Motor Type Unknown"
                    message={
                      motorIdState.data.message ||
                      'Backend could not identify the motor type from this photograph.'
                    }
                  />
                ) : (
                  <div className="space-y-2">
                    {motorIdState.data.motorType && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
                        <span className="text-slate-400">Identified Motor Type</span>
                        <span className="font-semibold text-white">{motorIdState.data.motorType}</span>
                      </div>
                    )}
                    {typeof motorIdState.data.confidence === 'number' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
                        <span className="text-slate-400">Model Confidence</span>
                        <span className="font-mono font-semibold text-white">
                          {Math.round(motorIdState.data.confidence * 100)}%
                        </span>
                      </div>
                    )}
                    {motorIdState.data.message && (
                      <p className="text-slate-400">{motorIdState.data.message}</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Nameplate OCR Panel */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-orange-400" aria-hidden="true" />
              <h4 className="text-sm font-bold text-white">Nameplate OCR Extraction</h4>
            </div>
            {ocrState.data?.isMock && (
              <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-300">
                DEMO
              </span>
            )}
          </div>

          <div className="mt-3">
            {ocrState.status === 'idle' && (
              <StateBanner
                variant="empty"
                title="Nameplate photograph not submitted"
                message="Upload a nameplate photograph for OCR extraction."
              />
            )}

            {ocrState.status === 'loading' && (
              <StateBanner
                variant="loading"
                title="Extracting nameplate text..."
                message="Sending nameplate photograph to OCR endpoint."
              />
            )}

            {ocrState.status === 'unavailable' && (
              <StateBanner
                variant="unavailable"
                title="OCR API Unavailable"
                message={ocrState.error}
                action={
                  onRetryOcr && (
                    <button
                      type="button"
                      onClick={onRetryOcr}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
                    >
                      Retry
                    </button>
                  )
                }
              />
            )}

            {ocrState.status === 'error' && (
              <StateBanner
                variant="error"
                title="Nameplate OCR Error"
                message={ocrState.error}
                action={
                  onRetryOcr && (
                    <button
                      type="button"
                      onClick={onRetryOcr}
                      className="rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                    >
                      Retry
                    </button>
                  )
                }
              />
            )}

            {ocrState.status === 'success' && ocrState.data && (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-400">
                    STATUS: {ocrState.data.status || 'UNKNOWN'}
                  </span>
                  <ProvenanceBadge status={ocrState.data.provenance || PROVENANCE.UNKNOWN} />
                </div>

                {ocrState.data.status === 'FAILED' || ocrState.data.status === 'UNKNOWN' ? (
                  <StateBanner
                    variant="error"
                    title="OCR Extraction Failed"
                    message={
                      ocrState.data.message ||
                      'Nameplate text could not be extracted from the supplied photograph.'
                    }
                  />
                ) : (
                  <div className="space-y-2">
                    {ocrState.data.rawText && (
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
                        <div className="font-mono text-[10px] font-semibold text-slate-400 uppercase">
                          Raw Extracted Text
                        </div>
                        <div className="mt-1 whitespace-pre-wrap font-mono text-xs text-white">
                          {Array.isArray(ocrState.data.rawText)
                            ? ocrState.data.rawText.join('\n')
                            : ocrState.data.rawText}
                        </div>
                      </div>
                    )}

                    {typeof ocrState.data.confidence === 'number' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
                        <span className="text-slate-400">OCR Confidence</span>
                        <span className="font-mono font-semibold text-white">
                          {Math.round(ocrState.data.confidence * 100)}%
                        </span>
                      </div>
                    )}

                    {ocrState.data.extractedFields &&
                      typeof ocrState.data.extractedFields === 'object' && (
                        <div className="space-y-1.5">
                          {Object.entries(ocrState.data.extractedFields).map(([key, valObj]) => {
                            const formatted = renderFieldValue(valObj);
                            return (
                              <div
                                key={key}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2"
                              >
                                <span className="capitalize text-slate-400">
                                  {key.replace(/([A-Z])/g, ' $1')}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-semibold text-white">
                                    {formatted.text}
                                  </span>
                                  <ProvenanceBadge status={formatted.provenance} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
