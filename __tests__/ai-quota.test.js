import assert from 'node:assert';
import { makeInstallId, INSTALL_ID_RE, isDailyLimitPayload, DAILY_LIMIT_FALLBACK_MESSAGE } from '../utils/aiQuota.ts';
import { isTransientFailure } from '../utils/scannerErrors.ts';

export function runAiQuotaTests(describe, test) {
  describe('AI daily quota (client side)', () => {
    test('AQ1.1 Install ids are v4 UUIDs the edge function accepts', () => {
      for (let i = 0; i < 200; i++) {
        const id = makeInstallId();
        assert.match(id, INSTALL_ID_RE, id);
        assert.strictEqual(id[14], '4', 'version nibble');
        assert.ok('89ab'.includes(id[19]), 'variant nibble');
      }
    });

    test('AQ1.2 Install ids do not repeat', () => {
      const seen = new Set(Array.from({ length: 500 }, () => makeInstallId()));
      assert.strictEqual(seen.size, 500);
    });

    test('AQ1.3 A deterministic source gives a deterministic id', () => {
      const zero = () => 0;
      assert.strictEqual(makeInstallId(zero), '00000000-0000-4000-8000-000000000000');
    });

    test('AQ2.1 The daily-limit reply is recognised by its code, not its wording', () => {
      assert.strictEqual(isDailyLimitPayload({ code: 'daily_limit', error: 'anything' }), true);
      assert.strictEqual(isDailyLimitPayload({ error: "You've used today's 10 AI requests." }), false);
      assert.strictEqual(isDailyLimitPayload(null), false);
      assert.strictEqual(isDailyLimitPayload('daily_limit'), false);
    });

    test('AQ2.2 Daily-limit messages are never mistaken for a transient failure', () => {
      // These mirror supabase/functions/_shared/aiQuota.ts. If they matched the
      // transient pattern the scanner would retry a request that cannot succeed.
      for (const msg of [
        'AI scanning is busy for guests today. Sign in to keep going, or try again tomorrow.',
        "You've used today's 5 free AI requests. Sign in for more, or try again tomorrow.",
        "You've used today's 10 AI requests. They reset at midnight.",
        DAILY_LIMIT_FALLBACK_MESSAGE,
      ]) {
        assert.strictEqual(isTransientFailure(msg), false, msg);
      }
    });
  });
}
