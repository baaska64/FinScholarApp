import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, memo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, useWindowDimensions, Animated, Easing, PanResponder } from 'react-native';
import { getClassColor, getTheme, getTints, Radius } from '@/constants/Theme';
import { resolveBlockMove, resolveBlockResize } from '@/utils/quickEdit';
import {
  GRID_DEFAULT_DAYS, clampDaysShown, defaultDaysShown, formatClock, formatClockShort, formatHourLabel, formatSpan,
  gridMetrics, hourWindow, roomForBlock, stepDaysShown, weekColumns, zoomLabel,
} from '@/utils/scheduleModel';
import { appDayIndex } from '@/utils/calendarModel';
import { Ionicons } from '@expo/vector-icons';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Space above the first hour line, so the first label is not clipped. */
const TOP_PAD = 10;

const ClassBlock = memo(({
  cls, isDark, isQuickEditMode, isSelected, onToggleSelect,
  onPressClass, START_HOUR, END_HOUR, displayDayIndices, dayWidth, hourHeight, spacing = 0, nameSize, metaSize,
  appearIndex = 0, appearToken = 0,
  onDragStateChange, onDragPreview, onCommitDrag, dragScroll
}: any) => {
  // Solid fill in both themes: a wash over grid lines reads as a smudge.
  const color = getClassColor(cls.colorIdx, isDark);
  // 0 at a fitted week's column width, 1 at a single day: spacing grows with it, a little.
  const k = spacing;
  const pad = 4 + 5 * k;
  const radius = 7 + 5 * k;
  const badge = 14 + 4 * k;

  // Blocks drop in one after another when a scan fills the timetable, so the
  // result reads as "these were just added" rather than appearing all at once.
  const reveal = useRef(new Animated.Value(appearToken ? 0 : 1)).current;
  useEffect(() => {
    if (!appearToken) {
      reveal.setValue(1);
      return;
    }
    reveal.setValue(0);
    const anim = Animated.timing(reveal, {
      toValue: 1,
      duration: 320,
      delay: Math.min(appearIndex * 55, 1600),
      easing: Easing.out(Easing.back(1.4)),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [appearToken, appearIndex]);

  // ── Direct manipulation ───────────────────────────────────────────────────
  // Moving a block used to mean tapping the nudge buttons: shifting a class by
  // two and a half hours was thirty taps at five minutes each. Press and hold
  // to pick a block up, then drag it to any day and time; drag the bottom edge
  // to change how long it runs. Both snap to the same five-minute grid.
  //
  // RN's own PanResponder, not a gesture library: the project has no
  // react-native-gesture-handler and adding one means a dev-client rebuild.
  const [mode, setMode] = useState<null | 'lifted' | 'move' | 'resize'>(null);
  /**
   * The slot the block is drawn in while a drag is in flight *and* while the
   * commit is settling.
   *
   * The first version animated the block with a translate and zeroed it on
   * release. That zeroed the offset a frame or two before the parent's state
   * update came back with the new day and hour, so every drop visibly snapped
   * back to where it started and then jumped to its destination. Holding the
   * dropped slot here until the props agree removes the in-between frame
   * entirely — and because the drag snaps, this re-renders only when the block
   * crosses into a new slot, not on every touch event.
   */
  const [ghost, setGhost] = useState<null | { day: number; startHour: number; duration: number }>(null);
  const lift = useRef(new Animated.Value(1)).current;

  const shown = ghost || cls;
  const top = (shown.startHour - START_HOUR) * hourHeight + TOP_PAD;
  const height = shown.duration * hourHeight;
  const blockWidth = (dayWidth - 4) / (cls.maxCol || 1);
  const shownDayIdx = displayDayIndices.indexOf(shown.day);
  const left = (shownDayIdx < 0 ? 0 : shownDayIdx) * dayWidth + ((ghost ? 0 : (cls.col || 0)) * blockWidth);

  // Once the ledger agrees with the dropped slot, stop overriding.
  useEffect(() => {
    if (!ghost) return;
    const settled =
      cls.day === ghost.day &&
      Math.abs(cls.startHour - ghost.startHour) < 1e-6 &&
      Math.abs(cls.duration - ghost.duration) < 1e-6;
    if (settled) {
      setGhost(null);
      return;
    }
    // If the update never arrives — a rejected edit, a reload — do not leave
    // the block stranded in a slot the data does not have.
    const bail = setTimeout(() => setGhost(null), 800);
    return () => clearTimeout(bail);
  }, [cls.day, cls.startHour, cls.duration, ghost]);

  // PanResponder is created once, so its handlers would close over the first
  // render's props. Everything they read lives here instead.
  const latest = useRef<any>({});
  latest.current = {
    cls, dayWidth, hourHeight, START_HOUR, END_HOUR, displayDayIndices,
    isQuickEditMode, onDragStateChange, onDragPreview, onCommitDrag, dragScroll,
  };
  const modeRef = useRef<null | 'lifted' | 'move' | 'resize'>(null);
  const gestureRef = useRef({ dx: 0, dy: 0 });

  const setDragMode = (next: null | 'lifted' | 'move' | 'resize') => {
    modeRef.current = next;
    setMode(next);
    Animated.spring(lift, {
      toValue: next === 'move' || next === 'resize' ? 1.04 : 1,
      friction: 7,
      useNativeDriver: true,
    }).start();
    latest.current.onDragStateChange?.(latest.current.cls.id, next === 'move' || next === 'resize');
  };

  const gridOf = (L: any) => ({
    dayWidth: L.dayWidth,
    hourHeight: L.hourHeight,
    dayCount: L.displayDayIndices.length,
    startHour: L.START_HOUR,
    endHour: L.END_HOUR,
  });

  /** Re-resolve the target slot. Also called by the auto-scroll ticker. */
  const applyMove = () => {
    const L = latest.current;
    const fromIdx = L.displayDayIndices.indexOf(L.cls.day);
    const { dayIndex, startHour } = resolveBlockMove(
      { dayIndex: fromIdx < 0 ? 0 : fromIdx, startHour: L.cls.startHour, duration: L.cls.duration },
      gestureRef.current.dx,
      // The grid may have auto-scrolled under the finger; that counts as
      // dragging further, or the block would slide out from under the touch.
      gestureRef.current.dy + (L.dragScroll?.delta() || 0),
      gridOf(L),
    );
    const day = L.displayDayIndices[dayIndex];
    const next = { day, startHour, duration: L.cls.duration };
    setGhost((prev) =>
      prev && prev.day === next.day && prev.startHour === next.startHour && prev.duration === next.duration
        ? prev
        : next,
    );
    L.onDragPreview?.({ id: L.cls.id, ...next });
    return next;
  };

  const applyResize = () => {
    const L = latest.current;
    const duration = resolveBlockResize(
      { startHour: L.cls.startHour, duration: L.cls.duration },
      gestureRef.current.dy + (L.dragScroll?.delta() || 0),
      { hourHeight: L.hourHeight, endHour: L.END_HOUR },
    );
    const next = { day: L.cls.day, startHour: L.cls.startHour, duration };
    setGhost((prev) => (prev && prev.duration === duration ? prev : next));
    L.onDragPreview?.({ id: L.cls.id, ...next });
    return next;
  };

  const endGesture = (committed: boolean) => {
    const L = latest.current;
    L.dragScroll?.end();
    L.onDragPreview?.(null);
    if (!committed) setGhost(null);
    setDragMode(null);
  };

  const movePan = useRef(
    PanResponder.create({
      // Never claim on touch-down — the grid's two ScrollViews have to keep
      // working. The block only takes the gesture once it has been picked up.
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: () => modeRef.current === 'lifted' || modeRef.current === 'move',
      onPanResponderGrant: () => {
        gestureRef.current = { dx: 0, dy: 0 };
        latest.current.dragScroll?.begin(applyMove);
        setDragMode('move');
      },
      onPanResponderMove: (_e, g) => {
        gestureRef.current = { dx: g.dx, dy: g.dy };
        latest.current.dragScroll?.track(g.moveY);
        applyMove();
      },
      onPanResponderRelease: (_e, g) => {
        const L = latest.current;
        gestureRef.current = { dx: g.dx, dy: g.dy };
        const next = applyMove();
        const changed = next.day !== L.cls.day || Math.abs(next.startHour - L.cls.startHour) > 1e-6;
        if (changed) L.onCommitDrag?.(L.cls.id, { day: next.day, startHour: next.startHour });
        endGesture(changed);
      },
      onPanResponderTerminate: () => endGesture(false),
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  const resizePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      // Only a deliberate vertical drag on the handle counts, so a finger that
      // lands here on its way to scrolling still scrolls.
      onMoveShouldSetPanResponder: (_e, g) =>
        latest.current.isQuickEditMode && Math.abs(g.dy) > 3 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => {
        gestureRef.current = { dx: 0, dy: 0 };
        latest.current.dragScroll?.begin(applyResize);
        setDragMode('resize');
      },
      onPanResponderMove: (_e, g) => {
        gestureRef.current = { dx: g.dx, dy: g.dy };
        latest.current.dragScroll?.track(g.moveY);
        applyResize();
      },
      onPanResponderRelease: (_e, g) => {
        const L = latest.current;
        gestureRef.current = { dx: g.dx, dy: g.dy };
        const next = applyResize();
        const changed = Math.abs(next.duration - L.cls.duration) > 1e-6;
        if (changed) L.onCommitDrag?.(L.cls.id, { duration: next.duration });
        endGesture(changed);
      },
      onPanResponderTerminate: () => endGesture(false),
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  const isDragging = mode === 'move' || mode === 'resize';
  const canDrag = isQuickEditMode;

  // What fits is decided by the block's drawn size, not its length in hours:
  // at the fitted week an hour is ~54dp and a column ~57dp; zoomed, both grow.
  const nameLine = nameSize * 1.22;
  const metaLine = metaSize * 1.35;
  const inner = height - pad * 2 - 3;
  const wide = blockWidth >= 84;
  const showTime = inner >= nameLine + metaLine;
  const nameLines = inner >= nameLine * 2 + (showTime ? metaLine : 0) ? 2 : 1;
  const showRoom = !!cls.displayRoom && inner >= nameLine * nameLines + metaLine * 2;
  const showTeacher = wide && !!cls.instructor && inner >= nameLine * nameLines + metaLine * 3;
  const showDuration = wide && inner >= nameLine * nameLines + metaLine * 4 + 4;
  const end = shown.startHour + shown.duration;
  // Nunito runs ~0.6em a character, which is what the fit estimates use.
  const textRoom = blockWidth - 2 - pad * 2;
  const [nameCode = '', ...nameParts] = String(cls.name || '').trim().split(/\s+/);
  const nameRest = nameParts.join(' ');
  // A name that will not fit on one line splits into code and section when the
  // section is one token ("G5", "E3/D4/E3"), so it ends in an ellipsis instead
  // of being clipped. Multi-word names still wrap at their spaces.
  const splitName = !wide || (!!nameRest && !/\s/.test(nameRest) && String(cls.name).length * nameSize * 0.62 > textRoom);
  // The longest time that fits the block: "7:30 AM – 10:30 AM", then
  // "7:30–10:30", then just "7:30" — a truncated "7:30 AM – 10:…" says less
  // than any of them, and the block's height already shows when it ends.
  const timeLabel = [
    `${formatClock(shown.startHour)} – ${formatClock(end)}`,
    `${formatClockShort(shown.startHour)}–${formatClockShort(end)}`,
  ].find((label) => label.length * metaSize * 0.6 <= textRoom) ?? formatClockShort(shown.startHour);

    return (
      <>
        {/* Where the block came from, while it is in the air. */}
        {isDragging && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: (cls.startHour - START_HOUR) * hourHeight + TOP_PAD,
              left: displayDayIndices.indexOf(cls.day) * dayWidth + ((cls.col || 0) * blockWidth),
              width: blockWidth,
              height: cls.duration * hourHeight,
              marginLeft: 2,
              borderRadius: radius,
              borderWidth: 2, borderStyle: 'dashed',
              borderColor: color.solid,
              opacity: 0.5,
              zIndex: 5,
            }}
          />
        )}

        <Animated.View
          style={{
            position: 'absolute',
            top,
            left,
            width: blockWidth,
            height,
            zIndex: isDragging ? 999 : isSelected ? 100 : 10,
            opacity: reveal,
            transform: [
              { scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) },
              { scale: lift },
              { translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
            ],
          }}
          {...(canDrag ? movePan.panHandlers : {})}
        >
        <TouchableOpacity
          activeOpacity={0.8}
          delayLongPress={180}
          onLongPress={() => {
            // Picking the block up is what arms the drag; until then the
            // gesture belongs to the ScrollViews.
            if (canDrag) setDragMode('lifted');
          }}
          onPressOut={() => {
            if (modeRef.current === 'lifted') setDragMode(null);
          }}
          onPress={() => {
            if (isQuickEditMode) {
              onToggleSelect(cls.id);
            } else {
              onPressClass(cls);
            }
          }}
          style={{
            flex: 1,
            backgroundColor: color.solid,
            // The app's tactile lip, not a cast shadow. Selection swaps it for
            // a full ring so the state is obvious at any zoom.
            borderWidth: isSelected || mode ? 2 : 0,
            borderColor: mode ? '#ffffff' : isSelected ? (isDark ? '#ffffff' : '#0f172a') : 'transparent',
            borderBottomWidth: isSelected || mode ? 2 : 3,
            borderBottomColor: mode ? '#ffffff' : isSelected ? (isDark ? '#ffffff' : '#0f172a') : color.edge,
            borderRadius: radius,
            marginLeft: 2,
            paddingHorizontal: pad,
            paddingVertical: pad,
            overflow: 'hidden',
          }}
        >
            {isSelected && !mode && (
                <View style={{ position: 'absolute', right: 3, top: 3, width: badge, height: badge, borderRadius: badge / 2, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', zIndex: 10 }}>
                    <Ionicons name="checkmark" size={badge - 4} color={color.solid} />
                </View>
            )}

            {/* Grip, shown once the block is held or being moved. */}
            {mode && (
                <View style={{ position: 'absolute', right: 3, top: 3, width: badge, height: badge, borderRadius: badge / 2, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', zIndex: 10 }}>
                    <Ionicons name="move" size={badge - 5} color={color.solid} />
                </View>
            )}

            {!splitName ? (
              <Text
                allowFontScaling={false}
                style={{ color: '#ffffff', fontSize: nameSize, fontFamily: 'Nunito_800ExtraBold', lineHeight: nameLine }}
                numberOfLines={nameLines}
              >
                {cls.name}
              </Text>
            ) : (
              // A narrow block puts the course code on a line of its own, shrunk
              // only if it has to be, and the section under it, truncated.
              // Shrinking the whole name to fit let a long section code
              // ("G232312312313") take one block's type to half its neighbours';
              // plain wrapping broke the code itself mid-word ("CSI / T227").
              <>
                <Text
                  allowFontScaling={false}
                  style={{ color: '#ffffff', fontSize: nameSize, fontFamily: 'Nunito_800ExtraBold', lineHeight: nameLine }}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {nameCode}
                </Text>
                {nameLines > 1 && !!nameRest && (
                  <Text
                    allowFontScaling={false}
                    style={{ color: '#ffffff', fontSize: nameSize - 0.5, fontFamily: 'Nunito_800ExtraBold', lineHeight: nameLine }}
                    numberOfLines={1}
                  >
                    {nameRest}
                  </Text>
                )}
              </>
            )}

            {showTime && (
              <Text allowFontScaling={false} style={{ color: 'rgba(255,255,255,0.92)', fontSize: metaSize, lineHeight: metaLine, fontFamily: 'Nunito_700Bold' }} numberOfLines={1}>
                {timeLabel}
              </Text>
            )}

            {showRoom && (
              <View style={{ flexDirection: 'row', alignItems: 'center', height: metaLine }}>
                {wide && <Ionicons name="location" size={metaSize} color="rgba(255,255,255,0.8)" style={{ marginRight: 2 }} />}
                <Text allowFontScaling={false} style={{ flexShrink: 1, color: 'rgba(255,255,255,0.85)', fontSize: metaSize, fontFamily: 'Nunito_600SemiBold' }} numberOfLines={1}>
                  {cls.displayRoom}
                </Text>
              </View>
            )}

            {showTeacher && (
              <View style={{ flexDirection: 'row', alignItems: 'center', height: metaLine }}>
                <Ionicons name="person" size={metaSize} color="rgba(255,255,255,0.8)" style={{ marginRight: 2 }} />
                <Text allowFontScaling={false} style={{ flexShrink: 1, color: 'rgba(255,255,255,0.85)', fontSize: metaSize, fontFamily: 'Nunito_400Regular' }} numberOfLines={1}>
                  {cls.instructor}
                </Text>
              </View>
            )}

            {showDuration && (
              <Text allowFontScaling={false} style={{ color: 'rgba(255,255,255,0.7)', fontSize: metaSize - 1, fontFamily: 'Nunito_600SemiBold', position: 'absolute', bottom: pad - 1, left: pad }}>
                {formatSpan(shown.duration * 60)}
              </Text>
            )}
      </TouchableOpacity>

          {/* Resize handle — a grab bar on the bottom edge, quick edit only. */}
          {canDrag && (
            <View
              {...resizePan.panHandlers}
              accessibilityLabel={`Resize ${cls.name}`}
              style={{
                position: 'absolute', left: 2, right: 0, bottom: 0,
                height: 18,
                alignItems: 'center', justifyContent: 'flex-end',
                paddingBottom: 3,
              }}
            >
              <View style={{
                width: Math.min(26, blockWidth * 0.45), height: 4,
                borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.85)',
              }} />
            </View>
          )}
        </Animated.View>
      </>
    );
});

/**
 * The editable week, as a page.
 *
 * It owns the page's one vertical scroll: `top` (the brand band) scrolls away,
 * the pinned block — `pinned` (the view switch), the toolbar and the day names
 * — sticks under the app bar, and the grid takes the rest of the screen. The
 * grid used to be a fixed box under the band with a scroll of its own, so on a
 * phone it was a letterbox of three or four hours that could never grow.
 *
 * Export no longer goes through here: the poster in `SchedulePoster` is its
 * own static layout, which is why this has no export mode.
 */
function TimetableGrid({
  classes, isDark, isQuickEditMode = false, onToggleQuickEdit, onExport,
  top = null, pinned = null, gutter = 12, sheetLift = 0, bottomInset = 0,
  revealToken = 0, now, onUpdateClass, onUpdateClasses, onDeleteClasses, onPressClass,
}: any) {
  const { start: START_HOUR, end: END_HOUR } = hourWindow(classes, 'grid');
  const HOURS_COUNT = END_HOUR - START_HOUR;
  const HOURS = Array.from({ length: HOURS_COUNT }, (_, i) => START_HOUR + i);

  const { width: SCREEN_WIDTH } = useWindowDimensions();
  const headerScrollRef = useRef<ScrollView>(null);
  const hScrollRef = useRef<ScrollView>(null);
  const vScrollRef = useRef<ScrollView>(null);
  // Monday first; weekend days only when something is on them. Edit mode keeps
  // Saturday so a block can be dragged there. It used to put Sunday first.
  const columnsKey = useMemo(() => weekColumns(classes, { keepSaturday: isQuickEditMode }).join(','), [classes, isQuickEditMode]);
  const displayDayIndices = useMemo(() => columnsKey.split(',').map(Number), [columnsKey]);
  const dayCount = displayDayIndices.length;

  // The card's inner width, from the page's measured width.
  const [pageWidth, setPageWidth] = useState(0);
  const cardWidth = (pageWidth || SCREEN_WIDTH) - gutter * 2 - 2;

  // ── Zoom: days on screen ─────────────────────────────────────────────────
  // Starts unset and takes its default from the first measured width, so a
  // tablet opens on the whole week and a phone on three days.
  const [days, setDays] = useState<number | null>(null);
  const daysShown = clampDaysShown(days ?? defaultDaysShown(cardWidth, dayCount), dayCount);
  const m = gridMetrics(cardWidth, dayCount, daysShown);
  const DAY_WIDTH = m.dayWidth;
  const hourHeight = m.hourHeight;
  const timeColWidth = m.timeColWidth;

  const [selectedClassIds, setSelectedClassIds] = useState<Set<string>>(new Set());
  const t = getTheme(isDark);
  const tints = getTints(isDark);
  const gridLine = isDark ? 'rgba(255,255,255,0.06)' : '#eceef6';

  // Today's column and the current time, drawn as a line across that column.
  const clock = now instanceof Date ? now : new Date();
  const todayCol = displayDayIndices.indexOf(appDayIndex(clock));
  const nowHour = clock.getHours() + clock.getMinutes() / 60;
  const showNowLine = todayCol >= 0 && nowHour >= START_HOUR && nowHour <= END_HOUR;

  // Direct manipulation state. `draggingId` switches both ScrollViews off for
  // the duration of a drag — without that the page scrolls under the block
  // being moved and the gesture fights itself.
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<any>(null);
  const [lastEdit, setLastEdit] = useState<null | { label: string; entries: { id: string; before: any }[] }>(null);
  // The gesture hint is a teaching aid, not a permanent control — it can be
  // dismissed, and it never competes with a live drag.
  const [hintDismissed, setHintDismissed] = useState(false);
  /**
   * Whether the pinned block is stuck under the app bar. Its rounded top is
   * the sheet pulled over the band; once stuck, those corners would show the
   * timetable scrolling behind them, so it squares off. Only changes when the
   * scroll crosses the line, not on every scroll event.
   */
  const [stuck, setStuck] = useState(false);
  const stuckRef = useRef(false);

  useEffect(() => {
    if (!isQuickEditMode) {
      setSelectedClassIds(new Set());
      setDraggingId(null);
      setDragPreview(null);
      setLastEdit(null);
      setHintDismissed(false);
    }
  }, [isQuickEditMode]);

  /**
   * The page's vertical scroll, and edge auto-scroll while dragging.
   *
   * Manual scrolling is off while a block is in the air, so dragging toward
   * the top or bottom of the visible grid scrolls the page instead. Each tick
   * re-runs the block's own resolver through `tick`, and `delta()` tells it how
   * far the content moved so the block stays under the finger. The top edge
   * zone starts below the pinned block and the bottom one above the tab bar,
   * since those cover the grid.
   */
  const dragScroll = useRef({
    y: 0,
    startY: 0,
    maxY: 0,
    contentHeight: 0,
    viewportTop: 0,
    viewportHeight: 0,
    /** Where the grid body starts in the page's content, and the pinned block's height. */
    bodyTop: 0,
    pinnedHeight: 0,
    bottomInset: 0,
    timer: null as any,
    tick: null as null | (() => void),
    /** Top of the visible grid body, in the page's viewport. */
    visibleTop() {
      return Math.max(this.bodyTop - this.y, this.pinnedHeight);
    },
    measure() {
      // Re-read on every pick-up: the page shifts when the chrome above it
      // changes, and a stale origin makes the edge zones fire in the wrong place.
      (vScrollRef.current as any)?.measureInWindow?.((_x: number, y: number, _w: number, h: number) => {
        if (Number.isFinite(y)) this.viewportTop = y;
        if (Number.isFinite(h) && h > 0) this.viewportHeight = h;
      });
    },
    begin(onTick: () => void) {
      this.startY = this.y;
      this.tick = onTick;
      this.measure();
    },
    delta() {
      return this.y - this.startY;
    },
    track(moveY: number) {
      const EDGE = 64;
      const top = this.viewportTop + this.visibleTop();
      const bottom = this.viewportTop + this.viewportHeight - this.bottomInset;
      let dir = 0;
      if (this.viewportHeight > 0) {
        if (moveY > bottom - EDGE) dir = 1;
        else if (moveY < top + EDGE) dir = -1;
      }
      if (dir === 0) {
        this.stop();
        return;
      }
      if (this.timer) return;
      this.timer = setInterval(() => {
        const next = Math.max(0, Math.min(this.maxY, this.y + dir * 14));
        if (next === this.y) return;
        this.y = next;
        vScrollRef.current?.scrollTo({ y: next, animated: false });
        this.tick?.();
      }, 16);
    },
    stop() {
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    },
    end() {
      this.stop();
      this.tick = null;
    },
  }).current;
  dragScroll.bottomInset = bottomInset;

  useEffect(() => () => dragScroll.end(), []);

  // ── Zoom anchoring ───────────────────────────────────────────────────────
  // A zoom keeps the point under the fingers — or the middle of the visible
  // grid, for the buttons — where it was, instead of scaling from a corner.
  const scrollX = useRef(0);
  /** The day columns' horizontal viewport, in window coordinates. */
  const viewport = useRef({ x: 0, w: 0 });
  const anchor = useRef<null | { fx: number; fy: number }>(null);
  const shown = useRef({ days: daysShown, dayWidth: DAY_WIDTH, hourHeight });

  useLayoutEffect(() => {
    const prev = shown.current;
    shown.current = { days: daysShown, dayWidth: DAY_WIDTH, hourHeight };
    if (Math.abs(prev.days - daysShown) < 1e-6) return;
    const visTop = dragScroll.visibleTop();
    const visBottom = dragScroll.viewportHeight - dragScroll.bottomInset;
    const f = anchor.current || { fx: viewport.current.w / 2, fy: (visTop + Math.max(visTop, visBottom)) / 2 };
    anchor.current = null;
    const x = Math.max(0, (scrollX.current + f.fx) * (DAY_WIDTH / prev.dayWidth) - f.fx);
    // Vertical: the same point of the timetable stays under the focus. A focus
    // above the grid (on the band) leaves the page where it is.
    const intoGrid = dragScroll.y + f.fy - dragScroll.bodyTop - TOP_PAD;
    const y = intoGrid > 0
      ? Math.max(0, dragScroll.bodyTop + TOP_PAD + intoGrid * (hourHeight / prev.hourHeight) - f.fy)
      : dragScroll.y;
    scrollX.current = x;
    dragScroll.y = y;
    // A frame later, once the resized content is mounted, or the offset is
    // clamped to the old content size.
    requestAnimationFrame(() => {
      hScrollRef.current?.scrollTo({ x, animated: false });
      headerScrollRef.current?.scrollTo({ x, animated: false });
      vScrollRef.current?.scrollTo({ y, animated: false });
    });
  }, [daysShown, DAY_WIDTH, hourHeight]);

  // When the week does not fit, it opens on today's column rather than Monday.
  const openedAt = useRef(false);
  useEffect(() => {
    if (openedAt.current || !pageWidth) return;
    openedAt.current = true;
    const col = displayDayIndices.indexOf(appDayIndex(new Date()));
    const scrolls = timeColWidth + dayCount * DAY_WIDTH > cardWidth + 1;
    if (!scrolls || col <= 0) return;
    const x = Math.max(0, col * DAY_WIDTH - DAY_WIDTH * 0.25);
    scrollX.current = x;
    requestAnimationFrame(() => {
      hScrollRef.current?.scrollTo({ x, animated: false });
      headerScrollRef.current?.scrollTo({ x, animated: false });
    });
  }, [pageWidth]);

  const daysRef = useRef(daysShown);
  daysRef.current = daysShown;
  const dayCountRef = useRef(dayCount);
  dayCountRef.current = dayCount;

  /**
   * The buttons glide to their step over ~200ms instead of jumping, one
   * re-layout per frame, each anchored on the middle of the visible grid —
   * a jump made it hard to tell where the view had gone.
   */
  const glide = useRef<any>(0);
  const zoomTo = useCallback((target: number) => {
    if (glide.current) cancelAnimationFrame(glide.current);
    const from = daysRef.current;
    const to = clampDaysShown(target, dayCountRef.current);
    if (Math.abs(to - from) < 1e-3) return;
    const startedAt = Date.now();
    const DURATION = 200;
    const step = () => {
      const p = Math.min(1, (Date.now() - startedAt) / DURATION);
      const eased = 1 - Math.pow(1 - p, 3);
      setDays(from + (to - from) * eased);
      glide.current = p < 1 ? requestAnimationFrame(step) : 0;
    };
    glide.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => { if (glide.current) cancelAnimationFrame(glide.current); }, []);

  /**
   * Pinch to zoom, on RN's responder system — there is no gesture library in
   * the project. The grid body claims a touch only once a second finger is
   * down, so one finger still scrolls and a held block still drags. Claiming
   * it makes the body the JS responder, which takes the touch stream away from
   * the horizontal ScrollView inside it and keeps the page from scrolling.
   * Spreading the fingers shows fewer, wider days.
   */
  const draggingRef = useRef(false);
  const pinch = useRef({ active: false, dist: 0, from: 3, fx: 0, fy: 0, next: 3, frame: 0 as any });

  const pinchHandlers = useMemo(() => {
    const spread = (tt: any[]) => Math.hypot(tt[0].pageX - tt[1].pageX, tt[0].pageY - tt[1].pageY);
    const wants = (e: any) => !draggingRef.current && e.nativeEvent.touches.length >= 2;
    const begin = (tt: any[]) => {
      const p = pinch.current;
      if (glide.current) {
        cancelAnimationFrame(glide.current);
        glide.current = 0;
      }
      p.active = true;
      p.dist = Math.max(1, spread(tt));
      p.from = daysRef.current;
      p.next = p.from;
      // The focal point: across the day columns, and down the page's viewport.
      p.fx = (tt[0].pageX + tt[1].pageX) / 2 - viewport.current.x;
      p.fy = (tt[0].pageY + tt[1].pageY) / 2 - dragScroll.viewportTop;
    };
    const end = () => {
      const p = pinch.current;
      if (!p.active) return;
      p.active = false;
      if (p.frame) cancelAnimationFrame(p.frame);
      p.frame = 0;
      // Only a zoom that changes the layout consumes an anchor; a stale one
      // would pull the next button zoom toward where this pinch was.
      if (Math.abs(p.next - daysRef.current) > 1e-6) {
        anchor.current = { fx: p.fx, fy: p.fy };
        setDays(p.next);
      }
    };
    return {
      onStartShouldSetResponderCapture: wants,
      onMoveShouldSetResponderCapture: wants,
      onResponderGrant: (e: any) => {
        dragScroll.measure();
        if (e.nativeEvent.touches.length >= 2) begin(e.nativeEvent.touches);
      },
      onResponderMove: (e: any) => {
        const tt = e.nativeEvent.touches;
        if (tt.length < 2) return;
        const p = pinch.current;
        if (!p.active) begin(tt);
        p.next = clampDaysShown(p.from / (spread(tt) / p.dist), dayCountRef.current);
        // One re-layout per frame, however fast the touch events come.
        if (!p.frame) {
          p.frame = requestAnimationFrame(() => {
            p.frame = 0;
            if (!p.active || Math.abs(p.next - daysRef.current) < 0.02) return;
            anchor.current = { fx: p.fx, fy: p.fy };
            setDays(p.next);
          });
        }
      },
      onResponderRelease: end,
      onResponderTerminate: end,
      onResponderTerminationRequest: () => false,
    };
  }, []);

  const measureColumns = useCallback(() => {
    (hScrollRef.current as any)?.measureInWindow?.((x: number, _y: number, w: number) => {
      if (Number.isFinite(x)) viewport.current.x = x;
      if (Number.isFinite(w) && w > 0) viewport.current.w = w;
    });
  }, []);

  // Quick Edit's panel floats over the bottom of the page, so the content
  // grows by its height while the mode is on — otherwise the last hour of the
  // day would sit permanently underneath it.
  const QUICK_EDIT_PANEL_SPACE = 124;

  // The callbacks below must not be rebuilt per render, so what they need lives
  // in refs instead of their closure.
  const classesRef = useRef<any[]>(classes);
  classesRef.current = classes;
  const onUpdateClassRef = useRef<any>(onUpdateClass);
  onUpdateClassRef.current = onUpdateClass;

  // ClassBlock is memoised on stable props — an inline arrow here would undo
  // the whole optimisation (see APP_CONTEXT, Schedule Performance).
  const handleDragStateChange = useCallback((clsId: string, dragging: boolean) => {
    draggingRef.current = dragging;
    setDraggingId(dragging ? clsId : null);
    if (!dragging) setDragPreview(null);
  }, []);

  const handleDragPreview = useCallback((preview: any) => {
    setDragPreview(preview);
  }, []);

  const handleCommitDrag = useCallback((clsId: string, updates: any) => {
    const before = classesRef.current?.find((c: any) => c.id === clsId);
    if (!before) return;
    setLastEdit({
      label: updates.duration !== undefined ? 'resize' : 'move',
      entries: [{ id: clsId, before: { day: before.day, startHour: before.startHour, duration: before.duration } }],
    });
    onUpdateClassRef.current?.(clsId, updates);
  }, []);

  const undoLastEdit = () => {
    if (!lastEdit) return;
    if (onUpdateClasses) {
      onUpdateClasses(lastEdit.entries.map((e) => ({ id: e.id, updates: e.before })));
    } else if (onUpdateClass) {
      lastEdit.entries.forEach((e) => onUpdateClass(e.id, e.before));
    }
    setLastEdit(null);
  };

  // Stable identity, so every block does not get a fresh callback each render.
  const handleToggleSelect = useCallback((clsId: string) => {
    setSelectedClassIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(clsId)) newSet.delete(clsId);
      else newSet.add(clsId);
      return newSet;
    });
  }, []);

  const handleSelectAll = () => {
    if (selectedClassIds.size === classes.length) {
      setSelectedClassIds(new Set());
    } else {
      setSelectedClassIds(new Set(classes.map((c: any) => c.id)));
    }
  };

  const applyBulkUpdate = (updateFn: (cls: any) => any) => {
    if (!onUpdateClasses) return;
    const updatesList: any[] = [];
    classes.forEach((cls: any) => {
      if (selectedClassIds.has(cls.id)) {
        updatesList.push({ id: cls.id, updates: updateFn(cls) });
      }
    });
    if (updatesList.length > 0) {
      setLastEdit({
        label: 'change',
        entries: classes
          .filter((c: any) => selectedClassIds.has(c.id))
          .map((c: any) => ({ id: c.id, before: { day: c.day, startHour: c.startHour, duration: c.duration } })),
      });
      onUpdateClasses(updatesList);
    }
  };

  const moveTimeBulk = (hourDelta: number) => {
    applyBulkUpdate(cls => {
      let newHour = cls.startHour + hourDelta;
      if (newHour < START_HOUR) newHour = START_HOUR;
      if (newHour + cls.duration > END_HOUR) newHour = END_HOUR - cls.duration;
      return { startHour: newHour };
    });
  };

  const moveDayBulk = (direction: number) => {
    applyBulkUpdate(cls => {
      const currentColIdx = displayDayIndices.indexOf(cls.day);
      const newColIdx = Math.max(0, Math.min(displayDayIndices.length - 1, currentColIdx + direction));
      return { day: displayDayIndices[newColIdx] };
    });
  };

  const changeDurationBulk = (durDelta: number) => {
    applyBulkUpdate(cls => {
      let newDur = Math.max(5/60, cls.duration + durDelta);
      if (cls.startHour + newDur > END_HOUR) newDur = END_HOUR - cls.startHour;
      return { duration: newDur };
    });
  };

  // The overlap layout used to run on every render and rebuild every class
  // object, so the memo on ClassBlock could never hit. It now recomputes only
  // when the classes actually change, and carries each block's resolved room
  // so ClassBlock no longer depends on the whole array.
  const processedClasses = useMemo(() => {
  const processed = classes?.map((c: any) => ({ ...c, col: 0, maxCol: 1, displayRoom: roomForBlock(c, classes) })) || [];
  displayDayIndices.forEach(dayIdx => {
    const dayClasses = processed.filter((c: any) => c.day === dayIdx).sort((a: any, b: any) => a.startHour - b.startHour);

    // Group overlapping classes into contiguous blocks
    const groups: any[][] = [];
    let currentGroup: any[] = [];
    let groupEnd = -1;

    dayClasses.forEach((cls: any) => {
      if (currentGroup.length === 0) {
        currentGroup.push(cls);
        groupEnd = cls.startHour + cls.duration;
      } else if (cls.startHour >= groupEnd) {
        // No overlap with current group, push and start new group
        groups.push(currentGroup);
        currentGroup = [cls];
        groupEnd = cls.startHour + cls.duration;
      } else {
        // Overlaps with current group
        currentGroup.push(cls);
        groupEnd = Math.max(groupEnd, cls.startHour + cls.duration);
      }
    });
    if (currentGroup.length > 0) {
      groups.push(currentGroup);
    }

    // Now layout each group independently
    groups.forEach(group => {
      const columns: any[][] = [];
      group.forEach((cls: any) => {
        let placed = false;
        for (let i = 0; i < columns.length; i++) {
          const lastClassInCol = columns[i][columns[i].length - 1];
          // We can place it in this column if it starts after the last class ends
          if (lastClassInCol.startHour + lastClassInCol.duration <= cls.startHour) {
            columns[i].push(cls);
            cls.col = i;
            placed = true;
            break;
          }
        }
        if (!placed) {
          cls.col = columns.length;
          columns.push([cls]);
        }
      });
      // All classes in this connected group get the same maxCol
      group.forEach((cls: any) => {
        cls.maxCol = columns.length;
      });
    });
  });
  const order = [...processed].sort((a: any, b: any) => {
    const da = displayDayIndices.indexOf(a.day);
    const db = displayDayIndices.indexOf(b.day);
    if (da !== db) return da - db;
    return (a.startHour || 0) - (b.startHour || 0);
  });
  order.forEach((c: any, i: number) => { c.appearIndex = i; });

  return processed;
  }, [classes, displayDayIndices]);

  const canZoomIn = daysShown > 1 + 0.05;
  const canZoomOut = daysShown < dayCount - 0.05;
  const zoomTitle = zoomLabel(daysShown, dayCount);
  // The label toggles between the whole week and the comfortable default.
  const labelTarget = canZoomOut ? dayCount : Math.min(GRID_DEFAULT_DAYS, dayCount);
  const toolButton = {
    height: 36, borderRadius: Radius.full, flexDirection: 'row' as const, alignItems: 'center' as const,
    backgroundColor: t.surface, borderWidth: 1, borderColor: t.cardBorder,
  };

  return (
    <View
      style={{ flex: 1 }}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && w !== pageWidth) setPageWidth(w);
      }}
    >
      <ScrollView
        ref={vScrollRef}
        style={{ flex: 1 }}
        stickyHeaderIndices={[1]}
        scrollEnabled={!draggingId}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          dragScroll.y = y;
          const isStuck = dragScroll.bodyTop > 0 && y >= dragScroll.bodyTop - dragScroll.pinnedHeight - 1;
          if (isStuck !== stuckRef.current) {
            stuckRef.current = isStuck;
            setStuck(isStuck);
          }
        }}
        onLayout={(e) => {
          dragScroll.viewportHeight = e.nativeEvent.layout.height;
          dragScroll.maxY = Math.max(0, dragScroll.contentHeight - dragScroll.viewportHeight);
          dragScroll.measure();
        }}
        onContentSizeChange={(_w, h) => {
          dragScroll.contentHeight = h;
          dragScroll.maxY = Math.max(0, h - dragScroll.viewportHeight);
        }}
        contentContainerStyle={{ paddingBottom: bottomInset + 16 + (isQuickEditMode ? QUICK_EDIT_PANEL_SPACE : 0) }}
      >
        <View>{top}</View>

        {/* Pinned under the app bar: the switch, the toolbar and the day names. */}
        <View
          onLayout={(e) => { dragScroll.pinnedHeight = e.nativeEvent.layout.height; }}
          style={{
            marginTop: -sheetLift, paddingTop: 12,
            backgroundColor: t.background,
            borderTopLeftRadius: sheetLift && !stuck ? Radius['4xl'] : 0, borderTopRightRadius: sheetLift && !stuck ? Radius['4xl'] : 0,
          }}
        >
          {pinned ? <View style={{ paddingHorizontal: gutter }}>{pinned}</View> : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: gutter, paddingTop: 10, paddingBottom: 8 }}>
            <TouchableOpacity
              onPress={onToggleQuickEdit}
              accessibilityRole="button"
              accessibilityState={{ selected: isQuickEditMode }}
              accessibilityLabel={isQuickEditMode ? 'Finish editing' : 'Edit the timetable by dragging blocks'}
              style={{
                ...toolButton, paddingHorizontal: 14, gap: 6,
                backgroundColor: isQuickEditMode ? t.primary : t.surface,
                borderColor: isQuickEditMode ? t.primary : t.cardBorder,
              }}
            >
              <Ionicons name={isQuickEditMode ? 'checkmark' : 'move-outline'} size={15} color={isQuickEditMode ? '#ffffff' : t.textSecondary} />
              <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12.5, color: isQuickEditMode ? '#ffffff' : t.text }}>{isQuickEditMode ? 'Done' : 'Edit'}</Text>
            </TouchableOpacity>

            {/* Zoom, as days on screen. − shows more days, + fewer and wider;
                the label jumps between the whole week and three days. */}
            <View style={{ ...toolButton, paddingHorizontal: 2 }}>
              <TouchableOpacity
                onPress={() => zoomTo(stepDaysShown(daysShown, dayCount, 'out'))}
                disabled={!canZoomOut}
                accessibilityRole="button"
                accessibilityLabel="Show more days"
                style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', opacity: canZoomOut ? 1 : 0.35 }}
              >
                <Ionicons name="remove" size={16} color={t.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => zoomTo(labelTarget)}
                accessibilityRole="button"
                accessibilityLabel={`Showing ${zoomTitle === 'Week' ? 'the whole week' : zoomTitle}. ${canZoomOut ? 'Show the whole week' : 'Show three days'}`}
                style={{ minWidth: 62, height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}
              >
                <Ionicons name={canZoomOut ? 'calendar-outline' : 'grid-outline'} size={12} color={t.primary} />
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: t.primary }}>{zoomTitle}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => zoomTo(stepDaysShown(daysShown, dayCount, 'in'))}
                disabled={!canZoomIn}
                accessibilityRole="button"
                accessibilityLabel="Show fewer, wider days"
                style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', opacity: canZoomIn ? 1 : 0.35 }}
              >
                <Ionicons name="add" size={16} color={t.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ flex: 1 }} />
            {onExport && (
              <TouchableOpacity onPress={onExport} accessibilityRole="button" accessibilityLabel="Save the timetable as a picture" style={{ ...toolButton, width: 36, justifyContent: 'center' }}>
                <Ionicons name="image-outline" size={17} color={t.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Day header: the card's top edge, locked to the body's horizontal scroll. */}
          <View style={{ paddingHorizontal: gutter }}>
            <View style={{
              flexDirection: 'row', overflow: 'hidden',
              backgroundColor: t.surface,
              borderTopLeftRadius: 20, borderTopRightRadius: 20,
              borderWidth: 1, borderColor: t.cardBorder,
            }}>
              <View style={{ width: timeColWidth }} />
              <ScrollView ref={headerScrollRef} horizontal showsHorizontalScrollIndicator={false} bounces={false} scrollEnabled={false}>
                <View style={{ flexDirection: 'row', width: dayCount * DAY_WIDTH }}>
                  {displayDayIndices.map((dayIdx, idx) => {
                    const isToday = idx === todayCol;
                    return (
                      <View key={dayIdx} style={{ width: DAY_WIDTH, alignItems: 'center', paddingVertical: 7 }}>
                        <View style={{
                          paddingHorizontal: DAY_WIDTH >= 52 ? 9 : 6, paddingVertical: 3, borderRadius: 999,
                          backgroundColor: isToday ? t.primary : 'transparent',
                        }}>
                          <Text allowFontScaling={false} style={{ fontSize: DAY_WIDTH >= 52 ? 12 : 11, fontFamily: 'Nunito_800ExtraBold', color: isToday ? '#ffffff' : t.textSecondary }}>
                            {DAY_WIDTH >= 150 ? FULL_DAYS[dayIdx] : DAYS[dayIdx]}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          </View>
        </View>

        {/* The timetable itself — the rest of the card. */}
        <View
          onLayout={(e) => { dragScroll.bodyTop = e.nativeEvent.layout.y; }}
          style={{
            marginHorizontal: gutter, overflow: 'hidden',
            backgroundColor: t.surface,
            borderWidth: 1, borderTopWidth: 0, borderColor: t.cardBorder,
            borderBottomWidth: 2, borderBottomColor: t.lip,
            borderBottomLeftRadius: 20, borderBottomRightRadius: 20,
          }}
          {...pinchHandlers}
        >
          <View style={{ flexDirection: 'row' }}>
            {/* Time Column */}
            <View style={{ width: timeColWidth, paddingTop: TOP_PAD }}>
              {HOURS.map((h, i) => (
                <View key={i} style={{ height: hourHeight, justifyContent: 'flex-start', alignItems: 'center' }}>
                  <Text allowFontScaling={false} style={{ fontSize: 10, fontFamily: 'Nunito_700Bold', color: t.textTertiary, marginTop: i === 0 ? 0 : -6, backgroundColor: t.surface, paddingHorizontal: 2 }}>
                    {formatHourLabel(h)}
                  </Text>
                </View>
              ))}
            </View>

            <ScrollView
              ref={hScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              bounces={false}
              scrollEnabled={!draggingId}
              onLayout={measureColumns}
              onScroll={(e) => {
                scrollX.current = e.nativeEvent.contentOffset.x;
                headerScrollRef.current?.scrollTo({ x: e.nativeEvent.contentOffset.x, animated: false });
              }}
              scrollEventThrottle={16}
            >
              <View style={{
                width: dayCount * DAY_WIDTH,
                height: HOURS_COUNT * hourHeight + 12,
                paddingTop: TOP_PAD,
              }}>
                {/* Today's column, faintly lifted */}
                {todayCol >= 0 && (
                  <View pointerEvents="none" style={{ position: 'absolute', left: todayCol * DAY_WIDTH, top: 0, bottom: 0, width: DAY_WIDTH, backgroundColor: tints.schedule.fill, opacity: 0.55 }} />
                )}
                {/* Grid Lines */}
                {HOURS.map((_, i) => (
                  <View key={i} style={{ position: 'absolute', top: i * hourHeight + TOP_PAD, width: '100%', height: 1, backgroundColor: gridLine }} />
                ))}
                <View style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', flexDirection: 'row', pointerEvents: 'none' }}>
                  {displayDayIndices.map((_, i) => (
                    <View key={i} style={{ width: DAY_WIDTH, borderRightWidth: i === dayCount - 1 ? 0 : 1, borderColor: gridLine }} />
                  ))}
                </View>

                {/* Classes */}
                {processedClasses.map((cls: any) => (
                  <ClassBlock
                    key={cls.id}
                    cls={cls}
                    isDark={isDark}
                    isQuickEditMode={isQuickEditMode}
                    isSelected={selectedClassIds.has(cls.id)}
                    onToggleSelect={handleToggleSelect}
                    onPressClass={onPressClass}
                    START_HOUR={START_HOUR}
                    END_HOUR={END_HOUR}
                    displayDayIndices={displayDayIndices}
                    dayWidth={DAY_WIDTH}
                    hourHeight={hourHeight}
                    spacing={m.spacing}
                    nameSize={m.nameSize}
                    metaSize={m.metaSize}
                    appearIndex={cls.appearIndex}
                    appearToken={revealToken}
                    onDragStateChange={handleDragStateChange}
                    onDragPreview={handleDragPreview}
                    onCommitDrag={handleCommitDrag}
                    dragScroll={dragScroll}
                  />
                ))}

                {/* Now, across today's column */}
                {showNowLine && (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute', zIndex: 500,
                      left: todayCol * DAY_WIDTH, width: DAY_WIDTH,
                      top: (nowHour - START_HOUR) * hourHeight + TOP_PAD - 1,
                      height: 2, backgroundColor: tints.danger.solid,
                    }}
                  >
                    <View style={{ position: 'absolute', left: -4, top: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: tints.danger.solid }} />
                  </View>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      </ScrollView>

      {/* Live readout while a block is in the air, so the student can see the
          slot they are dropping into without reading the block itself. It
          sits just under whatever covers the top of the grid. */}
      {isQuickEditMode && dragPreview && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: dragScroll.visibleTop() + 8, left: 0, right: 0, alignItems: 'center', zIndex: 1000 }}
        >
          <View style={{
            flexDirection: 'row', alignItems: 'center', gap: 7,
            paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
            backgroundColor: t.text,
          }}>
            <Ionicons name="move" size={13} color={t.background} />
            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12.5, color: t.background }}>
              {FULL_DAYS[dragPreview.day]} · {formatClock(dragPreview.startHour)} – {formatClock(dragPreview.startHour + dragPreview.duration)}
            </Text>
          </View>
        </View>
      )}

      {/* Quick Edit chrome. Nothing is shown while a block is actually being
          dragged — the panel sits exactly where a downward drag ends up. */}
      {isQuickEditMode && !draggingId && (
        <View style={{ position: 'absolute', bottom: bottomInset + 10, left: gutter + timeColWidth + 10, right: gutter + 10 }}>
          {/* One-line gesture hint, dismissible. It used to be a two-line card
              with a button, permanently covering the last hours of the day. */}
          {selectedClassIds.size === 0 && !hintDismissed && (
            <View style={{
              flexDirection: 'row', alignItems: 'center',
              paddingLeft: 10, paddingRight: 6, height: 38, borderRadius: 12,
              backgroundColor: t.surface,
              borderWidth: 1, borderColor: t.cardBorder,
              borderBottomWidth: 2, borderBottomColor: t.lip,
            }}>
              <Ionicons name="move" size={14} color={isDark ? '#a9b2fb' : '#3b41c4'} style={{ marginRight: 7 }} />
              <Text numberOfLines={1} style={{ flex: 1, fontFamily: 'Nunito_700Bold', fontSize: 11.5, color: t.textSecondary }}>
                Hold to drag · bottom edge resizes · tap to select
              </Text>
              {lastEdit && (
                <TouchableOpacity
                  onPress={undoLastEdit}
                  accessibilityRole="button"
                  accessibilityLabel={`Undo ${lastEdit.label}`}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginRight: 4 }}
                >
                  <Ionicons name="arrow-undo-outline" size={13} color={t.primary} />
                  <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 11.5, color: t.primary }}>Undo</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => setHintDismissed(true)}
                accessibilityRole="button"
                accessibilityLabel="Hide the gesture hint"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="close" size={14} color={t.textTertiary} />
              </TouchableOpacity>
            </View>
          )}

          {/* With the hint gone and nothing selected, only Undo remains. */}
          {selectedClassIds.size === 0 && hintDismissed && lastEdit && (
            <View style={{ alignItems: 'flex-end' }}>
              <TouchableOpacity
                onPress={undoLastEdit}
                accessibilityRole="button"
                accessibilityLabel={`Undo ${lastEdit.label}`}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 5,
                  paddingHorizontal: 12, height: 34, borderRadius: 999,
                  backgroundColor: t.surface,
                  borderWidth: 1, borderColor: t.cardBorder,
                  borderBottomWidth: 2, borderBottomColor: t.lip,
                }}
              >
                <Ionicons name="arrow-undo-outline" size={14} color={t.primary} />
                <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12, color: t.primary }}>Undo</Text>
              </TouchableOpacity>
            </View>
          )}

          {selectedClassIds.size > 0 && (
            <View style={{
              borderRadius: 16, overflow: 'hidden',
              backgroundColor: t.surface,
              borderWidth: 1, borderColor: t.cardBorder,
              borderBottomWidth: 2, borderBottomColor: t.lip,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12.5, color: t.text, flex: 1 }}>
                  {selectedClassIds.size} block{selectedClassIds.size > 1 ? 's' : ''} selected
                </Text>
                {lastEdit && (
                  <TouchableOpacity
                    onPress={undoLastEdit}
                    accessibilityRole="button"
                    accessibilityLabel={`Undo ${lastEdit.label}`}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginRight: 14 }}
                  >
                    <Ionicons name="arrow-undo-outline" size={13} color={t.textSecondary} />
                    <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 11.5, color: t.textSecondary }}>Undo</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={handleSelectAll}
                  accessibilityRole="button"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 11.5, color: t.primary }}>
                    {selectedClassIds.size === classes.length && classes.length > 0 ? 'Deselect all' : 'Select all'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                paddingHorizontal: 8, paddingVertical: 7,
                borderTopWidth: 1, borderTopColor: t.cardBorder,
                backgroundColor: isDark ? 'rgba(0,0,0,0.16)' : t.surfaceSecondary,
              }}>
                {[
                  { key: 'day', label: 'Day', minus: 'chevron-back' as const, plus: 'chevron-forward' as const, onMinus: () => moveDayBulk(-1), onPlus: () => moveDayBulk(1) },
                  { key: 'time', label: 'Time', minus: 'chevron-up' as const, plus: 'chevron-down' as const, onMinus: () => moveTimeBulk(-5 / 60), onPlus: () => moveTimeBulk(5 / 60) },
                  { key: 'dur', label: 'Length', minus: 'remove' as const, plus: 'add' as const, onMinus: () => changeDurationBulk(-5 / 60), onPlus: () => changeDurationBulk(5 / 60) },
                ].map((group, i) => (
                  <React.Fragment key={group.key}>
                    {i > 0 && <View style={{ width: 1, height: 22, backgroundColor: t.cardBorder }} />}
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <TouchableOpacity
                        onPress={group.onMinus}
                        accessibilityRole="button"
                        accessibilityLabel={`Decrease ${group.label}`}
                        style={{ width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}
                      >
                        <Ionicons name={group.minus} size={16} color={t.textSecondary} />
                      </TouchableOpacity>
                      <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: t.textTertiary, marginHorizontal: 6 }}>
                        {group.label}
                      </Text>
                      <TouchableOpacity
                        onPress={group.onPlus}
                        accessibilityRole="button"
                        accessibilityLabel={`Increase ${group.label}`}
                        style={{ width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}
                      >
                        <Ionicons name={group.plus} size={16} color={t.textSecondary} />
                      </TouchableOpacity>
                    </View>
                  </React.Fragment>
                ))}

                {onDeleteClasses && (
                  <>
                    <View style={{ width: 1, height: 22, backgroundColor: t.cardBorder }} />
                    <TouchableOpacity
                      onPress={() => {
                        Alert.alert("Delete Selected", `Are you sure you want to delete ${selectedClassIds.size} class block(s)?`, [
                          { text: "Cancel", style: "cancel" },
                          { text: "Delete", style: "destructive", onPress: () => {
                              onDeleteClasses(Array.from(selectedClassIds));
                              setSelectedClassIds(new Set());
                          }}
                        ]);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${selectedClassIds.size} selected blocks`}
                      style={{ width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? 'rgba(248,113,113,0.16)' : '#fdeae7' }}
                    >
                      <Ionicons name="trash" size={15} color={isDark ? '#f7a099' : '#b23227'} />
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

export default memo(TimetableGrid);
