import React, { forwardRef, useEffect, useMemo, useRef } from 'react';
import { View, Text, Image, PixelRatio } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Stop, Rect } from 'react-native-svg';
import { Brand, ClassPalette, Colors } from '@/constants/Theme';
import { formatClock, formatClockShort, formatHourLabel, meridiem, roomForBlock } from '@/utils/scheduleModel';
import {
    BASE_W, FIN_ASPECT, LOCK_CARD_BOTTOM, LOCK_CARD_FOOTER, LOCK_CARD_PAD_X, LOCK_CARD_PAD_Y, LOCK_CARD_TOP,
    LOCK_DAY_GAP, LOCK_H, POSTER_BAND_H, POSTER_CARD_TOP, POSTER_DAY_HEAD, POSTER_FOOTER_H, POSTER_OUTPUT,
    POSTER_PAD, POSTER_TIME_COL, PosterFormat, finTop, lockscreenLayout, posterGeometry,
} from '@/utils/posterLayout';
import { isValidClass } from '@/utils/attendanceModel';

const DAYS_SHORT = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const PAD = POSTER_PAD;
const TIME_COL = POSTER_TIME_COL;
const DAY_HEAD = POSTER_DAY_HEAD;
const FOOTER_H = POSTER_FOOTER_H;

/** Poster text is a fixed picture: it must not grow with the system font size. */
const T = (props: any) => <Text allowFontScaling={false} {...props} />;

interface SchedulePosterProps {
    format: PosterFormat;
    dark: boolean;
    classes: any[];
    termName: string;
    yearName: string;
    termRangeLabel: string;
    /** Called once the tree is laid out and its image decoded — safe to capture. */
    onReady: () => void;
}

/**
 * The brand field: the band's gradient, a soft light where Fin stands so he is
 * lit by the same glow as the band instead of sitting flat on it, and the
 * schedule tab's timetable motif.
 */
function BrandField({ width, height, u, brand, id, glow, motif }: {
    width: number;
    height: number;
    u: number;
    brand: typeof Brand.light;
    id: string;
    glow: { x: number; y: number; r: number };
    motif?: { x: number; y: number };
}) {
    return (
        <Svg width={width * u} height={height * u} style={{ position: 'absolute', top: 0, left: 0 }}>
            <Defs>
                <LinearGradient id={`${id}Fill`} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={brand.heroFrom} />
                    <Stop offset="1" stopColor={brand.heroTo} />
                </LinearGradient>
                <RadialGradient id={`${id}Glow`} cx={glow.x * u} cy={glow.y * u} r={glow.r * u} gradientUnits="userSpaceOnUse">
                    <Stop offset="0" stopColor={brand.glow} stopOpacity={0.5} />
                    <Stop offset="0.55" stopColor={brand.glow} stopOpacity={0.14} />
                    <Stop offset="1" stopColor={brand.glow} stopOpacity={0} />
                </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={width * u} height={height * u} fill={`url(#${id}Fill)`} />
            <Rect x={0} y={0} width={width * u} height={height * u} fill={`url(#${id}Glow)`} />
            {motif && [[0, 0.1, 64], [0, 0.46, 44], [1, 0, 84], [2, 0.18, 48], [2, 0.5, 60]].map(([col, top, len], i) => (
                <Rect
                    key={i}
                    x={(motif.x + col * 60) * u}
                    y={(motif.y + top * 150) * u}
                    width={48 * u}
                    height={len * u}
                    rx={13 * u}
                    fill="#ffffff"
                    opacity={0.06 + (i % 3) * 0.015}
                />
            ))}
        </Svg>
    );
}

/**
 * The exported picture, as its own static layout.
 *
 * It used to reuse `TimetableGrid` in an export mode, at 3084dp wide: at the
 * phone's pixel density that captured an ~8000px-wide JPEG of mostly empty
 * Saturday and Sunday columns, under an 800px photo stretched across the top.
 * Now the layout width is the output width divided by the pixel ratio, so the
 * capture is exactly its final size with no giant intermediate bitmap, and
 * every measurement is in 1080-wide design units (`u`).
 *
 * Text never scales with the system font size here: the poster is a fixed
 * picture, and a larger font would only overflow its boxes.
 */
const SchedulePoster = forwardRef<View, SchedulePosterProps>(function SchedulePoster(
    { format, dark, classes, termName, yearName, termRangeLabel, onReady },
    ref,
) {
    const outW = POSTER_OUTPUT[format].width;
    const layoutW = outW / PixelRatio.get();
    const u = layoutW / BASE_W;
    const g = useMemo(() => posterGeometry(classes, format), [classes, format]);
    const lock = useMemo(() => (format === 'lockscreen' ? lockscreenLayout(classes) : null), [classes, format]);
    const theme = dark ? Colors.dark : Colors.light;
    const brand = dark ? Brand.dark : Brand.light;
    const palette = dark ? ClassPalette.dark : ClassPalette.light;
    const valid = useMemo(() => (classes || []).filter(isValidClass), [classes]);

    // Ready once laid out AND the mascot has decoded; two frames later so the
    // native side has actually drawn it.
    const pending = useRef({ layout: false, image: false, fired: false });
    const maybeReady = () => {
        const p = pending.current;
        if (p.fired || !p.layout || !p.image) return;
        p.fired = true;
        requestAnimationFrame(() => requestAnimationFrame(onReady));
    };
    useEffect(() => {
        // An image that never reports back must not hold the export forever.
        const t = setTimeout(() => { pending.current.image = true; maybeReady(); }, 1200);
        return () => clearTimeout(t);
    }, []);

    const colorOf = (idx: any) => {
        const i = (((Math.floor(Number(idx) || 0)) % palette.length) + palette.length) % palette.length;
        return palette[i];
    };
    const totalHours = valid.reduce((s: number, c: any) => s + Number(c.duration), 0);
    const termLine = [yearName, termName].filter(Boolean).join(' · ');
    const weekLine = `${valid.length} class${valid.length === 1 ? '' : 'es'} a week · ${Math.round(totalHours * 10) / 10}h`;

    /** Drawn before the card, so the card's top edge crosses in front of him. */
    const fin = (left: number, cardTop: number, width: number) => (
        <Image
            source={require('../../assets/images/finscheduleherocard.png')}
            // Android fades images in over 300ms; a capture mid-fade would bake
            // in a half-transparent Fin.
            fadeDuration={0}
            onLoadEnd={() => { pending.current.image = true; maybeReady(); }}
            style={{ position: 'absolute', left: left * u, top: finTop(cardTop, width) * u, width: width * u, height: width * FIN_ASPECT * u }}
            resizeMode="contain"
        />
    );

    const onLayout = () => { pending.current.layout = true; maybeReady(); };

    if (format === 'lockscreen' && lock) {
        // The whole canvas is the brand field, so there is no band edge running
        // behind the card: the old version stopped the band halfway down the
        // card and left a hard two-tone seam on either side of it.
        const cardH = LOCK_CARD_BOTTOM - LOCK_CARD_TOP;
        const twoCol = lock.columns.length > 1;
        const dayCol = twoCol ? 74 : 100;
        const timeCol = twoCol ? 108 : 150;
        const FIN_W = 168;
        const finLeft = BASE_W - PAD - 30 - FIN_W;

        return (
            <View ref={ref} collapsable={false} onLayout={onLayout} style={{ width: layoutW, height: LOCK_H * u, backgroundColor: brand.heroTo }}>
                <BrandField
                    width={BASE_W}
                    height={LOCK_H}
                    u={u}
                    brand={brand}
                    id="lock"
                    glow={{ x: finLeft + FIN_W / 2, y: LOCK_CARD_TOP - 90, r: 420 }}
                />

                <View style={{ position: 'absolute', top: (LOCK_CARD_TOP - 150) * u, left: PAD * u, right: (BASE_W - finLeft + 16) * u }}>
                    <T style={{ fontFamily: 'Nunito_900Black', fontSize: 60 * u, lineHeight: 72 * u, color: brand.onHero, letterSpacing: -1.5 * u }}>My week</T>
                    <T numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 28 * u, lineHeight: 38 * u, color: brand.onHeroMuted }}>{termLine}</T>
                </View>

                {fin(finLeft, LOCK_CARD_TOP, FIN_W)}

                <View style={{
                    position: 'absolute', top: LOCK_CARD_TOP * u, left: PAD * u, right: PAD * u, height: cardH * u,
                    backgroundColor: theme.surface, borderRadius: 48 * u,
                    paddingHorizontal: LOCK_CARD_PAD_X * u, paddingTop: LOCK_CARD_PAD_Y * u,
                    borderBottomWidth: 6 * u, borderBottomColor: theme.lip,
                }}>
                    <View style={{ height: lock.listHeight * u, flexDirection: 'row', gap: 30 * u }}>
                        {lock.columns.map((groups, ci) => (
                            <View key={ci} style={{ flex: 1 }}>
                                {groups.map(({ day }, gi) => {
                                    const list = valid.filter((c: any) => Number(c.day) === day).sort((a: any, b: any) => a.startHour - b.startHour);
                                    return (
                                        <View key={day} style={{ flexDirection: 'row', marginTop: gi === 0 ? 0 : LOCK_DAY_GAP * u }}>
                                            <View style={{ width: dayCol * u, height: lock.rowH * u, justifyContent: 'center' }}>
                                                <T style={{ fontFamily: 'Nunito_900Black', fontSize: (twoCol ? 21 : 25) * u, color: brand.ink, letterSpacing: 1.5 * u }}>{DAYS_SHORT[day]}</T>
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                {list.map((c: any) => {
                                                    const color = colorOf(c.colorIdx);
                                                    const room = roomForBlock(c, valid);
                                                    const start = Number(c.startHour);
                                                    return (
                                                        <View key={c.id} style={{ height: lock.rowH * u, flexDirection: 'row', alignItems: 'center' }}>
                                                            <View style={{ width: 8 * u, height: Math.max(20, lock.rowH - 18) * u, borderRadius: 4 * u, backgroundColor: color.solid, marginRight: 16 * u }} />
                                                            <View style={{ width: timeCol * u, flexDirection: 'row', alignItems: 'baseline' }}>
                                                                <T style={{ fontFamily: 'Nunito_900Black', fontSize: lock.timeSize * u, color: theme.text }}>{formatClockShort(start)}</T>
                                                                <T style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: lock.timeSize * 0.56 * u, color: theme.textTertiary, marginLeft: 4 * u }}>{meridiem(start)}</T>
                                                            </View>
                                                            <View style={{ flex: 1 }}>
                                                                <T numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: lock.nameSize * u, color: theme.text }}>{c.name}</T>
                                                                {lock.showMeta && room ? (
                                                                    <T numberOfLines={1} style={{ fontFamily: 'Nunito_700Bold', fontSize: lock.metaSize * u, color: theme.textSecondary }}>{room}</T>
                                                                ) : null}
                                                            </View>
                                                        </View>
                                                    );
                                                })}
                                            </View>
                                        </View>
                                    );
                                })}
                            </View>
                        ))}
                    </View>

                    {/* Absolute offsets start inside the 6u lip, so the footer
                        sits 6u lower to begin exactly where the list ends. */}
                    <View style={{
                        position: 'absolute', left: LOCK_CARD_PAD_X * u, right: LOCK_CARD_PAD_X * u, bottom: (LOCK_CARD_PAD_Y - 6) * u, height: LOCK_CARD_FOOTER * u,
                        flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between',
                        borderTopWidth: 2 * u, borderTopColor: theme.cardBorder,
                    }}>
                        <T style={{ fontFamily: 'Nunito_900Black', fontSize: 19 * u, color: theme.textTertiary, letterSpacing: 2.5 * u }}>FINSCHOLAR</T>
                        <T style={{ fontFamily: 'Nunito_700Bold', fontSize: 19 * u, color: theme.textTertiary }}>{weekLine}</T>
                    </View>
                </View>
            </View>
        );
    }

    // ── Week grid ────────────────────────────────────────────────────────────
    const bodyH = (g.end - g.start) * g.hourPx;
    const hours = Array.from({ length: g.end - g.start + 1 }, (_, i) => g.start + i);
    const line = dark ? 'rgba(255,255,255,0.07)' : '#e6e8f2';
    const FIN_W = 196;
    const finLeft = BASE_W - PAD - 28 - FIN_W;

    return (
        <View ref={ref} collapsable={false} onLayout={onLayout} style={{ width: layoutW, height: g.height * u, backgroundColor: theme.background }}>
            <View style={{ position: 'absolute', top: 0, left: 0, width: layoutW, height: POSTER_BAND_H * u, overflow: 'hidden' }}>
                <BrandField
                    width={BASE_W}
                    height={POSTER_BAND_H}
                    u={u}
                    brand={brand}
                    id="week"
                    glow={{ x: finLeft + FIN_W / 2, y: finTop(POSTER_CARD_TOP, FIN_W) + FIN_W * 0.5, r: 230 }}
                    motif={{ x: 590, y: 58 }}
                />
            </View>

            <View style={{ position: 'absolute', top: 56 * u, left: PAD * u, right: (BASE_W - 580) * u }}>
                <T style={{ fontFamily: 'Nunito_900Black', fontSize: 64 * u, lineHeight: 76 * u, color: brand.onHero, letterSpacing: -1.6 * u }}>My Schedule</T>
                <T numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 29 * u, color: brand.onHeroMuted }}>{termLine}</T>
                {termRangeLabel ? (
                    <T numberOfLines={1} style={{ fontFamily: 'Nunito_700Bold', fontSize: 23 * u, color: brand.onHeroMuted, marginTop: 4 * u }}>{termRangeLabel}</T>
                ) : null}
            </View>

            {fin(finLeft, POSTER_CARD_TOP, FIN_W)}

            <View style={{
                position: 'absolute', top: POSTER_CARD_TOP * u, left: PAD * u, right: PAD * u,
                borderRadius: 32 * u, overflow: 'hidden',
                backgroundColor: theme.surface, borderWidth: 2 * u, borderColor: theme.cardBorder,
            }}>
                {/* Day header */}
                <View style={{ height: DAY_HEAD * u, flexDirection: 'row', borderBottomWidth: 2 * u, borderBottomColor: line }}>
                    <View style={{ width: TIME_COL * u }} />
                    {g.days.map((d) => (
                        <View key={d} style={{ width: g.colW * u, alignItems: 'center', justifyContent: 'center' }}>
                            <T style={{ fontFamily: 'Nunito_900Black', fontSize: 24 * u, color: theme.textSecondary, letterSpacing: 1.5 * u }}>
                                {g.colW >= 150 ? DAYS_SHORT[d] : DAYS_SHORT[d].slice(0, 2)}
                            </T>
                        </View>
                    ))}
                </View>

                {/* Body */}
                <View style={{ height: (bodyH + 24) * u }}>
                    {hours.map((h, i) => (
                        <View key={h} style={{ position: 'absolute', top: (12 + i * g.hourPx) * u, left: 0, right: 0, flexDirection: 'row', alignItems: 'center' }}>
                            <View style={{ width: TIME_COL * u, alignItems: 'flex-end', paddingRight: 12 * u }}>
                                <T style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 18 * u, color: theme.textTertiary, marginTop: -2 * u }}>
                                    {i < hours.length - 1 ? formatHourLabel(h) : ''}
                                </T>
                            </View>
                            <View style={{ flex: 1, height: 2 * u, backgroundColor: line }} />
                        </View>
                    ))}
                    {g.days.map((d, di) => (
                        di > 0 ? <View key={`v${d}`} style={{ position: 'absolute', top: 0, bottom: 0, left: (TIME_COL + di * g.colW) * u, width: 2 * u, backgroundColor: line }} /> : null
                    ))}

                    {valid.map((c: any) => {
                        const di = g.days.indexOf(Number(c.day));
                        if (di < 0) return null;
                        const color = colorOf(c.colorIdx);
                        const hPx = Number(c.duration) * g.hourPx;
                        const room = roomForBlock(c, valid);
                        // Overlapping blocks share the column, as in the app.
                        const sameDay = valid.filter((o: any) => Number(o.day) === Number(c.day));
                        const overlaps = sameDay.filter((o: any) => o.startHour < c.startHour + c.duration && c.startHour < o.startHour + o.duration);
                        const lane = overlaps.sort((a: any, b: any) => a.startHour - b.startHour || String(a.id).localeCompare(String(b.id))).findIndex((o: any) => o.id === c.id);
                        const lanes = Math.max(1, overlaps.length);
                        const w = (g.colW - 12) / lanes;
                        const nameFs = hPx >= 150 ? 23 : 20;
                        return (
                            <View
                                key={c.id}
                                style={{
                                    position: 'absolute',
                                    top: (12 + (Number(c.startHour) - g.start) * g.hourPx + 3) * u,
                                    left: (TIME_COL + di * g.colW + 6 + lane * w) * u,
                                    width: (w - 2) * u,
                                    height: (hPx - 6) * u,
                                    borderRadius: 16 * u,
                                    backgroundColor: color.solid,
                                    borderBottomWidth: 5 * u,
                                    borderBottomColor: color.edge,
                                    paddingHorizontal: 12 * u,
                                    paddingVertical: 10 * u,
                                    overflow: 'hidden',
                                }}
                            >
                                <T numberOfLines={hPx >= 190 ? 3 : 2} style={{ fontFamily: 'Nunito_900Black', fontSize: nameFs * u, lineHeight: nameFs * 1.18 * u, color: '#ffffff' }}>{c.name}</T>
                                {hPx >= 96 && (
                                    <T numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 16 * u, color: 'rgba(255,255,255,0.9)', marginTop: 4 * u }}>
                                        {formatClockShort(Number(c.startHour))}–{formatClock(Number(c.startHour) + Number(c.duration))}
                                    </T>
                                )}
                                {hPx >= 140 && room ? (
                                    <T numberOfLines={1} style={{ fontFamily: 'Nunito_700Bold', fontSize: 16 * u, color: 'rgba(255,255,255,0.85)', marginTop: 2 * u }}>{room}</T>
                                ) : null}
                            </View>
                        );
                    })}
                </View>
            </View>

            <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: FOOTER_H * u, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: PAD * u }}>
                <T style={{ fontFamily: 'Nunito_900Black', fontSize: 24 * u, color: theme.textTertiary, letterSpacing: 2 * u }}>FINSCHOLAR</T>
                <T style={{ fontFamily: 'Nunito_700Bold', fontSize: 21 * u, color: theme.textTertiary }}>{weekLine}</T>
            </View>
        </View>
    );
});

export default SchedulePoster;
export type { PosterFormat };
export { posterOutputSize } from '@/utils/posterLayout';
