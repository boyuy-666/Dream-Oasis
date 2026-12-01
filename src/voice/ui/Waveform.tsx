import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { colors } from '@/theme';

import { LEVEL_HISTORY } from '../audio/recordingSession';

const BAR_GAP = 3;

/**
 * Live waveform of the microphone input: one bar per ~25 ms of captured audio (newest on the
 * right), heights straight from the recording session's measured levels. Nothing is animated
 * when there is no sound, so it never pretends to listen.
 */
export function Waveform({ levels, height = 72 }: { levels: number[]; height?: number }) {
  const bars = levels.length >= LEVEL_HISTORY ? levels.slice(-LEVEL_HISTORY) : [...new Array<number>(LEVEL_HISTORY - levels.length).fill(0), ...levels];
  const peak = levels.length ? Math.max(...levels.slice(-8)) : 0;
  return (
    <View
      style={[styles.wave, { height }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Microphone level"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(peak * 100) }}
    >
      {bars.map((level, i) => (
        <View
          key={i}
          style={[
            styles.bar,
            {
              height: Math.max(3, Math.round(level * height)),
              opacity: 0.35 + 0.65 * (i / (LEVEL_HISTORY - 1)),
            },
          ]}
        />
      ))}
    </View>
  );
}

const glowXml = (size: number) => `<svg viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
<defs><radialGradient id="g" cx="50%" cy="50%" r="50%">
<stop offset="0%" stop-color="${colors.glow}" stop-opacity="0.55"/>
<stop offset="45%" stop-color="${colors.glow}" stop-opacity="0.16"/>
<stop offset="100%" stop-color="${colors.glow}" stop-opacity="0"/>
</radialGradient></defs><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="url(#g)"/></svg>`;

/**
 * Calm "working" indicator: a slowly breathing radial glow (native-driver animation). It shows
 * that work is in progress, never how much; it is static when Reduce Motion is on.
 */
export function ProcessingGlow({ size = 132 }: { size?: number }) {
  const [breath] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!alive || reduced) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]));
      loop.start();
    }).catch(() => {});
    return () => { alive = false; loop?.stop(); };
  }, [breath]);
  return (
    <View style={[styles.glowWrap, { width: size, height: size }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Animated.View style={{ opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }), transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1.04] }) }] }}>
        <SvgXml xml={glowXml(size)} width={size} height={size} />
      </Animated.View>
      <View style={styles.seed} />
    </View>
  );
}

const styles = StyleSheet.create({
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: BAR_GAP, alignSelf: 'stretch' },
  bar: { flex: 1, borderRadius: 2, backgroundColor: colors.glow },
  glowWrap: { alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  seed: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: colors.mothPaper },
});
