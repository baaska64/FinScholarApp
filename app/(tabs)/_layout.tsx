import { Tabs, router } from 'expo-router';
import CustomTabBar from '@/components/CustomTabBar';
import { useEffect, useRef } from 'react';
import { InteractionManager } from 'react-native';
import { OnboardingService } from '@/services/OnboardingService';
import { supabase } from '@/services/supabaseClient';
import { ALL_TOUR_KEYS } from '@/constants/tours';
import { shouldPresentIntro } from '@/utils/onboardingProgress';

/**
 * Presents the first-run onboarding modal only once the student has cleared
 * Welcome/Login and landed on the actual app tabs. Uses the memoised install
 * classifier so widget deep links that bypass `app/index.tsx` are covered too.
 */
function useIntroGate() {
  const presentedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let interactionHandle: ReturnType<typeof InteractionManager.runAfterInteractions> | null = null;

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
      if (cancelled) return;

      if (shouldPresentIntro({ state, alreadyPresented: presentedRef.current })) {
        presentedRef.current = true;
        interactionHandle = InteractionManager.runAfterInteractions(() => {
          if (!cancelled) {
            router.push('/onboarding');
          }
        });
      }
    })();

    return () => {
      cancelled = true;
      interactionHandle?.cancel?.();
    };
  }, []);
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
