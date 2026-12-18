import React, { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    ScrollView,
    TextInput,
    TouchableOpacity,
    Animated,
    Easing,
    BackHandler,
    AccessibilityInfo,
    useWindowDimensions,
    ActivityIndicator,
    KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { setStatusBarStyle } from 'expo-status-bar';
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Rect, Ellipse } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from 'nativewind';
import { router, useLocalSearchParams, useFocusEffect, useNavigation } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getTheme, getBrand, Radius } from '@/constants/Theme';
import AnimatedPressable from '@/components/ui/AnimatedPressable';
import { useKeyboardOpen } from '@/components/ui/useKeyboardOpen';
import FinPoseView, { finWidthFor, type FinPoseName } from '@/components/ui/FinPose';
import { useSemesterContext } from '@/components/SemesterContext';
import { OnboardingService } from '@/services/OnboardingService';
import { NotificationService } from '@/services/NotificationService';
import { SyncService } from '@/services/SyncService';
import { supabase } from '@/services/supabaseClient';
import {
    shouldPersistOnDismiss,
    readChosenGradingSystem,
    applyGradingChoice,
    ledgerHasTerm,
    buildIntroSteps,
    firstMoveHref,
    suggestSchoolYear,
    createTermInLedger,
    type GradingSystemKey,
    type FirstMove,
} from '@/utils/onboardingProgress';
import { getStandingNoun } from '@/utils/gradeTiers';
import { triggerHaptic } from '@/components/tasks/utils';

/**
 * The intro follows Duolingo's anatomy rather than a swipeable carousel: a
 * chunky progress bar, Fin beside a real speech bubble, full-width answer
 * cards and one pinned button. Fin talks through native UI (the bubble), and
 * every prop lives in that UI instead of being baked into the artwork, which is
 * what keeps him from reading as a sticker pasted onto a slide.
 *
 * It asks only what the first screen after it needs: the grading scale, the
 * current term (skipped when one exists) and reminders. Subjects and the
 * timetable are heavier — typing, a camera — so the last step hands the
 * student straight to the real scanner or add-subject sheet instead of
 * rebuilding them here, and the dashboard's Getting Started card carries the
 * rest.
 *
 * Fin comes from the shared `FinPose` (on-model poses only), mounted
 * `swappable` because his pose changes on every answer.
 */

type FinPose = FinPoseName;

interface Choice<K extends string> {
    key: K;
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    sub: string;
    tag?: string;
}

const GRADING_CHOICES: Choice<GradingSystemKey>[] = [
    { key: '1_IS_BEST', icon: 'school', title: '1.0 is best', sub: '1.00 highest, 5.00 lowest', tag: 'GWA' },
    { key: '4_IS_BEST', icon: 'star', title: '4.0 is best', sub: 'US-style GPA, 4.00 highest', tag: 'GPA' },
    { key: '5_IS_BEST', icon: 'ribbon', title: '5.0 is best', sub: '5.00 highest, 1.00 lowest', tag: '5.00' },
    { key: 'PERCENT', icon: 'stats-chart', title: 'Percentage', sub: 'Raw 0–100% scores', tag: '%' },
];

const GRADING_REPLY: Record<GradingSystemKey, string> = {
    '1_IS_BEST': "Got it! 1.00 is the top mark. I'll keep your GWA up to date.",
    '4_IS_BEST': "Nice, a 4.0 scale. I'll work out your GPA as you go.",
    '5_IS_BEST': "5.00 at the top it is. I'll do the maths for you.",
    PERCENT: 'Plain percentages. No conversions, no fuss.',
};

type TermKey = '1st Semester' | '2nd Semester' | 'Summer' | 'other';

const TERM_CHOICES: Choice<TermKey>[] = [
    { key: '1st Semester', icon: 'calendar', title: '1st Semester', sub: 'The first half of the school year' },
    { key: '2nd Semester', icon: 'calendar', title: '2nd Semester', sub: 'The second half of the school year' },
    { key: 'Summer', icon: 'sunny', title: 'Summer', sub: 'A short midyear term' },
    { key: 'other', icon: 'create', title: 'Something else', sub: 'Trimester, quarter, or your own name' },
];

type ReminderKey = 'on' | 'off';

const REMINDER_CHOICES: Choice<ReminderKey>[] = [
    { key: 'on', icon: 'notifications', title: 'Yes, remind me', sub: 'Before each class, plus a daily study nudge', tag: 'Best' },
    { key: 'off', icon: 'notifications-off', title: 'Not right now', sub: 'You can turn them on later' },
];

const REMINDER_REPLY: Record<ReminderKey, string> = {
    on: "I'll send a quiet nudge 15 minutes before class.",
    off: 'No problem. You can switch reminders on any time.',
};

const FIRST_MOVE_CHOICES: Choice<FirstMove>[] = [
    { key: 'scan', icon: 'scan', title: 'Scan my schedule', sub: "Snap your printed study load and I'll add every class" },
    { key: 'subject', icon: 'school', title: 'Add my first subject', sub: 'Start tracking grades right away' },
    { key: 'explore', icon: 'compass', title: 'Look around first', sub: "I'll show you where everything is" },
];

/**
 * The CTA fill is the brand's deeper azure, not `brand.solid`: white on
 * `#2e86f0` is ~3.6:1, too low for a 15px label, while `#2470e0` clears 4.7:1.
 */
const CTA = {
    light: { fill: '#2470e0', lip: '#1a55b0' },
    dark: { fill: '#2470e0', lip: '#123f8f' },
};

const LEDGER_KEY = 'grade_ledger_v2_data';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

async function readLedger(): Promise<any | null> {
    try {
        const str = await AsyncStorage.getItem(LEDGER_KEY);
        return str ? JSON.parse(str) : null;
    } catch {
        return null;
    }
}

async function hasSession(): Promise<boolean> {
    try {
        const { data } = await supabase.auth.getSession();
        return Boolean(data?.session);
    } catch {
        return false;
    }
}

/**
 * Resolves once a signed-in student's first sync has settled, or after
 * `maxMs`. A guest has nothing to wait for. Until it settles a cloud ledger
 * may still be downloading, and writing a fresh local one would race it into
 * the keep-local/keep-cloud conflict.
 */
async function waitForFirstSync(maxMs: number): Promise<boolean> {
    if (!(await hasSession())) return true;
    const start = Date.now();
    while (!SyncService.isInitialSyncComplete() && Date.now() - start < maxMs) {
        await new Promise((r) => setTimeout(r, 250));
    }
    return SyncService.isInitialSyncComplete();
}

export default function OnboardingScreen() {
    const { colorScheme } = useColorScheme();
    const isDark = colorScheme === 'dark';
    const theme = getTheme(isDark);
    const brand = getBrand(isDark);
    const insets = useSafeAreaInsets();
    const { width: SCREEN_W, height: SCREEN_H } = useWindowDimensions();
    const { setYearAndSemester } = useSemesterContext();

    // Duolingo's canvas is plain white: the mascot, the progress bar and the
    // selected card carry the colour. `background` is a grey-lavender in light.
    const pageBg = isDark ? theme.background : theme.surface;
    const cta = isDark ? CTA.dark : CTA.light;

    // Replaying from Settings drops the user back where they came from without
    // touching stored first-run flags.
    const { replay } = useLocalSearchParams<{ replay?: string }>();
    const isReplay = replay === '1';
    const navigation = useNavigation();
    const completedRef = useRef(false);

    const [isSignedIn, setIsSignedIn] = useState(false);
    const [needsTerm, setNeedsTerm] = useState(true);
    const [grade, setGrade] = useState<GradingSystemKey | null>(null);
    const [termYear, setTermYear] = useState(suggestSchoolYear());
    const [termKey, setTermKey] = useState<TermKey | null>(null);
    const [customTerm, setCustomTerm] = useState('');
    const [termError, setTermError] = useState<string | null>(null);
    const [reminder, setReminder] = useState<ReminderKey | null>(null);
    const [firstMove, setFirstMove] = useState<FirstMove | null>(null);
    const [busy, setBusy] = useState(false);
    const [reduceMotion, setReduceMotion] = useState(false);
    const [stepIndex, setStepIndex] = useState(0);
    const keyboardOpen = useKeyboardOpen();

    const steps = useMemo(() => buildIntroSteps({ needsTerm }), [needsTerm]);
    const step = steps[Math.min(stepIndex, steps.length - 1)];
    const isLast = stepIndex === steps.length - 1;

    // The step list may only change while the student is still before the term
    // question; past it, dropping the step would shift them onto another one.
    const stepIndexRef = useRef(0);
    stepIndexRef.current = stepIndex;
    const applyLedger = useCallback((ledger: any | null) => {
        if (stepIndexRef.current < 2) setNeedsTerm(!ledgerHasTerm(ledger));
        if (ledger) setGrade((g) => g ?? readChosenGradingSystem(ledger));
    }, []);

    useEffect(() => {
        let mounted = true;
        hasSession().then((s) => mounted && setIsSignedIn(s));
        readLedger().then((ledger) => mounted && applyLedger(ledger));
        // A returning student who just signed in may have their cloud ledger
        // still on the way: look again once the first sync settles.
        waitForFirstSync(10000).then(() => {
            if (mounted) readLedger().then((ledger) => mounted && applyLedger(ledger));
        });
        OnboardingService.getNotificationChoice().then((choice) => {
            if (mounted && choice === 'granted') setReminder((r) => r ?? 'on');
        });
        AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
            if (mounted) setReduceMotion(Boolean(enabled));
        });
        const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
            setReduceMotion(Boolean(enabled));
        });
        return () => {
            mounted = false;
            sub.remove();
        };
    }, [applyLedger]);

    // Persist completion before *any* non-replay exit (finish, Skip, or Android
    // back on the first step) so the Dashboard refocus sees `'done'` at once and
    // never loops or drops the Spotlight tour.
    useEffect(() => {
        const unsub = navigation.addListener('beforeRemove', (e) => {
            if (!shouldPersistOnDismiss({ isReplay, alreadyCompleted: completedRef.current })) {
                return;
            }
            e.preventDefault();
            completedRef.current = true;
            OnboardingService.complete().finally(() => {
                navigation.dispatch(e.data.action);
            });
        });
        return unsub;
    }, [navigation, isReplay]);

    useFocusEffect(
        useCallback(() => {
            setStatusBarStyle(isDark ? 'light' : 'dark', true);
        }, [isDark])
    );

    // ── Writes ──────────────────────────────────────────────────────────────
    // Ledger writes are chained so the term is grafted onto the ledger the
    // grading answer produced, never onto a stale read from before it landed.
    const writeChain = useRef<Promise<void>>(Promise.resolve());
    const persist = useCallback((next: any) => {
        writeChain.current = writeChain.current
            .catch(() => {})
            .then(() => SyncService.pushLocalChanges(next));
        return writeChain.current;
    }, []);

    const saveGrade = useCallback(async (choice: GradingSystemKey) => {
        await writeChain.current.catch(() => {});
        const settled = await waitForFirstSync(4000);
        const next = applyGradingChoice(await readLedger(), choice, { canCreate: settled });
        if (next) await persist(next);
    }, [persist]);

    const termName = termKey === 'other' ? customTerm.trim() : termKey ?? '';
    const termReady = termYear.trim().length > 0 && termName.length > 0;

    const saveTerm = useCallback(async (): Promise<boolean> => {
        await writeChain.current.catch(() => {});
        await waitForFirstSync(6000);
        try {
            const base = (await readLedger()) ?? { settings: {}, years: [] };
            const { data, yearId, semId } = createTermInLedger(base, termYear, termName);
            await persist(data);
            setYearAndSemester(yearId, semId);
            return true;
        } catch (e) {
            console.error('Intro: failed to create term', e);
            return false;
        }
    }, [termYear, termName, persist, setYearAndSemester]);

    // ── Step transitions ────────────────────────────────────────────────────
    const progress = useRef(new Animated.Value(1 / steps.length)).current;
    const enter = useRef(new Animated.Value(1)).current;
    const enterFrom = useRef(1);

    useEffect(() => {
        // Width cannot run on the native driver; it is one small view.
        Animated.timing(progress, {
            toValue: (stepIndex + 1) / steps.length,
            duration: reduceMotion ? 0 : 380,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
        }).start();
    }, [stepIndex, steps.length, reduceMotion, progress]);

    useEffect(() => {
        if (reduceMotion) {
            enter.setValue(1);
            return;
        }
        enter.setValue(0);
        Animated.timing(enter, {
            toValue: 1,
            duration: 320,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [stepIndex, reduceMotion, enter]);

    const goTo = useCallback((next: number) => {
        const clamped = Math.max(0, Math.min(steps.length - 1, next));
        enterFrom.current = clamped >= stepIndex ? 1 : -1;
        setStepIndex(clamped);
    }, [stepIndex, steps.length]);

    // Android back steps backward; on the first step it falls through to
    // `beforeRemove`, which persists completion and returns to the tabs.
    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (busy) return true;
            if (stepIndex > 0) {
                goTo(stepIndex - 1);
                return true;
            }
            return false;
        });
        return () => sub.remove();
    }, [stepIndex, goTo, busy]);

    // ── Fin's reactions ─────────────────────────────────────────────────────
    const hop = useRef(new Animated.Value(0)).current;
    const bob = useRef(new Animated.Value(0)).current;

    const react = useCallback(() => {
        if (reduceMotion) return;
        hop.setValue(0);
        Animated.sequence([
            Animated.timing(hop, { toValue: 1, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.spring(hop, { toValue: 0, friction: 4, tension: 120, useNativeDriver: true }),
        ]).start();
    }, [hop, reduceMotion]);

    // A slow idle float on the hello, where Fin is the subject.
    const floats = step === 'intro';
    useEffect(() => {
        if (!floats || reduceMotion) {
            bob.setValue(0);
            return;
        }
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(bob, { toValue: 1, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
                Animated.timing(bob, { toValue: 0, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
            ])
        );
        loop.start();
        return () => loop.stop();
    }, [floats, reduceMotion, bob]);

    // ── Actions ─────────────────────────────────────────────────────────────
    const finish = useCallback(async (move: FirstMove | null) => {
        triggerHaptic('success');
        // Let the term and grading writes land before any tab reloads from storage.
        await writeChain.current.catch(() => {});
        if (shouldPersistOnDismiss({ isReplay, alreadyCompleted: completedRef.current })) {
            completedRef.current = true;
            await OnboardingService.complete();
        }
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(tabs)');
        }
        const href = firstMoveHref(move, Date.now());
        if (href) router.navigate(href as any);
    }, [isReplay]);

    const handlePrimary = useCallback(async () => {
        if (busy) return;
        if (step === 'intro') {
            triggerHaptic('light');
            goTo(stepIndex + 1);
        } else if (step === 'grading') {
            if (!grade) return;
            triggerHaptic('light');
            saveGrade(grade);
            goTo(stepIndex + 1);
        } else if (step === 'term') {
            if (!termReady) return;
            triggerHaptic('light');
            setBusy(true);
            setTermError(null);
            const ok = await saveTerm();
            setBusy(false);
            if (ok) goTo(stepIndex + 1);
            else setTermError("Hmm, I couldn't save that. Try again?");
        } else if (step === 'reminders') {
            if (!reminder) return;
            triggerHaptic('light');
            if (reminder === 'on') {
                setBusy(true);
                let granted = false;
                try {
                    granted = await NotificationService.initNotifications();
                } catch {
                    granted = false;
                }
                setBusy(false);
                await OnboardingService.setNotificationChoice(granted ? 'granted' : 'denied');
            } else {
                await OnboardingService.setNotificationChoice('skipped');
                // Create the channel anyway so reminders work at once if allowed later.
                NotificationService.ensureAndroidChannel();
            }
            goTo(stepIndex + 1);
        } else if (step === 'start') {
            if (!firstMove) return;
            finish(firstMove);
        }
    }, [busy, step, stepIndex, grade, termReady, reminder, firstMove, goTo, saveGrade, saveTerm, finish]);

    const pick = useCallback(<T,>(setter: (v: T) => void, value: T) => {
        triggerHaptic('light');
        setter(value);
        react();
    }, [react]);

    // ── Derived copy and poses ──────────────────────────────────────────────
    const ctaEnabled =
        !busy &&
        (step === 'intro' ||
            (step === 'grading' && grade !== null) ||
            (step === 'term' && termReady) ||
            (step === 'reminders' && reminder !== null) ||
            (step === 'start' && firstMove !== null));
    const ctaLabel =
        step === 'start' ? "Let's go" : step === 'reminders' && reminder === 'on' ? 'Turn on reminders' : 'Continue';

    const termBubble = termError
        ? termError
        : termReady
          ? `${termName}, ${termYear.trim()}. Everything you add goes in there.`
          : termKey === 'other'
            ? 'What does your school call it?'
            : 'Which term are you in right now?';

    const startBubble =
        firstMove === 'scan'
            ? "Great pick! Point your camera at your schedule and I'll do the typing."
            : firstMove === 'subject'
              ? `Let's add one. Units and passing marks are what make your ${getStandingNoun(grade ?? undefined)} work.`
              : firstMove === 'explore'
                ? "Sure! I'll give you a quick tour of home."
                : "You're all set! What do you want to do first?";

    const contentStyle = {
        flex: 1,
        opacity: enter,
        transform: [
            {
                translateX: enter.interpolate({
                    inputRange: [0, 1],
                    outputRange: [28 * enterFrom.current, 0],
                }),
            },
        ],
    };

    const heroFinH = Math.round(clamp(SCREEN_H * 0.3, 170, 270));
    const sideFinH = Math.round(clamp(SCREEN_W * 0.27, 92, 118));
    const washH = insets.top + 180;

    const finTransform = [
        { translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) },
        { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) },
        { scale: hop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) },
    ];

    const beat = { finH: sideFinH, finTransform, theme, isDark };
    const card = { theme, brand, isDark };

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: pageBg }} edges={['top', 'bottom']}>
            {/* A faint azure sky behind the header, fading out before the content. */}
            <View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: washH }}
            >
                <Svg width={SCREEN_W} height={washH}>
                    <Defs>
                        <LinearGradient id="obWash" x1="0" y1="0" x2="0" y2="1">
                            <Stop offset="0" stopColor={brand.base} stopOpacity={isDark ? 0.14 : 0.12} />
                            <Stop offset="1" stopColor={brand.base} stopOpacity={0} />
                        </LinearGradient>
                    </Defs>
                    <Rect x={0} y={0} width={SCREEN_W} height={washH} fill="url(#obWash)" />
                </Svg>
            </View>

            {/* Header: back · chunky progress bar · skip */}
            <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 }}>
                <TouchableOpacity
                    onPress={() => {
                        triggerHaptic('light');
                        goTo(stepIndex - 1);
                    }}
                    disabled={stepIndex === 0 || busy}
                    activeOpacity={0.6}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel="Previous step"
                    style={{ width: 32, height: 40, justifyContent: 'center', opacity: stepIndex === 0 ? 0 : 1 }}
                >
                    <Ionicons name="arrow-back" size={24} color={theme.textTertiary} />
                </TouchableOpacity>

                <View
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={`Step ${stepIndex + 1} of ${steps.length}`}
                    style={{
                        flex: 1,
                        height: 16,
                        borderRadius: Radius.full,
                        backgroundColor: isDark ? theme.surfaceSecondary : '#e5eaf2',
                        overflow: 'hidden',
                    }}
                >
                    <Animated.View
                        style={{
                            height: 16,
                            borderRadius: Radius.full,
                            backgroundColor: brand.solid,
                            width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
                        }}
                    >
                        {/* Duolingo's gloss strip along the top of the fill. */}
                        <View
                            style={{
                                position: 'absolute',
                                top: 3,
                                left: 8,
                                right: 8,
                                height: 4,
                                borderRadius: Radius.full,
                                backgroundColor: 'rgba(255,255,255,0.32)',
                            }}
                        />
                    </Animated.View>
                </View>

                <TouchableOpacity
                    onPress={() => finish(null)}
                    disabled={isLast || busy}
                    activeOpacity={0.6}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    accessibilityRole="button"
                    accessibilityLabel="Skip the introduction"
                    style={{ minWidth: 32, height: 40, alignItems: 'flex-end', justifyContent: 'center', opacity: isLast ? 0 : 1 }}
                >
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14, letterSpacing: 0.6, color: theme.textTertiary }}>
                        SKIP
                    </Text>
                </TouchableOpacity>
            </View>

            {/* Body and footer ride above the keyboard. With edge-to-edge on, Android
                no longer resizes the window for it, so padding is needed on both
                platforms (same reasoning as KeyboardSheet). It is enabled only while
                the keyboard is up: under edge-to-edge it otherwise keeps a nav-bar-high
                pad after the keyboard closes, lifting the button off the bottom. */}
            <KeyboardAvoidingView behavior="padding" enabled={keyboardOpen} style={{ flex: 1 }}>
            <Animated.View style={contentStyle}>
                {step === 'intro' && (
                    <CenteredBeat
                        pose="wave"
                        bubble="Hi there! I'm Fin!"
                        sub={
                            needsTerm
                                ? 'A few quick questions and your term, grades and reminders are ready to go.'
                                : 'A couple of quick questions and everything is set up the way you like it.'
                        }
                        finH={heroFinH}
                        finTransform={finTransform}
                        theme={theme}
                        isDark={isDark}
                    />
                )}

                {step === 'grading' && (
                    <QuestionBeat
                        {...beat}
                        pose={grade ? 'point' : 'think'}
                        bubble={grade ? GRADING_REPLY[grade] : 'How does your school grade you?'}
                    >
                        <ChoiceList choices={GRADING_CHOICES} value={grade} onPick={(k) => pick(setGrade, k)} {...card} />
                    </QuestionBeat>
                )}

                {step === 'term' && (
                    <QuestionBeat {...beat} pose={termReady ? 'point' : 'think'} bubble={termBubble}>
                        <SectionLabel text="School year" theme={theme} />
                        <FieldCard
                            icon="school-outline"
                            value={termYear}
                            onChangeText={(t) => {
                                setTermYear(t);
                                setTermError(null);
                            }}
                            placeholder="e.g. 2026 - 2027"
                            accessibilityLabel="School year"
                            {...card}
                        />
                        <SectionLabel text="Term" theme={theme} top={10} />
                        <ChoiceList
                            choices={TERM_CHOICES}
                            value={termKey}
                            onPick={(k) => {
                                setTermError(null);
                                pick(setTermKey, k);
                            }}
                            {...card}
                        />
                        {termKey === 'other' && (
                            <FieldCard
                                icon="create-outline"
                                value={customTerm}
                                onChangeText={(t) => {
                                    setCustomTerm(t);
                                    setTermError(null);
                                }}
                                placeholder="e.g. Trimester 1"
                                accessibilityLabel="Term name"
                                autoFocus
                                {...card}
                            />
                        )}
                        <Text
                            maxFontSizeMultiplier={1.3}
                            style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 12.5, lineHeight: 18, color: theme.textTertiary, marginTop: 2 }}
                        >
                            You can add term dates and more terms later in Settings → Academic Terms.
                        </Text>
                    </QuestionBeat>
                )}

                {step === 'reminders' && (
                    <QuestionBeat
                        {...beat}
                        pose={reminder === 'on' ? 'cheer' : reminder === 'off' ? 'wave' : 'think'}
                        bubble={reminder ? REMINDER_REPLY[reminder] : 'Want a heads-up before class and study time?'}
                    >
                        <ChoiceList choices={REMINDER_CHOICES} value={reminder} onPick={(k) => pick(setReminder, k)} {...card} />
                    </QuestionBeat>
                )}

                {step === 'start' && (
                    <QuestionBeat
                        {...beat}
                        pose={firstMove === 'explore' ? 'wave' : firstMove ? 'point' : 'cheer'}
                        bubble={startBubble}
                    >
                        <ChoiceList choices={FIRST_MOVE_CHOICES} value={firstMove} onPick={(k) => pick(setFirstMove, k)} {...card} />
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, paddingHorizontal: 2 }}>
                            <Ionicons name={isSignedIn ? 'cloud-done-outline' : 'phone-portrait-outline'} size={15} color={theme.textTertiary} />
                            <Text
                                maxFontSizeMultiplier={1.3}
                                style={{ flex: 1, fontFamily: 'Nunito_600SemiBold', fontSize: 12.5, lineHeight: 18, color: theme.textTertiary }}
                            >
                                {isSignedIn
                                    ? 'Everything stays fast on your phone and backs up to your account.'
                                    : 'Everything lives on your phone. Sign in from Settings any time to back it up.'}
                            </Text>
                        </View>
                    </QuestionBeat>
                )}
            </Animated.View>

            {/* Pinned footer with the 3D-lip button */}
            <View
                style={{
                    paddingHorizontal: 20,
                    paddingTop: 14,
                    paddingBottom: 14,
                    borderTopWidth: 2,
                    borderTopColor: isDark ? theme.cardBorder : '#edf1f6',
                    backgroundColor: pageBg,
                }}
            >
                <AnimatedPressable
                    onPress={handlePrimary}
                    disabled={!ctaEnabled}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !ctaEnabled, busy }}
                    style={{
                        height: 54,
                        borderRadius: Radius.lg,
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexDirection: 'row',
                        backgroundColor: ctaEnabled || busy ? cta.fill : theme.surfaceSecondary,
                        borderBottomWidth: 4,
                        borderBottomColor: ctaEnabled || busy ? cta.lip : theme.lip,
                    }}
                >
                    {busy ? (
                        <ActivityIndicator color="#ffffff" />
                    ) : (
                        <Text
                            maxFontSizeMultiplier={1.3}
                            style={{
                                fontFamily: 'Nunito_900Black',
                                fontSize: 15,
                                letterSpacing: 1,
                                textTransform: 'uppercase',
                                color: ctaEnabled ? '#ffffff' : theme.textTertiary,
                            }}
                        >
                            {ctaLabel}
                        </Text>
                    )}
                </AnimatedPressable>
            </View>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

// ─── Pieces ─────────────────────────────────────────────────────────────────

type ThemeT = ReturnType<typeof getTheme>;
type BrandT = ReturnType<typeof getBrand>;
/** Fin's bob and hop, shared by both beat layouts. */
type FinTransform = any[];

/** Fin for the intro: every pose stays mounted so a pose swap never blinks. */
function FinSprite({ height, pose }: { height: number; pose: FinPose }) {
    return <FinPoseView height={height} pose={pose} swappable />;
}

/** Soft contact shadow so Fin stands on the page instead of hovering over it. */
function GroundShadow({ width, isDark }: { width: number; isDark: boolean }) {
    const h = Math.max(10, Math.round(width * 0.14));
    return (
        <Svg width={width} height={h} pointerEvents="none">
            <Defs>
                <RadialGradient id="obGround" cx="50%" cy="50%" r="50%">
                    <Stop offset="0" stopColor={isDark ? '#000000' : '#1e3a66'} stopOpacity={isDark ? 0.45 : 0.16} />
                    <Stop offset="1" stopColor={isDark ? '#000000' : '#1e3a66'} stopOpacity={0} />
                </RadialGradient>
            </Defs>
            <Ellipse cx={width / 2} cy={h / 2} rx={width / 2} ry={h / 2} fill="url(#obGround)" />
        </Svg>
    );
}

function lineColors(theme: ThemeT, isDark: boolean) {
    return {
        line: isDark ? theme.cardBorder : '#e2e8f0',
        lip: isDark ? theme.lip : '#d5dce6',
        selLine: isDark ? '#4a97f5' : '#2e86f0',
        selLip: isDark ? '#1d5fd1' : '#1d64c7',
        bubbleLine: isDark ? '#2a3344' : '#e2e8f0',
    };
}

/** A speech bubble drawn from native views; the tail is a rotated square sharing its fill. */
function SpeechBubble({
    text,
    tail,
    theme,
    isDark,
    large,
}: {
    text: string;
    tail: 'down' | 'left';
    theme: ThemeT;
    isDark: boolean;
    large?: boolean;
}) {
    const bg = theme.surface;
    const line = lineColors(theme, isDark).bubbleLine;
    const TAIL = 14;
    return (
        <View
            accessibilityRole="text"
            accessibilityLiveRegion="polite"
            style={{
                backgroundColor: bg,
                borderWidth: 2,
                borderColor: line,
                borderRadius: Radius.lg,
                paddingVertical: large ? 14 : 12,
                paddingHorizontal: large ? 20 : 14,
            }}
        >
            {tail === 'left' ? (
                <View
                    pointerEvents="none"
                    style={{ position: 'absolute', top: 0, bottom: 0, left: -(TAIL / 2 + 1), justifyContent: 'center' }}
                >
                    <View
                        style={{
                            width: TAIL,
                            height: TAIL,
                            backgroundColor: bg,
                            borderLeftWidth: 2,
                            borderBottomWidth: 2,
                            borderColor: line,
                            transform: [{ rotate: '45deg' }],
                        }}
                    />
                </View>
            ) : (
                <View
                    pointerEvents="none"
                    style={{ position: 'absolute', left: 0, right: 0, bottom: -(TAIL / 2 + 1), alignItems: 'center' }}
                >
                    <View
                        style={{
                            width: TAIL,
                            height: TAIL,
                            backgroundColor: bg,
                            borderRightWidth: 2,
                            borderBottomWidth: 2,
                            borderColor: line,
                            transform: [{ rotate: '45deg' }],
                        }}
                    />
                </View>
            )}
            <Text
                maxFontSizeMultiplier={1.3}
                style={{
                    fontFamily: 'Nunito_800ExtraBold',
                    fontSize: large ? 18 : 15.5,
                    lineHeight: large ? 24 : 21,
                    color: theme.text,
                    textAlign: tail === 'down' ? 'center' : 'left',
                }}
            >
                {text}
            </Text>
        </View>
    );
}

/** The hello: bubble above a large Fin, centred like Duolingo's first screen. */
function CenteredBeat({
    pose,
    bubble,
    sub,
    finH,
    finTransform,
    theme,
    isDark,
}: {
    pose: FinPose;
    bubble: string;
    sub: string;
    finH: number;
    finTransform: FinTransform;
    theme: ThemeT;
    isDark: boolean;
}) {
    const finW = finWidthFor(finH);
    return (
        <ScrollView
            contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 16 }}
            showsVerticalScrollIndicator={false}
        >
            <View style={{ maxWidth: 280, marginBottom: 20 }}>
                <SpeechBubble text={bubble} tail="down" theme={theme} isDark={isDark} large />
            </View>
            <Animated.View style={{ transform: finTransform }}>
                <FinSprite height={finH} pose={pose} />
            </Animated.View>
            <View style={{ marginTop: -6 }}>
                <GroundShadow width={Math.round(finW * 0.8)} isDark={isDark} />
            </View>
            <Text
                maxFontSizeMultiplier={1.3}
                style={{
                    marginTop: 14,
                    fontFamily: 'Nunito_700Bold',
                    fontSize: 15,
                    lineHeight: 22,
                    color: theme.textSecondary,
                    textAlign: 'center',
                    maxWidth: 320,
                }}
            >
                {sub}
            </Text>
        </ScrollView>
    );
}

/** Question beats: Fin on the left talking through a bubble, answers below. */
function QuestionBeat({
    pose,
    bubble,
    finH,
    finTransform,
    theme,
    isDark,
    children,
}: {
    pose: FinPose;
    bubble: string;
    finH: number;
    finTransform: FinTransform;
    theme: ThemeT;
    isDark: boolean;
    children: React.ReactNode;
}) {
    return (
        <ScrollView
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
        >
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: finH }}>
                <Animated.View style={{ transform: finTransform }}>
                    <FinSprite height={finH} pose={pose} />
                </Animated.View>
                <View style={{ flex: 1, marginLeft: 16 }}>
                    <SpeechBubble text={bubble} tail="left" theme={theme} isDark={isDark} />
                </View>
            </View>
            <View style={{ marginTop: 24, gap: 12 }}>{children}</View>
        </ScrollView>
    );
}

function SectionLabel({ text, theme, top = 0 }: { text: string; theme: ThemeT; top?: number }) {
    return (
        <Text
            maxFontSizeMultiplier={1.2}
            style={{
                marginTop: top,
                marginBottom: -2,
                paddingHorizontal: 2,
                fontFamily: 'Nunito_800ExtraBold',
                fontSize: 12,
                letterSpacing: 1,
                textTransform: 'uppercase',
                color: theme.textTertiary,
            }}
        >
            {text}
        </Text>
    );
}

/** A radio group of answer cards. */
function ChoiceList<K extends string>({
    choices,
    value,
    onPick,
    theme,
    brand,
    isDark,
}: {
    choices: Choice<K>[];
    value: K | null;
    onPick: (key: K) => void;
    theme: ThemeT;
    brand: BrandT;
    isDark: boolean;
}) {
    return (
        <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
            {choices.map((c) => (
                <OptionCard
                    key={c.key}
                    choice={c}
                    selected={value === c.key}
                    onPress={() => onPick(c.key)}
                    theme={theme}
                    brand={brand}
                    isDark={isDark}
                />
            ))}
        </View>
    );
}

/** A full-width, chunky answer card with the app's bottom lip instead of a shadow. */
function OptionCard<K extends string>({
    choice,
    selected,
    onPress,
    theme,
    brand,
    isDark,
}: {
    choice: Choice<K>;
    selected: boolean;
    onPress: () => void;
    theme: ThemeT;
    brand: BrandT;
    isDark: boolean;
}) {
    const c = lineColors(theme, isDark);
    return (
        <TouchableOpacity
            onPress={onPress}
            activeOpacity={0.85}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${choice.title}. ${choice.sub}`}
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderRadius: Radius.lg,
                backgroundColor: selected ? brand.wash : theme.surface,
                borderWidth: 2,
                borderColor: selected ? c.selLine : c.line,
                borderBottomWidth: 5,
                borderBottomColor: selected ? c.selLip : c.lip,
            }}
        >
            <View
                style={{
                    width: 42,
                    height: 42,
                    borderRadius: Radius.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: selected ? brand.solid : theme.surfaceSecondary,
                    marginRight: 14,
                }}
            >
                <Ionicons name={choice.icon} size={20} color={selected ? '#ffffff' : theme.textSecondary} />
            </View>
            <View style={{ flex: 1 }}>
                <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.3}
                    style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 16, color: selected ? brand.ink : theme.text }}
                >
                    {choice.title}
                </Text>
                <Text
                    numberOfLines={2}
                    maxFontSizeMultiplier={1.3}
                    style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 12.5, lineHeight: 17, color: theme.textSecondary, marginTop: 1 }}
                >
                    {choice.sub}
                </Text>
            </View>
            {choice.tag ? (
                <Text
                    maxFontSizeMultiplier={1.2}
                    style={{ fontFamily: 'Nunito_900Black', fontSize: 12, color: brand.ink, marginLeft: 8 }}
                >
                    {choice.tag}
                </Text>
            ) : null}
        </TouchableOpacity>
    );
}

/**
 * A text field drawn as an answer card, so typing feels like part of the same
 * conversation. Its border turns azure while focused, like a picked card.
 */
function FieldCard({
    icon,
    value,
    onChangeText,
    placeholder,
    accessibilityLabel,
    autoFocus,
    theme,
    brand,
    isDark,
}: {
    icon: keyof typeof Ionicons.glyphMap;
    value: string;
    onChangeText: (t: string) => void;
    placeholder: string;
    accessibilityLabel: string;
    autoFocus?: boolean;
    theme: ThemeT;
    brand: BrandT;
    isDark: boolean;
}) {
    const [focused, setFocused] = useState(false);
    const c = lineColors(theme, isDark);
    return (
        <View
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 14,
                minHeight: 62,
                borderRadius: Radius.lg,
                backgroundColor: theme.surface,
                borderWidth: 2,
                borderColor: focused ? c.selLine : c.line,
                borderBottomWidth: 5,
                borderBottomColor: focused ? c.selLip : c.lip,
            }}
        >
            <Ionicons name={icon} size={20} color={focused ? brand.ink : theme.textSecondary} style={{ marginRight: 12 }} />
            <TextInput
                value={value}
                onChangeText={onChangeText}
                placeholder={placeholder}
                placeholderTextColor={theme.textTertiary}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                autoFocus={autoFocus}
                returnKeyType="done"
                maxLength={40}
                accessibilityLabel={accessibilityLabel}
                maxFontSizeMultiplier={1.3}
                style={{ flex: 1, paddingVertical: 12, fontFamily: 'Nunito_800ExtraBold', fontSize: 16, color: theme.text }}
            />
        </View>
    );
}
