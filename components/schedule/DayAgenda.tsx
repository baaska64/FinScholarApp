import React, { memo, useMemo } from 'react';
import { View, Text, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Card from '@/components/ui/Card';
import { getClassColor, getTheme, getTints, Radius } from '@/constants/Theme';
import { AttendanceMark, readMark } from '@/utils/attendanceModel';
import { AgendaItem, buildAgenda, formatClockShort, formatSpan, meridiem, occurrencesOn, roomForBlock } from '@/utils/scheduleModel';
import { addDays, appDayIndex, toDateKey, toDateKeyLoose } from '@/utils/calendarModel';

interface DayAgendaProps {
    isDark: boolean;
    sem: any;
    date: Date;
    now: Date;
    onChangeDate: (date: Date) => void;
    onMark: (key: string, mark: AttendanceMark | null) => void;
    onPressClass: (cls: any) => void;
}

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function DayAgenda({ isDark, sem, date, now, onChangeDate, onMark, onPressClass }: DayAgendaProps) {
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    const classes: any[] = sem?.classes || [];
    const log = sem?.attendanceLog || {};

    const todayKey = toDateKey(now);
    const dateKey = toDateKey(date);
    const monday = addDays(date, -appDayIndex(date));
    const startDate = sem?.startDate;
    const endDate = sem?.endDate;

    // One pass per visible day for the strip's dots: which days have classes,
    // and which past ones still have a session nobody logged.
    const strip = useMemo(() => Array.from({ length: 7 }, (_, i) => {
        const d = addDays(monday, i);
        const occs = occurrencesOn(sem, d);
        const unlogged = occs.some((o) => o.start <= now && !readMark(log[o.key]));
        return { d, key: toDateKey(d), count: occs.length, unlogged };
    }), [sem, monday.getTime(), now.getTime() - (now.getTime() % 60000)]);

    // The timeline depends on the classes and the term, not on the attendance
    // log, so a mark re-renders only the row that was marked.
    const items = useMemo(() => buildAgenda({ classes, startDate, endDate }, date, now), [classes, startDate, endDate, dateKey, now]);
    const classItems = items.filter((i) => i.kind === 'class');
    const totalMinutes = classItems.reduce((sum, i: any) => sum + Number(i.occ.cls.duration) * 60, 0);

    const startKey = toDateKeyLoose(sem?.startDate);
    const endKey = toDateKeyLoose(sem?.endDate);
    const outsideTerm = (startKey && dateKey < startKey) || (endKey && dateKey > endKey);
    const weekday = appDayIndex(date);
    const hasClassesThatWeekday = classes.some((c) => Number(c.day) === weekday);

    const dayTitle = dateKey === todayKey
        ? 'Today'
        : dateKey === toDateKey(addDays(now, 1))
            ? 'Tomorrow'
            : dateKey === toDateKey(addDays(now, -1))
                ? 'Yesterday'
                : date.toLocaleDateString('en-US', { weekday: 'long' });

    return (
        <View>
            {/* ── Week strip ─────────────────────────────────────────────── */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: 14 }}>
                <TouchableOpacity
                    onPress={() => onChangeDate(addDays(date, -7))}
                    accessibilityRole="button"
                    accessibilityLabel="Previous week"
                    hitSlop={{ top: 10, bottom: 10, left: 6, right: 4 }}
                    style={{ width: 24, height: 58, alignItems: 'center', justifyContent: 'center' }}
                >
                    <Ionicons name="chevron-back" size={18} color={theme.textTertiary} />
                </TouchableOpacity>

                {strip.map(({ d, key, count, unlogged }, i) => {
                    const selected = key === dateKey;
                    const isToday = key === todayKey;
                    const ink = selected ? '#ffffff' : isToday ? theme.primary : count > 0 ? theme.text : theme.textTertiary;
                    return (
                        <TouchableOpacity
                            key={key}
                            onPress={() => onChangeDate(d)}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            accessibilityLabel={`${d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}, ${count} class${count === 1 ? '' : 'es'}${unlogged ? ', not logged' : ''}`}
                            style={{
                                flex: 1, height: 58, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center',
                                backgroundColor: selected ? theme.primary : isToday ? tints.schedule.fill : 'transparent',
                                borderWidth: 1,
                                borderColor: selected ? theme.primary : isToday ? tints.schedule.line : 'transparent',
                            }}
                        >
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10, letterSpacing: 0.4, color: selected ? 'rgba(255,255,255,0.85)' : theme.textTertiary }}>
                                {WEEKDAY_SHORT[i].toUpperCase()}
                            </Text>
                            <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 17, color: ink, marginTop: 1 }}>{d.getDate()}</Text>
                            <View style={{ height: 5, marginTop: 3, flexDirection: 'row', gap: 2 }}>
                                {count > 0 && (
                                    <View style={{
                                        width: 5, height: 5, borderRadius: 3,
                                        // Amber is "still to log"; otherwise just "classes on this day".
                                        backgroundColor: unlogged ? tints.tasks.solid : selected ? '#ffffff' : theme.textTertiary,
                                    }} />
                                )}
                            </View>
                        </TouchableOpacity>
                    );
                })}

                <TouchableOpacity
                    onPress={() => onChangeDate(addDays(date, 7))}
                    accessibilityRole="button"
                    accessibilityLabel="Next week"
                    hitSlop={{ top: 10, bottom: 10, left: 4, right: 6 }}
                    style={{ width: 24, height: 58, alignItems: 'center', justifyContent: 'center' }}
                >
                    <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
                </TouchableOpacity>
            </View>

            {/* ── Day heading ────────────────────────────────────────────── */}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginBottom: 10, paddingHorizontal: 2 }}>
                <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 20, color: theme.text, letterSpacing: -0.3 }}>{dayTitle}</Text>
                    <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12.5, color: theme.textSecondary }}>
                        {date.toLocaleDateString('en-US', { weekday: dayTitle === 'Today' || dayTitle === 'Tomorrow' || dayTitle === 'Yesterday' ? 'long' : undefined, month: 'long', day: 'numeric' })}
                    </Text>
                </View>
                {dateKey !== todayKey ? (
                    <TouchableOpacity
                        onPress={() => onChangeDate(new Date(now))}
                        accessibilityRole="button"
                        accessibilityLabel="Back to today"
                        style={{ paddingHorizontal: 12, height: 30, borderRadius: Radius.full, justifyContent: 'center', backgroundColor: tints.schedule.fill, borderWidth: 1, borderColor: tints.schedule.line }}
                    >
                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: tints.schedule.ink }}>Today</Text>
                    </TouchableOpacity>
                ) : classItems.length > 0 ? (
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textTertiary }}>
                        {classItems.length} class{classItems.length === 1 ? '' : 'es'} · {formatSpan(totalMinutes)}
                    </Text>
                ) : null}
            </View>

            {/* ── Timeline ───────────────────────────────────────────────── */}
            {items.length === 0 ? (
                <Card radius={Radius['2xl']} padding={0} style={{ overflow: 'hidden' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 }}>
                        <Image source={require('../../assets/images/sleeping.png')} style={{ width: 64, height: 64 }} resizeMode="contain" />
                        <View style={{ flex: 1 }}>
                            <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15.5, color: theme.text }}>
                                {outsideTerm ? 'Outside this term' : `No classes ${dayTitle === 'Today' ? 'today' : `on ${date.toLocaleDateString('en-US', { weekday: 'long' })}`}`}
                            </Text>
                            <Text style={{ fontFamily: 'Nunito_400Regular', fontSize: 12.5, lineHeight: 18, color: theme.textSecondary, marginTop: 2 }}>
                                {outsideTerm
                                    ? `${sem?.name || 'This term'} runs ${[startKey, endKey].filter(Boolean).join(' to ')}.`
                                    : hasClassesThatWeekday
                                        ? 'Nothing is scheduled for this date.'
                                        : 'A free day. Fin says rest counts too.'}
                            </Text>
                        </View>
                    </View>
                </Card>
            ) : (
                <View style={{ gap: 8 }}>
                    {items.map((item, idx) => item.kind === 'gap'
                        ? <GapRow key={`gap-${idx}`} item={item} theme={theme} />
                        : (
                            <ClassRow
                                key={item.occ.key}
                                item={item}
                                isDark={isDark}
                                theme={theme}
                                tints={tints}
                                room={roomForBlock(item.occ.cls, classes)}
                                mark={readMark(log[item.occ.key])}
                                now={now}
                                onMark={onMark}
                                onPressClass={onPressClass}
                            />
                        ))}
                </View>
            )}
        </View>
    );
}

function GapRow({ item, theme }: { item: Extract<AgendaItem, { kind: 'gap' }>; theme: any }) {
    return (
        <View accessible accessibilityLabel={`Free for ${formatSpan(item.minutes)}`} style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingVertical: 2 }}>
            <View style={{ width: 1, height: 22, borderLeftWidth: 1.5, borderStyle: 'dashed', borderColor: theme.cardBorder, marginRight: 14 }} />
            <Ionicons name="cafe-outline" size={13} color={theme.textTertiary} />
            <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: theme.textTertiary, marginLeft: 6 }}>
                Free · {formatSpan(item.minutes)}
            </Text>
        </View>
    );
}

interface ClassRowProps {
    item: Extract<AgendaItem, { kind: 'class' }>;
    isDark: boolean;
    theme: any;
    tints: any;
    room: string | null;
    mark: AttendanceMark | null;
    now: Date;
    onMark: (key: string, mark: AttendanceMark | null) => void;
    onPressClass: (cls: any) => void;
}

const ClassRow = memo(function ClassRow({ item, isDark, theme, tints, room, mark, now, onMark, onPressClass }: ClassRowProps) {
    const { occ, state } = item;
    const cls = occ.cls;
    const color = getClassColor(cls.colorIdx, isDark);
    const startHour = Number(cls.startHour);
    const endHour = startHour + Number(cls.duration);
    const started = occ.start <= now;
    const minutesLeft = Math.max(0, Math.round((occ.end.getTime() - now.getTime()) / 60000));
    const minutesUntil = Math.max(0, Math.round((occ.start.getTime() - now.getTime()) / 60000));
    const progress = state === 'now'
        ? Math.max(0, Math.min(1, (now.getTime() - occ.start.getTime()) / (occ.end.getTime() - occ.start.getTime())))
        : 0;

    const options: { mark: AttendanceMark; label: string; long: string; solid: string }[] = [
        { mark: 'present', label: 'Present', long: 'present', solid: tints.attendance.solid },
        { mark: 'absent', label: 'Absent', long: 'absent', solid: tints.danger.solid },
        { mark: 'cancelled', label: 'No class', long: 'no class', solid: theme.textTertiary },
    ];

    return (
        <Card
            padding={0}
            radius={Radius.xl}
            onPress={() => onPressClass(cls)}
            accessibilityLabel={`${cls.name}, ${formatClockShort(startHour)} ${meridiem(startHour)} to ${formatClockShort(endHour)} ${meridiem(endHour)}${room ? `, room ${room}` : ''}`}
            accessibilityHint="Opens class details"
            border={state === 'now' ? tints.attendance.line : undefined}
        >
            <View style={{ flexDirection: 'row', paddingVertical: 12, paddingRight: 12 }}>
                <View style={{ width: 62, alignItems: 'center', opacity: state === 'done' ? 0.6 : 1 }}>
                    <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 16, color: theme.text }}>{formatClockShort(startHour)}</Text>
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 9.5, letterSpacing: 0.5, color: theme.textTertiary }}>{meridiem(startHour)}</Text>
                    <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 11, color: theme.textTertiary, marginTop: 4 }}>{formatClockShort(endHour)}</Text>
                </View>
                <View style={{ width: 4, borderRadius: 2, backgroundColor: color.solid, marginRight: 12 }} />
                <View style={{ flex: 1 }}>
                    <Text numberOfLines={2} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 15.5, color: theme.text, letterSpacing: -0.2 }}>{cls.name}</Text>
                    {(room || cls.instructor) ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 3, columnGap: 10, rowGap: 2 }}>
                            {room ? (
                                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                    <Ionicons name="location-outline" size={12} color={theme.textTertiary} />
                                    <Text numberOfLines={1} style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: theme.textSecondary, marginLeft: 3 }}>{room}</Text>
                                </View>
                            ) : null}
                            {cls.instructor ? (
                                <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
                                    <Ionicons name="person-outline" size={12} color={theme.textTertiary} />
                                    <Text numberOfLines={1} style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: theme.textSecondary, marginLeft: 3, flexShrink: 1 }}>{cls.instructor}</Text>
                                </View>
                            ) : null}
                        </View>
                    ) : null}

                    {state === 'now' && (
                        <View style={{ marginTop: 8 }}>
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: tints.attendance.ink }}>
                                Now · {formatSpan(minutesLeft)} left
                            </Text>
                            <View style={{ height: 5, borderRadius: 3, marginTop: 5, backgroundColor: tints.attendance.fill, overflow: 'hidden' }}>
                                <View style={{ width: `${Math.round(progress * 100)}%`, height: 5, backgroundColor: tints.attendance.solid }} />
                            </View>
                        </View>
                    )}
                    {state === 'next' && (
                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: tints.schedule.ink, marginTop: 7 }}>
                            Next · in {formatSpan(minutesUntil)}
                        </Text>
                    )}

                    {/* Logging happens where the class is, not three screens away. */}
                    {started && (
                        <View style={{ flexDirection: 'row', marginTop: 10, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: theme.cardBorder, alignSelf: 'flex-start' }}>
                            {options.map((o, i) => {
                                const active = mark === o.mark;
                                return (
                                    <TouchableOpacity
                                        key={o.mark}
                                        onPress={() => onMark(occ.key, active ? null : o.mark)}
                                        activeOpacity={0.75}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected: active }}
                                        accessibilityLabel={active ? `Marked ${o.long}. Tap to clear.` : `Mark ${cls.name} ${o.long}`}
                                        style={{
                                            paddingHorizontal: 11, height: 30, justifyContent: 'center',
                                            backgroundColor: active ? o.solid : 'transparent',
                                            borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: theme.cardBorder,
                                        }}
                                    >
                                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: active ? '#ffffff' : theme.textSecondary }}>{o.label}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    )}
                </View>
            </View>
        </Card>
    );
});

export default memo(DayAgenda);
