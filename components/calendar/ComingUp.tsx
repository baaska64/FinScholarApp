import React, { memo } from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTheme, getTints, Radius } from '@/constants/Theme';
import {
    daysBetweenKeys,
    formatDateKeyShort,
    formatMinutes,
    toDateKey,
    type CalendarItem,
} from '@/utils/calendarModel';
import { getEventIcon, getEventLabel, getEventTint } from './calendarTheme';

interface ComingUpProps {
    isDark: boolean;
    today: Date;
    /** Already filtered to what is still ahead (`comingUpItems`), soonest first. */
    items: CalendarItem[];
    weekCount: number;
    gutter: number;
    onPressItem: (item: CalendarItem) => void;
    onSeeAll: () => void;
    onScan: () => void;
    onAdd: () => void;
}

const CARD_WIDTH = 156;

function dayLabel(dateKey: string, today: Date): string {
    const diff = daysBetweenKeys(toDateKey(today), dateKey);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    return formatDateKeyShort(dateKey);
}

/**
 * What is next, as a swipeable row of cards above the month.
 *
 * It answers "what's coming" before the student reads a single grid cell, and
 * each card carries its own colour — an exam is red, a holiday green, a
 * deadline amber — so the row reads at a glance. Tapping a card selects its
 * day, which moves both the band's week and the month to it.
 */
function ComingUp({ isDark, today, items, weekCount, gutter, onPressItem, onSeeAll, onScan, onAdd }: ComingUpProps) {
    const theme = getTheme(isDark);
    const tints = getTints(isDark);

    return (
        <View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: gutter + 2, marginBottom: 8 }}>
                <Text accessibilityRole="header" style={{ fontFamily: 'Nunito_900Black', fontSize: 16, color: theme.text, letterSpacing: -0.2 }}>
                    Coming up
                </Text>
                {weekCount > 0 && (
                    <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: theme.textTertiary, marginLeft: 8 }}>
                        {weekCount} this week
                    </Text>
                )}
                <View style={{ flex: 1 }} />
                {items.length > 0 && (
                    <TouchableOpacity onPress={onSeeAll} accessibilityRole="button" accessibilityLabel="See everything coming up" hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.primary }}>See all</Text>
                    </TouchableOpacity>
                )}
            </View>

            {items.length === 0 ? (
                <View
                    style={{
                        marginHorizontal: gutter,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        padding: 12,
                        borderRadius: Radius.xl,
                        backgroundColor: theme.surface,
                        borderWidth: 1,
                        borderColor: theme.cardBorder,
                        borderBottomWidth: 3,
                        borderBottomColor: theme.lip,
                    }}
                >
                    <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tints.schedule.fill }}>
                        <Ionicons name="calendar-clear-outline" size={19} color={tints.schedule.ink} />
                    </View>
                    <Text style={{ flex: 1, fontFamily: 'Nunito_700Bold', fontSize: 12.5, lineHeight: 17, color: theme.textSecondary }}>
                        Nothing coming up. Add exam weeks and holidays, or scan your school's calendar.
                    </Text>
                    <View style={{ gap: 6 }}>
                        <TouchableOpacity onPress={onScan} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Scan a school calendar" style={{ height: 30, paddingHorizontal: 11, borderRadius: Radius.full, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.primary }}>
                            <Ionicons name="sparkles" size={12} color="#ffffff" />
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: '#ffffff' }}>Scan</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={onAdd} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Add an event" style={{ height: 30, paddingHorizontal: 11, borderRadius: Radius.full, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: theme.surfaceSecondary }}>
                            <Ionicons name="add" size={13} color={theme.textSecondary} />
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: theme.textSecondary }}>Add</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            ) : (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: gutter, gap: 10 }}
                >
                    {items.map(item => {
                        const isTask = item.kind === 'task';
                        const tint = isTask ? tints.tasks : getEventTint(item.type, isDark);
                        const when = dayLabel(item.dateKey, today);
                        const meta = [
                            item.minutes !== null ? formatMinutes(item.minutes) : null,
                            isTask ? `${item.subjectCode || item.subjectName || 'Task'} · Due` : getEventLabel(item.type),
                        ].filter(Boolean).join(' · ');
                        return (
                            <TouchableOpacity
                                key={`${item.kind}-${item.id}-${item.dateKey}`}
                                onPress={() => onPressItem(item)}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel={`${when}: ${item.title}, ${meta}`}
                                style={{
                                    width: CARD_WIDTH,
                                    paddingVertical: 10,
                                    paddingHorizontal: 12,
                                    borderRadius: Radius.xl,
                                    backgroundColor: tint.fill,
                                    borderWidth: 1,
                                    borderColor: tint.line,
                                    borderBottomWidth: 3,
                                    borderBottomColor: tint.line,
                                }}
                            >
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                    <Ionicons name={isTask ? 'time-outline' : getEventIcon(item.type)} size={11} color={tint.ink} />
                                    <Text numberOfLines={1} style={{ flex: 1, fontFamily: 'Nunito_900Black', fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', color: tint.ink }}>
                                        {when}
                                    </Text>
                                </View>
                                <Text numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14, color: theme.text, marginTop: 4 }}>
                                    {item.title}
                                </Text>
                                <Text numberOfLines={1} style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 11, color: theme.textSecondary, marginTop: 1 }}>
                                    {meta}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            )}
        </View>
    );
}

export default memo(ComingUp);
