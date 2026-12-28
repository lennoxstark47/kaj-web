import clsx from 'clsx';
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
} from 'react';
import type { Attachment } from '../api/queries';
import { controlStyle } from './field';
import { findWord } from './find-word';
import type { MarkdownFieldProps } from './markdown-field';

/** Where the lines of an unfinished label are added, and where the first of them ends. */
export function addLines(text: string, lines: string) {
  const before = text.trimEnd() === '' ? '' : `${text.trimEnd()}\n\n`;
  // A label is to be finished, so there is a space after it. Each is a paragraph of its own.
  const all = lines.split('\n').map((line) => (line.endsWith(':') ? `${line} ` : line));
  return { text: before + all.join('\n\n'), cursor: before.length + all[0]!.length };
}

export const refersTo = ({ id, name, image }: Attachment) =>
  `${image ? '!' : ''}[${name.replace(/[[\]\\]/g, '\\$&')}](kajfile:${id})`;

/** A text after one of its files was taken away. */
export const withoutFile = (text: string, id: string) =>
  text.replace(new RegExp(`!?\\[(?:\\\\.|[^\\]\\\\\\n])*\\]\\(kajfile:${id}\\) ?`, 'g'), '');

/** The Markdown itself. Also what there is when the editor couldn't be loaded. */
export function PlainField({
  label,
  value,
  onChange,
  error,
  autoFocus,
  tall,
  onBlur,
  onSubmit,
  handle,
  upload,
  bare,
}: MarkdownFieldProps & {
  /** Inside the editor, which has the edge and the label. */
  bare?: boolean;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [place, setPlace] = useState<{ from: number; to: number } | null>(null);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  useImperativeHandle(handle, () => ({
    add: (lines) => {
      const next = addLines(value, lines);
      onChange(next.text);
      setPlace({ from: next.cursor, to: next.cursor });
    },
    show: (words) => {
      const found = findWord(value, words);
      if (found) setPlace(found);
      return found !== null;
    },
    focusEnd: () => setPlace({ from: value.length, to: value.length }),
    focused: () => area.current !== null && document.activeElement === area.current,
  }));
  // Once the text is there.
  useEffect(() => {
    if (!place || !area.current) return;
    area.current.focus();
    area.current.setSelectionRange(place.from, place.to);
  }, [place]);
  const take = (event: ClipboardEvent | DragEvent, data: DataTransfer) => {
    const files = [...data.files];
    if (!upload || files.length === 0 || data.getData('text/plain')) return;
    event.preventDefault();
    const at = area.current?.selectionStart ?? value.length;
    for (const file of files) {
      upload(file).then(
        (added) => {
          const now = latest.current;
          onChange(`${now.slice(0, at)}${refersTo(added)}${now.slice(at)}`);
        },
        // The list of files says what went wrong.
        () => undefined,
      );
    }
  };
  return (
    <textarea
      ref={area}
      aria-label={label}
      aria-invalid={error ? true : undefined}
      autoFocus={autoFocus}
      value={value}
      spellCheck={!bare}
      onBlur={onBlur}
      onChange={(event) => onChange(event.target.value)}
      onPaste={(event) => take(event, event.clipboardData)}
      onDrop={(event) => take(event, event.dataTransfer)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || !onSubmit) return;
        event.preventDefault();
        onSubmit();
      }}
      className={clsx(
        bare
          ? 'block w-full bg-transparent px-3 py-2 font-mono text-code outline-none focus-visible:shadow-none'
          : [controlStyle, 'h-auto max-h-80 py-2'],
        'field-sizing-content resize-none',
        tall ? 'min-h-50' : 'min-h-22',
      )}
    />
  );
}
