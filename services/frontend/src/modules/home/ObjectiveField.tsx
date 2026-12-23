import { useEffect, useState } from 'react';
import { Textarea } from '@null-ai/design-tokens/ui';

const OPENING = 'Help me assess my';
const EXAMPLES = ['login', 'attack surface', 'API access controls', 'file uploads', 'admin pages', 'open ports', 'checkout'];

const TYPE_MS = 70;
const ERASE_MS = 40;
const READ_MS = 1200;
const PAUSE_MS = 500;

/** The examples, typed and erased one after the other while the field is empty. */
const useTypedExample = (isActive: boolean): string => {
  const [typed, setTyped] = useState({ example: 0, letters: 0, isErasing: false });
  const example = EXAMPLES[typed.example]!;

  useEffect(() => {
    if (!isActive || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const isRead = !typed.isErasing && typed.letters === example.length;
    const isGone = typed.isErasing && typed.letters === 0;
    const timer = window.setTimeout(() => {
      if (isGone) setTyped({ example: (typed.example + 1) % EXAMPLES.length, letters: 0, isErasing: false });
      else if (isRead) setTyped({ ...typed, isErasing: true });
      else setTyped({ ...typed, letters: typed.letters + (typed.isErasing ? -1 : 1) });
    }, isRead ? READ_MS : isGone ? PAUSE_MS : typed.isErasing ? ERASE_MS : TYPE_MS);
    return () => window.clearTimeout(timer);
  }, [example, isActive, typed]);

  return `${OPENING} ${example.slice(0, typed.letters)}`.trimEnd();
};

/** Where someone writes in their own words what an assessment is for. */
export function ObjectiveField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const placeholder = useTypedExample(value === '');
  return (
    <Textarea
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label="What to assess"
      data-testid="chat-hero-input"
      rows={5}
      className="h-32 w-full resize-none rounded-none border-0 bg-transparent px-5 pb-4 pt-5 text-base leading-7 text-foreground outline-none placeholder:text-muted-foreground focus:ring-0 sm:h-36 sm:px-6 sm:pt-6"
    />
  );
}
