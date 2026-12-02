import React, { useState } from 'react';
import { type TextLayoutEvent, useWindowDimensions } from 'react-native';

import { applyBreakHints, hasBreakHints } from '@/i18n/lineBreak';
import { AppText } from './AppText';

type Props = Omit<React.ComponentProps<typeof AppText>, 'children' | 'onTextLayout'> & { children: string };

/**
 * AppText for a short catalogue text with preferred break hints (i18n/lineBreak.ts). It renders
 * the text as is; if the device actually wraps it, it re-renders it broken at its hints, so the
 * lines split at natural points instead of leaving one or two glyphs alone. Measured again when
 * the text, the window width or the accessibility text size changes. Texts without hints behave
 * exactly like AppText.
 */
export function BalancedText({ children, ...rest }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const key = `${children}|${width}|${fontScale}`;
  const [wrappedKey, setWrappedKey] = useState<string | null>(null);
  const hinted = hasBreakHints(children);
  const wrapped = hinted && wrappedKey === key;
  const onTextLayout = (e: TextLayoutEvent) => {
    if (hinted && !wrapped && e.nativeEvent.lines.length > 1) setWrappedKey(key);
  };
  return (
    <AppText {...rest} onTextLayout={hinted ? onTextLayout : undefined}>
      {wrapped ? applyBreakHints(children) : children}
    </AppText>
  );
}
