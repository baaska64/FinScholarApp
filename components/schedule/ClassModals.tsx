import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import KeyboardSheet from '@/components/ui/KeyboardSheet';
import { ClassPalette, getClassColor, getTheme, getTints, Radius } from '@/constants/Theme';
import { durationBetween, fitsInDay, formatClock, formatSpan, joinDuration, splitDuration } from '@/utils/scheduleModel';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_CHIPS = ['M', 'T', 'W', 'Th', 'F', 'Sa', 'Su'];
const DURATIONS = [1, 1.5, 2, 3];

interface DetailsProps {
    visible: boolean;
    cls: any;
    /** Every block in the term, to list the other times this class meets. */
    allClasses?: any[];
    isDark: boolean;
    onClose: () => void;
    onEdit: () => void;
    onDelete: () => void;
}

/** A class block's details, as the app's bottom sheet. */
export function ClassDetailsModal({ visible, cls, allClasses = [], isDark, onClose, onEdit, onDelete }: DetailsProps) {
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    if (!cls) return null;
    const color = getClassColor(cls.colorIdx, isDark);
    const start = Number(cls.startHour);
    const end = start + Number(cls.duration);
    const siblings = allClasses
        .filter((c) => c.name === cls.name && c.id !== cls.id)
        .sort((a, b) => Number(a.day) - Number(b.day) || a.startHour - b.startHour);

    const row = (icon: any, label: string, value: string) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: 1, borderTopColor: theme.cardBorder }}>
            <Ionicons name={icon} size={16} color={theme.textTertiary} style={{ width: 26 }} />
            <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 13, color: theme.textSecondary, width: 96 }}>{label}</Text>
            <Text style={{ flex: 1, fontFamily: 'Nunito_800ExtraBold', fontSize: 14, color: theme.text, textAlign: 'right' }}>{value}</Text>
        </View>
    );

    return (
        <KeyboardSheet
            visible={visible}
            onClose={onClose}
            title={cls.name}
            subtitle={`${DAYS[cls.day]} · ${formatClock(start)} – ${formatClock(end)}`}
            icon="book-outline"
            tint={{ fill: color.solid, line: color.edge, ink: '#ffffff', solid: color.solid }}
            footer={
                <View style={{ flexDirection: 'row', gap: 10 }}>
                    <TouchableOpacity
                        onPress={onDelete}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove this ${DAYS[cls.day]} time for ${cls.name}`}
                        style={{ height: 50, paddingHorizontal: 16, borderRadius: Radius.xl, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: tints.danger.fill, borderWidth: 1, borderColor: tints.danger.line }}
                    >
                        <Ionicons name="trash-outline" size={17} color={tints.danger.ink} />
                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14, color: tints.danger.ink }}>Remove time</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={onEdit}
                        accessibilityRole="button"
                        style={{ flex: 1, height: 50, borderRadius: Radius.xl, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primary }}
                    >
                        <Ionicons name="create-outline" size={17} color="#ffffff" />
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15, color: '#ffffff' }}>Edit class</Text>
                    </TouchableOpacity>
                </View>
            }
        >
            {row('time-outline', 'Length', formatSpan(Number(cls.duration) * 60))}
            {row('location-outline', 'Room', cls.room || 'Not set')}
            {row('person-outline', 'Instructor', cls.instructor || 'Not set')}
            {siblings.length > 0 && (
                <View style={{ paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.cardBorder }}>
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textSecondary, marginBottom: 8 }}>Also meets</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {siblings.map((s) => (
                            <View key={s.id} style={{ paddingHorizontal: 10, height: 28, borderRadius: 14, justifyContent: 'center', backgroundColor: theme.surfaceSecondary }}>
                                <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: theme.text }}>
                                    {DAYS[s.day].slice(0, 3)} {formatClock(Number(s.startHour))}
                                </Text>
                            </View>
                        ))}
                    </View>
                </View>
            )}
        </KeyboardSheet>
    );
}

interface EditProps {
    visible: boolean;
    initialCls: any;
    isDark: boolean;
    onClose: () => void;
    onSave: (cls: any) => void;
}

const newSchedule = () => ({ id: Math.random().toString(), room: '', day: 0, startHour: 8, duration: 1.5 });

/**
 * New / edit class. A draft held in state and committed on Save, as every sheet
 * in the app does — typing never writes the ledger.
 */
export const ClassEditModal = ({ visible, initialCls, isDark, onClose, onSave }: EditProps) => {
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    const palette = isDark ? ClassPalette.dark : ClassPalette.light;
    const [cls, setCls] = useState<any>(null);

    useEffect(() => {
        if (!visible) return;
        setCls(initialCls
            ? JSON.parse(JSON.stringify(initialCls))
            : { name: '', instructor: '', colorIdx: Math.floor(Math.random() * palette.length), schedules: [newSchedule()] });
    }, [visible, initialCls]);

    if (!visible || !cls) return null;

    const setSched = (index: number, patch: any) => {
        setCls((prev: any) => ({
            ...prev,
            schedules: prev.schedules.map((s: any, i: number) => (i === index ? { ...s, ...patch } : s)),
        }));
    };

    const canSave = cls.name.trim().length > 0 && cls.schedules.length > 0
        && cls.schedules.every((s: any) => fitsInDay(Number(s.startHour), Number(s.duration)));
    const input = {
        height: 48, paddingHorizontal: 14, borderRadius: Radius.lg,
        fontFamily: 'Nunito_700Bold', fontSize: 15, color: theme.text,
        backgroundColor: theme.inputBg, borderWidth: 1, borderColor: theme.inputBorder,
    };
    const label = (text: string) => (
        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textSecondary, marginBottom: 7, marginTop: 16 }}>{text}</Text>
    );

    return (
        <KeyboardSheet
            visible={visible}
            onClose={onClose}
            title={initialCls ? 'Edit class' : 'New class'}
            subtitle={initialCls ? 'Changes apply to every time it meets' : 'Add each time it meets in the week'}
            icon="calendar-outline"
            tint={tints.schedule}
            maxHeightRatio={0.92}
            footer={
                <TouchableOpacity
                    onPress={() => onSave({ ...cls, name: cls.name.trim(), instructor: (cls.instructor || '').trim() })}
                    disabled={!canSave}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !canSave }}
                    style={{ height: 52, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primary, opacity: canSave ? 1 : 0.5 }}
                >
                    <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15.5, color: '#ffffff' }}>{initialCls ? 'Save changes' : 'Add class'}</Text>
                </TouchableOpacity>
            }
        >
            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textSecondary, marginBottom: 7 }}>Class</Text>
            <TextInput
                value={cls.name}
                onChangeText={(t) => setCls({ ...cls, name: t })}
                placeholder="e.g. CSIT221 G5"
                placeholderTextColor={theme.textTertiary}
                autoCapitalize="characters"
                style={input}
            />
            {label('Instructor')}
            <TextInput
                value={cls.instructor}
                onChangeText={(t) => setCls({ ...cls, instructor: t })}
                placeholder="Optional"
                placeholderTextColor={theme.textTertiary}
                style={input}
            />

            {label('Colour')}
            <View style={{ flexDirection: 'row', gap: 10 }}>
                {palette.map((c, i) => {
                    const active = cls.colorIdx % palette.length === i;
                    return (
                        <TouchableOpacity
                            key={i}
                            onPress={() => setCls({ ...cls, colorIdx: i })}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: active }}
                            accessibilityLabel={`Colour ${i + 1}`}
                            style={{
                                width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center',
                                backgroundColor: c.solid, borderBottomWidth: 3, borderBottomColor: c.edge,
                            }}
                        >
                            {active && <Ionicons name="checkmark" size={18} color="#ffffff" />}
                        </TouchableOpacity>
                    );
                })}
            </View>

            <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15, color: theme.text, marginTop: 22 }}>Meeting times</Text>
            {cls.schedules.map((sched: any, index: number) => (
                <MeetingTime
                    key={sched.id}
                    sched={sched}
                    theme={theme}
                    tints={tints}
                    inputStyle={input}
                    canRemove={cls.schedules.length > 1}
                    onChange={(patch) => setSched(index, patch)}
                    onRemove={() => setCls({ ...cls, schedules: cls.schedules.filter((s: any) => s.id !== sched.id) })}
                />
            ))}

            <TouchableOpacity
                onPress={() => {
                    const last = cls.schedules[cls.schedules.length - 1];
                    // A second meeting is usually the same time on another day.
                    const next = last ? { ...newSchedule(), day: (last.day + 2) % 7, startHour: last.startHour, duration: last.duration, room: last.room } : newSchedule();
                    setCls({ ...cls, schedules: [...cls.schedules, next] });
                }}
                accessibilityRole="button"
                style={{ marginTop: 10, height: 46, borderRadius: Radius.xl, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.cardBorder, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}
            >
                <Ionicons name="add" size={17} color={theme.primary} />
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 13.5, color: theme.primary }}>Add another time</Text>
            </TouchableOpacity>
        </KeyboardSheet>
    );
};

/** A clock time as a Date today, for the time picker. */
function atHour(hour: number): Date {
    const d = new Date();
    const total = Math.round(hour * 60);
    d.setHours(Math.floor(total / 60) % 24, total % 60, 0, 0);
    return d;
}

interface MeetingTimeProps {
    sched: any;
    theme: any;
    tints: any;
    inputStyle: any;
    canRemove: boolean;
    onChange: (patch: any) => void;
    onRemove: () => void;
}

/**
 * One weekly meeting: its day, when it starts and ends, and its room.
 *
 * The length used to be presets plus ±15-minute buttons, so a 1h 20m class
 * took a preset and then four taps, and there was no way to say when a class
 * ends — which is what a printed timetable actually shows. Now the end time
 * can be picked directly, the length typed as hours and minutes, or a preset
 * tapped; all three stay in step. Changing the start keeps the length, so the
 * end moves with it.
 */
function MeetingTime({ sched, theme, tints, inputStyle, canRemove, onChange, onRemove }: MeetingTimeProps) {
    const [picker, setPicker] = useState<null | 'start' | 'end'>(null);
    /** What is typed in the length fields, while one of them is focused. */
    const [draft, setDraft] = useState<null | { h: string; m: string }>(null);
    const [endError, setEndError] = useState(false);

    const start = Number(sched.startHour);
    const duration = Number(sched.duration);
    const end = start + duration;
    const split = splitDuration(duration);
    const hText = draft ? draft.h : String(split.hours);
    const mText = draft ? draft.m : String(split.minutes).padStart(2, '0');
    const typed = draft ? joinDuration(draft.h, draft.m) : duration;
    const typedOk = typed !== null && fitsInDay(start, typed);

    const typeLength = (h: string, m: string) => {
        const next = { h: h.replace(/\D/g, '').slice(0, 2), m: m.replace(/\D/g, '').slice(0, 3) };
        setDraft(next);
        const d = joinDuration(next.h, next.m);
        if (d !== null && fitsInDay(start, d)) {
            setEndError(false);
            onChange({ duration: d });
        }
    };

    const setLength = (d: number) => {
        setDraft(null);
        setEndError(false);
        onChange({ duration: d });
    };

    const timeButton = (which: 'start' | 'end', caption: string, hour: number) => (
        <TouchableOpacity
            onPress={() => setPicker(which)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`${caption} ${formatClock(hour)}. Change`}
            style={{
                flex: 1, height: 54, borderRadius: Radius.lg, paddingHorizontal: 12, justifyContent: 'center',
                backgroundColor: theme.surface, borderWidth: 1,
                borderColor: which === 'end' && endError ? tints.danger.line : theme.cardBorder,
            }}
        >
            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10, letterSpacing: 0.6, color: theme.textTertiary }}>{caption.toUpperCase()}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 }}>
                <Ionicons name={which === 'start' ? 'time-outline' : 'flag-outline'} size={14} color={theme.textTertiary} />
                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15, color: theme.text }}>{formatClock(hour)}</Text>
            </View>
        </TouchableOpacity>
    );

    const lengthField = (value: string, suffix: string, onText: (t: string) => void, a11y: string) => (
        <View style={{
            flexDirection: 'row', alignItems: 'center', height: 36, paddingLeft: 4, paddingRight: 9, borderRadius: 11,
            backgroundColor: theme.surface, borderWidth: 1, borderColor: typedOk ? theme.cardBorder : tints.danger.line,
        }}>
            <TextInput
                value={value}
                onChangeText={onText}
                onFocus={() => setDraft({ h: hText, m: mText })}
                onBlur={() => setDraft(null)}
                keyboardType="number-pad"
                selectTextOnFocus
                maxLength={3}
                accessibilityLabel={a11y}
                style={{ minWidth: 30, paddingVertical: 0, textAlign: 'right', fontFamily: 'Nunito_900Black', fontSize: 15, color: theme.text }}
            />
            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textTertiary, marginLeft: 3 }}>{suffix}</Text>
        </View>
    );

    return (
        <View style={{ marginTop: 10, padding: 12, borderRadius: Radius.xl, backgroundColor: theme.surfaceSecondary }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>
                {DAY_CHIPS.map((d, di) => {
                    const active = sched.day === di;
                    return (
                        <TouchableOpacity
                            key={d}
                            onPress={() => onChange({ day: di })}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: active }}
                            accessibilityLabel={DAYS[di]}
                            style={{ flex: 1, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? theme.primary : theme.surface }}
                        >
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: active ? '#ffffff' : theme.textSecondary }}>{d}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
                {timeButton('start', 'Starts', start)}
                <Ionicons name="arrow-forward" size={14} color={theme.textTertiary} />
                {timeButton('end', 'Ends', end)}
            </View>
            {endError && (
                <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: tints.danger.ink, marginTop: 6 }}>
                    That is not after {formatClock(start)} — pick a later end time.
                </Text>
            )}

            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 6 }}>
                <Text style={{ flex: 1, fontFamily: 'Nunito_700Bold', fontSize: 12, color: theme.textSecondary }}>
                    Length{typedOk ? '' : typed === null ? ' · 5 min to 12 h' : ' · must end by midnight'}
                </Text>
                {lengthField(hText, 'h', (t) => typeLength(t, draft ? draft.m : mText), 'Length, hours')}
                {lengthField(mText, 'm', (t) => typeLength(draft ? draft.h : hText, t), 'Length, minutes')}
            </View>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                {DURATIONS.map((d) => {
                    const active = Math.abs(duration - d) < 1e-6;
                    const fits = fitsInDay(start, d);
                    return (
                        <TouchableOpacity
                            key={d}
                            onPress={() => setLength(d)}
                            disabled={!fits}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: active, disabled: !fits }}
                            style={{ flex: 1, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? theme.primary : theme.surface, opacity: fits ? 1 : 0.4 }}
                        >
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: active ? '#ffffff' : theme.textSecondary }}>{formatSpan(d * 60)}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <TextInput
                value={sched.room}
                onChangeText={(t) => onChange({ room: t })}
                placeholder="Room (optional)"
                placeholderTextColor={theme.textTertiary}
                autoCapitalize="characters"
                style={{ ...inputStyle, height: 44, fontSize: 14, marginTop: 10, backgroundColor: theme.surface }}
            />

            {canRemove && (
                <TouchableOpacity
                    onPress={onRemove}
                    accessibilityRole="button"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', marginTop: 10 }}
                >
                    <Ionicons name="trash-outline" size={14} color={tints.danger.ink} />
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: tints.danger.ink }}>Remove this time</Text>
                </TouchableOpacity>
            )}

            {picker && (
                <DateTimePicker
                    value={atHour(picker === 'start' ? start : end)}
                    mode="time"
                    is24Hour={false}
                    display="default"
                    onChange={(event, selected) => {
                        const which = picker;
                        setPicker(null);
                        if (event.type !== 'set' || !selected) return;
                        const hour = selected.getHours() + selected.getMinutes() / 60;
                        if (which === 'start') {
                            // Keep the length, but never run past midnight.
                            const kept = Math.max(5 / 60, Math.min(duration, 24 - hour));
                            setEndError(false);
                            onChange({ startHour: hour, duration: Math.round(kept * 60) / 60 });
                        } else {
                            const d = durationBetween(start, hour);
                            if (d === null) {
                                setEndError(true);
                                return;
                            }
                            setEndError(false);
                            setDraft(null);
                            onChange({ duration: d });
                        }
                    }}
                />
            )}
        </View>
    );
}
