import { CefrLevel } from '../types';
import { CefrWordMeta } from './cefr';

// Compact tuple format in public/dict-cet.json:
// [levelCode ('b' | '4' | '6' | 'k'), pos, meaning, collocations?]
type CompactDictTuple = [
  'b' | '4' | '6' | 'k',
  string,
  string,
  Array<[string, string]>?,
];

type CompactDictMap = Record<string, CompactDictTuple>;

let cachedDict: CompactDictMap | null = null;
let loadPromise: Promise<CompactDictMap | null> | null = null;

/**
 * 后台静默预加载 7,174 词四六级/考研离线静态词典（public/dict-cet.json）
 * 不阻塞首屏加载，加载完成后实现 0ms 本地秒查。
 */
export function preloadOfflineDict(): Promise<CompactDictMap | null> {
  if (cachedDict) return Promise.resolve(cachedDict);
  if (loadPromise) return loadPromise;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }

  loadPromise = fetch('/dict-cet.json', { cache: 'force-cache' })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: CompactDictMap | null) => {
      if (data && typeof data === 'object') {
        cachedDict = data;
      }
      return cachedDict;
    })
    .catch(() => null);

  return loadPromise;
}

function toWordMeta(lemma: string, tuple: CompactDictTuple): CefrWordMeta {
  const [code, pos, meaning, rawCols] = tuple;
  const cefr: CefrLevel = code === 'b' ? 'B1' : code === '4' ? 'B2' : 'C1';
  const examTag =
    code === 'b'
      ? '基础词汇'
      : code === '4'
        ? '四级核心'
        : code === '6'
          ? '六级核心'
          : '考研高阶';

  return {
    lemma,
    cefr,
    examTag,
    pos,
    phonetic: '',
    meaning,
    collocations: rawCols?.map(([en, zh]) => ({ en, zh })),
    exampleEn: '',
    exampleZh: '',
  };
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
    push(word.slice(0, -1)); // e.g., loved -> love
    if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      push(base.slice(0, -1)); // e.g., stopped -> stop
    }
  }

  if (word.endsWith('ing') && word.length > 5) {
    const base = word.slice(0, -3);
    push(base);
    push(base + 'e'); // e.g., making -> make
    if (base.length >= 3 && base[base.length - 1] === base[base.length - 2]) {
      push(base.slice(0, -1)); // e.g., running -> run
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

/**
 * 同步检索本地离线四六级/考研词典（支持自动词形还原，0ms 响应）
 */
export function lookupOfflineDictWord(rawWord: string): CefrWordMeta | null {
  if (!cachedDict) return null;
  const clean = rawWord.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, '').toLowerCase();
  if (!clean) return null;

  for (const candidate of buildLemmaCandidates(clean)) {
    const hit = cachedDict[candidate];
    if (hit) {
      return toWordMeta(candidate, hit);
    }
  }
  return null;
}
