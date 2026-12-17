import React, { useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  Animated,
  ActivityIndicator,
  useWindowDimensions,
  Easing,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from 'nativewind';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setStatusBarStyle } from 'expo-status-bar';
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Rect, Circle, Path } from 'react-native-svg';
import { getTheme, getBrand, Radius } from '@/constants/Theme';
import GoogleIcon from '@/components/auth/GoogleIcon';
import { useGoogleSignIn } from '@/components/auth/useGoogleSignIn';
import { OnboardingService } from '@/services/OnboardingService';

const HERO_FIN = require('../assets/images/fin-hero-2d.png');

export default function WelcomeScreen() {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = getTheme(isDark);
  const brand = getBrand(isDark);
  const insets = useSafeAreaInsets();
  const { width: SCREEN_W, height: SCREEN_H } = useWindowDimensions();

  const { googleLoading, signInWithGoogle } = useGoogleSignIn();

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
    }, [])
  );

  // Subtle ambient float + entrance settle (native driver only)
  const mascotFloat = useRef(new Animated.Value(0)).current;
  const heroEnter = useRef(new Animated.Value(0)).current;
  const sheetEnter = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(heroEnter, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(sheetEnter, {
        toValue: 1,
        duration: 480,
        delay: 70,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(mascotFloat, {
          toValue: -7,
          duration: 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(mascotFloat, {
          toValue: 0,
          duration: 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    floatLoop.start();
    return () => floatLoop.stop();
  }, []);

  const heroH = Math.max(300, Math.min(SCREEN_H * 0.52, 430));
  const finSize = Math.min(SCREEN_W * 0.44, heroH * 0.5, 196);
  const curveDepth = 30;

  return (
    <View style={{ flex: 1, backgroundColor: theme.surface }}>
      {/* ══ AZURE BRAND HERO STAGE ════════════════════════════════════════════ */}
      <View style={{ height: heroH, width: '100%', overflow: 'hidden' }}>
        <Svg
          width={SCREEN_W}
          height={heroH}
          viewBox={`0 0 ${SCREEN_W} ${heroH}`}
          style={{ position: 'absolute', top: 0, left: 0 }}
        >
          <Defs>
            <LinearGradient id="welcomeSky" x1="0" y1="0" x2="0.15" y2="1">
              <Stop offset="0%" stopColor={brand.heroFrom} />
              <Stop offset="100%" stopColor={brand.heroTo} />
            </LinearGradient>
            <RadialGradient id="welcomeBloom" cx="50%" cy="46%" r="42%">
              <Stop offset="0%" stopColor="#8ce0ff" stopOpacity={isDark ? '0.28' : '0.42'} />
              <Stop offset="55%" stopColor="#45a8ff" stopOpacity={isDark ? '0.09' : '0.14'} />
              <Stop offset="100%" stopColor={brand.heroTo} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width={SCREEN_W} height={heroH} fill="url(#welcomeSky)" />
          <Circle cx={SCREEN_W * 0.5} cy={heroH * 0.44} r={SCREEN_W * 0.44} fill="url(#welcomeBloom)" />
          {/* Quiet ambient circles matching HeroBackdrop motif */}
          <Circle cx={SCREEN_W * 0.92} cy={insets.top + 18} r={96} fill="rgba(255,255,255,0.06)" />
          <Circle cx={SCREEN_W * 0.06} cy={heroH * 0.72} r={68} fill="rgba(255,255,255,0.045)" />
          {/* Rising curved canvas horizon — matches Onboarding Slide 1 & Dashboard */}
          <Path
            d={`M 0 ${heroH - curveDepth} Q ${SCREEN_W / 2} ${heroH - curveDepth * 2.15} ${SCREEN_W} ${heroH - curveDepth} L ${SCREEN_W} ${heroH + 2} L 0 ${heroH + 2} Z`}
            fill={theme.surface}
          />
        </Svg>

        <Animated.View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingTop: insets.top + 10,
            paddingBottom: curveDepth + 14,
            opacity: heroEnter,
            transform: [
              {
                translateY: heroEnter.interpolate({
                  inputRange: [0, 1],
                  outputRange: [14, 0],
                }),
              },
            ],
          }}
        >
          <Animated.View style={{ transform: [{ translateY: mascotFloat }] }}>
            <Image
              source={HERO_FIN}
              style={{ width: finSize, height: finSize }}
              resizeMode="contain"
              accessibilityLabel="Fin, the FinScholar dolphin mascot"
            />
          </Animated.View>

          <Text
            style={{
              fontFamily: 'Nunito_900Black',
              fontSize: 32,
              letterSpacing: -0.6,
              color: brand.onHero,
              marginTop: 6,
              textAlign: 'center',
            }}
          >
            FinScholar
          </Text>
          <Text
            style={{
              fontFamily: 'Nunito_600SemiBold',
              fontSize: 14,
              color: brand.onHeroMuted,
              marginTop: 3,
              textAlign: 'center',
            }}
          >
            Grades, schedules & study — offline-first.
          </Text>
        </Animated.View>
      </View>

      {/* ══ TACTILE BENTO ENTRY SHEET ═════════════════════════════════════════ */}
      <Animated.View
        style={{
          flex: 1,
          width: '100%',
          maxWidth: 460,
          alignSelf: 'center',
          paddingHorizontal: 24,
          paddingTop: 4,
          paddingBottom: Math.max(24, insets.bottom + 14),
          justifyContent: 'space-between',
          opacity: sheetEnter,
          transform: [
            {
              translateY: sheetEnter.interpolate({
                inputRange: [0, 1],
                outputRange: [20, 0],
              }),
            },
          ],
        }}
      >
        <View>
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: 'Nunito_900Black',
              fontSize: 24,
              letterSpacing: -0.4,
              color: theme.text,
              textAlign: 'center',
            }}
          >
            Ready for a calmer semester?
          </Text>
          <Text
            style={{
              fontFamily: 'Nunito_400Regular',
              fontSize: 14,
              lineHeight: 20,
              color: theme.textSecondary,
              textAlign: 'center',
              marginTop: 6,
              marginBottom: 24,
            }}
          >
            Sign in for cloud backup across devices, or jump straight in offline.
          </Text>

          {/* Primary CTA: Continue with Google (first-class, 1 tap) */}
          <TouchableOpacity
            onPress={signInWithGoogle}
            disabled={googleLoading}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            style={{
              height: 54,
              borderRadius: Radius.xl,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 11,
              backgroundColor: isDark ? theme.surfaceSecondary : '#ffffff',
              borderWidth: 1.5,
              borderColor: isDark ? theme.cardBorder : '#d6d9e8',
              borderBottomWidth: 3,
              borderBottomColor: theme.lip,
              opacity: googleLoading ? 0.7 : 1,
              marginBottom: 12,
            }}
          >
            {googleLoading ? (
              <ActivityIndicator size="small" color={brand.solid} />
            ) : (
              <>
                <GoogleIcon size={20} />
                <Text
                  style={{
                    fontFamily: 'Nunito_800ExtraBold',
                    fontSize: 15.5,
                    color: theme.text,
                  }}
                >
                  Continue with Google
                </Text>
              </>
            )}
          </TouchableOpacity>

          {/* Secondary CTA: Offline-first guest entry */}
          <TouchableOpacity
            onPress={async () => {
              await OnboardingService.markGuestEntered();
              router.replace('/(tabs)');
            }}
            disabled={googleLoading}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Continue without an account"
            style={{
              height: 52,
              borderRadius: Radius.xl,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              backgroundColor: brand.wash,
              borderWidth: 1,
              borderColor: brand.washLine,
              borderBottomWidth: 2.5,
              borderBottomColor: isDark ? theme.lip : brand.washLine,
            }}
          >
            <Ionicons name="phone-portrait-outline" size={17} color={brand.ink} />
            <Text
              style={{
                fontFamily: 'Nunito_800ExtraBold',
                fontSize: 15,
                color: brand.ink,
              }}
            >
              Continue without an account
            </Text>
          </TouchableOpacity>

          {/* Quiet Email Auth Row */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              marginTop: 18,
            }}
          >
            <TouchableOpacity
              onPress={() => router.push({ pathname: '/login', params: { mode: 'signin' } })}
              disabled={googleLoading}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Sign in with email"
            >
              <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 13.5, color: theme.textSecondary }}>
                Sign in with email
              </Text>
            </TouchableOpacity>

            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.cardBorder }} />

            <TouchableOpacity
              onPress={() => router.push({ pathname: '/login', params: { mode: 'signup' } })}
              disabled={googleLoading}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Create an account with email"
            >
              <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 13.5, color: brand.ink }}>
                Create account
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text
          style={{
            fontFamily: 'Nunito_400Regular',
            fontSize: 11.5,
            lineHeight: 16,
            color: theme.textTertiary,
            textAlign: 'center',
            paddingHorizontal: 8,
            marginTop: 12,
          }}
        >
          Saved on your phone first. Signing in later adds cloud backup — nothing you enter now is lost.
        </Text>
      </Animated.View>
    </View>
  );
}
