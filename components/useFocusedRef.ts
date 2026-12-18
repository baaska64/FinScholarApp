import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * A ref that is true while this screen is focused.
 *
 * Tabs stay mounted, and each one subscribes to ledger changes and reloads on
 * them — so every save anywhere made every tab re-read and re-parse the whole
 * ledger and re-render, five of them off screen. Each tab already reloads when
 * it gains focus, so a hidden tab can skip the change and catch up then; this
 * is what its listener checks.
 */
export function useFocusedRef() {
    const focused = useRef(false);
    useFocusEffect(
        useCallback(() => {
            focused.current = true;
            return () => {
                focused.current = false;
            };
        }, []),
    );
    return focused;
}
