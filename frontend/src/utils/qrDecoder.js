import jsQR from 'jsqr';

const MAX_VIDEO_DECODE_DIMENSION = 1280;
const QUIET_ZONE_PX = 28;
const JSQR_OPTIONS = { inversionAttempts: 'attemptBoth' };

function createCanvas(width, height) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function extractValidPayload(result) {
  if (result && typeof result.data === 'string') {
    const trimmed = result.data.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

/**
 * Samples an RGBA buffer to confirm non-zero pixel length and detect all-black/empty frames.
 */
export function isBlankRgbaBuffer(data, width, height) {
  if (!data || !width || !height || data.length < width * height * 4) return true;
  const cols = 32;
  const rows = 32;
  const stepX = Math.max(1, Math.floor(width / cols));
  const stepY = Math.max(1, Math.floor(height / rows));
  for (let y = 0; y < height; y += stepY) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x += stepX) {
      const idx = (rowOffset + x) * 4;
      const a = data[idx + 3];
      if (a > 0 && (data[idx] > 6 || data[idx + 1] > 6 || data[idx + 2] > 6)) {
        return false;
      }
    }
  }
  return true;
}

function decodeImageData(imageData) {
  if (!imageData || !imageData.data || imageData.data.length !== imageData.width * imageData.height * 4) {
    return { payload: null, isBlankFrame: true };
  }
  if (isBlankRgbaBuffer(imageData.data, imageData.width, imageData.height)) {
    return { payload: null, isBlankFrame: true };
  }
  const result = jsQR(imageData.data, imageData.width, imageData.height, JSQR_OPTIONS);
  return { payload: extractValidPayload(result), isBlankFrame: false };
}

function drawWithWhiteBackground(source, targetW, targetH, margin = 0, { smooth = true } = {}) {
  const canvas = createCanvas(targetW + margin * 2, targetH + margin * 2);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(source, margin, margin, targetW, targetH);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Isolated client-side QR image decoder using jsQR.
 * Composites onto white, preserves transparency/quiet zones, and tries fallback scales.
 * Returns { decoded: true, payload } when found, or { decoded: false, payload: null }.
 */
export async function decodeQrFromImageFile(file) {
  if (!file) {
    return { decoded: false, payload: null, reason: 'No QR image file provided.' };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not load image for QR decoding.'));
      image.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      return { decoded: false, payload: null, reason: 'Image has invalid dimensions.' };
    }

    // Pass 1: native resolution on white background (prevents transparent PNG -> black)
    const nativeData = drawWithWhiteBackground(img, width, height, 0);
    if (!nativeData) {
      return { decoded: false, payload: null, reason: 'Canvas context unavailable in browser.' };
    }
    const pass1 = decodeImageData(nativeData);
    if (pass1.payload) {
      return { decoded: true, payload: pass1.payload, reason: '' };
    }

    // Pass 2: add white quiet-zone padding for edge-cropped QRs
    const paddedData = drawWithWhiteBackground(img, width, height, QUIET_ZONE_PX);
    if (paddedData) {
      const pass2 = decodeImageData(paddedData);
      if (pass2.payload) {
        return { decoded: true, payload: pass2.payload, reason: '' };
      }
    }

    // Pass 3: high-res photo downscale or tiny image pixelated upscale with quiet zone
    const maxDim = Math.max(width, height);
    if (maxDim > 1400) {
      const scale = 1000 / maxDim;
      const scaledData = drawWithWhiteBackground(
        img,
        Math.round(width * scale),
        Math.round(height * scale),
        QUIET_ZONE_PX,
      );
      const pass3 = scaledData ? decodeImageData(scaledData) : null;
      if (pass3?.payload) {
        return { decoded: true, payload: pass3.payload, reason: '' };
      }
    } else if (maxDim < 240) {
      const scaledData = drawWithWhiteBackground(img, width * 2, height * 2, QUIET_ZONE_PX, {
        smooth: false,
      });
      const pass3 = scaledData ? decodeImageData(scaledData) : null;
      if (pass3?.payload) {
        return { decoded: true, payload: pass3.payload, reason: '' };
      }
    }

    return {
      decoded: false,
      payload: null,
      reason: 'No QR code could be decoded locally from this image.',
    };
  } catch (err) {
    return {
      decoded: false,
      payload: null,
      reason: err instanceof Error ? err.message : 'Unable to decode QR image.',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Decodes a single live video frame using two passes:
 *   1) Full frame up to 1280px max dimension (avoids 640px blurring on 720p/1080p streams).
 *   2) Center region-of-interest crop at 1:1 native video pixels with white quiet-zone padding.
 * Returns rich diagnostics for development inspection. ``roiImageData`` holds
 * the exact white-padded crop that produced a center-ROI detection, so callers
 * can upload that QR-focused image instead of the unmodified camera frame.
 */
export function analyzeVideoFrame(videoEl, canvasEl, roiCanvasEl = null) {
  if (!videoEl || !canvasEl) {
    return {
      payload: null,
      roiImageData: null,
      ready: false,
      readyState: videoEl?.readyState ?? 0,
      videoWidth: 0,
      videoHeight: 0,
      isBlankFrame: true,
      pass: 'not_initialized',
    };
  }

  const readyState = Number(videoEl.readyState || 0);
  const srcW = Number(videoEl.videoWidth || 0);
  const srcH = Number(videoEl.videoHeight || 0);

  if (readyState < 2 || !srcW || !srcH) {
    return {
      payload: null,
      roiImageData: null,
      ready: false,
      readyState,
      videoWidth: srcW,
      videoHeight: srcH,
      isBlankFrame: true,
      pass: 'waiting_for_video_frames',
    };
  }

  const scale = Math.min(1, MAX_VIDEO_DECODE_DIMENSION / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  if (canvasEl.width !== targetW) canvasEl.width = targetW;
  if (canvasEl.height !== targetH) canvasEl.height = targetH;

  const ctx = canvasEl.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      payload: null,
      roiImageData: null,
      ready: false,
      readyState,
      videoWidth: srcW,
      videoHeight: srcH,
      isBlankFrame: true,
      pass: 'canvas_unavailable',
    };
  }

  ctx.drawImage(videoEl, 0, 0, targetW, targetH);
  const fullData = ctx.getImageData(0, 0, targetW, targetH);
  const fullPass = decodeImageData(fullData);

  if (fullPass.isBlankFrame) {
    return {
      payload: null,
      roiImageData: null,
      ready: true,
      readyState,
      videoWidth: srcW,
      videoHeight: srcH,
      isBlankFrame: true,
      pass: 'blank_frame',
    };
  }

  if (fullPass.payload) {
    return {
      payload: fullPass.payload,
      roiImageData: null,
      ready: true,
      readyState,
      videoWidth: srcW,
      videoHeight: srcH,
      isBlankFrame: false,
      pass: 'full_frame',
    };
  }

  // Pass 2: 1:1 native center ROI crop matching the scanning reticle with quiet-zone border
  const roiTargetCanvas = roiCanvasEl || createCanvas(1, 1);
  if (roiTargetCanvas) {
    const roiSize = Math.max(120, Math.round(Math.min(srcW, srcH) * 0.68));
    const sx = Math.max(0, Math.round((srcW - roiSize) / 2));
    const sy = Math.max(0, Math.round((srcH - roiSize) / 2));
    const sw = Math.min(roiSize, srcW - sx);
    const sh = Math.min(roiSize, srcH - sy);
    const paddedW = sw + QUIET_ZONE_PX * 2;
    const paddedH = sh + QUIET_ZONE_PX * 2;

    if (roiTargetCanvas.width !== paddedW) roiTargetCanvas.width = paddedW;
    if (roiTargetCanvas.height !== paddedH) roiTargetCanvas.height = paddedH;

    const roiCtx = roiTargetCanvas.getContext('2d', { willReadFrequently: true });
    if (roiCtx) {
      roiCtx.fillStyle = '#ffffff';
      roiCtx.fillRect(0, 0, paddedW, paddedH);
      roiCtx.drawImage(videoEl, sx, sy, sw, sh, QUIET_ZONE_PX, QUIET_ZONE_PX, sw, sh);
      const roiData = roiCtx.getImageData(0, 0, paddedW, paddedH);
      const roiPass = decodeImageData(roiData);
      if (roiPass.payload) {
        return {
          payload: roiPass.payload,
          roiImageData: roiData,
          ready: true,
          readyState,
          videoWidth: srcW,
          videoHeight: srcH,
          isBlankFrame: false,
          pass: 'center_roi',
        };
      }
    }
  }

  return {
    payload: null,
    roiImageData: null,
    ready: true,
    readyState,
    videoWidth: srcW,
    videoHeight: srcH,
    isBlankFrame: false,
    pass: 'scanned_no_match',
  };
}

/**
 * Convenience wrapper returning the trimmed non-empty QR payload or null.
 */
export function decodeQrFromVideoFrame(videoEl, canvasEl, roiCanvasEl = null) {
  return analyzeVideoFrame(videoEl, canvasEl, roiCanvasEl).payload;
}

/**
 * Captures the native full-resolution video frame onto a PNG File for POST /analyze.
 */
export function captureVideoFrameFile(videoEl, filename = 'webcam-qr-frame.png') {
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) {
    return Promise.resolve(null);
  }
  const canvas = createCanvas(videoEl.videoWidth, videoEl.videoHeight);
  if (!canvas) return Promise.resolve(null);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return Promise.resolve(null);

  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
  const frameData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (isBlankRgbaBuffer(frameData.data, frameData.width, frameData.height)) {
    return Promise.resolve(null);
  }
  return canvasToImageFile(canvas, filename);
}

/**
 * Converts the current offscreen canvas frame into a PNG File so webcam
 * detections can be submitted to POST /analyze under multipart field "file".
 */
export function canvasToImageFile(canvasEl, filename = 'webcam-qr-capture.png') {
  return new Promise((resolve) => {
    if (!canvasEl || typeof canvasEl.toBlob !== 'function') {
      resolve(null);
      return;
    }
    try {
      canvasEl.toBlob(
        (blob) => {
          if (!blob || blob.size === 0) {
            resolve(null);
            return;
          }
          if (typeof File === 'function') {
            resolve(new File([blob], filename, { type: blob.type || 'image/png' }));
          } else {
            blob.name = filename;
            resolve(blob);
          }
        },
        'image/png',
      );
    } catch {
      resolve(null);
    }
  });
}

/**
 * Wraps the exact ROI ImageData that produced a successful jsQR detection in a
 * PNG File. The crop already contains the white quiet-zone padding applied by
 * analyzeVideoFrame, so no decoding logic is changed here.
 */
export function imageDataToPngFile(imageData, filename = 'webcam-qr-roi.png') {
  if (
    !imageData ||
    !imageData.data ||
    !imageData.width ||
    !imageData.height ||
    imageData.data.length !== imageData.width * imageData.height * 4
  ) {
    return Promise.resolve(null);
  }

  const canvas = createCanvas(imageData.width, imageData.height);
  if (!canvas) return Promise.resolve(null);
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);

  ctx.putImageData(imageData, 0, 0);
  return canvasToImageFile(canvas, filename);
}

/**
 * Normalizes getUserMedia / environment errors into actionable operator messages.
 */
export function mapCameraError(err, context = typeof window !== 'undefined' ? window : null) {
  if (context && context.isSecureContext === false) {
    return 'Live camera access requires HTTPS or localhost. Open the app on localhost/HTTPS or use QR image upload.';
  }

  const name = err && err.name ? String(err.name) : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Allow camera access in your browser settings and click Retry, or upload a QR image below.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was detected on this device. Connect a webcam or upload a QR image below.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The camera is currently busy or locked by another application. Close other camera apps and click Retry.';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'Requested camera constraints are not supported on this device. Try Retry or upload a QR image below.';
  }
  if (name === 'SecurityError') {
    return 'Browser security settings blocked camera access. Use localhost or HTTPS.';
  }
  return (err && err.message) || 'Unable to start live camera QR scanner.';
}
