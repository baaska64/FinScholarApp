import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TextInput,
  ScrollView,
  Animated,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setStatusBarStyle } from 'expo-status-bar';
import { supabase } from '../../services/supabaseClient';
import { router, useFocusEffect } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SyncService, SyncState } from '@/services/SyncService';
import { AlertService } from '@/components/CustomAlert';
import { ChangelogService } from '@/components/ChangelogModal';
import { WidgetPreview } from 'react-native-android-widget';
import { WIDGET_GALLERY, renderWidgetPreview } from '../../widget/WidgetTaskHandler';
import { buildDemoSnapshot } from '../../widget/widgetData';
import { getTheme, getBrand, getTints, Radius } from '@/constants/Theme';
import { OnboardingService } from '@/services/OnboardingService';
import { ThemeService } from '@/services/ThemeService';
import { THEME_OPTIONS, ThemePreference } from '@/utils/themePreference';
import { useSpotlight } from '@/components/spotlight/SpotlightProvider';
import { ALL_TOUR_KEYS, MAIN_TOUR, TOUR_KEYS } from '@/constants/tours';
import { useTabBarHeight } from '@/components/CustomTabBar';
import HeroBackdrop from '@/components/dashboard/HeroBackdrop';
import Card from '@/components/ui/Card';
import PremiumPaywallModal from '@/components/PremiumPaywallModal';
import Constants from 'expo-constants';

const APP_VERSION = Constants.expoConfig?.version ?? '';

interface TintBadge {
  fill: string;
  line: string;
  ink: string;
}

interface SettingsRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  tint: TintBadge;
  label: string;
  subtitle?: string;
  trailingText?: string;
  onPress: () => void;
  chevron?: boolean;
  theme: ReturnType<typeof getTheme>;
}

/** Tactile Bento grouped settings row with domain-tinted squircle badge & subtitle. */
const SettingsRow = ({
  icon,
  tint,
  label,
  subtitle,
  trailingText,
  onPress,
  chevron = true,
  theme,
}: SettingsRowProps) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.72}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={{
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: 16,
    }}
  >
    <View
      style={{
        width: 38,
        height: 38,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tint.fill,
        borderWidth: 1,
        borderColor: tint.line,
      }}
    >
      <Ionicons name={icon} size={19} color={tint.ink} />
    </View>
    <View style={{ flex: 1, marginLeft: 13, marginRight: 8 }}>
      <Text
        numberOfLines={1}
        style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: theme.text }}
      >
        {label}
      </Text>
      {subtitle ? (
        <Text
          numberOfLines={1}
          style={{
            fontFamily: 'Nunito_600SemiBold',
            fontSize: 12,
            color: theme.textSecondary,
            marginTop: 1,
          }}
        >
          {subtitle}
        </Text>
      ) : null}
    </View>
    {trailingText ? (
      <Text
        style={{
          fontFamily: 'Nunito_700Bold',
          fontSize: 12,
          color: theme.textTertiary,
          marginRight: chevron ? 6 : 0,
        }}
      >
        {trailingText}
      </Text>
    ) : null}
    {chevron && <Ionicons name="chevron-forward" size={17} color={theme.textTertiary} />}
  </TouchableOpacity>
);

const RowDivider = ({ color }: { color: string }) => (
  <View style={{ height: 1, backgroundColor: color, marginHorizontal: 16 }} />
);

const SectionLabel = ({ title, theme }: { title: string; theme: ReturnType<typeof getTheme> }) => (
  <Text
    style={{
      fontFamily: 'Nunito_800ExtraBold',
      fontSize: 11.5,
      textTransform: 'uppercase',
      letterSpacing: 1.1,
      color: theme.textTertiary,
      marginBottom: 8,
      marginTop: 22,
      paddingHorizontal: 6,
    }}
  >
    {title}
  </Text>
);

export default function ProfileScreen() {
  const [email, setEmail] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('offline');
  const [syncingNow, setSyncingNow] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);

  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';
  const theme = getTheme(isDark);
  const brand = getBrand(isDark);
  const tints = getTints(isDark);
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const tabBarHeight = useTabBarHeight();

  const [showWidgetPreview, setShowWidgetPreview] = useState(false);
  const [widgetPage, setWidgetPage] = useState(0);
  // One snapshot for the whole gallery — the previews are illustrative, so they
  // show a full day rather than whatever this student happens to have booked.
  const demoSnapshot = useMemo(() => buildDemoSnapshot(), []);
  const galleryPageWidth = Math.round(Math.min(screenW * 0.92, 460));
  const [showThresholdSettings, setShowThresholdSettings] = useState(false);
  const [thresholds, setThresholds] = useState({ high: 21, medium: 10, low: 5 });
  const [data, setData] = useState<any>(null);
  const { startTour } = useSpotlight();

  const [themePref, setThemePref] = useState<ThemePreference>(ThemeService.get());
  useEffect(() => ThemeService.subscribe(setThemePref), []);
  useEffect(() => SyncService.subscribe(setSyncState), []);

  // Own status bar over the azure band, then hand it back on blur.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      setIsPremium(SyncService.getIsPremium());
      AsyncStorage.getItem('grade_ledger_v2_data').then((str) => {
        if (str) {
          const loaded = JSON.parse(str);
          setData(loaded);
          if (loaded.settings?.taskThresholds) {
            setThresholds(loaded.settings.taskThresholds);
          }
        }
      });
      return () => {
        setStatusBarStyle(isDark ? 'light' : 'dark');
      };
    }, [isDark])
  );

  const handleSetTheme = (preference: ThemePreference) => {
    // Wrap in setTimeout to avoid 'React state update on unmounted component' warnings
    // that NativeWind sometimes throws when switching the global theme
    setTimeout(() => {
      ThemeService.set(preference);
    }, 0);
  };

  // Entrance animation
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(14)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 320, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 85, friction: 12, useNativeDriver: true }),
    ]).start();
  }, []);

  const handleSaveThresholds = () => {
    if (data) {
      const nd = JSON.parse(JSON.stringify(data));
      if (!nd.settings) nd.settings = {};
      nd.settings.taskThresholds = thresholds;
      setData(nd);
      SyncService.pushLocalChanges(nd);
    }
    setShowThresholdSettings(false);
  };

  useEffect(() => {
    const applySession = (session: any) => {
      const user = session?.user;
      setEmail(user?.email ?? null);
      const rawName =
        user?.user_metadata?.full_name ||
        user?.user_metadata?.name ||
        (user?.email ? user.email.split('@')[0] : null);
      setDisplayName(rawName);
      setAuthLoaded(true);
    };

    supabase.auth.getSession().then(({ data: { session } }) => applySession(session));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => applySession(session));
    return () => subscription.unsubscribe();
  }, []);

  async function handleManualSync() {
    if (syncingNow) return;
    setSyncingNow(true);
    try {
      await SyncService.flushPendingPush();
      await SyncService.sync();
    } catch {
      // SyncService reports state via subscription
    } finally {
      setSyncingNow(false);
    }
  }

  async function handleLogout() {
    // Pushes are throttled; send the queued ledger while there is still a session.
    await SyncService.flushPendingPush();
    await AsyncStorage.removeItem('grade_ledger_v2_data');
    await AsyncStorage.removeItem('@last_synced_timestamp');
    await SyncService.setPremiumUser(false);
    const { error } = await supabase.auth.signOut();
    if (error) {
      AlertService.alert('Error', error.message);
    } else {
      // Signed out is not the same as having chosen guest mode: start at Welcome.
      await OnboardingService.clearGuestEntry();
      router.replace('/welcome');
    }
  }

  const confirmLogout = () => {
    AlertService.alert(
      'Log out?',
      'Your latest changes will be synced to the cloud first, then removed from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Log Out', style: 'destructive', onPress: handleLogout },
      ]
    );
  };

  const handleReplayIntro = () => {
    router.push({ pathname: '/onboarding', params: { replay: '1' } });
  };

  const handleGuidedTour = async () => {
    // Clear the per-screen nudges too, so the whole walkthrough replays.
    await OnboardingService.resetTours(ALL_TOUR_KEYS);
    router.navigate('/(tabs)');
    // Let the dashboard land before the spotlight starts measuring it.
    setTimeout(() => startTour(MAIN_TOUR, { key: TOUR_KEYS.main }), 400);
  };

  const handleRestoreChecklist = async () => {
    await OnboardingService.restoreChecklist();
    AlertService.alert(
      'Checklist restored',
      'The Getting Started checklist is back on your dashboard. It hides itself once every step is done.',
      [{ text: 'Got it' }]
    );
  };

  const isGuest = authLoaded && !email;
  const headerName = !authLoaded ? 'Loading...' : isGuest ? 'Guest Mode' : displayName || 'Scholar';
  const headerSub = !authLoaded
    ? 'Checking account status'
    : isGuest
      ? 'Stored on this device only'
      : email || '';
  const initialLetter = email ? email.charAt(0).toUpperCase() : '';

  const brandTint: TintBadge = {
    fill: brand.wash,
    line: brand.washLine,
    ink: brand.ink,
  };

  const syncMeta =
    syncState === 'saved'
      ? { label: 'Cloud backup up to date', icon: 'cloud-done-outline' as const, tint: tints.attendance }
      : syncState === 'syncing'
        ? { label: 'Syncing with cloud...', icon: 'cloud-upload-outline' as const, tint: brandTint }
        : syncState === 'conflict'
          ? { label: 'Sync conflict needs review', icon: 'alert-circle-outline' as const, tint: tints.tasks }
          : { label: 'Offline — will sync when online', icon: 'cloud-offline-outline' as const, tint: tints.tools };

  const bandHeight = insets.top + 174;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: tabBarHeight + 28 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* ══ BRAND AZURE HERO BAND ══════════════════════════════════════════ */}
        <View style={{ height: bandHeight, width: '100%' }}>
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
            <HeroBackdrop width={screenW} height={bandHeight} curve={24} motif="bubbles" isDark={isDark} />
          </View>

          <View
            style={{
              width: '100%',
              maxWidth: 800,
              alignSelf: 'center',
              paddingTop: insets.top + 10,
              paddingHorizontal: 18,
            }}
          >
            {/* Top Navigation Bar */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <TouchableOpacity
                  onPress={() => (router.canGoBack() ? router.back() : router.navigate('/(tabs)'))}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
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
                <Text
                  accessibilityRole="header"
                  style={{
                    fontFamily: 'Nunito_900Black',
                    fontSize: 20,
                    letterSpacing: -0.3,
                    color: brand.onHero,
                  }}
                >
                  Settings
                </Text>
              </View>

              {/* Pro status / upgrade pill — mirrors Dashboard app bar */}
              {isPremium ? (
                <View
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: Radius.full,
                    borderWidth: 1,
                    borderColor: brand.wellLine,
                    backgroundColor: brand.well,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: 'Nunito_900Black',
                      fontSize: 11,
                      letterSpacing: 0.8,
                      color: brand.onHero,
                    }}
                  >
                    PRO
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  onPress={() => setShowPaywall(true)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Upgrade to FinScholar Pro"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: Radius.full,
                    backgroundColor: brand.ctaFill,
                    borderBottomWidth: 2,
                    borderBottomColor: brand.ctaLip,
                  }}
                >
                  <Ionicons name="diamond" size={12} color={brand.ctaInk} />
                  <Text
                    style={{
                      fontFamily: 'Nunito_900Black',
                      fontSize: 11,
                      letterSpacing: 0.4,
                      color: brand.ctaInk,
                    }}
                  >
                    GET PRO
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Compact Account Identity Row inside Band */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                marginTop: 18,
              }}
            >
              <View
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: brand.wellStrong,
                  borderWidth: 1.5,
                  borderColor: brand.markRing,
                }}
              >
                {isGuest || !initialLetter ? (
                  <Ionicons name="person-outline" size={24} color={brand.onHero} />
                ) : (
                  <Text
                    style={{
                      fontFamily: 'Nunito_900Black',
                      fontSize: 22,
                      color: brand.onHero,
                    }}
                  >
                    {initialLetter}
                  </Text>
                )}
              </View>

              <View style={{ flex: 1, marginLeft: 14, minWidth: 0 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: 'Nunito_900Black',
                    fontSize: 18.5,
                    color: brand.onHero,
                    letterSpacing: -0.2,
                  }}
                >
                  {headerName}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: 'Nunito_600SemiBold',
                    fontSize: 13,
                    color: brand.onHeroMuted,
                    marginTop: 2,
                  }}
                >
                  {headerSub}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* ══ STRADDLING ACCOUNT / SYNC CARD + GROUPED SETTINGS ══════════════ */}
        <Animated.View
          style={{
            width: '100%',
            maxWidth: 800,
            alignSelf: 'center',
            paddingHorizontal: 18,
            marginTop: -26,
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          }}
        >
          {/* Straddling Cloud Backup / Sign-In Card */}
          {authLoaded && isGuest ? (
            <Card radius={Radius['2xl']} padding={16}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 13,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: brandTint.fill,
                    borderWidth: 1,
                    borderColor: brandTint.line,
                  }}
                >
                  <Ionicons name="cloud-upload-outline" size={21} color={brandTint.ink} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 15, color: theme.text }}>
                    Back up your semester
                  </Text>
                  <Text
                    style={{
                      fontFamily: 'Nunito_600SemiBold',
                      fontSize: 12.5,
                      color: theme.textSecondary,
                      marginTop: 2,
                      lineHeight: 17,
                    }}
                  >
                    Sign in to sync grades, schedules & flashcards across devices.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => router.push('/login')}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Sign In or Create Account"
                style={{
                  marginTop: 14,
                  height: 46,
                  borderRadius: Radius.lg,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  backgroundColor: brand.solid,
                  borderBottomWidth: 2.5,
                  borderBottomColor: brand.heroTo,
                }}
              >
                <Ionicons name="log-in-outline" size={18} color="#ffffff" />
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: '#ffffff' }}>
                  Sign In / Create Account
                </Text>
              </TouchableOpacity>
            </Card>
          ) : authLoaded ? (
            <Card radius={Radius['2xl']} padding={14}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: syncMeta.tint.fill,
                    borderWidth: 1,
                    borderColor: syncMeta.tint.line,
                  }}
                >
                  <Ionicons name={syncMeta.icon} size={20} color={syncMeta.tint.ink} />
                </View>
                <View style={{ flex: 1, marginLeft: 12, marginRight: 8 }}>
                  <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: theme.text }}>
                    Cloud Sync
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: 'Nunito_600SemiBold',
                      fontSize: 12,
                      color: theme.textSecondary,
                      marginTop: 1,
                    }}
                  >
                    {syncMeta.label}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleManualSync}
                  disabled={syncingNow || syncState === 'syncing'}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityLabel="Sync now"
                  style={{
                    paddingHorizontal: 13,
                    paddingVertical: 8,
                    borderRadius: Radius.md,
                    backgroundColor: brandTint.fill,
                    borderWidth: 1,
                    borderColor: brandTint.line,
                  }}
                >
                  {syncingNow || syncState === 'syncing' ? (
                    <ActivityIndicator size="small" color={brandTint.ink} />
                  ) : (
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12.5, color: brandTint.ink }}>
                      Sync Now
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </Card>
          ) : null}

          {/* ── APPEARANCE ── */}
          <SectionLabel title="Appearance" theme={theme} />
          <Card padding={0} radius={Radius['2xl']}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 12,
                paddingHorizontal: 16,
              }}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: tints.tasks.fill,
                  borderWidth: 1,
                  borderColor: tints.tasks.line,
                }}
              >
                <Ionicons
                  name={themePref === 'system' ? 'phone-portrait-outline' : isDark ? 'moon' : 'sunny'}
                  size={19}
                  color={tints.tasks.ink}
                />
              </View>
              <Text
                style={{
                  fontFamily: 'Nunito_800ExtraBold',
                  fontSize: 14.5,
                  marginLeft: 13,
                  color: theme.text,
                  flex: 1,
                }}
              >
                Theme
              </Text>
              <View
                accessibilityRole="radiogroup"
                style={{
                  flexDirection: 'row',
                  padding: 3,
                  borderRadius: 12,
                  backgroundColor: theme.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: theme.cardBorder,
                }}
              >
                {THEME_OPTIONS.map((option) => {
                  const active = themePref === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      onPress={() => handleSetTheme(option.value)}
                      activeOpacity={0.75}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={
                        option.value === 'system' ? 'Match device theme' : `${option.label} theme`
                      }
                      style={{
                        paddingVertical: 6,
                        paddingHorizontal: 11,
                        borderRadius: 9,
                        borderWidth: 1,
                        borderColor: active ? theme.cardBorder : 'transparent',
                        // In dark mode the raised segment must step lighter than
                        // its track, not the surface colour underneath it.
                        backgroundColor: active ? (isDark ? '#2b3342' : '#ffffff') : 'transparent',
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: 'Nunito_800ExtraBold',
                          fontSize: 12,
                          color: active ? theme.text : theme.textTertiary,
                        }}
                      >
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <RowDivider color={theme.cardBorder} />
            <SettingsRow
              icon="grid-outline"
              tint={tints.tools}
              label="Home Screen Widgets"
              subtitle="Preview & add live Android widgets"
              onPress={() => setShowWidgetPreview(true)}
              theme={theme}
            />
          </Card>

          {/* ── ACADEMIC ── */}
          <SectionLabel title="Academic" theme={theme} />
          <Card padding={0} radius={Radius['2xl']}>
            <SettingsRow
              icon="folder-open-outline"
              tint={brandTint}
              label="Manage Academic Terms"
              subtitle="School years, semesters & dates"
              onPress={() => router.push('/(tabs)/academic-manager')}
              theme={theme}
            />
            <RowDivider color={theme.cardBorder} />
            <SettingsRow
              icon="layers-outline"
              tint={tints.grades}
              label="Study Options"
              subtitle="Daily card limits & FSRS preferences"
              onPress={() => router.push('/study-options')}
              theme={theme}
            />
            <RowDivider color={theme.cardBorder} />
            <SettingsRow
              icon="options-outline"
              tint={tints.schedule}
              label="Dashboard Priority Window"
              subtitle="Lead time for tasks shown on Home"
              trailingText={`${thresholds.high}d · ${thresholds.medium}d · ${thresholds.low}d`}
              onPress={() => setShowThresholdSettings(true)}
              theme={theme}
            />
          </Card>

          {/* ── HELP & GUIDES ── */}
          <SectionLabel title="Help & Guides" theme={theme} />
          <Card padding={0} radius={Radius['2xl']}>
            <SettingsRow
              icon="compass-outline"
              tint={tints.schedule}
              label="Take the Guided Tour"
              subtitle="Quick spotlight walkthrough of tabs"
              onPress={handleGuidedTour}
              theme={theme}
            />
            <RowDivider color={theme.cardBorder} />
            <SettingsRow
              icon="sparkles-outline"
              tint={brandTint}
              label="Replay Intro Slides"
              subtitle="Revisit the FinScholar overview"
              onPress={handleReplayIntro}
              theme={theme}
            />
            <RowDivider color={theme.cardBorder} />
            <SettingsRow
              icon="checkmark-done-outline"
              tint={tints.attendance}
              label="Show Getting Started Checklist"
              subtitle="Bring the setup steps back on Home"
              onPress={handleRestoreChecklist}
              theme={theme}
            />
            <RowDivider color={theme.cardBorder} />
            <SettingsRow
              icon="gift-outline"
              tint={tints.tasks}
              label={APP_VERSION ? `What's New in v${APP_VERSION}` : "What's New"}
              subtitle="Latest updates & improvements"
              onPress={() => ChangelogService.open()}
              theme={theme}
            />
          </Card>

          {/* ── ACCOUNT (Signed-In Sign Out) ── */}
          {!isGuest && authLoaded ? (
            <>
              <SectionLabel title="Account" theme={theme} />
              <Card padding={0} radius={Radius['2xl']}>
                <TouchableOpacity
                  onPress={confirmLogout}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Log Out"
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 15,
                  }}
                >
                  <Ionicons name="log-out-outline" size={18} color={tints.danger.ink} />
                  <Text
                    style={{
                      fontFamily: 'Nunito_800ExtraBold',
                      fontSize: 15,
                      color: tints.danger.ink,
                    }}
                  >
                    Log Out
                  </Text>
                </TouchableOpacity>
              </Card>
            </>
          ) : null}

          {/* Subtle App Version Footer */}
          {APP_VERSION ? (
            <Text
              style={{
                fontFamily: 'Nunito_600SemiBold',
                fontSize: 12,
                color: theme.textTertiary,
                textAlign: 'center',
                marginTop: 22,
              }}
            >
              FinScholar v{APP_VERSION}
            </Text>
          ) : null}
        </Animated.View>
      </ScrollView>

      {/* ══ TASK PRIORITY WINDOW MODAL ═══════════════════════════════════════ */}
      <Modal
        visible={showThresholdSettings}
        transparent
        animationType="fade"
        onRequestClose={() => setShowThresholdSettings(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: theme.overlay,
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 20,
          }}
        >
          <View
            style={{
              backgroundColor: theme.surface,
              padding: 24,
              borderRadius: Radius['3xl'],
              width: '100%',
              maxWidth: 420,
              borderWidth: 1,
              borderColor: theme.cardBorder,
              borderBottomWidth: 2.5,
              borderBottomColor: theme.lip,
            }}
          >
            <Text
              style={{
                fontFamily: 'Nunito_900Black',
                fontSize: 19,
                color: theme.text,
                textAlign: 'center',
              }}
            >
              Dashboard Priority Window
            </Text>
            <Text
              style={{
                fontFamily: 'Nunito_600SemiBold',
                fontSize: 13,
                color: theme.textSecondary,
                textAlign: 'center',
                marginTop: 6,
                marginBottom: 20,
                lineHeight: 18,
              }}
            >
              Choose how many days in advance a task surfaces on your dashboard by priority.
            </Text>

            {(
              [
                { key: 'high' as const, label: 'High Priority', tint: tints.danger },
                { key: 'medium' as const, label: 'Medium Priority', tint: tints.tasks },
                { key: 'low' as const, label: 'Low Priority', tint: tints.attendance },
              ] as const
            ).map(({ key, label, tint }) => (
              <View key={key} style={{ marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: tint.solid,
                      marginRight: 7,
                    }}
                  />
                  <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12.5, color: tint.ink }}>
                    {label}
                  </Text>
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderWidth: 1.5,
                    borderRadius: Radius.lg,
                    paddingHorizontal: 14,
                    height: 48,
                    borderColor: theme.inputBorder,
                    backgroundColor: theme.inputBg,
                  }}
                >
                  <Ionicons name="time-outline" size={18} color={theme.textTertiary} />
                  <TextInput
                    value={String(thresholds[key])}
                    onChangeText={(t) => setThresholds({ ...thresholds, [key]: parseInt(t, 10) || 0 })}
                    keyboardType="numeric"
                    style={{
                      flex: 1,
                      marginLeft: 10,
                      fontFamily: 'Nunito_800ExtraBold',
                      fontSize: 15.5,
                      color: theme.text,
                      padding: 0,
                    }}
                  />
                  <Text style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 13, color: theme.textSecondary }}>
                    days
                  </Text>
                </View>
              </View>
            ))}

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
              <TouchableOpacity
                onPress={() => setShowThresholdSettings(false)}
                activeOpacity={0.78}
                style={{
                  flex: 1,
                  height: 46,
                  borderRadius: Radius.lg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.surfaceSecondary,
                  borderWidth: 1,
                  borderColor: theme.cardBorder,
                }}
              >
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: theme.text }}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSaveThresholds}
                activeOpacity={0.85}
                style={{
                  flex: 1,
                  height: 46,
                  borderRadius: Radius.lg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: brand.solid,
                  borderBottomWidth: 2.5,
                  borderBottomColor: brand.heroTo,
                }}
              >
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: '#ffffff' }}>
                  Save
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ══ HOME SCREEN WIDGETS GALLERY MODAL ════════════════════════════════ */}
      <Modal
        visible={showWidgetPreview}
        transparent
        animationType="fade"
        onRequestClose={() => setShowWidgetPreview(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: theme.overlay,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <View
            style={{
              backgroundColor: theme.surface,
              paddingVertical: 24,
              borderRadius: Radius['3xl'],
              width: galleryPageWidth,
              borderWidth: 1,
              borderColor: theme.cardBorder,
              borderBottomWidth: 2.5,
              borderBottomColor: theme.lip,
            }}
          >
            <Text
              style={{
                fontFamily: 'Nunito_900Black',
                fontSize: 19,
                color: theme.text,
                textAlign: 'center',
              }}
            >
              Home Screen Widgets
            </Text>
            <Text
              style={{
                fontFamily: 'Nunito_600SemiBold',
                fontSize: 13,
                color: theme.textSecondary,
                textAlign: 'center',
                marginTop: 6,
                paddingHorizontal: 24,
              }}
            >
              Swipe to browse. Each widget updates automatically through your day.
            </Text>

            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) =>
                setWidgetPage(Math.round(e.nativeEvent.contentOffset.x / galleryPageWidth))
              }
              style={{ marginTop: 18 }}
            >
              {WIDGET_GALLERY.map((item) => (
                <View
                  key={item.name}
                  style={{ width: galleryPageWidth, alignItems: 'center', paddingHorizontal: 20 }}
                >
                  <WidgetPreview
                    renderWidget={(info) => renderWidgetPreview(item.name, demoSnapshot, info, isDark)}
                    width={item.previewWidth}
                    height={item.previewHeight}
                  />
                  <Text
                    style={{
                      fontFamily: 'Nunito_800ExtraBold',
                      fontSize: 16,
                      color: theme.text,
                      marginTop: 16,
                    }}
                  >
                    {item.title}
                  </Text>
                  <Text
                    style={{
                      fontFamily: 'Nunito_600SemiBold',
                      fontSize: 12.5,
                      color: theme.textSecondary,
                      textAlign: 'center',
                      marginTop: 4,
                    }}
                  >
                    {item.description}
                  </Text>
                </View>
              ))}
            </ScrollView>

            <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 16 }}>
              {WIDGET_GALLERY.map((item, idx) => (
                <View
                  key={item.name}
                  style={{
                    width: idx === widgetPage ? 18 : 6,
                    height: 6,
                    borderRadius: 3,
                    marginHorizontal: 3,
                    backgroundColor: idx === widgetPage ? brand.solid : theme.cardBorder,
                  }}
                />
              ))}
            </View>

            <View
              style={{
                marginTop: 18,
                marginHorizontal: 20,
                backgroundColor: brandTint.fill,
                borderWidth: 1,
                borderColor: brandTint.line,
                padding: 13,
                borderRadius: Radius.lg,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Ionicons name="bulb-outline" size={18} color={brandTint.ink} />
              <Text
                style={{
                  flex: 1,
                  fontFamily: 'Nunito_600SemiBold',
                  fontSize: 12.5,
                  color: theme.text,
                  lineHeight: 17,
                }}
              >
                Long-press an empty spot on your home screen, tap "Widgets", and choose FinScholar.
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => setShowWidgetPreview(false)}
              activeOpacity={0.85}
              style={{
                marginTop: 16,
                marginHorizontal: 20,
                height: 46,
                borderRadius: Radius.lg,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: brand.solid,
                borderBottomWidth: 2.5,
                borderBottomColor: brand.heroTo,
              }}
            >
              <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: '#ffffff' }}>
                Got it
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <PremiumPaywallModal
        visible={showPaywall}
        onClose={() => {
          setShowPaywall(false);
          setIsPremium(SyncService.getIsPremium());
        }}
        entryPoint="generic"
      />
    </View>
  );
}
