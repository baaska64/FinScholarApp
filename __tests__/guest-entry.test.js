import assert from 'node:assert';
import {
  launchRoute,
  countLedgerContent,
  shouldShowBackupNudge,
  backupNudgeBody,
  BACKUP_NUDGE,
  hasStoredSession,
} from '../utils/guestEntry.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 17, 12);

function ledger(subjectsPerTerm, tasksPerSubject = 0) {
  return {
    years: [
      {
        id: 'y1',
        semesters: subjectsPerTerm.map((n, t) => ({
          id: `s${t}`,
          subjects: Array.from({ length: n }, (_, i) => ({
            id: `sub${t}-${i}`,
            requirements: Array.from({ length: tasksPerSubject }, (_, k) => ({ id: `r${k}` })),
          })),
        })),
      },
    ],
  };
}

const base = { isGuest: true, subjectCount: 0, taskCount: 0, guestEnteredAt: NOW - DAY, snoozedAt: null, now: NOW };

export function runGuestEntryTests(describe, test) {
  describe('Guest Entry & Backup Nudge', () => {
    test('GU1.1 A first launch with no session shows Welcome', () => {
      assert.strictEqual(launchRoute({ hasSession: false, guestEnteredAt: null }), '/welcome');
    });

    test('GU1.2 A returning guest skips Welcome', () => {
      assert.strictEqual(launchRoute({ hasSession: false, guestEnteredAt: NOW }), '/(tabs)');
    });

    test('GU1.3 A session always goes to the tabs', () => {
      assert.strictEqual(launchRoute({ hasSession: true, guestEnteredAt: null }), '/(tabs)');
    });

    test('GU1.4 A stored session counts as signed in without waiting for the network', () => {
      // auth-js refreshes an expired access token over the network before it
      // emits INITIAL_SESSION (retrying for up to 30 s offline). Launch used to
      // give up after 3 s and show Welcome, which read as a random logout.
      const stored = JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_at: 1 });
      assert.strictEqual(hasStoredSession(stored), true);
      assert.strictEqual(launchRoute({ hasSession: hasStoredSession(stored), guestEnteredAt: null }), '/(tabs)');
    });

    test('GU1.5 Missing, empty or corrupt storage is not a session', () => {
      assert.strictEqual(hasStoredSession(null), false);
      assert.strictEqual(hasStoredSession(''), false);
      assert.strictEqual(hasStoredSession('not json'), false);
      assert.strictEqual(hasStoredSession(JSON.stringify({ access_token: 'a' })), false);
      assert.strictEqual(hasStoredSession(JSON.stringify({ refresh_token: '' })), false);
    });

    test('GU1.6 The legacy { currentSession } shape is still recognised', () => {
      assert.strictEqual(hasStoredSession(JSON.stringify({ currentSession: { refresh_token: 'r' }, expiresAt: 1 })), true);
    });

    test('GU2.1 countLedgerContent counts subjects and tasks across every term', () => {
      assert.deepStrictEqual(countLedgerContent(ledger([2, 1], 2)), { subjects: 3, tasks: 6 });
      assert.deepStrictEqual(countLedgerContent(null), { subjects: 0, tasks: 0 });
      assert.deepStrictEqual(countLedgerContent({ years: [{ semesters: [{}] }] }), { subjects: 0, tasks: 0 });
    });

    test('GU3.1 No nudge for an empty or nearly empty guest ledger', () => {
      assert.strictEqual(shouldShowBackupNudge(base), false);
      assert.strictEqual(shouldShowBackupNudge({ ...base, subjectCount: 2, taskCount: 4 }), false);
    });

    test('GU3.2 Nudge once there is enough to lose', () => {
      assert.strictEqual(shouldShowBackupNudge({ ...base, subjectCount: BACKUP_NUDGE.minSubjects }), true);
      assert.strictEqual(shouldShowBackupNudge({ ...base, subjectCount: 1, taskCount: BACKUP_NUDGE.minTasks }), true);
    });

    test('GU3.3 A week as a guest with one subject is enough', () => {
      const week = { ...base, subjectCount: 1, guestEnteredAt: NOW - BACKUP_NUDGE.minGuestDays * DAY };
      assert.strictEqual(shouldShowBackupNudge(week), true);
      assert.strictEqual(shouldShowBackupNudge({ ...week, subjectCount: 0 }), false);
    });

    test('GU3.4 Signed-in students never see it', () => {
      assert.strictEqual(shouldShowBackupNudge({ ...base, isGuest: false, subjectCount: 10 }), false);
    });

    test('GU3.5 "Not now" snoozes for the snooze window, then it returns', () => {
      const full = { ...base, subjectCount: 5 };
      assert.strictEqual(shouldShowBackupNudge({ ...full, snoozedAt: NOW - DAY }), false);
      assert.strictEqual(
        shouldShowBackupNudge({ ...full, snoozedAt: NOW - BACKUP_NUDGE.snoozeDays * DAY }),
        true
      );
    });

    test('GU4.1 The copy names what is at risk', () => {
      assert.strictEqual(backupNudgeBody({ subjects: 3, tasks: 0 }), '3 subjects live only on this phone. Sign in to keep them safe.');
      assert.strictEqual(backupNudgeBody({ subjects: 1, tasks: 5 }), '1 subject and 5 tasks live only on this phone. Sign in to keep them safe.');
      assert.strictEqual(backupNudgeBody({ subjects: 0, tasks: 1 }), '1 task lives only on this phone. Sign in to keep it safe.');
    });
  });
}
