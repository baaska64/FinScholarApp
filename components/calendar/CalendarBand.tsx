import React, { memo, useMemo, useRef } from 'react';
import { View, Text, TouchableOpacity, PanResponder } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getBrand, Radius } from '@/constants/Theme';
import {
    WEEKDAY_NAMES,
    addDays,
    appDayIndex,
    parseDateKey,
    toDateKey,
    type CalendarItem,
    type TermProgress,
} from '@/utils/calendarModel';

interface CalendarBandProps {
    isDark: boolean;
    today: Date;
    selectedKey: string;
    itemsByDate: Record<string, CalendarItem[]>;
    term: TermProgress;
    onSelectDate: (dateKey: string) => void;
    onOpenTerm: () => void;
}

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * What the calendar's band carries: the selected week as seven tappable dates,
 * and how far through the term the student is.
 *
 * The other tabs lead with a large headline on a tall band. The calendar's job
 * is the month below, so its band stays short and spends itself on something
 * usable — the week at a glance, with a dot per thing on each day — rather than
 * on a title card. It follows the selection: picking a date in the month moves
 * the ribbon to that week, and a sideways swipe on the ribbon steps a week.
 */
function CalendarBand({ isDark, today, selectedKey, itemsByDate, term, onSelectDate, onOpenTerm }: CalendarBandProps) {
    const brand = getBrand(isDark);
    const todayKey = toDateKey(today);

    const selected = parseDateKey(selectedKey) ?? today;
    const monday = addDays(selected, -appDayIndex(selected));
    const mondayKey = toDateKey(monday);
    const days = useMemo(
        () => Array.from({ length: 7 }, (_, i) => {
            const d = addDays(monday, i);
            const key = toDateKey(d);
            return { key, day: d.getDate(), count: itemsByDate[key]?.length ?? 0, name: WEEKDAY_NAMES[i] };
        }),
        // `monday` is rebuilt each render; its key is the stable identity.
        [mondayKey, itemsByDate],
    );

    // The latest props for a PanResponder created once.
    const latest = useRef({ selectedKey, onSelectDate });
    latest.current = { selectedKey, onSelectDate };
    const pan = useRef(
        PanResponder.create({
            // Same guard as the month grid: only a clearly sideways drag pages,
            // so the page keeps its vertical scroll.
            onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 20 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
            onPanResponderRelease: (_e, g) => {
                if (Math.abs(g.dx) < 45) return;
                const from = parseDateKey(latest.current.selectedKey);
                if (from) latest.current.onSelectDate(toDateKey(addDays(from, g.dx > 0 ? -7 : 7)));
            },
        }),
    ).current;

    const termText =
        term.state === 'active'
            ? `Week ${term.weekNumber} of ${term.totalWeeks}`
            : term.state === 'upcoming'
              ? `Term starts in ${term.daysUntilStart} ${term.daysUntilStart === 1 ? 'day' : 'days'}`
              : term.state === 'ended'
                ? 'This term has ended'
                : 'Set your term dates';

    return (
        <View>
            <View {...pan.panHandlers} style={{ flexDirection: 'row' }}>
                {days.map((d, i) => {
                    const isToday = d.key === todayKey;
                    const isSelected = d.key === selectedKey;
                    return (
                        <TouchableOpacity
                            key={d.key}
                            onPress={() => onSelectDate(d.key)}
                            activeOpacity={0.7}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isSelected }}
                            accessibilityLabel={`${d.name} ${d.day}${isToday ? ', today' : ''}, ${d.count === 0 ? 'nothing on' : `${d.count} item${d.count === 1 ? '' : 's'}`}`}
                            style={{
                                flex: 1,
                                alignItems: 'center',
                                paddingTop: 6,
                                paddingBottom: 7,
                                marginHorizontal: 2,
                                borderRadius: Radius.lg,
                                backgroundColor: isSelected && !isToday ? brand.well : 'transparent',
                            }}
                        >
                            <Text allowFontScaling={false} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10.5, letterSpacing: 0.5, color: brand.onHeroMuted }}>
                                {DAY_LETTERS[i]}
                            </Text>
                            <View
                                style={{
                                    width: 34,
                                    height: 34,
                                    marginTop: 4,
                                    borderRadius: 17,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: isToday ? '#ffffff' : 'transparent',
                                }}
                            >
                                <Text allowFontScaling={false} style={{ fontFamily: 'Nunito_900Black', fontSize: 15, color: isToday ? brand.heroTo : brand.onHero }}>
                                    {d.day}
                                </Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 3, height: 5, marginTop: 4 }}>
                                {Array.from({ length: Math.min(3, d.count) }, (_, k) => (
                                    <View key={k} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.88)' }} />
                                ))}
                            </View>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <TouchableOpacity
                onPress={onOpenTerm}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={
                    term.state === 'active'
                        ? `Week ${term.weekNumber} of ${term.totalWeeks}, ${term.daysLeft} days left. Edit term dates.`
                        : `${termText}. Edit term dates.`
                }
                hitSlop={{ top: 6, bottom: 6 }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 8, paddingHorizontal: 4 }}
            >
                <Text numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: brand.onHeroMuted }}>
                    {termText}
                </Text>
                {term.state === 'active' ? (
                    <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: brand.wellStrong, overflow: 'hidden' }}>
                        <View style={{ width: `${Math.round(term.percent * 100)}%`, height: 5, borderRadius: 3, backgroundColor: '#ffffff' }} />
                    </View>
                ) : (
                    <View style={{ flex: 1 }} />
                )}
                {term.state === 'active' && (
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: brand.onHeroMuted }}>
                        {term.daysLeft} {term.daysLeft === 1 ? 'day' : 'days'} left
                    </Text>
                )}
                <Ionicons name="chevron-forward" size={13} color={brand.onHeroMuted} />
            </TouchableOpacity>
        </View>
    );
}

export default memo(CalendarBand);
