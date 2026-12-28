import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import clsx from 'clsx';
import { Image as Icon, LoaderCircle } from 'lucide-react';
import { AttachedImage, fileIn } from '../components/attached-image';
import { arrived, underway } from './to-markdown';

/** A picture in the text while it is edited. One from another server is only named, never loaded. */
export function ImageView({ node, selected }: NodeViewProps) {
  const { src, alt } = node.attrs as { src: string; alt: string | null };
  const file = fileIn(arrived.get(src) ?? src);
  const waiting = file === null && src.startsWith(underway);
  return (
    <NodeViewWrapper
      as="span"
      data-drag-handle
      className={clsx('inline-block max-w-full rounded-6 align-top', selected && 'shadow-focus')}
    >
      {file ? (
        <AttachedImage id={file} alt={alt ?? ''} still />
      ) : (
        <span className="inline-flex max-w-full items-center gap-2 rounded-6 bg-bg-sunken px-3 py-2 text-text-subtle">
          {waiting ? (
            <LoaderCircle size={16} aria-hidden className="shrink-0 animate-spin" />
          ) : (
            <Icon size={16} aria-hidden className="shrink-0" />
          )}
          <span className="truncate">{waiting ? `Adding ${alt}` : alt || src}</span>
        </span>
      )}
    </NodeViewWrapper>
  );
}
