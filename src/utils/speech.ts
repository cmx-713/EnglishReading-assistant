let activeAudio: HTMLAudioElement | null = null;
let speechSessionId = 0;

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
 * 从浏览器可用语音列表中自动挑选最接近真人的英式神经网络/自然语音
 * 避开 Windows 默认的机械音 (Microsoft David / Zira / Mark / George Desktop)
 */
function pickBestNaturalUkVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (enVoices.length === 0) return null;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase();
    let score = 0;

    if (lang.startsWith('en-gb')) score += 45;
    else if (lang.startsWith('en-au') || lang.startsWith('en-ie')) score += 15;
    else if (lang.startsWith('en')) score += 5;

    // Strongly prefer neural / natural / high-quality cloud & OS UK voices
    if (name.includes('natural') || name.includes('neural')) score += 60;
    if (name.includes('online')) score += 25;
    if (
      name.includes('sonia') ||
      name.includes('libby') ||
      name.includes('ryan') ||
      name.includes('google uk english') ||
      name.includes('daniel') ||
      name.includes('serena') ||
      name.includes('martha')
    ) {
      score += 45;
    }

    // Penalize legacy robotic desktop voices
    if (
      name.includes('david') ||
      name.includes('zira') ||
      name.includes('mark') ||
      name.includes('hazel') ||
      name.includes('george')
    ) {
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

  const voice = pickBestNaturalUkVoice();
  let idx = 0;

  const speakNext = () => {
    if (speechSessionId !== options.sessionId) return;
    if (idx >= chunks.length) {
      options.onEnd?.();
      return;
    }
    const utter = new SpeechSynthesisUtterance(chunks[idx]);
    utter.lang = 'en-GB';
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
 * 全站统一英音：
 * 单词 / 短语优先播放有道真人英音 MP3（type=1，国内秒开零延迟）；
 * 失败或长句/段落自动使用最高自然度的英式神经网络语音并分段防中断。
 */
export function speakNaturalEnglish(
  text: string,
  options?: {
    rate?: number;
    onEnd?: () => void;
    onError?: () => void;
  }
): void {
  const clean = text.trim();
  if (!clean) return;

  stopAllSpeech();
  const currentSession = speechSessionId;
  const rate = options?.rate ?? 1.0;

  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  const isWordOrShortPhrase = wordCount <= 3 && clean.length <= 36;

  if (isWordOrShortPhrase && typeof Audio !== 'undefined') {
    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=1`;
    const audio = new Audio(url);
    audio.playbackRate = Math.min(1.2, Math.max(0.75, rate));
    activeAudio = audio;

    audio.onended = () => {
      if (speechSessionId !== currentSession) return;
      activeAudio = null;
      options?.onEnd?.();
    };
    audio.onerror = () => {
      if (speechSessionId !== currentSession) return;
      activeAudio = null;
      speakWithBrowserNeural(clean, {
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
        rate,
        sessionId: currentSession,
        onEnd: options?.onEnd,
        onError: options?.onError,
      });
    });
    return;
  }

  speakWithBrowserNeural(clean, {
    rate,
    sessionId: currentSession,
    onEnd: options?.onEnd,
    onError: options?.onError,
  });
}
