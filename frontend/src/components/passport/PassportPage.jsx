import { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileWarning,
  Magnet,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  Zap,
} from 'lucide-react';
import { PROVENANCE, PROVENANCE_META } from '../../constants/provenance';
import { normalizePassportForDisplay } from '../../utils/analyzeNormalizer';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import { StateBanner } from '../common/StateBanner';
import {
  PassportFieldRow,
  PassportSectionCard,
  resolvePassportField,
} from './PassportSectionCard';

function CollapsibleSection({ title, kicker, icon, badge = null, defaultOpen = true, embedded = false, children }) {
  const [open, setOpen] = useState(defaultOpen);

  if (!embedded) {
    return (
      <PassportSectionCard title={title} kicker={kicker} icon={icon} badge={badge}>
        {children}
      </PassportSectionCard>
    );
  }

  return (
    <PassportSectionCard
      title={title}
      kicker={kicker}
      icon={icon}
      badge={
        <div className="flex items-center gap-2">
          {badge}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-slate-500 hover:text-white"
          >
            <span>{open ? 'Collapse' : 'Expand'}</span>
            {open ? (
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>
      }
    >
      {open ? children : <p className="text-xs text-slate-400">Section collapsed. Click Expand to view details.</p>}
    </PassportSectionCard>
  );
}

/**
 * Digital Material Passport view supporting:
 *   - Real FastAPI `/analyze` `passport` object (snake_case fields + `field_provenance`)
 *   - Isolated mock fixtures
 *   - Partial OCR / Image identification fallback
 */
export function PassportPage({
  passport,
  qrState,
  motorIdState,
  ocrState,
  onNavigate,
  embedded = false,
}) {
  const isLoading =
    qrState?.status === 'loading' ||
    motorIdState?.status === 'loading' ||
    ocrState?.status === 'loading';

  const hasIdentificationFallback =
    (motorIdState?.status === 'success' && motorIdState?.data?.status === 'IDENTIFIED') ||
    (ocrState?.status === 'success' && ocrState?.data?.status === 'EXTRACTED');

  if (!passport && !hasIdentificationFallback) {
    if (isLoading) {
      return (
        <StateBanner
          variant="loading"
          title="Loading Digital Material Passport..."
          message="Waiting for /analyze or identification results."
        />
      );
    }

    if (qrState?.status === 'unavailable') {
      return (
        <StateBanner
          variant="unavailable"
          title="Backend /analyze Service Unavailable"
          message={qrState.error}
          action={
            !embedded && onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('identify')}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
              >
                Back to Workspace
              </button>
            ) : null
          }
        />
      );
    }

    if (qrState?.status === 'error') {
      return (
        <StateBanner
          variant="error"
          title="Unable to Load Material Passport"
          message={qrState.error}
          action={
            !embedded && onNavigate ? (
              <button
                type="button"
                onClick={() => onNavigate('identify')}
                className="rounded-lg border border-rose-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                Return to Workspace
              </button>
            ) : null
          }
        />
      );
    }

    if (qrState?.status === 'success') {
      return (
        <div
          data-testid="passport-results-panel"
          className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
                Digital Material Passport
              </span>
              <h2 className="mt-0.5 text-lg font-bold text-white">No Matching Passport Found</h2>
            </div>
            {qrState.data?.qrPayload && (
              <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-[11px] text-slate-300">
                Payload: {qrState.data.qrPayload}
              </span>
            )}
          </div>
          <div className="mt-4">
            <StateBanner
              variant="empty"
              title="No matching passport record returned"
              message={
                qrState.data?.message ||
                'QR analysis completed, but no matching Digital Material Passport record was returned for this QR code.'
              }
            />
          </div>
        </div>
      );
    }

    return (
      <div
        data-testid="passport-results-panel"
        className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
              Digital Material Passport
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-white">No Passport Loaded</h2>
          </div>
          {!embedded && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('identify')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Go to Motor Workspace</span>
            </button>
          )}
        </div>

        <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-4 py-10 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-orange-400">
            <QrCode className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-medium text-slate-200">
            Scan a motor QR code to retrieve its material passport.
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-400">
            Upload a QR image or use the live webcam scanner to submit to <span className="font-mono">/analyze</span>,
            and the complete passport will appear here immediately.
          </p>
        </div>
      </div>
    );
  }

  const normalized = normalizePassportForDisplay(passport);
  const ocrFields = ocrState?.data?.status === 'EXTRACTED' ? ocrState.data.extractedFields || {} : {};

  const isDemoRecord = Boolean(
    normalized?.isDemo || motorIdState?.data?.isMock || ocrState?.data?.isMock,
  );
  const isVerifiedRecord = Boolean(normalized?.isVerified && !isDemoRecord);
  const displayVerificationStatus = isDemoRecord
    ? PROVENANCE.UNVERIFIED
    : normalized?.verificationStatus || PROVENANCE.UNKNOWN;

  const hasIdFallbackEvidence = Boolean(motorIdState?.data?.motorType || ocrState?.data?.status === 'EXTRACTED');
  const idSec = normalized?.identification || {
    motorId: null,
    manufacturer: ocrFields.manufacturer || null,
    model: ocrFields.model || null,
    motorType: motorIdState?.data?.motorType
      ? { value: motorIdState.data.motorType, provenance: motorIdState.data.provenance || PROVENANCE.UNKNOWN }
      : null,
    manufacturingYear: null,
    serialNumber: null,
    identificationMethod: hasIdFallbackEvidence
      ? { value: 'Image / OCR Identification', provenance: PROVENANCE.ESTIMATED }
      : null,
  };
  const specSec = normalized?.specifications || {
    ratedPower: ocrFields.ratedPower || null,
    voltage: ocrFields.voltage || null,
    current: ocrFields.current || null,
    speed: ocrFields.speed || null,
    frequency: null,
    motorMass: null,
    powerDensity: null,
  };
  const magSec = normalized?.magnet || {};
  const traceSec = normalized?.traceability || {};
  const verSec = normalized?.verification || {};
  const disSec = normalized?.disassembly || { documentation: null, steps: [], recyclingRecommendation: null, statusLabel: 'MISSING' };

  const provenanceInventory = new Set();
  const track = (f) => {
    provenanceInventory.add(resolvePassportField(f).provenance);
  };
  [
    idSec.motorId,
    idSec.manufacturer,
    idSec.model,
    idSec.motorType,
    idSec.manufacturingYear,
    idSec.serialNumber,
    idSec.identificationMethod,
    specSec.ratedPower,
    specSec.voltage,
    specSec.current,
    specSec.speed,
    specSec.frequency,
    specSec.motorMass,
    specSec.powerDensity,
    magSec.permanentMagnetPresent,
    magSec.magnetType,
    magSec.magnetComposition,
    magSec.magnetGrade,
    magSec.magnetMass,
    magSec.numberOfMagnets,
    magSec.magnetLocation,
    magSec.magnetCoating,
    verSec.compositionVerificationStatus,
  ].forEach(track);

  const motorIdDisplay = resolvePassportField(idSec.motorId);
  const firstProvNote =
    traceSec.rawFieldProvenance && Object.values(traceSec.rawFieldProvenance)[0]?.notes
      ? Object.values(traceSec.rawFieldProvenance)[0].notes
      : traceSec.provenanceNote;

  return (
    <div data-testid="passport-results-panel" className="space-y-4">
      {isDemoRecord && (
        <StateBanner
          variant="demo"
          title="DEMO RECORD — Not Independently Verified"
          message="Synthetic demo values; not actual manufacturer, OCR, or laboratory evidence. Composition remains UNVERIFIED and QR lookup does not prove authenticity."
        />
      )}

      {/* Passport Header */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold tracking-wider text-orange-400 uppercase">
                Digital Material Passport
              </span>
              {isDemoRecord && (
                <span className="rounded border border-orange-500/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-orange-300">
                  DEMO RECORD
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  isVerifiedRecord
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                }`}
              >
                {isVerifiedRecord ? (
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isVerifiedRecord ? 'Verified Record' : 'Not Independently Verified'}</span>
              </span>
            </div>

            <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
              {passport
                ? `Passport ID: ${motorIdDisplay.isMissing ? 'Unknown' : motorIdDisplay.value}`
                : 'Unregistered Motor (Identification Only)'}
            </h2>

            <p className="text-xs text-slate-300">
              {resolvePassportField(idSec.manufacturer).value} · {resolvePassportField(idSec.model).value} ·{' '}
              {resolvePassportField(idSec.motorType).value}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-[10px] text-slate-300">
              {normalized?.passportStatusLabel || (passport ? 'Unknown' : 'IDENTIFICATION_ONLY')}
            </span>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate(embedded ? 'passport' : 'identify')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-slate-500 hover:bg-slate-800"
              >
                {!embedded && <ArrowLeft className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />}
                <span>{embedded ? 'Open Full Passport' : 'Back to Workspace'}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <div className={embedded ? 'space-y-3.5' : 'grid gap-5 lg:grid-cols-2'}>
        {/* A. Identification */}
        <CollapsibleSection kicker="Section A" title="Identification" icon={Cpu} embedded={embedded} defaultOpen>
          <div className={embedded ? 'grid gap-2 sm:grid-cols-2' : 'space-y-2'}>
            <PassportFieldRow label="Motor ID" field={idSec.motorId} mono compact={embedded} />
            <PassportFieldRow label="Manufacturer" field={idSec.manufacturer} compact={embedded} />
            <PassportFieldRow label="Model" field={idSec.model} mono compact={embedded} />
            <PassportFieldRow label="Motor Type" field={idSec.motorType} compact={embedded} />
            <PassportFieldRow label="Manufacturing Year" field={idSec.manufacturingYear} mono compact={embedded} />
            <PassportFieldRow label="Serial Number" field={idSec.serialNumber} mono compact={embedded} />
            <PassportFieldRow label="Identification Method" field={idSec.identificationMethod} mono compact={embedded} />
          </div>
        </CollapsibleSection>

        {/* B. Motor Specifications */}
        <CollapsibleSection
          kicker="Section B"
          title="Motor Specifications"
          icon={Zap}
          embedded={embedded}
          defaultOpen
        >
          <div className={embedded ? 'grid gap-2 sm:grid-cols-2' : 'space-y-2'}>
            <PassportFieldRow label="Rated Power" field={specSec.ratedPower} mono compact={embedded} />
            <PassportFieldRow label="Rated Voltage" field={specSec.voltage} mono compact={embedded} />
            <PassportFieldRow label="Rated Current" field={specSec.current} mono compact={embedded} />
            <PassportFieldRow label="Rated Speed" field={specSec.speed} mono compact={embedded} />
            <PassportFieldRow label="Frequency" field={specSec.frequency} mono compact={embedded} />
            <PassportFieldRow label="Motor Mass" field={specSec.motorMass} mono compact={embedded} />
            <PassportFieldRow label="Power Density" field={specSec.powerDensity} mono compact={embedded} />
          </div>
        </CollapsibleSection>

        {/* C. Magnet Information */}
        <CollapsibleSection
          kicker="Section C · Priority"
          title="Magnet Information"
          icon={Magnet}
          embedded={embedded}
          defaultOpen
        >
          <div className={embedded ? 'grid gap-2 sm:grid-cols-2' : 'space-y-2'}>
            <PassportFieldRow label="Permanent Magnet Present" field={magSec.permanentMagnetPresent} compact={embedded} />
            <PassportFieldRow label="Magnet Type" field={magSec.magnetType} compact={embedded} />
            <PassportFieldRow label="Magnet Composition" field={magSec.magnetComposition} mono compact={embedded} />
            <PassportFieldRow label="Magnet Grade" field={magSec.magnetGrade} mono compact={embedded} />
            <PassportFieldRow label="Magnet Mass" field={magSec.magnetMass} mono compact={embedded} />
            <PassportFieldRow label="Number of Magnets" field={magSec.numberOfMagnets} mono compact={embedded} />
            <PassportFieldRow label="Magnet Location" field={magSec.magnetLocation} compact={embedded} />
            <PassportFieldRow label="Magnet Coating" field={magSec.magnetCoating} compact={embedded} />
            {!resolvePassportField(magSec.magnetFixation).isMissing && (
              <PassportFieldRow label="Fixation" field={magSec.magnetFixation} compact={embedded} />
            )}
          </div>
        </CollapsibleSection>

        {/* D. Traceability and Provenance */}
        <CollapsibleSection
          kicker="Section D"
          title="Traceability and Provenance"
          icon={ShieldCheck}
          badge={<ProvenanceBadge status={displayVerificationStatus} />}
          embedded={embedded}
          defaultOpen
        >
          <div className="space-y-2.5 text-xs">
            <div className={embedded ? 'grid gap-2 sm:grid-cols-2' : 'space-y-2'}>
              <PassportFieldRow label="Data Source" field={traceSec.dataSource} mono compact={embedded} />
              <PassportFieldRow label="Passport Status" field={traceSec.passportStatus} compact={embedded} />
              {!resolvePassportField(traceSec.demoScenario).isMissing && (
                <PassportFieldRow label="Demo Scenario" field={traceSec.demoScenario} mono compact={embedded} />
              )}
              <PassportFieldRow label="Last Updated" field={traceSec.lastUpdated} mono compact={embedded} />
            </div>

            {firstProvNote && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-slate-300">
                <div className="font-mono text-[10px] font-semibold text-slate-500 uppercase">
                  Field Provenance Note
                </div>
                <p className="mt-1 leading-relaxed">{firstProvNote}</p>
              </div>
            )}

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="font-mono text-[10px] font-semibold text-slate-400 uppercase">
                Provenance States Present
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Object.keys(PROVENANCE_META).map((provKey) => {
                  const active = provenanceInventory.has(provKey);
                  return (
                    <div key={provKey} className={active ? 'opacity-100' : 'opacity-35'}>
                      <ProvenanceBadge status={provKey} />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </CollapsibleSection>
      </div>

      <div className={embedded ? 'grid gap-3.5 sm:grid-cols-2 sm:items-stretch' : 'space-y-5'}>
        {/* E. Verification Status */}
        <CollapsibleSection
          kicker="Section E"
          title="Verification Status"
          icon={ShieldAlert}
          badge={<ProvenanceBadge status={displayVerificationStatus} />}
          embedded={embedded}
          defaultOpen
        >
          <div className="space-y-2">
            <PassportFieldRow
              label="Composition Verification Status"
              field={verSec.compositionVerificationStatus || magSec.compositionVerificationStatus}
              mono
              compact={embedded}
            />
            <PassportFieldRow label="Screening Status" field={verSec.screeningStatus} mono compact={embedded} />
            <PassportFieldRow label="Cogging Observation" field={verSec.coggingObservation} mono compact={embedded} />
          </div>
        </CollapsibleSection>

        {/* F. Disassembly and Limitations */}
        <CollapsibleSection
          kicker="Section F"
          title="Disassembly and Limitations"
          icon={Wrench}
          badge={
            <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-200">
              {disSec.statusLabel}
            </span>
          }
          embedded={embedded}
          defaultOpen
        >
          <div className="space-y-3 text-xs">
            <PassportFieldRow label="Recycling Context" field={disSec.recyclingRecommendation} compact={embedded} />

            {disSec.steps.length > 0 ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold text-slate-400 uppercase">
                    Disassembly Information
                  </span>
                  <ProvenanceBadge
                    status={isDemoRecord ? PROVENANCE.UNVERIFIED : disSec.documentation?.provenance || PROVENANCE.UNKNOWN}
                  />
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed text-slate-200">
                  {disSec.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 p-3.5 text-amber-200">
                <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <div>
                  <div className="font-semibold">Missing Disassembly Information</div>
                  <p className="mt-0.5 leading-relaxed opacity-90">
                    No verified disassembly instructions were returned. Inspect safely before rotor extraction.
                  </p>
                </div>
              </div>
            )}

            <p className="rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-[11px] text-slate-400">
              Limitations: Screening indicators and QR records do not certify elemental composition. Confirm unverified or
              unknown values with laboratory analysis.
            </p>
          </div>
        </CollapsibleSection>
      </div>
    </div>
  );
}
