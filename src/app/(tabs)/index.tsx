import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { BRAND_EMBLEM, renderCtaArt, renderHomeDecor } from '@/art/botanical';
import { CardBack } from '@/components/card';
import { AppText, Art, BalancedText, Button, DreamRow, GlassCard, StatTile, Screen } from '@/components/ui';
import { firstSentence } from '@/i18n/domain';
import { useI18n } from '@/i18n/useI18n';
import { useDreams } from '@/store/DreamsContext';
import { colors, fonts, radius, spacing } from '@/theme';
import { hasCJK } from '@/theme/cjk';
import { fmtRelative, fmtTime, fmtWeekday, greetingKey, isValidTimestamp } from '@/utils/dates';
import { toDreamViews } from '@/utils/dreamView';
import { dreamStats } from '@/utils/stats';

/** CTA card horizontal padding, and the room kept clear for its artwork (bloom + 8 pt margin). */
const CTA_PAD_X = 20;
const CTA_ART_CLEAR = 60;

export default function HomeScreen() {
  const router = useRouter();
  const { dreams } = useDreams();
  const { t, locale } = useI18n();
  const views = useMemo(() => toDreamViews(dreams, locale), [dreams, locale]);
  const recent = useMemo(() => [...views].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3), [views]);
  const stats = dreamStats(dreams);
  const latest = recent[0];
  const quote = views.find((v) => v.rarity === 'legendary') ?? latest;
  const decorXml = useMemo(() => renderHomeDecor(), []);
  const ctaXml = useMemo(() => renderCtaArt(), []);
  const { width } = useWindowDimensions();
  // Chinese CTA copy may use the width up to the artwork's bloom and leaves: the art box is
  // 150 pt wide at right −10, its solid shapes start ≈ 51 pt from the card's right edge, and
  // they sit at the heading's height — so the column ends ≥ 8 pt clear of them (262 pt on a
  // 390 pt-wide iPhone instead of 220). English keeps its designed 220 pt column.
  const ctaCopyWidth = locale === 'zh-Hans' ? Math.max(220, width - spacing.lg * 2 - CTA_PAD_X - CTA_ART_CLEAR) : 220;

  return (
    <Screen decor={<View pointerEvents="none" style={styles.decor}><Art xml={decorXml} /></View>}>
      <View style={styles.top}>
        <View style={styles.brand}>
          <Art xml={BRAND_EMBLEM} width={26} height={26} />
          <AppText style={styles.brandText}>{t.home.brand}</AppText>
        </View>
        <Pressable style={styles.avatar} onPress={() => router.push('/profile')} accessibilityRole="button" accessibilityLabel={t.home.profileA11y} hitSlop={6}>
          <AppText style={styles.avatarText}>D</AppText>
        </Pressable>
      </View>

      <View style={styles.hero}>
        <AppText variant="label" color={colors.textSecondary}>{fmtWeekday(new Date(), locale)}</AppText>
        <AppText variant="hero">
          {t.home[greetingKey()]}{locale === 'zh-Hans' ? '，' : ','}{'\n'}
          <AppText variant="hero" color={colors.nightBloom} style={{ fontFamily: fonts.displayItalic }}>{t.home.dreamer}</AppText>
        </AppText>
        <BalancedText color={colors.textSecondary} style={styles.lede}>{t.home.lede}</BalancedText>
      </View>

      {latest && (
        <Pressable onPress={() => router.push(`/reveal/${latest.id}`)} style={({ pressed }) => [styles.latest, pressed && { opacity: 0.9 }]} accessibilityRole="button" accessibilityLabel={t.home.latestA11y(latest.title)}>
          <CardBack width={54} breathe={false} />
          <View style={styles.latestBody}>
            <AppText variant="label" color={colors.glow}>{t.home.latestBloom}</AppText>
            <AppText style={styles.latestTitle} numberOfLines={1} cjkSize={18}>{latest.title}</AppText>
            <AppText variant="caption" color={colors.textSecondary}>
              {isValidTimestamp(latest.createdAt) ? t.home.recordedAt(fmtRelative(latest.createdAt, new Date(), locale), fmtTime(latest.createdAt, locale)) : t.home.recordedUnknown}
            </AppText>
          </View>
          <View style={styles.pill}><AppText variant="small" color={colors.glow} style={{ fontFamily: fonts.bodySemibold }}>{t.home.reveal}</AppText></View>
        </Pressable>
      )}

      <View style={styles.cta}>
        <View pointerEvents="none" style={styles.ctaArt}><Art xml={ctaXml} /></View>
        <View style={[styles.ctaCopy, { maxWidth: ctaCopyWidth }]}>
          <AppText variant="label" color={colors.textSecondary}>{t.home.beforeItFades}</AppText>
          {/* Chinese: 18 pt Medium in the wider column — one line at the standard text size; if it
              wraps (larger accessibility sizes), it breaks naturally as 昨夜给你 / 留下了什么？. */}
          <BalancedText style={styles.ctaTitle} cjkSize={18} cjkWeight="500">{t.home.ctaTitle}</BalancedText>
          <BalancedText variant="small" color={colors.textSecondary}>{t.home.ctaBody}</BalancedText>
        </View>
        <Button label={t.home.recordDream} icon="pen" onPress={() => router.push('/record')} />
        <Pressable onPress={() => router.push({ pathname: '/record', params: { mode: 'detailed' } })} style={styles.alt} hitSlop={6} accessibilityRole="button">
          <AppText variant="small" color={colors.textSecondary} cjkSize={15}>{t.home.orWrite}<AppText variant="small" color={colors.textSecondary} style={styles.underline} cjkSize={15}>{t.home.detailedEntry}</AppText></AppText>
        </Pressable>
      </View>

      <View style={styles.section}>
        <AppText variant="label" color={colors.textSecondary}>{t.home.yourGarden}</AppText>
        <View style={styles.stats}>
          <StatTile value={stats.total} label={t.stats.dreams} sub={t.stats.thisWeek(stats.thisWeek)} />
          <StatTile value={stats.streak} label={t.stats.nightStreak} spark={stats.week} />
          <StatTile value={stats.rarePlus} label={t.stats.rarePlus} sub={stats.legendary ? t.stats.legendaryCount(stats.legendary) : t.stats.epicCount(stats.epic)} />
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <AppText variant="heading">{t.home.recentDreams}</AppText>
          {views.length > 0 && (
            <Pressable onPress={() => router.push('/collection')} hitSlop={10} accessibilityRole="link">
              <AppText variant="small" color={colors.textSecondary} style={styles.underline}>{t.home.seeAll}</AppText>
            </Pressable>
          )}
        </View>
        {recent.length ? (
          <View>{recent.map((v, i) => <DreamRow key={v.id} dream={v} first={i === 0} onPress={() => router.push(`/reveal/${v.id}`)} titleCjkSize={18} />)}</View>
        ) : (
          <GlassCard><AppText color={colors.textSecondary}>{t.home.empty}</AppText></GlassCard>
        )}
      </View>

      {quote && (
        <View style={styles.quote}>
          <AppText variant="label" color={colors.textSecondary} numberOfLines={2}>{t.home.fromYourGarden(quote.title)}</AppText>
          <AppText style={styles.quoteText} cjkRole="paragraph" cjkSize={15}>“{firstSentence(quote.reflection)}{hasCJK(quote.reflection) ? '。' : '.'}”</AppText>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  decor: { position: 'absolute', top: 0, right: -24, width: 250, height: 300 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandText: { fontFamily: fonts.display, fontSize: 21, color: colors.text },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong },
  avatarText: { fontFamily: fonts.display, fontSize: 19, color: colors.text },
  hero: { gap: 12, paddingTop: 6 },
  lede: { maxWidth: 330, lineHeight: 25 },
  latest: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 14, paddingRight: 16, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(201,232,107,0.22)' },
  latestBody: { flex: 1, minWidth: 0, gap: 3 },
  latestTitle: { fontFamily: fonts.display, fontSize: 21, lineHeight: 24, color: colors.text },
  pill: { minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.glowA16, justifyContent: 'center' },
  cta: { overflow: 'hidden', paddingHorizontal: CTA_PAD_X, paddingTop: 22, paddingBottom: 14, borderRadius: radius.xl, backgroundColor: '#1C2823', borderWidth: 1, borderColor: colors.border, gap: 16 },
  ctaArt: { position: 'absolute', right: -10, top: -6, width: 150, height: 170 },
  ctaCopy: { gap: 8 },
  ctaTitle: { fontFamily: fonts.display, fontSize: 26, lineHeight: 28, color: colors.text },
  alt: { alignSelf: 'center', minHeight: 32, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline', textDecorationColor: colors.borderStrong },
  section: { gap: spacing.sm + 4 },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  stats: { flexDirection: 'row', gap: 10 },
  quote: { paddingTop: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 8 },
  quoteText: { fontFamily: fonts.displayItalic, fontSize: 20, lineHeight: 27, color: colors.text },
});
