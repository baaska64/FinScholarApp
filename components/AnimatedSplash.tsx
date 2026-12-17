import React, { useEffect, useRef } from 'react';
import {
  View,
  Image,
  Text,
  Dimensions,
  StyleSheet,
  StatusBar,
} from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withDelay,
  withSequence,
  withRepeat,
  interpolateColor,
  Easing,
  runOnJS,
} from 'react-native-reanimated';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const HERO_FIN = require('../assets/images/fin-hero-2d.png');

interface AnimatedSplashProps {
  onFinish: () => void;
  /** Whether fonts, theme, and initial setup have all finished loading. */
  ready?: boolean;
  /** Gates the Nunito wordmark fade-in so system Roboto never flashes first. */
  fontsReady?: boolean;
}

/** Snappy floor (~1.0s) so launch feels polished without delaying access in class. */
const MIN_VISIBLE_MS = 1050;

export default function AnimatedSplash({
  onFinish,
  ready = true,
  fontsReady = true,
}: AnimatedSplashProps) {
  const exitStarted = useRef(false);
  const introDoneAt = useRef(Date.now() + MIN_VISIBLE_MS);

  // Start on exact #3991f6 (matching app.json native splash) and settle into
  // FinScholar's deeper Brand Azure (#1c5ed0) so the handoff never cuts colors.
  const bgMorph = useSharedValue(0);

  const mascotScale = useSharedValue(0.88);
  const mascotOpacity = useSharedValue(0);
  const mascotFloat = useSharedValue(0);
  const glowScale = useSharedValue(0.75);

  const wordmarkOpacity = useSharedValue(0);
  const wordmarkY = useSharedValue(16);

  const barWidth = useSharedValue(0);

  const overallOpacity = useSharedValue(1);
  const overallLift = useSharedValue(0);
  const overallScale = useSharedValue(1);

  useEffect(() => {
    bgMorph.value = withDelay(
      80,
      withTiming(1, { duration: 540, easing: Easing.inOut(Easing.quad) })
    );

    mascotOpacity.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.quad) });
    mascotScale.value = withSpring(1, { damping: 14, stiffness: 130, mass: 0.85 });
    glowScale.value = withSpring(1, { damping: 12, stiffness: 70 });

    const floatTimer = setTimeout(() => {
      mascotFloat.value = withRepeat(
        withSequence(
          withTiming(-6, { duration: 1300, easing: Easing.inOut(Easing.ease) }),
          withTiming(4, { duration: 1300, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
    }, 360);

    barWidth.value = withDelay(260, withSpring(52, { damping: 13, stiffness: 95 }));

    return () => clearTimeout(floatTimer);
  }, []);

  // Reveal the wordmark only once Nunito is loaded so Roboto never flashes.
  useEffect(() => {
    if (!fontsReady) return;
    wordmarkOpacity.value = withDelay(160, withTiming(1, { duration: 300, easing: Easing.out(Easing.quad) }));
    wordmarkY.value = withDelay(160, withSpring(0, { damping: 15, stiffness: 120 }));
  }, [fontsReady]);

  useEffect(() => {
    if (!ready || exitStarted.current) return;
    const wait = Math.max(0, introDoneAt.current - Date.now());
    const timeout = setTimeout(() => {
      if (exitStarted.current) return;
      exitStarted.current = true;
      overallOpacity.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) });
      overallLift.value = withTiming(-20, { duration: 280, easing: Easing.out(Easing.cubic) });
      overallScale.value = withTiming(1.02, { duration: 280, easing: Easing.out(Easing.cubic) }, () => {
        runOnJS(onFinish)();
      });
    }, wait);
    return () => clearTimeout(timeout);
  }, [ready]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: overallOpacity.value,
    backgroundColor: interpolateColor(bgMorph.value, [0, 1], ['#3991f6', '#1c5ed0']),
    transform: [{ translateY: overallLift.value }, { scale: overallScale.value }],
  }));

  const mascotStyle = useAnimatedStyle(() => ({
    opacity: mascotOpacity.value,
    transform: [{ scale: mascotScale.value }, { translateY: mascotFloat.value }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: glowScale.value }],
  }));

  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmarkOpacity.value,
    transform: [{ translateY: wordmarkY.value }],
  }));

  const barStyle = useAnimatedStyle(() => ({
    width: barWidth.value,
  }));

  const heroSize = Math.min(SCREEN_W * 0.48, 210);
  const glowSize = Math.min(SCREEN_W * 0.85, 340);

  return (
    <Animated.View style={[styles.container, containerStyle]}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Subtle ambient geometric rings — matches FinScholar Brand Band */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -90,
          right: -70,
          width: 240,
          height: 240,
          borderRadius: 120,
          backgroundColor: 'rgba(255,255,255,0.06)',
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          bottom: -110,
          left: -90,
          width: 260,
          height: 260,
          borderRadius: 130,
          backgroundColor: 'rgba(10,36,99,0.22)',
        }}
      />

      <View style={styles.content}>
        {/* Studio radial backlight behind Fin */}
        <View style={{ width: heroSize, height: heroSize, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            pointerEvents="none"
            style={[
              { position: 'absolute', width: glowSize, height: glowSize },
              glowStyle,
            ]}
          >
            <Svg width={glowSize} height={glowSize} viewBox="0 0 300 300">
              <Defs>
                <RadialGradient id="splashBloom" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor="#8ce0ff" stopOpacity="0.45" />
                  <Stop offset="55%" stopColor="#4eb2ff" stopOpacity="0.16" />
                  <Stop offset="100%" stopColor="#1c5ed0" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx="150" cy="150" r="150" fill="url(#splashBloom)" />
            </Svg>
          </Animated.View>

          <Animated.View style={mascotStyle}>
            <Image
              source={HERO_FIN}
              style={{ width: heroSize, height: heroSize }}
              resizeMode="contain"
            />
          </Animated.View>
        </View>

        {/* Wordmark — gated on fontsReady so Nunito renders on the very first frame */}
        <Animated.View style={[styles.wordmark, wordmarkStyle]}>
          {fontsReady ? (
            <>
              <Text style={styles.title}>FinScholar</Text>
              <Text style={styles.subtitle}>Your calm academic companion</Text>
            </>
          ) : null}
        </Animated.View>
      </View>

      <View style={styles.bottomContainer}>
        <Animated.View style={[styles.accentBar, barStyle]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    backgroundColor: '#3991f6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: Math.min(SCREEN_H * 0.05, 40),
  },
  wordmark: {
    alignItems: 'center',
    marginTop: 12,
    minHeight: 72,
  },
  title: {
    fontFamily: 'Nunito_900Black',
    fontSize: 36,
    color: '#ffffff',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: 'Nunito_600SemiBold',
    fontSize: 15,
    color: 'rgba(255,255,255,0.84)',
    marginTop: 5,
    textAlign: 'center',
  },
  bottomContainer: {
    position: 'absolute',
    bottom: 48,
    width: '100%',
    alignItems: 'center',
  },
  accentBar: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.32)',
  },
});
