import { useEffect, useState } from 'react';
import {
  GoogleSignin,
  statusCodes,
  isErrorWithCode,
  isSuccessResponse,
} from '@react-native-google-signin/google-signin';
import { router } from 'expo-router';
import { supabase } from '@/services/supabaseClient';
import { configureGoogleSignIn } from '@/services/googleAuth';
import { AlertService } from '@/components/CustomAlert';

export function useGoogleSignIn() {
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    configureGoogleSignIn();
  }, []);

  const signInWithGoogle = async () => {
    setGoogleLoading(true);
    try {
      const webClientId = configureGoogleSignIn();
      if (!webClientId) {
        AlertService.alert(
          'Google Sign-In Setup Required',
          'Google Web Client ID is not configured. Please check your configuration.'
        );
        return;
      }

      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();

      if (response?.type === 'cancelled') {
        return;
      }

      let idToken: string | null | undefined = null;
      if (isSuccessResponse(response)) {
        idToken = response.data.idToken;
      } else if (response && 'data' in response && (response as any).data?.idToken) {
        idToken = (response as any).data.idToken;
      } else if (response && (response as any).idToken) {
        idToken = (response as any).idToken;
      }

      if (!idToken) {
        AlertService.alert(
          'Sign-In Incomplete',
          'Could not obtain Google ID token. Please verify your Google Cloud Console configuration.'
        );
        return;
      }

      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: idToken,
      });

      if (error) {
        AlertService.alert('Google Sign-In Failed', error.message);
      } else if (data?.session) {
        router.replace('/(tabs)');
      } else if (data?.user) {
        AlertService.alert('Sign-In Successful', 'Please check your email to complete verification if required.');
      } else {
        AlertService.alert('Google Sign-In Incomplete', 'Unable to start session. Please try again.');
      }
    } catch (error: any) {
      const errorString =
        typeof error === 'string'
          ? error
          : typeof error?.message === 'string'
          ? error.message
          : String(error ?? '');

      const isCode10 =
        error?.code === 10 ||
        error?.code === '10' ||
        String(error?.code) === '10' ||
        error?.code === 'DEVELOPER_ERROR' ||
        errorString.includes('10') ||
        errorString.toLowerCase().includes('developer error') ||
        errorString.toLowerCase().includes('developer_error');

      const genericErrorMessage =
        (typeof error === 'string' ? error : typeof error?.message === 'string' ? error.message : '') ||
        'An unexpected error occurred during Google Sign-In.';

      if (isErrorWithCode(error)) {
        switch (error.code) {
          case statusCodes.SIGN_IN_CANCELLED:
            break;
          case statusCodes.IN_PROGRESS:
            AlertService.alert('Sign-In In Progress', 'Google Sign-In is already in progress.');
            break;
          case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
            AlertService.alert(
              'Play Services Unavailable',
              'Google Play Services is not available or outdated on this device. Please update Play Services and try again.'
            );
            break;
          default:
            if (isCode10) {
              AlertService.alert(
                'Configuration Error (Code 10)',
                'Developer Error: Check that the SHA-1 fingerprint (5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25) and package name (com.lalex.finscholar) match your Google Cloud Console Android Client ID.'
              );
            } else {
              AlertService.alert('Google Sign-In Error', genericErrorMessage);
            }
        }
      } else if (isCode10) {
        AlertService.alert(
          'Configuration Error (Code 10)',
          'Developer Error: Check that the SHA-1 fingerprint (5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25) and package name (com.lalex.finscholar) match your Google Cloud Console Android Client ID.'
        );
      } else {
        AlertService.alert('Google Sign-In Error', genericErrorMessage);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return { googleLoading, signInWithGoogle };
}
