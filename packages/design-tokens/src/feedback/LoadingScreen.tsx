import React from 'react';

import onDark from '../../assets/null-ai-on-dark.svg';
import onLight from '../../assets/null-ai-on-light.svg';
import { cn } from '../cn';

/**
 * LoadingScreen — what is there before there is a page.
 *
 * One picture that holds still until the app is ready. It names no stages: a caption that changes
 * reads as several things going wrong, not as one thing loading. Inside a page, use `ListSkeleton`.
 *
 * It must not flicker. `ns-loader-reveal` keeps it away for the first 150 ms, and `useMinimumVisible`
 * keeps it there once it was seen. Either alone leaves a wait that blinks.
 */

export interface LoadingScreenProps {
  /** Only for a wait that is out of the ordinary. */
  label?: string;
  /** `page` fills the viewport; `inline` fills its container. */
  variant?: 'page' | 'inline';
  className?: string;
}

const LOGO = 'ns-loader-breathe h-7 w-auto select-none md:h-9';

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  label,
  variant = 'page',
  className,
}) => (
  <div
    role="status"
    aria-live="polite"
    aria-label={label ?? 'Loading'}
    className={cn(
      'flex w-full items-center justify-center bg-background',
      variant === 'page' ? 'min-h-screen' : 'min-h-[240px]',
      className,
    )}
  >
    <div className="ns-loader-reveal flex flex-col items-center gap-7">
      {/* Both are here and CSS shows one: nothing has said yet which theme it is, and a logo that
          changes a moment later flickers too. */}
      <img src={onDark} alt="Null AI" className={cn('ns-loader-ink-light', LOGO)} />
      <img src={onLight} alt="Null AI" className={cn('ns-loader-ink-dark', LOGO)} />

      <div className="relative h-[2px] w-44 overflow-hidden bg-border/60">
        <div className="ns-loader-sweep absolute inset-y-0 w-2/5 bg-primary" />
      </div>

      {label ? (
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          {label}
        </span>
      ) : null}
    </div>
  </div>
);
