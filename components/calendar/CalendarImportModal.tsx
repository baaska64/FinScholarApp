import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, ActivityIndicator, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useColorScheme } from 'nativewind';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/services/supabaseClient';
import { AlertService } from '@/components/CustomAlert';
import { getTheme, getTints, Radius } from '@/constants/Theme';
import { getEventLabel, getEventTint } from '@/components/calendar/calendarTheme';
import { downscaleForAIUpload, invokeAiFunction } from '@/utils/aiImage';
import { friendlyScanError } from '@/utils/scannerErrors';
import AiPrivacyNote from '@/components/ui/AiPrivacyNote';

export default function CalendarImportModal({ visible, onClose, onImport }: any) {
    const { colorScheme } = useColorScheme();
    const isDark = colorScheme === 'dark';
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    const insets = useSafeAreaInsets();

    const [isProcessing, setIsProcessing] = useState(false);
    const [statusNote, setStatusNote] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [scannedMilestones, setScannedMilestones] = useState<any[] | null>(null);

    useEffect(() => {
        if (visible) {
            setError(null);
            setStatusNote(null);
            setIsProcessing(false);
            setScannedMilestones(null);
        }
    }, [visible]);

    const pickImage = async () => {
        try {
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                allowsEditing: false,
                base64: true,
                quality: 0.85,
            });

            if (!result.canceled && result.assets && result.assets.length > 0) {
                const prepared = await downscaleForAIUpload(result.assets[0]);
                if (!prepared) {
                    AlertService.alert('Error', 'Could not extract image data.');
                    return;
                }
                await processImage(prepared.dataUrl);
            }
        } catch {
            AlertService.alert('Error', 'Could not pick image.');
        }
    };

    const processImage = async (dataUrl: string) => {
        setError(null);
        setStatusNote(null);
        setIsProcessing(true);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) {
                throw new Error('Sign in first to scan an academic calendar with AI.');
            }

            const parsedEvents = await invokeAiFunction<any[]>(
                supabase,
                'parse-calendar',
                { base64Data: dataUrl },
                (nextAttempt, maxAttempts) =>
                    setStatusNote(`Scanner is busy — retrying (${nextAttempt} of ${maxAttempts})…`)
            );

            if (!parsedEvents || !Array.isArray(parsedEvents) || parsedEvents.length === 0) {
                throw new Error('Could not detect any valid events from the image. Please try a clearer screenshot.');
            }

            const eventsWithId = parsedEvents.map((evt, idx) => ({ ...evt, id: String(idx), checked: true }));
            setScannedMilestones(eventsWithId);
        } catch (err: any) {
            setError(friendlyScanError(err?.message));
        } finally {
            setStatusNote(null);
            setIsProcessing(false);
        }
    };

    const toggleEvent = (id: string) => {
        if (!scannedMilestones) return;
        setScannedMilestones(scannedMilestones.map((evt) =>
            evt.id === id ? { ...evt, checked: !evt.checked } : evt
        ));
    };

    const selectedCount = scannedMilestones ? scannedMilestones.filter((e) => e.checked).length : 0;

    const handleConfirmImport = () => {
        if (!scannedMilestones || selectedCount === 0) return;
        const selected = scannedMilestones
            .filter((evt) => evt.checked)
            .map(({ id, checked, ...rest }) => rest);
        onImport(selected);
        onClose();
    };

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: theme.overlay }}>
                <Pressable style={{ flex: 1 }} onPress={onClose} />
                <View
                    style={{
                        height: '82%',
                        borderTopLeftRadius: Radius['4xl'],
                        borderTopRightRadius: Radius['4xl'],
                        backgroundColor: theme.surface,
                        paddingTop: 12,
                        paddingHorizontal: 20,
                        paddingBottom: Math.max(20, insets.bottom + 12),
                    }}
                >
                    <View style={{ alignItems: 'center', marginBottom: 14 }}>
                        <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: theme.cardBorder }} />
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                            <View
                                style={{
                                    width: 40, height: 40, borderRadius: 14,
                                    alignItems: 'center', justifyContent: 'center',
                                    backgroundColor: tints.tools.fill,
                                    borderWidth: 1, borderColor: tints.tools.line,
                                }}
                            >
                                <Ionicons
                                    name={scannedMilestones ? 'list-outline' : 'calendar-outline'}
                                    size={20}
                                    color={tints.tools.ink}
                                />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 19, color: theme.text, letterSpacing: -0.3 }}>
                                    {scannedMilestones ? 'Review Milestones' : 'Scan School Calendar'}
                                </Text>
                                <Text style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 12, color: theme.textTertiary }}>
                                    {scannedMilestones
                                        ? `${selectedCount} of ${scannedMilestones.length} selected to import`
                                        : 'Extract exam weeks, holidays & deadlines'}
                                </Text>
                            </View>
                        </View>
                        <TouchableOpacity
                            onPress={onClose}
                            activeOpacity={0.7}
                            accessibilityRole="button"
                            accessibilityLabel="Close calendar scanner"
                            style={{
                                width: 34, height: 34, borderRadius: 17,
                                alignItems: 'center', justifyContent: 'center',
                                backgroundColor: theme.surfaceSecondary,
                            }}
                        >
                            <Ionicons name="close" size={18} color={theme.textSecondary} />
                        </TouchableOpacity>
                    </View>

                    {error && (
                        <View
                            style={{
                                flexDirection: 'row', alignItems: 'center', gap: 10,
                                padding: 12, borderRadius: Radius.lg, marginBottom: 14,
                                backgroundColor: tints.danger.fill,
                                borderWidth: 1, borderColor: tints.danger.line,
                            }}
                        >
                            <Ionicons name="alert-circle" size={18} color={tints.danger.ink} />
                            <Text style={{ flex: 1, fontFamily: 'Nunito_700Bold', fontSize: 12.5, lineHeight: 17, color: tints.danger.ink }}>
                                {error}
                            </Text>
                        </View>
                    )}

                    {!scannedMilestones && !isProcessing && (
                        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 }}>
                            <View
                                style={{
                                    width: 84, height: 84, borderRadius: 28,
                                    alignItems: 'center', justifyContent: 'center',
                                    backgroundColor: tints.tools.fill,
                                    borderWidth: 1, borderColor: tints.tools.line,
                                    marginBottom: 20,
                                }}
                            >
                                <Ionicons name="sparkles" size={38} color={tints.tools.ink} />
                            </View>
                            <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 18, color: theme.text, textAlign: 'center', marginBottom: 8 }}>
                                Upload School Calendar
                            </Text>
                            <Text style={{ fontFamily: 'Nunito_400Regular', fontSize: 13.5, lineHeight: 20, color: theme.textSecondary, textAlign: 'center', marginBottom: 28, maxWidth: 300 }}>
                                Pick a screenshot or photo of your university's academic calendar to pull in exam weeks, holidays, and key deadlines automatically.
                            </Text>

                            <TouchableOpacity
                                onPress={pickImage}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel="Choose calendar image from gallery"
                                style={{
                                    width: '100%', height: 52, borderRadius: Radius.xl,
                                    backgroundColor: theme.primary,
                                    borderBottomWidth: 3, borderBottomColor: theme.primaryDark,
                                    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                                }}
                            >
                                <Ionicons name="image-outline" size={20} color="#ffffff" />
                                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 15.5, color: '#ffffff' }}>
                                    Choose from Gallery
                                </Text>
                            </TouchableOpacity>
                            <AiPrivacyNote theme={theme} style={{ marginTop: 16, maxWidth: 320 }} />
                        </View>
                    )}

                    {isProcessing && (
                        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 }}>
                            <ActivityIndicator size="large" color={theme.primary} />
                            <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 16, color: theme.text, marginTop: 16 }}>
                                Reading academic calendar…
                            </Text>
                            <Text style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 13, lineHeight: 19, color: theme.textSecondary, textAlign: 'center', marginTop: 6 }}>
                                {statusNote || 'Extracting dates, event titles, and term sections.'}
                            </Text>
                        </View>
                    )}

                    {scannedMilestones && !isProcessing && (
                        <View style={{ flex: 1 }}>
                            <TouchableOpacity
                                onPress={() => { setScannedMilestones(null); setError(null); }}
                                activeOpacity={0.7}
                                style={{ alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 10 }}
                            >
                                <Ionicons name="refresh" size={15} color={theme.primary} />
                                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 13, color: theme.primary }}>
                                    Rescan Image
                                </Text>
                            </TouchableOpacity>

                            <ScrollView style={{ flex: 1, marginBottom: 14 }} showsVerticalScrollIndicator={false}>
                                {scannedMilestones.map((evt: any) => {
                                    const evtTint = getEventTint(evt.type, isDark);
                                    const dateText = evt.date_end ? `${evt.date} – ${evt.date_end}` : (evt.date || 'Unknown Date');
                                    return (
                                        <TouchableOpacity
                                            key={evt.id}
                                            onPress={() => toggleEvent(evt.id)}
                                            activeOpacity={0.75}
                                            style={{
                                                flexDirection: 'row', alignItems: 'center', gap: 12,
                                                padding: 13, borderRadius: Radius.xl, marginBottom: 9,
                                                backgroundColor: evt.checked ? theme.card : theme.surfaceSecondary,
                                                borderWidth: 1,
                                                borderColor: evt.checked ? evtTint.line : theme.cardBorder,
                                            }}
                                        >
                                            <View
                                                style={{
                                                    width: 24, height: 24, borderRadius: 7,
                                                    alignItems: 'center', justifyContent: 'center',
                                                    backgroundColor: evt.checked ? theme.primary : theme.surface,
                                                    borderWidth: 1.5,
                                                    borderColor: evt.checked ? theme.primary : theme.cardBorder,
                                                }}
                                            >
                                                {evt.checked && <Ionicons name="checkmark" size={15} color="#ffffff" />}
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text
                                                    numberOfLines={2}
                                                    style={{
                                                        fontFamily: 'Nunito_800ExtraBold', fontSize: 14,
                                                        color: evt.checked ? theme.text : theme.textTertiary,
                                                    }}
                                                >
                                                    {evt.title || evt.name || 'Untitled Event'}
                                                </Text>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4, flexWrap: 'wrap' }}>
                                                    <Text style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 12, color: theme.textSecondary }}>
                                                        {dateText}
                                                    </Text>
                                                    <View
                                                        style={{
                                                            paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 6,
                                                            backgroundColor: evtTint.fill,
                                                            borderWidth: 1, borderColor: evtTint.line,
                                                        }}
                                                    >
                                                        <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 10.5, color: evtTint.ink }}>
                                                            {getEventLabel(evt.type)}
                                                        </Text>
                                                    </View>
                                                </View>
                                            </View>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>

                            <TouchableOpacity
                                onPress={handleConfirmImport}
                                activeOpacity={0.8}
                                disabled={selectedCount === 0}
                                style={{
                                    width: '100%', height: 52, borderRadius: Radius.xl,
                                    alignItems: 'center', justifyContent: 'center',
                                    backgroundColor: selectedCount > 0 ? theme.primary : theme.surfaceSecondary,
                                    borderBottomWidth: 3,
                                    borderBottomColor: selectedCount > 0 ? theme.primaryDark : theme.cardBorder,
                                }}
                            >
                                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 15.5, color: selectedCount > 0 ? '#ffffff' : theme.textTertiary }}>
                                    Import {selectedCount} Event{selectedCount === 1 ? '' : 's'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
            </View>
        </Modal>
    );
}
