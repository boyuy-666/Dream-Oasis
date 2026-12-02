import React, { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { colors } from '@/theme';

import { barsAdded, shapeWaveform, WAVEFORM_BARS } from './waveformShape';

const BAR_GAP = 4;
/** A silent bar keeps this share of the height: a calm, near-flat baseline. */
const BASELINE = 0.05;

/** Tracks the system Reduce Motion setting. */
function useReduceMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((r) => { if (alive) setReduced(r); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { alive = false; sub.remove(); };
  }, []);
  return reduced;
}

/**
 * Live waveform of the microphone input. Bar heights come straight from the recording session's
 * measured levels (see shapeWaveform): silence settles to a flat baseline and nothing moves
 * without sound. Between updates the bars glide left by the amount of new audio (one native-driver
 * animation per update); with Reduce Motion they simply update in place. Bars are scaled with a
 * transform, so updates never trigger layout.
 */
function WaveformView({ levels, capturedMs, height = 84, label }: { levels: number[]; capturedMs: number; height?: number; label: string }) {
  const reduceMotion = useReduceMotion();
  const [width, setWidth] = useState(0);
  const [offset] = useState(() => new Animated.Value(0));
  const lastMs = useRef(capturedMs);
  const bars = shapeWaveform(levels, WAVEFORM_BARS);
  const pitch = width > 0 ? (width + BAR_GAP) / WAVEFORM_BARS : 0;

  useEffect(() => {
    const added = barsAdded(lastMs.current, capturedMs);
    lastMs.current = capturedMs;
    if (reduceMotion || added === 0 || pitch === 0) return;
    offset.setValue(added * pitch);
    const anim = Animated.timing(offset, { toValue: 0, duration: 100, easing: Easing.linear, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [capturedMs, pitch, reduceMotion, offset]);

  const peak = Math.max(0, ...bars.slice(-4));
  return (
    <View
      style={[styles.wave, { height }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(peak * 100) }}
    >
      <Animated.View style={[styles.row, { height, transform: [{ translateX: offset }] }]}>
        {bars.map((v, i) => (
          <View
            key={i}
            style={[
              styles.bar,
              {
                height,
                opacity: 0.4 + 0.6 * (i / (WAVEFORM_BARS - 1)),
                transform: [{ scaleY: Math.max(BASELINE, v) }],
              },
            ]}
          />
        ))}
      </Animated.View>
    </View>
  );
}

/** Re-renders only when new audio arrived (not on timer-only updates). */
export const Waveform = memo(WaveformView, (a, b) => a.capturedMs === b.capturedMs && a.levels.length === b.levels.length && a.label === b.label && a.height === b.height);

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
  wave: { alignSelf: 'stretch', overflow: 'hidden', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: BAR_GAP },
  bar: { flex: 1, borderRadius: 3, backgroundColor: colors.glow },
  glowWrap: { alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  seed: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: colors.mothPaper },
});
