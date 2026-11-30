/**
 * Centralized HTTP client for the Python FastAPI backend.
 * Reads configuration from Vite env variables and normalizes network,
 * timeout, HTTP, empty-body, and invalid-JSON errors without leaking
 * backend internals.
 */

const DEFAULT_TIMEOUT_MS = 15000;

export function getApiConfig() {
  const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  const baseUrl = String(env.VITE_API_BASE_URL || 'http://localhost:8000').trim().replace(/\/+$/, '');
  const useMockData = String(env.VITE_USE_MOCK_DATA || 'false').trim().toLowerCase() === 'true';
  // GET /health is a confirmed backend contract, so use it by default.
  // The env variable remains available as an explicit override.
  const healthCheckPath = String(env.VITE_API_HEALTH_PATH || '/health').trim();
  return { baseUrl, useMockData, healthCheckPath };
}

export class ApiError extends Error {
  constructor(message, { code = 'API_ERROR', status = null, details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function buildRequestHeaders(headers, body, isFormData) {
  const cleaned = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (isFormData && key.toLowerCase() === 'content-type') continue;
    cleaned[key] = value;
  }

  const hasCustomContentType = Object.keys(cleaned).some((k) => k.toLowerCase() === 'content-type');
  if (!isFormData && body !== null && body !== undefined && !hasCustomContentType) {
    cleaned['Content-Type'] = 'application/json';
  }
  return cleaned;
}

export async function apiRequest(path, { method = 'POST', body = null, timeoutMs = DEFAULT_TIMEOUT_MS, headers = {} } = {}) {
  const { baseUrl } = getApiConfig();
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const requestHeaders = buildRequestHeaders(headers, body, isFormData);
  const serializedBody =
    body === null || body === undefined ? undefined : isFormData ? body : JSON.stringify(body);

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: serializedBody,
      signal: controller.signal,
    });

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const isJsonContent = contentType.includes('application/json');
    const rawText = response.status === 204 ? '' : await response.text().catch(() => '');
    const isEmptyBody = rawText.trim().length === 0;

    let data = null;
    if (!isEmptyBody) {
      if (isJsonContent) {
        try {
          data = JSON.parse(rawText);
        } catch {
          throw new ApiError('Backend returned malformed JSON.', {
            code: 'INVALID_JSON',
            status: response.status,
          });
        }
      } else {
        data = rawText;
      }
    }

    if (!response.ok) {
      let detailMessage = null;
      if (data && typeof data === 'object') {
        if (typeof data.detail === 'string') {
          detailMessage = data.detail;
        } else if (Array.isArray(data.detail) && data.detail.length > 0) {
          detailMessage = data.detail
            .map((item) => (typeof item === 'string' ? item : item?.msg || JSON.stringify(item)))
            .join('; ');
        } else if (data.error && typeof data.error === 'object' && typeof data.error.message === 'string') {
          detailMessage = data.error.message;
        } else if (typeof data.message === 'string') {
          detailMessage = data.message;
        }
      }
      const serverMessage =
        detailMessage || `Backend request failed with status ${response.status}.`;
      throw new ApiError(serverMessage, {
        code: response.status >= 500 ? 'SERVER_ERROR' : 'HTTP_ERROR',
        status: response.status,
        details: data,
      });
    }

    if (isEmptyBody) {
      throw new ApiError('Backend returned an empty response body.', {
        code: 'EMPTY_RESPONSE',
        status: response.status,
      });
    }

    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err && err.name === 'AbortError') {
      throw new ApiError('Backend request timed out. Check if the FastAPI server is running.', {
        code: 'TIMEOUT',
      });
    }
    throw new ApiError('Unable to reach the FastAPI backend. Verify server status and VITE_API_BASE_URL.', {
      code: 'NETWORK_UNAVAILABLE',
    });
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * Performs a connectivity check against the confirmed GET /health endpoint.
 * VITE_API_HEALTH_PATH can override the path when needed.
 */
export async function checkApiAvailability() {
  const { healthCheckPath } = getApiConfig();
  if (!healthCheckPath) {
    throw new ApiError(
      'Connectivity check is disabled because VITE_API_HEALTH_PATH is empty.',
      { code: 'HEALTH_ENDPOINT_UNCONFIGURED' },
    );
  }
  return apiRequest(healthCheckPath, { method: 'GET', timeoutMs: 5000 });
}
