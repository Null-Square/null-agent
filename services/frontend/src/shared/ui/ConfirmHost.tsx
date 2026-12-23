import { AlertDialog } from '@null-ai/design-tokens/ui';

import { usePendingQuestion } from '@shared/services/confirmAction';

/** Where `confirmAction` questions are drawn. Mounted once, beside the toaster. */
export function ConfirmHost() {
  const question = usePendingQuestion();
  if (!question) return null;
  const { answer, ...options } = question;
  return <AlertDialog isOpen {...options} onConfirm={() => answer(true)} onCancel={() => answer(false)} />;
}
