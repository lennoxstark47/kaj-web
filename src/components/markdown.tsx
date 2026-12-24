import clsx from 'clsx';
import type { ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** An address that could run something has already been emptied. Without one, it is only text. */
function Out({ href, children }: { href: string | undefined; children: ReactNode }) {
  if (!href) return <span>{children}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="rounded-4 text-brand-600 underline"
    >
      {children}
    </a>
  );
}

const components: Components = {
  a: ({ href, children }) => <Out href={href}>{children}</Out>,
  // A picture would load from another server, and tell it who is reading. Show a link instead.
  img: ({ src, alt }) => (
    <Out href={typeof src === 'string' ? src : undefined}>{alt || 'Picture'}</Out>
  ),
  // Below the page's own headings, so its outline stays in order.
  h1: ({ children }) => <h3 className="text-title-sm">{children}</h3>,
  h2: ({ children }) => <h3 className="text-title-sm">{children}</h3>,
  h3: ({ children }) => <h4 className="text-body-md-strong">{children}</h4>,
  h4: ({ children }) => <h5 className="text-body-md-strong">{children}</h5>,
  h5: ({ children }) => <h5 className="text-body-md-strong">{children}</h5>,
  h6: ({ children }) => <h5 className="text-body-md-strong">{children}</h5>,
  strong: ({ children }) => <strong className="font-medium">{children}</strong>,
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-1 pl-5">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="flex list-decimal flex-col gap-1 pl-5">
      {children}
    </ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="flex flex-col gap-2 border-l-2 border-line-medium pl-3 text-text-subtle">
      {children}
    </blockquote>
  ),
  pre: ({ children }) => (
    <pre
      tabIndex={0}
      className="overflow-x-auto rounded-6 bg-bg-sunken p-3 font-mono text-code [&_code]:bg-transparent [&_code]:p-0"
    >
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="rounded-4 bg-bg-sunken px-1 py-0.5 font-mono text-code">{children}</code>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="border-collapse [&_td]:border [&_td]:border-line [&_td]:px-3 [&_td]:py-1.5 [&_th]:border [&_th]:border-line [&_th]:bg-bg-sunken [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-body-sm-strong">
        {children}
      </table>
    </div>
  ),
  hr: () => <hr className="border-line" />,
};

/** Shows what people wrote. HTML in it is shown as text, and links can't run anything. */
export function Prose({ children, className }: { children: string; className?: string }) {
  return (
    <div className={clsx('flex min-w-0 flex-col gap-2 wrap-anywhere', className)}>
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </Markdown>
    </div>
  );
}
