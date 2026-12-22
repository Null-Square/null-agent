import { memo, useMemo } from 'react';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import { Link } from 'react-router-dom';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { cn } from '@shared/lib/utils';
import { useObjectUrl } from '@shared/hooks/useObjectUrl';
import { CodeBlock } from './CodeBlock';
import { MermaidDiagram } from './MermaidDiagram';

/** Finds the picture behind a path in a text, such as a screenshot of the session that wrote it. */
export type FindImage = (src: string) => (() => Promise<Blob>) | null;

const LINK = 'underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground/60';

/** The server that a web address leads to, or nothing if it is no web address. */
const serverOf = (src: string): string | null => {
  try {
    const { protocol, host } = new URL(src);
    return /^https?:$/u.test(protocol) ? host : null;
  } catch {
    return null;
  }
};

/**
 * A picture from the app's own files. Any other address stays unopened: loading it would tell its
 * server who reads the text, and when. Whoever wants to see it can follow the link.
 */
function MarkdownImage({ src = '', alt = '', findImage }: { src?: string; alt?: string; findImage?: FindImage }) {
  const load = useMemo(() => findImage?.(src) ?? null, [findImage, src]);
  const { url, failed } = useObjectUrl(load);
  const caption = alt.trim();

  if (url) {
    return (
      <span className="my-5 block">
        <img src={url} alt={alt} className="block max-h-[560px] max-w-full border border-border bg-background object-contain" />
        {caption ? <span className="mt-2 block text-[0.9em] text-muted-foreground">{caption}</span> : null}
      </span>
    );
  }

  const server = serverOf(src);
  const state = failed ? 'The picture could not be fetched' : load ? 'Fetching the picture' : 'Picture not loaded';
  return (
    <span className="text-muted-foreground">
      {state}
      {caption ? `: ${caption}` : ''}
      {server && !load ? (
        <>
          {' ('}
          <a href={src} target="_blank" rel="noreferrer noopener" className={LINK}>{server}</a>
          )
        </>
      ) : null}
    </span>
  );
}

type SourceNode = { type: string; value?: string; children?: SourceNode[]; properties?: { className?: unknown } };

const textOf = (node: SourceNode | undefined): string =>
  node?.value ?? node?.children?.map(textOf).join('') ?? '';

/** Sizes are relative, so that a chat, a finding and a report can each set their own text size. */
const componentsWith = (findImage?: FindImage): Components => ({
  // The page has its own title, so the headings of a text start one level below it.
  h1: ({ children }) => <h2 className="mb-[0.6em] mt-[1.8em] text-[1.45em] font-bold leading-tight tracking-tight text-foreground first:mt-0">{children}</h2>,
  h2: ({ children }) => <h3 className="mb-[0.6em] mt-[1.7em] text-[1.2em] font-bold leading-snug text-foreground first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mb-[0.5em] mt-[1.5em] text-[1.05em] font-semibold text-foreground first:mt-0">{children}</h4>,
  h4: ({ children }) => <h5 className="mb-[0.4em] mt-[1.3em] font-semibold text-foreground first:mt-0">{children}</h5>,
  p: ({ children }) => <p className="my-[1em] max-w-[80ch] first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children, className }) => (
    <ul className={cn('my-[1em] max-w-[80ch] space-y-[0.4em] pl-5 marker:text-muted-foreground first:mt-0 last:mb-0', className?.includes('contains-task-list') ? 'list-none pl-0' : 'list-disc')}>
      {children}
    </ul>
  ),
  ol: ({ children, start }) => (
    <ol start={start} className="my-[1em] max-w-[80ch] list-decimal space-y-[0.4em] pl-6 marker:text-muted-foreground first:mt-0 last:mb-0">{children}</ol>
  ),
  li: ({ children }) => <li className="pl-1 [&>p]:my-[0.4em]">{children}</li>,
  input: ({ checked }) => <input type="checkbox" checked={Boolean(checked)} readOnly disabled className="mr-2 align-[-0.1em]" />,
  blockquote: ({ children }) => <blockquote className="my-[1em] max-w-[80ch] border-l-2 border-border py-1 pl-4 text-muted-foreground">{children}</blockquote>,
  hr: () => <hr className="my-[2em] border-t border-border" />,
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  table: ({ children }) => (
    <div className="scrollbar-slim my-[1.4em] overflow-x-auto" tabIndex={0}>
      <table className="min-w-[min(48ch,100%)] border-collapse text-left text-[0.95em]">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="border-b border-border">{children}</thead>,
  th: ({ children }) => <th className="py-2 pr-6 align-bottom font-medium text-muted-foreground last:pr-0">{children}</th>,
  td: ({ children }) => <td className="border-b border-border/60 py-2.5 pr-6 align-top last:pr-0">{children}</td>,
  code: ({ children }) => <code className="break-words bg-elevated px-1.5 py-0.5 font-mono text-[0.9em] text-foreground">{children}</code>,
  pre: ({ node }) => {
    const code = (node as SourceNode | undefined)?.children?.[0];
    const source = textOf(code).replace(/\n$/u, '');
    return /\blanguage-mermaid\b/u.test(String(code?.properties?.className ?? ''))
      ? <MermaidDiagram chart={source} />
      : <CodeBlock code={source} />;
  },
  a: ({ href, children }) => {
    if (!href || href.startsWith('#')) return <>{children}</>;
    return /^\/(?!\/)/u.test(href)
      ? <Link to={href} className={LINK}>{children}</Link>
      : <a href={href} target="_blank" rel="noreferrer noopener" className={LINK}>{children}</a>;
  },
  img: ({ src, alt }) => <MarkdownImage src={typeof src === 'string' ? src : undefined} alt={alt} findImage={findImage} />,
});

const plugins = [remarkGfm, remarkBreaks];

/** The addresses of pictures reach `MarkdownImage` as they are written. Those of links are checked. */
const checkAddress = (url: string, key: string): string => (key === 'src' ? url : defaultUrlTransform(url));

/**
 * A text that an agent wrote: a chat answer, a plan, a finding, a report. It quotes what targets
 * answered, so HTML in it is shown as text, and nothing is loaded from the addresses in it.
 */
export const Markdown = memo(function Markdown({ text, className, findImage }: { text: string; className?: string; findImage?: FindImage }) {
  const components = useMemo(() => componentsWith(findImage), [findImage]);
  return (
    <div className={cn('break-words text-[14.5px] leading-[1.7] text-foreground/90', className)}>
      <ReactMarkdown remarkPlugins={plugins} components={components} urlTransform={checkAddress}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
