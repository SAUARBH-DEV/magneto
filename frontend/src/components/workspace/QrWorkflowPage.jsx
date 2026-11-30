import { DecisionPage } from '../decision/DecisionPage';
import { QrInputCard } from '../identify/QrInputCard';
import { PassportSummaryPanel } from '../passport/PassportSummaryPanel';
import { ScreeningPage } from '../screening/ScreeningPage';
import {
  WORKSPACE_LEFT_COL,
  WORKSPACE_RIGHT_COL,
  WORKSPACE_TWO_COL_GRID,
} from './WorkflowContextCards';

/**
 * Motor Workspace Subpage 1: QR Scanner & Passport Extraction
 *  - Left Column: QR inputs/controls -> Screening (controls + results)
 *  - Right Column: QR extraction states & Digital Material Passport -> Recycling Decision (controls + results)
 */
export function QrWorkflowPage({
  qrFile,
  qrFileError,
  localDecodedQrText,
  qrPayloadInput,
  qrValidationError,
  qrState,
  qrResetToken,
  motorIdState,
  ocrState,
  activePassport,
  activeScreening,
  activeDecision,
  activeRecommendations,
  recommendationState,
  onSelectQrFile,
  onQrFileError,
  onRemoveQrFile,
  onChangeQrPayload,
  onAnalyzeQrImage,
  onScanQrPayload,
  onLiveQrDetected,
  onResetQr,
  onOpenPassport,
  onOpenScreening,
  onOpenDecision,
}) {
  return (
    <div data-testid="workflow-page-qr" className={WORKSPACE_TWO_COL_GRID}>
      {/* LEFT COLUMN — Input & Actions */}
      <div data-testid="workspace-left-col" className={WORKSPACE_LEFT_COL}>
        <QrInputCard
          qrFile={qrFile}
          qrFileError={qrFileError}
          localDecodedQrText={localDecodedQrText}
          qrPayloadInput={qrPayloadInput}
          qrValidationError={qrValidationError}
          qrState={qrState}
          qrResetToken={qrResetToken}
          showResult={false}
          onSelectQrFile={onSelectQrFile}
          onQrFileValidationError={onQrFileError}
          onRemoveQrFile={onRemoveQrFile}
          onChangeQrPayload={onChangeQrPayload}
          onAnalyzeQrImage={onAnalyzeQrImage}
          onScanQrPayload={onScanQrPayload}
          onLiveQrDetected={onLiveQrDetected}
          onResetQr={onResetQr}
          onOpenPassport={onOpenPassport}
        />

        <ScreeningPage
          screening={activeScreening}
          passport={activePassport}
          decision={activeDecision}
          recommendations={activeRecommendations}
          recommendationState={recommendationState}
          qrState={qrState}
          onNavigate={onOpenScreening ? () => onOpenScreening() : undefined}
          embedded
        />
      </div>

      {/* RIGHT COLUMN — Output */}
      <div data-testid="workspace-right-col" className={WORKSPACE_RIGHT_COL}>
        <PassportSummaryPanel
          passport={activePassport}
          qrState={qrState}
          motorIdState={motorIdState}
          ocrState={ocrState}
          onOpenFullPassport={onOpenPassport}
        />

        <DecisionPage
          decision={activeDecision}
          passport={activePassport}
          screening={activeScreening}
          recommendations={activeRecommendations}
          recommendationState={recommendationState}
          qrState={qrState}
          onNavigate={onOpenDecision ? () => onOpenDecision() : undefined}
          embedded
        />
      </div>
    </div>
  );
}
