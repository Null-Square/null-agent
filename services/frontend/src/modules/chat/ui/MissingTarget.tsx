import { Link } from 'react-router-dom';
import { Button, ListNotice } from '@null-ai/design-tokens/ui';
import { useAppPaths } from '@shared/contexts/AppPathContext';

/** Stands where a message would be written while the scope has no verified target. The server refuses it too. */
export function MissingTarget({ scopeId, hasTarget, onOpen }: {
  scopeId: string;
  hasTarget: boolean;
  /** Called on the way to the scope, for a panel that closes then. */
  onOpen?: () => void;
}) {
  const { scopeDetail } = useAppPaths();
  return (
    <ListNotice
      title={hasTarget ? 'Verify a target of this scope first' : 'Add a target to this scope first'}
      description={
        hasTarget
          ? 'The assistant answers once you have shown that you control one of its targets. It takes one DNS record or one small file.'
          : 'The assistant works on the targets and risks of a scope, and there is nothing in this one yet. Add what you are allowed to test, and show that you control it.'
      }
      action={
        <Button asChild>
          <Link to={scopeDetail(scopeId)} onClick={onOpen}>{hasTarget ? 'Verify the target' : 'Add a target'}</Link>
        </Button>
      }
    />
  );
}
