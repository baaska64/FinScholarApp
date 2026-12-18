import React, { memo, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Image, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import * as MediaLibrary from 'expo-media-library';
import KeyboardSheet from '@/components/ui/KeyboardSheet';
import { AlertService } from '@/components/CustomAlert';
import { getTheme, getTints, Radius } from '@/constants/Theme';
import SchedulePoster, { PosterFormat, posterOutputSize } from './SchedulePoster';

interface ExportSheetProps {
    visible: boolean;
    onClose: () => void;
    isDark: boolean;
    classes: any[];
    termName: string;
    yearName: string;
    termRangeLabel: string;
}

type Shot = { uri: string; width: number; height: number };

const FORMATS: { key: PosterFormat; title: string; body: string; icon: any }[] = [
    { key: 'week', title: 'Week grid', body: 'Every class on one page', icon: 'grid-outline' },
    { key: 'lockscreen', title: 'Lock screen', body: 'Sized as a phone wallpaper', icon: 'phone-portrait-outline' },
];

/**
 * Save the timetable as a picture.
 *
 * The poster is mounted off screen only while a capture is running and is
 * dropped straight after, as the old export's was (see APP_CONTEXT, Schedule
 * Performance). Each format/theme is captured once per opening and reused;
 * the temporary files are released when the sheet closes.
 */
function ExportSheet({ visible, onClose, isDark, classes, termName, yearName, termRangeLabel }: ExportSheetProps) {
    const theme = getTheme(isDark);
    const tints = getTints(isDark);
    const { width: screenW } = useWindowDimensions();
    const [format, setFormat] = useState<PosterFormat>('week');
    const [dark, setDark] = useState(isDark);
    const [shots, setShots] = useState<Record<string, Shot>>({});
    const [rendering, setRendering] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const posterRef = useRef<View>(null);

    const id = `${format}-${dark ? 'dark' : 'light'}`;
    const shot = shots[id];

    // Start each opening in the app's own theme, and forget the last opening's pictures.
    useEffect(() => {
        if (visible) {
            setDark(isDark);
            setError(null);
        } else {
            Object.values(shots).forEach((s) => { try { releaseCapture(s.uri); } catch {} });
            setShots({});
            setRendering(null);
        }
    }, [visible]);

    // A picture for the current choice, rendered on demand.
    useEffect(() => {
        if (visible && !shots[id] && rendering !== id) {
            setError(null);
            setRendering(id);
        }
    }, [visible, id, shots[id]]);

    const capture = async () => {
        const target = rendering;
        if (!target || !posterRef.current) return;
        const [fmt] = target.split('-') as [PosterFormat];
        const size = posterOutputSize(classes, fmt);
        try {
            const uri = await captureRef(posterRef, {
                format: 'png',
                quality: 1,
                result: 'tmpfile',
                width: size.width,
                height: size.height,
            });
            setShots((prev) => ({ ...prev, [target]: { uri, ...size } }));
        } catch (e: any) {
            setError(e?.message || 'Could not draw the picture.');
        } finally {
            // Drop the poster tree the moment it has been captured.
            setRendering((cur) => (cur === target ? null : cur));
        }
    };

    const save = async () => {
        if (!shot || saving) return;
        setSaving(true);
        try {
            // Android 13+ saves into MediaStore with no permission at all; the
            // READ_MEDIA_* permissions are blocked in app.json (Play's photo
            // policy), so only older Androids ask, and only for write access.
            const needsWrite = Platform.OS !== 'android' || Number(Platform.Version) < 33;
            const status = needsWrite ? (await MediaLibrary.requestPermissionsAsync(true)).status : 'granted';
            if (status !== 'granted') {
                AlertService.alert('Photos access needed', 'Allow FinScholar to add photos so it can save your schedule.');
                return;
            }
            await MediaLibrary.saveToLibraryAsync(shot.uri);
            onClose();
            AlertService.alert('Saved to Photos', format === 'lockscreen'
                ? 'Set it as your lock screen from your gallery to see your week at a glance.'
                : 'Your schedule is in your photo gallery.');
        } catch (e: any) {
            AlertService.alert('Could not save', e?.message || 'Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const previewW = Math.min(screenW - 64, 360);
    const expected = posterOutputSize(classes, format);
    const aspect = expected.height / expected.width;
    // A wallpaper is tall and narrow; give it a little more height so its rows are readable.
    const previewH = Math.min(previewW * aspect, format === 'lockscreen' ? 430 : 380);
    const [rFormat, rTheme] = (rendering || '').split('-') as [PosterFormat, string];

    return (
        <>
            {/* Off screen, and only while capturing. */}
            {visible && rendering && (
                <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, opacity: 0, zIndex: -1 }}>
                    <SchedulePoster
                        key={rendering}
                        ref={posterRef}
                        format={rFormat}
                        dark={rTheme === 'dark'}
                        classes={classes}
                        termName={termName}
                        yearName={yearName}
                        termRangeLabel={termRangeLabel}
                        onReady={capture}
                    />
                </View>
            )}

            <KeyboardSheet
                visible={visible}
                onClose={onClose}
                title="Save as picture"
                subtitle="A clean image of your timetable"
                icon="image-outline"
                tint={tints.tools}
                footer={
                    <TouchableOpacity
                        onPress={save}
                        disabled={!shot || saving}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !shot || saving, busy: saving }}
                        style={{
                            height: 52, borderRadius: Radius.xl, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
                            backgroundColor: theme.primary, opacity: !shot || saving ? 0.55 : 1,
                        }}
                    >
                        {saving ? <ActivityIndicator color="#ffffff" /> : <Ionicons name="download-outline" size={19} color="#ffffff" />}
                        <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 15.5, color: '#ffffff' }}>Save to Photos</Text>
                    </TouchableOpacity>
                }
            >
                <View style={{ flexDirection: 'row', gap: 10 }}>
                    {FORMATS.map((f) => {
                        const active = f.key === format;
                        return (
                            <TouchableOpacity
                                key={f.key}
                                onPress={() => setFormat(f.key)}
                                activeOpacity={0.8}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: active }}
                                style={{
                                    flex: 1, padding: 12, borderRadius: Radius.xl,
                                    backgroundColor: active ? tints.schedule.fill : theme.surfaceSecondary,
                                    borderWidth: 1.5, borderColor: active ? theme.primary : 'transparent',
                                }}
                            >
                                <Ionicons name={f.icon} size={20} color={active ? theme.primary : theme.textSecondary} />
                                <Text style={{ fontFamily: 'Nunito_900Black', fontSize: 14, color: theme.text, marginTop: 6 }}>{f.title}</Text>
                                <Text style={{ fontFamily: 'Nunito_600SemiBold', fontSize: 11.5, color: theme.textSecondary, marginTop: 1 }}>{f.body}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
                    <Text style={{ flex: 1, fontFamily: 'Nunito_800ExtraBold', fontSize: 12.5, color: theme.textSecondary }}>Theme</Text>
                    <View style={{ flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: theme.surfaceSecondary }}>
                        {[false, true].map((d) => {
                            const active = d === dark;
                            return (
                                <TouchableOpacity
                                    key={String(d)}
                                    onPress={() => setDark(d)}
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected: active }}
                                    style={{
                                        flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, height: 32, borderRadius: 9,
                                        backgroundColor: active ? (isDark ? '#2b3342' : '#ffffff') : 'transparent',
                                    }}
                                >
                                    <Ionicons name={d ? 'moon-outline' : 'sunny-outline'} size={14} color={active ? theme.text : theme.textTertiary} />
                                    <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 12.5, color: active ? theme.text : theme.textTertiary }}>{d ? 'Dark' : 'Light'}</Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>

                <View style={{
                    marginTop: 14, height: previewH + 24, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: theme.surfaceSecondary, borderWidth: 1, borderColor: theme.cardBorder,
                }}>
                    {shot ? (
                        <View style={{ width: previewH / aspect, height: previewH, borderRadius: format === 'lockscreen' ? 18 : 10, overflow: 'hidden' }}>
                            <Image
                                source={{ uri: shot.uri }}
                                style={{ width: previewH / aspect, height: previewH }}
                                resizeMode="contain"
                                accessibilityLabel={`Preview of the ${format === 'week' ? 'week grid' : 'lock screen'} picture`}
                            />
                            {/* A stand-in clock, only in the preview: the empty top of the
                                wallpaper is the lock screen's, and without one it just
                                looks like a gap. */}
                            {format === 'lockscreen' && (
                                <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: previewH * 0.1, left: 0, right: 0, alignItems: 'center' }}>
                                    <Text allowFontScaling={false} style={{ fontFamily: 'Nunito_700Bold', fontSize: previewH * 0.11, color: 'rgba(255,255,255,0.92)', letterSpacing: -1 }}>
                                        {new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '')}
                                    </Text>
                                    <Text allowFontScaling={false} style={{ fontFamily: 'Nunito_700Bold', fontSize: previewH * 0.03, color: 'rgba(255,255,255,0.85)' }}>
                                        {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                    </Text>
                                </View>
                            )}
                        </View>
                    ) : error ? (
                        <View style={{ alignItems: 'center', paddingHorizontal: 20 }}>
                            <Ionicons name="alert-circle-outline" size={22} color={tints.danger.ink} />
                            <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 12.5, color: theme.textSecondary, textAlign: 'center', marginTop: 6 }}>{error}</Text>
                            <TouchableOpacity onPress={() => { setError(null); setRendering(id); }} style={{ marginTop: 10 }}>
                                <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 13, color: theme.primary }}>Try again</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <ActivityIndicator color={theme.primary} />
                    )}
                </View>
                <Text style={{ fontFamily: 'Nunito_700Bold', fontSize: 11.5, color: theme.textTertiary, textAlign: 'center', marginTop: 8 }}>
                    {expected.width} × {expected.height} px · PNG
                </Text>
            </KeyboardSheet>
        </>
    );
}

export default memo(ExportSheet);
