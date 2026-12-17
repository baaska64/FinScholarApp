import assert from 'node:assert';
import {
  DEFAULT_ATTENDANCE_TARGET,
  applyMark,
  applyNote,
  countRecentUnlogged,
  groupByWeek,
  listSessions,
  readAttendanceTarget,
  readMark,
  standingFor,
  summarizeAttendance,
} from '../utils/attendanceModel.ts';
import {
  GRID_MIN_COLUMN,
  GRID_TIME_COL,
  buildAgenda,
  clampDaysShown,
  defaultDaysShown,
  durationBetween,
  fitsInDay,
  formatClock,
  formatHourLabel,
  formatSpan,
  gridMetrics,
  hourWindow,
  joinDuration,
  nowAndNext,
  occurrencesOn,
  replaceTerm,
  roomForBlock,
  splitDuration,
  stepDaysShown,
  weekColumns,
  zoomLabel,
  zoomSteps,
} from '../utils/scheduleModel.ts';
import { appDayIndex, parseDateKey } from '../utils/calendarModel.ts';
import { buildWidgetSnapshot } from '../widget/widgetData.ts';
import {
  BASE_W, FIN_ASPECT, FIN_TUCK, LOCK_MIN_ROW, MIN_HOUR_PX,
  finTop, lockColumnHeight, lockscreenLayout, posterGeometry, posterOutputSize,
} from '../utils/posterLayout.ts';

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

/** Mon 7 Sep – Sun 20 Sep 2026: two full weeks. */
const twoWeekTerm = (classes, attendanceLog = {}) => ({
  startDate: '2026-09-07',
  endDate: '2026-09-20',
  classes,
  attendanceLog,
});

const MON_8 = { id: 'a', name: 'CSIT221', day: 0, startHour: 8, duration: 1.5, colorIdx: 1, subjectId: 's1' };
const WED_1330 = { id: 'b', name: 'SOCSCI032', day: 2, startHour: 13.5, duration: 2, colorIdx: 2, subjectId: 's2' };

export function runScheduleModelTests(describe, test) {
  describe('Schedule Model Suite 1: Attendance log and sessions', () => {
    test('SM1.1 Reads every stored shape of a mark', () => {
      assert.strictEqual(readMark(true), 'present');
      assert.strictEqual(readMark(false), null);
      assert.strictEqual(readMark({ status: 'pending' }), null);
      assert.strictEqual(readMark({ status: 'absent', isManual: true }), 'absent');
      assert.strictEqual(readMark({ status: 'cancelled' }), 'cancelled');
      assert.strictEqual(readMark(null), null);
    });

    test('SM1.2 Marking keeps the note and never mutates the stored log', () => {
      const log = { k: { takeaway: 'quiz next week' } };
      const marked = applyMark(log, 'k', 'present');
      assert.deepStrictEqual(marked.k, { takeaway: 'quiz next week', status: 'present', isManual: true });
      assert.deepStrictEqual(log, { k: { takeaway: 'quiz next week' } });
      const cleared = applyMark(marked, 'k', null);
      assert.strictEqual(cleared.k.status, 'pending');
      assert.strictEqual(readMark(cleared.k), null);
      assert.strictEqual(applyNote({ k: true }, 'k', 'hi').k.status, 'present', 'a legacy `true` survives a note');
    });

    test('SM1.3 Sessions follow the timetable inside the term, keyed by local date', () => {
      const now = at(2026, 9, 16, 10, 0); // Wed, before the 1:30 PM class
      const sessions = listSessions(twoWeekTerm([MON_8, WED_1330]), now);
      assert.deepStrictEqual(sessions.map((s) => s.key), ['2026-09-07_a', '2026-09-09_b', '2026-09-14_a', '2026-09-16_b']);
      assert.deepStrictEqual(sessions.map((s) => s.state), ['unlogged', 'unlogged', 'unlogged', 'upcoming']);
      for (const s of sessions) {
        assert.strictEqual(appDayIndex(parseDateKey(s.dateKey)), s.cls.day, `${s.key} is on the class's weekday`);
      }
    });

    test('SM1.4 No term dates, no sessions — and a malformed class is skipped, not a crash', () => {
      assert.deepStrictEqual(listSessions({ classes: [MON_8] }, at(2026, 9, 16)), []);
      const bad = { id: 'x', name: 'Broken', day: 9, startHour: 'noon', duration: 0 };
      assert.strictEqual(listSessions(twoWeekTerm([MON_8, bad]), at(2026, 9, 21)).length, 2);
    });
  });

  describe('Schedule Model Suite 2: Attendance summary', () => {
    test('SM2.1 Unlogged classes are listed to log, never counted as absences', () => {
      const s = summarizeAttendance(twoWeekTerm([MON_8, WED_1330]), at(2026, 9, 16, 10));
      assert.strictEqual(s.overall.pct, null);
      assert.strictEqual(s.overall.standing, 'none');
      assert.strictEqual(s.overall.absent, 0);
      assert.deepStrictEqual(s.toLog.map((x) => x.key), ['2026-09-14_a', '2026-09-09_b', '2026-09-07_a'], 'most recent first');
    });

    test('SM2.2 The rate is attended hours over logged hours; cancelled classes drop out', () => {
      const log = {
        '2026-09-07_a': { status: 'present', isManual: true }, // 1.5h
        '2026-09-09_b': { status: 'absent', isManual: true }, // 2h
        '2026-09-14_a': { status: 'cancelled', isManual: true },
      };
      const s = summarizeAttendance(twoWeekTerm([MON_8, WED_1330], log), at(2026, 9, 16, 10));
      assert.strictEqual(s.overall.pct, Math.round((1.5 / 3.5) * 100));
      assert.strictEqual(s.overall.cancelled, 1);
      assert.strictEqual(s.overall.scheduledHours, 1.5 + 2 + 2, 'the cancelled Monday is out; the upcoming Wednesday is in');
      assert.strictEqual(s.overall.standing, 'risk');
      assert.strictEqual(s.toLog.length, 0);
    });

    test('SM2.3 Each subject gets a term absence budget from the target', () => {
      // Ten Mondays of a 2h class: 20h, of which 20% (4h) may be missed — two sessions.
      const term = { startDate: '2026-08-03', endDate: '2026-10-11', classes: [{ ...MON_8, duration: 2 }], attendanceLog: {} };
      const now = at(2026, 10, 12);
      const none = summarizeAttendance(term, now, 80).subjects[0];
      assert.strictEqual(none.absencesLeft, 2);
      assert.strictEqual(none.standing, 'none');

      term.attendanceLog = { '2026-08-03_a': { status: 'absent' } };
      const one = summarizeAttendance(term, now, 80).subjects[0];
      assert.strictEqual(one.absencesLeft, 1);
      assert.strictEqual(one.standing, 'risk', 'one of one logged is absent: 0% is below target');

      term.attendanceLog = {
        '2026-08-03_a': { status: 'absent' }, '2026-08-10_a': { status: 'absent' }, '2026-08-17_a': { status: 'absent' },
        '2026-08-24_a': { status: 'present' },
      };
      const over = summarizeAttendance(term, now, 80).subjects[0];
      assert.strictEqual(over.absencesLeft, -1, 'three absences is one past the budget');
      assert.strictEqual(over.standing, 'risk');
    });

    test('SM2.4 The budget survives floating-point rounding', () => {
      // 1 - 0.8 is 0.19999999999999996, so 45h * that floors to 8 without care.
      const classes = [0, 2, 4].map((day) => ({ id: `c${day}`, name: 'PE', day, startHour: 7, duration: 1, subjectId: 'pe' }));
      const term = { startDate: '2026-06-01', endDate: '2026-09-13', classes, attendanceLog: {} };
      const pe = summarizeAttendance(term, at(2026, 9, 14), 80).subjects[0];
      assert.strictEqual(pe.scheduledHours, 45);
      assert.strictEqual(pe.absencesLeft, 9);
    });

    test('SM2.5 Standing leaves a margin above the target', () => {
      assert.strictEqual(standingFor(null, 80), 'none');
      assert.strictEqual(standingFor(85, 80), 'good');
      assert.strictEqual(standingFor(82, 80), 'watch');
      assert.strictEqual(standingFor(79, 80), 'risk');
    });

    test('SM2.6 The target is read defensively from settings', () => {
      assert.strictEqual(readAttendanceTarget(undefined), DEFAULT_ATTENDANCE_TARGET);
      assert.strictEqual(readAttendanceTarget({ attendanceTarget: 75 }), 75);
      assert.strictEqual(readAttendanceTarget({ attendanceTarget: '85' }), 85);
      assert.strictEqual(readAttendanceTarget({ attendanceTarget: 200 }), DEFAULT_ATTENDANCE_TARGET);
      assert.strictEqual(readAttendanceTarget({ attendanceTarget: 'abc' }), DEFAULT_ATTENDANCE_TARGET);
    });

    test('SM2.8 The widget reports the same rate: old unlogged classes are not absences', () => {
      const ledger = (log) => ({ years: [{ id: 'y', semesters: [{ id: 's', name: 'Sem 1', ...twoWeekTerm([MON_8, WED_1330], log) }] }] });
      const now = at(2026, 9, 21, 9); // a week after the last session
      const untouched = buildWidgetSnapshot(ledger({}), { now, yearId: 'y', semId: 's' });
      assert.strictEqual(untouched.stats.hasAttendance, false, 'nothing logged is "not tracked", not 0%');
      const logged = buildWidgetSnapshot(ledger({ '2026-09-07_a': { status: 'present' }, '2026-09-09_b': { status: 'absent' } }), { now, yearId: 'y', semId: 's' });
      const expected = summarizeAttendance(ledger({ '2026-09-07_a': { status: 'present' }, '2026-09-09_b': { status: 'absent' } }).years[0].semesters[0], now).overall.pct;
      assert.strictEqual(logged.stats.attendancePct, expected);
      assert.strictEqual(expected, Math.round((1.5 / 3.5) * 100), 'the two unlogged sessions are left out');
    });

    test('SM2.7 History groups by the Monday-to-Sunday weeks of the term', () => {
      const term = { startDate: '2026-09-09', endDate: '2026-09-20', classes: [MON_8, WED_1330], attendanceLog: {} };
      const weeks = groupByWeek(listSessions(term, at(2026, 9, 30)), parseDateKey('2026-09-09'));
      assert.deepStrictEqual(weeks.map((w) => [w.weekNumber, w.sessions.map((s) => s.key)]), [
        [1, ['2026-09-09_b']],
        [2, ['2026-09-14_a', '2026-09-16_b']],
      ]);
      assert.strictEqual(weeks[0].start.getDay(), 1, 'weeks start on Monday');
    });
  });

  describe('Schedule Model Suite 3: Day agenda and now/next', () => {
    const day = (classes) => ({ startDate: '2026-09-01', endDate: '2026-12-15', classes });
    const TUE = [
      { id: 'p', name: 'A', day: 1, startHour: 8, duration: 1.5 },
      { id: 'q', name: 'B', day: 1, startHour: 10.5, duration: 1.5 },
      { id: 'r', name: 'C', day: 1, startHour: 12, duration: 1 },
    ];

    test('SM3.1 Only dates inside the term have classes', () => {
      assert.strictEqual(occurrencesOn(day(TUE), at(2026, 8, 25)).length, 0, 'before the term');
      assert.strictEqual(occurrencesOn(day(TUE), at(2026, 9, 22)).length, 3);
      assert.strictEqual(occurrencesOn(day(TUE), at(2026, 12, 22)).length, 0, 'after the term');
    });

    test('SM3.2 Free time of 30 minutes or more shows as a gap', () => {
      const items = buildAgenda(day(TUE), at(2026, 9, 22), at(2026, 9, 22, 10, 45));
      assert.deepStrictEqual(items.map((i) => (i.kind === 'gap' ? `gap ${i.minutes}` : `${i.occ.cls.id} ${i.state}`)), [
        'p done',
        'gap 60',
        'q now',
        'r next',
      ]);
    });

    test('SM3.3 Overlapping classes leave no negative gap; other days are wholly done or ahead', () => {
      const overlap = day([{ id: 'x', name: 'X', day: 1, startHour: 8, duration: 2 }, { id: 'y', name: 'Y', day: 1, startHour: 9, duration: 2 }]);
      assert.deepStrictEqual(buildAgenda(overlap, at(2026, 9, 22), at(2026, 9, 1)).map((i) => i.kind), ['class', 'class']);
      assert.ok(buildAgenda(day(TUE), at(2026, 9, 15), at(2026, 9, 22, 9)).every((i) => i.kind !== 'class' || i.state === 'done'));
      assert.ok(buildAgenda(day(TUE), at(2026, 9, 29), at(2026, 9, 22, 9)).every((i) => i.kind !== 'class' || i.state === 'later'));
    });

    test('SM3.4 Now and next, including a next class days away', () => {
      const inClass = nowAndNext(day(TUE), at(2026, 9, 22, 11, 0));
      assert.strictEqual(inClass.current.occ.cls.id, 'q');
      assert.strictEqual(inClass.current.minutesLeft, 60);
      assert.ok(Math.abs(inClass.current.progress - 1 / 3) < 1e-9);
      assert.strictEqual(inClass.next.occ.cls.id, 'r');
      assert.strictEqual(inClass.todayCount, 3);
      assert.strictEqual(inClass.todayMinutes, 240);

      const evening = nowAndNext(day(TUE), at(2026, 9, 22, 18));
      assert.strictEqual(evening.current, null);
      assert.strictEqual(evening.next.occ.cls.id, 'p');
      assert.strictEqual(evening.next.dayOffset, 7, 'next Tuesday');
      assert.strictEqual(evening.todayRemaining, 0);
    });

    test('SM3.5 A term that has not started points at its first class; an ended one has no next', () => {
      const future = nowAndNext(day(TUE), at(2026, 8, 20, 9));
      assert.strictEqual(future.next.occ.dateKey, '2026-09-01');
      const ended = nowAndNext(day(TUE), at(2027, 1, 5, 9));
      assert.strictEqual(ended.next, null);
      assert.strictEqual(ended.current, null);
    });
  });

  describe('Schedule Model Suite 4: Grid geometry and labels', () => {
    test('SM4.1 Week columns are Monday first; weekend days only when used (Saturday kept for editing)', () => {
      assert.deepStrictEqual(weekColumns([MON_8]), [0, 1, 2, 3, 4]);
      assert.deepStrictEqual(weekColumns([MON_8], { keepSaturday: true }), [0, 1, 2, 3, 4, 5]);
      assert.deepStrictEqual(weekColumns([MON_8, { ...MON_8, id: 'z', day: 6 }]), [0, 1, 2, 3, 4, 6]);
    });

    test('SM4.2 The grid opens a working day; a poster is cropped to the classes, at least six hours', () => {
      assert.deepStrictEqual(hourWindow([MON_8], 'grid'), { start: 7, end: 20 });
      assert.deepStrictEqual(hourWindow([{ ...MON_8, startHour: 6 }, { ...MON_8, id: 'l', startHour: 20, duration: 1.5 }], 'grid'), { start: 6, end: 22 });
      assert.deepStrictEqual(hourWindow([MON_8, WED_1330], 'poster'), { start: 8, end: 16 });
      const short = hourWindow([{ ...MON_8, startHour: 9, duration: 1 }], 'poster');
      assert.strictEqual(short.end - short.start, 6);
      assert.ok(short.start <= 9 && short.end >= 10);
    });

    test('SM4.3 Labels', () => {
      assert.strictEqual(formatSpan(90), '1h 30m');
      assert.strictEqual(formatSpan(45), '45m');
      assert.strictEqual(formatSpan(120), '2h');
      assert.strictEqual(formatClock(8.5), '8:30 AM');
      assert.strictEqual(formatClock(12.5), '12:30 PM');
      assert.strictEqual(formatClock(0), '12:00 AM');
      assert.strictEqual(formatHourLabel(12), '12 PM');
      assert.strictEqual(formatHourLabel(0), '12 AM');
      assert.strictEqual(formatHourLabel(15), '3 PM');
    });

    test('SM4.5 The exported week is a fixed 2160px wide, cropped to the days and hours in use', () => {
      const week = [MON_8, WED_1330];
      const g = posterGeometry(week, 'week');
      assert.deepStrictEqual(g.days, [0, 1, 2, 3, 4], 'no empty weekend columns');
      assert.deepStrictEqual([g.start, g.end], [8, 16]);
      const size = posterOutputSize(week, 'week');
      assert.strictEqual(size.width, 2160);
      assert.strictEqual(size.height, g.height * 2, 'twice the 1080-unit design, whatever the phone');
      // The old export captured ~9252 x 7311; this stays near 7 megapixels even for a long day.
      const long = posterOutputSize([{ ...MON_8, startHour: 6 }, { ...WED_1330, startHour: 20, duration: 2 }], 'week');
      assert.ok(long.width * long.height < 9e6, `${long.width} x ${long.height}`);
      assert.deepStrictEqual(posterGeometry([MON_8, { ...MON_8, id: 's', day: 5 }], 'week').days, [0, 1, 2, 3, 4, 5]);
    });

    test('SM4.6 Every class stays legible on the exported week', () => {
      const allWeek = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ id: `d${day}`, name: 'X', day, startHour: 6, duration: 1 }));
      const g = posterGeometry([...allWeek, { ...MON_8, startHour: 21, duration: 1 }], 'week');
      assert.strictEqual(g.hourPx, MIN_HOUR_PX, 'a 16-hour day still gets full-height hours');
      assert.ok(g.colW >= 128, `seven columns are ${g.colW} units wide`);
      assert.ok(g.hourPx * 2 >= 192, 'a one-hour block is at least 192 real pixels tall');
    });

    test('SM4.7 The lock-screen picture is QHD+ portrait', () => {
      assert.deepStrictEqual(posterOutputSize([MON_8], 'lockscreen'), { width: 1440, height: 3120 });
      assert.strictEqual(posterGeometry([MON_8], 'lockscreen').height / BASE_W, 3120 / 1440);
    });

    test('SM4.4 A multi-room string pairs rooms with blocks in the order it always did', () => {
      const tue = { id: 't', name: 'IT227', day: 1, startHour: 8, duration: 2, room: 'GLE202, NGE105' };
      const sun = { id: 's', name: 'IT227', day: 6, startHour: 8, duration: 2, room: 'GLE202, NGE105' };
      assert.strictEqual(roomForBlock(sun, [tue, sun]), 'GLE202', 'Sunday sorts first');
      assert.strictEqual(roomForBlock(tue, [tue, sun]), 'NGE105');
      assert.strictEqual(roomForBlock({ room: 'ONLINE' }, []), 'ONLINE');
      assert.strictEqual(roomForBlock({ room: '' }, []), null);
    });
  });

  describe('Schedule Model Suite 5: Fast edits, class times, zoom and the lock screen', () => {
    const ledger = () => ({
      settings: { attendanceTarget: 80 },
      flashcards: { decks: [{ id: 'd', cards: [] }] },
      years: [
        { id: 'y1', semesters: [{ id: 's1', classes: [MON_8], attendanceLog: {} }, { id: 's2', classes: [] }] },
        { id: 'y2', semesters: [{ id: 's3', classes: [WED_1330] }] },
      ],
    });

    test('SM5.1 replaceTerm swaps one term and shares everything else', () => {
      const before = ledger();
      const snapshot = JSON.stringify(before);
      const after = replaceTerm(before, 'y1', 's1', (sem) => ({ ...sem, attendanceLog: applyMark(sem.attendanceLog, 'k', 'present') }));
      assert.notStrictEqual(after, before);
      assert.strictEqual(JSON.stringify(before), snapshot, 'the old ledger is never mutated');
      assert.strictEqual(after.flashcards, before.flashcards, 'flashcards are not copied');
      assert.strictEqual(after.years[1], before.years[1], 'other years are shared');
      assert.strictEqual(after.years[0].semesters[1], before.years[0].semesters[1], 'other terms are shared');
      assert.strictEqual(after.years[0].semesters[0].classes, before.years[0].semesters[0].classes, 'a mark keeps the class list, so the grid can skip a render');
      assert.strictEqual(readMark(after.years[0].semesters[0].attendanceLog.k), 'present');
      assert.strictEqual(replaceTerm(before, 'y1', 'nope', () => ({})), before, 'an unknown term leaves the ledger as it was');
      assert.strictEqual(replaceTerm(before, null, 's1', () => ({})), before);
      assert.strictEqual(replaceTerm(null, 'y1', 's1', () => ({})), null);
    });

    test('SM5.2 An end time sets the length; one that is not after the start is refused', () => {
      assert.strictEqual(durationBetween(11, 14), 3);
      assert.strictEqual(durationBetween(10.5, 12 + 20 / 60), 110 / 60);
      assert.strictEqual(durationBetween(13, 13), null);
      assert.strictEqual(durationBetween(13, 9), null, 'no class runs past midnight');
      assert.strictEqual(durationBetween(8, 8 + 2 / 60), null, 'under five minutes');
      assert.strictEqual(durationBetween(7.5, 8 + 1 / 3), 50 / 60, 'rounded to the minute');
    });

    test('SM5.3 A typed length reads hours and minutes, and rejects what is not a class', () => {
      assert.deepStrictEqual(splitDuration(1.5), { hours: 1, minutes: 30 });
      assert.deepStrictEqual(splitDuration(3), { hours: 3, minutes: 0 });
      assert.deepStrictEqual(splitDuration(80 / 60), { hours: 1, minutes: 20 });
      assert.strictEqual(joinDuration('1', '20'), 80 / 60);
      assert.strictEqual(joinDuration('2', ''), 2, 'an empty field is zero');
      assert.strictEqual(joinDuration('', '90'), 1.5, 'minutes may run past 59');
      assert.strictEqual(joinDuration('0', '0'), null);
      assert.strictEqual(joinDuration('0', '3'), null, 'under five minutes');
      assert.strictEqual(joinDuration('13', '0'), null, 'over twelve hours');
      assert.strictEqual(joinDuration('1.5', '0'), null, 'digits only');
      assert.strictEqual(joinDuration('a', '0'), null);
      assert.ok(fitsInDay(21, 3));
      assert.ok(!fitsInDay(22, 3));
      assert.ok(!fitsInDay(8, 0));
    });

    test('SM5.4 Zoom is days on screen: three by default on a phone, the whole week on a tablet', () => {
      // A 360dp phone: the card is ~334dp wide inside its border.
      assert.strictEqual(defaultDaysShown(334, 5), 3);
      assert.strictEqual(defaultDaysShown(780, 5), 5, 'a tablet opens on the whole week');
      assert.strictEqual(defaultDaysShown(334, 2), 2, 'never more days than the week has');
      const three = gridMetrics(334, 5, 3);
      assert.ok(Math.abs(three.dayWidth * 3 + GRID_TIME_COL - 334) < 1e-6, 'three days fill the width exactly');
      assert.ok(three.nameSize >= 11.5 && three.metaSize >= 9.5 && three.hourHeight >= 58, 'comfortable at the default');
      const week = gridMetrics(334, 5, 5);
      assert.ok(Math.abs(week.dayWidth * 5 + GRID_TIME_COL - 334) < 1e-6, 'Week fits every day');
      assert.ok(week.nameSize >= 10.5 && week.hourHeight >= 52, 'and stays legible');
      const one = gridMetrics(334, 5, 1);
      assert.strictEqual(one.timeColWidth, week.timeColWidth, 'the time column never changes');
      assert.ok(one.hourHeight > three.hourHeight && one.nameSize <= 14.5 && one.spacing === 1);
      assert.ok(week.spacing < 0.05, 'a fitted week gets the tightest spacing');
      assert.strictEqual(gridMetrics(334, 5, 0.2).daysShown, 1, 'never under one day');
      assert.strictEqual(gridMetrics(334, 5, 9).daysShown, 5, 'never more than the week');
      assert.ok(gridMetrics(200, 7, 7).dayWidth >= GRID_MIN_COLUMN, 'a narrow screen scrolls rather than squash columns');
      assert.strictEqual(clampDaysShown(NaN, 5), 3);
    });

    test('SM5.5 The zoom steps, the step from a pinch, and the label', () => {
      assert.deepStrictEqual(zoomSteps(5), [5, 4, 3, 2, 1]);
      assert.deepStrictEqual(zoomSteps(7), [7, 5, 4, 3, 2, 1]);
      assert.deepStrictEqual(zoomSteps(2), [2, 1]);
      assert.strictEqual(stepDaysShown(3, 5, 'in'), 2);
      assert.strictEqual(stepDaysShown(3, 5, 'out'), 4);
      assert.strictEqual(stepDaysShown(2.6, 5, 'in'), 2, 'from between steps');
      assert.strictEqual(stepDaysShown(2.6, 5, 'out'), 3);
      assert.strictEqual(stepDaysShown(1, 5, 'in'), 1);
      assert.strictEqual(stepDaysShown(5, 5, 'out'), 5);
      assert.strictEqual(stepDaysShown(5, 7, 'out'), 7);
      assert.strictEqual(zoomLabel(5, 5), 'Week');
      assert.strictEqual(zoomLabel(3, 5), '3 days');
      assert.strictEqual(zoomLabel(1, 5), '1 day');
      assert.strictEqual(zoomLabel(2.6, 5), '2.5 days');
    });

    test('SM5.6 The tab badge and the history reuse sweeps without changing their answers', () => {
      const term = twoWeekTerm([MON_8, WED_1330], { '2026-09-14_a': { status: 'present' } });
      const now = at(2026, 9, 16, 15);
      const weekAgo = now.getTime() - 7 * 86400000;
      const summary = summarizeAttendance(term, now);
      assert.strictEqual(countRecentUnlogged(term, now), summary.toLog.filter((s) => s.start.getTime() >= weekAgo).length);
      assert.strictEqual(countRecentUnlogged(term, now), 1, 'only Wednesday is unlogged this week');
      const todayKey = '2026-09-16';
      const fromSummary = summary.sessions.filter((s) => s.state !== 'upcoming' && s.dateKey <= todayKey).map((s) => s.key);
      const direct = listSessions(term, now, { to: now }).filter((s) => s.state !== 'upcoming').map((s) => s.key);
      assert.deepStrictEqual(fromSummary, direct);
    });

    test('SM5.7 The lock-screen list always fits its card, in one column or two', () => {
      const mk = (n, days = 5) => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, name: 'C' + i, day: i % days, startHour: 7 + (i % 9), duration: 1 }));
      const typical = lockscreenLayout(mk(14));
      assert.strictEqual(typical.columns.length, 1, 'a normal week is one column');
      assert.ok(typical.rowH >= LOCK_MIN_ROW && typical.nameSize >= 20);
      for (const n of [1, 5, 14, 20, 26, 34, 45, 60]) {
        for (const days of [1, 3, 5, 6, 7]) {
          const l = lockscreenLayout(mk(n, days));
          const rows = l.columns.flat().reduce((sum, g) => sum + g.count, 0);
          assert.strictEqual(rows, n, n + ' classes over ' + days + ' days are all listed');
          l.columns.forEach((col) => {
            assert.ok(lockColumnHeight(col, l.rowH) <= l.listHeight + 1e-6, n + ' classes over ' + days + ' days overflow the card');
          });
        }
      }
      assert.strictEqual(lockscreenLayout(mk(26, 6)).columns.length, 2, 'a busy week splits into two columns');
      assert.deepStrictEqual(lockscreenLayout([]).columns, [[]]);
    });

    test('SM5.8 Fin stands behind the card with the card edge just under his books', () => {
      const width = 196;
      const top = finTop(244, width);
      assert.ok(top > 0, 'his cap stays on the picture');
      assert.strictEqual(244 - top, width * FIN_ASPECT * FIN_TUCK);
      assert.ok(FIN_TUCK > 0.6 && FIN_TUCK < 0.75);
    });
  });
}
