import { Tabs, router, useFocusEffect } from 'expo-router';
import CustomTabBar from '@/components/CustomTabBar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { InteractionManager } from 'react-native';
import { OnboardingService } from '@/services/OnboardingService';
import { supabase } from '@/services/supabaseClient';
import { ALL_TOUR_KEYS } from '@/constants/tours';
import { IntroState, shouldPresentIntro } from '@/utils/onboardingProgress';

/**
 * Presents the first-run onboarding modal only once the student has cleared
 * Welcome/Login and landed on the actual app tabs. Uses the memoised install
 * classifier so widget deep links that bypass `app/index.tsx` are covered too.
 *
 * Waits for the tabs to be *focused*, not just mounted: the root layout's
 * `initialRouteName: '(tabs)'` mounts this layout beneath index/welcome on a
 * cold start, and presenting on mount put the intro over Welcome.
 */
function useIntroGate() {
    const presentedRef = useRef(false);
    const [introState, setIntroState] = useState<IntroState | null>(null);
    const [tabsFocused, setTabsFocused] = useState(false);

    useFocusEffect(
        useCallback(() => {
            setTabsFocused(true);
            return () => setTabsFocused(false);
        }, [])
    );

    useEffect(() => {
        let cancelled = false;
        (async () => {
            let hasSession = false;
            try {
                const { data } = await supabase.auth.getSession();
                hasSession = Boolean(data?.session);
            } catch {}

            const state = await OnboardingService.classifyInstall({
                hasSession,
                tourKeys: ALL_TOUR_KEYS,
            });
            if (!cancelled) setIntroState(state);
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (!introState) return;
        if (!shouldPresentIntro({ state: introState, alreadyPresented: presentedRef.current, tabsFocused })) return;

        let cancelled = false;
        const handle = InteractionManager.runAfterInteractions(() => {
            // Marked here, not before scheduling: if focus is lost before this
            // runs, the next focus must still be able to present.
            if (cancelled || presentedRef.current) return;
            presentedRef.current = true;
            router.push('/onboarding');
        });
        return () => {
            cancelled = true;
            handle?.cancel?.();
        };
    }, [introState, tabsFocused]);
}

export default function TabLayout() {
  useIntroGate();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
      }}
      tabBar={(props) => <CustomTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="grades" options={{ title: 'Grades' }} />
      <Tabs.Screen name="schedule" options={{ title: 'Schedule' }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar' }} />
      <Tabs.Screen name="requirements" options={{ title: 'Tasks' }} />
      <Tabs.Screen name="flashcards" options={{ title: 'Study' }} />
      <Tabs.Screen
        name="profile"
        options={{
          href: null, // Hides from tab bar but keeps routable
        }}
      />
      <Tabs.Screen
        name="academic-manager"
        options={{
          href: null, // Hides from tab bar but keeps routable
        }}
      />
    </Tabs>
  );
}
