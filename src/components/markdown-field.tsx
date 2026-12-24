import clsx from 'clsx';
import { useState } from 'react';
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
};

/** Plain Markdown with a preview. The box grows with the text. */
export function MarkdownField({ label, value, onChange, error, autoFocus, tall }: Props) {
  const [preview, setPreview] = useState(false);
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
