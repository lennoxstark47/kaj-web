import { useEffect, useState } from 'react';

/** The value once it has been the same for a moment, so that not every letter asks the server. */
export function useLater<T>(value: T, ms = 500): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
