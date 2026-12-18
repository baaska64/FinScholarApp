/**
 * Client half of the AI daily limit. The server half — who is counted, the
 * limits and the atomic counter — is supabase/functions/_shared/aiQuota.ts and
 * supabase/migrations/20261217000000_ai_daily_quota.sql.
 *
 * Guests are counted by a random per-install id. It is a quota bucket, not a
 * secret (every guest call also counts against a shared guest pool, so faking
 * ids gains nothing), so Math.random is enough — Hermes has no
 * crypto.getRandomValues without a polyfill.
 */

/** Must match UUID_RE in supabase/functions/_shared/aiQuota.ts. */
export const INSTALL_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DAILY_LIMIT_FALLBACK_MESSAGE = "You've reached today's limit for AI requests. It resets at midnight.";

export function makeInstallId(rand: () => number = Math.random): string {
    const hex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16));
    hex[12] = '4';
    hex[16] = '89ab'[Math.floor(rand() * 4) % 4];
    const s = hex.join('');
    return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** The edge functions reply 429 `{ code: 'daily_limit', error }` when a caller is over. */
export function isDailyLimitPayload(payload: unknown): boolean {
    return typeof payload === 'object' && payload !== null && (payload as any).code === 'daily_limit';
}
