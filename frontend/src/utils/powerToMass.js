/**
 * Pure numeric extraction, validation, and unit conversion helpers for
 * Manual Specific Power / Power-to-Mass Screening (local fallback only).
 * Never infers motor type, magnet presence, or rare-earth composition.
 */

export function extractNumericInput(raw) {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase();
  if (upper === 'UNKNOWN' || upper === 'UNVERIFIED' || upper === 'NOT_APPLICABLE') return '';
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? String(parsed) : '';
}

export function validatePowerMassInputs(powerStr, massStr) {
  const pTrim = String(powerStr ?? '').trim();
  const mTrim = String(massStr ?? '').trim();

  if (!pTrim && !mTrim) {
    return {
      valid: false,
      error: 'Enter Rated Power (kW) and Motor Mass (kg) to calculate specific power / power-to-mass ratio.',
    };
  }
  if (!pTrim) {
    return { valid: false, error: 'Rated Power (kW) is required.' };
  }
  if (!mTrim) {
    return { valid: false, error: 'Motor Mass (kg) is required.' };
  }

  const power = Number(pTrim);
  const mass = Number(mTrim);

  if (!Number.isFinite(power) || power <= 0) {
    return { valid: false, error: 'Rated Power (kW) must be a valid number greater than zero.' };
  }
  if (!Number.isFinite(mass) || mass <= 0) {
    return { valid: false, error: 'Motor Mass (kg) must be a valid number greater than zero.' };
  }

  return { valid: true, power, mass, error: '' };
}

export function computePowerToMassRatio(powerKw, massKg) {
  if (!Number.isFinite(powerKw) || !Number.isFinite(massKg) || massKg <= 0) {
    return null;
  }
  return Number(((powerKw * 1000) / massKg).toFixed(1));
}
