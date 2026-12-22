import { useEffect, useState } from 'react';
import { useTheme, type Theme } from '@null-ai/design-tokens/ui';

/**
 * Diagrams are drawn from the brand tokens, not from literals: bone strokes on black, and the yellow
 * stays available for the thing that actually needs you. Mermaid bakes the colours into the picture,
 * so each theme gets its own.
 */
const readBrandTheme = () => {
  const root = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback;

  const ground = token('--ns-bg', '#000000');
  const bone = token('--ns-fg', '#F5F5F7');
  const line = token('--ns-line', 'rgba(245, 245, 247, 0.11)');
  const muted = token('--ns-fg-muted', 'rgba(245, 245, 247, 0.62)');
  const surface = token('--ns-card', '#08080A');

  return {
    background: ground,
    primaryColor: surface,
    primaryTextColor: bone,
    primaryBorderColor: muted,
    secondaryColor: surface,
    tertiaryColor: ground,
    mainBkg: surface,
    nodeBorder: muted,
    lineColor: muted,
    clusterBkg: ground,
    clusterBorder: line,
    titleColor: bone,
    textColor: bone,
    edgeLabelBackground: ground,
    nodeTextColor: bone,
  };
};

let initializedFor: Theme | null = null;

/** Mermaid is large, so it comes with the first diagram. */
const loadMermaid = async (theme: Theme) => {
  const { default: mermaid } = await import('mermaid');
  if (initializedFor !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      // The text of a diagram can quote what a target answered: no scripts, no HTML, no click actions.
      securityLevel: 'strict',
      suppressErrorRendering: true,
      fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--ns-sans').trim()
        || 'Inter, system-ui, sans-serif',
      themeVariables: readBrandTheme(),
    });
    mermaid.setParseErrorHandler?.(() => undefined);
    initializedFor = theme;
  }
  return mermaid;
};

let sequence = 0;

/** Draws out of sight: Mermaid measures its labels on the page. */
const draw = async (chart: string, theme: Theme): Promise<string> => {
  const mermaid = await loadMermaid(theme);
  if (!(await mermaid.parse(chart, { suppressErrors: true }))) throw new Error('This is not a Mermaid diagram.');

  const id = `mermaid-${(sequence += 1)}`;
  const container = document.createElement('div');
  container.setAttribute('data-mermaid-render-container', id);
  Object.assign(container.style, {
    position: 'fixed', left: '-10000px', top: '-10000px', width: '1000px', height: '1000px',
    overflow: 'hidden', pointerEvents: 'none', visibility: 'hidden',
  });
  document.body.appendChild(container);
  try {
    return (await mermaid.render(id, chart, container)).svg;
  } finally {
    container.remove();
    for (const leftover of [id, `d${id}`, `i${id}`]) document.getElementById(leftover)?.remove();
  }
};

/** What was drawn before appears at once, for example when a chat grows below it. */
const drawn = new Map<string, string>();

/** A diagram from its Mermaid source. One that cannot be drawn shows the source. */
export function MermaidDiagram({ chart, className = '' }: { chart: string; className?: string }) {
  const { theme } = useTheme();
  const key = `${theme}\n${chart}`;
  const [result, setResult] = useState<{ key: string; svg?: string }>(() => ({ key, svg: drawn.get(key) }));

  useEffect(() => {
    const known = drawn.get(key);
    if (known || !chart.trim()) {
      setResult({ key, svg: known });
      return undefined;
    }
    let current = true;
    draw(chart, theme).then(
      (svg) => {
        drawn.set(key, svg);
        if (current) setResult({ key, svg });
      },
      (error: unknown) => {
        console.warn('[MermaidDiagram] Could not draw a diagram:', error);
        if (current) setResult({ key, svg: '' });
      },
    );
    return () => {
      current = false;
    };
  }, [chart, key, theme]);

  const svg = result.key === key ? result.svg : undefined;

  if (svg === '') {
    return (
      <div className={`my-6 border border-border p-4 ${className}`} data-testid="mermaid-fallback">
        <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs text-muted-foreground">{chart}</pre>
      </div>
    );
  }

  if (svg) {
    return (
      <div
        className={`scrollbar-slim my-6 flex justify-center overflow-x-auto border border-border p-4 ${className}`}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    );
  }

  return (
    <div className={`my-6 flex justify-center border border-border p-4 ${className}`}>
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="ns-live-mark" aria-hidden />
        Drawing the diagram
      </div>
    </div>
  );
}
