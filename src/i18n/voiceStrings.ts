/**
 * Every user-facing string of the voice feature (sheet, Speak button, Settings language row), in
 * each UI locale. Setup copy never names specific recognition languages, so adding one later
 * needs no copy change. Error text is chosen by `VoiceErrorCode`, never from English messages.
 */
import type { VoiceErrorCode } from '@/voice/errors';

import type { AppLocale } from './locale';

export interface VoiceStrings {
  sheetTitle: string;
  closeA11y: string;
  privacy: string;
  speak: string;
  speakA11y: string;
  speakHint: string;
  addedAnnouncement: string;

  starting: string;
  busyCleanupTitle: string;
  busyCleanupBody: string;
  busyMicTitle: string;
  busyMicBody: string;
  busyTranscriptionTitle: string;
  busyTranscriptionBody: string;
  tryAgain: string;
  close: string;
  backToWriting: string;

  setupTitle: string;
  setupTitleAgain: string;
  setupBody: string;
  setupEvicted: string;
  setupDamaged: string;
  setupNote: string;
  download: (size: string) => string;
  maybeLater: string;
  available: (size: string) => string;
  handwriting: string;
  checkingModel: string;
  downloadingTitle: string;
  downloadingBody: string;
  progress: (done: string, total: string) => string;
  progressA11y: string;
  continueWriting: string;
  cancelDownload: string;
  verifyingTitle: string;
  verifyingBody: string;
  downloadFailedTitle: string;
  needsSpace: (needed: string, free: string | null) => string;
  readyTitle: string;
  readyBody: string;
  startRecording: string;
  transcribeKept: string;
  notNow: string;

  requestingMic: string;
  startingMic: string;
  listening: string;
  finishing: string;
  upTo: (seconds: number) => string;
  autoLanguage: string;
  stopsIn: (seconds: number) => string;
  timerA11y: (seconds: number) => string;
  levelA11y: string;
  finishRecording: string;
  cancel: string;
  interruptedTitle: string;
  interruptedBody: string;
  micDeniedTitle: string;
  micDeniedBody: string;
  openSettings: string;
  micFailedTitle: string;
  usePrevious: string;

  preparing: string;
  transcribing: string;
  paused: string;
  pausedBody: string;
  workingBody: string;

  reviewTitle: string;
  reviewBody: string;
  transcriptLabel: string;
  editable: string;
  quietWarning: string;
  inventedWarning: string;
  addToDream: string;
  addToDreamHint: string;
  recordAgain: string;
  transcribeAgain: string;
  discard: string;

  noSpeechTitle: string;
  noSpeechQuiet: string;
  noSpeechOther: string;
  transcribeAgainLong: string;
  stoppedTitle: string;
  keptBody: string;
  failedTitle: string;
  needsModelTitle: string;
  downloadAgain: string;

  error: (code: VoiceErrorCode) => string;
}

const EN_ERRORS: Partial<Record<VoiceErrorCode, string>> = {
  'engine-unavailable': 'Voice recognition is not part of this build.',
  'engine-init-failed': 'Voice recognition could not start. Please try again.',
  'engine-busy': 'Voice recognition is still finishing. Please try again in a moment.',
  'model-missing': 'Voice recognition needs to be downloaded first (internet needed). You can keep writing by hand.',
  'model-evicted': 'iOS removed voice recognition to free up storage. Download it again (internet needed); you can keep writing by hand.',
  'model-corrupt': 'The voice recognition download was damaged and has been removed. Please download it again.',
  'insufficient-storage': 'There is not enough free storage on this iPhone.',
  'download-in-progress': 'Voice recognition is already downloading.',
  'download-failed': 'The download didn’t finish. Check your internet connection and try again.',
  'size-mismatch': 'The download was incomplete and has been removed. Please try again.',
  'checksum-mismatch': 'The download didn’t pass its integrity check and has been removed. Please try again.',
  'storage-error': 'Files on this iPhone could not be read or written.',
  'mic-permission-denied': 'Allow the microphone for Dream Oasis in Settings to speak your dreams. You can keep writing by hand.',
  'mic-unavailable': 'The microphone could not be checked.',
  'recording-busy': 'The microphone is still in use. Please try again in a moment.',
  'recording-start-failed': 'The microphone could not start. Another app may be using it.',
  'recording-interrupted': 'The recording stopped unexpectedly, for example because of a call or Siri.',
  'recording-format': 'The microphone sent audio in an unexpected format.',
  'recording-empty': 'The recording was too short.',
  'recording-file-failed': 'The recording could not be prepared for transcription.',
  'transcription-failed': 'The recording could not be transcribed.',
};

const ZH_ERRORS: Partial<Record<VoiceErrorCode, string>> = {
  'engine-unavailable': '此版本不包含语音识别。',
  'engine-init-failed': '语音识别无法启动，请重试。',
  'engine-busy': '语音识别仍在收尾，请稍后再试。',
  'model-missing': '需要先下载语音识别（需联网）。你也可以继续手动书写。',
  'model-evicted': 'iOS 为释放存储空间移除了语音识别。请重新下载（需联网），你也可以继续手动书写。',
  'model-corrupt': '语音识别下载已损坏并被移除，请重新下载。',
  'insufficient-storage': '这台 iPhone 的可用存储空间不足。',
  'download-in-progress': '语音识别正在下载中。',
  'download-failed': '下载未完成。请检查网络连接后重试。',
  'size-mismatch': '下载不完整，已被移除。请重试。',
  'checksum-mismatch': '下载未通过完整性校验，已被移除。请重试。',
  'storage-error': '无法读写这台 iPhone 上的文件。',
  'mic-permission-denied': '请在“设置”中允许 Dream Oasis 使用麦克风。你也可以继续手动书写。',
  'mic-unavailable': '无法检查麦克风状态。',
  'recording-busy': '麦克风仍被占用，请稍后再试。',
  'recording-start-failed': '麦克风无法启动，可能正被其他应用使用。',
  'recording-interrupted': '录音意外中断，例如来电或 Siri。',
  'recording-format': '麦克风传来的音频格式异常。',
  'recording-empty': '录音太短。',
  'recording-file-failed': '无法准备录音进行转写。',
  'transcription-failed': '无法转写这段录音。',
};

export const VOICE_STRINGS: Record<AppLocale, VoiceStrings> = {
  en: {
    sheetTitle: 'Speak your dream',
    closeA11y: 'Close voice recording',
    privacy: 'Transcribed on your iPhone. Nothing is uploaded.',
    speak: 'Speak',
    speakA11y: 'Speak your dream',
    speakHint: 'Records your voice and turns it into text on this iPhone. You review the text before it is added.',
    addedAnnouncement: 'Added to your dream',

    starting: 'Getting ready…',
    busyCleanupTitle: 'Still finishing the last recording',
    busyCleanupBody: 'Voice recording will be ready in a moment.',
    busyMicTitle: 'The microphone is still in use',
    busyMicBody: 'Wait a moment, then try again.',
    busyTranscriptionTitle: 'Still finishing the last transcription',
    busyTranscriptionBody: 'Your recording is kept. Try again in a moment.',
    tryAgain: 'Try again',
    close: 'Close',
    backToWriting: 'Back to writing',

    setupTitle: 'Enable voice recording',
    setupTitleAgain: 'Download voice recording again',
    setupBody: 'Turn your spoken dreams into words, privately on your device. Works offline after setup.',
    setupEvicted: 'iOS removed it to free up storage.',
    setupDamaged: 'The previous download could not be verified and was removed.',
    setupNote: 'One-time download, Wi-Fi recommended. iOS may remove it when storage runs low; you can download it again.',
    download: (size) => `Download · ${size}`,
    maybeLater: 'Maybe later',
    available: (size) => `${size} available`,
    handwriting: 'You can always write your dream by hand.',
    checkingModel: 'Checking voice recording…',
    downloadingTitle: 'Downloading',
    downloadingBody: 'You can keep writing while it downloads.',
    progress: (done, total) => `${done} of ${total}`,
    progressA11y: 'Download progress',
    continueWriting: 'Continue writing',
    cancelDownload: 'Cancel download',
    verifyingTitle: 'Checking the download…',
    verifyingBody: 'Making sure it arrived complete and unchanged.',
    downloadFailedTitle: 'The download didn’t finish',
    needsSpace: (needed, free) => (free ? `Needs ${needed} free · ${free} available.` : `Needs ${needed} free.`),
    readyTitle: 'Voice recording is ready',
    readyBody: 'Works offline from now on.',
    startRecording: 'Start recording',
    transcribeKept: 'Transcribe my recording',
    notNow: 'Not now',

    requestingMic: 'Waiting for microphone access…',
    startingMic: 'Starting the microphone…',
    listening: 'Listening',
    finishing: 'Finishing…',
    upTo: (s) => `Up to ${s} seconds`,
    autoLanguage: 'Speak naturally. The language is detected automatically.',
    stopsIn: (s) => `Stops in ${s} s`,
    timerA11y: (s) => `${s} seconds recorded`,
    levelA11y: 'Microphone level',
    finishRecording: 'Finish recording',
    cancel: 'Cancel',
    interruptedTitle: 'Recording didn’t start',
    interruptedBody: 'Dream Oasis left the screen while the microphone was starting.',
    micDeniedTitle: 'Microphone access is off',
    micDeniedBody: 'Allow the microphone for Dream Oasis in Settings to speak your dreams.',
    openSettings: 'Open Settings',
    micFailedTitle: 'Recording didn’t work',
    usePrevious: 'Transcribe previous recording',

    preparing: 'Preparing voice recognition…',
    transcribing: 'Turning your words into text…',
    paused: 'Paused',
    pausedBody: 'Continues when you return to Dream Oasis.',
    workingBody: 'This happens on your iPhone and takes a few seconds.',

    reviewTitle: 'Check your words',
    reviewBody: 'Edit anything that was misheard. Nothing is added until you choose.',
    transcriptLabel: 'Transcript',
    editable: 'Editable',
    quietWarning: 'This recording was very quiet. Speech recognition sometimes invents words from silence, so please check the text.',
    inventedWarning: 'Some of this looks like text speech recognition can invent from background noise. Please check it before adding.',
    addToDream: 'Add to dream',
    addToDreamHint: 'Adds this text after what you have already written',
    recordAgain: 'Record again',
    transcribeAgain: 'Transcribe again',
    discard: 'Discard',

    noSpeechTitle: 'No words came through',
    noSpeechQuiet: 'The recording was very quiet. Try speaking a little closer to your iPhone.',
    noSpeechOther: 'Nothing recognisable was found in the recording.',
    transcribeAgainLong: 'Try transcribing again',
    stoppedTitle: 'Transcription stopped',
    keptBody: 'Your recording is kept until you close this.',
    failedTitle: 'Transcription didn’t work',
    needsModelTitle: 'Voice recording needs downloading again',
    downloadAgain: 'Download again',

    error: (code) => EN_ERRORS[code] ?? 'Something went wrong with voice recording. You can keep writing by hand.',
  },
  'zh-Hans': {
    sheetTitle: '说出你的梦',
    closeA11y: '关闭语音记录',
    privacy: '在你的 iPhone 上转写，不会上传任何内容。',
    speak: '语音',
    speakA11y: '说出你的梦',
    speakHint: '录下你的声音并在这台 iPhone 上转成文字。添加前你可以先检查。',
    addedAnnouncement: '已添加到梦境',

    starting: '正在准备…',
    busyCleanupTitle: '上一段录音仍在收尾',
    busyCleanupBody: '稍等片刻即可再次录音。',
    busyMicTitle: '麦克风仍被占用',
    busyMicBody: '请稍候再试。',
    busyTranscriptionTitle: '上一次转写仍在收尾',
    busyTranscriptionBody: '你的录音已保留，请稍后再试。',
    tryAgain: '重试',
    close: '关闭',
    backToWriting: '返回书写',

    setupTitle: '启用语音记录',
    setupTitleAgain: '重新下载语音记录',
    setupBody: '把你讲述的梦境转成文字，全程在本机完成。设置后可离线使用。',
    setupEvicted: 'iOS 为释放存储空间移除了它。',
    setupDamaged: '之前的下载未通过校验，已被移除。',
    setupNote: '一次性下载，建议使用 Wi-Fi。存储空间不足时 iOS 可能会移除它，届时可重新下载。',
    download: (size) => `下载 · ${size}`,
    maybeLater: '以后再说',
    available: (size) => `可用 ${size}`,
    handwriting: '你随时可以手动记录梦境。',
    checkingModel: '正在检查语音记录…',
    downloadingTitle: '正在下载',
    downloadingBody: '下载期间可以继续书写。',
    progress: (done, total) => `${done} / ${total}`,
    progressA11y: '下载进度',
    continueWriting: '继续书写',
    cancelDownload: '取消下载',
    verifyingTitle: '正在校验下载…',
    verifyingBody: '确认文件完整且未被更改。',
    downloadFailedTitle: '下载未完成',
    needsSpace: (needed, free) => (free ? `需要 ${needed} 可用空间 · 当前可用 ${free}。` : `需要 ${needed} 可用空间。`),
    readyTitle: '语音记录已就绪',
    readyBody: '之后可离线使用。',
    startRecording: '开始录音',
    transcribeKept: '转写我的录音',
    notNow: '暂不',

    requestingMic: '正在等待麦克风权限…',
    startingMic: '正在启动麦克风…',
    listening: '正在聆听',
    finishing: '正在结束…',
    upTo: (s) => `最长 ${s} 秒`,
    autoLanguage: '自然地说就好，会自动识别所说的语言。',
    stopsIn: (s) => `${s} 秒后停止`,
    timerA11y: (s) => `已录制 ${s} 秒`,
    levelA11y: '麦克风音量',
    finishRecording: '完成录音',
    cancel: '取消',
    interruptedTitle: '录音未开始',
    interruptedBody: '启动麦克风时 Dream Oasis 离开了屏幕。',
    micDeniedTitle: '麦克风权限已关闭',
    micDeniedBody: '请在“设置”中允许 Dream Oasis 使用麦克风，即可用语音记录梦境。',
    openSettings: '打开设置',
    micFailedTitle: '录音未成功',
    usePrevious: '转写上一段录音',

    preparing: '正在准备语音识别…',
    transcribing: '正在把你的话转成文字…',
    paused: '已暂停',
    pausedBody: '回到 Dream Oasis 后将继续。',
    workingBody: '在你的 iPhone 上完成，需要几秒钟。',

    reviewTitle: '检查文字',
    reviewBody: '修改识别有误的地方。选择添加前不会写入梦境。',
    transcriptLabel: '转写文字',
    editable: '可编辑',
    quietWarning: '这段录音音量很低。语音识别有时会在静音中编造文字，请检查内容。',
    inventedWarning: '部分内容像是语音识别从背景噪音中编造的文字，添加前请检查。',
    addToDream: '添加到梦境',
    addToDreamHint: '把这段文字添加到你已写内容的后面',
    recordAgain: '重新录音',
    transcribeAgain: '重新转写',
    discard: '舍弃',

    noSpeechTitle: '没有识别到文字',
    noSpeechQuiet: '录音音量很低，请靠近 iPhone 再说一次。',
    noSpeechOther: '录音中没有可识别的内容。',
    transcribeAgainLong: '再次转写',
    stoppedTitle: '转写已停止',
    keptBody: '关闭前会保留你的录音。',
    failedTitle: '转写失败',
    needsModelTitle: '需要重新下载语音记录',
    downloadAgain: '重新下载',

    error: (code) => ZH_ERRORS[code] ?? '语音记录出现问题。你也可以继续手动书写。',
  },
};

export function voiceStrings(locale: AppLocale): VoiceStrings {
  return VOICE_STRINGS[locale] ?? VOICE_STRINGS.en;
}
