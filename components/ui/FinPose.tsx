import React from 'react';
import { View, Image, ImageSourcePropType } from 'react-native';

/**
 * Fin, drawn on the one model the app uses everywhere new: `fin-hero-2d.png`
 * (the icon, splash and welcome Fin) plus poses generated against it on the
 * same 640×640 canvas. The older `happy`/`studying`/`sleeping`/`confused`
 * PNGs are a differently drawn Fin with props baked in; a screen that mixes
 * the two shows two characters.
 *
 * Props such as question marks or "zzz" never go in the art — a screen draws
 * them in UI if it wants them.
 */
export type FinPoseName = 'wave' | 'think' | 'point' | 'cheer' | 'puzzled' | 'rest';

const SOURCES: Record<FinPoseName, ImageSourcePropType> = {
    wave: require('../../assets/images/fin-hero-2d.png'),
    think: require('../../assets/images/fin-think.png'),
    point: require('../../assets/images/fin-point.png'),
    cheer: require('../../assets/images/fin-cheer.png'),
    puzzled: require('../../assets/images/fin-puzzled.png'),
    rest: require('../../assets/images/fin-rest.png'),
};

const POSES = Object.keys(SOURCES) as FinPoseName[];

/**
 * The union of every pose's alpha bounding box on the shared canvas, so Fin is
 * sized by his visible pixels (not PNG padding) and a pose swap never shifts
 * or clips him.
 */
export const FIN_CROP = { origW: 640, origH: 640, trimW: 442, trimH: 600, offsetX: 99, offsetY: 20 };

/** Width Fin occupies at a given height. */
export function finWidthFor(height: number): number {
    return Math.round(FIN_CROP.trimW * (height / FIN_CROP.trimH));
}

interface FinPoseProps {
    pose: FinPoseName;
    /** Height of Fin's visible pixels, in dp. */
    height: number;
    /**
     * Keep every pose mounted and toggle opacity. Needed where the pose changes
     * on a tap: on Android, swapping one `Image`'s `source` blanks it for a
     * frame while the new bitmap decodes, which reads as Fin blinking out.
     * Static screens leave it off and mount one image.
     */
    swappable?: boolean;
}

export default function FinPose({ pose, height, swappable = false }: FinPoseProps) {
    const scale = height / FIN_CROP.trimH;
    const imageStyle = {
        position: 'absolute' as const,
        width: FIN_CROP.origW * scale,
        height: FIN_CROP.origH * scale,
        left: -FIN_CROP.offsetX * scale,
        top: -FIN_CROP.offsetY * scale,
    };
    return (
        <View
            style={{ width: finWidthFor(height), height, overflow: 'hidden' }}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
        >
            {(swappable ? POSES : [pose]).map((key) => (
                <Image
                    key={key}
                    source={SOURCES[key]}
                    style={{ ...imageStyle, opacity: key === pose ? 1 : 0 }}
                    resizeMode="stretch"
                    accessible={false}
                />
            ))}
        </View>
    );
}
