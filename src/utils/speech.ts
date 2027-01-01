export type SpeechAccent = 'us' | 'uk';

const ACCENT_STORAGE_KEY = 'clausemind_speech_accent_v1';

let activeAudio: HTMLAudioElement | null = null;
let speechSessionId = 0;

export function getSavedAccent(): SpeechAccent {
  try {
    const v = localStorage.getItem(ACCENT_STORAGE_KEY);
    return v === 'uk' ? 'uk' : 'us';
  } catch {
    return 'us';
  }
}

export function saveAccent(accent: SpeechAccent): void {
  try {
    localStorage.setItem(ACCENT_STORAGE_KEY, accent);
  } catch {
    // Ignore storage issues
  }
}

export function stopAllSpeech(): void {
  speechSessionId += 1;
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ignore
    }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * 从浏览器可用语音列表中自动挑选最接近真人的神经网络/自然英文语音
 * 避开 Windows 默认的机械音 (Microsoft David / Zira Desktop)
 */
function pickBestNaturalVoice(accent: SpeechAccent): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const targetLang = accent === 'uk' ? 'en-gb' : 'en-us';
  const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (enVoices.length === 0) return null;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase();
    let score = 0;

    if (lang.startsWith(targetLang)) score += 30;
    else if (lang.startsWith('en')) score += 10;

    // Strongly prefer neural / natural / high-quality cloud & OS voices
    if (name.includes('natural') || name.includes('neural')) score += 60;
    if (name.includes('online')) score += 25;
    if (
      accent === 'us' &&
      (name.includes('aria') ||
        name.includes('jenny') ||
        name.includes('guy') ||
        name.includes('google us english') ||
        name.includes('samantha') ||
        name.includes('ava'))
    ) {
      score += 45;
    }
    if (
      accent === 'uk' &&
      (name.includes('libby') ||
        name.includes('sonia') ||
        name.includes('ryan') ||
        name.includes('google uk english') ||
        name.includes('daniel') ||
        name.includes('serena'))
    ) {
      score += 45;
    }

    // Penalize legacy robotic desktop voices
    if (name.includes('david') || name.includes('zira') || name.includes('mark')) {
      score -= 25;
    }

    return score;
  };

  const sorted = [...enVoices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  return sorted[0] || null;
}

function speakWithBrowserNeural(
  text: string,
  options: {
    accent: SpeechAccent;
    rate: number;
    sessionId: number;
    onEnd?: () => void;
    onError?: () => void;
  }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onError?.();
    return;
  }

  // Split long passages into sentence chunks to prevent Chrome's ~15s speechSynthesis cutoff bug
  const chunks = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  if (chunks.length === 0) {
    options.onEnd?.();
    return;
  }

  const voice = pickBestNaturalVoice(options.accent);
  const langCode = options.accent === 'uk' ? 'en-GB' : 'en-US';
  let idx = 0;

  const speakNext = () => {
    if (speechSessionId !== options.sessionId) return;
    if (idx >= chunks.length) {
      options.onEnd?.();
      return;
    }
    const utter = new SpeechSynthesisUtterance(chunks[idx]);
    utter.lang = langCode;
    utter.rate = options.rate;
    if (voice) utter.voice = voice;

    utter.onend = () => {
      if (speechSessionId !== options.sessionId) return;
      idx += 1;
      speakNext();
    };
    utter.onerror = () => {
      if (speechSessionId !== options.sessionId) return;
      options.onError?.();
    };
    window.speechSynthesis.speak(utter);
  };

  window.speechSynthesis.cancel();
  speakNext();
}

/**
 * 单词 / 短语优先播放真人标准发音（有道英音/美音 MP3，国内秒开零延迟）；
 * 失败或长句/段落自动使用最高自然度的神经网络英文语音并分段防中断。
 */
export function speakNaturalEnglish(
  text: string,
  options?: {
    accent?: SpeechAccent;
    rate?: number;
    onEnd?: () => void;
    onError?: () => void;
  }
): void {
  const clean = text.trim();
  if (!clean) return;

  stopAllSpeech();
  const currentSession = speechSessionId;
  const accent = options?.accent || getSavedAccent();
  const rate = options?.rate ?? 0.95;

  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  const isWordOrShortPhrase = wordCount <= 3 && clean.length <= 36;

  if (isWordOrShortPhrase && typeof Audio !== 'undefined') {
    const typeCode = accent === 'uk' ? '1' : '2';
    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=${typeCode}`;
    const audio = new Audio(url);
    audio.playbackRate = Math.min(1.3, Math.max(0.75, rate));
    activeAudio = audio;

    audio.onended = () => {
      if (speechSessionId !== currentSession) return;
      activeAudio = null;
      options?.onEnd?.();
    };
    audio.onerror = () => {
      if (speechSessionId !== currentSession) return;
      activeAudio = null;
      // Seamless fallback to natural browser neural voice
      speakWithBrowserNeural(clean, {
        accent,
        rate,
        sessionId: currentSession,
        onEnd: options?.onEnd,
        onError: options?.onError,
      });
    };

    audio.play().catch(() => {
      if (speechSessionId !== currentSession) return;
      activeAudio = null;
      speakWithBrowserNeural(clean, {
        accent,
        rate,
        sessionId: currentSession,
        onEnd: options?.onEnd,
        onError: options?.onError,
      });
    });
    return;
  }

  speakWithBrowserNeural(clean, {
    accent,
    rate,
    sessionId: currentSession,
    onEnd: options?.onEnd,
    onError: options?.onError,
  });
}
