import type { AuthError } from '@modules/auth/api/authClient';
import { DoorPage } from './DoorPage';

/** The app's own page is here, but the server behind it cannot open it yet: which of the three it is, and what to do. */
export function ServerWaiting({ error }: { error: AuthError }) {
  if (error.unreachable) {
    return (
      <DoorPage
        title="Null AI is starting"
        description="The server is not answering yet. This page opens by itself as soon as it does, usually within a minute."
        status="Waiting for the server"
        commands={[
          { label: 'Still waiting? See what is running', command: 'npx null-ai status' },
          { label: 'Started with Docker Compose', command: 'docker compose ps' },
        ]}
      />
    );
  }

  if (error.status === 403) {
    return <DoorPage title="Null AI does not open at this address" description={error.message} />;
  }

  return (
    <DoorPage
      title="Null AI could not open"
      description={`The server answered with an error: ${error.message} This page keeps trying and opens by itself once it is fixed. The server's log says more:`}
      status="Trying again"
      commands={[
        { label: 'Started with npx', command: 'npx null-ai logs' },
        { label: 'Started with Docker Compose', command: 'docker compose logs backend' },
      ]}
    />
  );
}
