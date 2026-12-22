import { useSyncExternalStore, type ReactNode } from 'react';

export interface ConfirmOptions {
  /** The question, e.g. "Delete this automation?". */
  title: string;
  /** What happens if the answer is yes, and what does not. */
  description: ReactNode;
  /** Repeats the verb of the question: "Delete automation", never "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'info';
}

type Question = ConfirmOptions & { answer: (yes: boolean) => void };

let question: Question | null = null;
const listeners = new Set<() => void>();

const setQuestion = (next: Question | null): void => {
  question = next;
  listeners.forEach((listener) => listener());
};

/**
 * Asks before something that is hard to undo, and resolves to the answer:
 *
 *   if (!(await confirmAction({ title: 'Delete this automation?', … }))) return;
 *
 * It stands in for `window.confirm`, whose buttons only say OK and Cancel and
 * which looks like a message from the browser, not from the app.
 */
export const confirmAction = (options: ConfirmOptions): Promise<boolean> =>
  new Promise((resolve) => {
    // One question at a time: a newer one answers "no" to the one it replaces.
    question?.answer(false);
    setQuestion({
      ...options,
      answer: (yes) => {
        setQuestion(null);
        resolve(yes);
      },
    });
  });

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const usePendingQuestion = (): Question | null => useSyncExternalStore(subscribe, () => question);
