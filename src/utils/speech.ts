interface ActiveSpeechQueue {
  sessionId: number;
  chunks: string[];
  currentIndex: number;
  rate: number;
  paused: boolean;
  onEnd?: () => void;
  onError?: () => void;
}

let activeAudio: HTMLAudioElement | null = null;
let activeQueue: ActiveSpeechQueue | null = null;
let speechSessionId = 0;

export function stopAllSpeech(): void {
  speechSessionId += 1;
  activeQueue = null;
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
 * 暂停当前朗读并保留断点位置（支持单句级可靠断点续播，规避 Edge/Chrome 在线语音 pause() 卡死缺陷）
 */
export function pauseSpeech(): boolean {
  if (activeAudio && !activeAudio.paused) {
    try {
      activeAudio.pause();
      return true;
    } catch {
      return false;
    }
  }
  if (activeQueue && !activeQueue.paused) {
    activeQueue.paused = true;
    speechSessionId += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    return true;
  }
  return false;
}

/**
 * 从上次暂停的句子断点继续朗读，并支持应用最新语速
 */
export function resumeSpeech(newRate?: number): boolean {
  if (activeAudio && activeAudio.paused) {
    if (typeof newRate === 'number') {
      activeAudio.playbackRate = Math.min(1.2, Math.max(0.75, newRate));
    }
    activeAudio.play().catch(() => {});
    return true;
  }
  if (activeQueue && activeQueue.paused) {
    const queue = activeQueue;
    queue.paused = false;
    if (typeof newRate === 'number') {
      queue.rate = newRate;
    }
    speechSessionId += 1;
    queue.sessionId = speechSessionId;
    runSpeechQueue(queue);
    return true;
  }
  return false;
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

function runSpeechQueue(queue: ActiveSpeechQueue): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    queue.onError?.();
    return;
  }

  const voice = pickBestNaturalUkVoice();

  const speakNext = () => {
    if (speechSessionId !== queue.sessionId || queue.paused) return;
    if (queue.currentIndex >= queue.chunks.length) {
      if (activeQueue === queue) activeQueue = null;
      queue.onEnd?.();
      return;
    }
    const utter = new SpeechSynthesisUtterance(queue.chunks[queue.currentIndex]);
    utter.lang = 'en-GB';
    utter.rate = queue.rate;
    if (voice) utter.voice = voice;

    utter.onend = () => {
      if (speechSessionId !== queue.sessionId || queue.paused) return;
      queue.currentIndex += 1;
      speakNext();
    };
    utter.onerror = () => {
      if (speechSessionId !== queue.sessionId || queue.paused) return;
      if (activeQueue === queue) activeQueue = null;
      queue.onError?.();
    };
    window.speechSynthesis.speak(utter);
  };

  window.speechSynthesis.cancel();
  speakNext();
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

  const queue: ActiveSpeechQueue = {
    sessionId: options.sessionId,
    chunks,
    currentIndex: 0,
    rate: options.rate,
    paused: false,
    onEnd: options.onEnd,
    onError: options.onError,
  };
  activeQueue = queue;
  runSpeechQueue(queue);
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
