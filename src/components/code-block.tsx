import { Copy } from 'lucide-react';
import { useCopy } from './copy';

/** Text to paste somewhere else, with a button that copies it. */
export function CodeBlock({ children, what }: { children: string; what: string }) {
  const copy = useCopy();
  return (
    <div className="flex w-full items-center gap-3 rounded-6 bg-bg-code px-4 py-3 text-text-on-code">
      <code className="min-w-0 flex-1 font-mono text-code wrap-anywhere whitespace-pre-wrap">
        {children}
      </code>
      <button
        type="button"
        aria-label={`Copy ${what.toLowerCase()}`}
        title="Copy"
        onClick={() => void copy(children, what)}
        className="-m-1 rounded-4 p-1 opacity-80 hover:opacity-100"
      >
        <Copy size={16} aria-hidden />
      </button>
    </div>
  );
}
