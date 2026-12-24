import clsx from 'clsx';
import { useId, type ComponentProps, type ReactNode } from 'react';

type FieldProps = {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  className?: string;
  children: (control: {
    id: string;
    'aria-invalid': true | undefined;
    'aria-describedby': string | undefined;
  }) => ReactNode;
};

/** A label, a control, and a hint or an error that screen readers connect to it. */
export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={clsx('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={id} className="text-body-sm-strong text-text-subtle">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': note ? `${id}-note` : undefined,
      })}
      {note && (
        <p
          id={`${id}-note`}
          className={error ? 'text-body-sm-strong text-red-600' : 'text-body-sm text-text-subtlest'}
        >
          {note}
        </p>
      )}
    </div>
  );
}

// The 2px edge is a shadow, so the text doesn't move when it appears.
export const controlStyle =
  'h-9 w-full rounded-6 border border-line-strong bg-bg-surface px-3 text-body-md text-text-default hover:bg-bg-hover disabled:border-line disabled:bg-bg-hover disabled:text-line-strong focus:border-brand-600 focus:bg-bg-surface focus:shadow-[inset_0_0_0_1px_var(--color-brand-600)] focus:outline-none aria-invalid:border-red-600 aria-invalid:shadow-[inset_0_0_0_1px_var(--color-red-600)]';

type TextFieldProps = Omit<ComponentProps<'input'>, 'id'> &
  Pick<FieldProps, 'label' | 'error' | 'hint'> & { inputClassName?: string };

export function TextField({
  label,
  error,
  hint,
  className,
  inputClassName,
  ...input
}: TextFieldProps) {
  return (
    <Field label={label} error={error} hint={hint} {...(className ? { className } : {})}>
      {(control) => (
        <input {...control} {...input} className={clsx(controlStyle, inputClassName)} />
      )}
    </Field>
  );
}
