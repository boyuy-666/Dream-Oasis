import type { AppLocale } from '@/i18n/locale';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** The exact form every Dream Oasis version stored for timestamps (`Date#toISOString`). */
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
/**
 * True only for a stored timestamp in the exact form Dream Oasis writes that is a real instant.
 * Date parsing alone is not enough: it accepts other forms ("0", "2026-11-17") and silently
 * normalizes impossible dates (2026-02-30T… becomes 2 March), which would fabricate a date. The
 * round trip through `toISOString` rejects any value that `Date` changed.
 */
export function isValidTimestamp(iso: unknown): iso is string {
  if (typeof iso !== 'string' || !ISO_TIMESTAMP.test(iso)) return false;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.toISOString() === iso;
}
export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const DAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const DAYS_LONG_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const zh = (locale: AppLocale) => locale === 'zh-Hans';

// Timestamps (createdAt, draft updatedAt) are shown in the device's local time. `locale`
// defaults to English with unchanged output.
/** "16 Nov" · "11月16日" */
export const fmtShort = (iso: string, locale: AppLocale = 'en') => {
  const d = new Date(iso);
  return zh(locale) ? `${d.getMonth() + 1}月${d.getDate()}日` : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
/** "16 Nov 2026" · "2026年11月16日" */
export const fmtLong = (iso: string, locale: AppLocale = 'en') => {
  const d = new Date(iso);
  return zh(locale) ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
/** Local date of a timestamp in full: "December 2, 2026" · "2026年12月2日" */
export const fmtFullDate = (iso: string, locale: AppLocale = 'en') => {
  const d = new Date(iso);
  return zh(locale) ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` : `${MONTHS_LONG[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
};
/** "Tuesday, 1 December" · "12月1日 星期二" */
export const fmtWeekday = (d: Date, locale: AppLocale = 'en') =>
  (zh(locale) ? `${d.getMonth() + 1}月${d.getDate()}日 ${DAYS_LONG_ZH[d.getDay()]}` : `${DAYS_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`);
/** "3:41 PM" · "15:41" */
export function fmtTime(iso: string, locale: AppLocale = 'en') {
  const d = new Date(iso); const h = d.getHours(); const m = String(d.getMinutes()).padStart(2, '0');
  return zh(locale) ? `${String(h).padStart(2, '0')}:${m}` : `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}
/** "Today" / "Yesterday" / "Wed 2 Dec" / "2 Dec" · 今天 / 昨天 / 周三 12月2日 / 12月2日 */
export function fmtRelative(iso: string, now = new Date(), locale: AppLocale = 'en') {
  const diff = Math.round((startOfDay(now).getTime() - startOfDay(new Date(iso)).getTime()) / 86_400_000);
  if (diff === 0) return zh(locale) ? '今天' : 'Today';
  if (diff === 1) return zh(locale) ? '昨天' : 'Yesterday';
  const d = new Date(iso);
  if (diff > 1 && diff < 7) return zh(locale) ? `${DAYS_ZH[d.getDay()]} ${d.getMonth() + 1}月${d.getDate()}日` : `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return fmtShort(iso, locale);
}
/** Time-of-day greeting key; the text comes from the locale's messages. */
export function greetingKey(now = new Date()): 'greetingNight' | 'greetingMorning' | 'greetingAfternoon' | 'greetingEvening' {
  const h = now.getHours();
  return h < 5 ? 'greetingNight' : h < 12 ? 'greetingMorning' : h < 18 ? 'greetingAfternoon' : 'greetingEvening';
}
export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 5 ? 'Still awake' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
