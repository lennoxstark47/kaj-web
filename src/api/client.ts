import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from './schema';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }

  /** Messages for single fields, by field name. */
  get fields(): Record<string, string> {
    return (this.details.fields ?? {}) as Record<string, string>;
  }
}

const offline = () =>
  new ApiError(0, 'offline', "Kaj can't be reached. Check your connection, then try again.");

const checks: Middleware = {
  onRequest({ request }) {
    // A page on another site can't send this header, so the server knows the request is ours.
    request.headers.set('x-kaj-request', '1');
    return request;
  },
  async onResponse({ response }) {
    if (response.ok) return undefined;
    const body = (await response.json().catch(() => null)) as {
      error?: { code: string; message: string; details?: Record<string, unknown> };
    } | null;
    // A server on the way refuses a file that is too large before Kaj sees it.
    if (!body?.error && response.status === 413) {
      throw new ApiError(413, 'too_large', 'This is too large to send.');
    }
    if (!body?.error) throw offline();
    throw new ApiError(response.status, body.error.code, body.error.message, body.error.details);
  },
  onError: () => offline(),
};

export const api = createClient<paths>({ baseUrl: window.location.origin });
api.use(checks);

/** openapi-fetch returns { data }. Errors have already been thrown above. */
export async function read<T>(call: Promise<{ data?: T }>): Promise<T> {
  return (await call).data as T;
}
