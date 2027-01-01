import { PassageParagraph, PassageSentence, ThemeDomainId } from '../types';
import { CefrWordMeta } from './cefr';

// Compact tuple in public/textbook-vocab.json:
// [unitTag ('大英3 U1' | '词达人'), definition, exampleEn?, exampleZh?]
type TextbookTuple = [string, string, string?, string?];
type TextbookMap = Record<string, TextbookTuple>;

export interface TextbookVocabMatch {
  lemma: string;
  unitTag: string;
  isTextbook: boolean; // true = 大英1-4 课本词; false = 词达人
  definition: string;
  exampleEn: string;
  exampleZh: string;
}

let cachedMap: TextbookMap | null = null;
let loadPromise: Promise<TextbookMap | null> | null = null;

export function preloadTextbookVocab(): Promise<TextbookMap | null> {
  if (cachedMap) return Promise.resolve(cachedMap);
  if (loadPromise) return loadPromise;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }

  loadPromise = fetch('/textbook-vocab.json', { cache: 'force-cache' })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: TextbookMap | null) => {
      if (data && typeof data === 'object') {
        cachedMap = data;
      }
      return cachedMap;
    })
    .catch(() => null);

  return loadPromise;
}

function buildLemmaCandidates(word: string): string[] {
  const candidates: string[] = [word];
  const push = (w: string) => {
    if (w.length >= 2 && !candidates.includes(w)) candidates.push(w);
  };

  if (word.endsWith('ies') && word.length > 4) push(word.slice(0, -3) + 'y');
  if (word.endsWith('ves') && word.length > 4) {
    push(word.slice(0, -3) + 'f');
    push(word.slice(0, -3) + 'fe');
  }
  if (word.endsWith('es') && word.length > 3) push(word.slice(0, -2));
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) {
    push(word.slice(0, -1));
  }
  if (word.endsWith('ied') && word.length > 4) push(word.slice(0, -3) + 'y');
  if (word.endsWith('ed') && word.length > 4) {
    const base = word.slice(0, -2);
    push(base);
    push(word.slice(0, -1));
    if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      push(base.slice(0, -1));
    }
  }
  if (word.endsWith('ing') && word.length > 5) {
    const base = word.slice(0, -3);
    push(base);
    push(base + 'e');
    if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      push(base.slice(0, -1));
    }
  }
  if (word.endsWith('ily') && word.length > 4) push(word.slice(0, -3) + 'y');
  if (word.endsWith('ly') && word.length > 4) push(word.slice(0, -2));
  if (word.endsWith('ier') && word.length > 4) push(word.slice(0, -3) + 'y');
  if (word.endsWith('iest') && word.length > 5) push(word.slice(0, -4) + 'y');
  if (word.endsWith('er') && word.length > 4) {
    push(word.slice(0, -2));
    push(word.slice(0, -1));
  }
  if (word.endsWith('est') && word.length > 5) {
    push(word.slice(0, -3));
    push(word.slice(0, -2));
  }

  return candidates;
}

export function lookupTextbookWord(rawWord: string): TextbookVocabMatch | null {
  if (!cachedMap) return null;
  const clean = rawWord.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, '').toLowerCase();
  if (!clean || clean.length < 3) return null;

  for (const cand of buildLemmaCandidates(clean)) {
    const hit = cachedMap[cand];
    if (hit) {
      const [unitTag, definition, exampleEn = '', exampleZh = ''] = hit;
      return {
        lemma: cand,
        unitTag,
        isTextbook: unitTag.startsWith('大英'),
        definition,
        exampleEn,
        exampleZh,
      };
    }
  }
  return null;
}

export function textbookMatchToWordMeta(
  match: TextbookVocabMatch,
  offlineFallback?: CefrWordMeta | null
): CefrWordMeta {
  return {
    lemma: match.lemma,
    cefr: offlineFallback?.cefr || 'B2',
    examTag: offlineFallback?.examTag || '四级核心',
    pos: offlineFallback?.pos || 'word',
    phonetic: offlineFallback?.phonetic || '',
    meaning: match.definition,
    collocations: offlineFallback?.collocations,
    exampleEn: match.exampleEn,
    exampleZh: match.exampleZh,
  };
}

export interface PassageTextbookHit {
  match: TextbookVocabMatch;
  surfaceWord: string;
  sentence: PassageSentence;
}

/**
 * 扫描篇章，提取文中自然复现的课本词（优先展示大英1-4册课本词，再补充词达人）
 */
export function extractPassageTextbookHits(paragraphs: PassageParagraph[]): {
  textbookHits: PassageTextbookHit[];
  cidarenCount: number;
} {
  if (!cachedMap) return { textbookHits: [], cidarenCount: 0 };

  const seenTb = new Set<string>();
  const seenCd = new Set<string>();
  const textbookHits: PassageTextbookHit[] = [];

  for (const para of paragraphs) {
    for (const sent of para.sentences) {
      const tokens = sent.text.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) || [];
      for (const tok of tokens) {
        const hit = lookupTextbookWord(tok);
        if (!hit) continue;
        if (hit.isTextbook) {
          if (!seenTb.has(hit.lemma)) {
            seenTb.add(hit.lemma);
            textbookHits.push({ match: hit, surfaceWord: tok, sentence: sent });
          }
        } else {
          seenCd.add(hit.lemma);
        }
      }
    }
  }

  return { textbookHits, cidarenCount: seenCd.size };
}

// 6 大主题域 → 对应优先抽取的课本单元前缀（确保 AI 改写时每次只传 12 个高度相关课本词，绝不塞全量）
const DOMAIN_TO_UNITS: Record<ThemeDomainId, string[]> = {
  growth: ['大英1 U1', '大英1 U2', '大英1 U3', '大英2 U1'],
  humanities: ['大英1 U4', '大英2 U2', '大英3 U3', '大英4 U2'],
  mission: ['大英3 U2', '大英3 U5', '大英2 U5', '大英1 U5'],
  digital: ['大英3 U1', '大英2 U3', '大英4 U3'],
  economy: ['大英3 U4', '大英4 U1', '大英2 U4'],
  sustainability: ['大英4 U4', '大英1 U5', '大英2 U3'],
};

/**
 * 按文章主题域动态抽取 12 个高相关课本核心词，供四/六级改写时自然融入（绝不把 2000 词全塞进 Prompt）
 */
export function sampleThemeTextbookWords(
  themeDomain?: ThemeDomainId,
  maxCount = 12
): string[] {
  if (!cachedMap) return [];
  const preferredUnits = themeDomain ? DOMAIN_TO_UNITS[themeDomain] || [] : ['大英3 U1', '大英3 U2', '大英3 U4', '大英3 U5'];

  const pool: string[] = [];
  for (const [word, tuple] of Object.entries(cachedMap)) {
    if (word.includes(' ')) continue; // prefer single words for clean natural weaving
    const tag = tuple[0];
    if (preferredUnits.some((u) => tag.startsWith(u))) {
      pool.push(word);
    }
  }

  if (pool.length <= maxCount) return pool;
  // Deterministic stride sampling so results stay stable and well-spread across units
  const step = Math.max(1, Math.floor(pool.length / maxCount));
  const picked: string[] = [];
  for (let i = 0; i < pool.length && picked.length < maxCount; i += step) {
    picked.push(pool[i]);
  }
  return picked;
}
