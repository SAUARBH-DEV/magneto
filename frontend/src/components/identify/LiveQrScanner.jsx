import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, CheckCircle2, RefreshCw } from 'lucide-react';
import {
  analyzeVideoFrame,
  captureVideoFrameFile,
  imageDataToPngFile,
  mapCameraError,
} from '../../utils/qrDecoder';
import { StateBanner } from '../common/StateBanner';

const SCAN_INTERVAL_MS = 160;

/**
 * Integrated Live Webcam QR Scanner using navigator.mediaDevices.getUserMedia and jsQR.
 * Uploads the QR-focused ROI image when detection came from the padded crop;
 * otherwise falls back to the native-resolution camera frame for POST /analyze.
 */
export function LiveQrScanner({ disabled = false, resetToken = 0, onDetectedPayload }) {
  const [cameraStatus, setCameraStatus] = useState('idle');
  const [cameraError, setCameraError] = useState('');
  const [lastDetectedText, setLastDetectedText] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const roiCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(0);
  const lastFrameScanRef = useRef(0);
  const framesProcessedRef = useRef(0);
  const startingRef = useRef(false);
  const detectedLockRef = useRef(false);
  const onDetectedRef = useRef(onDetectedPayload);

  onDetectedRef.current = onDetectedPayload;

  const stopCameraResources = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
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

  const handleStop = useCallback(() => {
    stopCameraResources();
    detectedLockRef.current = false;
    framesProcessedRef.current = 0;
    setCameraStatus('idle');
    setCameraError('');
  }, [stopCameraResources]);

  const handleStart = useCallback(async () => {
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
          : 'Live camera scanning is not supported by this browser. Please upload a QR image below.',
      );
      return;
    }

    startingRef.current = true;
    detectedLockRef.current = false;
    framesProcessedRef.current = 0;
    setCameraError('');
    setLastDetectedText('');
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
      setCameraStatus('scanning');
    } catch (err) {
      startingRef.current = false;
      stopCameraResources();
      setCameraStatus('error');
      setCameraError(mapCameraError(err));
    }
  }, [disabled, stopCameraResources]);

  useEffect(() => {
    if (cameraStatus !== 'scanning' || !streamRef.current) return undefined;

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

    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
    }
    if (!roiCanvasRef.current) {
      roiCanvasRef.current = document.createElement('canvas');
    }

    const scanLoop = async (timestamp) => {
      if (cancelled || detectedLockRef.current) return;

      if (timestamp - lastFrameScanRef.current >= SCAN_INTERVAL_MS) {
        lastFrameScanRef.current = timestamp;
        const frame = analyzeVideoFrame(videoRef.current, canvasRef.current, roiCanvasRef.current);

        if (frame.ready && !frame.isBlankFrame) {
          framesProcessedRef.current += 1;
        }

        if (frame.payload) {
          detectedLockRef.current = true;

          // Prefer the exact white-padded ROI that produced this detection.
          // Fall back to the original full frame when ROI data is unavailable
          // or cannot be encoded. No additional backend request is made here.
          let capturedFile = null;
          if (frame.roiImageData) {
            capturedFile = await imageDataToPngFile(
              frame.roiImageData,
              'webcam-qr-roi.png',
            );
          }
          if (!capturedFile) {
            capturedFile = await captureVideoFrameFile(
              videoRef.current,
              'webcam-qr-frame.png',
            );
          }
          stopCameraResources();

          // Abort if stopped, reset, or unmounted while the PNG was being encoded
          if (cancelled || !detectedLockRef.current) return;

          if (!capturedFile) {
            detectedLockRef.current = false;
            setCameraStatus('error');
            setCameraError(
              'QR code detected, but the image could not be captured. Please upload a QR image below.',
            );
            return;
          }

          setLastDetectedText(frame.payload);
          setCameraStatus('detected');
          onDetectedRef.current?.({ payload: frame.payload, file: capturedFile });
          return;
        }
      }

      rafRef.current = requestAnimationFrame(scanLoop);
    };

    rafRef.current = requestAnimationFrame(scanLoop);

    return () => {
      cancelled = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [cameraStatus, stopCameraResources]);

  useEffect(() => {
    if (resetToken > 0) {
      stopCameraResources();
      detectedLockRef.current = false;
      framesProcessedRef.current = 0;
      setCameraStatus('idle');
      setCameraError('');
      setLastDetectedText('');
    }
  }, [resetToken, stopCameraResources]);

  useEffect(() => {
    return () => {
      stopCameraResources();
    };
  }, [stopCameraResources]);

  const isCameraActive = cameraStatus === 'starting' || cameraStatus === 'scanning';

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[11px] font-semibold text-orange-400 uppercase">
            Live Webcam QR Scanner
          </span>
          <p className="mt-0.5 text-xs text-slate-400">
            Captures the detected QR image and stops the camera automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCameraActive ? (
            <button
              type="button"
              onClick={handleStart}
              disabled={disabled}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{cameraStatus === 'detected' ? 'Scan Another QR' : 'Start Scanner'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
            >
              <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stop Scanner</span>
            </button>
          )}
        </div>
      </div>

      {cameraStatus === 'starting' && (
        <div className="mt-3">
          <StateBanner
            variant="loading"
            title="Starting Camera..."
            message="Waiting for camera permission and video stream initialization."
          />
        </div>
      )}

      {cameraStatus === 'scanning' && (
        <div className="mt-3 space-y-2">
          <div className="relative mx-auto aspect-video w-full max-w-md overflow-hidden rounded-xl border border-slate-700 bg-black shadow-sm">
            <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-contain" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="relative h-36 w-36 rounded-lg border-2 border-orange-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] sm:h-40 sm:w-40">
                <div className="qr-scan-line absolute inset-x-2 top-2 h-0.5 rounded-full bg-orange-400/90" />
              </div>
            </div>
          </div>
          <p className="text-center font-mono text-[11px] font-medium text-slate-300">
            Position the QR code within the frame.
          </p>
        </div>
      )}

      {cameraStatus === 'detected' && lastDetectedText && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>QR code captured — camera stopped.</span>
          </div>
        </div>
      )}

      {cameraStatus === 'error' && cameraError && (
        <div className="mt-3">
          <StateBanner
            variant="error"
            title="Camera Unavailable"
            message={cameraError}
            action={
              <button
                type="button"
                onClick={handleStart}
                disabled={disabled}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Retry</span>
              </button>
            }
          />
        </div>
      )}
    </div>
  );
}
