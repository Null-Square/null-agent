import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';

import { cn } from '../cn';

export interface AlertDialogProps {
  isOpen: boolean;
  /** The question, e.g. "Delete this automation?". */
  title: string;
  /** What happens if the answer is yes, and what does not. */
  description: React.ReactNode;
  /** Repeats the verb of the question: "Delete automation", never "OK". */
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm: () => void;
  onCancel: () => void;
}

const CONFIRM_CLASS = {
  danger: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
  warning: 'bg-warning text-black hover:bg-warning/90',
  info: 'bg-primary text-primary-foreground hover:opacity-90',
};

const actionClass = 'min-h-11 flex-1 px-4 text-sm font-semibold transition-colors';

/**
 * AlertDialog — asks before something that is hard to undo.
 *
 * Same frame as Modal: radius 0, one hairline, the one decided scrim. The
 * confirm button carries the variant's colour; the header doesn't restate it
 * with an icon or a colour-matched border. The keyboard lands on Cancel, so a
 * stray Enter never deletes anything.
 */
export const AlertDialog: React.FC<AlertDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  onConfirm,
  onCancel,
}) => {
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1100] bg-black/55 backdrop-blur-[5px] animate-in fade-in duration-200" />
        <Dialog.Content
          role="alertdialog"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelRef.current?.focus();
          }}
          className="fixed left-1/2 top-1/2 z-[1100] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 border border-border-strong bg-background focus:outline-none"
        >
          <div className="px-6 pt-6">
            <Dialog.Title className="text-lg font-semibold tracking-tight text-foreground">{title}</Dialog.Title>
            <Dialog.Description asChild>
              <div className="mt-3 text-sm leading-relaxed text-muted-foreground">{description}</div>
            </Dialog.Description>
          </div>

          <div className="mt-6 flex gap-3 border-t border-border p-4">
            <button
              ref={cancelRef}
              type="button"
              onClick={onCancel}
              className={cn(actionClass, 'border border-border text-muted-foreground hover:bg-ns-elevated hover:text-foreground')}
            >
              {cancelLabel}
            </button>
            <button type="button" onClick={onConfirm} className={cn(actionClass, CONFIRM_CLASS[variant])}>
              {confirmLabel}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
