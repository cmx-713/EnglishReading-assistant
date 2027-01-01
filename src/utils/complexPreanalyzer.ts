import { PassageParagraph, PassageSentence } from '../types';

const CLAUSE_MARKERS_RE =
  /\b(which|that|who|whom|whose|wherever|whatever|although|though|while|whereas|because|unless|if|when|where|whether|before|after)\b/gi;

export function scoreSentenceComplexity(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  const words = clean.split(/\s+/).filter(Boolean).length;
  const commas = (clean.match(/,/g) || []).length;
  const clauses = (clean.match(CLAUSE_MARKERS_RE) || []).length;
  const punctBonus = (clean.match(/[;:—–]/g) || []).length * 3;
  return words + commas * 3 + clauses * 4 + punctBonus;
}

/**
 * 从整篇文章中自动精选最具代表性的前 maxCount 句典型长难句（默认 5 句），
 * 并按文章原始阅读顺序返回，方便学生循序精拆与教师后台预热缓存。
 */
export function selectTopComplexSentences(
  paragraphs: PassageParagraph[],
  maxCount = 5
): PassageSentence[] {
  const all: Array<{ sent: PassageSentence; order: number; score: number }> = [];
  let order = 0;
  for (const para of paragraphs) {
    for (const sent of para.sentences) {
      all.push({
        sent,
        order: order++,
        score: scoreSentenceComplexity(sent.text),
      });
    }
  }

  if (all.length <= maxCount) {
    return all.map((x) => x.sent);
  }

  const topPicked = [...all]
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCount)
    .sort((a, b) => a.order - b.order);

  return topPicked.map((x) => x.sent);
}

/**
 * 从纯英文正文（用于教师端后台云端文章）直接提取 Top 5 典型长难句文本列表
 */
export function extractTopComplexTextsFromRaw(rawText: string, maxCount = 5): string[] {
  const sents = rawText
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z"“'])/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 10);

  if (sents.length <= maxCount) return sents;

  return sents
    .map((text, idx) => ({ text, idx, score: scoreSentenceComplexity(text) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCount)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.text);
}
