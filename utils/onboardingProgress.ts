/**
 * onboardingProgress.ts
 *
 * Pure helpers behind the first-run experience: what the student still has to
 * set up, and how a brand new term is grafted onto the existing ledger.
 * Kept free of React and react-native so they stay directly testable.
 */

export interface OnboardingProgress {
    hasTerm: boolean;
    hasSubjects: boolean;
    hasClasses: boolean;
    hasTasks: boolean;
}

const defaultGenerateId = () => Math.random().toString(36).substr(2, 9);

/**
 * Academic years run across the calendar boundary, so a student opening the
 * app in September belongs to "2025 - 2026", not "2024 - 2025". June is used
 * as the cut-over because that is when most PH school years begin.
 */
export function suggestSchoolYear(now: Date = new Date()): string {
    const startYear = now.getMonth() >= 4 ? now.getFullYear() : now.getFullYear() - 1;
    return `${startYear} - ${startYear + 1}`;
}

/** Formats a Date as the YYYY-MM-DD the ledger stores, in local time. */
export function toLedgerDateString(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

/**
 * Which setup milestones the student has already reached in the active term.
 * Tolerates a missing/partial ledger — every field falls back to false.
 */
export function deriveOnboardingProgress(
    data: any,
    activeYearId: string | null,
    activeSemId: string | null
): OnboardingProgress {
    const hasTerm = Array.isArray(data?.years) && data.years.length > 0;
    const year = Array.isArray(data?.years)
        ? data.years.find((y: any) => y?.id === activeYearId)
        : undefined;
    const sem = Array.isArray(year?.semesters)
        ? year.semesters.find((s: any) => s?.id === activeSemId)
        : undefined;
    const subjects: any[] = Array.isArray(sem?.subjects) ? sem.subjects : [];

    return {
        hasTerm,
        hasSubjects: subjects.length > 0,
        hasClasses: Array.isArray(sem?.classes) && sem.classes.length > 0,
        hasTasks: subjects.some((s: any) => Array.isArray(s?.requirements) && s.requirements.length > 0),
    };
}

export interface CreateTermOptions {
    startDate?: string | null;
    endDate?: string | null;
    generateId?: () => string;
}

export interface CreateTermResult {
    data: any;
    yearId: string;
    semId: string;
    createdYear: boolean;
    createdSemester: boolean;
}

/**
 * Adds a year/semester pair to the ledger without touching anything else.
 * Names are matched case-insensitively so running setup twice tops up the
 * existing term instead of creating a confusing duplicate.
 */
export function createTermInLedger(
    data: any,
    yearName: string,
    semName: string,
    opts: CreateTermOptions = {}
): CreateTermResult {
    const generateId = opts.generateId || defaultGenerateId;
    const trimmedYear = (yearName || '').trim();
    const trimmedSem = (semName || '').trim();
    if (!trimmedYear || !trimmedSem) {
        throw new Error('Both a school year and a term name are required.');
    }

    const source = data && typeof data === 'object' ? data : {};
    const newData: any = { ...source, years: Array.isArray(source.years) ? [...source.years] : [] };

    let year = newData.years.find(
        (y: any) => (y?.name || '').trim().toLowerCase() === trimmedYear.toLowerCase()
    );
    const createdYear = !year;
    if (!year) {
        year = { id: generateId(), name: trimmedYear, semesters: [] };
        newData.years.push(year);
    }
    if (!Array.isArray(year.semesters)) year.semesters = [];

    let sem = year.semesters.find(
        (s: any) => (s?.name || '').trim().toLowerCase() === trimmedSem.toLowerCase()
    );
    const createdSemester = !sem;
    if (!sem) {
        sem = { id: generateId(), name: trimmedSem, subjects: [], classes: [], milestones: [] };
        year.semesters.push(sem);
    }

    if (opts.startDate) sem.startDate = opts.startDate;
    if (opts.endDate) sem.endDate = opts.endDate;

    return { data: newData, yearId: year.id, semId: sem.id, createdYear, createdSemester };
}

// ─── Post-login intro gating (pure state machine) ─────────────────────────────

export type IntroState = 'done' | 'pending';

export interface ClassifyIntroInput {
    completed: boolean;
    pending: boolean;
    hasLedger: boolean;
    hasSession: boolean;
}

export interface ClassifyIntroResult {
    state: IntroState;
    /** True for pre-onboarding installs (existing session or ledger with no flags). */
    markExisting: boolean;
    /** True on a brand-new install so pending survives sign-in / relaunch before finish. */
    writePending: boolean;
}

/**
 * Classifies an install once at boot, before post-login sync can write a local
 * ledger. `completed` always wins; `pending` survives signing in or relaunching
 * before finishing the intro; an existing session or ledger with neither flag
 * belongs to an upgrading user who should skip onboarding and tours.
 */
export function classifyIntro(input: ClassifyIntroInput): ClassifyIntroResult {
    if (input.completed) {
        return { state: 'done', markExisting: false, writePending: false };
    }
    if (input.pending) {
        return { state: 'pending', markExisting: false, writePending: false };
    }
    if (input.hasSession || input.hasLedger) {
        return { state: 'done', markExisting: true, writePending: false };
    }
    return { state: 'pending', markExisting: false, writePending: true };
}

/**
 * `tabsFocused` matters because the root layout's `initialRouteName: '(tabs)'`
 * mounts the tabs *beneath* index/welcome on a cold start: the tabs layout is
 * alive while Welcome is on screen, so "mounted" does not mean the student has
 * passed Welcome/Login. Only a focused tabs navigator does.
 */
export function shouldPresentIntro(input: { state: IntroState; alreadyPresented: boolean; tabsFocused: boolean }): boolean {
    return input.state === 'pending' && !input.alreadyPresented && input.tabsFocused;
}

export function shouldStartTour(input: {
    ready: boolean;
    seen: boolean;
    focused: boolean;
    introState: IntroState;
    tourActive: boolean;
}): boolean {
    return (
        input.ready &&
        !input.seen &&
        input.focused &&
        input.introState === 'done' &&
        !input.tourActive
    );
}

// ─── Intro setup answers ────────────────────────────────────────────────────

export type GradingSystemKey = '1_IS_BEST' | '4_IS_BEST' | '5_IS_BEST' | 'PERCENT';

export const GRADING_SYSTEM_KEYS: GradingSystemKey[] = ['1_IS_BEST', '4_IS_BEST', '5_IS_BEST', 'PERCENT'];

/**
 * The scale the ledger has explicitly chosen, or null when it only has the
 * implicit default. The intro preselects an explicit choice (a replay, or a
 * cloud ledger that already has one) but leaves a fresh install unanswered,
 * so the student actually picks instead of tapping past a guess.
 */
export function readChosenGradingSystem(data: any): GradingSystemKey | null {
    const value = data?.settings?.gradingSystem;
    return GRADING_SYSTEM_KEYS.includes(value) ? value : null;
}

/**
 * The ledger to save after the student answers the grading question, or null
 * when nothing should be written.
 *
 * - Same answer as the ledger already has: no write, no pointless push.
 * - No local ledger and `canCreate` false: no write. That is a signed-in
 *   student whose first sync has not settled — a cloud ledger may still be on
 *   its way down, and a fresh local one would race it into a sync conflict.
 * - Otherwise start the same empty ledger the dashboard would, carrying the
 *   answer.
 */
export function applyGradingChoice(
    data: any,
    choice: GradingSystemKey,
    opts: { canCreate: boolean }
): any | null {
    const hasLedger = Boolean(data && typeof data === 'object');
    if (!hasLedger) {
        if (!opts.canCreate) return null;
        return { settings: { gradingSystem: choice }, years: [] };
    }
    if (data.settings?.gradingSystem === choice) return null;
    const next = JSON.parse(JSON.stringify(data));
    next.settings = { ...(next.settings || {}), gradingSystem: choice };
    return next;
}

/** True when the ledger holds at least one semester to put things in. */
export function ledgerHasTerm(data: any): boolean {
    return Array.isArray(data?.years) && data.years.some((y: any) => Array.isArray(y?.semesters) && y.semesters.length > 0);
}

export type IntroStepKey = 'intro' | 'grading' | 'term' | 'reminders' | 'start';

/**
 * The intro's steps. The term question is asked only when the ledger has no
 * term yet: a returning student who signed in already has theirs, and a replay
 * from Settings must not create a duplicate.
 */
export function buildIntroSteps(opts: { needsTerm: boolean }): IntroStepKey[] {
    return opts.needsTerm
        ? ['intro', 'grading', 'term', 'reminders', 'start']
        : ['intro', 'grading', 'reminders', 'start'];
}

export type FirstMove = 'scan' | 'subject' | 'explore';

/**
 * Where the intro hands the student off for the first thing they picked. The
 * tab reads `action` once per `trigger`, so a repeat of the same choice later
 * still fires. `explore` returns to wherever the intro was opened from.
 */
export function firstMoveHref(move: FirstMove | null, trigger: number): string | null {
    if (move === 'scan') return `/(tabs)/schedule?action=scan&trigger=${trigger}`;
    if (move === 'subject') return `/(tabs)/grades?action=addSubject&trigger=${trigger}`;
    return null;
}

export function shouldPersistOnDismiss(input: {
    isReplay: boolean;
    alreadyCompleted: boolean;
}): boolean {
    return !input.isReplay && !input.alreadyCompleted;
}
