// Per-caller daily limit shared by every AI edge function.
// The SQL side (tables, atomic consume/refund) is in
// supabase/migrations/20261217000000_ai_daily_quota.sql.
import { createClient } from 'jsr:@supabase/supabase-js@2';

/**
 * Requests per day. The Gemini free tier gives the whole project roughly 500
 * requests/day on the primary model (more across the fallback chain), shared
 * by every student, so these are sized to keep one caller from spending it.
 */
export const AI_DAILY_LIMITS = {
  signedIn: 10,
  pro: 40,
  /** Per guest install. */
  guest: 5,
  /** All guests together, including old app versions that send no install id. */
  guestPool: 150,
} as const;

export const AI_QUOTA_HEADERS = 'authorization, x-client-info, apikey, content-type, x-install-id';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Bucket = { identity: string; limit: number };
type Caller = { kind: 'user' | 'guest'; buckets: Bucket[] };

const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

async function resolveCaller(req: Request, db: ReturnType<typeof admin>): Promise<Caller> {
  // A signed-in student's request carries their access token; a guest's carries
  // the public anon key, which getUser rejects.
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (token) {
    const { data } = await db.auth.getUser(token);
    const uid = data?.user?.id;
    if (uid) {
      const { data: profile } = await db.from('profiles').select('is_premium').eq('id', uid).maybeSingle();
      const limit = profile?.is_premium ? AI_DAILY_LIMITS.pro : AI_DAILY_LIMITS.signedIn;
      return { kind: 'user', buckets: [{ identity: `user:${uid}`, limit }] };
    }
  }
  const installId = (req.headers.get('x-install-id') || '').trim();
  const pool: Bucket = { identity: 'pool:guest', limit: AI_DAILY_LIMITS.guestPool };
  return UUID_RE.test(installId)
    ? { kind: 'guest', buckets: [{ identity: `install:${installId.toLowerCase()}`, limit: AI_DAILY_LIMITS.guest }, pool] }
    : { kind: 'guest', buckets: [pool] };
}

export type QuotaResult =
  | { ok: true; refund: () => Promise<void> }
  | { ok: false; response: Response };

/**
 * Takes one AI request from the caller's daily allowance. Call before the model
 * request; call `refund()` if the model call fails so it does not count.
 *
 * Fails open: if the quota store itself errors (database paused or
 * unreachable), the request goes through and the error is logged. Scanning
 * must never break because the bookkeeping did.
 */
export async function takeAiQuota(req: Request, fn: string, corsHeaders: Record<string, string>): Promise<QuotaResult> {
  const noop = async () => {};
  try {
    const db = admin();
    const caller = await resolveCaller(req, db);
    const { data, error } = await db.rpc('consume_ai_quota', { p_buckets: caller.buckets });
    if (error) throw error;

    if (data?.allowed) {
      const identities = caller.buckets.map((b) => b.identity);
      return {
        ok: true,
        refund: async () => {
          const { error: refundError } = await db.rpc('refund_ai_quota', { p_identities: identities });
          if (refundError) console.error(`[${fn}] quota refund failed:`, refundError.message);
        },
      };
    }

    const pooled = data?.blocked === 'pool:guest';
    const message = pooled
      ? 'AI scanning is busy for guests today. Sign in to keep going, or try again tomorrow.'
      : caller.kind === 'guest'
        ? `You've used today's ${data?.limit} free AI requests. Sign in for more, or try again tomorrow.`
        : `You've used today's ${data?.limit} AI requests. They reset at midnight.`;
    console.log(`[${fn}] daily limit reached for ${data?.blocked}`);
    return {
      ok: false,
      response: new Response(
        JSON.stringify({ error: message, code: 'daily_limit', limit: data?.limit ?? null, signedIn: caller.kind === 'user' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      ),
    };
  } catch (err) {
    console.error(`[${fn}] quota check failed, allowing request:`, err instanceof Error ? err.message : String(err));
    return { ok: true, refund: noop };
  }
}
