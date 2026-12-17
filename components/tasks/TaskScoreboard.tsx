import React, { memo } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getBrand, getTints, Radius } from '@/constants/Theme';
import type { TaskCounts } from '@/utils/taskModel';

interface TaskScoreboardProps {
    isDark: boolean;
    counts: TaskCounts;
    /** True while the list is filtered to overdue work from the first tile. */
    overdueFilterOn: boolean;
    onToggleOverdue: () => void;
    onOpenOverview: () => void;
}

/**
 * What the tasks tab's band carries: three numbers and the done-rate.
 *
 * A short band that answers "how much is on me?" at a glance, instead of the
 * headline card the other tabs lead with. **Overdue is the only tile allowed to
 * shout** — it turns white with a red number the moment it is non-zero, and it
 * is the one that filters (tap again to clear), because overdue is the one
 * state worth isolating; today and this week are already the top groups of the
 * list below.
 */
function TaskScoreboard({ isDark, counts, overdueFilterOn, onToggleOverdue, onOpenOverview }: TaskScoreboardProps) {
    const brand = getBrand(isDark);
    const tints = getTints(isDark);
    const hot = counts.overdue > 0;
    const finished = counts.submitted + counts.graded;

    const tileBase = {
        flex: 1,
        minHeight: 64,
        paddingVertical: 9,
        paddingHorizontal: 11,
        borderRadius: Radius.lg,
        justifyContent: 'center' as const,
    };
    const number = { fontFamily: 'Nunito_900Black', fontSize: 24, lineHeight: 28, letterSpacing: -0.5 };
    const caption = { fontFamily: 'Nunito_800ExtraBold', fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase' as const, marginTop: 1 };

    return (
        <View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                    onPress={onToggleOverdue}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: overdueFilterOn }}
                    accessibilityLabel={`${counts.overdue} overdue. ${overdueFilterOn ? 'Showing only overdue tasks. Tap to show all.' : 'Tap to show only overdue tasks.'}`}
                    style={{
                        ...tileBase,
                        backgroundColor: hot ? '#ffffff' : brand.well,
                        borderWidth: overdueFilterOn ? 2 : 1,
                        borderColor: overdueFilterOn ? (hot ? tints.danger.solid : '#ffffff') : hot ? '#ffffff' : brand.wellLine,
                    }}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text allowFontScaling={false} style={{ ...number, color: hot ? '#dc4436' : brand.onHero }}>{counts.overdue}</Text>
                        {overdueFilterOn && <Ionicons name="funnel" size={12} color={hot ? '#dc4436' : brand.onHero} />}
                    </View>
                    <Text numberOfLines={1} style={{ ...caption, color: hot ? '#b23227' : brand.onHeroMuted }}>Overdue</Text>
                </TouchableOpacity>

                <View
                    accessible
                    accessibilityLabel={`${counts.dueToday} due today`}
                    style={{ ...tileBase, backgroundColor: brand.well, borderWidth: 1, borderColor: brand.wellLine }}
                >
                    <Text allowFontScaling={false} style={{ ...number, color: brand.onHero }}>{counts.dueToday}</Text>
                    <Text numberOfLines={1} style={{ ...caption, color: brand.onHeroMuted }}>Due today</Text>
                </View>

                <View
                    accessible
                    accessibilityLabel={`${counts.dueThisWeek} due in the next seven days`}
                    style={{ ...tileBase, backgroundColor: brand.well, borderWidth: 1, borderColor: brand.wellLine }}
                >
                    <Text allowFontScaling={false} style={{ ...number, color: brand.onHero }}>{counts.dueThisWeek}</Text>
                    <Text numberOfLines={1} style={{ ...caption, color: brand.onHeroMuted }}>This week</Text>
                </View>
            </View>

            <TouchableOpacity
                onPress={onOpenOverview}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={
                    counts.total === 0
                        ? 'No tasks yet. Open the task overview.'
                        : `${finished} of ${counts.total} tasks done, ${counts.completionPercent} percent. Open the task overview.`
                }
                hitSlop={{ top: 6, bottom: 6 }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 10, paddingHorizontal: 2 }}
            >
                <Text numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: brand.onHeroMuted }}>
                    {counts.total === 0 ? 'No tasks yet' : `${finished} of ${counts.total} done`}
                </Text>
                <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: brand.wellStrong, overflow: 'hidden' }}>
                    <View style={{ width: `${counts.completionPercent}%`, height: 5, borderRadius: 3, backgroundColor: '#ffffff' }} />
                </View>
                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: brand.onHeroMuted }}>{counts.completionPercent}%</Text>
                <Ionicons name="chevron-forward" size={13} color={brand.onHeroMuted} />
            </TouchableOpacity>
        </View>
    );
}

export default memo(TaskScoreboard);
