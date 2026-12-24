import { useState } from 'react';

/**
 * The one-time token from the address, after the #. Browsers never send that part to a server, so
 * it stays out of logs.
 */
export function useLinkToken() {
  const [token] = useState(() => window.location.hash.slice(1));
  return token;
}
