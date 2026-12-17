# Next Project Ideas (Portfolio + Real Users)

Goal: build a focused, high-craft project with a tight 2–3 week MVP, a realistic built-in distribution channel for getting real active users (200–2,000+), and a strong software engineering story for interviews.

---

## 1. OrgPass — QR Ticketing & Offline Door Check-In for Student Orgs

### One-Line Pitch
Student orgs spin up an event registration link, attendees upload their GCash/Maya receipt (OCR extracts the reference number automatically) to receive a signed QR pass, and officers scan attendees in at the door — even on dead campus Wi-Fi.

### Why It Gets Real Users Fast
- **Batch distribution:** One conversation with one org officer or student council friend brings **200–500 real attendees in a single afternoon** (instead of begging strangers one-by-one on social media).
- **Zero install friction for attendees:** Registration and QR ticket delivery happen in a lightweight web link; only the 3–5 door officers need the mobile scanner app.
- **Year-round usage:** Campus seminars, assemblies, and org events happen every month.

### Architecture & Tech Stack
- **Attendee & Officer Dashboard (Web):** Next.js / Vite + Supabase Auth/Postgres/Storage.
- **Door Scanner App (Mobile):** React Native / Expo (reuses camera/QR + offline-first local SQLite/AsyncStorage queue + Supabase sync).
- **GCash Receipt Helper:** On-device OCR / lightweight Edge Function parser to extract reference number, amount, and timestamp from uploaded screenshots (flags duplicate reference numbers automatically).
- **Signed QR Passes:** Compact HMAC/JWT payload (`event_id`, `ticket_id`, `sig`) so scanners validate authenticity completely offline without hitting the network.

### Core MVP Scope (2–3 Weeks — No Feature Bloat)
1. Create an event (title, date, capacity, optional GCash payment toggle).
2. Public registration link → issues unique signed QR pass (downloadable image / email).
3. Payment screenshot review queue with auto-extracted GCash reference # + duplicate ref warning.
4. Officer scanner app: download event manifest before doors open → scan QR offline → instant green/red feedback (valid / already scanned / wrong event) → background sync + live Realtime headcount when online.
5. One-click CSV attendance export for org liquidation / OSA reports.

### Resume / Interview Hook
> *"Built an event ticketing and multi-device offline check-in platform used by X student orgs (Y,000+ passes scanned): cryptographic offline QR validation, idempotent conflict reconciliation across concurrent scanners, Supabase Realtime headcounts, and automated GCash reference-number OCR."*

---

## 2. CIT-U WITS Smart Enlistment Planner (Conflict-Free Schedule Solver)

### One-Line Pitch
A fast, native-feeling web planner for CIT-U Wildcats that connects to WITS via a zero-password-storage stateless Cloudflare Worker relay (building on the `wildcats-tunnel` pattern, open-sourced on GitHub), caches course offerings, and lets students instantly browse **100% conflict-free visual timetables** ranked by preferences (no 7:30 AMs, free day, minimal gaps).

### Why Dedicated Software Beats Asking ChatGPT (and Beats Plain Mirrors)
- **Zero hallucinations:** Six subjects with 6–8 sections each = 50,000+ combinations plus paired lecture/lab constraints. Raw LLMs routinely output hidden Wednesday overlaps or drop lab sections; a backtracking constraint solver guarantees **100% valid schedules in < 5ms**.
- **Real-time crisis mode during enrollment:** When `CS 101 - A` hits 0 slots at 8:01 AM, one checkbox crosses it out (or locks a preferred professor) and immediately re-ranks Plan B / Plan C visually — no re-prompting while backup slots vanish.
- **10× beyond `wildcats-tunnel`:** `wildcats-tunnel.wits-relay.workers.dev` proved CIT-U students love fast WITS companions and that WITS login has no CAPTCHA/SSO — but it only mirrors WITS's manual UI. Adding an actual visual conflict-free solver + live slot filtering is a real superpower.

### Why It Gets Real Users Fast
- **No pitching needed:** Post one clean link on CIT-U freedom walls, CCS/IT GCs, and student subreddits right before enrollment week.
- **Zero install friction:** Runs straight in mobile & desktop browsers; shareable schedule screenshots/links spread organically through friend groups trying to match classes together.

### Architecture & Tech Stack
- **Client-First Web App:** React / Vite or Next.js + TypeScript (zero server compute during enrollment spikes because the solver runs locally in the browser).
- **Stateless Relay + Shared Offerings Cache (Cloudflare Worker, Open-Source):**
  - Forwards login POST directly to `student.cituwits.com` over HTTPS without storing or logging passwords; keeps only the short-lived session cookie encrypted in an `HttpOnly` browser cookie.
  - Caches shared course offerings (sections, times, rooms, slot counts) for 2–3 minutes so one fetch serves hundreds of students in `< 30ms` while *reducing* load on WITS.
  - **Strict guardrail:** Read-only + planning only (no auto-enroll bots or aggressive polling) to stay safe with school IT; open-source repo + clear "zero password storage" explainer to earn student trust.
- **Constraint Solver Engine (`utils/solver.ts`):** Bitmask time-slot representation + backtracking with MRV (minimum remaining values) ordering + branch-and-bound pruning + weighted preference scoring (earliest start, latest end, total gap minutes, free days).

### Core MVP Scope (1–2 Weeks)
1. Stateless WITS login relay (plus offline/manual fallback mode if WITS is down off-season).
2. Auto-loaded eligible subjects + shared cached section offerings with per-section **Lock** (must include) and **Exclude** (full/avoid) toggles.
3. Preference sliders/toggles (No 7:30 AMs, Free day preference, Minimize gaps, Max classes/day).
4. Instant visual weekly timetable grid paging through top-ranked valid schedules (`Option 1 of N`, score breakdown tags).
5. Save Plan A / Plan B / Plan C locally + one-click **Copy Section Codes** & **Export Schedule PNG**.

### Off-Season Build Strategy (Build 90% Before Enrollment Opens)
Isolate WITS's enrollment payload behind a single thin interface (`WitsOfferingsAdapter → OfferingSection[]`):
- **Build & verify now (while enrollment is closed):**
  1. Stateless Cloudflare Worker login relay against live `student.cituwits.com` (using existing accessible pages like current schedule/prospectus).
  2. Inspect the logged-in WITS frontend bundle in DevTools to preview the expected enrollment endpoint/schema ahead of time.
  3. Build and unit-test the full bitmask backtracking solver, preference scorer, interactive visual timetable UI, and a realistic **CIT-U Demo/Sandbox mode** (so classmates can test UX weeks early).
- **Enrollment Day 1 (~30-minute plug-in):** Capture one live enrollment response from your own WITS session, drop it into a fixture test, wire up the ~40-line `parseWitsOfferings(raw) → OfferingSection[]` mapper, and deploy. Keep a fallback paste-table mode so students are never blocked if WITS tweaks a column mid-week.

### Resume / Interview Hook
> *"Built a browser-side course enlistment solver and stateless edge relay used by X university students to generate Y,000+ conflict-free schedules during enrollment week: bitmask interval conflict detection, backtracking with MRV pruning, multi-objective preference ranking, and cached portal ingestion."*

---

## FinScholar Wrap-Up & Global Distribution Strategy (Before Next Project)

### Distribution Angle: English-First Emerging Markets & Global Android Communities
Instead of competing head-to-head only in PH against established local student apps:
- **Target English-speaking Android-heavy student communities first (zero translation cost):** India (`r/Btechtards`, `r/Indian_Academia`), Malaysia (`r/malaysiauni`), Nigeria/Kenya/South Africa student communities, plus global `r/AndroidApps`, `r/GetStudying`, `r/college`.
- **Lead with FinScholar's strongest global differentiators:** 100% offline-first (no login required, great on slow campus data), 5 native Android home-screen widgets, FSRS-6 Anki flashcards with image occlusion, free on-device timetable scanner, and multi-scale grading (`1.0`, `4.0`, `5.0`, `%`).
- **Defer full multi-language i18n until after traction:** Retrofitting i18n across 8 large screens + modals + Latin-1 Nunito Android widgets takes 1–2 weeks of tedious string extraction. Ship global English first (optionally adapt "GWA" → "GPA" when not on `1_IS_BEST`), check Play Console country installs, and only localize into top organic countries later.

### 1-Weekend Wrap-Up Checklist
- [ ] Smoke-test Auth, Cloud Sync, and AI Schedule Scanner on Android now that Supabase (`rkoeciiwqolgcjduhdqz`) is restored.
- [ ] Optional quick polish: adapt "GWA" label to "GPA" / "Avg" for non-PH grading scales so global users feel right at home.
- [ ] Bump `app_versions.latest_version` in Supabase to match the release version (`1.1.0`) when publishing.
- [ ] Capture fresh Play Store screenshots (new Onboarding Slide 1, mascot-free Dashboard, Grades, Schedule, Study, and Home Widgets) in Light/Dark.
- [ ] Refresh Google Play Store title, short/full description (global positioning), release notes, and push the updated AAB.
- [ ] **Feature freeze:** bugfixes/crash fixes only — then start Project #2 fresh.
