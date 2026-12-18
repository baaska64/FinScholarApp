import React from 'react';
import { View, Text, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/**
 * The one line every AI feature shows before anything is sent. The AI edge
 * functions pass the photo or text to Google Gemini; on the Gemini free tier
 * Google may use that input to improve its products, so students should know
 * before they hit scan. Keep this wording in step with the Privacy Policy and
 * the Play Console Data safety form (docs/SESSION_HANDOFF.md).
 */
export const AI_PRIVACY_NOTE =
    'Photos and text you send here are processed by Google Gemini AI and may be used by Google to improve its services. Leave out anything personal.';

export default function AiPrivacyNote({ theme, style }: { theme: any; style?: ViewStyle }) {
    return (
        <View
            accessible
            accessibilityLabel={AI_PRIVACY_NOTE}
            style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 7, paddingHorizontal: 2, ...style }}
        >
            <Ionicons name="shield-checkmark-outline" size={14} color={theme.textTertiary} style={{ marginTop: 1.5 }} />
            <Text style={{ flex: 1, fontFamily: 'Nunito_600SemiBold', fontSize: 11.5, lineHeight: 16, color: theme.textTertiary }}>
                {AI_PRIVACY_NOTE}
            </Text>
        </View>
    );
}
