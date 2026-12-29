import clsx from 'clsx';
import { lazy, Suspense, useId, type Ref } from 'react';
import type { Attachment } from '../api/queries';
import { PlainField } from './plain-field';

export type MarkdownFieldProps = {
  label: string;
  /** Markdown. */
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  /** Start typing here at once. */
  autoFocus?: boolean;
  /** For a description by itself on a page. */
  tall?: boolean;
  /** One line until it is used, as for a comment. The label is then only for screen readers. */
  brief?: boolean;
  onBlur?: () => void;
  /** Ctrl or Cmd with Enter. */
  onSubmit?: () => void;
  handle?: Ref<MarkdownHandle>;
  /** Adds a file to the issue. Empty where that isn't possible. */
  upload?: ((file: File) => Promise<Attachment>) | null;
};

/** What something outside the field can do in it. */
export type MarkdownHandle = {
  /** Puts lines at the end, and the cursor after the first of them. */
  add: (lines: string) => void;
  /** Goes to the first of these words that is in the text, if any is. */
  show: (words: string[]) => boolean;
  focusEnd: () => void;
  focused: () => boolean;
};

// The editor is large, so pages that only show text don't wait for it. Without it, Markdown can still
// be typed.
const Editor = lazy(() =>
  import('../editor/rich-field').catch(() => ({ default: WithLabel as never })),
);
function WithLabel(props: MarkdownFieldProps) {
  return (
    <div className="flex flex-col gap-1">
      {!props.brief && <span className="text-body-sm-strong text-text-subtle">{props.label}</span>}
      <PlainField {...props} />
    </div>
  );
}

/** Text with a toolbar, kept as Markdown. */
export function MarkdownField(props: MarkdownFieldProps) {
  const id = useId();
  const { label, tall, brief } = props;
  return (
    <Suspense
      fallback={
        <div className="flex w-full flex-col gap-1" aria-busy aria-labelledby={id}>
          <span id={id} className={brief ? 'sr-only' : 'text-body-sm-strong text-text-subtle'}>
            {label}
          </span>
          <div
            className={clsx(
              'rounded-6 border border-line-strong',
              brief ? 'min-h-10' : tall ? 'min-h-60' : 'min-h-32',
            )}
          />
        </div>
      }
    >
      <Editor {...props} />
    </Suspense>
  );
}
