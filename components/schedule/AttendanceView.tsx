import React, { memo, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import Card from '@/components/ui/Card';
import KeyboardSheet from '@/components/ui/KeyboardSheet';
import { AlertService } from '@/components/CustomAlert';
import { getClassColor, getTheme, getTints, Radius } from '@/constants/Theme';
import {
    ATTENDANCE_TARGETS,
    AttendanceMark,
    Session,
    Standing,
    SubjectAttendance,
    groupByWeek,
    summarizeAttendance,
    termRange,
} from '@/utils/attendanceModel';
import { formatClock } from '@/utils/scheduleModel';
import { toDateKey } from '@/utils/calendarModel';

interface AttendanceViewProps {
    isDark: boolean;
    sem: any;
    now: Date;
    target: number;
    onChangeTarget: (target: number) => void;
    onMark: (key: string, mark: AttendanceMark | null) => void;
    onMarkMany: (keys: string[], mark: AttendanceMark) => void;
    onSaveSession: (key: string, mark: AttendanceMark | null, note: string) => void;
    onSetTermDates: () => void;
}

const STANDING_COPY: Record<Standing, { title: string; body: string }> = {
    none: { title: 'Nothing logged yet', body: 'Mark a class present or absent and your rate starts here.' },
    good: { title: 'On track', body: 'Comfortably above your target.' },
    watch: { title: 'Close to the line', body: 'Above your target, but only just.' },
    risk: { title: 'Below your target', body: 'Check the subjects below to see where.' },
};

const DATE_SHORT: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };

function AttendanceView({ isDark, sem, now, target, onChangeTarget, onMark, onMarkMany, onSaveSession, onSetTermDates }: AttendanceViewProps) {
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    const [showAllToLog, setShowAllToLog] = useState(false);
    const [openWeek, setOpenWeek] = useState<number | null>(null);
    const [editing, setEditing] = useState<Session | null>(null);

    // Recomputed per minute rather than per render: the sweep walks the whole term.
    const minute = Math.floor(now.getTime() / 60000);
    const summary = useMemo(() => summarizeAttendance(sem, now, target), [sem, target, minute]);
    // History reuses the summary's sweep rather than walking the term again:
    // every session up to today that has started or been marked.
    const weeks = useMemo(() => {
        const range = termRange(sem);
        if (!range) return [];
        const todayKey = toDateKey(now);
        const started = summary.sessions.filter((s) => s.state !== 'upcoming' && s.dateKey <= todayKey);
        return groupByWeek(started, range.start).reverse();
    }, [summary]);

    // The week you are in starts open; the rest stay folded.
    useEffect(() => {
        if (openWeek === null && weeks.length > 0) setOpenWeek(weeks[0].weekNumber);
    }, [weeks.length]);

    const standingTint = (s: Standing) =>
        s === 'good' ? tints.attendance : s === 'watch' ? tints.tasks : s === 'risk' ? tints.danger : tints.schedule;

    if (!(sem?.classes || []).length) {
        return (
            <Card radius={Radius['2xl']}>
                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 16, color: theme.text }}>No classes to track yet</Text>
                <Text style={{ fontFamily: 'Nunito_400Regular', fontSize: 13, lineHeight: 19, color: theme.textSecondary, marginTop: 4 }}>
                    Add your classes first — every session of the term then shows up here to log.
                </Text>
            </Card>
        );
    }

    if (!summary.hasTermDates) {
        return (
            <Card radius={Radius['2xl']} padding={0} style={{ overflow: 'hidden' }}>
                <View style={{ padding: 16, backgroundColor: tints.schedule.fill, borderBottomWidth: 1, borderBottomColor: tints.schedule.line, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface, borderWidth: 1, borderColor: tints.schedule.line }}>
                        <Ionicons name="calendar-outline" size={21} color={tints.schedule.ink} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 16, color: theme.text }}>Set your term dates</Text>
                        <Text style={{ fontFamily: 'Nunito_400Regular', fontSize: 12.5, lineHeight: 18, color: theme.textSecondary, marginTop: 2 }}>
                            Attendance counts every class between the first and last day of the term.
                        </Text>
                    </View>
                </View>
                <TouchableOpacity
                    onPress={onSetTermDates}
                    accessibilityRole="button"
                    style={{ height: 48, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}
                >
                    <Ionicons name="create-outline" size={16} color={theme.primary} />
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14, color: theme.primary }}>Set dates</Text>
                </TouchableOpacity>
            </Card>
        );
    }

    const o = summary.overall;
    const overallTint = standingTint(o.standing);
    const copy = STANDING_COPY[o.standing];
    const pastLogged = o.present + o.absent;
    const pastTotal = pastLogged + o.unlogged;
    const toLog = showAllToLog ? summary.toLog : summary.toLog.slice(0, 5);

    return (
        <View style={{ gap: 14 }}>
            {/* ── Overview ───────────────────────────────────────────────── */}
            <Card radius={Radius['2xl']}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                    <Ring pct={o.pct} target={target} tint={overallTint} theme={theme} />
                    <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 17, color: theme.text }}>{copy.title}</Text>
                        <Text style={{ fontFamily: 'Nunito_400Regular', fontSize: 12.5, lineHeight: 18, color: theme.textSecondary, marginTop: 2 }}>{copy.body}</Text>
                        <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: theme.textTertiary, marginTop: 6 }}>
                            {pastTotal === 0 ? 'No classes have happened yet.' : `Logged ${pastLogged} of ${pastTotal} class${pastTotal === 1 ? '' : 'es'} so far`}
                        </Text>
                    </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.cardBorder }}>
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textSecondary, marginRight: 8 }}>Target</Text>
                    <View style={{ flexDirection: 'row', gap: 6, flex: 1 }}>
                        {ATTENDANCE_TARGETS.map((t) => {
                            const active = t === target;
                            return (
                                <TouchableOpacity
                                    key={t}
                                    onPress={() => onChangeTarget(t)}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: active }}
                                    accessibilityLabel={`Attendance target ${t} percent`}
                                    style={{
                                        flex: 1, height: 30, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center',
                                        backgroundColor: active ? theme.primary : theme.surfaceSecondary,
                                    }}
                                >
                                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: active ? '#ffffff' : theme.textSecondary }}>{t}%</Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>
            </Card>

            {/* ── Still to log ───────────────────────────────────────────── */}
            {summary.toLog.length > 0 && (
                <View>
                    <SectionTitle theme={theme} title="Needs logging" count={summary.toLog.length} tint={tints.tasks} />
                    <Card radius={Radius['2xl']} padding={0}>
                        {toLog.map((s, i) => (
                            <View key={s.key} style={{ paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: theme.cardBorder }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: getClassColor(s.cls.colorIdx, isDark).solid }} />
                                    <Text numberOfLines={1} style={{ flex: 1, fontFamily: 'Nunito_800ExtraBold', fontSize: 14, color: theme.text }}>{s.cls.name}</Text>
                                    <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 11.5, color: theme.textTertiary }}>
                                        {s.start.toLocaleDateString('en-US', DATE_SHORT)} · {formatClock(Number(s.cls.startHour))}
                                    </Text>
                                </View>
                                <MarkButtons style={{ marginTop: 8, marginLeft: 16 }} theme={theme} tints={tints} mark={null} label={s.cls.name} onMark={(m) => onMark(s.key, m)} />
                            </View>
                        ))}
                        {summary.toLog.length > 5 && (
                            <TouchableOpacity
                                onPress={() => setShowAllToLog((v) => !v)}
                                accessibilityRole="button"
                                style={{ height: 42, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: theme.cardBorder }}
                            >
                                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 13, color: theme.primary }}>
                                    {showAllToLog ? 'Show fewer' : `Show all ${summary.toLog.length}`}
                                </Text>
                            </TouchableOpacity>
                        )}
                    </Card>
                    {summary.toLog.length > 1 && (
                        <TouchableOpacity
                            onPress={() => AlertService.alert(
                                'Mark all as present?',
                                `${summary.toLog.length} unlogged class${summary.toLog.length === 1 ? '' : 'es'} will be marked present. You can change any of them later.`,
                                [
                                    { text: 'Cancel', style: 'cancel' },
                                    { text: 'Mark present', onPress: () => onMarkMany(summary.toLog.map((s) => s.key), 'present') },
                                ],
                            )}
                            accessibilityRole="button"
                            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 40, marginTop: 8 }}
                        >
                            <Ionicons name="checkmark-done" size={16} color={tints.attendance.ink} />
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 13, color: tints.attendance.ink }}>Mark all {summary.toLog.length} as present</Text>
                        </TouchableOpacity>
                    )}
                </View>
            )}

            {/* ── By subject ─────────────────────────────────────────────── */}
            <View>
                <SectionTitle theme={theme} title="By subject" />
                <View style={{ gap: 8 }}>
                    {summary.subjects.map((s) => (
                        <SubjectRow key={s.key} s={s} target={target} isDark={isDark} theme={theme} tint={standingTint(s.standing)} />
                    ))}
                </View>
            </View>

            {/* ── History ────────────────────────────────────────────────── */}
            {weeks.length > 0 && (
                <View>
                    <SectionTitle theme={theme} title="History" />
                    <Card radius={Radius['2xl']} padding={0}>
                        {weeks.map((w, i) => {
                            const open = openWeek === w.weekNumber;
                            const present = w.sessions.filter((s) => s.state === 'present').length;
                            const absent = w.sessions.filter((s) => s.state === 'absent').length;
                            const unlogged = w.sessions.filter((s) => s.state === 'unlogged').length;
                            return (
                                <View key={w.weekNumber} style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: theme.cardBorder }}>
                                    <TouchableOpacity
                                        onPress={() => setOpenWeek(open ? -1 : w.weekNumber)}
                                        activeOpacity={0.75}
                                        accessibilityRole="button"
                                        accessibilityState={{ expanded: open }}
                                        style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 }}
                                    >
                                        <View style={{ flex: 1 }}>
                                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 14, color: theme.text }}>Week {w.weekNumber}</Text>
                                            <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 11.5, color: theme.textTertiary }}>
                                                {w.start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – {w.end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                            </Text>
                                        </View>
                                        <Tally icon="checkmark-circle" n={present} color={tints.attendance.ink} />
                                        <Tally icon="close-circle" n={absent} color={tints.danger.ink} />
                                        {unlogged > 0 && <Tally icon="ellipse" n={unlogged} color={tints.tasks.ink} />}
                                        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={theme.textTertiary} style={{ marginLeft: 6 }} />
                                    </TouchableOpacity>
                                    {open && w.sessions.map((s) => (
                                        <TouchableOpacity
                                            key={s.key}
                                            onPress={() => setEditing(s)}
                                            activeOpacity={0.75}
                                            accessibilityRole="button"
                                            accessibilityLabel={`${s.cls.name}, ${s.start.toLocaleDateString('en-US', { weekday: 'long' })}, ${stateLabel(s.state)}${s.note ? ', has a note' : ''}. Tap to edit.`}
                                            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 12, paddingVertical: 9, backgroundColor: theme.surfaceSecondary }}
                                        >
                                            <Text style={{ width: 34, fontFamily: 'Nunito_800ExtraBold', fontSize: 11, color: theme.textTertiary }}>
                                                {s.start.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}
                                            </Text>
                                            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: getClassColor(s.cls.colorIdx, isDark).solid }} />
                                            <Text numberOfLines={1} style={{ flex: 1, fontFamily: 'Nunito_700Bold', fontSize: 13, color: theme.text }}>{s.cls.name}</Text>
                                            {s.note ? <Ionicons name="document-text-outline" size={13} color={theme.textTertiary} /> : null}
                                            <StatePill state={s.state} theme={theme} tints={tints} />
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            );
                        })}
                    </Card>
                </View>
            )}

            <SessionSheet
                session={editing}
                isDark={isDark}
                onClose={() => setEditing(null)}
                onSave={(mark, note) => {
                    if (editing) onSaveSession(editing.key, mark, note);
                    setEditing(null);
                }}
            />
        </View>
    );
}

function stateLabel(state: Session['state']): string {
    return state === 'present' ? 'present' : state === 'absent' ? 'absent' : state === 'cancelled' ? 'no class' : state === 'unlogged' ? 'not logged' : 'upcoming';
}

function SectionTitle({ theme, title, count, tint }: { theme: any; title: string; count?: number; tint?: any }) {
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8, paddingHorizontal: 2 }}>
            <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 16, color: theme.text }}>{title}</Text>
            {count !== undefined && (
                <View style={{ minWidth: 22, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: tint?.fill, borderWidth: 1, borderColor: tint?.line }}>
                    <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 11, color: tint?.ink }}>{count}</Text>
                </View>
            )}
        </View>
    );
}

function Tally({ icon, n, color }: { icon: any; n: number; color: string }) {
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 8, opacity: n === 0 ? 0.45 : 1 }}>
            <Ionicons name={icon} size={icon === 'ellipse' ? 9 : 14} color={color} />
            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color, marginLeft: 3 }}>{n}</Text>
        </View>
    );
}

function StatePill({ state, theme, tints }: { state: Session['state']; theme: any; tints: any }) {
    const t = state === 'present' ? tints.attendance : state === 'absent' ? tints.danger : state === 'unlogged' ? tints.tasks : null;
    return (
        <View style={{
            paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: 'center',
            backgroundColor: t ? t.fill : theme.surface, borderWidth: 1, borderColor: t ? t.line : theme.cardBorder,
        }}>
            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10.5, color: t ? t.ink : theme.textTertiary }}>
                {state === 'present' ? 'Present' : state === 'absent' ? 'Absent' : state === 'cancelled' ? 'No class' : state === 'unlogged' ? 'Log' : 'Upcoming'}
            </Text>
        </View>
    );
}

function Ring({ pct, target, tint, theme }: { pct: number | null; target: number; tint: any; theme: any }) {
    const size = 88;
    const stroke = 9;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const shown = pct === null ? 0 : Math.max(0, Math.min(100, pct));
    // A tick on the ring where the target sits, so "how far above" is visible.
    const angle = (target / 100) * 2 * Math.PI - Math.PI / 2;
    const tx = size / 2 + r * Math.cos(angle);
    const ty = size / 2 + r * Math.sin(angle);
    return (
        <View accessible accessibilityLabel={pct === null ? 'No attendance logged yet' : `${pct} percent attended, target ${target} percent`} style={{ width: size, height: size }}>
            <Svg width={size} height={size}>
                <Circle cx={size / 2} cy={size / 2} r={r} stroke={tint.fill} strokeWidth={stroke} fill="none" />
                {pct !== null && (
                    <Circle
                        cx={size / 2} cy={size / 2} r={r}
                        stroke={tint.solid} strokeWidth={stroke} fill="none" strokeLinecap="round"
                        strokeDasharray={`${(shown / 100) * c} ${c}`}
                        transform={`rotate(-90 ${size / 2} ${size / 2})`}
                    />
                )}
                <Circle cx={tx} cy={ty} r={3.5} fill={theme.text} />
            </Svg>
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 22, color: theme.text, letterSpacing: -0.6 }}>{pct === null ? '—' : `${pct}%`}</Text>
            </View>
        </View>
    );
}

function SubjectRow({ s, target, isDark, theme, tint }: { s: SubjectAttendance; target: number; isDark: boolean; theme: any; tint: any }) {
    const allowed = Math.max(0, s.absencesLeft + s.absent);
    const budget =
        s.absencesLeft < 0
            ? `Over the limit by ${-s.absencesLeft} absence${s.absencesLeft === -1 ? '' : 's'}`
            : s.absent === 0
                ? `${allowed} absence${allowed === 1 ? '' : 's'} allowed this term`
                : `${s.absent} of ${allowed} absences used · ${s.absencesLeft} left`;
    const label = s.standing === 'good' ? 'On track' : s.standing === 'watch' ? 'Watch it' : s.standing === 'risk' ? 'At risk' : 'Not logged';
    const pct = s.pct ?? 0;
    return (
        <Card radius={Radius.xl} padding={12}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: getClassColor(s.colorIdx, isDark).solid }} />
                <Text numberOfLines={1} style={{ flex: 1, fontFamily: 'Nunito_800ExtraBold', fontSize: 14.5, color: theme.text }}>{s.name}</Text>
                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 16, color: s.pct === null ? theme.textTertiary : theme.text }}>
                    {s.pct === null ? '—' : `${s.pct}%`}
                </Text>
            </View>
            <View style={{ height: 8, borderRadius: 4, marginTop: 9, backgroundColor: theme.surfaceSecondary }}>
                {s.pct !== null && <View style={{ width: `${pct}%`, height: 8, borderRadius: 4, backgroundColor: tint.solid }} />}
                <View style={{ position: 'absolute', left: `${target}%`, top: -3, width: 2, height: 14, borderRadius: 1, backgroundColor: theme.textTertiary }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                <Text numberOfLines={1} style={{ flex: 1, fontFamily: 'Nunito_700Bold', fontSize: 12, color: s.absencesLeft < 0 ? tint.ink : theme.textSecondary }}>{budget}</Text>
                <View style={{ paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: 'center', backgroundColor: tint.fill, borderWidth: 1, borderColor: tint.line, marginLeft: 8 }}>
                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10.5, color: tint.ink }}>{label}</Text>
                </View>
            </View>
        </Card>
    );
}

function MarkButtons({ theme, tints, mark, label, onMark, style }: { theme: any; tints: any; mark: AttendanceMark | null; label: string; onMark: (m: AttendanceMark | null) => void; style?: any }) {
    const options: { mark: AttendanceMark; text: string; solid: string }[] = [
        { mark: 'present', text: 'Present', solid: tints.attendance.solid },
        { mark: 'absent', text: 'Absent', solid: tints.danger.solid },
        { mark: 'cancelled', text: 'No class', solid: theme.textTertiary },
    ];
    return (
        <View style={[{ flexDirection: 'row', borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: theme.cardBorder, alignSelf: 'flex-start' }, style]}>
            {options.map((o, i) => {
                const active = mark === o.mark;
                return (
                    <TouchableOpacity
                        key={o.mark}
                        onPress={() => onMark(active ? null : o.mark)}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`Mark ${label} ${o.text.toLowerCase()}`}
                        style={{ paddingHorizontal: 12, height: 30, justifyContent: 'center', backgroundColor: active ? o.solid : 'transparent', borderLeftWidth: i === 0 ? 0 : 1, borderLeftColor: theme.cardBorder }}
                    >
                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: active ? '#ffffff' : theme.textSecondary }}>{o.text}</Text>
                    </TouchableOpacity>
                );
            })}
        </View>
    );
}

/** Status and note for one session. A draft, committed on Save. */
function SessionSheet({ session, isDark, onClose, onSave }: { session: Session | null; isDark: boolean; onClose: () => void; onSave: (mark: AttendanceMark | null, note: string) => void }) {
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    const [mark, setMark] = useState<AttendanceMark | null>(null);
    const [note, setNote] = useState('');

    useEffect(() => {
        if (!session) return;
        setMark(session.state === 'present' || session.state === 'absent' || session.state === 'cancelled' ? session.state : null);
        setNote(session.note || '');
    }, [session?.key]);

    if (!session) return null;
    const cls = session.cls;
    return (
        <KeyboardSheet
            visible={!!session}
            onClose={onClose}
            title={cls.name}
            subtitle={`${session.start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · ${formatClock(Number(cls.startHour))}`}
            icon="checkmark-done-outline"
            tint={tints.attendance}
            footer={
                <TouchableOpacity
                    onPress={() => onSave(mark, note.trim())}
                    accessibilityRole="button"
                    style={{ height: 50, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.primary }}
                >
                    <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15, color: '#ffffff' }}>Save</Text>
                </TouchableOpacity>
            }
        >
            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textSecondary, marginBottom: 8 }}>Attendance</Text>
            <MarkButtons theme={theme} tints={tints} mark={mark} label={cls.name} onMark={setMark} />
            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textSecondary, marginTop: 18, marginBottom: 8 }}>Note</Text>
            <TextInput
                value={note}
                onChangeText={setNote}
                multiline
                placeholder="What was covered, homework, a quiz next week…"
                placeholderTextColor={theme.textTertiary}
                style={{
                    minHeight: 96, padding: 12, borderRadius: Radius.lg, textAlignVertical: 'top',
                    fontFamily: 'Nunito_600SemiBold', fontSize: 14, color: theme.text,
                    backgroundColor: theme.inputBg, borderWidth: 1, borderColor: theme.inputBorder,
                }}
            />
        </KeyboardSheet>
    );
}

export default memo(AttendanceView);
