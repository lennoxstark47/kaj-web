import { ApiError } from './client';

/** Splits an error into messages beside fields on this form, and one for the form itself. */
export function formErrors(error: Error | null, names: string[]) {
  if (!error) return { fields: {} as Record<string, string>, form: undefined };
  const all = error instanceof ApiError ? error.fields : {};
  const fields = Object.fromEntries(Object.entries(all).filter(([name]) => names.includes(name)));
  return { fields, form: Object.keys(fields).length > 0 ? undefined : error.message };
}
