import { getApiConfig } from '../../services/apiClient';
import { StateBanner } from '../common/StateBanner';
import { MotorWorkspace } from '../workspace/MotorWorkspace';

/**
 * Screen B: Focused Motor Identification & QR Workspace
 */
export function IdentifyPage(props) {
  const { baseUrl, useMockData } = getApiConfig();

  return (
    <div className="space-y-5">
      {useMockData && (
        <StateBanner
          variant="demo"
          title="Demo / Mock Mode Active"
          message={`Identification and QR lookups currently use isolated demo fixtures instead of ${baseUrl}. Demo records are labelled DEMO and are not verified.`}
        />
      )}

      <MotorWorkspace {...props} />
    </div>
  );
}
