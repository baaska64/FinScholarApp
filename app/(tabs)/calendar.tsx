import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, ScrollView } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from 'nativewind';
import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useFocusedRef } from '@/components/useFocusedRef';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { SyncService } from '@/services/SyncService';
import Tabs from '@/components/ledger/Tabs';
import MonthGrid from '@/components/calendar/MonthGrid';
import DayPanel from '@/components/calendar/DayPanel';
import AgendaList, { AgendaEmpty } from '@/components/calendar/AgendaList';
import CalendarBand from '@/components/calendar/CalendarBand';
import ComingUp from '@/components/calendar/ComingUp';
import EventSheet, { type EventDraft } from '@/components/calendar/EventSheet';
import TermSheet from '@/components/calendar/TermSheet';
import CalendarImportModal from '@/components/calendar/CalendarImportModal';
import { getEventLabel, getEventTint } from '@/components/calendar/calendarTheme';
import BandSurface from '@/components/dashboard/BandSurface';
import PremiumPaywallModal from '@/components/PremiumPaywallModal';
import KeyboardSheet from '@/components/ui/KeyboardSheet';
import Card from '@/components/ui/Card';
import { AlertService } from '@/components/CustomAlert';
import { useSemesterContext } from '@/components/SemesterContext';
import { getBrand, getTheme, getTints, Radius } from '@/constants/Theme';
import { ListSkeleton } from '@/components/ui/LoadingSkeleton';
import SpotlightTarget from '@/components/spotlight/SpotlightTarget';
import { useScreenTour } from '@/components/spotlight/useScreenTour';
import { SPOTLIGHT_IDS, TOUR_KEYS, CALENDAR_TOUR } from '@/constants/tours';
import { useTabBarHeight } from '@/components/CustomTabBar';
import {
    EVENT_TYPE_ORDER,
    addMonths,
    collectCalendarItems,
    comingUpItems,
    filterItems,
    formatDateKeyShort,
    getCalendarFocus,
    getClassesForDate,
    getTermProgress,
    groupByDateKey,
    parseDateKey,
    pastItems,
    toDateKey,
    upcomingItems,
    type CalendarItem,
    type EventTypeKey,
} from '@/utils/calendarModel';

const generateId = () => Math.random().toString(36).substr(2, 9);

/** Page gutter. Matches the schedule tab so the two calendars line up. */
const GUTTER = 12;
/** Cards shown in the "Coming up" row before "See all". */
const COMING_UP_LIMIT = 8;

type ViewMode = 'month' | 'agenda';
type AgendaRange = 'upcoming' | 'past';

/**
 * The calendar tab.
 *
 * Rebuilt around one idea: **a day is not just its milestones.** It reads
 * classes and task deadlines out of the same ledger as the school's dates and
 * merges all three into one dated stream (`utils/calendarModel.ts`).
 *
 * ## Layout
 *
 * The same anatomy as Schedule — app bar pinned on the brand azure, a band
 * that scrolls away, then a pinned view switch over the page — but the band is
 * deliberately short and *useful*: instead of a headline card it carries the
 * selected week as seven tappable dates and the term's progress
 * (`CalendarBand`). The month is the subject of this tab, so the band gives up
 * the screen to it. Its rounded bottom corners are the calendar's own band
 * shape (dome on Home, slant on Grades, flat on Study).
 *
 * Below the switch, Month shows "Coming up" (`ComingUp`), the month card and
 * the selected day; Agenda shows the date-grouped list. Both render into the
 * one `ScrollView`, so nothing inside may own a nested vertical scroll — a
 * separately scrolling panel once stranded the day's content behind the
 * floating tab bar.
 *
 * There is no floating action button: the app-bar + opens an add/scan/term
 * sheet (as on Schedule), and the day header has its own one-tap Add.
 */
export default function CalendarScreen() {
    const { colorScheme } = useColorScheme();
    const isDark = colorScheme === 'dark';
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    const brand = getBrand(isDark);
    const insets = useSafeAreaInsets();
    const tabBarHeight = useTabBarHeight();

    const { selectedYear: activeYearId, selectedSemester: activeSemId, setYearAndSemester } = useSemesterContext();

    const [data, setData] = useState<any>(null);
    const [syncStatus, setSyncStatus] = useState<'syncing' | 'saved' | 'error' | 'offline'>('offline');
    const [isPremium, setIsPremium] = useState(SyncService.getIsPremium());

    // `today` is state, not a fresh `new Date()` per render: every relative
    // label and the "is this cell today" test has to agree within one paint,
    // and re-deriving it on each render made those disagree across a midnight
    // boundary while the screen was open.
    const [today, setToday] = useState(() => new Date());
    const [monthAnchor, setMonthAnchor] = useState(() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), 1);
    });
    const [selectedKey, setSelectedKey] = useState(() => toDateKey(new Date()));

    const [viewMode, setViewMode] = useState<ViewMode>('month');
    const [agendaRange, setAgendaRange] = useState<AgendaRange>('upcoming');

    const [showSearch, setShowSearch] = useState(false);
    const [query, setQuery] = useState('');
    const [showFilters, setShowFilters] = useState(false);
    const [activeTypes, setActiveTypes] = useState<EventTypeKey[]>([]);
    const [scope, setScope] = useState<'term' | 'all'>('all');
    const [showTasks, setShowTasks] = useState(true);
    const [showClasses, setShowClasses] = useState(true);

    const [selectMode, setSelectMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

    const [showActions, setShowActions] = useState(false);
    const [showPaywall, setShowPaywall] = useState(false);
    const [showImport, setShowImport] = useState(false);
    const [showTermSheet, setShowTermSheet] = useState(false);
    const [eventSheet, setEventSheet] = useState<{ open: boolean; editing: CalendarItem | null }>({
        open: false,
        editing: null,
    });

    // The app bar sits on the band, so its icons go light while focused.
    useFocusEffect(
        useCallback(() => {
            setStatusBarStyle('light', true);
            return () => setStatusBarStyle(isDark ? 'light' : 'dark', true);
        }, [isDark]),
    );

    // ── Data ──────────────────────────────────────────────────────────────────

    const loadLocalData = useCallback(async () => {
        let loaded: any = null;
        try {
            const local = await AsyncStorage.getItem('grade_ledger_v2_data');
            if (local) loaded = JSON.parse(local);
        } catch (e) {
            // A corrupt ledger must not blank the tab; fall through to empty.
        }

        if (!loaded || !Array.isArray(loaded.years)) loaded = { settings: {}, years: [] };

        // Backfill ids for milestones imported before they carried one —
        // without an id, edit and delete have nothing to match on.
        loaded.years.forEach((y: any) =>
            (y.semesters || []).forEach((s: any) => {
                if (!s.milestones) s.milestones = [];
                s.milestones.forEach((m: any) => {
                    if (!m.id) m.id = generateId();
                });
            }),
        );

        setData(loaded);
        setToday(new Date());
        setIsPremium(SyncService.getIsPremium());
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadLocalData();
        }, [loadLocalData]),
    );

    const focused = useFocusedRef();
    useEffect(() => {
        // Off screen, skip the reload; focus reloads anyway (see useFocusedRef).
        const unsubData = SyncService.subscribeDataChange(() => { if (focused.current) loadLocalData(); });
        const unsubState = SyncService.subscribe(state => {
            setSyncStatus(state === 'conflict' ? 'offline' : state);
        });
        return () => {
            unsubData();
            unsubState();
        };
    }, [loadLocalData]);

    const saveAndSync = useCallback(async (newData: any) => {
        setData(newData);
        await SyncService.pushLocalChanges(newData);
    }, []);

    useScreenTour(TOUR_KEYS.calendar, CALENDAR_TOUR, data !== null);

    // ── Derived ───────────────────────────────────────────────────────────────

    const currentYear = useMemo(
        () => data?.years?.find((y: any) => y.id === activeYearId),
        [data, activeYearId],
    );
    const currentSem = useMemo(
        () => currentYear?.semesters?.find((s: any) => s.id === activeSemId),
        [currentYear, activeSemId],
    );

    const allItems = useMemo(
        () => (data ? collectCalendarItems(data, { activeYearId, activeSemId }) : []),
        [data, activeYearId, activeSemId],
    );

    const visibleItems = useMemo(
        () =>
            filterItems(allItems, {
                query,
                types: activeTypes,
                scope,
                kinds: showTasks ? undefined : ['event'],
            }),
        [allItems, query, activeTypes, scope, showTasks],
    );

    const itemsByDate = useMemo(() => groupByDateKey(visibleItems), [visibleItems]);

    const termProgress = useMemo(() => getTermProgress(currentSem, today), [currentSem, today]);

    const comingUp = useMemo(() => comingUpItems(visibleItems, today, COMING_UP_LIMIT), [visibleItems, today]);
    const focus = useMemo(() => getCalendarFocus(visibleItems, today), [visibleItems, today]);

    const selectedItems = itemsByDate[selectedKey] || [];
    const selectedClasses = useMemo(() => {
        const date = parseDateKey(selectedKey);
        if (!showClasses || !date) return [];
        return getClassesForDate(currentSem, date);
    }, [showClasses, currentSem, selectedKey]);

    const agendaItems = useMemo(
        () => (agendaRange === 'upcoming' ? upcomingItems(visibleItems, today) : pastItems(visibleItems, today)),
        [visibleItems, agendaRange, today],
    );

    const termLabel = currentYear && currentSem ? `${currentYear.name} · ${currentSem.name}` : 'this term';
    const filtersActive = activeTypes.length > 0 || scope === 'term' || !showTasks || !showClasses;

    /**
     * Memoised so the sheet's "reset the form when it opens" effect does not
     * see a brand-new object on every unrelated render of this screen — which
     * would wipe whatever the student had typed the moment the sync indicator
     * ticked over.
     */
    const editingDraft = useMemo<EventDraft | null>(
        () =>
            eventSheet.editing
                ? {
                    title: eventSheet.editing.title,
                    dateKey: eventSheet.editing.dateKey,
                    type: eventSheet.editing.type || 'custom',
                    note: eventSheet.editing.note || '',
                }
                : null,
        [eventSheet.editing],
    );

    // ── Mutations ─────────────────────────────────────────────────────────────

    /**
     * Finds the semester an item lives in, which is not necessarily the active
     * one. The old screen could only edit inside the active term, so editing an
     * event that belonged to another semester silently switched the student's
     * whole term selection out from under them first.
     */
    const withSemester = (
        draft: any,
        yearId: string | null | undefined,
        semId: string | null | undefined,
    ) => {
        const yr = draft.years?.find((y: any) => y.id === (yearId || activeYearId));
        return yr?.semesters?.find((s: any) => s.id === (semId || activeSemId));
    };

    const handleSaveEvent = (form: EventDraft) => {
        const editing = eventSheet.editing;
        const nd = JSON.parse(JSON.stringify(data));
        const sem = withSemester(nd, editing?.yearId, editing?.semId);
        if (!sem) {
            AlertService.alert('No term selected', 'Pick a term from the header before adding events.');
            return;
        }
        if (!sem.milestones) sem.milestones = [];

        if (editing) {
            sem.milestones = sem.milestones.map((m: any) =>
                m.id === editing.id
                    ? { ...m, title: form.title, date: form.dateKey, type: form.type, note: form.note }
                    : m,
            );
        } else {
            sem.milestones.push({
                id: generateId(),
                title: form.title,
                date: form.dateKey,
                type: form.type,
                note: form.note,
            });
        }

        saveAndSync(nd);
        setEventSheet({ open: false, editing: null });
        selectDate(form.dateKey);
    };

    const deleteEvents = (targets: CalendarItem[]) => {
        const nd = JSON.parse(JSON.stringify(data));
        targets.forEach(target => {
            const sem = withSemester(nd, target.yearId, target.semId);
            if (!sem?.milestones) return;
            sem.milestones = sem.milestones.filter((m: any) => m.id !== target.id);
        });
        saveAndSync(nd);
    };

    const confirmDelete = (targets: CalendarItem[]) => {
        if (targets.length === 0) return;
        const label =
            targets.length === 1 ? `"${targets[0].title}"` : `${targets.length} events`;
        AlertService.alert('Delete event', `Delete ${label}? This cannot be undone.`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                    deleteEvents(targets);
                    setSelectedIds(new Set());
                    setSelectMode(false);
                    if (eventSheet.open) setEventSheet({ open: false, editing: null });
                },
            },
        ]);
    };

    const handleSetTermDate = (field: 'startDate' | 'endDate', dateKey: string) => {
        const nd = JSON.parse(JSON.stringify(data));
        const sem = withSemester(nd, activeYearId, activeSemId);
        if (!sem) return;
        sem[field] = dateKey;
        saveAndSync(nd);
    };

    const handleImport = (importedMilestones: any[]) => {
        const nd = JSON.parse(JSON.stringify(data));
        let yr = nd.years.find((y: any) => y.id === activeYearId);

        if (!yr) {
            if (nd.years.length === 0) {
                yr = { id: generateId(), name: 'Year 1', semesters: [] };
                nd.years.push(yr);
            } else {
                yr = nd.years[0];
            }
        }

        importedMilestones.forEach(event => {
            const semIndex = event.target_semester_index || 1;
            while (yr.semesters.length < semIndex) {
                yr.semesters.push({
                    id: generateId(),
                    name: `Semester ${yr.semesters.length + 1}`,
                    subjects: [],
                    milestones: [],
                });
            }
            const targetSem = yr.semesters[semIndex - 1];
            if (!targetSem.milestones) targetSem.milestones = [];
            targetSem.milestones.push({ ...event, id: generateId() });
        });

        saveAndSync(nd);
        if (yr && yr.semesters.length > 0) setYearAndSemester(yr.id, yr.semesters[0].id);
        AlertService.alert('Imported', `${importedMilestones.length} event${importedMilestones.length === 1 ? '' : 's'} added to your calendar.`);
    };

    // ── Navigation helpers ────────────────────────────────────────────────────

    const goToday = () => {
        const now = new Date();
        setToday(now);
        setMonthAnchor(new Date(now.getFullYear(), now.getMonth(), 1));
        setSelectedKey(toDateKey(now));
    };

    /** Selects a day and keeps the month card on it (the band's week follows on its own). */
    const selectDate = useCallback((dateKey: string) => {
        setSelectedKey(dateKey);
        const date = parseDateKey(dateKey);
        if (!date) return;
        setMonthAnchor(m =>
            date.getMonth() !== m.getMonth() || date.getFullYear() !== m.getFullYear()
                ? new Date(date.getFullYear(), date.getMonth(), 1)
                : m,
        );
    }, []);

    const openTask = (item: CalendarItem) => {
        if (item.yearId && item.semId && !item.isCurrentTerm) setYearAndSemester(item.yearId, item.semId);
        router.push({ pathname: '/(tabs)/requirements', params: item.subjectId ? { subjectId: item.subjectId } : {} });
    };

    const openSchedule = () => router.push('/(tabs)/schedule');

    const openAddEvent = () => setEventSheet({ open: true, editing: null });
    const openTermSheet = useCallback(() => setShowTermSheet(true), []);
    const openComingUpItem = useCallback((item: CalendarItem) => {
        setViewMode('month');
        selectDate(item.dateKey);
    }, [selectDate]);

    const toggleType = (type: EventTypeKey) => {
        setActiveTypes(prev => (prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]));
    };

    const toggleSelected = (item: CalendarItem) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(item.id)) next.delete(item.id);
            else next.add(item.id);
            return next;
        });
    };

    if (!data) {
        return (
            <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
                <ListSkeleton count={4} cardHeight={70} />
            </SafeAreaView>
        );
    }

    const hasTerms = data.years.length > 0;
    const ready = hasTerms && !!activeSemId && !!currentSem;
    const showingToday =
        monthAnchor.getMonth() === today.getMonth() &&
        monthAnchor.getFullYear() === today.getFullYear() &&
        selectedKey === toDateKey(today);

    const startKey = termProgress.startKey;
    const endKey = termProgress.endKey;
    const rangeLabel = startKey && endKey ? `${formatDateKeyShort(startKey)} – ${formatDateKeyShort(endKey)}` : '';

    const circleButton = {
        width: 36,
        height: 36,
        borderRadius: Radius.full,
        alignItems: 'center' as const,
        justifyContent: 'center' as const,
    };
    const trackFill = isDark ? theme.surfaceSecondary : '#eceef6';

    // ── Render ────────────────────────────────────────────────────────────────

    return (
        <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: theme.background }}>
            {/* ══ App bar, on the band ══════════════════════════════════════════
                   Same anatomy as Schedule, Grades and Home: the title, the term
                   switcher as its subtitle, then the actions. */}
            <View style={{ backgroundColor: brand.heroFrom, paddingTop: insets.top, zIndex: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER, paddingTop: 6, paddingBottom: 6, gap: 8 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <Text accessibilityRole="header" numberOfLines={1} style={{ fontFamily: 'Nunito_900Black', fontSize: 20, color: brand.onHero, letterSpacing: -0.4 }}>
                            Calendar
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
                        {(syncStatus === 'offline' || syncStatus === 'error') && <Ionicons name="cloud-offline" size={18} color={brand.onHeroMuted} />}
                    </View>

                    <TouchableOpacity
                        onPress={() => router.push('/(tabs)/profile')}
                        accessibilityRole="button"
                        accessibilityLabel="Settings"
                        style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.well, borderWidth: 1, borderColor: brand.wellLine }}
                    >
                        <Ionicons name="settings-outline" size={18} color={brand.onHero} />
                    </TouchableOpacity>

                    {/* The tour points here: scanning the school calendar is one
                        of the sheet's actions, and this button is always mounted. */}
                    <SpotlightTarget id={SPOTLIGHT_IDS.calendarImport}>
                        <TouchableOpacity
                            onPress={() => (ready ? setShowActions(true) : setShowImport(true))}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel="Add an event, scan a school calendar or set term dates"
                            style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' }}
                        >
                            <Ionicons name="add" size={22} color={brand.heroTo} />
                        </TouchableOpacity>
                    </SpotlightTarget>
                </View>
            </View>

            {!ready ? (
                <ScrollView contentContainerStyle={{ padding: GUTTER + 4, paddingTop: 24, paddingBottom: tabBarHeight + 24 }}>
                    <Card radius={Radius['2xl']}>
                        <Ionicons name="calendar-outline" size={30} color={tints.schedule.ink} />
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 17, color: theme.text, marginTop: 10 }}>
                            {hasTerms ? 'No semester selected' : 'No academic terms yet'}
                        </Text>
                        <Text style={{ fontFamily: 'Nunito_400Regular', fontSize: 13, lineHeight: 19, color: theme.textSecondary, marginTop: 4 }}>
                            {hasTerms
                                ? 'Pick a term from the switcher at the top to see its calendar.'
                                : 'Your calendar hangs off a term. Set one up and every date you add will have a home.'}
                        </Text>
                        {!hasTerms && (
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
                <ScrollView
                    style={{ flex: 1 }}
                    stickyHeaderIndices={[1]}
                    contentContainerStyle={{ paddingBottom: tabBarHeight + 24 }}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    {/* ── Band: the week and the term ──────────────────────── */}
                    <View style={{ borderBottomLeftRadius: Radius['3xl'], borderBottomRightRadius: Radius['3xl'], overflow: 'hidden' }}>
                        <BandSurface isDark={isDark} motif="none" style={{ paddingHorizontal: GUTTER - 2, paddingTop: 2, paddingBottom: 16 }}>
                            <CalendarBand
                                isDark={isDark}
                                today={today}
                                selectedKey={selectedKey}
                                itemsByDate={itemsByDate}
                                term={termProgress}
                                onSelectDate={selectDate}
                                onOpenTerm={openTermSheet}
                            />
                        </BandSurface>
                    </View>

                    {/* ── Pinned: view switch, search, filters ─────────────── */}
                    <View style={{ paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 10, backgroundColor: theme.background }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <View style={{ flex: 1, flexDirection: 'row', borderRadius: Radius.full, padding: 3, backgroundColor: trackFill }}>
                                {([
                                    { key: 'month', label: 'Month', icon: 'grid-outline' },
                                    { key: 'agenda', label: 'Agenda', icon: 'list' },
                                ] as const).map(mode => {
                                    const active = viewMode === mode.key;
                                    return (
                                        <TouchableOpacity
                                            key={mode.key}
                                            onPress={() => setViewMode(mode.key)}
                                            activeOpacity={0.8}
                                            accessibilityRole="tab"
                                            accessibilityState={{ selected: active }}
                                            accessibilityLabel={`${mode.label} view`}
                                            style={{
                                                flex: 1, height: 36, borderRadius: Radius.full,
                                                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
                                                backgroundColor: active ? theme.primary : 'transparent',
                                            }}
                                        >
                                            <Ionicons name={mode.icon} size={14} color={active ? '#ffffff' : theme.textSecondary} />
                                            <Text style={{ fontSize: 12.5, fontFamily: 'Nunito_800ExtraBold', color: active ? '#ffffff' : theme.textSecondary }}>{mode.label}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <TouchableOpacity
                                onPress={() => {
                                    setShowSearch(s => !s);
                                    if (showSearch) setQuery('');
                                }}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel={showSearch ? 'Close search' : 'Search events'}
                                accessibilityState={{ selected: showSearch }}
                                style={{ ...circleButton, width: 42, height: 42, backgroundColor: showSearch ? theme.primary : trackFill }}
                            >
                                <Ionicons name="search" size={17} color={showSearch ? '#ffffff' : theme.textSecondary} />
                            </TouchableOpacity>

                            <TouchableOpacity
                                onPress={() => setShowFilters(f => !f)}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel={showFilters ? 'Hide filters' : 'Show filters'}
                                accessibilityState={{ selected: showFilters }}
                                style={{ ...circleButton, width: 42, height: 42, backgroundColor: showFilters || filtersActive ? theme.primary : trackFill }}
                            >
                                <Ionicons name="options-outline" size={17} color={showFilters || filtersActive ? '#ffffff' : theme.textSecondary} />
                            </TouchableOpacity>
                        </View>

                        {showSearch && (
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    marginTop: 8,
                                    paddingHorizontal: 12,
                                    height: 40,
                                    borderRadius: Radius.full,
                                    backgroundColor: theme.surface,
                                    borderWidth: 1,
                                    borderColor: theme.cardBorder,
                                }}
                            >
                                <Ionicons name="search" size={15} color={theme.textTertiary} />
                                <TextInput
                                    autoFocus
                                    value={query}
                                    onChangeText={setQuery}
                                    placeholder="Search events, tasks, subjects…"
                                    placeholderTextColor={theme.textTertiary}
                                    accessibilityLabel="Search the calendar"
                                    style={{ flex: 1, marginLeft: 8, fontFamily: 'Nunito_600SemiBold', fontSize: 14, color: theme.text, paddingVertical: 0 }}
                                />
                                {query.length > 0 && (
                                    <TouchableOpacity
                                        onPress={() => setQuery('')}
                                        accessibilityRole="button"
                                        accessibilityLabel="Clear search"
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    >
                                        <Ionicons name="close-circle" size={16} color={theme.textTertiary} />
                                    </TouchableOpacity>
                                )}
                            </View>
                        )}

                        {showFilters && (
                            <View style={{ marginTop: 8 }}>
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 4 }}>
                                    <FilterChip
                                        label={scope === 'term' ? 'This term' : 'All terms'}
                                        icon={scope === 'term' ? 'bookmark' : 'albums-outline'}
                                        active={scope === 'term'}
                                        theme={theme}
                                        onPress={() => setScope(s => (s === 'term' ? 'all' : 'term'))}
                                        accessibilityLabel={
                                            scope === 'term'
                                                ? 'Showing this term only. Tap to show all terms.'
                                                : 'Showing all terms. Tap to show this term only.'
                                        }
                                    />
                                    <FilterChip
                                        label="Deadlines"
                                        icon={showTasks ? 'checkbox' : 'square-outline'}
                                        active={showTasks}
                                        theme={theme}
                                        onPress={() => setShowTasks(v => !v)}
                                        accessibilityLabel={showTasks ? 'Hide task deadlines' : 'Show task deadlines'}
                                    />
                                    <FilterChip
                                        label="Classes"
                                        icon={showClasses ? 'checkbox' : 'square-outline'}
                                        active={showClasses}
                                        theme={theme}
                                        onPress={() => setShowClasses(v => !v)}
                                        accessibilityLabel={showClasses ? 'Hide classes' : 'Show classes'}
                                    />
                                </ScrollView>

                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 4, marginTop: 6 }}>
                                    {EVENT_TYPE_ORDER.map(type => {
                                        const tint = getEventTint(type, isDark);
                                        const active = activeTypes.includes(type);
                                        return (
                                            <TouchableOpacity
                                                key={type}
                                                onPress={() => toggleType(type)}
                                                accessibilityRole="checkbox"
                                                accessibilityState={{ checked: active }}
                                                accessibilityLabel={`Filter by ${getEventLabel(type)}`}
                                                style={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    paddingHorizontal: 10,
                                                    height: 30,
                                                    borderRadius: Radius.full,
                                                    borderWidth: 1,
                                                    backgroundColor: active ? tint.fill : theme.surface,
                                                    borderColor: active ? tint.solid : theme.cardBorder,
                                                }}
                                            >
                                                <View style={{ width: 7, height: 7, borderRadius: 4, marginRight: 6, backgroundColor: tint.solid }} />
                                                <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: active ? tint.ink : theme.textSecondary }}>
                                                    {getEventLabel(type)}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>
                            </View>
                        )}
                    </View>

                    {/* ── Body ─────────────────────────────────────────────── */}
                    {viewMode === 'month' ? (
                        <View style={{ paddingTop: 4 }}>
                            <ComingUp
                                isDark={isDark}
                                today={today}
                                items={comingUp}
                                weekCount={focus.weekCount}
                                gutter={GUTTER}
                                onPressItem={openComingUpItem}
                                onSeeAll={() => {
                                    setAgendaRange('upcoming');
                                    setViewMode('agenda');
                                }}
                                onScan={() => setShowImport(true)}
                                onAdd={openAddEvent}
                            />

                            {/* The month, as a card on the page like every other surface. */}
                            <View style={{ paddingHorizontal: GUTTER, marginTop: 16 }}>
                                <Card padding={0} radius={Radius['2xl']} style={{ overflow: 'hidden' }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 14, paddingRight: 10, paddingTop: 11, paddingBottom: 4 }}>
                                        <Text
                                            accessibilityRole="header"
                                            style={{ flex: 1, fontFamily: 'Nunito_900Black', fontSize: 17, color: theme.text, letterSpacing: -0.3 }}
                                        >
                                            {monthAnchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                                        </Text>
                                        {!showingToday && (
                                            <TouchableOpacity
                                                onPress={goToday}
                                                activeOpacity={0.75}
                                                accessibilityRole="button"
                                                accessibilityLabel="Jump to today"
                                                style={{ paddingHorizontal: 11, height: 28, justifyContent: 'center', borderRadius: Radius.full, backgroundColor: tints.schedule.fill, borderWidth: 1, borderColor: tints.schedule.line }}
                                            >
                                                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: tints.schedule.ink }}>Today</Text>
                                            </TouchableOpacity>
                                        )}
                                        <TouchableOpacity
                                            onPress={() => setMonthAnchor(m => addMonths(m, -1))}
                                            activeOpacity={0.7}
                                            accessibilityRole="button"
                                            accessibilityLabel="Previous month"
                                            style={{ ...circleButton, width: 30, height: 30, backgroundColor: theme.surfaceSecondary }}
                                        >
                                            <Ionicons name="chevron-back" size={15} color={theme.textSecondary} />
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => setMonthAnchor(m => addMonths(m, 1))}
                                            activeOpacity={0.7}
                                            accessibilityRole="button"
                                            accessibilityLabel="Next month"
                                            style={{ ...circleButton, width: 30, height: 30, backgroundColor: theme.surfaceSecondary }}
                                        >
                                            <Ionicons name="chevron-forward" size={15} color={theme.textSecondary} />
                                        </TouchableOpacity>
                                    </View>
                                    <MonthGrid
                                        month={monthAnchor}
                                        today={today}
                                        selectedKey={selectedKey}
                                        itemsByDate={itemsByDate}
                                        termStartKey={termProgress.startKey}
                                        termEndKey={termProgress.endKey}
                                        onSelectDate={selectDate}
                                        onChangeMonth={delta => setMonthAnchor(m => addMonths(m, delta))}
                                    />
                                </Card>
                            </View>

                            <View style={{ paddingHorizontal: GUTTER + 2, paddingTop: 18 }}>
                                <DayPanel
                                    dateKey={selectedKey}
                                    today={today}
                                    items={selectedItems}
                                    classes={selectedClasses}
                                    onAddEvent={openAddEvent}
                                    onEditEvent={item => setEventSheet({ open: true, editing: item })}
                                    onDeleteEvent={item => confirmDelete([item])}
                                    onPressTask={openTask}
                                    onPressClass={openSchedule}
                                />
                            </View>
                        </View>
                    ) : (
                        <View style={{ paddingHorizontal: GUTTER + 2 }}>
                            {/* Agenda controls */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 2, paddingBottom: 4, gap: 6 }}>
                                {(['upcoming', 'past'] as const).map(range => {
                                    const active = agendaRange === range;
                                    return (
                                        <TouchableOpacity
                                            key={range}
                                            onPress={() => setAgendaRange(range)}
                                            activeOpacity={0.8}
                                            accessibilityRole="tab"
                                            accessibilityState={{ selected: active }}
                                            accessibilityLabel={range === 'upcoming' ? 'Upcoming items' : 'Past items'}
                                            style={{
                                                paddingHorizontal: 13,
                                                height: 30,
                                                justifyContent: 'center',
                                                borderRadius: Radius.full,
                                                backgroundColor: active ? tints.schedule.fill : 'transparent',
                                                borderWidth: 1,
                                                borderColor: active ? tints.schedule.line : theme.cardBorder,
                                            }}
                                        >
                                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: active ? tints.schedule.ink : theme.textSecondary }}>
                                                {range === 'upcoming' ? 'Upcoming' : 'Past'}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}

                                <View style={{ flex: 1 }} />

                                {selectMode ? (
                                    <>
                                        <TouchableOpacity
                                            onPress={() => confirmDelete(agendaItems.filter(i => i.kind === 'event' && selectedIds.has(i.id)))}
                                            disabled={selectedIds.size === 0}
                                            accessibilityRole="button"
                                            accessibilityLabel={`Delete ${selectedIds.size} selected events`}
                                            accessibilityState={{ disabled: selectedIds.size === 0 }}
                                            style={{
                                                paddingHorizontal: 12,
                                                height: 30,
                                                justifyContent: 'center',
                                                borderRadius: Radius.full,
                                                backgroundColor: selectedIds.size === 0 ? theme.surfaceSecondary : tints.danger.solid,
                                            }}
                                        >
                                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: selectedIds.size === 0 ? theme.textTertiary : '#ffffff' }}>
                                                {`Delete ${selectedIds.size || ''}`.trim()}
                                            </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            onPress={() => {
                                                setSelectMode(false);
                                                setSelectedIds(new Set());
                                            }}
                                            accessibilityRole="button"
                                            accessibilityLabel="Leave select mode"
                                            style={{ paddingHorizontal: 10, height: 30, justifyContent: 'center' }}
                                        >
                                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textSecondary }}>Done</Text>
                                        </TouchableOpacity>
                                    </>
                                ) : (
                                    <TouchableOpacity
                                        onPress={() => setSelectMode(true)}
                                        accessibilityRole="button"
                                        accessibilityLabel="Select events to delete"
                                        style={{ paddingHorizontal: 12, height: 30, justifyContent: 'center', borderRadius: Radius.full, borderWidth: 1, borderColor: theme.cardBorder }}
                                    >
                                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textSecondary }}>Select</Text>
                                    </TouchableOpacity>
                                )}
                            </View>

                            {agendaItems.length === 0 ? (
                                <AgendaEmpty
                                    title={
                                        query || filtersActive
                                            ? 'Nothing matches those filters'
                                            : agendaRange === 'upcoming'
                                                ? 'Nothing coming up'
                                                : 'Nothing behind you yet'
                                    }
                                    body={
                                        query || filtersActive
                                            ? 'Try clearing the search or turning a filter back on.'
                                            : 'Add exam weeks, deadlines and holidays — or scan your school’s academic calendar from the + button.'
                                    }
                                />
                            ) : (
                                <AgendaList
                                    items={agendaItems}
                                    today={today}
                                    reversed={agendaRange === 'past'}
                                    showTerm={scope === 'all'}
                                    selectMode={selectMode}
                                    selectedIds={selectedIds}
                                    onToggleSelect={toggleSelected}
                                    onPressEvent={item => setEventSheet({ open: true, editing: item })}
                                    onEditEvent={item => setEventSheet({ open: true, editing: item })}
                                    onDeleteEvent={item => confirmDelete([item])}
                                    onPressTask={openTask}
                                />
                            )}
                        </View>
                    )}
                </ScrollView>
            )}

            {/* ── The + button's sheet ─────────────────────────────────────── */}
            <KeyboardSheet
                visible={showActions}
                onClose={() => setShowActions(false)}
                title="Your calendar"
                subtitle={termLabel}
                icon="calendar-outline"
                tint={tints.schedule}
            >
                <View style={{ gap: 8 }}>
                    <ActionRow theme={theme} tint={tints.schedule} icon="add" title="Add an event" body={`On ${formatDateKeyShort(selectedKey)}`} onPress={() => { setShowActions(false); setTimeout(openAddEvent, 250); }} />
                    <ActionRow theme={theme} tint={tints.tools} icon="sparkles" title="Scan a school calendar" body="Fin pulls out exams, holidays and deadlines" onPress={() => { setShowActions(false); setTimeout(() => setShowImport(true), 250); }} />
                    <ActionRow theme={theme} tint={tints.attendance} icon="calendar-number-outline" title="Term dates" body={rangeLabel || 'Shows how far through the term you are'} onPress={() => { setShowActions(false); setTimeout(openTermSheet, 250); }} />
                </View>
            </KeyboardSheet>

            <EventSheet
                visible={eventSheet.open}
                editing={editingDraft}
                defaultDateKey={selectedKey}
                termLabel={
                    eventSheet.editing?.semName
                        ? `${eventSheet.editing.yearName} · ${eventSheet.editing.semName}`
                        : termLabel
                }
                onClose={() => setEventSheet({ open: false, editing: null })}
                onSave={handleSaveEvent}
                onDelete={
                    eventSheet.editing
                        ? () => {
                            // Dismiss the sheet before the confirm: two stacked
                            // native modals are unreliable, and the question is
                            // about the event, not the form.
                            const target = eventSheet.editing!;
                            setEventSheet({ open: false, editing: null });
                            confirmDelete([target]);
                        }
                        : undefined
                }
            />

            <TermSheet
                visible={showTermSheet}
                onClose={() => setShowTermSheet(false)}
                termLabel={termLabel}
                progress={termProgress}
                onSetDate={handleSetTermDate}
            />

            <CalendarImportModal visible={showImport} onClose={() => setShowImport(false)} onImport={handleImport} />

            <PremiumPaywallModal visible={showPaywall} onClose={() => setShowPaywall(false)} />
        </SafeAreaView>
    );
}

// ─── Small pieces ─────────────────────────────────────────────────────────────

function FilterChip({
    label,
    icon,
    active,
    theme,
    onPress,
    accessibilityLabel,
}: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    active: boolean;
    theme: ReturnType<typeof getTheme>;
    onPress: () => void;
    accessibilityLabel: string;
}) {
    return (
        <TouchableOpacity
            onPress={onPress}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: active }}
            accessibilityLabel={accessibilityLabel}
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                height: 30,
                borderRadius: Radius.full,
                borderWidth: 1,
                backgroundColor: active ? theme.primary : theme.surface,
                borderColor: active ? theme.primary : theme.cardBorder,
            }}
        >
            <Ionicons name={icon} size={12} color={active ? '#ffffff' : theme.textSecondary} style={{ marginRight: 4 }} />
            <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: active ? '#ffffff' : theme.textSecondary }}>
                {label}
            </Text>
        </TouchableOpacity>
    );
}

/** One row of the + sheet. Same shape as Schedule's, so the two sheets match. */
function ActionRow({ theme, tint, icon, title, body, onPress }: { theme: any; tint: any; icon: keyof typeof Ionicons.glyphMap; title: string; body: string; onPress: () => void }) {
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
