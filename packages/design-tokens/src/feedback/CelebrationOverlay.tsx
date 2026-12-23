import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';

import { cn } from '../cn';
import { CellField } from './CellField';

/**
 * CelebrationOverlay — the moment something the customer set up starts paying
 * off, taken over the whole screen instead of whispered in a panel.
 *
 * The scrim is the brand's one permitted blur (the modal scrim), so this reads
 * as the app stopping to tell you something rather than as another box on a
 * busy page. The celebration itself is the mark throwing a shockwave across
 * the lattice — see `CellField` for why that is a wave of square cells and not
 * confetti, a spinning tick or a ring that draws itself.
 *
 * Copy rule: the headline states the fact and the line under it says what is
 * possible now. Never promise that something started unless it did. `onAction`
 * makes the button take the next step instead of only closing.
 */

export interface CelebrationOverlayProps {
  open: boolean;
  /** e.g. "Congratulations". */
  eyebrow?: string;
  /** The fact, e.g. "Target verified". */
  title: string;
  /** What this makes possible. */
  description?: React.ReactNode;
  /** Label for the button. */
  actionLabel?: string;
  /** What the button does besides closing, when there is a next step to take. */
  onAction?: () => void;
  /** A quiet way out beside `onAction`, e.g. "Later". */
  dismissLabel?: string;
  onClose: () => void;
  className?: string;
}

export const CelebrationOverlay: React.FC<CelebrationOverlayProps> = ({
  open,
  eyebrow = 'Congratulations',
  title,
  description,
  actionLabel = 'Continue',
  onAction,
  dismissLabel,
  onClose,
  className,
}) => (
  <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <Dialog.Portal>
      {/* Dark in both themes, like the lights going down. */}
      <Dialog.Overlay data-theme="dark" className="fixed inset-0 z-[1100] bg-background/90 backdrop-blur-[14px]" />
      <Dialog.Content
        data-theme="dark"
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={cn(
          'fixed left-1/2 top-1/2 z-[1100] flex w-full max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col items-center px-6 py-10 text-center focus:outline-none',
          className,
        )}
      >
        <CellField mode="burst" />

        <p className="mt-9 font-mono text-[11px] font-bold uppercase tracking-[0.3em] text-primary">
          {eyebrow}
        </p>
        <Dialog.Title className="mt-4 text-3xl font-black leading-tight tracking-tight text-foreground">
          {title}
        </Dialog.Title>
        {description ? (
          <Dialog.Description className="mt-4 max-w-[42ch] text-sm leading-relaxed text-muted-foreground">
            {description}
          </Dialog.Description>
        ) : null}

        <div className="mt-9 flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => {
              onAction?.();
              onClose();
            }}
            className="min-h-11 min-w-[168px] bg-primary px-8 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
          >
            {actionLabel}
          </button>
          {dismissLabel ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {dismissLabel}
            </button>
          ) : null}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);
