import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Platform,
  ScrollView,
  Animated,
  ActivityIndicator,
  KeyboardAvoidingView,
  useWindowDimensions,
  Easing,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from 'nativewind';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setStatusBarStyle } from 'expo-status-bar';
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Rect, Circle, Path } from 'react-native-svg';
import { supabase } from '@/services/supabaseClient';
import { AlertService } from '@/components/CustomAlert';
import { getTheme, getBrand, Radius } from '@/constants/Theme';
import GoogleIcon from '@/components/auth/GoogleIcon';
import { useGoogleSignIn } from '@/components/auth/useGoogleSignIn';
import { OnboardingService } from '@/services/OnboardingService';

export default function LoginScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [isLogin, setIsLogin] = useState(mode !== 'signup');
  const [showPassword, setShowPassword] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);

  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = getTheme(isDark);
  const brand = getBrand(isDark);
  const insets = useSafeAreaInsets();
  const { width: SCREEN_W } = useWindowDimensions();

  const { googleLoading, signInWithGoogle } = useGoogleSignIn();
  const busy = loading || googleLoading;

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
    }, [])
  );

  const enterAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, []);

  async function handleResetPassword() {
    if (!email.trim()) {
      AlertService.alert('Missing Email', 'Please enter your email address in the field above to reset your password.');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    if (error) {
      AlertService.alert('Reset Failed', error.message);
    } else {
      AlertService.alert('Email Sent', 'Check your inbox for the password reset link!');
    }
    setLoading(false);
  }

  async function handleAuth() {
    if (!email.trim() || !password) {
      AlertService.alert('Missing Details', 'Please enter both your email and password.');
      return;
    }
    setLoading(true);
    if (isLogin) {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        AlertService.alert('Login Failed', error.message);
      } else {
        router.replace('/(tabs)');
      }
    } else {
      const { error } = await supabase.auth.signUp({ email: email.trim(), password });
      if (error) {
        AlertService.alert('Signup Failed', error.message);
      } else {
        AlertService.alert('Signup Successful', 'Please check your email for the verification link!');
      }
    }
    setLoading(false);
  }

  const heroH = insets.top + 162;
  const curveDepth = 26;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(32, insets.bottom + 16) }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          {/* ══ COMPACT AZURE BRAND HEADER ═══════════════════════════════════ */}
          <View style={{ height: heroH, width: '100%', overflow: 'hidden' }}>
            <Svg
              width={SCREEN_W}
              height={heroH}
              viewBox={`0 0 ${SCREEN_W} ${heroH}`}
              style={{ position: 'absolute', top: 0, left: 0 }}
            >
              <Defs>
                <LinearGradient id="loginSky" x1="0" y1="0" x2="0.15" y2="1">
                  <Stop offset="0%" stopColor={brand.heroFrom} />
                  <Stop offset="100%" stopColor={brand.heroTo} />
                </LinearGradient>
                <RadialGradient id="loginBloom" cx="50%" cy="46%" r="44%">
                  <Stop offset="0%" stopColor="#8ce0ff" stopOpacity={isDark ? '0.24' : '0.38'} />
                  <Stop offset="100%" stopColor={brand.heroTo} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width={SCREEN_W} height={heroH} fill="url(#loginSky)" />
              <Circle cx={SCREEN_W * 0.5} cy={insets.top + 74} r={140} fill="url(#loginBloom)" />
              <Circle cx={SCREEN_W * 0.94} cy={insets.top + 12} r={82} fill="rgba(255,255,255,0.06)" />
              <Path
                d={`M 0 ${heroH - curveDepth} Q ${SCREEN_W / 2} ${heroH - curveDepth * 2.1} ${SCREEN_W} ${heroH - curveDepth} L ${SCREEN_W} ${heroH + 2} L 0 ${heroH + 2} Z`}
                fill={theme.background}
              />
            </Svg>

            {/* Top bar with Back button */}
            <View
              style={{
                paddingTop: insets.top + 8,
                paddingHorizontal: 16,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <TouchableOpacity
                onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Back to welcome"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: brand.well,
                  borderWidth: 1,
                  borderColor: brand.wellLine,
                }}
              >
                <Ionicons name="chevron-back" size={20} color={brand.onHero} />
              </TouchableOpacity>
            </View>

            {/* Centered typographic header (no mascot — Welcome already introduced Fin) */}
            <View
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 24,
                paddingBottom: curveDepth + 20,
              }}
            >
              <Text
                accessibilityRole="header"
                style={{
                  fontFamily: 'Nunito_900Black',
                  fontSize: 26,
                  letterSpacing: -0.5,
                  color: brand.onHero,
                  textAlign: 'center',
                }}
              >
                {isLogin ? 'Welcome back' : 'Create account'}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: 'Nunito_600SemiBold',
                  fontSize: 13.5,
                  color: brand.onHeroMuted,
                  textAlign: 'center',
                  marginTop: 4,
                }}
              >
                {isLogin ? 'Sync your grades & schedule' : 'Back up your semester across devices'}
              </Text>
            </View>
          </View>

          {/* ══ STRADDLING TACTILE BENTO AUTH CARD ═══════════════════════════ */}
          <Animated.View
            style={{
              width: '100%',
              maxWidth: 460,
              alignSelf: 'center',
              paddingHorizontal: 18,
              marginTop: -28,
              opacity: enterAnim,
              transform: [
                {
                  translateY: enterAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [18, 0],
                  }),
                },
              ],
            }}
          >
            <View
              style={{
                padding: 22,
                borderRadius: Radius['3xl'],
                backgroundColor: theme.surface,
                borderWidth: 1,
                borderColor: theme.cardBorder,
                borderBottomWidth: 2.5,
                borderBottomColor: theme.lip,
              }}
            >
              {/* Sign In / Sign Up segmented switch */}
              <View
                style={{
                  flexDirection: 'row',
                  padding: 4,
                  borderRadius: Radius.lg,
                  backgroundColor: theme.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: theme.cardBorder,
                  marginBottom: 20,
                }}
              >
                <TouchableOpacity
                  onPress={() => setIsLogin(true)}
                  activeOpacity={0.8}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isLogin }}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: Radius.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isLogin ? brand.solid : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: 'Nunito_800ExtraBold',
                      fontSize: 14,
                      color: isLogin ? '#ffffff' : theme.textSecondary,
                    }}
                  >
                    Sign In
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setIsLogin(false)}
                  activeOpacity={0.8}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: !isLogin }}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: Radius.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: !isLogin ? brand.solid : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: 'Nunito_800ExtraBold',
                      fontSize: 14,
                      color: !isLogin ? '#ffffff' : theme.textSecondary,
                    }}
                  >
                    Sign Up
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Email */}
              <View style={{ marginBottom: 14 }}>
                <Text
                  style={{
                    fontFamily: 'Nunito_800ExtraBold',
                    fontSize: 11,
                    textTransform: 'uppercase',
                    letterSpacing: 0.9,
                    color: theme.textTertiary,
                    marginBottom: 7,
                    marginLeft: 2,
                  }}
                >
                  Email
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 14,
                    height: 50,
                    borderRadius: Radius.lg,
                    borderWidth: 1.5,
                    backgroundColor: theme.inputBg,
                    borderColor: emailFocused ? brand.solid : theme.inputBorder,
                  }}
                >
                  <Ionicons
                    name="mail-outline"
                    size={18}
                    color={emailFocused ? brand.solid : theme.textTertiary}
                    style={{ marginRight: 10 }}
                  />
                  <TextInput
                    style={{
                      flex: 1,
                      fontSize: 15,
                      fontFamily: 'Nunito_600SemiBold',
                      color: theme.text,
                      padding: 0,
                    }}
                    onChangeText={setEmail}
                    value={email}
                    placeholder="student@university.edu"
                    placeholderTextColor={theme.textTertiary}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    onFocus={() => setEmailFocused(true)}
                    onBlur={() => setEmailFocused(false)}
                    textContentType="username"
                    autoComplete="username"
                    importantForAutofill="yes"
                    nativeID="email"
                    accessibilityLabel="Email address"
                  />
                </View>
              </View>

              {/* Password */}
              <View style={{ marginBottom: 4 }}>
                <Text
                  style={{
                    fontFamily: 'Nunito_800ExtraBold',
                    fontSize: 11,
                    textTransform: 'uppercase',
                    letterSpacing: 0.9,
                    color: theme.textTertiary,
                    marginBottom: 7,
                    marginLeft: 2,
                  }}
                >
                  Password
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 14,
                    height: 50,
                    borderRadius: Radius.lg,
                    borderWidth: 1.5,
                    backgroundColor: theme.inputBg,
                    borderColor: passwordFocused ? brand.solid : theme.inputBorder,
                  }}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={18}
                    color={passwordFocused ? brand.solid : theme.textTertiary}
                    style={{ marginRight: 10 }}
                  />
                  <TextInput
                    style={{
                      flex: 1,
                      fontSize: 15,
                      fontFamily: 'Nunito_600SemiBold',
                      color: theme.text,
                      padding: 0,
                    }}
                    onChangeText={setPassword}
                    value={password}
                    secureTextEntry={!showPassword}
                    placeholder="••••••••"
                    placeholderTextColor={theme.textTertiary}
                    autoCapitalize="none"
                    onFocus={() => setPasswordFocused(true)}
                    onBlur={() => setPasswordFocused(false)}
                    textContentType={isLogin ? 'password' : 'newPassword'}
                    autoComplete={isLogin ? 'current-password' : 'new-password'}
                    importantForAutofill="yes"
                    nativeID="password"
                    accessibilityLabel="Password"
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword(!showPassword)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={19}
                      color={theme.textTertiary}
                    />
                  </TouchableOpacity>
                </View>

                {isLogin && (
                  <TouchableOpacity
                    onPress={handleResetPassword}
                    disabled={busy}
                    activeOpacity={0.7}
                    style={{ alignSelf: 'flex-end', paddingVertical: 8, marginTop: 2 }}
                  >
                    <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 13, color: brand.ink }}>
                      Forgot password?
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Primary Submit Button */}
              <TouchableOpacity
                onPress={handleAuth}
                disabled={busy}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={isLogin ? 'Sign In' : 'Create Account'}
                style={{
                  marginTop: isLogin ? 10 : 18,
                  height: 52,
                  borderRadius: Radius.xl,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  backgroundColor: brand.solid,
                  borderBottomWidth: 3,
                  borderBottomColor: brand.heroTo,
                  opacity: busy ? 0.7 : 1,
                }}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <>
                    <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15.5, color: '#ffffff' }}>
                      {isLogin ? 'Sign In' : 'Create Account'}
                    </Text>
                    <Ionicons name="arrow-forward" size={17} color="#ffffff" />
                  </>
                )}
              </TouchableOpacity>

              {/* Divider */}
              <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 18 }}>
                <View style={{ flex: 1, height: 1, backgroundColor: theme.cardBorder }} />
                <Text
                  style={{
                    marginHorizontal: 12,
                    fontFamily: 'Nunito_700Bold',
                    fontSize: 11.5,
                    color: theme.textTertiary,
                    textTransform: 'uppercase',
                    letterSpacing: 0.8,
                  }}
                >
                  or
                </Text>
                <View style={{ flex: 1, height: 1, backgroundColor: theme.cardBorder }} />
              </View>

              {/* Continue with Google */}
              <TouchableOpacity
                onPress={signInWithGoogle}
                disabled={busy}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
                style={{
                  height: 50,
                  borderRadius: Radius.xl,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  backgroundColor: isDark ? theme.surfaceSecondary : '#ffffff',
                  borderWidth: 1.5,
                  borderColor: theme.cardBorder,
                  borderBottomWidth: 2.5,
                  borderBottomColor: theme.lip,
                  opacity: googleLoading ? 0.7 : 1,
                }}
              >
                {googleLoading ? (
                  <ActivityIndicator color={brand.solid} size="small" />
                ) : (
                  <>
                    <GoogleIcon size={19} />
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: theme.text }}>
                      Continue with Google
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* Offline Guest escape hatch — remembered like Welcome's, so the
                next launch opens the app instead of Welcome. */}
            <TouchableOpacity
              onPress={async () => {
                await OnboardingService.markGuestEntered();
                router.replace('/(tabs)');
              }}
              disabled={busy}
              activeOpacity={0.7}
              style={{ marginTop: 14, paddingVertical: 12, alignItems: 'center' }}
            >
              <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 13.5, color: theme.textSecondary }}>
                Continue without an account
              </Text>
            </TouchableOpacity>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
