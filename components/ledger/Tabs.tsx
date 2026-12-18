import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Modal, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from 'nativewind';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSemesterContext } from '@/components/SemesterContext';
import { getTheme, getBrand, Radius, Shadows } from '@/constants/Theme';
import { parseDateKey } from '@/utils/calendarModel';
import SpotlightTarget from '@/components/spotlight/SpotlightTarget';

export interface TabsProps {
    years?: any[];
    activeYearId?: string | null;
    activeSemId?: string | null;
    onSelectYear?: (id: string) => void;
    onSelectSem?: (id: string) => void;
    activeTab?: 'all' | 'tracked';
    setActiveTab?: (tab: 'all' | 'tracked') => void;
    /**
     * When set, the term selector registers itself as a guided-tour target.
     * Only one screen should pass this so the tour never highlights a copy
     * of the selector sitting on an unfocused tab.
     */
    spotlightId?: string;
    /**
     * Renders the trigger as a small inline chip instead of a full-width row.
     * Used by screens that put the term switcher inside their app bar so the
     * content underneath starts as high up the screen as possible.
     */
    compact?: boolean;
    /**
     * Lets a screen supply its own trigger while still using this component's
     * term list and selection wiring. The callback receives an opener and the
     * current term label; the spotlight wrapper is applied around whatever it
     * returns.
     */
    renderTrigger?: (open: () => void, label: string) => React.ReactNode;
}

export default function Tabs({ 
    years = [], 
    activeYearId = null, 
    activeSemId = null, 
    onSelectYear, 
    onSelectSem,
    activeTab,
    setActiveTab,
    spotlightId,
    compact = false,
    renderTrigger,
}: TabsProps) {
    const { colorScheme } = useColorScheme();
    const isDark = colorScheme === 'dark';
    const theme = getTheme(isDark);
    const [modalVisible, setModalVisible] = useState(false);
    const { setYearAndSemester } = useSemesterContext();
    const router = useRouter();

    const currentYear = years.find((y: any) => y.id === activeYearId);
    const currentSem = currentYear?.semesters?.find((s: any) => s.id === activeSemId);

    const buttonLabel = currentYear && currentSem 
        ? `${currentYear.name} • ${currentSem.name}`
        : currentYear 
            ? currentYear.name 
            : 'Select Term';

    const termModal = (
        <Modal
            visible={modalVisible}
            transparent={true}
            animationType="slide"
            onRequestClose={() => setModalVisible(false)}
        >
            <TermSwitcherSheet
                years={years}
                activeYearId={activeYearId}
                activeSemId={activeSemId}
                isDark={isDark}
                onSelectYear={onSelectYear}
                onSelectSem={onSelectSem}
                setYearAndSemester={setYearAndSemester}
                close={() => setModalVisible(false)}
                router={router}
            />
        </Modal>
    );

    if (renderTrigger) {
        return (
            <View style={{ maxWidth: '100%' }}>
                <SpotlightTarget id={spotlightId} style={{ maxWidth: '100%' }}>
                    {renderTrigger(() => setModalVisible(true), buttonLabel)}
                </SpotlightTarget>
                {termModal}
            </View>
        );
    }

    if (compact) {
        return (
            <View style={{ alignSelf: 'flex-start' }}>
                <SpotlightTarget id={spotlightId}>
                    <TouchableOpacity
                        onPress={() => setModalVisible(true)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={`Active term: ${buttonLabel}. Tap to switch term.`}
                        className="flex-row items-center"
                        style={{ paddingVertical: 2, paddingRight: 4 }}
                    >
                        <Text
                            numberOfLines={1}
                            className={`font-nunito-bold text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}
                            style={{ maxWidth: 190 }}
                        >
                            {buttonLabel}
                        </Text>
                        <Ionicons name="chevron-down" size={13} color={isDark ? '#94a3b8' : '#64748b'} style={{ marginLeft: 3 }} />
                    </TouchableOpacity>
                </SpotlightTarget>
                {termModal}
            </View>
        );
    }

    return (
        <View className="mb-4 mt-2 z-50">
            <View className="flex-row items-center justify-between gap-3">
                {/* Term Selector Button */}
                <SpotlightTarget id={spotlightId} style={{ flex: 1 }}>
                <TouchableOpacity 
                    onPress={() => setModalVisible(true)}
                    activeOpacity={0.7}
                    style={{
                        borderRadius: Radius.full,
                        borderWidth: 1,
                        borderColor: isDark ? theme.cardBorder : '#e2e8f0',
                        backgroundColor: isDark ? theme.surfaceSecondary : theme.surface,
                        ...Shadows.sm,
                    }}
                    className="flex-row items-center justify-between px-4 py-2.5"
                >
                    <View className="flex-row items-center flex-1 mr-2">
                        <View className={`w-8 h-8 rounded-full items-center justify-center mr-2.5 ${isDark ? 'bg-indigo-950/60' : 'bg-indigo-50'}`}>
                            <Ionicons name="calendar" size={15} color={isDark ? '#818cf8' : '#4f46e5'} />
                        </View>
                        <Text 
                            numberOfLines={1} 
                            className={`font-nunito-bold text-sm flex-1 ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                        >
                            {buttonLabel}
                        </Text>
                    </View>
                    <Ionicons name="chevron-down" size={18} color={isDark ? '#94a3b8' : '#64748b'} />
                </TouchableOpacity>
                </SpotlightTarget>

                {/* View Filter Tabs (All / Tracked) */}
                {setActiveTab && (
                    <View 
                        style={{ borderRadius: Radius.full }}
                        className={`flex-row p-1 border ${isDark ? 'bg-slate-800/80 border-slate-700/60' : 'bg-slate-100 border-slate-200'}`}
                    >
                        <TouchableOpacity
                            onPress={() => setActiveTab('all')}
                            activeOpacity={0.7}
                            style={{ borderRadius: Radius.full, ...(activeTab === 'all' ? Shadows.sm : {}) }}
                            className={`px-3 py-1.5 flex-row items-center ${
                                activeTab === 'all' 
                                    ? (isDark ? 'bg-indigo-500' : 'bg-indigo-600') 
                                    : 'bg-transparent'
                            }`}
                        >
                            <Ionicons 
                                name="layers-outline" 
                                size={14} 
                                color={activeTab === 'all' ? '#ffffff' : (isDark ? '#94a3b8' : '#64748b')} 
                                style={{ marginRight: 4 }}
                            />
                            <Text className={`font-nunito-bold text-xs ${
                                activeTab === 'all' ? 'text-white' : (isDark ? 'text-slate-400' : 'text-slate-600')
                            }`}>
                                All
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => setActiveTab('tracked')}
                            activeOpacity={0.7}
                            style={{ borderRadius: Radius.full, ...(activeTab === 'tracked' ? Shadows.sm : {}) }}
                            className={`px-3 py-1.5 flex-row items-center ${
                                activeTab === 'tracked' 
                                    ? (isDark ? 'bg-indigo-500' : 'bg-indigo-600') 
                                    : 'bg-transparent'
                            }`}
                        >
                            <Ionicons 
                                name="eye-outline" 
                                size={14} 
                                color={activeTab === 'tracked' ? '#ffffff' : (isDark ? '#94a3b8' : '#64748b')} 
                                style={{ marginRight: 4 }}
                            />
                            <Text className={`font-nunito-bold text-xs ${
                                activeTab === 'tracked' ? 'text-white' : (isDark ? 'text-slate-400' : 'text-slate-600')
                            }`}>
                                Tracked
                            </Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>

            {termModal}
        </View>
    );
}


interface TermSwitcherSheetProps {
    years: any[];
    activeYearId: string | null;
    activeSemId: string | null;
    isDark: boolean;
    onSelectYear?: (id: string) => void;
    onSelectSem?: (id: string) => void;
    setYearAndSemester: (yearId: string, semId: string) => void;
    close: () => void;
    router: any;
}

/** Compact date span ("Aug 12 – Dec 11") for a semester row; null if undated. */
function formatShortRange(startDate?: string, endDate?: string): string | null {
    const fmt = (raw?: string) => {
        if (!raw) return null;
        const d = parseDateKey(raw) ?? new Date(raw);
        if (!d || isNaN(d.getTime())) return null;
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    };
    const start = fmt(startDate);
    const end = fmt(endDate);
    if (start && end) return `${start} – ${end}`;
    if (start) return `Starts ${start}`;
    if (end) return `Ends ${end}`;
    return null;
}

/** One quiet metadata line describing what lives inside a semester. */
function describeSemester(sem: any): string {
    const parts: string[] = [];
    const range = formatShortRange(sem?.startDate, sem?.endDate);
    if (range) parts.push(range);

    const subjectCount = Array.isArray(sem?.subjects) ? sem.subjects.length : 0;
    const classCount = Array.isArray(sem?.classes) ? sem.classes.length : 0;

    if (subjectCount > 0) parts.push(`${subjectCount} subject${subjectCount === 1 ? '' : 's'}`);
    if (classCount > 0) parts.push(`${classCount} class${classCount === 1 ? '' : 'es'}`);
    if (parts.length === 0) return 'No subjects yet';
    return parts.join(' · ');
}

/**
 * The term picker sheet. Shared by both Tabs variants so the compact chip in a
 * screen header and the full-width selector open the exact same list.
 */
function TermSwitcherSheet({
    years,
    activeYearId,
    activeSemId,
    isDark,
    onSelectYear,
    onSelectSem,
    setYearAndSemester,
    close,
    router,
}: TermSwitcherSheetProps) {
    const theme = getTheme(isDark);
    const brand = getBrand(isDark);
    const insets = useSafeAreaInsets();

    const totalTerms = years.reduce(
        (acc: number, y: any) => acc + (Array.isArray(y?.semesters) ? y.semesters.length : 0),
        0
    );

    const openManager = () => {
        close();
        router.push('/(tabs)/academic-manager');
    };

    return (
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: theme.overlay }}>
            <Pressable style={{ flex: 1 }} onPress={close} />

            <View
                style={{
                    maxHeight: '82%',
                    borderTopLeftRadius: Radius['4xl'],
                    borderTopRightRadius: Radius['4xl'],
                    backgroundColor: theme.surface,
                    borderTopWidth: 1,
                    borderColor: theme.cardBorder,
                    paddingTop: 10,
                    paddingBottom: Math.max(18, insets.bottom + 10),
                }}
            >
                {/* Grab handle */}
                <View style={{ alignItems: 'center', marginBottom: 12 }}>
                    <View style={{ width: 42, height: 4.5, borderRadius: 3, backgroundColor: theme.cardBorder }} />
                </View>

                {/* Header */}
                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingHorizontal: 20,
                        marginBottom: 14,
                    }}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1 }}>
                        <View
                            style={{
                                width: 38,
                                height: 38,
                                borderRadius: 13,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: brand.wash,
                                borderWidth: 1,
                                borderColor: brand.washLine,
                            }}
                        >
                            <Ionicons name="calendar-outline" size={19} color={brand.ink} />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text
                                accessibilityRole="header"
                                style={{
                                    fontFamily: 'Nunito_900Black',
                                    fontSize: 19,
                                    letterSpacing: -0.3,
                                    color: theme.text,
                                }}
                            >
                                Switch Term
                            </Text>
                            <Text
                                numberOfLines={1}
                                style={{
                                    fontFamily: 'Nunito_600SemiBold',
                                    fontSize: 12,
                                    color: theme.textTertiary,
                                    marginTop: 1,
                                }}
                            >
                                {years.length > 0
                                    ? `${years.length} year${years.length === 1 ? '' : 's'} · ${totalTerms} term${totalTerms === 1 ? '' : 's'}`
                                    : 'Choose where your subjects & schedule live'}
                            </Text>
                        </View>
                    </View>

                    <TouchableOpacity
                        onPress={close}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel="Close term switcher"
                        style={{
                            width: 34,
                            height: 34,
                            borderRadius: 17,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: theme.surfaceSecondary,
                        }}
                    >
                        <Ionicons name="close" size={18} color={theme.textSecondary} />
                    </TouchableOpacity>
                </View>

                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}
                >
                    {years.length === 0 ? (
                        <View style={{ alignItems: 'center', paddingVertical: 24, paddingHorizontal: 12 }}>
                            <View
                                style={{
                                    width: 64,
                                    height: 64,
                                    borderRadius: 22,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: brand.wash,
                                    borderWidth: 1,
                                    borderColor: brand.washLine,
                                    marginBottom: 14,
                                }}
                            >
                                <Ionicons name="school-outline" size={30} color={brand.ink} />
                            </View>
                            <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 17, color: theme.text, marginBottom: 6 }}>
                                No academic terms yet
                            </Text>
                            <Text
                                style={{
                                    fontFamily: 'Nunito_400Regular',
                                    fontSize: 13.5,
                                    lineHeight: 19,
                                    color: theme.textSecondary,
                                    textAlign: 'center',
                                    marginBottom: 20,
                                    maxWidth: 280,
                                }}
                            >
                                Create your first school year and semester so Fin knows where to store your classes and grades.
                            </Text>
                            <TouchableOpacity
                                onPress={openManager}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                style={{
                                    paddingHorizontal: 22,
                                    height: 46,
                                    borderRadius: Radius.full,
                                    backgroundColor: brand.solid,
                                    borderBottomWidth: 2,
                                    borderBottomColor: brand.heroTo,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 7,
                                }}
                            >
                                <Ionicons name="add-circle" size={18} color="#ffffff" />
                                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14, color: '#ffffff' }}>
                                    Set up academic term
                                </Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        years.map((year: any) => {
                            const sems = Array.isArray(year?.semesters) ? year.semesters : [];
                            const yearHasActive = year.id === activeYearId;

                            return (
                                <View key={year.id} style={{ marginBottom: 16 }}>
                                    <View
                                        style={{
                                            flexDirection: 'row',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            paddingHorizontal: 4,
                                            marginBottom: 8,
                                        }}
                                    >
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                            <Ionicons
                                                name="school-outline"
                                                size={14}
                                                color={yearHasActive ? brand.ink : theme.textTertiary}
                                            />
                                            <Text
                                                style={{
                                                    fontFamily: 'Nunito_800ExtraBold',
                                                    fontSize: 11.5,
                                                    letterSpacing: 0.7,
                                                    textTransform: 'uppercase',
                                                    color: yearHasActive ? brand.ink : theme.textTertiary,
                                                }}
                                            >
                                                {year.name}
                                            </Text>
                                        </View>
                                        <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 11, color: theme.textTertiary }}>
                                            {sems.length} term{sems.length === 1 ? '' : 's'}
                                        </Text>
                                    </View>

                                    <View
                                        style={{
                                            borderRadius: Radius['2xl'],
                                            overflow: 'hidden',
                                            backgroundColor: isDark ? theme.surfaceSecondary : theme.background,
                                            borderWidth: 1,
                                            borderColor: theme.cardBorder,
                                            borderBottomWidth: 2,
                                            borderBottomColor: theme.lip,
                                        }}
                                    >
                                        {sems.length === 0 ? (
                                            <View style={{ padding: 14 }}>
                                                <Text style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 13, color: theme.textTertiary }}>
                                                    No semesters added in this year.
                                                </Text>
                                            </View>
                                        ) : (
                                            sems.map((sem: any, index: number) => {
                                                const isSelected = year.id === activeYearId && sem.id === activeSemId;
                                                const meta = describeSemester(sem);
                                                return (
                                                    <TouchableOpacity
                                                        key={sem.id}
                                                        activeOpacity={0.75}
                                                        accessibilityRole="radio"
                                                        accessibilityState={{ selected: isSelected }}
                                                        accessibilityLabel={`${year.name}, ${sem.name}. ${meta}`}
                                                        onPress={() => {
                                                            if (onSelectYear) onSelectYear(year.id);
                                                            if (onSelectSem) onSelectSem(sem.id);
                                                            setYearAndSemester(year.id, sem.id);
                                                            close();
                                                        }}
                                                        style={{
                                                            flexDirection: 'row',
                                                            alignItems: 'center',
                                                            paddingVertical: 13,
                                                            paddingHorizontal: 15,
                                                            backgroundColor: isSelected ? brand.wash : (isDark ? theme.surface : '#ffffff'),
                                                        }}
                                                    >
                                                        {index > 0 && (
                                                            <View
                                                                pointerEvents="none"
                                                                style={{
                                                                    position: 'absolute',
                                                                    top: 0,
                                                                    left: 15,
                                                                    right: 15,
                                                                    height: 1,
                                                                    backgroundColor: theme.cardBorder,
                                                                }}
                                                            />
                                                        )}
                                                        {isSelected && (
                                                            <View
                                                                pointerEvents="none"
                                                                style={{
                                                                    position: 'absolute',
                                                                    left: 0,
                                                                    top: 0,
                                                                    bottom: 0,
                                                                    width: 3.5,
                                                                    backgroundColor: brand.solid,
                                                                }}
                                                            />
                                                        )}

                                                        <View style={{ flex: 1, marginRight: 12 }}>
                                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                                                                <Text
                                                                    numberOfLines={1}
                                                                    style={{
                                                                        fontFamily: isSelected ? 'Nunito_800ExtraBold' : 'Nunito_700Bold',
                                                                        fontSize: 15,
                                                                        color: isSelected ? brand.ink : theme.text,
                                                                    }}
                                                                >
                                                                    {sem.name}
                                                                </Text>
                                                                {isSelected && (
                                                                    <View
                                                                        style={{
                                                                            paddingHorizontal: 7,
                                                                            paddingVertical: 1.5,
                                                                            borderRadius: Radius.full,
                                                                            backgroundColor: brand.solid,
                                                                        }}
                                                                    >
                                                                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10, color: '#ffffff' }}>
                                                                            Active
                                                                        </Text>
                                                                    </View>
                                                                )}
                                                            </View>
                                                            <Text
                                                                numberOfLines={1}
                                                                style={{
                                                                    fontFamily: 'Nunito_600SemiBold',
                                                                    fontSize: 12,
                                                                    color: theme.textTertiary,
                                                                    marginTop: 2,
                                                                }}
                                                            >
                                                                {meta}
                                                            </Text>
                                                        </View>

                                                        <Ionicons
                                                            name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                                                            size={21}
                                                            color={isSelected ? brand.solid : theme.cardBorder}
                                                        />
                                                    </TouchableOpacity>
                                                );
                                            })
                                        )}
                                    </View>
                                </View>
                            );
                        })
                    )}
                </ScrollView>

                {/* Pinned footer — quick hop to create/edit/rename terms */}
                {years.length > 0 && (
                    <View
                        style={{
                            paddingHorizontal: 20,
                            paddingTop: 10,
                            borderTopWidth: 1,
                            borderTopColor: theme.cardBorder,
                        }}
                    >
                        <TouchableOpacity
                            onPress={openManager}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Manage academic terms"
                            style={{
                                height: 46,
                                borderRadius: Radius.xl,
                                paddingHorizontal: 14,
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 7,
                                backgroundColor: theme.surfaceSecondary,
                                borderWidth: 1,
                                borderColor: theme.cardBorder,
                                borderBottomWidth: 2,
                                borderBottomColor: theme.lip,
                            }}
                        >
                            <Ionicons name="options-outline" size={16} color={theme.textSecondary} />
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 13.5, color: theme.textSecondary }}>
                                Manage academic terms
                            </Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        </View>
    );
}
