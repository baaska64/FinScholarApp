/**
 * Release notes, newest first.
 *
 * The changelog used to be a JSX list inside the modal, which meant it silently
 * went stale — the app shipped 1.0.7 still telling people about flashcard
 * features from two releases earlier. Keeping it as data means updating it is a
 * one-place edit next to the version bump, and it lets the modal show history
 * rather than only the release the user happens to have landed on.
 *
 * `tint` is a key into `Tints` (constants/Theme.ts) so an entry is colour-coded
 * by the area of the app it touches, the same code the rest of the UI uses.
 */

import type { TintName } from './Theme';

export interface ChangelogItem {
  /** Ionicons name. */
  icon: string;
  tint: TintName;
  title: string;
  desc: string;
}

export interface ChangelogEntry {
  version: string;
  /** Shown next to the version. Keep it human: "September 2026". */
  date: string;
  /** One line answering "why should I care about this release?" */
  headline: string;
  items: ChangelogItem[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.1.0',
    date: 'December 2026',
    headline: 'FinScholar, rebuilt from the first screen to the home screen.',
    items: [
      {
        icon: 'time',
        tint: 'schedule',
        title: 'A schedule that knows what is next',
        desc: 'A Today agenda with now and next, a zoomable Week grid you can drag to edit, and a lock-screen timetable export.',
      },
      {
        icon: 'calendar',
        tint: 'tasks',
        title: 'New Calendar and Tasks',
        desc: 'A week ribbon with swipeable Coming up cards, and a Tasks scoreboard with a built-in focus timer.',
      },
      {
        icon: 'layers',
        tint: 'grades',
        title: 'Smarter flashcards',
        desc: 'FSRS-6 scheduling picks the best day to review each card, with cloze and image occlusion cards.',
      },
      {
        icon: 'albums',
        tint: 'attendance',
        title: 'Five home screen widgets',
        desc: 'Up Next, Today, Deadlines, Next Class and Semester Pulse, in your light or dark theme at any size.',
      },
      {
        icon: 'color-palette',
        tint: 'tools',
        title: 'Light, Dark or Auto, and a friendlier start',
        desc: 'A calmer dark mode, a theme switch in Settings, and a quick setup with Fin the first time you open the app.',
      },
      {
        icon: 'bug',
        tint: 'danger',
        title: 'Fixes',
        desc: 'No more surprise sign-outs when the app opens on a slow connection, and guests go straight in after the first launch.',
      },
    ],
  },
  {
    version: '1.0.7',
    date: 'August 2026',
    headline: 'Direct manipulation on the timetable.',
    items: [
      {
        icon: 'move',
        tint: 'schedule',
        title: 'Drag your classes',
        desc: 'Press and hold a block in Quick Edit to move it; drag its edge to resize.',
      },
      {
        icon: 'arrow-undo',
        tint: 'tools',
        title: 'One-step undo',
        desc: 'Every drag, resize and bulk nudge can be taken back while Quick Edit is open.',
      },
    ],
  },
  {
    version: '1.0.5',
    date: 'July 2026',
    headline: 'Study tools got serious.',
    items: [
      {
        icon: 'albums',
        tint: 'grades',
        title: 'Flash Study overhaul',
        desc: 'A redesigned dashboard for your decks, with SM-2 scheduling and daily review goals.',
      },
      {
        icon: 'trophy',
        tint: 'tasks',
        title: 'Streaks and XP',
        desc: 'Earn XP and keep a daily streak alive by reviewing your flashcards.',
      },
      {
        icon: 'game-controller',
        tint: 'attendance',
        title: 'Speed Match',
        desc: 'Race the clock in a mini-game built from any of your decks.',
      },
    ],
  },
];

export const LATEST_RELEASE: ChangelogEntry = CHANGELOG[0];

/** The entry matching a version string, or the newest one if it is not listed. */
export function releaseFor(version: string): ChangelogEntry {
  return CHANGELOG.find((entry) => entry.version === version) ?? LATEST_RELEASE;
}
