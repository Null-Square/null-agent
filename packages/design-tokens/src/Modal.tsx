import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';

import { cn } from './cn';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Held by the labelled `<h2>`, so a node is fine — one caller composes it. */
  title: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}

const SIZE_CLASS = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

/**
 * Modal — the one dialog frame.
 *
 * Radix underneath, for what a hand-rolled overlay leaves out: the keyboard
 * stays inside while it is open and returns to the control that opened it, and
 * the page behind is hidden from assistive tech.
 */
export function Modal({ isOpen, onClose, title, size = 'lg', children }: ModalProps) {
  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        {/* The content sits inside the overlay so a tall dialog on a short
            window scrolls with it instead of being cut off. */}
        <Dialog.Overlay className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[5px] animate-in fade-in duration-300 md:p-8">
          {/* One frame: --lift, a single hairline, radius 0, no shadow. The title is
              chrome, so it speaks sans — mono is for real data. And the close glyph
              never takes the yellow; the yellow belongs to the dialog's one verb. */}
          <Dialog.Content
            aria-describedby={undefined}
            className={cn(
              'relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-none border border-border-strong bg-background focus:outline-none',
              SIZE_CLASS[size],
            )}
          >
            <div className="flex flex-shrink-0 items-center justify-between gap-4 border-b border-border px-6 py-5 md:px-8 md:py-6">
              <Dialog.Title className="text-xl font-semibold tracking-tight text-foreground">{title}</Dialog.Title>
              <Dialog.Close
                aria-label="Close"
                className="rounded-none p-2 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
              >
                <X size={20} aria-hidden />
              </Dialog.Close>
            </div>

            <div className="overflow-y-auto custom-scrollbar flex-1">{children}</div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ModalContent({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('space-y-6 p-6 md:px-8', className)}>{children}</div>;
}

export function ModalFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6 py-5 md:px-8 md:py-6', className)}>
      {children}
    </div>
  );
}

Modal.Content = ModalContent;
Modal.Footer = ModalFooter;
