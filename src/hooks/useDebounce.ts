import { useEffect, useState } from 'react';

/**
 * Delays updating a value until `delayMs` has passed without changes.
 * Keeps text inputs responsive while avoiding expensive filtering/queries on every keystroke.
 */
export function useDebounce<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
