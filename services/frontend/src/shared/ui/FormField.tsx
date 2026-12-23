import { useId, type ReactNode } from 'react';
import { Label } from '@null-ai/design-tokens/ui';

/** A control under its name. The control takes the id it is handed, so that the name belongs to it. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint ? <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** The visible name of a group of buttons. The group carries the same name for assistive tech. */
export function GroupLabel({ children }: { children: ReactNode }) {
  return <div aria-hidden className="mb-1.5 text-xs font-semibold text-muted-foreground">{children}</div>;
}

/** Why the form could not be saved. It stays until the next attempt, next to what has to change. */
export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="border-l-2 border-l-destructive pl-4 text-sm text-destructive">{children}</p>;
}
