import { PassportPage } from './PassportPage';

/**
 * Side-by-side Passport panel rendered inside MotorWorkspace.
 * Reuses PassportPage in embedded mode so full passport details (Motor ID,
 * Electrical & Physical, Permanent Magnet, Traceability, Disassembly) appear
 * immediately beside the QR scanner without navigating to another page.
 */
export function PassportSummaryPanel({
  passport,
  qrState,
  motorIdState,
  ocrState,
  onOpenFullPassport,
}) {
  return (
    <aside aria-label="Digital Material Passport Panel">
      <PassportPage
        passport={passport}
        qrState={qrState}
        motorIdState={motorIdState}
        ocrState={ocrState}
        onNavigate={onOpenFullPassport ? () => onOpenFullPassport() : undefined}
        embedded
      />
    </aside>
  );
}
