import { DoorPage } from './DoorPage';

/**
 * What a browser sees without the owner key: how to open Null AI as yourself. Nothing else loads
 * behind it, because every API call without the key is refused.
 */
export function OwnerDoor() {
  return (
    <DoorPage
      title="Open Null AI from its link"
      description="Null AI prints a private link when it starts. Open it once in this browser and it stays signed in here. To print the link again, run the command for the way you started it:"
      commands={[
        { label: 'Started with npx', command: 'npx null-ai link' },
        { label: 'Started with Docker Compose', command: 'docker compose exec backend npm run link' },
        { label: 'Running from source', command: 'npm run link -w services/backend' },
      ]}
    />
  );
}

export default OwnerDoor;
