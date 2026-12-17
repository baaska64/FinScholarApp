import React, { useState, useEffect, useCallback, useMemo, useRef, useDeferredValue, memo, startTransition } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, AppState, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'nativewind';
import { useFocusEffect, router, useLocalSearchParams } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { SyncService } from '../../services/SyncService';
import Tabs from '@/components/ledger/Tabs';
import BandSurface from '@/components/dashboard/BandSurface';
import TimetableGrid from '@/components/schedule/TimetableGrid';
import ScheduleHero, { TODAY_TILE_WIDTH } from '@/components/schedule/ScheduleHero';
import DayAgenda from '@/components/schedule/DayAgenda';
import AttendanceView from '@/components/schedule/AttendanceView';
import ExportSheet from '@/components/schedule/ExportSheet';
import ScheduleScannerModal from '@/components/schedule/ScheduleScannerModal';
import TermSheet from '@/components/calendar/TermSheet';
import PremiumPaywallModal from '@/components/PremiumPaywallModal';
import { ClassDetailsModal, ClassEditModal } from '@/components/schedule/ClassModals';
import KeyboardSheet from '@/components/ui/KeyboardSheet';
import Card from '@/components/ui/Card';
import { AlertService } from '@/components/CustomAlert';
import { useSemesterContext } from '@/components/SemesterContext';
import { ensureSubjectExists, refreshHasSchedule, getUnscheduledSubjects } from '@/utils/subjectRegistry';
import { normalizeScheduleDays, parseClassHour, parseClassDuration } from '@/utils/scheduleParsing';
import { AttendanceMark, applyMark, applyNote, countRecentUnlogged, readAttendanceTarget } from '@/utils/attendanceModel';
import { nowAndNext, replaceTerm } from '@/utils/scheduleModel';
import { getTermProgress, parseDateKey, toDateKeyLoose } from '@/utils/calendarModel';
import { getBrand, getTheme, getTints, Radius } from '@/constants/Theme';
import { ListSkeleton } from '@/components/ui/LoadingSkeleton';
import SpotlightTarget from '@/components/spotlight/SpotlightTarget';
import { useScreenTour } from '@/components/spotlight/useScreenTour';
import { SPOTLIGHT_IDS, TOUR_KEYS, SCHEDULE_TOUR } from '@/constants/tours';
import { useTabBarHeight } from '@/components/CustomTabBar';

const generateId = () => Math.random().toString(36).substr(2, 9);

/** Horizontal page padding. Kept tight so the timetable gets the width. */
const GUTTER = 12;
/** How far the page sheet is pulled up over the band, as on the study tab. */
const SHEET_LIFT = 24;
/**
 * Edits land in state at once and reach storage this long after the last one,
 * so marking five classes in a row is one write, not five. Leaving the tab or
 * the app writes straight away.
 */
const WRITE_DELAY_MS = 350;

type ViewMode = 'today' | 'week' | 'attendance';

const VIEW_MODES: { key: ViewMode; label: string; icon: any }[] = [
    { key: 'today', label: 'Today', icon: 'today-outline' },
    { key: 'week', label: 'Week', icon: 'grid-outline' },
    { key: 'attendance', label: 'Attendance', icon: 'checkmark-done-outline' },
];

const clone = (x: any) => JSON.parse(JSON.stringify(x));
/** The one term inside a single-term scope (see `editTermWithRegistry`). */
const termOf = (scope: any) => scope.years[0].semesters[0];

// Sheets that are closed most of the time. Memoised so an attendance tap does
// not re-run a scanner, a paywall and a term sheet nobody can see.
const ScannerModal = memo(ScheduleScannerModal);
const TermDatesSheet = memo(TermSheet);
const Paywall = memo(PremiumPaywallModal);

/**
 * Holds a view still while it is hidden. The switch keeps each view mounted
 * after its first visit, so going back to it is instant, and this stops the
 * hidden ones re-rendering on every edit made in the one on screen.
 */
const Frozen = memo(
    ({ children }: { frozen: boolean; children: React.ReactNode }) => <>{children}</>,
    (_prev, next) => next.frozen,
);

/** A hidden layer stays mounted — and keeps its scroll position — but cannot be seen, touched or read out. */
const layer = (hidden: boolean) => ({
    style: [StyleSheet.absoluteFill, hidden ? { opacity: 0, zIndex: 0 } : { zIndex: 1 }],
    pointerEvents: (hidden ? 'none' : 'auto') as 'none' | 'auto',
    accessibilityElementsHidden: hidden,
    importantForAccessibility: (hidden ? 'no-hide-descendants' : 'auto') as 'no-hide-descendants' | 'auto',
});

export default function ScheduleScreen() {
    const { colorScheme } = useColorScheme();
    const isDark = colorScheme === 'dark';
    const theme = getTheme(isDark);
    const brand = getBrand(isDark);
    const tints = getTints(isDark);
    const insets = useSafeAreaInsets();
    // Every hook runs before the loading return below. `useTabBarHeight` used
    // to sit after it, which is what React's "change in the order of Hooks"
    // warning on this screen was about.
    const tabBarHeight = useTabBarHeight();

    const [data, setData] = useState<any>(null);
    const { selectedYear: activeYearId, selectedSemester: activeSemId } = useSemesterContext();
    const params = useLocalSearchParams();

    /**
     * `viewMode` is what the switch shows and flips on the tap; the body follows
     * as a deferred render. Mounting the week grid used to hold the pill itself
     * until it was done, which is what made the switch feel stuck.
     */
    const [viewMode, setViewMode] = useState<ViewMode>('today');
    const shownMode = useDeferredValue(viewMode);
    const [mounted, setMounted] = useState<Record<ViewMode, boolean>>({ today: true, week: false, attendance: false });
    const isMounted = (mode: ViewMode) => mounted[mode] || shownMode === mode;
    const [selectedDate, setSelectedDate] = useState(() => new Date());
    const [now, setNow] = useState(() => new Date());
    const [isQuickEditMode, setIsQuickEditMode] = useState(false);
    const [showScanner, setShowScanner] = useState(false);
    const [showPaywall, setShowPaywall] = useState(false);
    const [showActions, setShowActions] = useState(false);
    const [showExport, setShowExport] = useState(false);
    const [showTermSheet, setShowTermSheet] = useState(false);
    const [syncStatus, setSyncStatus] = useState<'offline' | 'syncing' | 'saved'>('offline');
    const [isPremium, setIsPremium] = useState(false);
    const [selectedClass, setSelectedClass] = useState<any>(null);
    const [editingClass, setEditingClass] = useState<any>(null);
    const [showEditModal, setShowEditModal] = useState(false);

    /**
     * Bumped when a scan writes classes in. The grid reads it as a cue to
     * replay its staggered entrance, so the timetable visibly fills in
     * chronologically instead of the blocks simply being there.
     */
    const [revealToken, setRevealToken] = useState(0);
    const revealTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
    const clearRevealTimers = () => {
        revealTimers.current.forEach(clearTimeout);
        revealTimers.current = [];
    };
    useEffect(() => clearRevealTimers, []);

    // Remember every view that has been shown, so it stays mounted.
    useEffect(() => {
        if (!mounted[shownMode]) setMounted((m) => ({ ...m, [shownMode]: true }));
    }, [shownMode]);

    useEffect(() => {
        setIsPremium(SyncService.getIsPremium());
    }, []);

    // ── Ledger state and persistence ─────────────────────────────────────────
    //
    // Handlers read the latest ledger from a ref, so they can keep one identity
    // for the life of the screen and memoised views can skip re-rendering.
    const dataRef = useRef<any>(null);
    const pendingWrite = useRef<any>(null);
    const writeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    /**
     * Our own writes come back through `subscribeDataChange` as a data change.
     * Reloading on that echo re-parsed the ledger we had just written and gave
     * every view brand-new objects, re-rendering the whole tab a second time
     * after each tap. `pushLocalChanges` notifies once per call, so each write
     * owes exactly one echo to skip.
     */
    const echoes = useRef(0);

    const flushWrite = useCallback(() => {
        if (writeTimer.current) {
            clearTimeout(writeTimer.current);
            writeTimer.current = null;
        }
        const nd = pendingWrite.current;
        if (!nd) return;
        pendingWrite.current = null;
        echoes.current += 1;
        SyncService.pushLocalChanges(nd).catch((e) => {
            // The write failed before notifying, so no echo is coming.
            echoes.current = Math.max(0, echoes.current - 1);
            console.error('Failed to save the schedule', e);
        });
    }, []);

    /** Shows `nd` now and writes it shortly after. */
    const commit = useCallback((nd: any) => {
        dataRef.current = nd;
        setData(nd);
        pendingWrite.current = nd;
        if (writeTimer.current) clearTimeout(writeTimer.current);
        writeTimer.current = setTimeout(flushWrite, WRITE_DELAY_MS);
    }, [flushWrite]);

    // Anything still waiting is written when the app goes to the background
    // and when the screen goes away.
    useEffect(() => {
        const sub = AppState.addEventListener('change', (next) => {
            if (next !== 'active') flushWrite();
        });
        return () => {
            sub.remove();
            flushWrite();
        };
    }, [flushWrite]);

    const loadLocalData = useCallback(async () => {
        let loaded = null;
        try {
            const local = await AsyncStorage.getItem('grade_ledger_v2_data');
            if (local) loaded = JSON.parse(local);
        } catch (e) {}
        if (!loaded) loaded = { years: [] };
        // The ledger we already show: keep its objects, so nothing re-renders
        // just because the tab regained focus.
        const current = dataRef.current;
        if (current && loaded.last_updated && loaded.last_updated === current.last_updated) return;
        if (!Array.isArray(loaded.years)) loaded.years = [];
        loaded.years.forEach((y: any) => (y.semesters || []).forEach((s: any) => {
            if (!s.classes) s.classes = [];
            if (!s.subjects) s.subjects = [];
            // Backfill defaults for subjects added before this feature
            s.subjects.forEach((sub: any) => {
                if (sub.gradeTrackingEnabled === undefined) sub.gradeTrackingEnabled = true;
                if (sub.hasSchedule === undefined) sub.hasSchedule = false;
            });
        }));
        dataRef.current = loaded;
        setData(loaded);
    }, []);

    // The band is dark, so the status bar goes light while this tab shows —
    // and the clock ticks only while it is on screen.
    useFocusEffect(
        useCallback(() => {
            loadLocalData();
            setStatusBarStyle('light', true);
            // A new Date only when the minute has moved: everything on this tab
            // reads the clock to the minute, so the half-minute ticks between
            // re-rendered it for nothing.
            const tick = () => setNow((prev) => (Math.floor(prev.getTime() / 60000) === Math.floor(Date.now() / 60000) ? prev : new Date()));
            tick();
            const timer = setInterval(tick, 15000);
            return () => {
                clearInterval(timer);
                flushWrite();
                setStatusBarStyle(isDark ? 'light' : 'dark', true);
            };
        }, [loadLocalData, flushWrite, isDark])
    );

    useEffect(() => {
        const unsubData = SyncService.subscribeDataChange(() => {
            if (echoes.current > 0) {
                echoes.current -= 1;
                return;
            }
            // A local edit not yet written wins, as it would have if it had
            // been written the moment it was made.
            if (pendingWrite.current) return;
            loadLocalData();
        });
        const unsubState = SyncService.subscribe((state) => setSyncStatus(state === 'conflict' ? 'offline' : state));
        return () => {
            unsubData();
            unsubState();
        };
    }, [loadLocalData]);

    // Mount the other two views once the tab has settled, as an interruptible
    // background render, so even the first switch to them has nothing to build.
    useEffect(() => {
        if (!data) return;
        const t = setTimeout(() => {
            startTransition(() => setMounted({ today: true, week: true, attendance: true }));
        }, 900);
        return () => clearTimeout(t);
    }, [data !== null]);

    // First visit only: point at the scan / add-class button.
    // Held while the scanner is up, so a student arriving from the intro's
    // "Scan my schedule" is not shown a tour over the camera.
    useScreenTour(TOUR_KEYS.schedule, SCHEDULE_TOUR, data !== null && !showScanner);

    const currentYear = data?.years?.find((y: any) => y.id === activeYearId);
    const currentSem = currentYear?.semesters?.find((s: any) => s.id === activeSemId);
    const classes: any[] = useMemo(() => currentSem?.classes || [], [currentSem?.classes]);
    const hasClasses = classes.length > 0;
    const target = readAttendanceTarget(data?.settings);
    const minute = Math.floor(now.getTime() / 60000);
    const startDate = currentSem?.startDate;
    const endDate = currentSem?.endDate;
    const attendanceLog = currentSem?.attendanceLog;

    // Keyed on what each reads, not on the term object: an attendance mark
    // replaces the term, and must not recompute the hero or the grid.
    const live = useMemo(() => nowAndNext({ classes, startDate, endDate }, now), [classes, startDate, endDate, minute]);
    const term = useMemo(() => getTermProgress({ startDate, endDate }, now), [startDate, endDate, minute]);
    const toLogCount = useMemo(
        () => countRecentUnlogged({ classes, startDate, endDate, attendanceLog }, now),
        [classes, startDate, endDate, attendanceLog, minute],
    );
    const unscheduledSubjects = useMemo(() => (currentSem ? getUnscheduledSubjects(currentSem) : []), [currentSem?.subjects]);

    // ── Edits ────────────────────────────────────────────────────────────────

    /** Replaces the active term with `next(term)`; everything else is shared. */
    const updateSem = useCallback((next: (sem: any) => any) => {
        const prev = dataRef.current;
        if (!prev) return;
        const nd = replaceTerm(prev, activeYearId, activeSemId, next);
        if (nd !== prev) commit(nd);
    }, [activeYearId, activeSemId, commit]);

    /**
     * Runs the subject-registry helpers, which deep-copy the ledger they are
     * given, on a ledger holding only this term — so a scan of fourteen classes
     * copies one term fourteen times, not the whole ledger, flashcards and all.
     */
    const editTermWithRegistry = useCallback((edit: (scope: any) => any) => {
        updateSem((sem) => termOf(edit({ years: [{ id: activeYearId, semesters: [clone(sem)] }] })));
    }, [updateSem, activeYearId]);

    // ── Classes ──────────────────────────────────────────────────────────────

    const onUpdateClass = useCallback((clsId: string, updates: any) => {
        updateSem((sem) => ({
            ...sem,
            classes: (sem.classes || []).map((c: any) => (c.id === clsId ? { ...c, ...updates } : c)),
        }));
    }, [updateSem]);

    const onUpdateClasses = useCallback((updatesList: { id: string; updates: any }[]) => {
        const byId = new Map(updatesList.map((u) => [u.id, u.updates]));
        updateSem((sem) => ({
            ...sem,
            classes: (sem.classes || []).map((c: any) => (byId.has(c.id) ? { ...c, ...byId.get(c.id) } : c)),
        }));
    }, [updateSem]);

    const handleScannedClasses = useCallback((scannedClasses: any[]) => {
        if (!termOf(dataRef.current)) {
            setShowScanner(false);
            AlertService.alert(
                'No term selected',
                'Please create or select an academic term first, then scan your schedule again.'
            );
            return;
        }
        let blockCount = 0;
        editTermWithRegistry((initial) => {
            let scope = initial;
            const findSem = () => termOf(scope);
            (scannedClasses || []).forEach((sc: any) => {
                const className = sc.name || sc.subject || sc.class || 'Unnamed Class';
                // Register subject in the global registry
                const regResult = ensureSubjectExists(scope, activeYearId, activeSemId, className, { fromSchedule: true });
                scope = regResult.data;
                const subjectId = regResult.subjectId;
                const subjectEntry = findSem()?.subjects?.find((s: any) => s.id === subjectId);
                if (subjectEntry) subjectEntry.hasSchedule = true;

                const rawTime = sc.startHour !== undefined ? sc.startHour : (sc.time || sc.startTime || sc.start_time);

                if (sc.day !== undefined && rawTime !== undefined) {
                    const parsedStartHour = parseClassHour(rawTime);
                    const rawEndTime = sc.endHour !== undefined ? sc.endHour : (sc.endTime || sc.end_time);
                    const dur = parseClassDuration(sc.duration, parsedStartHour, rawEndTime);
                    // A study-load row names several days at once ("MWF"), so one
                    // row becomes one class per day.
                    const colorIdx = sc.colorIdx !== undefined && sc.colorIdx !== null ? Number(sc.colorIdx) : Math.floor(Math.random() * 6);
                    normalizeScheduleDays(sc.day).forEach((dayIdx) => {
                        findSem()?.classes.push({
                            id: generateId(), name: className,
                            room: sc.room || sc.location || '', instructor: sc.instructor || sc.teacher || '',
                            day: dayIdx, startHour: parsedStartHour, duration: dur, colorIdx, subjectId,
                            absences: 0, lates: 0, cuts: 0,
                        });
                    });
                } else if (Array.isArray(sc.schedules) && sc.schedules.length > 0) {
                    sc.schedules.forEach((sch: any) => {
                        const schTime = sch.startHour !== undefined ? sch.startHour : (sch.time || sch.startTime || sch.start_time);
                        const parsedStartHour = parseClassHour(schTime);
                        const schEndTime = sch.endHour !== undefined ? sch.endHour : (sch.endTime || sch.end_time);
                        const dur = parseClassDuration(sch.duration, parsedStartHour, schEndTime);
                        const schColorIdx = sch.colorIdx !== undefined && sch.colorIdx !== null ? Number(sch.colorIdx) : (sc.colorIdx !== undefined && sc.colorIdx !== null ? Number(sc.colorIdx) : Math.floor(Math.random() * 6));
                        normalizeScheduleDays(sch.day).forEach((dayIdx) => {
                            findSem()?.classes.push({
                                id: generateId(), name: className,
                                room: sch.room || sch.location || sc.room || sc.location || '',
                                instructor: sch.instructor || sch.teacher || sc.instructor || sc.teacher || '',
                                day: dayIdx, startHour: parsedStartHour, duration: dur, colorIdx: schColorIdx, subjectId,
                                absences: 0, lates: 0, cuts: 0,
                            });
                        });
                    });
                }
            });
            blockCount = findSem()?.classes?.length || 0;
            return scope;
        });
        setShowScanner(false);
        // The fill-in plays on the grid, so that is where a scan lands.
        setViewMode('week');

        // Sequence the hand-off. Firing all three at once meant the scanner
        // sheet was still sliding out while the "check my work" prompt slid in
        // over the grid — so the fill-in animation played entirely behind two
        // modals and was never actually seen.
        const revealMs = Math.min(blockCount * 55, 1600) + 320;
        clearRevealTimers();
        // Let the scanner sheet finish closing before the grid starts filling.
        revealTimers.current.push(setTimeout(() => setRevealToken((n) => n + 1), 280));
        // Then hold the prompt until the timetable has finished writing itself.
        revealTimers.current.push(setTimeout(() => {
            AlertService.alert(
                'Check my work!',
                "I've read your schedule, but a scan can be slightly off on exact times. In Edit mode, hold a block and drag it to the right day and time.",
                [
                    { text: 'Looks right', style: 'cancel' },
                    { text: 'Start editing', onPress: () => { setViewMode('week'); setIsQuickEditMode(true); } },
                ],
            );
        }, 280 + revealMs + 400));
    }, [editTermWithRegistry, activeYearId, activeSemId]);

    const handleDeleteClasses = useCallback((clsIds: string[]) => {
        editTermWithRegistry((initial) => {
            let scope = initial;
            const sem = termOf(scope);
            const deletedBlocks = sem.classes.filter((c: any) => clsIds.includes(c.id));
            sem.classes = sem.classes.filter((c: any) => !clsIds.includes(c.id));

            deletedBlocks.forEach((deletedBlock: any) => {
                if (deletedBlock?.subjectId) {
                    const s = termOf(scope);
                    const remainingBlocks = s.classes.filter((c: any) => c.subjectId === deletedBlock.subjectId);
                    const subject = s.subjects?.find((x: any) => x.id === deletedBlock.subjectId);
                    // If this was the last block for this subject and the subject has no data, auto-delete the subject
                    if (subject && remainingBlocks.length === 0) {
                        const hasData = subject.periods && subject.periods.length > 0;
                        if (!hasData) s.subjects = s.subjects.filter((x: any) => x.id !== deletedBlock.subjectId);
                    }
                    scope = refreshHasSchedule(scope, activeYearId, activeSemId, deletedBlock.subjectId);
                }
            });
            return scope;
        });
        setSelectedClass(null);
    }, [editTermWithRegistry, activeYearId, activeSemId]);

    const handleSaveClass = (newClassData: any) => {
        if (!newClassData.name.trim() || !newClassData.schedules || newClassData.schedules.length === 0) return;

        let subjectId = '';
        let isNewSubject = false;
        editTermWithRegistry((initial) => {
            let scope = initial;
            let oldSubjectIdToRefresh = null;
            if (editingClass && editingClass.name.trim().toLowerCase() !== newClassData.name.trim().toLowerCase()) {
                const tempSem = termOf(scope);
                if (tempSem && tempSem.subjects) {
                    const targetNameExists = tempSem.subjects.some((s: any) => s.name.trim().toLowerCase() === newClassData.name.trim().toLowerCase());
                    const oldSub = tempSem.subjects.find((s: any) => s.name.trim().toLowerCase() === editingClass.name.trim().toLowerCase());
                    if (!targetNameExists && oldSub) oldSub.name = newClassData.name.trim();
                    else if (targetNameExists && oldSub) oldSubjectIdToRefresh = oldSub.id;
                }
            }

            // ── Register subject in the global registry ──────────────────
            const regResult = ensureSubjectExists(scope, activeYearId, activeSemId, newClassData.name, { fromSchedule: true });
            scope = regResult.data;
            subjectId = regResult.subjectId;
            isNewSubject = regResult.isNew;

            const sem = termOf(scope);
            if (editingClass) sem.classes = sem.classes.filter((c: any) => c.name !== editingClass.name);

            let colorIdx = newClassData.colorIdx;
            if (!editingClass) {
                const existingClass = sem.classes.find((c: any) => c.name.toLowerCase() === newClassData.name.toLowerCase());
                if (existingClass) colorIdx = existingClass.colorIdx;
            }

            const newBlocks = newClassData.schedules.map((sched: any) => ({
                id: String(sched.id).length < 10 ? generateId() : sched.id,
                name: newClassData.name,
                colorIdx,
                instructor: newClassData.instructor,
                room: sched.room,
                day: sched.day,
                startHour: sched.startHour,
                duration: sched.duration,
                subjectId, // ← link to global registry
                absences: 0, lates: 0, cuts: 0,
            }));
            sem.classes = [...sem.classes, ...newBlocks];

            const subjectEntry = sem.subjects?.find((s: any) => s.id === subjectId);
            if (subjectEntry) subjectEntry.hasSchedule = true;
            if (oldSubjectIdToRefresh) scope = refreshHasSchedule(scope, activeYearId, activeSemId, oldSubjectIdToRefresh);
            return scope;
        });
        setShowEditModal(false);
        setSelectedClass(null);

        // ── Prompt for grade tracking if this is a brand-new subject ─────
        if (isNewSubject) {
            setTimeout(() => {
                AlertService.alert(
                    'Track Grades?',
                    `Do you want to track grades for "${newClassData.name}" in the Grade Tracker?`,
                    [
                        { text: 'Not Now', style: 'cancel' },
                        {
                            text: 'Yes, Track Grades',
                            onPress: () => updateSem((sem) => ({
                                ...sem,
                                subjects: (sem.subjects || []).map((s: any) => (s.id === subjectId ? { ...s, gradeTrackingEnabled: true } : s)),
                            })),
                        },
                    ],
                );
            }, 350);
        }
    };

    const handleResetSchedule = () => {
        AlertService.alert('Clear this term\'s classes?', `Every class in ${currentSem?.name || 'this term'} will be removed. Grades and attendance you already logged are kept.`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Clear all', style: 'destructive', onPress: () => updateSem((sem) => {
                    // Auto-delete subjects with no data that are orphaned; the
                    // ones with grades just have no schedule any more.
                    const subjects = (sem.subjects || [])
                        .filter((subject: any) => subject.periods && subject.periods.length > 0)
                        .map((subject: any) => ({ ...subject, hasSchedule: false }));
                    return { ...sem, classes: [], subjects };
                }),
            },
        ]);
    };

    // ── Attendance ───────────────────────────────────────────────────────────

    const handleMark = useCallback((key: string, mark: AttendanceMark | null) => {
        updateSem((sem) => ({ ...sem, attendanceLog: applyMark(sem.attendanceLog, key, mark) }));
    }, [updateSem]);
    const handleMarkMany = useCallback((keys: string[], mark: AttendanceMark) => {
        updateSem((sem) => {
            let log = sem.attendanceLog;
            keys.forEach((k) => { log = applyMark(log, k, mark); });
            return { ...sem, attendanceLog: log };
        });
    }, [updateSem]);
    const handleSaveSession = useCallback((key: string, mark: AttendanceMark | null, note: string) => {
        updateSem((sem) => ({ ...sem, attendanceLog: applyNote(applyMark(sem.attendanceLog, key, mark), key, note) }));
    }, [updateSem]);
    const handleChangeTarget = useCallback((t: number) => {
        const prev = dataRef.current;
        if (!prev) return;
        commit({ ...prev, settings: { ...(prev.settings || {}), attendanceTarget: t } });
    }, [commit]);
    const handleSetTermDate = useCallback((field: 'startDate' | 'endDate', dateKey: string) => {
        updateSem((sem) => ({ ...sem, [field]: dateKey }));
    }, [updateSem]);

    // ── Stable handlers for the memoised views ───────────────────────────────

    const openAdd = useCallback(() => { setEditingClass(null); setShowEditModal(true); }, []);
    const openScanner = useCallback(() => {
        const cur = dataRef.current;
        if (!termOf(cur)) {
            const hasAnyTerm = Array.isArray(cur?.years) && cur.years.length > 0;
            AlertService.alert(
                hasAnyTerm ? 'Select a term first' : 'Create a term first',
                hasAnyTerm
                    ? 'Pick an active semester from the term switcher at the top before scanning your schedule.'
                    : 'Set up an academic year and semester first so Fin knows where to save your scanned classes.',
                hasAnyTerm
                    ? [{ text: 'OK' }]
                    : [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Set up term', onPress: () => router.push('/(tabs)/academic-manager') },
                    ]
            );
            return;
        }
        setShowScanner(true);
    }, [termOf]);
    const closeScanner = useCallback(() => setShowScanner(false), []);
    const closeExport = useCallback(() => setShowExport(false), []);
    const closeTermSheet = useCallback(() => setShowTermSheet(false), []);
    const closePaywall = useCallback(() => setShowPaywall(false), []);
    const openTermSheet = useCallback(() => setShowTermSheet(true), []);
    const requestPremium = useCallback(() => { setShowScanner(false); setShowPaywall(true); }, []);
    const openToday = useCallback(() => { setViewMode('today'); setSelectedDate(new Date()); }, []);
    const quickEditRef = useRef(isQuickEditMode);
    quickEditRef.current = isQuickEditMode;
    const onPressGridClass = useCallback((cls: any) => { if (!quickEditRef.current) setSelectedClass(cls); }, []);
    const toggleQuickEdit = useCallback(() => setIsQuickEditMode((v) => !v), []);
    const openExport = useCallback(() => setShowExport(true), []);

    // Memoised elements: the week grid takes these as props, and a fresh
    // element each render would re-render it on every unrelated state change.
    const band = useMemo(() => (
        <BandSurface
            isDark={isDark}
            motif="blocks"
            // The timetable motif sits just left of the today tile: behind the
            // translucent tile it showed through and stuck out beside it.
            clearRight={hasClasses ? GUTTER + 4 + TODAY_TILE_WIDTH + 12 : undefined}
            style={{ paddingHorizontal: GUTTER + 4, paddingTop: 4, paddingBottom: SHEET_LIFT + 16 }}
        >
            <ScheduleHero
                isDark={isDark}
                nowNext={live}
                classes={classes}
                term={term}
                onOpenToday={openToday}
                onScan={openScanner}
                onAdd={openAdd}
            />
        </BandSurface>
    ), [isDark, hasClasses, live, classes, term, openToday, openScanner, openAdd]);

    const viewSwitch = useMemo(
        () => <ViewSwitch mode={viewMode} badge={toLogCount} isDark={isDark} onChange={setViewMode} />,
        [viewMode, toLogCount, isDark],
    );

    // Deep links. `grid` (the widget) and `list`/`glass` (older links) still
    // land somewhere sensible; "mark attendance" for a date opens that day,
    // which is where its classes can be marked.
    useEffect(() => {
        const vm = typeof params.viewMode === 'string' ? params.viewMode.toLowerCase() : '';
        if (!vm) return;
        if (vm === 'attendance' && typeof params.targetDate === 'string') {
            const d = parseDateKey(params.targetDate);
            if (d) {
                setSelectedDate(d);
                setViewMode('today');
                return;
            }
        }
        if (vm === 'attendance') setViewMode('attendance');
        else if (vm === 'grid' || vm === 'week') setViewMode('week');
        else if (vm === 'list' || vm === 'glass' || vm === 'today') setViewMode('today');
    }, [params.viewMode, params.trigger, params.targetDate]);

    // `action=scan` (the intro's "Scan my schedule") opens the scanner once per
    // `trigger`. It waits for the ledger: `openScanner` checks the active term
    // against it, and before the first load it would wrongly say there is none.
    const handledScan = useRef<string | null>(null);
    useEffect(() => {
        if (params.action !== 'scan' || !data) return;
        const key = String(params.trigger ?? '');
        if (handledScan.current === key) return;
        handledScan.current = key;
        openScanner();
    }, [params.action, params.trigger, data, openScanner]);

    if (!data) return (
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
            <ListSkeleton count={3} cardHeight={100} />
        </SafeAreaView>
    );

    const startKey = toDateKeyLoose(startDate);
    const endKey = toDateKeyLoose(endDate);
    const rangeLabel = startKey && endKey
        ? `${parseDateKey(startKey)!.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${parseDateKey(endKey)!.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
        : '';

    return (
        <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: theme.background }}>
            {/* ══ App bar, on the band ══════════════════════════════════════════
                   Same brand field and anatomy as Home, Grades and Study: the
                   title, the term switcher as its subtitle, then the actions. */}
            <View style={{ backgroundColor: brand.heroFrom, paddingTop: insets.top, zIndex: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER, paddingTop: 6, paddingBottom: 8, gap: 8 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <Text accessibilityRole="header" numberOfLines={1} style={{ fontFamily: 'Nunito_900Black', fontSize: 20, color: brand.onHero, letterSpacing: -0.4 }}>
                            Schedule
                        </Text>
                        <Tabs
                            years={data.years}
                            activeYearId={activeYearId}
                            activeSemId={activeSemId}
                            renderTrigger={(open, label) => (
                                <TouchableOpacity
                                    onPress={open}
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Active term: ${label}. Tap to switch term.`}
                                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 10 }}
                                    style={{ alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', paddingVertical: 2, paddingRight: 4 }}
                                >
                                    <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: 'Nunito_700Bold', fontSize: 12, color: brand.onHeroMuted }}>{label}</Text>
                                    <Ionicons name="chevron-down" size={12} color={brand.onHeroMuted} style={{ marginLeft: 3, flexShrink: 0 }} />
                                </TouchableOpacity>
                            )}
                        />
                    </View>

                    {isPremium ? (
                        <View style={{ paddingHorizontal: 8, height: 24, borderRadius: 999, justifyContent: 'center', backgroundColor: brand.well, borderWidth: 1, borderColor: brand.wellLine }}>
                            <Text style={{ fontSize: 9.5, fontFamily: 'Nunito_800ExtraBold', color: brand.onHero, letterSpacing: 0.4 }}>PRO</Text>
                        </View>
                    ) : (
                        <TouchableOpacity
                            onPress={() => setShowPaywall(true)}
                            accessibilityRole="button"
                            accessibilityLabel="Upgrade to FinScholar Pro"
                            style={{ backgroundColor: '#ffffff', paddingHorizontal: 10, height: 27, borderRadius: Radius.full, flexDirection: 'row', alignItems: 'center', gap: 3.5 }}
                        >
                            <Ionicons name="diamond" size={9} color={brand.heroTo} />
                            <Text style={{ fontSize: 9.5, fontFamily: 'Nunito_800ExtraBold', color: brand.heroTo }}>GET PRO</Text>
                        </TouchableOpacity>
                    )}

                    <View accessible accessibilityLabel={syncStatus === 'syncing' ? 'Syncing' : syncStatus === 'saved' ? 'Synced' : 'Offline'} style={{ width: 22, alignItems: 'center' }}>
                        {syncStatus === 'syncing' && <Ionicons name="cloud-upload" size={18} color={brand.onHeroMuted} />}
                        {syncStatus === 'saved' && <Ionicons name="cloud-done" size={18} color={brand.onHero} />}
                        {syncStatus === 'offline' && <Ionicons name="cloud-offline" size={18} color={brand.onHeroMuted} />}
                    </View>

                    <TouchableOpacity
                        onPress={() => router.push('/(tabs)/profile')}
                        accessibilityRole="button"
                        accessibilityLabel="Settings"
                        style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.well, borderWidth: 1, borderColor: brand.wellLine }}
                    >
                        <Ionicons name="settings-outline" size={18} color={brand.onHero} />
                    </TouchableOpacity>

                    {currentSem && (
                        <SpotlightTarget id={SPOTLIGHT_IDS.scheduleAddClass}>
                            <TouchableOpacity
                                onPress={() => setShowActions(true)}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel="Scan, add or export classes"
                                style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' }}
                            >
                                <Ionicons name="add" size={22} color={brand.heroTo} />
                            </TouchableOpacity>
                        </SpotlightTarget>
                    )}
                </View>
            </View>

            {!currentSem ? (
                <ScrollView contentContainerStyle={{ padding: GUTTER + 4, paddingTop: 24, paddingBottom: tabBarHeight + 24 }}>
                    <Card radius={Radius['2xl']}>
                        <Ionicons name="calendar-outline" size={30} color={tints.schedule.ink} />
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 17, color: theme.text, marginTop: 10 }}>
                            {data.years.length === 0 ? 'No academic terms yet' : 'No semester selected'}
                        </Text>
                        <Text style={{ fontFamily: 'Nunito_400Regular', fontSize: 13, lineHeight: 19, color: theme.textSecondary, marginTop: 4 }}>
                            {data.years.length === 0
                                ? 'Your classes live inside a term. Set one up to build your timetable.'
                                : 'Pick a term from the switcher at the top to see its timetable.'}
                        </Text>
                        {data.years.length === 0 && (
                            <TouchableOpacity
                                onPress={() => router.push('/academic-manager')}
                                accessibilityRole="button"
                                style={{ marginTop: 14, height: 46, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primary }}
                            >
                                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 14.5, color: '#ffffff' }}>Set up a term</Text>
                            </TouchableOpacity>
                        )}
                    </Card>
                </ScrollView>
            ) : (
                // Week and the two lists are separate layers that stay mounted
                // once visited; switching fades one out and the other in rather
                // than tearing a whole screen down and building another.
                <View style={{ flex: 1 }}>
                    {isMounted('week') && (
                        <View {...layer(shownMode !== 'week')}>
                            <Frozen frozen={shownMode !== 'week'}>
                                {hasClasses ? (
                                    // The grid owns this page's scroll: the band scrolls
                                    // away, the switch, toolbar and day names stay pinned,
                                    // and the timetable takes the rest of the screen.
                                    <TimetableGrid
                                        classes={classes}
                                        isDark={isDark}
                                        isQuickEditMode={isQuickEditMode}
                                        onToggleQuickEdit={toggleQuickEdit}
                                        onExport={openExport}
                                        top={band}
                                        pinned={viewSwitch}
                                        gutter={GUTTER}
                                        sheetLift={SHEET_LIFT}
                                        bottomInset={tabBarHeight}
                                        now={now}
                                        revealToken={revealToken}
                                        onUpdateClass={onUpdateClass}
                                        onUpdateClasses={onUpdateClasses}
                                        onDeleteClasses={handleDeleteClasses}
                                        onPressClass={onPressGridClass}
                                    />
                                ) : (
                                    <ScrollView
                                        style={{ flex: 1 }}
                                        stickyHeaderIndices={[1]}
                                        contentContainerStyle={{ paddingBottom: tabBarHeight + 24 }}
                                        showsVerticalScrollIndicator={false}
                                    >
                                        {band}
                                        <View style={{
                                            marginTop: -SHEET_LIFT, paddingTop: 12, paddingBottom: 12, paddingHorizontal: GUTTER,
                                            backgroundColor: theme.background,
                                            borderTopLeftRadius: Radius['4xl'], borderTopRightRadius: Radius['4xl'],
                                        }}>
                                            {viewSwitch}
                                        </View>
                                        <View style={{ paddingHorizontal: GUTTER }}>
                                            <EmptyWeek theme={theme} tints={tints} onScan={openScanner} onAdd={openAdd} />
                                        </View>
                                    </ScrollView>
                                )}
                            </Frozen>
                        </View>
                    )}

                    {(isMounted('today') || isMounted('attendance')) && (
                        <View {...layer(shownMode === 'week')}>
                            <Frozen frozen={shownMode === 'week'}>
                                {/* Lists scroll the band away and keep the switch pinned, so a
                                    long attendance history is not read through a letterbox. */}
                                <ScrollView
                                    style={{ flex: 1 }}
                                    stickyHeaderIndices={[1]}
                                    contentContainerStyle={{ paddingBottom: tabBarHeight + 24 }}
                                    showsVerticalScrollIndicator={false}
                                    keyboardShouldPersistTaps="handled"
                                >
                                    {band}
                                    <View style={{
                                        marginTop: -SHEET_LIFT, paddingTop: 12, paddingBottom: 12, paddingHorizontal: GUTTER,
                                        backgroundColor: theme.background,
                                        borderTopLeftRadius: Radius['4xl'], borderTopRightRadius: Radius['4xl'],
                                    }}>
                                        {viewSwitch}
                                    </View>
                                    <View style={{ paddingHorizontal: GUTTER }}>
                                        {isMounted('today') && (
                                            <View style={{ display: shownMode === 'today' ? 'flex' : 'none' }}>
                                                <Frozen frozen={shownMode !== 'today'}>
                                                    {unscheduledSubjects.length > 0 && (
                                                        <UnscheduledBanner subjects={unscheduledSubjects} theme={theme} tints={tints} onPress={openAdd} />
                                                    )}
                                                    {hasClasses ? (
                                                        <DayAgenda
                                                            isDark={isDark}
                                                            sem={currentSem}
                                                            date={selectedDate}
                                                            now={now}
                                                            onChangeDate={setSelectedDate}
                                                            onMark={handleMark}
                                                            onPressClass={setSelectedClass}
                                                        />
                                                    ) : (
                                                        <EmptyWeek theme={theme} tints={tints} onScan={openScanner} onAdd={openAdd} />
                                                    )}
                                                </Frozen>
                                            </View>
                                        )}
                                        {isMounted('attendance') && (
                                            <View style={{ display: shownMode === 'attendance' ? 'flex' : 'none' }}>
                                                <Frozen frozen={shownMode !== 'attendance'}>
                                                    <AttendanceView
                                                        isDark={isDark}
                                                        sem={currentSem}
                                                        now={now}
                                                        target={target}
                                                        onChangeTarget={handleChangeTarget}
                                                        onMark={handleMark}
                                                        onMarkMany={handleMarkMany}
                                                        onSaveSession={handleSaveSession}
                                                        onSetTermDates={openTermSheet}
                                                    />
                                                </Frozen>
                                            </View>
                                        )}
                                    </View>
                                </ScrollView>
                            </Frozen>
                        </View>
                    )}
                </View>
            )}

            {/* ── The + button's sheet ─────────────────────────────────────── */}
            <KeyboardSheet
                visible={showActions}
                onClose={() => setShowActions(false)}
                title="Your timetable"
                subtitle={[currentYear?.name, currentSem?.name].filter(Boolean).join(' · ')}
                icon="calendar-outline"
                tint={tints.schedule}
            >
                <View style={{ gap: 8 }}>
                    <ActionRow theme={theme} tint={tints.tools} icon="scan" title="Scan a timetable" body="From a photo of your printed schedule" onPress={() => { setShowActions(false); setTimeout(openScanner, 250); }} />
                    <ActionRow theme={theme} tint={tints.schedule} icon="add" title="Add a class" body="Type in its days, times and room" onPress={() => { setShowActions(false); setTimeout(openAdd, 250); }} />
                    {hasClasses && (
                        <ActionRow theme={theme} tint={tints.grades} icon="image-outline" title="Save as picture" body="A week grid, or a lock-screen wallpaper" onPress={() => { setShowActions(false); setTimeout(() => setShowExport(true), 250); }} />
                    )}
                    <ActionRow theme={theme} tint={tints.attendance} icon="calendar-number-outline" title="Term dates" body={rangeLabel || 'Needed for attendance'} onPress={() => { setShowActions(false); setTimeout(() => setShowTermSheet(true), 250); }} />
                    {hasClasses && (
                        <ActionRow theme={theme} tint={tints.danger} icon="trash-outline" title="Clear all classes" body={`Remove every class in ${currentSem?.name || 'this term'}`} onPress={() => { setShowActions(false); setTimeout(handleResetSchedule, 300); }} />
                    )}
                </View>
            </KeyboardSheet>

            <ExportSheet
                visible={showExport}
                onClose={closeExport}
                isDark={isDark}
                classes={classes}
                termName={currentSem?.name || ''}
                yearName={currentYear?.name || ''}
                termRangeLabel={rangeLabel}
            />

            {currentSem && (
                <TermDatesSheet
                    visible={showTermSheet}
                    onClose={closeTermSheet}
                    termLabel={[currentYear?.name, currentSem?.name].filter(Boolean).join(' · ')}
                    progress={term}
                    onSetDate={handleSetTermDate}
                />
            )}

            <ScannerModal
                visible={showScanner}
                onClose={closeScanner}
                onApply={handleScannedClasses}
                isPremium={isPremium}
                onRequestPremium={requestPremium}
            />

            <Paywall visible={showPaywall} onClose={closePaywall} />

            <ClassDetailsModal
                visible={!!selectedClass && !showEditModal}
                cls={selectedClass}
                allClasses={classes}
                isDark={isDark}
                onClose={() => setSelectedClass(null)}
                onEdit={() => {
                    const subjectClasses = classes.filter((c: any) => c.name === selectedClass.name);
                    setEditingClass({
                        name: selectedClass.name,
                        instructor: selectedClass.instructor,
                        colorIdx: selectedClass.colorIdx,
                        schedules: subjectClasses.map((c: any) => ({ id: c.id, day: c.day, startHour: c.startHour, duration: c.duration, room: c.room || '' })),
                    });
                    setShowEditModal(true);
                }}
                onDelete={() => {
                    AlertService.alert('Remove this time?', `${selectedClass?.name} on this day and time will be removed from your timetable.`, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Remove', style: 'destructive', onPress: () => handleDeleteClasses([selectedClass.id]) },
                    ]);
                }}
            />

            <ClassEditModal
                visible={showEditModal}
                initialCls={editingClass}
                isDark={isDark}
                onClose={() => setShowEditModal(false)}
                onSave={handleSaveClass}
            />
        </SafeAreaView>
    );
}

/** Today · Week · Attendance. Flips on the tap; the view below follows. */
const ViewSwitch = memo(function ViewSwitch({ mode, badge, isDark, onChange }: { mode: ViewMode; badge: number; isDark: boolean; onChange: (mode: ViewMode) => void }) {
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    return (
        <View style={{ flexDirection: 'row', borderRadius: Radius.full, padding: 3, backgroundColor: isDark ? theme.surfaceSecondary : '#eceef6' }}>
            {VIEW_MODES.map((m) => {
                const active = mode === m.key;
                const count = m.key === 'attendance' && badge > 0 ? badge : 0;
                return (
                    <TouchableOpacity
                        key={m.key}
                        onPress={() => onChange(m.key)}
                        activeOpacity={0.8}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${m.label}${count ? `, ${count} classes to log` : ''}`}
                        style={{
                            flex: 1, height: 36, borderRadius: Radius.full,
                            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
                            backgroundColor: active ? theme.primary : 'transparent',
                        }}
                    >
                        <Ionicons name={m.icon} size={14} color={active ? '#ffffff' : theme.textSecondary} />
                        <Text style={{ fontSize: 12.5, fontFamily: 'Nunito_800ExtraBold', color: active ? '#ffffff' : theme.textSecondary }}>{m.label}</Text>
                        {count > 0 && (
                            <View style={{ minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? '#ffffff' : tints.tasks.solid }}>
                                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 9.5, color: active ? theme.primary : '#ffffff' }}>{count > 99 ? '99+' : count}</Text>
                            </View>
                        )}
                    </TouchableOpacity>
                );
            })}
        </View>
    );
});

function UnscheduledBanner({ subjects, theme, tints, onPress }: { subjects: any[]; theme: any; tints: any; onPress: () => void }) {
    return (
        <TouchableOpacity
            onPress={onPress}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`${subjects.length} subjects have no class times. Add times.`}
            style={{
                flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12,
                padding: 11, borderRadius: Radius.xl, backgroundColor: tints.tasks.fill, borderWidth: 1, borderColor: tints.tasks.line,
            }}
        >
            <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface, borderWidth: 1, borderColor: tints.tasks.line }}>
                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15, color: tints.tasks.ink }}>{subjects.length}</Text>
            </View>
            <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 13, color: theme.text }}>
                    Subject{subjects.length === 1 ? '' : 's'} without class times
                </Text>
                <Text numberOfLines={1} style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 11.5, color: theme.textSecondary }}>
                    {subjects.map((s: any) => s.name).join(', ')}
                </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={tints.tasks.ink} />
        </TouchableOpacity>
    );
}

function ActionRow({ theme, tint, icon, title, body, onPress }: { theme: any; tint: any; icon: any; title: string; body: string; onPress: () => void }) {
    return (
        <TouchableOpacity
            onPress={onPress}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`${title}. ${body}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: Radius.xl, backgroundColor: theme.surfaceSecondary }}
        >
            <View style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: tint.fill, borderWidth: 1, borderColor: tint.line }}>
                <Ionicons name={icon} size={19} color={tint.ink} />
            </View>
            <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: theme.text }}>{title}</Text>
                <Text numberOfLines={1} style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 12, color: theme.textSecondary }}>{body}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.textTertiary} />
        </TouchableOpacity>
    );
}

/**
 * Shown in place of the timetable when the term has no classes yet — an empty
 * week reads as a bug rather than an invitation to add something.
 */
function EmptyWeek({ theme, tints, onScan, onAdd }: { theme: any; tints: any; onScan: () => void; onAdd: () => void }) {
    return (
        <Card radius={Radius['2xl']} padding={0} style={{ overflow: 'hidden' }}>
            <View style={{ alignItems: 'center', paddingTop: 18, paddingBottom: 10, backgroundColor: tints.schedule.fill, borderBottomWidth: 1, borderBottomColor: tints.schedule.line }}>
                <View style={{ width: 96, height: 96 }}>
                    {/* The PNG is transparent, so it needs no plate behind it. */}
                    <Image source={require('../../assets/images/confused.png')} style={{ width: 96, height: 96 }} resizeMode="contain" />
                </View>
            </View>
            <View style={{ padding: 16 }}>
                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 16.5, color: theme.text, textAlign: 'center' }}>No classes yet</Text>
                <Text style={{ fontFamily: 'Nunito_400Regular', fontSize: 13, lineHeight: 19, color: theme.textSecondary, textAlign: 'center', marginTop: 4 }}>
                    Scan a photo of your timetable and Fin fills in the week, or add classes one by one.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                    <TouchableOpacity onPress={onScan} accessibilityRole="button" style={{ flex: 1, height: 44, borderRadius: Radius.xl, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primary }}>
                        <Ionicons name="scan" size={16} color="#ffffff" />
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 14, color: '#ffffff' }}>Scan</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={onAdd} accessibilityRole="button" style={{ flex: 1, height: 44, borderRadius: Radius.xl, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surfaceSecondary }}>
                        <Ionicons name="add" size={17} color={theme.text} />
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 14, color: theme.text }}>Add class</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Card>
    );
}
