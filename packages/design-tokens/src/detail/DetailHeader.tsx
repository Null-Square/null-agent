import React from 'react';
import { cn } from '../cn';

/**
 * DetailHeader — badges, title, subline.
 *
 * The fixed top of every detail main column: severity/lifecycle/score badges,
 * then the one thing you came to read, then the identifiers that place it
 * (asset, endpoint, scope). The subline entries stay separate elements so each
 * can be a link where the data supports one.
 */

export interface DetailHeaderProps {
  /** Severity / status / score badges. */
  badges?: React.ReactNode;
  title: React.ReactNode;
  /** Asset, endpoint, scope — anything that locates this record. */
  subline?: Array<React.ReactNode>;
  /** `h1`, because the name of a record is the name of its page. */
  as?: 'h1' | 'h2' | 'h3';
  /** What can be done here, beside the title. On a page with a rail it stands in the rail instead. */
  actions?: React.ReactNode;
  className?: string;
}

const TITLE = 'text-[clamp(1.6rem,2.4vw,2.15rem)] font-extrabold leading-tight tracking-[-0.03em] text-foreground';

export const DetailHeader: React.FC<DetailHeaderProps> = ({
  badges,
  title,
  subline,
  as: Heading = 'h1',
  actions,
  className,
}) => {
  const items = (subline ?? []).filter(Boolean);

  return (
    <header className={cn('flex flex-col gap-4', className)}>
      {badges ? <div className="flex flex-wrap items-center gap-2.5">{badges}</div> : null}
      {/* The level moves; the type never does. A heading that shrank when it
          was nested would make the same record look less important on the page
          that is arguing for it. */}
      {actions ? (
        // Only wrapped when there is something to sit beside. Sixty pages pass
        // no actions, and a flex row around a lone heading is a layout change
        // they did not ask for.
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <Heading className={cn('min-w-0', TITLE)}>{title}</Heading>
          <div className="flex flex-none items-center gap-2">{actions}</div>
        </div>
      ) : (
        <Heading className={TITLE}>{title}</Heading>
      )}
      {items.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          {items.map((item, index) => (
            // The dot stays with the entry before it, so that no line begins with one.
            <span key={index} className="flex items-center gap-3">
              {item}
              {index < items.length - 1 ? <span aria-hidden className="text-muted-foreground">·</span> : null}
            </span>
          ))}
        </div>
      ) : null}
    </header>
  );
};
