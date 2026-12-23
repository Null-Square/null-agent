import { Button } from '@null-ai/design-tokens/ui';
import type { SessionPresentationInput } from '@null-ai/contracts';
import { getSessionActions } from '@modules/sessions/lib/sessionStateUtils';
import { useSessionActions } from '@modules/sessions/model';

/** Stops an agent, or lets it go on. Nothing stands here while neither makes sense. */
export function SessionControl({ sessionId, state, size }: {
  sessionId: string;
  state: SessionPresentationInput;
  size?: 'sm';
}) {
  const { stopSession, startSession, isStopping, isStarting } = useSessionActions();
  const { showStop, showStart } = getSessionActions(state);

  if (showStop) {
    return (
      <Button variant="outline" size={size} loading={isStopping} onClick={() => void stopSession(sessionId)}>
        {isStopping ? 'Stopping' : 'Stop'}
      </Button>
    );
  }
  if (showStart) {
    return (
      <Button variant="outline" size={size} loading={isStarting} onClick={() => void startSession(sessionId)}>
        Continue
      </Button>
    );
  }
  return null;
}
