import type { ReactNode } from 'react';

/** Says that a list does not hold everything, next to the search, which only looks at what it holds. */
export const ListLimitNote = ({ children }: { children: ReactNode }) => (
  <p className="-mt-4 mb-6 text-sm text-muted-foreground">{children}</p>
);
