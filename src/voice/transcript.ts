/**
 * Pure helpers for turning raw Whisper output into text the user reviews, and for adding the
 * confirmed text to a dream without replacing anything already written. No React Native imports.
 */

/** Words Whisper puts in brackets/parentheses for sounds that are not speech. */
const NON_SPEECH_WORDS = [
  'blank_audio', 'blank audio', 'silence', 'music', 'applause', 'laughter', 'laughs', 'laughing', 'inaudible',
  'noise', 'background noise', 'no speech', 'sighs', 'coughs', 'breathing',
  '音乐', '掌声', '笑声', '笑', '静音', '无声', '杂音', '噪音', '音樂', '掌聲', '笑聲', '靜音', '無聲', '雜音', '噪音',
];

const BRACKETED = /\[[^\]]*\]|【[^】]*】/g;
const PARENTHESISED = /[(（]\s*([^()（）]{1,40}?)\s*[)）]/g;
const MUSIC_SIGNS = /[♪♫♬♩]+/g;

/**
 * Removes Whisper's non-speech annotations (`[BLANK_AUDIO]`, `[Music]`, `(silence)`, `（音乐）`, ♪)
 * and tidies whitespace. Ordinary parentheses in speech are kept.
 */
export function cleanTranscript(raw: string): string {
  return raw
    .replace(BRACKETED, ' ')
    .replace(PARENTHESISED, (whole, inner: string) => (NON_SPEECH_WORDS.includes(inner.trim().toLowerCase()) ? ' ' : whole))
    .replace(MUSIC_SIGNS, ' ')
    .replace(/[ \t 　]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

/** True when the text contains at least one letter or digit in any script. */
export function hasMeaningfulText(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

/** Phrases Whisper is known to invent from silence or noise (subtitle credits, video outros). */
const HALLUCINATION_PHRASES = [
  'thank you for watching', 'thanks for watching', 'please subscribe', 'subscribe to my channel', 'like and subscribe',
  'see you in the next video', 'see you next time', 'subtitles by', 'transcribed by', 'amara.org',
  '字幕由', '字幕志愿者', '中文字幕', '谢谢观看', '感谢观看', '谢谢收看', '请不吝点赞', '点赞订阅', '订阅转发', '打赏支持', '明镜与点点',
  '謝謝觀看', '感謝觀看', '請不吝點贊', '字幕志願者',
];
/** Whole transcripts that are common inventions on short or silent audio. */
const HALLUCINATION_WHOLE = ['you', 'thank you', 'thanks', 'bye', 'bye bye', 'okay', '谢谢', '謝謝', '嗯'];

const comparable = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/g, ' ').trim();

/**
 * True when the transcript looks like a known Whisper invention. It is only a hint for a
 * warning; the user always decides what to keep.
 */
export function looksLikeHallucination(text: string): boolean {
  const c = comparable(text);
  if (!c) return false;
  if (HALLUCINATION_WHOLE.includes(c)) return true;
  const compact = c.replace(/\s+/g, '');
  return HALLUCINATION_PHRASES.some((p) => {
    const phrase = comparable(p);
    return c.includes(phrase) || compact.includes(phrase.replace(/\s+/g, ''));
  });
}

/**
 * Appends confirmed dictation to existing dream text. The existing text is kept exactly as it
 * is; the addition is trimmed and starts a new paragraph unless the text is empty or already
 * ends with a blank line. Returns `existing` unchanged when there is nothing to add.
 */
export function appendTranscript(existing: string, addition: string): string {
  const add = addition.trim();
  if (!add) return existing;
  if (!existing.trim()) return add;
  if (/\n[ \t]*\n[ \t]*$/.test(existing)) return existing + add;
  if (/\n[ \t]*$/.test(existing)) return `${existing}\n${add}`;
  return `${existing}\n\n${add}`;
}

/**
 * Adds confirmed dictation to a form's dream text, leaving every other field (title, moods,
 * date, people, tags…) untouched. Returns the same object when there is nothing to add.
 */
export function addDictationToForm<T extends { text: string }>(form: T, transcript: string): T {
  const text = appendTranscript(form.text, transcript);
  return text === form.text ? form : { ...form, text };
}
