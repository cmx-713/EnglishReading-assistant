import {
  DifficultyVariant,
  DiscoveryArticle,
  LearnerProfile,
  LearningRecords,
  SavedVocabEntry,
} from '../types';

export interface LearnerDiagnosis {
  topWeakGrammar: string | null;
  unmasteredVocabCount: number;
  quizAccuracy: number | null;
  suggestedEntryVariant: DifficultyVariant;
  summaryText: string;
}

export interface RecommendedArticleItem {
  article: DiscoveryArticle;
  score: number;
  reasons: string[];
  matchedVocab: string[];
  suggestedVariant: DifficultyVariant;
}

const GRAMMAR_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: '多从句嵌套', regex: /(从句|定语|状语|宾语从句|嵌套|which|that|wherever|while)/i },
  { label: '非谓语/分词修饰', regex: /(分词|非谓语|状语|伴随|过去分词|现在分词)/i },
  { label: '多修饰/长修饰链', regex: /(修饰|插入语|介词短语|同位语|逗号)/i },
];

export function diagnoseLearner(
  records: LearningRecords,
  vocabBook: SavedVocabEntry[],
  profile: LearnerProfile
): LearnerDiagnosis {
  // 1. Detect top recurring grammar difficulty from analyzed sentences
  const grammarCounts = new Map<string, number>();
  for (const item of records.sentences.slice(0, 30)) {
    const text = `${item.analysis?.difficultyReason || ''} ${
      item.analysis?.clauses?.map((c) => c.type).join(' ') || ''
    } ${
      item.analysis?.clauses?.flatMap((c) => c.modifiers.map((m) => m.type)).join(' ') || ''
    }`;
    for (const pat of GRAMMAR_PATTERNS) {
      if (pat.regex.test(text)) {
        grammarCounts.set(pat.label, (grammarCounts.get(pat.label) || 0) + 1);
      }
    }
  }
  const sortedGrammar = Array.from(grammarCounts.entries()).sort((a, b) => b[1] - a[1]);
  const topWeakGrammar = sortedGrammar[0]?.[0] || null;

  // 2. Count unmastered vocab
  const unmasteredVocabCount = vocabBook.filter((v) => !v.mastered).length;

  // 3. Recent quiz accuracy
  const totalQ = records.quizzes.reduce((sum, q) => sum + q.totalCount, 0);
  const rightQ = records.quizzes.reduce((sum, q) => sum + q.correctCount, 0);
  const quizAccuracy = totalQ > 0 ? Math.round((rightQ / totalQ) * 100) : null;

  // 4. Determine suggested entry difficulty variant
  let suggestedEntryVariant: DifficultyVariant = 'original';
  if (profile.targetLevel === 'B1' || (quizAccuracy !== null && quizAccuracy < 70)) {
    suggestedEntryVariant = 'b1';
  } else if (profile.targetLevel === 'B2' && (quizAccuracy === null || quizAccuracy < 85)) {
    suggestedEntryVariant = 'b2';
  }

  const parts: string[] = [];
  parts.push(profile.bookTag === 'ALL' ? '全年级通览' : profile.bookTag);
  parts.push(`目标 ${profile.targetLevel}`);
  if (topWeakGrammar) parts.push(`近期常拆：${topWeakGrammar}`);
  if (unmasteredVocabCount > 0) parts.push(`待复现生词 ${unmasteredVocabCount} 词`);
  if (quizAccuracy !== null) parts.push(`自测正确率 ${quizAccuracy}%`);

  return {
    topWeakGrammar,
    unmasteredVocabCount,
    quizAccuracy,
    suggestedEntryVariant,
    summaryText: parts.join(' · '),
  };
}

export function recommendArticles(
  articles: DiscoveryArticle[],
  records: LearningRecords,
  vocabBook: SavedVocabEntry[],
  profile: LearnerProfile,
  limit = 2
): {
  diagnosis: LearnerDiagnosis;
  items: RecommendedArticleItem[];
} {
  const diagnosis = diagnoseLearner(records, vocabBook, profile);
  const unmasteredWords = vocabBook
    .filter((v) => !v.mastered)
    .map((v) => v.word.trim().toLowerCase())
    .filter((w) => w.length >= 3);

  const quizzedTitles = new Set(
    records.quizzes.map((q) => q.passageTitle.trim().toLowerCase())
  );

  const scored: RecommendedArticleItem[] = articles.map((article) => {
    let score = 0;
    const reasons: string[] = [];
    const lowerText = article.passage.rawText.toLowerCase();

    // Signal 1: Book / Semester alignment
    if (profile.bookTag !== 'ALL' && article.bookTag === profile.bookTag) {
      score += 35;
      reasons.push(`贴合当前进度（${article.unitRef}）`);
    }

    // Signal 2: Preferred thematic domains
    if (profile.preferredDomains.includes(article.themeDomain)) {
      score += 22;
      reasons.push('匹配你关注的主题域');
    }

    // Signal 3: Unmastered vocab recurrence in real context
    const matchedVocab = unmasteredWords
      .filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(lowerText))
      .slice(0, 3);
    if (matchedVocab.length > 0) {
      score += matchedVocab.length * 24;
      reasons.push(`复现生词本 ${matchedVocab.length} 词（${matchedVocab.join(', ')}）`);
    }

    // Signal 4: Recurring weak grammar pattern match
    if (diagnosis.topWeakGrammar) {
      const allSents = article.passage.paragraphs.flatMap((p) => p.sentences);
      const grammarHits = allSents.filter((s) => {
        if (diagnosis.topWeakGrammar === '多从句嵌套') return s.tag === '多从句嵌套';
        if (diagnosis.topWeakGrammar === '非谓语/分词修饰') return s.tag === '多修饰/非谓语';
        return Boolean(s.isComplex);
      }).length;
      if (grammarHits > 0) {
        score += Math.min(28, grammarHits * 9);
        reasons.push(`含 ${grammarHits} 句「${diagnosis.topWeakGrammar}」可靶向精练`);
      }
    }

    // Signal 5: CEFR difficulty fit
    const levelOrder = { B1: 1, B2: 2, C1: 3 } as const;
    const artLv = levelOrder[article.cefrLevel as 'B1' | 'B2' | 'C1'] || 2;
    const targetLv = levelOrder[profile.targetLevel];
    if (artLv === targetLv) {
      score += 18;
      if (reasons.length < 2) reasons.push(`契合你的 ${profile.targetLevel} 难度梯度`);
    } else if (Math.abs(artLv - targetLv) === 1) {
      score += 8;
    }

    // Signal 6: Unread freshness boost
    if (!quizzedTitles.has(article.title.trim().toLowerCase())) {
      score += 10;
    } else {
      score -= 12;
    }

    // Choose suggested entry variant for this specific article
    let suggestedVariant: DifficultyVariant = 'original';
    if (profile.targetLevel === 'B1' || (diagnosis.quizAccuracy !== null && diagnosis.quizAccuracy < 70)) {
      suggestedVariant = 'b1';
    } else if (artLv > targetLv) {
      suggestedVariant = 'b2';
    }

    if (reasons.length === 0) {
      reasons.push(`精选 ${article.unitRef} 同主题拓展`);
    }

    return {
      article,
      score,
      reasons: reasons.slice(0, 2),
      matchedVocab,
      suggestedVariant,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return {
    diagnosis,
    items: scored.slice(0, limit),
  };
}
