import clsx from 'clsx';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { controlStyle, Field } from './field';
import { Prose } from './markdown';

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  /** Start typing here at once. */
  autoFocus?: boolean;
  tall?: boolean;
  onBlur?: () => void;
  handle?: Ref<MarkdownHandle>;
};

/** What something outside the field can do in it. */
export type MarkdownHandle = {
  /** Puts lines at the end, and the cursor after the first of them. */
  add: (lines: string) => void;
  /** Goes to a part of the text. */
  select: (from: number, to: number) => void;
  focused: () => boolean;
};

/** Plain Markdown with a preview. The box grows with the text. */
export function MarkdownField({
  label,
  value,
  onChange,
  error,
  autoFocus,
  tall,
  onBlur,
  handle,
}: Props) {
  const [preview, setPreview] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const [place, setPlace] = useState<{ from: number; to: number } | null>(null);
  useImperativeHandle(handle, () => {
    const go = (from: number, to: number) => {
      setPreview(false);
      setPlace({ from, to });
    };
    return {
      add: (lines) => {
        const before = value.trimEnd() === '' ? '' : `${value.trimEnd()}\n\n`;
        // A label is to be finished, so there is a space after it.
        const spaced = lines.split('\n').map((line) => (line.endsWith(':') ? `${line} ` : line));
        onChange(before + spaced.join('\n'));
        const end = before.length + spaced[0]!.length;
        go(end, end);
      },
      select: go,
      focused: () => area.current !== null && document.activeElement === area.current,
    };
  });
  // Once the text is there, because the preview may have been open.
  useEffect(() => {
    if (!place || !area.current) return;
    area.current.focus();
    area.current.setSelectionRange(place.from, place.to);
  }, [place]);
  const box = tall ? 'min-h-50' : 'min-h-22';
  return (
    <div className="relative">
      <button
        type="button"
        aria-pressed={preview}
        onClick={() => setPreview(!preview)}
        className="absolute -top-0.5 right-0 rounded-4 px-1 text-body-sm-strong text-brand-600 hover:underline"
      >
        Preview
      </button>
      <Field label={label} error={error} hint={preview ? undefined : 'Markdown works here'}>
        {(control) =>
          preview ? (
            <div className={clsx('max-h-80 overflow-y-auto rounded-6 bg-bg-sunken px-3 py-2', box)}>
              {value.trim() ? (
                <Prose>{value}</Prose>
              ) : (
                <p className="text-text-subtlest">Nothing to preview</p>
              )}
            </div>
          ) : (
            <textarea
              {...control}
              ref={area}
              onBlur={onBlur}
              autoFocus={autoFocus}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              className={clsx(
                controlStyle,
                'field-sizing-content h-auto max-h-80 resize-y py-2',
                box,
              )}
            />
          )
        }
      </Field>
    </div>
  );
}
