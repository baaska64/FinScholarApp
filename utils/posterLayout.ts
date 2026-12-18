/**
 * Geometry for the exported schedule picture, kept pure so its size and
 * legibility guarantees can be tested without rendering anything.
 * `components/schedule/SchedulePoster.tsx` draws it.
 */

import { isValidClass } from './attendanceModel';
import { hourWindow, weekColumns } from './scheduleModel';

export type PosterFormat = 'week' | 'lockscreen';

/**
 * Output size in real pixels. The week poster is 2x a 1080 layout, which keeps
 * 11px-equivalent text sharp when the picture is zoomed; the lock screen is
 * QHD+, which downscales cleanly onto any phone.
 */
export const POSTER_OUTPUT: Record<PosterFormat, { width: number }> = {
    week: { width: 2160 },
    lockscreen: { width: 1440 },
};

/** Everything is designed on a 1080-unit-wide canvas. */
export const BASE_W = 1080;
export const LOCK_H = 2340;
export const POSTER_PAD = 48;
/** The brand band across the top of the week poster. */
export const POSTER_BAND_H = 300;
/**
 * Where the timetable card starts. It overlaps the band, as the schedule tab's
 * sheet does, so the band and the card read as one piece rather than a banner
 * stacked on a table.
 */
export const POSTER_CARD_TOP = 244;
export const POSTER_TIME_COL = 84;
export const POSTER_DAY_HEAD = 66;
export const POSTER_FOOTER_H = 96;
/** An hour is never drawn shorter than this, so a one-hour block holds a name and a time. */
export const MIN_HOUR_PX = 96;

/**
 * Fin stands behind the card and peeks over its top edge: the card cuts the
 * artwork at this share of its height, just under the books he is holding, so
 * they rest on the edge. He used to float beside the header at full length,
 * overhanging the gap below it, which read as a sticker placed on top.
 */
export const FIN_ASPECT = 1.5;
export const FIN_TUCK = 0.69;

/** Top of Fin's artwork for a card edge at `cardTop`, at `width` units wide. */
export function finTop(cardTop: number, width: number): number {
    return cardTop - width * FIN_ASPECT * FIN_TUCK;
}

export interface PosterGeometry {
    height: number;
    days: number[];
    start: number;
    end: number;
    colW: number;
    hourPx: number;
}

/** Design-unit geometry for a poster. */
export function posterGeometry(classes: any[], format: PosterFormat): PosterGeometry {
    const valid = (classes || []).filter(isValidClass);
    const days = weekColumns(valid);
    const { start, end } = hourWindow(valid, 'poster');
    const colW = (BASE_W - POSTER_PAD * 2 - POSTER_TIME_COL) / days.length;
    if (format === 'lockscreen') return { height: LOCK_H, days, start, end, colW, hourPx: 0 };
    // Short days get taller hours, so a light week still fills the page.
    const hourPx = Math.max(MIN_HOUR_PX, Math.min(132, 1080 / (end - start)));
    // Card top, day row (+ its rule), hours, the body's bottom inset, the
    // card's two borders, footer.
    const height = POSTER_CARD_TOP + POSTER_DAY_HEAD + 2 + (end - start) * hourPx + 24 + 4 + POSTER_FOOTER_H;
    return { height: Math.round(height), days, start, end, colW, hourPx };
}

/** The real-pixel size a format is captured at. */
export function posterOutputSize(classes: any[], format: PosterFormat): { width: number; height: number } {
    const g = posterGeometry(classes, format);
    const width = POSTER_OUTPUT[format].width;
    return { width, height: Math.round((g.height / BASE_W) * width) };
}

// ─── Lock screen ─────────────────────────────────────────────────────────────

/**
 * The top of a lock screen belongs to its clock and the bottom to its
 * shortcuts, so the week lives in a card between them. The card starts a
 * little past a third of the way down, which clears the large clocks Android
 * draws, and stops above the shortcut row.
 */
export const LOCK_CARD_TOP = 920;
export const LOCK_CARD_BOTTOM = 2160;
export const LOCK_CARD_PAD_X = 34;
export const LOCK_CARD_PAD_Y = 30;
/** The card's own footer line: class count and the wordmark. */
export const LOCK_CARD_FOOTER = 58;
export const LOCK_DAY_GAP = 22;
/** Below this a single column is too cramped, and the days split into two. */
export const LOCK_MIN_ROW = 60;
const LOCK_MAX_ROW = 104;

export interface LockDayGroup {
    day: number;
    count: number;
}

export interface LockLayout {
    /** Day groups per column, in week order. */
    columns: LockDayGroup[][];
    rowH: number;
    nameSize: number;
    timeSize: number;
    metaSize: number;
    showMeta: boolean;
    /** Height the list may use inside the card. */
    listHeight: number;
}

/** Height a column of day groups needs at a row height. */
export function lockColumnHeight(groups: LockDayGroup[], rowH: number): number {
    const rows = groups.reduce((s, g) => s + g.count, 0);
    return rows * rowH + Math.max(0, groups.length - 1) * LOCK_DAY_GAP;
}

function rowFor(groups: LockDayGroup[], listHeight: number): number {
    const rows = groups.reduce((s, g) => s + g.count, 0);
    if (rows === 0) return LOCK_MAX_ROW;
    return (listHeight - Math.max(0, groups.length - 1) * LOCK_DAY_GAP) / rows;
}

/**
 * How the lock-screen card lays out the week. One column while rows stay
 * comfortable; past that, the days split into two columns at whichever day
 * boundary leaves the roomiest rows. Either way the list always fits the card:
 * the old layout floored rows at a fixed height, so a busy week ran off the
 * bottom of the card and over the footer.
 */
export function lockscreenLayout(classes: any[]): LockLayout {
    const valid = (classes || []).filter(isValidClass);
    const groups: LockDayGroup[] = weekColumns(valid)
        .map((day) => ({ day, count: valid.filter((c: any) => Number(c.day) === day).length }))
        .filter((g) => g.count > 0);
    const listHeight = LOCK_CARD_BOTTOM - LOCK_CARD_TOP - LOCK_CARD_PAD_Y * 2 - LOCK_CARD_FOOTER;

    let columns: LockDayGroup[][] = [groups];
    let row = rowFor(groups, listHeight);
    if (row < LOCK_MIN_ROW && groups.length > 1) {
        for (let k = 1; k < groups.length; k++) {
            const split = [groups.slice(0, k), groups.slice(k)];
            const r = Math.min(rowFor(split[0], listHeight), rowFor(split[1], listHeight));
            if (columns.length === 1 || r > row) {
                columns = split;
                row = r;
            }
        }
    }
    const rowH = Math.min(LOCK_MAX_ROW, row);
    const twoCol = columns.length > 1;
    const nameSize = Math.max(12, Math.min(twoCol ? 27 : 32, rowH * 0.36));
    return {
        columns,
        rowH,
        nameSize,
        timeSize: nameSize * 0.92,
        metaSize: Math.max(12, Math.min(22, rowH * 0.24)),
        showMeta: rowH >= 66,
        listHeight,
    };
}
