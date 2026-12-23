import { Link } from 'react-router-dom';
import { Button } from '@null-ai/design-tokens/ui';

import { useNextStep } from '../hooks/useNextStep';

/** What an empty page offers: the step that will put something on it. */
export function NextStepButton() {
  const { label, to } = useNextStep();
  return (
    <Button asChild>
      <Link to={to}>{label}</Link>
    </Button>
  );
}
