import { useCallback, useState } from 'react';

/**
 * Tracks optimistic pending keys for resource mutations and automatically handles
 * immediate visual state + rollback error surfacing if an action fails.
 */
export function useOptimisticPending() {
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const runOptimistic = useCallback(
    <T extends { ok: boolean; error?: string }>(
      key: string,
      action: () => T,
      onError?: (err: string) => void,
      settleMs = 260
    ): T => {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      const result = action();
      if (!result.ok) {
        // Roll back pending visual state immediately on error
        setPendingIds((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
        onError?.(result.error ?? 'Operation failed');
      } else {
        window.setTimeout(() => {
          setPendingIds((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }, settleMs);
      }
      return result;
    },
    []
  );

  const isPending = useCallback((key: string) => pendingIds.has(key), [pendingIds]);

  return { isPending, runOptimistic };
}
