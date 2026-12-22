import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Modal, ModalContent, ModalFooter } from '@null-ai/design-tokens/ui';
import {
  useDeployRunnerMutation,
  useRunnerDetailQuery,
  type DeployRunnerResponse,
  type Runner,
} from '@/modules/security-ops/api';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { describeError } from '@shared/lib/apiError';
import { Field, FormError } from '@shared/ui/FormField';
import { RunnerStartInstructions } from './RunnerStartInstructions';
import { RunnerStatusBadge } from './RunnerStatusBadge';

interface AddRunnerModalProps {
  open: boolean;
  onClose: () => void;
}

/** Adds a runner in two steps: give it a name here, then start it on its machine. */
export default function AddRunnerModal({ open, onClose }: AddRunnerModalProps) {
  return open ? <AddRunner onClose={onClose} /> : null;
}

function AddRunner({ onClose }: { onClose: () => void }) {
  const [added, setAdded] = useState<DeployRunnerResponse | null>(null);

  return (
    <Modal isOpen onClose={onClose} title={added ? `Start ${added.runner.name}` : 'Add a runner'} size="md">
      {added ? <StartStep added={added} onClose={onClose} /> : <NameStep onAdded={setAdded} onClose={onClose} />}
    </Modal>
  );
}

function NameStep({ onAdded, onClose }: { onAdded: (added: DeployRunnerResponse) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const addRunner = useDeployRunnerMutation();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    addRunner.mutate({ name: name.trim(), type: 'private', platform: 'docker' }, { onSuccess: onAdded });
  };

  return (
    <form onSubmit={submit}>
      <ModalContent>
        <p className="text-sm leading-relaxed text-muted-foreground">
          A runner is a small program on a machine inside the network you want to test. It connects to this server by
          itself, so that network does not have to let anyone in.
        </p>
        <Field label="Name" hint="Best the place where it stands. You choose it by this name in your scopes.">
          {(id) => (
            <Input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Berlin office" autoFocus />
          )}
        </Field>
        <FormError>{addRunner.isError ? describeError(addRunner.error) : null}</FormError>
      </ModalContent>
      <ModalFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!name.trim()} loading={addRunner.isPending}>Add runner</Button>
      </ModalFooter>
    </form>
  );
}

function StartStep({ added, onClose }: { added: DeployRunnerResponse; onClose: () => void }) {
  const navigate = useNavigate();
  const paths = useAppPaths();
  const runner = useRunnerDetailQuery(added.runner.id, { refetchInterval: 2000 }).data ?? added.runner;

  return (
    <>
      <ModalContent>
        <RunnerStartInstructions token={added.token} installCommand={added.installCommand} />
        <div role="status" className="flex flex-col gap-2 border border-border p-5">
          <RunnerStatusBadge status={runner.status} healthState={runner.metadata?.healthState} />
          <p className="text-sm text-muted-foreground">{whatIsNext(runner)}</p>
        </div>
      </ModalContent>
      <ModalFooter>
        <Button type="button" variant="outline" onClick={onClose}>Close</Button>
        <Button type="button" onClick={() => navigate(paths.runnerDetail(added.runner.id))}>Open this runner</Button>
      </ModalFooter>
    </>
  );
}

const whatIsNext = (runner: Runner): string => {
  if (runner.status === 'online') return 'It can test now. Choose it on the page of each scope it should test.';
  if (runner.metadata?.healthState === 'upgrade_required') {
    return runner.metadata.healthMessage ?? 'This version of the runner is too old for this server.';
  }
  return 'As soon as the runner signs in, you see it here.';
};
