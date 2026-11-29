import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, CheckCircle2, RefreshCw } from 'lucide-react';
import { validateImageFile } from '../../utils/fileValidation';
import { captureVideoFrameFile, mapCameraError } from '../../utils/qrDecoder';
import { StateBanner } from '../common/StateBanner';

/**
 * Live Camera Capture Card embedded directly inside Motor Workspace -> Identify Motor.
 * Uses navigator.mediaDevices.getUserMedia with environment camera preference on mobile,
 * never captures automatically, stops all MediaStream tracks cleanly on Stop / Capture /
 * Reset / Unmount, and routes captured images through validateImageFile() and existing
 * motor/nameplate upload state.
 */
export function LivePhotoCaptureCard({
  disabled = false,
  resetToken = 0,
  onCapturedFile,
  onValidationError,
}) {
  const [targetType, setTargetType] = useState('motor'); // 'motor' | 'nameplate'
  const [cameraStatus, setCameraStatus] = useState('idle'); // 'idle' | 'starting' | 'active' | 'captured' | 'error'
  const [cameraError, setCameraError] = useState('');
  const [lastCapturedInfo, setLastCapturedInfo] = useState(null);
  const [isCapturing, setIsCapturing] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const startingRef = useRef(false);

  const stopCameraResources = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop failures
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    startingRef.current = false;
  }, []);

  const handleStopCamera = useCallback(() => {
    stopCameraResources();
    setIsCapturing(false);
    setCameraStatus('idle');
    setCameraError('');
  }, [stopCameraResources]);

  const handleStartCamera = useCallback(async () => {
    if (disabled || startingRef.current || streamRef.current) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraStatus('error');
      setCameraError(
        typeof window !== 'undefined' && window.isSecureContext === false
          ? mapCameraError(null, window)
          : 'Live camera capture is unavailable in this browser. Upload an image file below instead.',
      );
      return;
    }

    startingRef.current = true;
    setCameraError('');
    setLastCapturedInfo(null);
    setCameraStatus('starting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      if (!startingRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      startingRef.current = false;
      setCameraStatus('active');
    } catch (err) {
      startingRef.current = false;
      stopCameraResources();
      setCameraStatus('error');
      setCameraError(mapCameraError(err));
    }
  }, [disabled, stopCameraResources]);

  const handleCapturePhoto = useCallback(async () => {
    if (cameraStatus !== 'active' || isCapturing || !videoRef.current) return;

    setIsCapturing(true);
    setCameraError('');
    try {
      const filename = targetType === 'motor' ? 'camera-motor-photo.png' : 'camera-nameplate-photo.png';
      const capturedFile = await captureVideoFrameFile(videoRef.current, filename);
      stopCameraResources();

      if (!capturedFile) {
        setCameraStatus('error');
        setCameraError(
          'Could not capture a non-blank image from the video stream. Retry or upload an image file below.',
        );
        return;
      }

      const check = validateImageFile(capturedFile);
      if (!check.valid) {
        setCameraStatus('error');
        setCameraError(check.error);
        onValidationError?.(targetType, check.error);
        return;
      }

      setLastCapturedInfo({ target: targetType, name: capturedFile.name });
      setCameraStatus('captured');
      onCapturedFile?.(targetType, capturedFile);
    } catch (err) {
      stopCameraResources();
      setCameraStatus('error');
      setCameraError(err instanceof Error ? err.message : 'Camera capture failed.');
    } finally {
      setIsCapturing(false);
    }
  }, [cameraStatus, isCapturing, targetType, stopCameraResources, onCapturedFile, onValidationError]);

  useEffect(() => {
    if (cameraStatus !== 'active' || !streamRef.current) return undefined;

    let cancelled = false;
    const videoEl = videoRef.current;
    if (!videoEl) return undefined;

    videoEl.srcObject = streamRef.current;
    videoEl.play().catch((playErr) => {
      if (cancelled) return;
      stopCameraResources();
      setCameraStatus('error');
      setCameraError(mapCameraError(playErr));
    });

    return () => {
      cancelled = true;
    };
  }, [cameraStatus, stopCameraResources]);

  useEffect(() => {
    if (resetToken > 0) {
      stopCameraResources();
      setIsCapturing(false);
      setCameraStatus('idle');
      setCameraError('');
      setLastCapturedInfo(null);
    }
  }, [resetToken, stopCameraResources]);

  useEffect(() => {
    return () => {
      stopCameraResources();
    };
  }, [stopCameraResources]);

  const isCameraActive = cameraStatus === 'starting' || cameraStatus === 'active';

  return (
    <div
      data-testid="live-photo-capture-card"
      className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-orange-400 uppercase">
              Live Camera Capture
            </span>
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {isCameraActive ? 'Camera Running' : 'Upload Optional'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Camera capture target"
              className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px] font-semibold"
            >
              <button
                type="button"
                disabled={disabled || isCapturing}
                onClick={() => setTargetType('motor')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  targetType === 'motor'
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Motor Photo
              </button>
              <button
                type="button"
                disabled={disabled || isCapturing}
                onClick={() => setTargetType('nameplate')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  targetType === 'nameplate'
                    ? 'bg-orange-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Nameplate Photo
              </button>
            </div>

            {!isCameraActive ? (
              <button
                type="button"
                onClick={handleStartCamera}
                disabled={disabled}
                className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Start Camera</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopCamera}
                disabled={isCapturing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-50"
              >
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop Camera</span>
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Select target slot, click <strong className="text-slate-200">Start Camera</strong>, then click{' '}
          <strong className="text-slate-200">Capture Photo</strong> — or use drag-and-drop / file upload below.
        </p>
      </div>

      {cameraStatus === 'starting' && (
        <div className="mt-3">
          <StateBanner
            variant="loading"
            title="Starting Live Camera..."
            message="Waiting for camera permission and video stream initialization."
          />
        </div>
      )}

      {cameraStatus === 'active' && (
        <div className="mt-3 space-y-3">
          <div className="relative mx-auto aspect-video w-full max-w-md overflow-hidden rounded-xl border border-slate-700 bg-black">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full object-contain"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2">
            <span className="text-xs text-slate-300">
              Capturing into:{' '}
              <strong className="font-mono text-orange-300">
                {targetType === 'motor' ? 'Motor Photograph' : 'Nameplate Photograph'}
              </strong>
            </span>
            <button
              type="button"
              onClick={handleCapturePhoto}
              disabled={isCapturing || disabled}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isCapturing ? 'Capturing...' : 'Capture Photo'}</span>
            </button>
          </div>
        </div>
      )}

      {cameraStatus === 'captured' && lastCapturedInfo && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>
              Captured photo into{' '}
              <strong className="text-white">
                {lastCapturedInfo.target === 'motor' ? 'Motor Photograph' : 'Nameplate Photograph'}
              </strong>{' '}
              — camera stopped.
            </span>
          </div>
        </div>
      )}

      {cameraStatus === 'error' && cameraError && (
        <div className="mt-3">
          <StateBanner
            variant="error"
            title="Live Camera Unavailable"
            message={cameraError}
            action={
              <button
                type="button"
                onClick={handleStartCamera}
                disabled={disabled}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Retry Camera</span>
              </button>
            }
          />
        </div>
      )}
    </div>
  );
}
