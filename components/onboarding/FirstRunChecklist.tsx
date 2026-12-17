import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from 'nativewind';
import { getTheme, getTints, getBrand, Radius } from '@/constants/Theme';
import ProgressBar from '@/components/ui/ProgressBar';
import { triggerHaptic } from '@/components/tasks/utils';
import type { GettingStartedStep } from '@/components/onboarding/GettingStartedCard';

interface FirstRunChecklistProps {
    steps: GettingStartedStep[];
    onSetupTerm: () => void;
    onManageTerms: () => void;
}

/**
 * Straddling 4-step setup roadmap shown on the dashboard before a first term
 * exists. Shares its step copy with `GettingStartedCard` via
 * `buildGettingStartedSteps`, so the transition from 0/4 to 1/4 feels like one
 * continuous instrument rather than a separate welcome banner.
 *
 * Uses the same tactile surface recipe as the populated stat card (1px border
 * + 2px lip, zero cast shadow). Steps 2–4 stay tappable and open term setup
 * instead of disabling or dead-ending into empty tabs, since creating a term
 * is the prerequisite for all of them.
 */
export default function FirstRunChecklist({ steps, onSetupTerm, onManageTerms }: FirstRunChecklistProps) {
    const { colorScheme } = useColorScheme();
    const isDark = colorScheme === 'dark';
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    const brand = getBrand(isDark);

    const stepTint = (key: string) => {
        if (key === 'subjects') return tints.grades;
        if (key === 'schedule') return tints.schedule;
        if (key === 'tasks') return tints.tasks;
        return tints.schedule;
    };

    return (
        <View
            style={{
                backgroundColor: theme.surface,
                borderRadius: Radius['3xl'],
                borderWidth: 1,
                borderColor: theme.cardBorder,
                borderBottomWidth: 2,
                borderBottomColor: theme.lip,
                overflow: 'hidden',
            }}
        >
            {/* Header + 0/4 progress bar */}
            <View style={{ paddingHorizontal: 16, paddingTop: 15, paddingBottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <Text
                        accessibilityRole="header"
                        style={{ fontFamily: 'Nunito_900Black', fontSize: 16, color: theme.text, letterSpacing: -0.3 }}
                    >
                        Getting started
                    </Text>
                    <View
                        style={{
                            paddingHorizontal: 9,
                            paddingVertical: 2.5,
                            borderRadius: Radius.full,
                            backgroundColor: brand.wash,
                            borderWidth: 1,
                            borderColor: brand.washLine,
                        }}
                    >
                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 11.5, color: brand.ink }}>
                            0 of {steps.length}
                        </Text>
                    </View>
                </View>

                <ProgressBar
                    progress={0}
                    height={6}
                    color={brand.solid}
                    trackColor={theme.surfaceSecondary}
                    animate={false}
                    accessibilityLabel={`Setup progress, 0 of ${steps.length} steps complete`}
                />
            </View>

            {/* Step rows */}
            {steps.map((step, idx) => {
                const isFirst = idx === 0;
                const tint = stepTint(step.key);

                return (
                    <TouchableOpacity
                        key={step.key}
                        onPress={() => {
                            triggerHaptic('light');
                            onSetupTerm();
                        }}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={
                            isFirst
                                ? `${step.label}. ${step.hint}`
                                : `${step.label}. Available after you create your term. Opens term setup.`
                        }
                        style={{
                            minHeight: 56,
                            paddingHorizontal: 16,
                            paddingVertical: 10,
                            flexDirection: 'row',
                            alignItems: 'center',
                            backgroundColor: isFirst ? brand.wash : 'transparent',
                        }}
                    >
                        {idx > 0 && (
                            <View
                                pointerEvents="none"
                                style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 60,
                                    right: 16,
                                    height: 1,
                                    backgroundColor: theme.cardBorder,
                                }}
                            />
                        )}
                        {isFirst && (
                            <View
                                pointerEvents="none"
                                style={{
                                    position: 'absolute',
                                    left: 0,
                                    top: 0,
                                    bottom: 0,
                                    width: 3,
                                    backgroundColor: brand.solid,
                                }}
                            />
                        )}

                        <View
                            style={{
                                width: 32,
                                height: 32,
                                borderRadius: 10,
                                marginRight: 12,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: isFirst ? brand.solid : tint.fill,
                            }}
                        >
                            <Ionicons name={step.icon} size={16} color={isFirst ? '#ffffff' : tint.ink} />
                        </View>

                        <View style={{ flex: 1, marginRight: 10 }}>
                            <Text
                                numberOfLines={1}
                                style={{
                                    fontFamily: isFirst ? 'Nunito_800ExtraBold' : 'Nunito_700Bold',
                                    fontSize: isFirst ? 14.5 : 14,
                                    color: isFirst ? theme.text : theme.textSecondary,
                                }}
                            >
                                {step.label}
                            </Text>
                            <Text
                                numberOfLines={2}
                                style={{
                                    fontFamily: 'Nunito_400Regular',
                                    fontSize: isFirst ? 12 : 11.5,
                                    lineHeight: 16,
                                    color: isFirst ? theme.textSecondary : theme.textTertiary,
                                    marginTop: 1,
                                }}
                            >
                                {step.hint}
                            </Text>
                        </View>

                        {isFirst ? (
                            <Ionicons name="chevron-forward" size={16} color={brand.ink} />
                        ) : (
                            <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12, color: theme.textTertiary }}>
                                {idx + 1}
                            </Text>
                        )}
                    </TouchableOpacity>
                );
            })}

            {/* Tonal footer row */}
            <TouchableOpacity
                onPress={() => {
                    triggerHaptic('light');
                    onManageTerms();
                }}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Manage academic terms"
                style={{
                    minHeight: 46,
                    paddingHorizontal: 16,
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: theme.surfaceSecondary,
                    borderTopWidth: 1,
                    borderTopColor: theme.cardBorder,
                }}
            >
                <Ionicons name="options-outline" size={15} color={theme.textSecondary} />
                <Text
                    style={{
                        flex: 1,
                        marginLeft: 8,
                        fontFamily: 'Nunito_700Bold',
                        fontSize: 13.5,
                        color: theme.textSecondary,
                    }}
                >
                    Manage academic terms
                </Text>
                <Ionicons name="chevron-forward" size={15} color={theme.textTertiary} />
            </TouchableOpacity>
        </View>
    );
}
