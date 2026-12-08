import type { AppLocale } from './locale';

const number = (value: number, digits: number, locale: AppLocale) =>
  value.toLocaleString(locale === 'zh-Hans' ? 'zh-CN' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/**
 * Human storage sizes in decimal units (as iOS Settings shows them): ≥ 1 GB as GB with one
 * decimal ("69.2 GB"), smaller sizes as whole MB ("190 MB", "47 MB"), under 1 MB as "<1 MB".
 */
export function formatStorage(bytes: number, locale: AppLocale = 'en'): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes >= 1e9) return `${number(bytes / 1e9, 1, locale)} GB`;
  if (bytes >= 1e6) return `${number(Math.round(bytes / 1e6), 0, locale)} MB`;
  return '<1 MB';
}

/** Recording timer: MM:SS, e.g. 00:01, 00:59, 01:00 (whole seconds elapsed, never negative). */
export function formatClock(ms: number): string {
  const s = Math.floor(Math.max(0, Number.isFinite(ms) ? ms : 0) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
