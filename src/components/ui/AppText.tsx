import React from 'react';
import { StyleSheet, Text, TextProps } from 'react-native';

import { colors, type } from '@/theme';
import { childrenText, cjkDominantScript, CjkRole, cjkTextStyle, CJK_VARIANT_WEIGHT, type CjkWeight } from '@/theme/cjk';

type Variant = keyof typeof type;

interface Props extends TextProps {
  variant?: Variant;
  color?: string;
  center?: boolean;
  /**
   * How CJK text in this element is used (title / paragraph / ui). Only affects text that
   * contains Chinese, Japanese or Korean characters; the default is derived from the style.
   */
  cjkRole?: CjkRole;
  /**
   * CJK point size for this element when a specific layout needs one (e.g. a heading that must
   * stay on one line). Ignored for Latin text, so English typography is unchanged.
   */
  cjkSize?: number;
  /** Chinese weight for this element (e.g. Medium for a feature heading); ignored for Latin text. */
  cjkWeight?: CjkWeight;
}

/**
 * Night Garden text. Text written mainly in Chinese, Japanese or Korean automatically switches
 * to the CJK typography (that script's iOS system font, no italic, no letter spacing,
 * comfortable line height); Latin and mostly-Latin text keeps Instrument Serif / Instrument Sans
 * exactly as designed.
 */
export function AppText({ variant = 'body', color = colors.text, center, style, cjkRole, cjkSize, cjkWeight, children, ...rest }: Props) {
  const base = [type[variant], { color }, center && { textAlign: 'center' as const }, style];
  const script = cjkDominantScript(childrenText(children));
  return (
    <Text {...rest} style={script ? cjkTextStyle(StyleSheet.flatten(base) ?? {}, cjkRole, script, cjkSize, cjkWeight ?? CJK_VARIANT_WEIGHT[variant]) : base}>
      {children}
    </Text>
  );
}
