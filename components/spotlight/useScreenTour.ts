import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { SpotlightStep } from './types';
import { useSpotlight } from './SpotlightProvider';
import { OnboardingService } from '@/services/OnboardingService';
import { shouldStartTour } from '@/utils/onboardingProgress';

/**
 * Runs a short tour the first time a screen is opened, then never again.
 *
 * `ready` lets a screen wait until the control it wants to point at is
 * actually on screen (data loaded, empty state resolved). Every tour also waits
 * until first-run onboarding is `'done'`, and `focusTick` re-arms the check
 * when the screen regains focus after onboarding pops.
 */
export function useScreenTour(key: string, steps: SpotlightStep[], ready: boolean = true) {
    const { startTour, isTourActive } = useSpotlight();
    const attempted = useRef(false);
    const focused = useRef(false);
    const [focusTick, setFocusTick] = useState(0);

    useFocusEffect(
        useCallback(() => {
            focused.current = true;
            setFocusTick((t) => t + 1);
            return () => {
                focused.current = false;
            };
        }, [])
    );

    useEffect(() => {
        if (attempted.current || !ready || isTourActive) return;

        let cancelled = false;
        // Small delay so the screen has settled and we are not fighting the
        // navigation transition for the measurement.
        const timer = setTimeout(async () => {
            if (cancelled || attempted.current) return;
            const [seen, introState] = await Promise.all([
                OnboardingService.hasSeenTour(key),
                OnboardingService.getIntroState(),
            ]);
            if (cancelled) return;
            if (!shouldStartTour({ ready, seen, focused: focused.current, introState, tourActive: isTourActive })) {
                return;
            }
            attempted.current = true;
            startTour(steps, { key });
        }, 700);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [key, steps, ready, isTourActive, startTour, focusTick]);
}
