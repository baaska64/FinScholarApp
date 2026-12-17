/**
 * Attendance, kept pure so every surface computes it the same way.
 *
 * The dashboard, the widget, the schedule overview and the tracker each had
 * their own copy of this sweep, and they disagreed on how to name a day: two
 * built keys with `toISOString` (UTC), two in local time. In a timezone behind
 * UTC the same session got two different keys. Everything now goes through
 * `toDateKey`, which is local.
 *
 * The rule that changed: a session nobody marked is **unlogged**, not absent.
 * The old sweep counted anything unmarked for a week as an absence, so a
 * student who simply had not opened the tracker was shown "At risk" at 15%.
 * Rates are now taken over logged sessions only, and unlogged ones are listed
 * so they can be logged in a tap.
 */

import { addDays, appDayIndex, parseDateKey, toDateKey, toDateKeyLoose } from './calendarModel';

export type AttendanceMark = 'present' | 'absent' | 'cancelled';
export type SessionState = AttendanceMark | 'unlogged' | 'upcoming';
export type Standing = 'none' | 'good' | 'watch' | 'risk';

/**
 * Philippine colleges commonly drop a student who misses more than 20% of a
 * subject's class hours, so 80% is the default; the others are the usual
 * alternatives (75% is the common rule elsewhere).
 */
export const DEFAULT_ATTENDANCE_TARGET = 80;
export const ATTENDANCE_TARGETS = [75, 80, 85, 90];

/** A mistyped year must not turn one render into a thousand-day loop. */
const MAX_TERM_DAYS = 400;

export function readAttendanceTarget(settings: any): number {
  const v = Number(settings?.attendanceTarget);
  return Number.isFinite(v) && v >= 50 && v <= 100 ? v : DEFAULT_ATTENDANCE_TARGET;
}

export function sessionKey(dateKey: string, classId: string): string {
  return `${dateKey}_${classId}`;
}

/** Stored entries are `true` (legacy), or `{ status, isManual, takeaway }`. */
export function readMark(entry: unknown): AttendanceMark | null {
  if (entry === true) return 'present';
  if (!entry || typeof entry !== 'object') return null;
  const s = (entry as any).status;
  return s === 'present' || s === 'absent' || s === 'cancelled' ? s : null;
}

export function readNote(entry: unknown): string {
  return entry && typeof entry === 'object' && typeof (entry as any).takeaway === 'string'
    ? (entry as any).takeaway
    : '';
}

function normalizeEntry(entry: unknown): Record<string, any> {
  if (typeof entry === 'boolean') return { status: entry ? 'present' : 'pending' };
  return entry && typeof entry === 'object' ? { ...(entry as any) } : {};
}

/**
 * Returns a new log. `null` clears the mark but keeps any note. It is stored as
 * `'pending'` rather than deleted so an older build reading the ledger sees the
 * same shape it always wrote.
 */
export function applyMark(log: Record<string, any> | undefined, key: string, mark: AttendanceMark | null) {
  const next = { ...(log || {}) };
  next[key] = { ...normalizeEntry(next[key]), status: mark ?? 'pending', isManual: true };
  return next;
}

export function applyNote(log: Record<string, any> | undefined, key: string, note: string) {
  const next = { ...(log || {}) };
  next[key] = { ...normalizeEntry(next[key]), takeaway: note };
  return next;
}

// ─── Sessions ────────────────────────────────────────────────────────────────

export interface Session {
  key: string;
  dateKey: string;
  start: Date;
  end: Date;
  hours: number;
  cls: any;
  subjectKey: string;
  state: SessionState;
  note: string;
}

export function isValidClass(cls: any): boolean {
  const day = Number(cls?.day);
  const start = Number(cls?.startHour);
  const dur = Number(cls?.duration);
  return (
    cls?.id != null &&
    Number.isInteger(day) && day >= 0 && day <= 6 &&
    Number.isFinite(start) && start >= 0 && start < 24 &&
    Number.isFinite(dur) && dur > 0
  );
}

/** Blocks of one subject share this, whether or not they were linked to the registry. */
export function subjectKeyOf(cls: any): string {
  return cls?.subjectId ? `s:${cls.subjectId}` : `n:${String(cls?.name || '').trim().toLowerCase()}`;
}

/** Both term dates, as local midnights, or null — attendance needs a range to sweep. */
export function termRange(sem: any): { start: Date; end: Date } | null {
  const startKey = toDateKeyLoose(sem?.startDate);
  const endKey = toDateKeyLoose(sem?.endDate);
  const start = startKey ? parseDateKey(startKey) : null;
  const end = endKey ? parseDateKey(endKey) : null;
  if (!start || !end || end < start) return null;
  return { start, end };
}

export function sessionStart(date: Date, startHour: number): Date {
  const h = Math.floor(startHour);
  const m = Math.round((startHour - h) * 60);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m);
}

/**
 * Every class session in the term (or in `from`..`to` inside it), in order.
 * A session that has started but is not marked is `unlogged`; one that has
 * not started is `upcoming`.
 */
export function listSessions(sem: any, now: Date, opts: { from?: Date; to?: Date } = {}): Session[] {
  const range = termRange(sem);
  if (!range) return [];
  const classes = (Array.isArray(sem?.classes) ? sem.classes : []).filter(isValidClass);
  if (classes.length === 0) return [];

  const from = opts.from && opts.from > range.start ? new Date(opts.from.getFullYear(), opts.from.getMonth(), opts.from.getDate()) : range.start;
  const to = opts.to && opts.to < range.end ? opts.to : range.end;
  const log = sem?.attendanceLog || {};
  const out: Session[] = [];

  for (let d = from, n = 0; d <= to && n < MAX_TERM_DAYS; d = addDays(d, 1), n++) {
    const weekday = appDayIndex(d);
    const dateKey = toDateKey(d);
    for (const cls of classes) {
      if (Number(cls.day) !== weekday) continue;
      const start = sessionStart(d, Number(cls.startHour));
      const hours = Number(cls.duration);
      const key = sessionKey(dateKey, String(cls.id));
      const mark = readMark(log[key]);
      out.push({
        key,
        dateKey,
        start,
        end: new Date(start.getTime() + hours * 3600000),
        hours,
        cls,
        subjectKey: subjectKeyOf(cls),
        state: mark ?? (start > now ? 'upcoming' : 'unlogged'),
        note: readNote(log[key]),
      });
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

// ─── Summaries ───────────────────────────────────────────────────────────────

export interface AttendanceTally {
  present: number;
  absent: number;
  cancelled: number;
  unlogged: number;
  upcoming: number;
  presentHours: number;
  absentHours: number;
  /** Every session of the term that was not cancelled, past or future. */
  scheduledHours: number;
  /** Share of logged hours attended, 0–100; null until something is logged. */
  pct: number | null;
}

export interface SubjectAttendance extends AttendanceTally {
  key: string;
  name: string;
  colorIdx: number;
  /** Absent hours the target allows across the whole term. */
  allowedAbsentHours: number;
  /** Whole sessions that can still be missed; negative once over the limit. */
  absencesLeft: number;
  standing: Standing;
}

export interface AttendanceSummary {
  hasTermDates: boolean;
  target: number;
  overall: AttendanceTally & { standing: Standing };
  subjects: SubjectAttendance[];
  /** Unlogged sessions, most recent first. */
  toLog: Session[];
  /** Every session of the term, in order — history reads it instead of sweeping the term again. */
  sessions: Session[];
}

function emptyTally(): AttendanceTally {
  return { present: 0, absent: 0, cancelled: 0, unlogged: 0, upcoming: 0, presentHours: 0, absentHours: 0, scheduledHours: 0, pct: null };
}

function addToTally(t: AttendanceTally, s: Session) {
  t[s.state] += 1;
  if (s.state === 'present') t.presentHours += s.hours;
  if (s.state === 'absent') t.absentHours += s.hours;
  if (s.state !== 'cancelled') t.scheduledHours += s.hours;
}

function finishTally(t: AttendanceTally) {
  const logged = t.presentHours + t.absentHours;
  t.pct = logged > 0 ? Math.round((t.presentHours / logged) * 100) : null;
}

/** "Good" leaves some room above the target; below it is a risk. */
export function standingFor(pct: number | null, target: number): Standing {
  if (pct === null) return 'none';
  if (pct >= target + 5) return 'good';
  if (pct >= target) return 'watch';
  return 'risk';
}

const STANDING_RANK: Record<Standing, number> = { none: 0, good: 1, watch: 2, risk: 3 };

function worse(a: Standing, b: Standing): Standing {
  return STANDING_RANK[a] >= STANDING_RANK[b] ? a : b;
}

export function summarizeAttendance(sem: any, now: Date, target: number = DEFAULT_ATTENDANCE_TARGET): AttendanceSummary {
  const sessions = listSessions(sem, now);
  const overall = emptyTally();
  const bySubject = new Map<string, { tally: AttendanceTally; name: string; colorIdx: number; sessions: number; hours: number }>();

  for (const s of sessions) {
    addToTally(overall, s);
    let entry = bySubject.get(s.subjectKey);
    if (!entry) {
      entry = { tally: emptyTally(), name: String(s.cls.name || 'Class'), colorIdx: Number(s.cls.colorIdx) || 0, sessions: 0, hours: 0 };
      bySubject.set(s.subjectKey, entry);
    }
    addToTally(entry.tally, s);
    entry.sessions += 1;
    entry.hours += s.hours;
  }
  finishTally(overall);

  const share = Math.max(0, Math.min(1, 1 - target / 100));
  const subjects: SubjectAttendance[] = [];
  bySubject.forEach((entry, key) => {
    finishTally(entry.tally);
    const allowedAbsentHours = share * entry.tally.scheduledHours;
    const avgSession = entry.sessions > 0 ? entry.hours / entry.sessions : 1;
    // A tiny epsilon: 0.8 * 45 in floating point is 35.99999…, which would
    // floor a budget of exactly nine sessions down to eight.
    const absencesLeft = Math.floor((allowedAbsentHours - entry.tally.absentHours) / avgSession + 1e-9);
    const budgetStanding: Standing = absencesLeft < 0 ? 'risk' : absencesLeft <= 1 && entry.tally.absent > 0 ? 'watch' : 'none';
    subjects.push({
      ...entry.tally,
      key,
      name: entry.name,
      colorIdx: entry.colorIdx,
      allowedAbsentHours,
      absencesLeft,
      standing: worse(standingFor(entry.tally.pct, target), budgetStanding),
    });
  });
  subjects.sort((a, b) => STANDING_RANK[b.standing] - STANDING_RANK[a.standing] || a.name.localeCompare(b.name));

  return {
    hasTermDates: termRange(sem) !== null,
    target,
    overall: { ...overall, standing: standingFor(overall.pct, target) },
    subjects,
    toLog: sessions.filter((s) => s.state === 'unlogged').reverse(),
    sessions,
  };
}

/**
 * Unlogged sessions that started in the last `days` days. The schedule tab's
 * badge counts only these — a term of never-logged classes would otherwise read
 * "99+" forever — and this sweeps a week instead of the whole term.
 */
export function countRecentUnlogged(sem: any, now: Date, days = 7): number {
  const since = new Date(now.getTime() - days * 86400000);
  return listSessions(sem, now, { from: since, to: now }).filter((s) => s.state === 'unlogged' && s.start >= since).length;
}

// ─── History ─────────────────────────────────────────────────────────────────

export interface WeekGroup {
  weekNumber: number;
  start: Date;
  end: Date;
  sessions: Session[];
}

/** Week 1 is the Monday-to-Sunday week the term starts in. */
export function groupByWeek(sessions: Session[], termStart: Date): WeekGroup[] {
  const monday = addDays(termStart, -appDayIndex(termStart));
  const weeks = new Map<number, WeekGroup>();
  for (const s of sessions) {
    const day = new Date(s.start.getFullYear(), s.start.getMonth(), s.start.getDate());
    const diff = Math.round((day.getTime() - monday.getTime()) / 86400000);
    const n = Math.floor(diff / 7) + 1;
    let w = weeks.get(n);
    if (!w) {
      const start = addDays(monday, (n - 1) * 7);
      w = { weekNumber: n, start, end: addDays(start, 6), sessions: [] };
      weeks.set(n, w);
    }
    w.sessions.push(s);
  }
  return Array.from(weeks.values()).sort((a, b) => a.weekNumber - b.weekNumber);
}
