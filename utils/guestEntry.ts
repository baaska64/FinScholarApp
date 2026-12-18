/**
 * Guest entry and the backup nudge.
 *
 * Welcome is the first thing a new install sees. Once a student picks
 * "Continue without an account" that choice is remembered, so later launches
 * open the app instead of asking them to sign in every cold start (Android
 * kills backgrounded apps often enough that this was several times a day).
 *
 * The sign-in reminder Welcome used to provide moves to a Home banner that
 * only appears once a guest has something worth losing — their ledger lives on
 * this phone alone — and can be snoozed.
 */

export const BACKUP_NUDGE = {
    /** Subjects in the ledger (all terms) that make backing up worth asking about. */
    minSubjects: 3,
    /** Or this many tasks. */
    minTasks: 5,
    /** Or this long as a guest, with at least one subject. */
    minGuestDays: 7,
    /** How long "Not now" hides the banner. */
    snoozeDays: 14,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export type LaunchRoute = '/(tabs)' | '/welcome';

export function launchRoute(input: { hasSession: boolean; guestEnteredAt: number | null }): LaunchRoute {
    if (input.hasSession) return '/(tabs)';
    return input.guestEnteredAt != null ? '/(tabs)' : '/welcome';
}

/**
 * Whether the auth client's persisted session (the raw storage value) holds a
 * refresh token. Launch decides signed-in from this, locally and instantly,
 * instead of waiting for `INITIAL_SESSION`: when the access token has expired,
 * auth-js refreshes it over the network *before* emitting that event, retrying
 * for up to 30 s on a bad connection. Waiting with a short timeout and then
 * assuming "signed out" sent signed-in students to Welcome at random.
 *
 * A dead refresh token is still caught: auth-js discards it on its first
 * refresh and emits SIGNED_OUT, and the app runs as a guest from there.
 */
export function hasStoredSession(raw: string | null | undefined): boolean {
    if (!raw) return false;
    try {
        const parsed = JSON.parse(raw);
        const token = parsed?.refresh_token ?? parsed?.currentSession?.refresh_token;
        return typeof token === 'string' && token.length > 0;
    } catch {
        return false;
    }
}

export function countLedgerContent(ledger: any): { subjects: number; tasks: number } {
    let subjects = 0;
    let tasks = 0;
    for (const year of ledger?.years ?? []) {
        for (const sem of year?.semesters ?? []) {
            for (const subject of sem?.subjects ?? []) {
                subjects += 1;
                tasks += Array.isArray(subject?.requirements) ? subject.requirements.length : 0;
            }
        }
    }
    return { subjects, tasks };
}

export function shouldShowBackupNudge(input: {
    isGuest: boolean;
    subjectCount: number;
    taskCount: number;
    guestEnteredAt: number | null;
    snoozedAt: number | null;
    now: number;
}): boolean {
    if (!input.isGuest) return false;
    if (input.snoozedAt != null && input.now - input.snoozedAt < BACKUP_NUDGE.snoozeDays * DAY_MS) return false;

    if (input.subjectCount >= BACKUP_NUDGE.minSubjects) return true;
    if (input.taskCount >= BACKUP_NUDGE.minTasks) return true;
    const guestFor = input.guestEnteredAt != null ? input.now - input.guestEnteredAt : 0;
    return input.subjectCount >= 1 && guestFor >= BACKUP_NUDGE.minGuestDays * DAY_MS;
}

function plural(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function backupNudgeBody(counts: { subjects: number; tasks: number }): string {
    const parts: string[] = [];
    if (counts.subjects > 0) parts.push(plural(counts.subjects, 'subject'));
    if (counts.tasks > 0) parts.push(plural(counts.tasks, 'task'));
    const total = counts.subjects + counts.tasks;
    const one = total === 1;
    return `${parts.join(' and ')} ${one ? 'lives' : 'live'} only on this phone. Sign in to keep ${one ? 'it' : 'them'} safe.`;
}
