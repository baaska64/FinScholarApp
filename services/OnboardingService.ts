import AsyncStorage from '@react-native-async-storage/async-storage';
import { classifyIntro, type IntroState } from '@/utils/onboardingProgress';

/**
 * OnboardingService
 *
 * Tracks whether a user has already been through the first-run experience so
 * existing installs are never interrupted by it. All flags are local-only —
 * onboarding works identically in guest mode and in signed-in mode.
 *
 * Fresh-install classification happens once at boot via `classifyInstall` and
 * persists `@onboarding_pending_v1`, so signing in (which downloads a cloud
 * ledger) or relaunching before finishing the intro cannot lose the pending
 * state.
 */

const ONBOARDING_KEY = '@onboarding_completed_v1';
const PENDING_KEY = '@onboarding_pending_v1';
const CHECKLIST_KEY = '@getting_started_dismissed_v1';
const NOTIF_CHOICE_KEY = '@notification_opt_in_v1';
const GUEST_ENTRY_KEY = '@guest_entry_v1';
const BACKUP_NUDGE_SNOOZE_KEY = '@backup_nudge_snoozed_v1';
const TOUR_KEY_PREFIX = '@tour_seen_v1_';
const LEDGER_KEY = 'grade_ledger_v2_data';

export type NotificationChoice = 'granted' | 'denied' | 'skipped' | null;

let cachedIntroState: IntroState | null = null;
let classifyPromise: Promise<IntroState> | null = null;
const introListeners = new Set<(state: IntroState) => void>();

function setCachedIntroState(next: IntroState) {
    cachedIntroState = next;
    introListeners.forEach((cb) => {
        try {
            cb(next);
        } catch {}
    });
}

export const OnboardingService = {
    /** True once the user has finished (or explicitly skipped) the intro flow. */
    async isCompleted(): Promise<boolean> {
        try {
            return (await AsyncStorage.getItem(ONBOARDING_KEY)) === 'true';
        } catch {
            // If storage is unavailable, assume completed so we never trap the user.
            return true;
        }
    },

    /**
     * Decides once per app launch whether this install is `'pending'` or `'done'`.
     * Memoised so `app/index.tsx` auth callbacks, its safety timer, and the tabs
     * intro gate cannot race each other.
     */
    classifyInstall(opts: { hasSession: boolean; tourKeys?: string[] }): Promise<IntroState> {
        if (cachedIntroState !== null) return Promise.resolve(cachedIntroState);
        if (classifyPromise) return classifyPromise;

        classifyPromise = (async () => {
            try {
                const pairs = await AsyncStorage.multiGet([ONBOARDING_KEY, PENDING_KEY, LEDGER_KEY]);
                const completed = pairs[0]?.[1] === 'true';
                const pending = pairs[1]?.[1] === 'true';
                const hasLedger = Boolean(pairs[2]?.[1]);

                const decision = classifyIntro({
                    completed,
                    pending,
                    hasLedger,
                    hasSession: opts.hasSession,
                });

                if (decision.markExisting) {
                    await OnboardingService.markExistingUserOnboarded(opts.tourKeys ?? []);
                } else if (decision.writePending) {
                    await AsyncStorage.setItem(PENDING_KEY, 'true');
                }

                setCachedIntroState(decision.state);
                return decision.state;
            } catch {
                // Never trap the user on storage errors.
                setCachedIntroState('done');
                return 'done';
            }
        })();

        return classifyPromise;
    },

    /**
     * Reads the current intro state without writing flags. Returns the in-memory
     * cache once `classifyInstall` or `complete` has run.
     */
    async getIntroState(): Promise<IntroState> {
        if (cachedIntroState !== null) return cachedIntroState;
        try {
            const pairs = await AsyncStorage.multiGet([ONBOARDING_KEY, PENDING_KEY, LEDGER_KEY]);
            const completed = pairs[0]?.[1] === 'true';
            const pending = pairs[1]?.[1] === 'true';
            const hasLedger = Boolean(pairs[2]?.[1]);
            if (completed) return 'done';
            if (pending) return 'pending';
            return hasLedger ? 'done' : 'pending';
        } catch {
            return 'done';
        }
    },

    subscribeIntro(cb: (state: IntroState) => void): () => void {
        introListeners.add(cb);
        return () => {
            introListeners.delete(cb);
        };
    },

    async complete(): Promise<void> {
        // Flip the in-memory cache immediately so refocused screens (like
        // Dashboard's spotlight tour) observe `'done'` right after `router.back()`.
        setCachedIntroState('done');
        classifyPromise = Promise.resolve('done');
        try {
            await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
            await AsyncStorage.removeItem(PENDING_KEY);
        } catch {}
    },

    /**
     * Marks an install that predates onboarding as already done. Upgrading
     * users get neither the intro nor the Getting Started checklist, since
     * they have been using the app for a while. Runs at most once — after the
     * flag is set this is a no-op, so restoring the checklist from Settings
     * sticks.
     */
    async markExistingUserOnboarded(tourKeys: string[] = []): Promise<void> {
        try {
            if ((await AsyncStorage.getItem(ONBOARDING_KEY)) === 'true') return;
            await AsyncStorage.multiSet([
                [ONBOARDING_KEY, 'true'],
                [CHECKLIST_KEY, 'true'],
                ...tourKeys.map((key) => [TOUR_KEY_PREFIX + key, 'true'] as [string, string]),
            ]);
            await AsyncStorage.removeItem(PENDING_KEY);
            setCachedIntroState('done');
            classifyPromise = Promise.resolve('done');
        } catch {}
    },

    /** Dev-only reset of onboarding state (Settings replay navigates directly with `replay=1`). */
    async reset(): Promise<void> {
        cachedIntroState = null;
        classifyPromise = null;
        try {
            await AsyncStorage.multiRemove([ONBOARDING_KEY, PENDING_KEY]);
        } catch {}
    },

    /**
     * A genuinely fresh install: the intro has never been finished AND there is
     * no local ledger yet. Upgrading users always have a ledger (or a session,
     * which `classifyInstall` checks) so they skip straight to the app.
     */
    async isFirstRun(): Promise<boolean> {
        try {
            if ((await AsyncStorage.getItem(ONBOARDING_KEY)) === 'true') return false;
            const ledger = await AsyncStorage.getItem(LEDGER_KEY);
            return !ledger;
        } catch {
            return false;
        }
    },

    /**
     * True while the fresh-install intro has not yet been completed, even if a
     * newly signed-in user already downloaded a cloud ledger on this device.
     */
    async isIntroPendingOrFirstRun(): Promise<boolean> {
        if (cachedIntroState === 'pending') return true;
        if (cachedIntroState === 'done') return false;
        if (await OnboardingService.isFirstRun()) return true;
        return (await OnboardingService.getIntroState()) === 'pending';
    },

    // ─── Getting Started checklist ────────────────────────────────────────────

    async isChecklistDismissed(): Promise<boolean> {
        try {
            return (await AsyncStorage.getItem(CHECKLIST_KEY)) === 'true';
        } catch {
            return false;
        }
    },

    async dismissChecklist(): Promise<void> {
        try {
            await AsyncStorage.setItem(CHECKLIST_KEY, 'true');
        } catch {}
    },

    async restoreChecklist(): Promise<void> {
        try {
            await AsyncStorage.removeItem(CHECKLIST_KEY);
        } catch {}
    },

    // ─── Guest entry & backup nudge (see utils/guestEntry.ts) ────────────────

    /** When the student first chose "Continue without an account", or null. */
    async getGuestEnteredAt(): Promise<number | null> {
        try {
            const raw = await AsyncStorage.getItem(GUEST_ENTRY_KEY);
            const at = raw ? Number(raw) : NaN;
            return Number.isFinite(at) ? at : null;
        } catch {
            return null;
        }
    },

    /** Keeps the first entry time, so "guest for a week" counts from day one. */
    async markGuestEntered(now: number = Date.now()): Promise<void> {
        try {
            if (!(await AsyncStorage.getItem(GUEST_ENTRY_KEY))) {
                await AsyncStorage.setItem(GUEST_ENTRY_KEY, String(now));
            }
        } catch {}
    },

    /** On logout: a signed-out student starts again at Welcome. */
    async clearGuestEntry(): Promise<void> {
        try {
            await AsyncStorage.multiRemove([GUEST_ENTRY_KEY, BACKUP_NUDGE_SNOOZE_KEY]);
        } catch {}
    },

    async getBackupNudgeSnoozedAt(): Promise<number | null> {
        try {
            const raw = await AsyncStorage.getItem(BACKUP_NUDGE_SNOOZE_KEY);
            const at = raw ? Number(raw) : NaN;
            return Number.isFinite(at) ? at : null;
        } catch {
            return null;
        }
    },

    async snoozeBackupNudge(now: number = Date.now()): Promise<void> {
        try {
            await AsyncStorage.setItem(BACKUP_NUDGE_SNOOZE_KEY, String(now));
        } catch {}
    },

    // ─── Guided tours ─────────────────────────────────────────────────────────

    /** True once a tour has been finished or skipped. */
    async hasSeenTour(key: string): Promise<boolean> {
        try {
            return (await AsyncStorage.getItem(TOUR_KEY_PREFIX + key)) === 'true';
        } catch {
            // Never re-run a tour we cannot track — repeating it would be worse.
            return true;
        }
    },

    async markTourSeen(key: string): Promise<void> {
        try {
            await AsyncStorage.setItem(TOUR_KEY_PREFIX + key, 'true');
        } catch {}
    },

    /** Lets the user replay every tour from Settings. */
    async resetTours(keys: string[]): Promise<void> {
        try {
            await AsyncStorage.multiRemove(keys.map((key) => TOUR_KEY_PREFIX + key));
        } catch {}
    },

    // ─── Notification opt-in ──────────────────────────────────────────────────

    async getNotificationChoice(): Promise<NotificationChoice> {
        try {
            return (await AsyncStorage.getItem(NOTIF_CHOICE_KEY)) as NotificationChoice;
        } catch {
            return null;
        }
    },

    async setNotificationChoice(choice: Exclude<NotificationChoice, null>): Promise<void> {
        try {
            await AsyncStorage.setItem(NOTIF_CHOICE_KEY, choice);
        } catch {}
    },
};
