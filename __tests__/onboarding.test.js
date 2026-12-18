import assert from 'node:assert';
import {
  suggestSchoolYear,
  toLedgerDateString,
  deriveOnboardingProgress,
  createTermInLedger,
  classifyIntro,
  shouldPresentIntro,
  shouldStartTour,
  shouldPersistOnDismiss,
  readChosenGradingSystem,
  applyGradingChoice,
  ledgerHasTerm,
  buildIntroSteps,
  firstMoveHref,
} from '../utils/onboardingProgress.ts';

/** Deterministic ids so assertions do not depend on Math.random. */
function seqIdFactory(prefix = 'id') {
  let n = 0;
  return () => `${prefix}${++n}`;
}

export function runOnboardingTests(describe, test) {
  describe('Onboarding Suite 1: School Year Suggestion', () => {
    test('O1.1 Months from June onward suggest the year starting this calendar year', () => {
      assert.strictEqual(suggestSchoolYear(new Date(2026, 5, 15)), '2026 - 2027');
      assert.strictEqual(suggestSchoolYear(new Date(2026, 8, 1)), '2026 - 2027');
      assert.strictEqual(suggestSchoolYear(new Date(2026, 11, 31)), '2026 - 2027');
    });

    test('O1.2 Months before June still belong to the previous school year', () => {
      assert.strictEqual(suggestSchoolYear(new Date(2026, 0, 5)), '2025 - 2026');
      assert.strictEqual(suggestSchoolYear(new Date(2026, 3, 30)), '2025 - 2026');
    });

    test('O1.3 May is the cut-over month and starts the new span', () => {
      assert.strictEqual(suggestSchoolYear(new Date(2026, 4, 1)), '2026 - 2027');
      assert.strictEqual(suggestSchoolYear(new Date(2026, 3, 30)), '2025 - 2026');
    });

    test('O1.4 toLedgerDateString pads month and day in local time', () => {
      assert.strictEqual(toLedgerDateString(new Date(2026, 0, 3)), '2026-01-03');
      assert.strictEqual(toLedgerDateString(new Date(2026, 11, 25)), '2026-12-25');
    });
  });

  describe('Onboarding Suite 2: Getting Started Progress Derivation', () => {
    const ledger = {
      years: [
        {
          id: 'y1',
          name: '2025 - 2026',
          semesters: [
            {
              id: 's1',
              name: '1st Semester',
              subjects: [
                { id: 'sub1', name: 'Math', requirements: [{ id: 'r1', name: 'Quiz 1' }] },
                { id: 'sub2', name: 'Physics', requirements: [] },
              ],
              classes: [{ id: 'c1', subjectId: 'sub1' }],
            },
            { id: 's2', name: '2nd Semester', subjects: [], classes: [] },
          ],
        },
      ],
    };

    test('O2.1 A fully set up semester reports every step done', () => {
      const p = deriveOnboardingProgress(ledger, 'y1', 's1');
      assert.deepStrictEqual(p, { hasTerm: true, hasSubjects: true, hasClasses: true, hasTasks: true });
    });

    test('O2.2 An empty semester still counts the term as created', () => {
      const p = deriveOnboardingProgress(ledger, 'y1', 's2');
      assert.deepStrictEqual(p, { hasTerm: true, hasSubjects: false, hasClasses: false, hasTasks: false });
    });

    test('O2.3 Subjects with only empty requirement arrays do not count as tasks', () => {
      const noTasks = {
        years: [
          {
            id: 'y1',
            semesters: [{ id: 's1', subjects: [{ id: 'sub1', requirements: [] }], classes: [] }],
          },
        ],
      };
      assert.strictEqual(deriveOnboardingProgress(noTasks, 'y1', 's1').hasTasks, false);
    });

    test('O2.4 Missing, null and malformed ledgers degrade to all-false without throwing', () => {
      const allFalse = { hasTerm: false, hasSubjects: false, hasClasses: false, hasTasks: false };
      assert.deepStrictEqual(deriveOnboardingProgress(null, 'y1', 's1'), allFalse);
      assert.deepStrictEqual(deriveOnboardingProgress(undefined, null, null), allFalse);
      assert.deepStrictEqual(deriveOnboardingProgress({}, 'y1', 's1'), allFalse);
      assert.deepStrictEqual(deriveOnboardingProgress({ years: 'nope' }, 'y1', 's1'), allFalse);
      assert.deepStrictEqual(deriveOnboardingProgress({ years: [] }, 'y1', 's1'), allFalse);
    });

    test('O2.5 An unknown active term reports no subjects but keeps hasTerm true', () => {
      const p = deriveOnboardingProgress(ledger, 'missing-year', 'missing-sem');
      assert.strictEqual(p.hasTerm, true);
      assert.strictEqual(p.hasSubjects, false);
      assert.strictEqual(p.hasClasses, false);
      assert.strictEqual(p.hasTasks, false);
    });
  });

  describe('Onboarding Suite 3: Quick Term Creation', () => {
    test('O3.1 Creates a year and semester with the empty collections the app expects', () => {
      const res = createTermInLedger({ settings: {}, years: [] }, '2025 - 2026', '1st Semester', {
        generateId: seqIdFactory(),
      });
      assert.strictEqual(res.createdYear, true);
      assert.strictEqual(res.createdSemester, true);
      assert.strictEqual(res.data.years.length, 1);

      const year = res.data.years[0];
      const sem = year.semesters[0];
      assert.strictEqual(year.name, '2025 - 2026');
      assert.strictEqual(sem.name, '1st Semester');
      assert.deepStrictEqual(sem.subjects, []);
      assert.deepStrictEqual(sem.classes, []);
      assert.deepStrictEqual(sem.milestones, []);
      assert.strictEqual(res.yearId, year.id);
      assert.strictEqual(res.semId, sem.id);
    });

    test('O3.2 Existing settings and years are preserved', () => {
      const existing = {
        settings: { taskThresholds: { high: 21, medium: 10, low: 5 } },
        years: [{ id: 'old', name: '2024 - 2025', semesters: [] }],
      };
      const res = createTermInLedger(existing, '2025 - 2026', 'Summer', { generateId: seqIdFactory() });
      assert.deepStrictEqual(res.data.settings, existing.settings);
      assert.strictEqual(res.data.years.length, 2);
      assert.strictEqual(res.data.years[0].id, 'old');
    });

    test('O3.3 Does not mutate the ledger it was given', () => {
      const original = { settings: {}, years: [] };
      createTermInLedger(original, '2025 - 2026', '1st Semester', { generateId: seqIdFactory() });
      assert.strictEqual(original.years.length, 0);
    });

    test('O3.4 Re-running setup reuses a matching year and semester instead of duplicating', () => {
      const first = createTermInLedger({ years: [] }, '2025 - 2026', '1st Semester', {
        generateId: seqIdFactory('a'),
      });
      const second = createTermInLedger(first.data, '  2025 - 2026 ', '1ST SEMESTER', {
        generateId: seqIdFactory('b'),
      });

      assert.strictEqual(second.createdYear, false);
      assert.strictEqual(second.createdSemester, false);
      assert.strictEqual(second.data.years.length, 1);
      assert.strictEqual(second.data.years[0].semesters.length, 1);
      assert.strictEqual(second.yearId, first.yearId);
      assert.strictEqual(second.semId, first.semId);
    });

    test('O3.5 A second semester lands inside the same year', () => {
      const first = createTermInLedger({ years: [] }, '2025 - 2026', '1st Semester', {
        generateId: seqIdFactory('a'),
      });
      const second = createTermInLedger(first.data, '2025 - 2026', '2nd Semester', {
        generateId: seqIdFactory('b'),
      });

      assert.strictEqual(second.data.years.length, 1);
      assert.strictEqual(second.data.years[0].semesters.length, 2);
      assert.strictEqual(second.createdYear, false);
      assert.strictEqual(second.createdSemester, true);
    });

    test('O3.6 Optional dates are only written when provided', () => {
      const withDates = createTermInLedger({ years: [] }, '2025 - 2026', '1st Semester', {
        startDate: '2025-08-11',
        endDate: '2025-12-19',
        generateId: seqIdFactory(),
      });
      const sem = withDates.data.years[0].semesters[0];
      assert.strictEqual(sem.startDate, '2025-08-11');
      assert.strictEqual(sem.endDate, '2025-12-19');

      const withoutDates = createTermInLedger({ years: [] }, '2025 - 2026', '1st Semester', {
        generateId: seqIdFactory(),
      });
      const bare = withoutDates.data.years[0].semesters[0];
      assert.strictEqual('startDate' in bare, false);
      assert.strictEqual('endDate' in bare, false);
    });

    test('O3.7 Blank names are rejected rather than silently creating junk terms', () => {
      assert.throws(() => createTermInLedger({ years: [] }, '   ', '1st Semester'), /required/);
      assert.throws(() => createTermInLedger({ years: [] }, '2025 - 2026', ''), /required/);
    });

    test('O3.8 A missing or malformed ledger is rebuilt rather than crashing', () => {
      const res = createTermInLedger(null, '2025 - 2026', '1st Semester', { generateId: seqIdFactory() });
      assert.strictEqual(res.data.years.length, 1);

      const res2 = createTermInLedger({ years: null }, '2025 - 2026', '1st Semester', {
        generateId: seqIdFactory(),
      });
      assert.strictEqual(res2.data.years.length, 1);
    });

    test('O3.9 A newly created term immediately satisfies the first checklist step', () => {
      const res = createTermInLedger({ years: [] }, '2025 - 2026', '1st Semester', {
        generateId: seqIdFactory(),
      });
      const progress = deriveOnboardingProgress(res.data, res.yearId, res.semId);
      assert.strictEqual(progress.hasTerm, true);
      assert.strictEqual(progress.hasSubjects, false);
    });
  });

  describe('Onboarding Suite 4: Post-Login Intro Gating', () => {
    test('O4.1 Completed flag overrides pending, session, and ledger', () => {
      assert.deepStrictEqual(
        classifyIntro({ completed: true, pending: true, hasLedger: false, hasSession: false }),
        { state: 'done', markExisting: false, writePending: false }
      );
      assert.deepStrictEqual(
        classifyIntro({ completed: true, pending: false, hasLedger: true, hasSession: true }),
        { state: 'done', markExisting: false, writePending: false }
      );
    });

    test('O4.2 Pending survives sign-in and cloud ledger download before finish', () => {
      assert.deepStrictEqual(
        classifyIntro({ completed: false, pending: true, hasLedger: true, hasSession: true }),
        { state: 'pending', markExisting: false, writePending: false }
      );
    });

    test('O4.3 Existing ledger with no flags marks upgrading user onboarded', () => {
      assert.deepStrictEqual(
        classifyIntro({ completed: false, pending: false, hasLedger: true, hasSession: false }),
        { state: 'done', markExisting: true, writePending: false }
      );
    });

    test('O4.4 Existing session with no flags marks upgrading user onboarded', () => {
      assert.deepStrictEqual(
        classifyIntro({ completed: false, pending: false, hasLedger: false, hasSession: true }),
        { state: 'done', markExisting: true, writePending: false }
      );
    });

    test('O4.5 Brand-new install returns pending and writes pending flag', () => {
      assert.deepStrictEqual(
        classifyIntro({ completed: false, pending: false, hasLedger: false, hasSession: false }),
        { state: 'pending', markExisting: false, writePending: true }
      );
    });

    test('O4.6 shouldPresentIntro only fires once while pending', () => {
      assert.strictEqual(shouldPresentIntro({ state: 'pending', alreadyPresented: false, tabsFocused: true }), true);
      assert.strictEqual(shouldPresentIntro({ state: 'pending', alreadyPresented: true, tabsFocused: true }), false);
      assert.strictEqual(shouldPresentIntro({ state: 'done', alreadyPresented: false, tabsFocused: true }), false);
    });

    test('O4.6b shouldPresentIntro waits while (tabs) is mounted under Welcome', () => {
      // `unstable_settings.initialRouteName: '(tabs)'` mounts the tabs beneath
      // index/welcome on a cold start, so mounted is not the same as arrived.
      assert.strictEqual(shouldPresentIntro({ state: 'pending', alreadyPresented: false, tabsFocused: false }), false);
    });

    test('O4.7 Spotlight tour stays blocked while intro is pending', () => {
      assert.strictEqual(
        shouldStartTour({ ready: true, seen: false, focused: true, introState: 'pending', tourActive: false }),
        false
      );
      assert.strictEqual(
        shouldStartTour({ ready: true, seen: false, focused: true, introState: 'done', tourActive: false }),
        true
      );
      assert.strictEqual(
        shouldStartTour({ ready: true, seen: true, focused: true, introState: 'done', tourActive: false }),
        false
      );
      assert.strictEqual(
        shouldStartTour({ ready: true, seen: false, focused: false, introState: 'done', tourActive: false }),
        false
      );
      assert.strictEqual(
        shouldStartTour({ ready: true, seen: false, focused: true, introState: 'done', tourActive: true }),
        false
      );
    });

    test('O4.8 Replay never persists completion on dismiss', () => {
      assert.strictEqual(shouldPersistOnDismiss({ isReplay: true, alreadyCompleted: false }), false);
      assert.strictEqual(shouldPersistOnDismiss({ isReplay: false, alreadyCompleted: false }), true);
      assert.strictEqual(shouldPersistOnDismiss({ isReplay: false, alreadyCompleted: true }), false);
    });
  });

  describe('Onboarding Suite 5: Intro Grading Answer', () => {
    test('O5.1 Only an explicit, known scale counts as already chosen', () => {
      assert.strictEqual(readChosenGradingSystem(null), null);
      assert.strictEqual(readChosenGradingSystem({ settings: {} }), null);
      assert.strictEqual(readChosenGradingSystem({ settings: { gradingSystem: 'BOGUS' } }), null);
      assert.strictEqual(readChosenGradingSystem({ settings: { gradingSystem: '4_IS_BEST' } }), '4_IS_BEST');
    });

    test('O5.2 With no ledger and nothing to race, the answer starts the dashboard default ledger', () => {
      assert.deepStrictEqual(applyGradingChoice(null, 'PERCENT', { canCreate: true }), {
        settings: { gradingSystem: 'PERCENT' },
        years: [],
      });
    });

    test('O5.3 Before a signed-in first sync settles, no racing fresh ledger is created', () => {
      assert.strictEqual(applyGradingChoice(null, 'PERCENT', { canCreate: false }), null);
    });

    test('O5.4 The same answer writes nothing', () => {
      const data = { settings: { gradingSystem: '1_IS_BEST' }, years: [] };
      assert.strictEqual(applyGradingChoice(data, '1_IS_BEST', { canCreate: true }), null);
    });

    test('O5.5 A new answer returns a copy and leaves the rest of the ledger alone', () => {
      const data = { settings: { gradingSystem: '1_IS_BEST', dailyGoal: 20 }, years: [{ id: 'y1' }] };
      const next = applyGradingChoice(data, '5_IS_BEST', { canCreate: false });
      assert.notStrictEqual(next, data);
      assert.strictEqual(data.settings.gradingSystem, '1_IS_BEST');
      assert.deepStrictEqual(next, { settings: { gradingSystem: '5_IS_BEST', dailyGoal: 20 }, years: [{ id: 'y1' }] });
    });
  });

  describe('Onboarding Suite 6: Intro Term Step and First Move', () => {
    test('O6.1 A term means a semester, not just a year', () => {
      assert.strictEqual(ledgerHasTerm(null), false);
      assert.strictEqual(ledgerHasTerm({ years: [] }), false);
      assert.strictEqual(ledgerHasTerm({ years: [{ id: 'y', semesters: [] }] }), false);
      assert.strictEqual(ledgerHasTerm({ years: [{ id: 'y', semesters: [{ id: 's' }] }] }), true);
    });

    test('O6.2 The term question is asked only when there is no term', () => {
      assert.deepStrictEqual(buildIntroSteps({ needsTerm: true }), ['intro', 'grading', 'term', 'reminders', 'start']);
      assert.deepStrictEqual(buildIntroSteps({ needsTerm: false }), ['intro', 'grading', 'reminders', 'start']);
    });

    test('O6.3 Every step list starts with the hello and ends with the first move', () => {
      for (const needsTerm of [true, false]) {
        const steps = buildIntroSteps({ needsTerm });
        assert.strictEqual(steps[0], 'intro');
        assert.strictEqual(steps[steps.length - 1], 'start');
      }
    });

    test('O6.4 The first move hands off to the right tab with a one-shot trigger', () => {
      assert.strictEqual(firstMoveHref('scan', 42), '/(tabs)/schedule?action=scan&trigger=42');
      assert.strictEqual(firstMoveHref('subject', 42), '/(tabs)/grades?action=addSubject&trigger=42');
      assert.strictEqual(firstMoveHref('explore', 42), null);
      assert.strictEqual(firstMoveHref(null, 42), null);
    });

    test('O6.5 The term the intro creates is a normal term the checklist counts as done', () => {
      const { data, yearId, semId } = createTermInLedger(
        { settings: { gradingSystem: '1_IS_BEST' }, years: [] },
        '2026 - 2027',
        '2nd Semester',
        { generateId: seqIdFactory('t') }
      );
      assert.strictEqual(ledgerHasTerm(data), true);
      assert.strictEqual(data.settings.gradingSystem, '1_IS_BEST');
      const progress = deriveOnboardingProgress(data, yearId, semId);
      assert.deepStrictEqual(progress, { hasTerm: true, hasSubjects: false, hasClasses: false, hasTasks: false });
    });
  });
}
