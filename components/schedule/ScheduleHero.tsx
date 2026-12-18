import React, { memo } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AnimatedPressable from '@/components/ui/AnimatedPressable';
import { getBrand, Radius } from '@/constants/Theme';
import { NowNext, formatClock, formatSpan, roomForBlock } from '@/utils/scheduleModel';
import { TermProgress } from '@/utils/calendarModel';

interface ScheduleHeroProps {
    isDark: boolean;
    nowNext: NowNext;
    classes: any[];
    term: TermProgress;
    onOpenToday: () => void;
    onScan: () => void;
    onAdd: () => void;
}

/** The today tile's width; the band's motif keeps clear of it (see `schedule.tsx`). */
export const TODAY_TILE_WIDTH = 76;

const microLabel = { fontFamily: 'Nunito_800ExtraBold', fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase' as const };

function dayWord(offset: number, date: Date): string {
    if (offset === 0) return 'today';
    if (offset === 1) return 'tomorrow';
    if (offset < 7) return date.toLocaleDateString('en-US', { weekday: 'long' });
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/**
 * The band on the schedule tab answers the one question a timetable is opened
 * for — what is on now, and what is next — before anything else is drawn.
 * The old screen put a date and a class count in a one-line strip and hid the
 * rest in an overview sheet.
 */
function ScheduleHero({ isDark, nowNext, classes, term, onOpenToday, onScan, onAdd }: ScheduleHeroProps) {
    const brand = getBrand(isDark);

    if (classes.length === 0) {
        return (
            <View>
                <Text style={{ ...microLabel, color: brand.onHeroMuted }}>Your timetable</Text>
                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 24, color: brand.onHero, letterSpacing: -0.5, marginTop: 4 }}>
                    Build your week
                </Text>
                <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 13.5, lineHeight: 19, color: brand.onHeroMuted, marginTop: 4, maxWidth: 320 }}>
                    Scan a photo of your printed schedule, or add each class by hand.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                    <AnimatedPressable
                        onPress={onScan}
                        accessibilityRole="button"
                        accessibilityLabel="Scan a schedule image"
                        style={{
                            flex: 1, height: 46, borderRadius: Radius.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
                            backgroundColor: '#ffffff', borderBottomWidth: 3, borderBottomColor: 'rgba(0,0,0,0.18)',
                        }}
                    >
                        <Ionicons name="scan" size={17} color={brand.heroTo} />
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15, color: brand.heroTo }}>Scan schedule</Text>
                    </AnimatedPressable>
                    <TouchableOpacity
                        onPress={onAdd}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Add a class"
                        style={{
                            height: 46, paddingHorizontal: 16, borderRadius: Radius.xl, flexDirection: 'row', alignItems: 'center', gap: 6,
                            backgroundColor: brand.well, borderWidth: 1, borderColor: brand.wellLine,
                        }}
                    >
                        <Ionicons name="add" size={18} color={brand.onHero} />
                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14, color: brand.onHero }}>Add</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    const { current, next, todayCount, todayMinutes, todayRemaining } = nowNext;
    const focus = current?.occ || next?.occ || null;

    let label: string;
    if (current) label = `In class · ${formatSpan(current.minutesLeft)} left`;
    else if (next && next.dayOffset === 0) label = `Next · in ${formatSpan(next.minutesUntil)}`;
    else if (next && todayCount > 0 && todayRemaining === 0) label = `Done for today · next ${dayWord(next.dayOffset, next.occ.start)}`;
    else if (next && term.state === 'upcoming') label = `Term starts ${next.occ.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
    else if (next) label = `Next · ${dayWord(next.dayOffset, next.occ.start)}`;
    else label = term.state === 'ended' ? 'Term ended' : 'Nothing ahead';

    const room = focus ? roomForBlock(focus.cls, classes) : null;
    const startHour = focus ? Number(focus.cls.startHour) : 0;
    const meta = focus
        ? [`${formatClock(startHour)} – ${formatClock(startHour + Number(focus.cls.duration))}`, room].filter(Boolean).join(' · ')
        : term.state === 'ended'
            ? 'Pick next term from the switcher above.'
            : 'No classes in the next two weeks.';

    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ ...microLabel, color: brand.onHeroMuted }}>{label}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: 'Nunito_900Black', fontSize: 24, color: brand.onHero, letterSpacing: -0.5, marginTop: 3 }}>
                    {focus ? focus.cls.name : 'No upcoming classes'}
                </Text>
                <Text numberOfLines={1} style={{ fontFamily: 'Nunito_700Bold', fontSize: 13, color: brand.onHeroMuted, marginTop: 2 }}>
                    {meta}
                </Text>
                {current && (
                    <View
                        accessible
                        accessibilityLabel={`${Math.round(current.progress * 100)} percent through ${current.occ.cls.name}`}
                        style={{ height: 6, borderRadius: 3, marginTop: 10, backgroundColor: brand.wellStrong, overflow: 'hidden' }}
                    >
                        <View style={{ width: `${Math.round(current.progress * 100)}%`, height: 6, borderRadius: 3, backgroundColor: '#ffffff' }} />
                    </View>
                )}
            </View>

            <TouchableOpacity
                onPress={onOpenToday}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={`${todayCount} class${todayCount === 1 ? '' : 'es'} today, ${formatSpan(todayMinutes)}. Open today.`}
                style={{
                    width: TODAY_TILE_WIDTH, paddingVertical: 10, borderRadius: Radius.xl, alignItems: 'center',
                    backgroundColor: brand.well, borderWidth: 1, borderColor: brand.wellLine,
                }}
            >
                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 26, color: brand.onHero, letterSpacing: -0.8, lineHeight: 30 }}>{todayCount}</Text>
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10, color: brand.onHeroMuted, letterSpacing: 0.4 }}>
                    {todayCount === 1 ? 'CLASS' : 'CLASSES'}
                </Text>
                <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 10, color: brand.onHeroMuted }}>
                    {todayCount > 0 ? formatSpan(todayMinutes) : 'today'}
                </Text>
            </TouchableOpacity>
        </View>
    );
}

export default memo(ScheduleHero);
