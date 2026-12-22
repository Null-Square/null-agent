import { useEffect, useRef, useState } from 'react';
import { useTheme } from '@shared/contexts/ThemeContext';

/** The same bars, caught in one moment. Percent of the height, wide enough for the widest screen. */
const BARS_AT_REST = Array.from({ length: 180 }, (_, index) =>
  Math.round(24 + 14 * Math.sin(index / 7) + 8 * Math.sin(index / 2.6 + 1)));

const prefersStillness = (): boolean =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * The bars behind Home. They stand still for someone who asked for less motion, and where the
 * browser cannot draw them moving.
 */
export function WaveBackground() {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isStill, setIsStill] = useState(prefersStillness);

  useEffect(() => {
    if (isStill) return undefined;
    let stop: (() => void) | null = null;
    let isLeft = false;
    // This is decoration: whatever goes wrong in it, the page in front goes on.
    import('./drawWaves')
      .then(({ drawWaves }) => {
        if (isLeft || !containerRef.current) return;
        stop = drawWaves(containerRef.current, theme === 'dark');
        if (!stop) setIsStill(true);
      })
      .catch(() => setIsStill(true));
    return () => {
      isLeft = true;
      stop?.();
    };
  }, [isStill, theme]);

  if (!isStill) {
    return <div ref={containerRef} aria-hidden className="absolute inset-0" style={{ opacity: theme === 'dark' ? 0.8 : 1 }} />;
  }

  return (
    <div aria-hidden data-testid="still-background" className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-y-0 -left-96 right-0 flex origin-bottom -skew-x-[23deg] items-end gap-2.5">
        {BARS_AT_REST.map((height, index) => (
          <span
            key={index}
            className="w-3.5 flex-none bg-gradient-to-t from-primary/20 to-primary/0"
            style={{ height: `${height}%` }}
          />
        ))}
      </div>
    </div>
  );
}
