import { useCallback, useRef } from 'react';

/**
 * Coordinates voluntary navigation protection across screens using a ref
 * so registering/clearing a guard never causes parent state updates or render loops.
 */
export function useLeaveGuard() {
  const current = useRef(null);

  const registerLeaveGuard = useCallback((guard) => {
    if (typeof guard !== 'function') {
      current.current = null;
      return () => {};
    }
    current.current = guard;
    return () => {
      if (current.current === guard) {
        current.current = null;
      }
    };
  }, []);

  const requestLeave = useCallback((go) => {
    const guard = current.current;
    if (guard) {
      guard(go);
    } else {
      go();
    }
  }, []);

  return { registerLeaveGuard, requestLeave };
}

export default useLeaveGuard;

