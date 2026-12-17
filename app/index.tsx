import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { readStoredAuthSession } from '../services/supabaseClient';
import { OnboardingService } from '../services/OnboardingService';
import { ALL_TOUR_KEYS } from '../constants/tours';
import { hasStoredSession, launchRoute, type LaunchRoute } from '../utils/guestEntry';

/**
 * Decides the first screen from local storage only.
 *
 * This used to wait for the auth client's `INITIAL_SESSION` with a 3 s safety
 * timer. When the access token had expired (any launch an hour or more after
 * the last), auth-js refreshes it over the network *before* emitting that
 * event, retrying for up to 30 s on a weak connection, so the timer won and a
 * signed-in student landed on Welcome — what looked like a random logout. The
 * stored session already says whether someone is signed in; the token refresh
 * carries on in the background, and a genuinely dead session still ends in
 * SIGNED_OUT from the client.
 */
export default function Index() {
  const [route, setRoute] = useState<LaunchRoute | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [storedSession, guestEnteredAt] = await Promise.all([
        readStoredAuthSession(),
        OnboardingService.getGuestEnteredAt(),
      ]);
      const hasSession = hasStoredSession(storedSession);

      // Classify the install once before auth or cloud sync can write a local
      // ledger. Fresh installs are marked pending so onboarding pops up only
      // after they pass Welcome/Login and reach `/(tabs)`.
      await OnboardingService.classifyInstall({ hasSession, tourKeys: ALL_TOUR_KEYS });

      if (!cancelled) setRoute(launchRoute({ hasSession, guestEnteredAt }));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!route) {
    return (
      <View className="flex-1 justify-center items-center bg-slate-900">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  return <Redirect href={route} />;
}
