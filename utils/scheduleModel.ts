/**
 * The timetable's time logic, kept pure: which classes fall on a date, the
 * gaps between them, what is on now and next, and the day and hour window a
 * grid or an exported poster should draw.
 *
 * Dates are local throughout (see `calendarModel`); a class's `day` is the
 * app's 0 = Monday index, and `startHour` is a float (13.5 = 1:30 PM).
 */

import { addDays, appDayIndex, toDateKey, toDateKeyLoose } from './calendarModel';
import { isValidClass, sessionKey, sessionStart } from './attendanceModel';

export interface Occurrence {
  cls: any;
  dateKey: string;
  /** Attendance key for this session. */
  key: string;
  start: Date;
  end: Date;
}

export type AgendaState = 'done' | 'now' | 'next' | 'later';

export type AgendaItem =
  | { kind: 'class'; occ: Occurrence; state: AgendaState }
  | { kind: 'gap'; start: Date; end: Date; minutes: number };

/** Classes on a date, in order. Outside the term's dates there are none. */
export function occurrencesOn(sem: any, date: Date): Occurrence[] {
  const classes = (Array.isArray(sem?.classes) ? sem.classes : []).filter(isValidClass);
  if (classes.length === 0) return [];
  const dateKey = toDateKey(date);
  const startKey = toDateKeyLoose(sem?.startDate);
  const endKey = toDateKeyLoose(sem?.endDate);
  if (startKey && dateKey < startKey) return [];
  if (endKey && dateKey > endKey) return [];
  const weekday = appDayIndex(date);
  return classes
    .filter((c: any) => Number(c.day) === weekday)
    .map((cls: any) => {
      const start = sessionStart(date, Number(cls.startHour));
      return {
        cls,
        dateKey,
        key: sessionKey(dateKey, String(cls.id)),
        start,
        end: new Date(start.getTime() + Number(cls.duration) * 3600000),
      };
    })
    .sort((a: Occurrence, b: Occurrence) => a.start.getTime() - b.start.getTime() || a.end.getTime() - b.end.getTime());
}

/** Free time shorter than this is a walk between rooms, not a gap worth showing. */
export const MIN_GAP_MINUTES = 30;

/**
 * A day as a timeline: classes in order with the free time between them.
 * Only the day that contains `now` has a "now" and a "next"; earlier days are
 * done and later ones are ahead.
 */
export function buildAgenda(sem: any, date: Date, now: Date, minGap: number = MIN_GAP_MINUTES): AgendaItem[] {
  const occs = occurrencesOn(sem, date);
  const todayKey = toDateKey(now);
  const dayKey = toDateKey(date);
  const items: AgendaItem[] = [];
  let nextAssigned = false;
  let latestEnd: Date | null = null;

  for (const occ of occs) {
    if (latestEnd && occ.start.getTime() - latestEnd.getTime() >= minGap * 60000) {
      items.push({
        kind: 'gap',
        start: latestEnd,
        end: occ.start,
        minutes: Math.round((occ.start.getTime() - latestEnd.getTime()) / 60000),
      });
    }
    let state: AgendaState;
    if (dayKey < todayKey) state = 'done';
    else if (dayKey > todayKey) state = 'later';
    else if (occ.end <= now) state = 'done';
    else if (occ.start <= now) state = 'now';
    else if (!nextAssigned) {
      state = 'next';
      nextAssigned = true;
    } else state = 'later';
    items.push({ kind: 'class', occ, state });
    if (!latestEnd || occ.end > latestEnd) latestEnd = occ.end;
  }
  return items;
}

export interface NowNext {
  current: { occ: Occurrence; progress: number; minutesLeft: number } | null;
  next: { occ: Occurrence; minutesUntil: number; dayOffset: number } | null;
  todayCount: number;
  todayMinutes: number;
  /** Today's classes that have not ended yet. */
  todayRemaining: number;
}

/**
 * The class in progress (if any) and the next one to start, looking up to
 * `horizonDays` ahead — from the term's first day when it has not begun.
 */
export function nowAndNext(sem: any, now: Date, horizonDays = 14): NowNext {
  const today = occurrencesOn(sem, now);
  const live = today.filter((o) => o.start <= now && now < o.end);
  const currentOcc = live.length ? live.reduce((a, b) => (b.end < a.end ? b : a)) : null;

  let next: NowNext['next'] = null;
  const startKey = toDateKeyLoose(sem?.startDate);
  const todayKey = toDateKey(now);
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let from = base;
  if (startKey && startKey > todayKey) {
    const [y, m, d] = startKey.split('-').map(Number);
    from = new Date(y, m - 1, d);
  }
  for (let i = 0; i <= horizonDays && !next; i++) {
    const day = addDays(from, i);
    const occ = occurrencesOn(sem, day).find((o) => o.start > now);
    if (occ) {
      next = {
        occ,
        minutesUntil: Math.max(0, Math.round((occ.start.getTime() - now.getTime()) / 60000)),
        dayOffset: Math.round((new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() - base.getTime()) / 86400000),
      };
    }
  }

  const current = currentOcc
    ? {
        occ: currentOcc,
        progress: Math.max(0, Math.min(1, (now.getTime() - currentOcc.start.getTime()) / (currentOcc.end.getTime() - currentOcc.start.getTime()))),
        minutesLeft: Math.max(0, Math.round((currentOcc.end.getTime() - now.getTime()) / 60000)),
      }
    : null;

  return {
    current,
    next,
    todayCount: today.length,
    todayMinutes: Math.round(today.reduce((sum, o) => sum + (o.end.getTime() - o.start.getTime()), 0) / 60000),
    todayRemaining: today.filter((o) => o.end > now).length,
  };
}

// ─── Grid and poster geometry ────────────────────────────────────────────────

/**
 * Columns for a week grid, Monday first. The editable grid keeps Saturday so
 * a block can be dragged there; a poster drops empty weekend days.
 */
export function weekColumns(classes: any[], opts: { keepSaturday?: boolean } = {}): number[] {
  const valid = (classes || []).filter(isValidClass);
  const used = new Set(valid.map((c: any) => Number(c.day)));
  const days = [0, 1, 2, 3, 4];
  if (opts.keepSaturday || used.has(5)) days.push(5);
  if (used.has(6)) days.push(6);
  return days;
}

/**
 * Whole hours spanning every class. The editable grid opens a working-day
 * window (7 AM – 8 PM) so there is room to drag into; a poster is cropped to
 * the classes themselves, with a minimum span so a short day is not squashed.
 */
export function hourWindow(classes: any[], mode: 'grid' | 'poster'): { start: number; end: number } {
  const valid = (classes || []).filter(isValidClass);
  if (valid.length === 0) return mode === 'grid' ? { start: 7, end: 20 } : { start: 8, end: 17 };
  const minStart = Math.min(...valid.map((c: any) => Number(c.startHour)));
  const maxEnd = Math.max(...valid.map((c: any) => Number(c.startHour) + Number(c.duration)));
  if (mode === 'grid') {
    return { start: Math.max(0, Math.min(7, Math.floor(minStart))), end: Math.min(24, Math.max(20, Math.ceil(maxEnd))) };
  }
  let start = Math.max(0, Math.floor(minStart));
  let end = Math.min(24, Math.ceil(maxEnd));
  while (end - start < 6) {
    if (end < 24) end++;
    if (end - start < 6 && start > 0) start--;
    if (start === 0 && end === 24) break;
  }
  return { start, end };
}

/**
 * The editable week's zoom is **how many days are on screen at once** — the
 * way a student thinks about it — from the whole week down to a single day.
 * Everything else follows from the column width that gives: hours get taller
 * and type a little larger as columns widen, so a block keeps roughly its
 * shape, while the 40dp time column never changes.
 *
 * It replaces a percentage zoom whose 100% was first the whole week squeezed
 * into the screen (~58dp columns, called cramped), then a fixed 104dp column;
 * neither said what a step would show, and the buttons jumped between five
 * coarse levels. Days-shown steps are finer at the useful end (Week, 4, 3, 2,
 * 1), pinching lands anywhere between, and the label names the result.
 */
export const GRID_TIME_COL = 40;
/** A column is never narrower than this, however many days are asked for. */
export const GRID_MIN_COLUMN = 44;
/** Default zoom on a phone: a little under three days of comfortable columns. */
export const GRID_DEFAULT_DAYS = 3;
/** A whole week is the default when it fits with columns at least this wide. */
const GRID_COMFORTABLE_COLUMN = 96;

export interface WeekGridMetrics {
  /** Days on screen, between 1 and the number of day columns. */
  daysShown: number;
  dayWidth: number;
  hourHeight: number;
  timeColWidth: number;
  /** Block type sizes, in dp. */
  nameSize: number;
  metaSize: number;
  /** 0 at a fitted week's width, 1 at a single day: block padding and corners follow it. */
  spacing: number;
}

const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function clampDaysShown(days: number, dayCount: number): number {
  const max = Math.max(1, dayCount);
  return clampNum(Number.isFinite(days) ? days : Math.min(GRID_DEFAULT_DAYS, max), 1, max);
}

export function gridMetrics(viewportWidth: number, dayCount: number, daysShown: number): WeekGridMetrics {
  const d = clampDaysShown(daysShown, dayCount);
  const room = Math.max(0, viewportWidth - GRID_TIME_COL);
  const dayWidth = Math.max(GRID_MIN_COLUMN, room / d);
  return {
    daysShown: d,
    dayWidth,
    hourHeight: clampNum(40 + dayWidth * 0.22, 52, 120),
    timeColWidth: GRID_TIME_COL,
    nameSize: clampNum(9.5 + dayWidth * 0.025, 10.5, 14.5),
    metaSize: clampNum(8 + dayWidth * 0.02, 8.5, 11.5),
    spacing: clampNum((dayWidth - 58) / (290 - 58), 0, 1),
  };
}

/** The steps the zoom buttons move through, most days first: the week, then 5…1. */
export function zoomSteps(dayCount: number): number[] {
  const max = Math.max(1, dayCount);
  return Array.from(new Set([max, 5, 4, 3, 2, 1])).filter((d) => d <= max).sort((a, b) => b - a);
}

/**
 * The next step from wherever the zoom is — a pinch can leave it between
 * steps. `in` shows fewer, wider days; `out` shows more.
 */
export function stepDaysShown(days: number, dayCount: number, direction: 'in' | 'out'): number {
  const d = clampDaysShown(days, dayCount);
  const steps = zoomSteps(dayCount);
  if (direction === 'in') return steps.find((s) => s < d - 0.05) ?? 1;
  return [...steps].reverse().find((s) => s > d + 0.05) ?? Math.max(1, dayCount);
}

/** Where the week opens: all of it when that is still comfortable (a tablet), else three days. */
export function defaultDaysShown(viewportWidth: number, dayCount: number): number {
  const max = Math.max(1, dayCount);
  if ((viewportWidth - GRID_TIME_COL) / max >= GRID_COMFORTABLE_COLUMN) return max;
  return Math.min(GRID_DEFAULT_DAYS, max);
}

/** "Week", "3 days", "1 day", "2.5 days". */
export function zoomLabel(days: number, dayCount: number): string {
  const d = clampDaysShown(days, dayCount);
  if (d >= Math.max(1, dayCount) - 0.05) return 'Week';
  const r = Math.round(d * 2) / 2;
  return r === 1 ? '1 day' : `${r} days`;
}

// ─── Class times ─────────────────────────────────────────────────────────────

/** Class lengths are whole minutes, from five minutes to twelve hours. */
export const MIN_CLASS_MINUTES = 5;
export const MAX_CLASS_HOURS = 12;

/** Hours, rounded to the minute. */
function toMinutePrecision(hours: number): number {
  return Math.round(hours * 60) / 60;
}

/**
 * The length that makes a class starting at `start` end at `end`, or null when
 * `end` is not after `start` — classes do not run past midnight.
 */
export function durationBetween(start: number, end: number): number | null {
  const d = toMinutePrecision(end - start);
  if (!Number.isFinite(d) || d * 60 < MIN_CLASS_MINUTES || d > MAX_CLASS_HOURS) return null;
  return d;
}

/** 1.5 → { hours: 1, minutes: 30 }. */
export function splitDuration(hours: number): { hours: number; minutes: number } {
  const total = Math.max(0, Math.round(hours * 60));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/**
 * A length typed as separate hour and minute fields, in hours, or null when it
 * is not a usable class length. An empty field counts as zero, and minutes may
 * run past 59 ("0 h 90 m" is an hour and a half).
 */
export function joinDuration(hoursText: string, minutesText: string): number | null {
  const read = (t: string) => {
    const s = String(t ?? '').trim();
    if (s === '') return 0;
    return /^\d{1,3}$/.test(s) ? Number(s) : NaN;
  };
  const h = read(hoursText);
  const m = read(minutesText);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const total = h * 60 + m;
  if (total < MIN_CLASS_MINUTES || total > MAX_CLASS_HOURS * 60) return null;
  return total / 60;
}

/** Whether a class of this length still ends by midnight. */
export function fitsInDay(startHour: number, duration: number): boolean {
  return Number.isFinite(startHour) && Number.isFinite(duration) && duration > 0 && startHour + duration <= 24 + 1e-9;
}

// ─── Ledger edits ────────────────────────────────────────────────────────────

/**
 * The ledger with one term replaced by `next(term)`, sharing every other year,
 * term and object with the old ledger. Returns the same ledger when the term
 * is not found.
 *
 * The schedule tab used to deep-clone the whole ledger — flashcards and all —
 * on every attendance tap, which cost a full serialise-and-parse before the
 * tap could paint and handed every memoised view brand-new objects, so nothing
 * on the screen could skip a render. `next` must return a new term object and
 * must not mutate the one it is given.
 */
export function replaceTerm(data: any, yearId: string | null, semId: string | null, next: (sem: any) => any): any {
  if (!yearId || !semId) return data;
  if (!data || !Array.isArray(data.years)) return data;
  let hit = false;
  const years = data.years.map((y: any) => {
    if (y?.id !== yearId || !Array.isArray(y.semesters)) return y;
    const semesters = y.semesters.map((s: any) => {
      if (s?.id !== semId) return s;
      hit = true;
      return next(s);
    });
    return hit ? { ...y, semesters } : y;
  });
  return hit ? { ...data, years } : data;
}

// ─── Labels ──────────────────────────────────────────────────────────────────

/** 90 → "1h 30m", 45 → "45m", 120 → "2h". */
export function formatSpan(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r === 0 ? `${h}h` : `${h}h ${r}m`;
}

/** 8.5 → "8:30", 13 → "1:00"; the AM/PM suffix is left to the caller. */
export function formatClockShort(hour: number): string {
  const total = Math.round(hour * 60);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  const display = h % 12 === 0 ? 12 : h % 12;
  return `${display}:${String(m).padStart(2, '0')}`;
}

export function meridiem(hour: number): 'AM' | 'PM' {
  const h = Math.floor(Math.round(hour * 60) / 60) % 24;
  return h >= 12 ? 'PM' : 'AM';
}

/** 8.5 → "8:30 AM". */
export function formatClock(hour: number): string {
  return `${formatClockShort(hour)} ${meridiem(hour)}`;
}

/** An hour gridline label: 13 → "1 PM". */
export function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const display = h % 12 === 0 ? 12 : h % 12;
  return `${display} ${h >= 12 ? 'PM' : 'AM'}`;
}

/**
 * A multi-room string ("GLE202, NGE105") resolved to this block's room, by its
 * order among its siblings. Sunday sorts first, as it always has: changing the
 * order would silently move existing rooms onto different blocks.
 */
export function roomForBlock(cls: any, allClasses: any[]): string | null {
  if (!cls?.room) return null;
  const rooms = String(cls.room).split(',').map((r) => r.trim()).filter(Boolean);
  if (rooms.length <= 1) return rooms[0] || null;
  const weekOrder = (day: any) => (Number(day) === 6 ? -1 : Number(day));
  const siblings = (allClasses || [])
    .filter((c: any) => c.name === cls.name)
    .sort((a: any, b: any) => weekOrder(a.day) - weekOrder(b.day) || Number(a.startHour) - Number(b.startHour));
  const idx = siblings.findIndex((c: any) => c.id === cls.id);
  return rooms[(idx < 0 ? 0 : idx) % rooms.length];
}
