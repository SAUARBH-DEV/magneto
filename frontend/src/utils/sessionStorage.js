import { PROVENANCE } from '../constants/provenance';

const STORAGE_KEY = 'magneto-demo-session-v1';
const STORAGE_VERSION = 1;

export function createEmptySessionState() {
  return {
    sessionRecords: [],
    lastSuccessfulMotor: null,
    nextIdentifyCounter: 1,
    nextQrCounter: 1,
  };
}

function getStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function cleanString(value, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function normalizeCounter(value, records, prefixes, fallback = 1) {
  let derived = 0;
  for (const record of records) {
    for (const prefix of prefixes) {
      const marker = `${prefix}-`;
      if (record.sessionKey.startsWith(marker)) {
        const parsed = Number(record.sessionKey.slice(marker.length));
        if (Number.isInteger(parsed) && parsed > 0) derived = Math.max(derived, parsed);
      }
    }
  }
  const stored = Number(value);
  const safeStored = Number.isInteger(stored) && stored > 0 ? stored : fallback;
  return Math.max(fallback, safeStored, derived + 1);
}

function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const sessionKey = cleanString(raw.sessionKey);
  if (!sessionKey) return null;

  return {
    id: cleanString(raw.id, sessionKey),
    sessionKey,
    timestamp: cleanString(raw.timestamp),
    action: cleanString(raw.action, 'Motor Activity'),
    subject: cleanString(raw.subject, 'Unnamed Motor'),
    provenance: cleanString(raw.provenance, PROVENANCE.UNKNOWN),
    isDemo: Boolean(raw.isDemo),
    countedScanned: Boolean(raw.countedScanned),
    countedIdentified: Boolean(raw.countedIdentified),
    countedPassportAvailable: Boolean(raw.countedPassportAvailable),
    countedPending: Boolean(raw.countedPending),
    pathway: typeof raw.pathway === 'string' && raw.pathway ? raw.pathway : null,
  };
}

function normalizeLastMotor(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const motorId = cleanString(raw.motorId);
  if (!motorId) return null;

  return {
    motorId,
    source: cleanString(raw.source, 'Motor Activity'),
    timestamp: cleanString(raw.timestamp),
    provenance: cleanString(raw.provenance, PROVENANCE.UNKNOWN),
    isDemo: Boolean(raw.isDemo),
    pathway: typeof raw.pathway === 'string' && raw.pathway ? raw.pathway : null,
  };
}

/**
 * Reads the prototype session snapshot. Missing, malformed, or old-version data
 * returns a clean state instead of throwing, so a corrupted localStorage value
 * never breaks the dashboard.
 */
export function loadSessionState() {
  const empty = createEmptySessionState();
  const storage = getStorage();
  if (!storage) return empty;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== STORAGE_VERSION) return empty;

    const seen = new Set();
    const sessionRecords = [];
    for (const item of Array.isArray(parsed.sessionRecords) ? parsed.sessionRecords : []) {
      const record = normalizeRecord(item);
      if (!record || seen.has(record.sessionKey)) continue;
      seen.add(record.sessionKey);
      sessionRecords.push(record);
    }

    return {
      sessionRecords,
      lastSuccessfulMotor: normalizeLastMotor(parsed.lastSuccessfulMotor),
      nextIdentifyCounter: normalizeCounter(parsed.nextIdentifyCounter, sessionRecords, ['identify']),
      nextQrCounter: normalizeCounter(parsed.nextQrCounter, sessionRecords, ['qr', 'analyze']),
    };
  } catch {
    return empty;
  }
}

/**
 * Stores only real session actions produced by the app. No success is inferred
 * here; callers pass the records they already created.
 */
export function saveSessionState({ sessionRecords, lastSuccessfulMotor, nextIdentifyCounter, nextQrCounter }) {
  const storage = getStorage();
  if (!storage) return;

  try {
    const seen = new Set();
    const cleanRecords = [];
    for (const item of Array.isArray(sessionRecords) ? sessionRecords : []) {
      const record = normalizeRecord(item);
      if (!record || seen.has(record.sessionKey)) continue;
      seen.add(record.sessionKey);
      cleanRecords.push(record);
    }

    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        sessionRecords: cleanRecords,
        lastSuccessfulMotor: normalizeLastMotor(lastSuccessfulMotor),
        nextIdentifyCounter: normalizeCounter(nextIdentifyCounter, cleanRecords, ['identify']),
        nextQrCounter: normalizeCounter(nextQrCounter, cleanRecords, ['qr', 'analyze']),
      }),
    );
  } catch {
    // Prototype storage is best-effort; the UI still works without persistence.
  }
}

export function clearSessionState() {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures; in-memory reset still applies.
  }
}
