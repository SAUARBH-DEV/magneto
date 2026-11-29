import { useEffect, useId, useRef, useState } from 'react';
import { Camera, ImagePlus, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { formatFileSize, validateImageFile } from '../../utils/fileValidation';
import { StateBanner } from '../common/StateBanner';

/**
 * Reusable drag-and-drop & file-picker image upload card.
 * Optionally supports a secondary mobile camera capture input (`enableCameraCapture`)
 * routed through the exact same validation, callback, and preview pipeline.
 * Manages preview ObjectURLs cleanly with automatic revocation on change/unmount.
 */
export function ImageUploadCard({
  title,
  subtitle,
  badgeText,
  file,
  error,
  disabled = false,
  enableCameraCapture = false,
  onSelectFile,
  onValidationError,
  onRemoveFile,
  footer = null,
  accept = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
}) {
  const inputId = useId();
  const cameraInputId = useId();
  const inputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const handleCandidateFile = (candidate) => {
    if (!candidate || disabled) return;
    const check = validateImageFile(candidate);
    if (!check.valid) {
      onValidationError(check.error);
      return;
    }
    onSelectFile(candidate);
  };

  const handleFileChange = (event) => {
    const selected = event.target.files && event.target.files[0];
    if (selected) handleCandidateFile(selected);
    event.target.value = '';
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const dropped = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (dropped) handleCandidateFile(dropped);
  };

  return (
    <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            {badgeText && (
              <span className="font-mono text-[10px] font-semibold tracking-wider text-orange-400 uppercase">
                {badgeText}
              </span>
            )}
            <h3 className="mt-0.5 text-sm font-bold text-white">{title}</h3>
          </div>
          {file && (
            <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
              Ready
            </span>
          )}
        </div>

        {subtitle && <p className="mt-1 min-h-[2.25rem] text-xs leading-relaxed text-slate-400">{subtitle}</p>}

        <input
          id={inputId}
          ref={inputRef}
          type="file"
          accept={accept}
          disabled={disabled}
          onChange={handleFileChange}
          className="sr-only"
        />

        {enableCameraCapture && (
          <input
            id={cameraInputId}
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={disabled}
            onChange={handleFileChange}
            className="sr-only"
          />
        )}

        {!file ? (
          <div className="mt-3 space-y-2.5">
            <label
              htmlFor={inputId}
              onDragOver={(e) => {
                e.preventDefault();
                if (!disabled) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              tabIndex={disabled ? -1 : 0}
              onKeyDown={(e) => {
                if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              className={`flex h-40 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                isDragging
                  ? 'border-orange-500 bg-orange-500/10'
                  : 'border-slate-700 bg-slate-900/70 hover:border-slate-600 hover:bg-slate-900'
              } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-orange-400">
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
              </div>
              <span className="mt-2.5 text-xs font-semibold text-slate-200">
                Drop image here or <span className="text-orange-400 underline">browse file</span>
              </span>
              <span className="mt-1 font-mono text-[10px] text-slate-500">
                JPG, JPEG, PNG, WEBP · Max 10 MB
              </span>
            </label>

            {enableCameraCapture && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-orange-500/50 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                <span>Take Photo (Camera)</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={`${title} preview`}
                  className="h-32 w-full object-contain"
                />
              ) : (
                <div className="flex h-32 items-center justify-center text-xs text-slate-500">
                  <ImagePlus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Loading preview...
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs">
              <span className="max-w-[180px] truncate font-medium text-slate-200" title={file.name}>
                {file.name}
              </span>
              <span className="font-mono text-[11px] text-slate-400">{formatFileSize(file.size)}</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {enableCameraCapture && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-orange-500/50 hover:bg-slate-800 disabled:opacity-50"
                >
                  <Camera className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                  <span>Take Photo (Camera)</span>
                </button>
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Replace</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={onRemoveFile}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3">
            <StateBanner variant="error" title="Invalid Image File" message={error} />
          </div>
        )}
      </div>

      {footer && <div className="mt-4">{footer}</div>}
    </div>
  );
}
