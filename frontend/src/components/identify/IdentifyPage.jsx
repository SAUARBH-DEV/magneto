import { MotorWorkspace } from '../workspace/MotorWorkspace';

/**
 * Screen B: Focused three-stage operator workspace.
 */
export function IdentifyPage(props) {
  return (
    <div className="space-y-5">
      <MotorWorkspace {...props} />
    </div>
  );
}
