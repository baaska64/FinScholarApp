# FinScholar Session Handoff (2026-12-18)

Pickup note & runbook for the next session. Everything below is committed on branch **`v1.1.0-overhaul`** (zero AI attribution), verified (`npx tsc --noEmit` clean, **862 tests** passing), documented in [APP_CONTEXT.md](../APP_CONTEXT.md), and AST-indexed in `graphify-out/graph.json`. Supabase changes are **live** on project `rkoeciiwqolgcjduhdqz`. Git: the branch tracks `origin/v1.1.0-overhaul` but is **5 commits ahead** of it (7 ahead of `main`) — push before opening the PR.

---

## ✅ Done 2026-12-18 (browser session with the user)

- **§0.1 webhook locked.** RevenueCat Authorization header + Supabase secret `REVENUECAT_WEBHOOK_AUTH` set (user pasted both; the value exists only in those two places). Verified: RevenueCat *Send test event* → 200, unauthenticated `curl -X POST …/functions/v1/revenuecat` → 401.
- **§0.2 privacy policy self-hosted** on GitHub Pages instead of FreePrivacyPolicy: repo `baaska64/finscholar-site` (public, local clone `E:\FinScholar-site`, plain HTML, `.nojekyll`). Pages: `https://baaska64.github.io/finscholar-site/` → `privacy/` (full policy incl. AI/Gemini, RevenueCat, install id, Data Privacy Act rights) and `delete-account/` (email request flow, what is deleted/kept). Edit + `git push` to update; live in ~1 min. Paywall link in `components/PremiumPaywallModal.tsx` swapped; Play **Privacy policy URL** swapped.
- **§0.3 Data safety submitted** (with privacy URL + trader status, in review on 2026-12-18): account creation = username/password + **OAuth**; delete-account URL = the new page; collected: Email, **Purchase history**, Photos, Other UGC, **Device or other IDs** (install id; app functionality + fraud prevention); shared: Photos + Other UGC (Gemini); all new types not ephemeral, optional. Watch for a Play policy email.
- **§0.4 skipped:** "Prevent use of leaked passwords" is Pro-plan only. Free alternative if wanted: raise minimum password length 6 → 8 (Auth → Email).
- **Rule kept:** Claude never types secrets; it generates them into the scratchpad and the user pastes. Supabase MCP has no secrets tool.

## ▶ Next session

**State at end of 2026-12-18:** PR [#4](https://github.com/baaska64/FinScholarApp/pull/4) open (`v1.1.0-overhaul` → `main`, pushed). Build **1.1.0 (versionCode 26)** is on Play **production as a draft** with release notes; also live on **alpha** and **internal** (promoted so no track serves the old READ_MEDIA bundle). New store listing (title, texts, 8 screenshots, feature graphic) committed. One batch in Publishing overview: App content (privacy URL, Data safety, trader status) + alpha 1.1.0 + listing — in quick checks / review.

**Play photo-policy fix (2026-12-18):** Play blocked the App content submission over `READ_MEDIA_IMAGES/VIDEO`. `app.json` now has `android.blockedPermissions` (all `READ_MEDIA_*` + unused `RECORD_AUDIO`), `expo-media-library` plugin `granularPermissions: []`, and `ExportSheet` skips the permission prompt on Android 13+. Production still serves build 24 (old permissions) until the user rolls out 26 — if Play keeps flagging after review, that is why.

**New script command:** `node scripts/play-store-sync.mjs promote --track <alpha|internal> --version-code <n> [--commit]` puts an uploaded bundle on a testing track.

**User-only steps:**
1. **Roll out** production 1.1.0 (26) in Play Console, ideally after the batch above is approved.
2. If Publishing overview shows the batch not sent, click **Submit**.
3. **Merge PR #4.**
4. Sign in to a real account on RMX1971 → Claude runs the §0.5 logout check over ADB and checks the poster save on Android 13+ (native change, untested on device).

**Claude after rollout:** bump `app_versions.latest_version` → `"1.1.0"`; optionally delete GCP key `18252c69…` (ask); alpha can stay on 1.1.0.

---

## 0. User to-dos (now done together in the browser — see above)

1. **Lock the RevenueCat webhook (security — do first).** Until this is done, anyone who knows the webhook URL can POST a fake `INITIAL_PURCHASE` and give any user id Premium. The fix is deployed (`revenuecat` v3) and switches on by itself once the secret exists.
   - Pick one long random string.
   - **RevenueCat:** Project settings → Integrations → **Webhooks** → **Authorization header** = that string. Do this first; it's harmless while the secret is unset.
   - **Supabase:** Dashboard → Edge Functions → **Secrets** → add `REVENUECAT_WEBHOOK_AUTH` = the same string. Enforcement starts here.
2. **Hosted Privacy Policy** (the paywall links `https://www.freeprivacypolicy.com/live/19538461-5bec-44dd-b1fc-a7eda546e0fd`). FreePrivacyPolicy's edit flow could not be confirmed from docs; typical flow: sign in at freeprivacypolicy.com with the account that made it → your policies → open this one → edit/update → add an **"AI features"** section → save/republish → reload the live link to confirm. Text to paste:
   > When you use an AI feature (schedule, syllabus or calendar scanning, or AI flashcards), the photo or text you submit is sent to Google's Gemini API to be processed. Google may use this content to improve its services. Only the content you choose to submit is sent; your grades, schedule and account details are not. To keep the service available to everyone, AI features have a daily request limit, counted by account or, for guests, by a random per-install identifier.

   If there is no edit option (some free generators only regenerate): ask the next session to write a full policy for self-hosting, then swap the link in `components/PremiumPaywallModal.tsx` and the Play listing.
3. **Play Console → Data safety.** [Play Console](https://play.google.com/console) → FinScholar → **Policy and programs → App content → Data safety → Manage** ([Google's guide](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)):
   - "Does your app collect or share any of the required user data types?" → **Yes** (keep existing answers, e.g. email for accounts).
   - Add **Photos and videos → Photos** and **App activity → Other user-generated content**.
   - For each → **Start**: Collected **yes** · Shared **yes** (Google may use it for its own products, so it is a third party here — don't tick only "Collected") · Processed ephemerally **No** · **Optional** · Purpose **App functionality**.
   - **Save** → **Submit** (drafts can be saved).
4. *(Optional)* Supabase → Authentication → Sign In / Providers → Email → **Prevent use of leaked passwords** (may need a paid plan).
5. *(Worth one real check)* The random-logout fix is not device-verified with a real account: sign in, wait > 1 h (or use airplane mode), fully close and reopen the app → expect Home, not Welcome.

---

## 1. Completed 2026-12-17 (this session) — commits `3a00670`, `d5f1d63`, `4ac0d50`, `a7cf451` + the early-bird/handoff commit

**Device QA (ship checklist step 1) — done on RMX1971**
- **Fresh install:** found & fixed a ship bug — the intro was presented *over Welcome* because `unstable_settings.initialRouteName: '(tabs)'` mounts the tabs beneath Welcome; `useIntroGate` now waits for the `(tabs)` route to be **focused** (`shouldPresentIntro({…, tabsFocused})`, test `O4.6b`). Verified `Splash → Welcome → Guest → Onboarding (5 steps) → Dashboard → Spotlight 1/7`.
- **Dark mode:** Onboarding, Calendar (empty + populated), Welcome, Home, Settings all clean. `components/CustomAlert.tsx` moved off hardcoded Tailwind slate onto `getTheme` tokens.
- **On-model Fin everywhere:** every legacy sticker swapped to `components/ui/FinPose.tsx`; old PNGs archived to `E:\FinScholar-archive\legacy-fin-stickers\`.
- Noted, not changed: dark `primary` `#818cf8` with white bold labels is ~3:1 (AA large/bold only).

**Launch & auth**
- **Random logouts fixed:** not server-side (auth logs clean); `app/index.tsx`'s 3 s timer beat auth-js's pre-`INITIAL_SESSION` network refresh (up to 30 s on weak data). Launch now decides from the stored session locally (`readStoredAuthSession` + `hasStoredSession`).
- **Returning guests skip Welcome** (first launch still shows it): `@guest_entry_v1` set by Welcome's and Login's guest buttons, cleared on logout. Guests get a snoozable Home **"Back up your semester"** banner at 3+ subjects / 5+ tasks / a week with a subject (`utils/guestEntry.ts`, tests `GU1–GU4`).

**Store release (step 2) — done, user approved the images**
- Release notes rewritten (`store-metadata/en-US/changelogs/default.txt`, 394/500, guarded by test `2.4`) and `constants/changelog.ts` 1.1.0 entry (December 2026).
- 8 screenshots (`store-metadata/en-US/images/phoneScreenshots/01–08.png`) + feature graphic (`featureGraphic/featureGraphic.png`); Play dry-run `[DRY-RUN OK]`, nothing published.
- **Grades fix found while capturing:** `Calculator.calculatePeriod` ignored `settings.ungradedScores` (a 1.43 subject showed a red 3.29 Finals); now takes `ungraded` and routes non-zero modes through `calculateSubject` (tests `GE5.7–5.8`).

**AI daily limit & privacy — live**
- Migration `ai_daily_quota` (+ `ai_usage_day_search_path`); `parse-calendar` v8, `parse-schedule` v32, `parse-syllabus` v25 call `takeAiQuota` from `supabase/functions/_shared/aiQuota.ts`. Limits per Manila day: signed-in **10**, Pro **40**, guest **5**/install, all guests **150**. Atomic, refunded on failure, fails open, HTTP 429 `{code:'daily_limit'}` never retried by the client. `verify_jwt` stays **false** on these functions.
- App sends `x-install-id` (`services/installId.ts`, `utils/aiQuota.ts`, tests `AQ1–AQ2`).
- `components/ui/AiPrivacyNote.tsx` on all three AI screens + AI paragraph in `app/terms.tsx` §3.
- Usage check: `select identity, count from ai_usage where day = ai_usage_day() order by count desc;`
- Free-tier capacity (Dec 2026): ~15 RPM / ~500 RPD on `gemini-3.1-flash-lite` per project (forum-reported; confirm in AI Studio). Paid ≈ $0.004 per flashcard deck.

**Early Bird = first 150 users — live** (migration `early_bird_150`)
- New `profiles.early_bird` (lifetime grant, separate from paid `is_premium`); 9 existing users backfilled → **141 spots left**.
- `early_bird_try_grant` (advisory lock, cap 150) used by the signup trigger `handle_new_user` and `claim_early_bird()` (signed-in only now; anon revoked); `early_bird_spots_left()` feeds the paywall ("N spots left"). Old client check read "50 oldest profiles" through RLS and showed the offer to everyone.
- `revenuecat` v3: never revokes an early bird on EXPIRATION/BILLING_ISSUE; optional shared-secret auth (see §0.1).
- Tested on live data inside rolled-back `DO` blocks (claim, idempotent re-claim, signup trigger → profile + grant).
- Remaining advisor notes: `claim_early_bird` / `early_bird_spots_left` callable by signed-in users (intended); `rls_auto_enable` (Supabase helper, harmless as RPC); leaked-password protection (§0.4).

**Designed, not built:** AI flashcard maker — [docs/AI_FLASHCARDS.md](./AI_FLASHCARDS.md).

**Phone state:** RMX1971 is back on the user's own guest ledger (restored byte-for-byte from `E:\FinScholar-archive\rmx1971-backup-2026-12-17b\`), Light theme. Backups of earlier states: `…-2026-12-17\`.

---

## 2. Earlier work (still true)

- **UI overhaul (all 6 tabs + entry flow):** Brand Azure (`getBrand`) + graphite dark (`getTheme`) + Tactile Bento; Calendar week ribbon + Coming up; Tasks scoreboard + FocusBar; Settings rework; Schedule Today/Week/Attendance/Poster; keyboard-aware sheets; Duolingo-style onboarding with on-model Fin poses.
- **Play automation:** service account `play-automation@gen-lang-client-0689315991.iam.gserviceaccount.com` (Release + Testing + Store Presence on FinScholar only); local key `google-play-key.json` (gitignored, active key `513d8d5d0728`). `eas.json`: `production` → track production, `releaseStatus: draft`; `internal` → completed. CLI `scripts/play-store-sync.mjs`: `npm run play:verify` (read-only), `npm run play:sync` (dry run), `sync --images --commit`, `release-notes --track production --commit`.
- **Compliance:** R8 minify on with keep rules for the widget packages; `enableShrinkResourcesInReleaseBuilds` deliberately omitted.
- **Supabase:** project `rkoeciiwqolgcjduhdqz` (free tier pauses after ~7 days idle). AI functions use the Gemini 3.x fallback chain `3.1-flash-lite → 3.5-flash-lite → 3.6-flash → 3.5-flash → flash-latest`, 18 s per model.

---

## 3. Reusable workflows

- **Git:** commit as `baaska64 <lawrencealexander0623@gmail.com>`; never add `Co-Authored-By` or AI trailers (`.claude/settings.json` attribution is empty).
- **Verification gate:** `npx tsc --noEmit`, `npm test`, update `APP_CONTEXT.md` on architectural changes, `graphify update .` before committing.
- **Phone (RMX1971, Wireless ADB):** `npm run dev:phone` connects via mDNS, forwards 8081, opens scrcpy, starts Metro, launches the dev client. In Git Bash prefix adb with `MSYS_NO_PATHCONV=1` (otherwise `/sdcard/...` is mangled). Screenshots: `adb shell screencap -p /sdcard/tmp.png && adb pull …`. Find tap targets with `adb shell uiautomator dump` (fails while animations run — screenshot instead).
- **Fresh install / data swaps on ColorOS:** `pm clear` and SystemUI demo mode are blocked. Back up `adb exec-out run-as com.lalex.finscholar cat databases/RKStorage > <file>` (AsyncStorage SQLite; inspect/edit with Python `sqlite3`, table `catalystLocalStorage`). Wipe: `adb shell am force-stop com.lalex.finscholar` then `adb shell "run-as com.lalex.finscholar sh -c 'rm -rf databases/* shared_prefs/* files/* no_backup/* cache/* app_webview app_textures app_*split_bundles'"`. Restore: `adb push <file> /data/local/tmp/x` + `run-as … cp /data/local/tmp/x databases/RKStorage`. Relaunch: `adb shell am start -a android.intent.action.VIEW -d 'finscholarapp://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081' com.lalex.finscholar`.
- **Store screenshots:** `scripts/store-assets/make_sample.py <base RKStorage> <out>` (clean 1.0-GWA sample semester), capture, then `compose.py <shots> <repo>/node_modules/@expo-google-fonts/nunito <out>` and `feature.py <repo> <out.png>`. Always back up and restore the phone's RKStorage.
- **Supabase changes:** migrations go in `supabase/migrations/` *and* are applied with `supabase_mcp` `apply_migration`; edge functions deploy with `deploy_edge_function` using repo paths (`supabase/functions/<fn>/index.ts` + `supabase/functions/_shared/aiQuota.ts`), keeping each function's existing `verify_jwt`. Check the live version matches git first (`get_edge_function`). Test SQL against live data inside a `DO` block that ends in `RAISE EXCEPTION 'TEST_RESULT …'` so everything rolls back. Smoke-test functions with `curl` using the anon key from `.env` (never print it). Run `get_advisors` (security) after schema changes.
- **Edge type-check:** copy functions to a scratch dir with `deno.json` `{"nodeModulesDir":"auto"}` and run `npx deno check …` (the repo has no Supabase CLI; Deno is installed).
- **Neon (Gemini 4 Neon via Antigravity `delegate_task`):** low remaining quota — use only for short, diff-only reviews.
- **Fin assets (Nano Banana 3):** 2D cel-shaded on-model with `fin-hero-2d.png`; generate on `#00FF00`, chroma-key + 3px despill via `sharp`, check on `#2470e0` and `#0b0e14`.

---

## 4. Next steps (v1.1.0 ship checklist)

1. ~~Device QA~~ ✅ · ~~Release notes & store graphics~~ ✅
2. ~~User to-dos §0.1–0.4~~ ✅ (2026-12-18). Left: **§0.5 logout check** on RMX1971 with a real account.
3. **Merge `v1.1.0-overhaul` → `main`:** push the branch (5 commits ahead of origin) and open a PR (confirm with the user before pushing).
4. **Build & stage (needs explicit user "go"):** `eas build -p android --profile production --auto-submit` (draft on Play), then `node scripts/play-store-sync.mjs sync --images --commit` and `node scripts/play-store-sync.mjs release-notes --track production --commit`; user clicks **Roll out**.
5. **After publish:** bump Supabase `app_versions.latest_version` `"1.0.7"` → `"1.1.0"`; Play Console: trader status was submitted 2026-12-18 (confirm it passed review), optionally pause the old `alpha` track, optionally delete unused GCP key `18252c69d40c5ef9114bfda3296ae22d7201f9bb`.
6. **Optional / later:** build the AI flashcard maker (`docs/AI_FLASHCARDS.md`); eyeball the Fin states that need specific data (Grades empty panels, Study session ends, Academic Manager no-years, DayAgenda no-classes day); consider a separate daily bucket for flashcard generation if scans get crowded out.
7. **Freeze FinScholar** (bugfixes only) and start Project #2 from [docs/NEXT_PROJECT_IDEAS.md](./NEXT_PROJECT_IDEAS.md).
