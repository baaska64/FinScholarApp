# FinScholar Session Handoff (2026-12-17)

Complete pickup note & workflow runbook for the next session. Everything below is implemented, committed cleanly to git (zero AI commit attribution), verified (`npx tsc --noEmit` clean, **840 tests** passing), documented in [APP_CONTEXT.md](../APP_CONTEXT.md), and AST-indexed in `graphify-out/graph.json`.

---

## 1. Completed & Verified

### A. Full UI & Navigation Overhaul (All 6 Tabs + Brand Entry Flow)
Every main tab and entry screen is now aligned on FinScholar's Brand Azure (`getBrand`) + Neutral-Graphite Dark Mode (`getTheme`) + Tactile Bento language:

- **Entry Flow & Post-Login Onboarding Gate:**
  - [components/AnimatedSplash.tsx](../components/AnimatedSplash.tsx) & [app/_layout.tsx](../app/_layout.tsx): Seamless `#3991f6` → `#1c5ed0` Brand Azure morph, `fontsReady`-gated Nunito wordmark, `1050ms` floor.
  - [app/welcome.tsx](../app/welcome.tsx) & [app/login.tsx](../app/login.tsx): Curved Brand Azure hero + one-tap Google Sign-In ([components/auth/useGoogleSignIn.ts](../components/auth/useGoogleSignIn.ts), [GoogleIcon.tsx](../components/auth/GoogleIcon.tsx)) + offline guest entry + Tactile Bento email Sign In/Sign Up.
  - **Post-Login Gate ([app/index.tsx](../app/index.tsx), [app/(tabs)/_layout.tsx](../app/(tabs)/_layout.tsx), [services/OnboardingService.ts](../services/OnboardingService.ts), [utils/onboardingProgress.ts](../utils/onboardingProgress.ts), [components/spotlight/useScreenTour.ts](../components/spotlight/useScreenTour.ts)):** Fresh installs now route `Splash → Welcome/Login → /(tabs)` first, and `useIntroGate()` presents `/onboarding` (`fullScreenModal`) only once inside the app. `@onboarding_pending_v1` is classified once at boot so signing in (and downloading a cloud ledger) or relaunching mid-intro preserves the pending state while upgrading users skip onboarding and tours. `useScreenTour` gates on `introState === 'done'` and re-arms on focus; Settings replay uses `replay=1` without resetting flags.
  - **Duolingo-Style Interactive Onboarding ([app/onboarding.tsx](../app/onboarding.tsx)):** Interactive flow (`hello → grading scale → quick term setup (only if none) → reminders → "What first?"` deep-linking to Schedule scan or Grades add-subject via `?action=`), backed by on-model Fin poses (`fin-hero-2d.png`, `fin-think.png`, `fin-point.png`, `fin-cheer.png`) and tests `O4.x–O6.x`. Verified on RMX1971 in light mode.
- **Calendar Tab Rework ([app/(tabs)/calendar.tsx](../app/(tabs)/calendar.tsx)):**
  - Option A ("week ribbon" band, ~27% height, rounded bottom) combined with Option B's swipeable **"Coming up"** cards.
  - Added [components/calendar/CalendarBand.tsx](../components/calendar/CalendarBand.tsx), [components/calendar/ComingUp.tsx](../components/calendar/ComingUp.tsx), and `comingUpItems` / `getCalendarFocus` / `describeDaysAway` in [utils/calendarModel.ts](../utils/calendarModel.ts) (tests `CAL10.x`).
  - `MonthGrid` sits inside a rounded card; `AgendaList` scrolls inside the page scroll under the pinned Month/Agenda switch; removed `MonthStrip` and the floating `+` FAB (app-bar `+` opens Add Event / Scan Calendar / Term Dates action sheet). Verified on RMX1971 in light mode.
- **Tasks Tab Rework ([app/(tabs)/requirements.tsx](../app/(tabs)/requirements.tsx)):**
  - Option A ("scoreboard") with brand app bar + header `+` (FAB removed), [components/tasks/TaskScoreboard.tsx](../components/tasks/TaskScoreboard.tsx) (Overdue / Due today / This week + done-rate line), docked [components/tasks/FocusBar.tsx](../components/tasks/FocusBar.tsx) straddling the band edge, and pinned status chips/filters.
  - Fixed `FocusBar` mid-press see-through glitch by switching `TouchableOpacity` opacity fade to `AnimatedPressable` (`scaleTo={0.98}`, solid background). Verified on RMX1971 in dark mode.
- **Shared On-Model Fin Component ([components/ui/FinPose.tsx](../components/ui/FinPose.tsx)):**
  - Centralizes cropped on-model Fin poses (`wave`, `think`, `point`, `cheer`, `puzzled`, `rest`) backed by `fin-hero-2d.png`, `fin-think.png`, `fin-point.png`, `fin-cheer.png`, `fin-puzzled.png`, and `fin-rest.png`.
  - Wired into Onboarding, Tasks empty states, `FocusBar`, `FocusSheet`, and `TaskOverviewSheet`.
- **Keyboard Sheet Fixes ([components/ui/useKeyboardOpen.ts](../components/ui/useKeyboardOpen.ts), [components/ui/KeyboardSheet.tsx](../components/ui/KeyboardSheet.tsx), [components/ledger/SubjectSheet.tsx](../components/ledger/SubjectSheet.tsx)):**
  - Fixed shared `KeyboardSheet` staying lifted with tab bar showing after the keyboard closes on Android, and made Grades' "New subject" sheet keyboard-aware. Verified on RMX1971.
- **Settings / Profile Rework ([app/(tabs)/profile.tsx](../app/(tabs)/profile.tsx)):** Brand Azure `HeroBackdrop` band, straddling Cloud Backup / Sync Now card, domain-tinted Tactile Bento groups, and upgraded Priority Window & Widget Gallery modals.
- **Schedule Overhaul & Term Switcher:** Reworked `TermSwitcherSheet`, added no-term scanner guard, and rebuilt Schedule (Today/Week/Attendance/Poster export).

### B. Google Play Store Automation (Verified Live)
- **Dedicated Service Account:** `play-automation@gen-lang-client-0689315991.iam.gserviceaccount.com` in GCP project `FinApp` (`gen-lang-client-0689315991`), separate from RevenueCat's account. Scoped strictly to `FinScholar (com.lalex.finscholar)` in Play Console with Release + Testing Tracks + Store Presence permissions.
- **Local Key:** `google-play-key.json` in repo root (**gitignored** via `.gitignore`, never commit; active key ID `513d8d5d0728`).
- **EAS Submit ([eas.json](../eas.json)):**
  - `production`: `track: "production"`, `releaseStatus: "draft"` (staged safely before rollout)
  - `internal`: `track: "internal"`, `releaseStatus: "completed"`
- **Play Developer API v3 Sync CLI ([scripts/play-store-sync.mjs](../scripts/play-store-sync.mjs)):**
  - `npm run play:verify` — read-only live audit of listing, images, and tracks (verified OK).
  - `npm run play:sync` — dry-run validation (`edits.validate`, verified `[DRY-RUN OK]`).
  - `node scripts/play-store-sync.mjs sync --images --commit` — pushes copy + `store-metadata/en-US/images/{featureGraphic,phoneScreenshots}/`.
  - `node scripts/play-store-sync.mjs release-notes --track production --commit` — applies `store-metadata/en-US/changelogs/default.txt`.
- **Metadata Source ([store-metadata/en-US/](../store-metadata/en-US/)):** Global English `title.txt`, `short_description.txt`, `full_description.txt`, and `changelogs/default.txt`.

### C. Pre-Release Compliance & AI Backend (Verified Live on Supabase)
- **R8 / ProGuard ([app.json](../app.json)):** Enabled `android.enableMinifyInReleaseBuilds: true` with `extraProguardRules` keeping `com.reactnativeandroidwidget.**` and `com.lalex.finscholar.widget.**`. `enableShrinkResourcesInReleaseBuilds` stays omitted so AGP doesn't strip Metro `require()` PNGs.
- **Global Standing Labels ([utils/gradeTiers.ts](../utils/gradeTiers.ts)):** `getStandingLabel(system)` / `getStandingNoun(system)` wired across Dashboard, Grades, Onboarding, Getting Started, and Widgets.
- **Supabase Project:** `rkoeciiwqolgcjduhdqz` (`https://rkoeciiwqolgcjduhdqz.supabase.co`, `ACTIVE_HEALTHY`, official `supabase_mcp` connected; free tier pauses after ~7 days idle).
- **AI Edge Functions ([supabase/functions/](../supabase/functions/)) Deployed Live:** `parse-schedule` (v31), `parse-syllabus` (v24), `parse-calendar` (v7) using resilient Gemini 3.x fallback chain (`gemini-3.1-flash-lite` → `gemini-3.5-flash-lite` → `gemini-3.6-flash` → `gemini-3.5-flash` → `gemini-flash-latest`) with `thinkingConfig.thinkingLevel`, `temperature: 0`, and 18s per-model timeout. Shared client helper in [utils/aiImage.ts](../utils/aiImage.ts).

---

## 2. Reusable Workflows for Future Sessions

- **Git Hygiene:** `.claude/settings.json` now sets `"attribution": { "commit": "", "pr": "" }`. Never add `Co-Authored-By:` or AI author trailers to commits or PRs; commit as `baaska64 <lawrencealexander0623@gmail.com>`.
- **Nano Banana 3 (`image-generator` subagent) for Fin Assets:** Always keep Fin **2D cel-shaded** matching `assets/images/fin-hero-2d.png` (never 3D/semi-realistic). Generate on flat `#00FF00` background, flood-fill chroma-key from borders + 3px green despill via `sharp`, and visually inspect on Brand Azure (`#2470e0`) and dark graphite (`#0b0e14`).
- **Deploying AI Edge Functions:** Edit `supabase/functions/<name>/index.ts` and deploy via `supabase_mcp`'s `deploy_edge_function` (`project_id: "rkoeciiwqolgcjduhdqz"`).
- **Android Live Phone Testing:** Triggered on demand via `connect-phone` skill (`npm run dev:phone`). On Windows PowerShell 5.1, capture screenshots via `adb shell screencap -p /sdcard/tmp.png` + `adb pull` (never pipe `adb exec-out screencap -p > file.png`). Note: Fast Refresh preserves React state in `onboarding.tsx` — verify the active step before scripting taps.
- **Verification Gate:** Run `npx tsc --noEmit`, `npm test`, update `APP_CONTEXT.md` on architectural/UI shifts, and run `graphify update .` (AST-only, free) before committing.

---

## 3. Exact Next Steps (FinScholar v1.1.0 Ship Checklist)

Current release status: **almost ready to ship (`1.1.0`, EAS auto-increments `versionCode`)** — complete the items below in order:

1. **Final Device QA (Fresh Install + Dark Mode):**
   - ~~**Fresh-install end-to-end check**~~ **Done 2026-12-17 on RMX1971 — found and fixed a ship bug:** the intro was presented *over Welcome* before the student chose guest/login, because `initialRouteName: '(tabs)'` mounts the tabs beneath Welcome and `useIntroGate` fired on mount. The gate now waits for the `(tabs)` route to be focused (`app/(tabs)/_layout.tsx`, `shouldPresentIntro({ …, tabsFocused })`, test `O4.6b`). Re-verified: `Splash → Welcome (stays put) → Guest → Onboarding (hello → grading → term → reminders → start) → Dashboard → Spotlight 1/7`.
     - **How to simulate a fresh install on RMX1971:** ColorOS blocks `adb shell pm clear` (needs "Disable permission monitoring" in Developer options). Instead: `adb shell am force-stop com.lalex.finscholar`, then `adb shell "run-as com.lalex.finscholar sh -c 'rm -rf databases/* shared_prefs/* files/* no_backup/* cache/* app_webview app_textures app_*split_bundles'"`, relaunch with `adb shell am start -a android.intent.action.VIEW -d 'finscholarapp://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081' com.lalex.finscholar`. Back up first with `adb exec-out run-as com.lalex.finscholar cat databases/RKStorage > …` (AsyncStorage SQLite); restore by `adb push` to `/data/local/tmp` + `run-as … cp`. The pre-test guest ledger backup is at `E:\FinScholar-archive\rmx1971-backup-2026-12-17\` and has been restored to the phone.
     - Side effect of the same root cause, not changed: Android back on Welcome pops to the mounted `(tabs)` (entering as a guest without tapping the button). Harmless now that the intro waits for focus, but worth knowing.
   - ~~**Dark-mode check**~~ **Done 2026-12-17 on RMX1971:** every Onboarding step (replay), Calendar empty + populated (Coming up card, ribbon dot, month chip, Agenda row, Add Event sheet with keyboard), Welcome, Home and Settings all read cleanly in dark. One fix: `components/CustomAlert.tsx` (every confirm dialog) hardcoded Tailwind `slate-800/700/400` — the old blue-navy — and now uses `getTheme` tokens (`surfaceSecondary` card, `cardBorder` dividers, `text`/`textSecondary`/`primary`/`error`); light mode is visually unchanged.
   - ~~Returning guests land on Welcome every cold start~~ **Done 2026-12-17 (user chose the middle ground):** Welcome on first launch only; guest choice remembered (`@guest_entry_v1`, cleared on logout); a snoozable Home "Back up your semester" banner nudges guests once they have 3+ subjects / 5+ tasks / a week with a subject. Verified on RMX1971 (skip, banner, Back up → sign-up, Not now survives a cold restart).
   - **Fixed the long-standing "app randomly logs me out" bug (2026-12-17):** not a server revocation (auth logs/sessions clean) — `app/index.tsx`'s 3 s safety timer beat auth-js's pre-`INITIAL_SESSION` network token refresh (up to 30 s on weak data) and redirected signed-in users to Welcome. Launch now decides from the stored session locally (`hasStoredSession`). **Not device-verified with a real account** (no credentials on the test phone) — worth one check: sign in, wait >1 h (or airplane mode), cold-start, expect Home not Welcome.
   - **Noted, not changed:** dark `primary` `#818cf8` with white bold labels (Month/Agenda switch, Save event, Getting-started CTA) is ~3:1 — passes AA large/bold only.
   - ~~Swap legacy sticker Fin PNGs to [FinPose.tsx](../components/ui/FinPose.tsx)~~ **Done 2026-12-17** across Home, Grades (empty panels, paused-subjects state, subject outlook card, FinSights avatar), Schedule (empty week + DayAgenda), Study (first run, done-for-today, congrats, quiz, match) and Academic Manager. Verified on RMX1971 (light): Home caught-up card, Schedule empty week, Study first run. States needing specific data (Grades empty panels/outlook, Study session ends, Academic Manager no-years, DayAgenda no-classes day) are tsc/test-clean but not yet eyeballed — glance at them during the dark-mode pass. `happy`/`studying`/`studying_small`/`sleeping`/`confused`/`FinSights.png` were moved out of the repo to `E:\FinScholar-archive\legacy-fin-stickers\` (deleted from `assets/images/`).
2. ~~**Update Release Notes & Generate Play Store Graphics**~~ **Done 2026-12-17 — awaiting user approval of the images before upload:**
   - `store-metadata/en-US/changelogs/default.txt` rewritten for the whole 1.1.0 release (394/500 chars; test `2.4` now guards the 500 limit) and `constants/changelog.ts` 1.1.0 entry rewritten (December 2026, 6 items incl. the sign-out fix).
   - 8 composited `1080×1920` screenshots in `store-metadata/en-US/images/phoneScreenshots/01–08.png` (Home, Week, Grades, Subject, Tasks, Calendar, Study, Dark week) + `featureGraphic/featureGraphic.png` (1024×500). `node scripts/play-store-sync.mjs sync --images` dry-run → `[DRY-RUN OK]` (nothing committed to Play).
   - **Regenerating them (reusable workflow, `scripts/store-assets/`):** `make_sample.py <base RKStorage> <out>` builds a clean 1.0-GWA sample semester (6 subjects, timetable, attendance, tasks, events; `ungradedScores: 'ignore'`, backup nudge pre-snoozed, checklist dismissed) on top of a backed-up RKStorage; push it with `adb push` + `run-as cp` (see the fresh-install note above), capture with `adb shell screencap`, then `compose.py <shots dir> <repo>/node_modules/@expo-google-fonts/nunito <out dir>` and `feature.py <repo> <out.png>`. ColorOS blocks SystemUI demo mode, so `compose.py` repaints the status bar from the app row beneath it. Always back up `databases/RKStorage` first and restore after (done this session; phone is back on the user's guest ledger).
   - **Bug found while capturing, fixed:** `Calculator.calculatePeriod` ignored `settings.ungradedScores`, so period tabs disagreed with the subject grade (a 1.43 subject showed a red 3.29 Finals). It now takes `ungraded` (default `'zero'`, unchanged) and routes other modes through `calculateSubject`; `ActiveSubjectView` passes it. Tests `GE5.7–5.8`.
2b. **AI daily limit + privacy — done & deployed 2026-12-17:** migration `ai_daily_quota` (+ `ai_usage_day_search_path`) applied; `parse-calendar` v8, `parse-schedule` v32, `parse-syllabus` v25 deployed with `_shared/aiQuota.ts` (verify_jwt stays false). Smoke-tested live: guest call refunds on failure, 429 `daily_limit` at the guest limit, legacy (no header) counts only `pool:guest`, real syllabus parse 200 and stays counted; test rows removed. Limits: signed-in 10, Pro 40, guest 5/install, guest pool 150 per Manila day (`AI_DAILY_LIMITS`). Watch usage with `select identity, count from ai_usage where day = ai_usage_day() order by count desc;`.
   - **User to-do (cannot be done from here):** (1) paste the AI paragraph into the hosted Privacy Policy on freeprivacypolicy.com; (2) Play Console → App content → Data safety: declare *App activity / user-generated content (photos, text) shared with a third party (Google) for app functionality*, processed ephemerally, optional (only when the student uses an AI feature).
   - **Pre-existing security advisor warnings (not from this work, not changed):** `public.claim_early_bird()` and `public.handle_new_user()` are `SECURITY DEFINER` and executable by `anon`/`authenticated` via `/rest/v1/rpc/…`; leaked-password protection is off. Worth reviewing before launch.
   - AI flashcard maker: design sketch in `docs/AI_FLASHCARDS.md` (not built).
3. **Merge Branch to `main`:**
   - Open a PR from `v1.1.0-overhaul` (or merge cleanly into `main`) once steps 1–2 are committed.
4. **Build Production AAB & Push Store Listing (Requires Explicit User "Go"):**
   - Stage production AAB to Play Console as a **draft** (uses EAS build credits):
     ```bash
     eas build -p android --profile production --auto-submit
     ```
   - Sync updated store copy, screenshots, feature graphic, and release notes:
     ```bash
     node scripts/play-store-sync.mjs sync --images --commit
     node scripts/play-store-sync.mjs release-notes --track production --commit
     ```
   - User reviews the Play Console draft and manually clicks **Roll out**.
5. **Post-Publish & Manual Play Console Housekeeping:**
   - Once `v1.1.0` is live, bump Supabase `app_versions.latest_version` from `"1.0.7"` → `"1.1.0"` via `supabase_mcp`.
   - Manual Play Console tasks: submit **Declare your trader status** before Feb 2027, optionally pause superseded `alpha` track (`23 (1.0.7)`), and optionally delete unused GCP key `18252c69d40c5ef9114bfda3296ae22d7201f9bb` on `play-automation` (keep active `513d8d5d0728`).
6. **Freeze FinScholar** (bugfixes only) and start Project #2 from [docs/NEXT_PROJECT_IDEAS.md](./NEXT_PROJECT_IDEAS.md).
