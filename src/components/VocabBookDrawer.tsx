import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Layers,
  Loader2,
  MessageSquareText,
  PenLine,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { CefrLevel, ModelConfig, SavedVocabEntry } from '../types';
import { formatExamLevel, getExamTagForCefr, lookupCefrWord } from '../utils/cefr';
import {
  checkVocabSentenceUsage,
  generateVocabBookDrill,
  getCachedWordMeta,
  VocabDrillQuestion,
  VocabSentenceCheckResult,
} from '../services/analyzer';

interface Props {
  items: SavedVocabEntry[];
  config: ModelConfig;
  onToggleMastered: (id: string) => void;
  onDelete: (id: string) => void;
  onJumpToSentence: (sentence: string) => void;
  onOpenTutor: () => void;
}

export const VocabBookPage: React.FC<Props> = ({
  items,
  config,
  onToggleMastered,
  onDelete,
  onJumpToSentence,
  onOpenTutor,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'flashcard' | 'drill'>('list');
  const [statusFilter, setStatusFilter] = useState<'all' | 'review' | 'mastered'>('all');
  const [cefrFilter, setCefrFilter] = useState<'ALL' | CefrLevel>('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id || null);

  // Flashcard state
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  // Personalized Vocab Drill & Sentence Check state
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillList, setDrillList] = useState<VocabDrillQuestion[]>([]);
  const [drillAnswers, setDrillAnswers] = useState<Record<string, string>>({});
  const [drillSubmitted, setDrillSubmitted] = useState(false);

  const [sentenceTargetWord, setSentenceTargetWord] = useState<string>('');
  const [studentSentence, setStudentSentence] = useState('');
  const [checkingSentence, setCheckingSentence] = useState(false);
  const [sentenceResult, setSentenceResult] = useState<VocabSentenceCheckResult | null>(null);

  const reviewCount = useMemo(() => items.filter((i) => !i.mastered).length, [items]);
  const masteredCount = useMemo(() => items.filter((i) => i.mastered).length, [items]);

  const flashcardDeck = useMemo(() => {
    const unmastered = items.filter((i) => !i.mastered);
    return unmastered.length > 0 ? unmastered : items;
  }, [items]);

  const currentFlashcard =
    flashcardDeck.length > 0 ? flashcardDeck[cardIndex % flashcardDeck.length] : null;

  const activeDrillPool = useMemo(() => {
    const unmastered = items.filter((i) => !i.mastered);
    return unmastered.length > 0 ? unmastered : items;
  }, [items]);

  const handleStartDrill = async () => {
    if (activeDrillPool.length === 0) return;
    setDrillLoading(true);
    setDrillSubmitted(false);
    setDrillAnswers({});
    try {
      const shuffled = [...activeDrillPool].sort(() => Math.random() - 0.5).slice(0, 3);
      const qs = await generateVocabBookDrill(
        shuffled.map((w) => ({ word: w.word, pos: w.pos, meaning: w.meaning })),
        config
      );
      setDrillList(qs);
      if (shuffled[0] && !sentenceTargetWord) {
        setSentenceTargetWord(shuffled[0].word);
      }
    } finally {
      setDrillLoading(false);
    }
  };

  const handleCheckSentence = async () => {
    const targetWord = sentenceTargetWord || activeDrillPool[0]?.word;
    if (!targetWord || !studentSentence.trim()) return;
    const entry = items.find((i) => i.word.toLowerCase() === targetWord.toLowerCase());
    setCheckingSentence(true);
    try {
      const res = await checkVocabSentenceUsage(
        targetWord,
        entry?.meaning || '',
        studentSentence.trim(),
        config
      );
      setSentenceResult(res);
    } finally {
      setCheckingSentence(false);
    }
  };

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === 'review' && item.mastered) return false;
      if (statusFilter === 'mastered' && !item.mastered) return false;
      if (cefrFilter !== 'ALL' && item.cefr !== cefrFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          item.word.toLowerCase().includes(q) ||
          item.meaning.toLowerCase().includes(q) ||
          (item.contextSentence || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, statusFilter, cefrFilter, query]);

  const activeItem =
    filtered.find((i) => i.id === selectedId) || filtered[0] || null;

  const speak = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = 0.9;
    window.speechSynthesis.speak(utter);
  };

  const handleExportCsv = () => {
    const header = ['Word', 'CEFR', 'POS', 'Phonetic', 'Meaning', 'Status', 'Context Sentence', 'Added At'];
    const rows = filtered.map((i) => [
      i.word,
      i.cefr,
      i.pos,
      i.phonetic,
      i.meaning,
      i.mastered ? '已掌握' : '待复习',
      i.contextSentence || '',
      i.addedAt,
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clause-vocab-book-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeDictMeta = activeItem ? lookupCefrWord(activeItem.word) : null;

  return (
    <div className="space-y-5">
      {/* Top Header Bar (Matching clause_3) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E2E0] pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[18px] font-semibold text-[#1A1C1A]">生词本</h1>
            <span className="font-mono-num text-xs text-[#8B716D]">
              共 {items.length} 词 · 待复习 {reviewCount}
            </span>
          </div>

          {items.length > 0 && (
            <div className="inline-flex rounded-lg bg-[#EFEEEB] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`rounded-[6px] px-3 py-1 font-medium transition ${
                  viewMode === 'list' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
                }`}
              >
                词表
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('flashcard');
                  setCardFlipped(false);
                }}
                className={`inline-flex items-center gap-1 rounded-[6px] px-3 py-1 font-medium transition ${
                  viewMode === 'flashcard' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                翻转闪卡
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('drill');
                  if (drillList.length === 0) {
                    handleStartDrill();
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-[6px] px-3 py-1 font-medium transition ${
                  viewMode === 'drill' ? 'bg-white text-[#872016] shadow-sm' : 'text-[#58413E]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                生词微测验
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {viewMode === 'list' && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8B716D]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索单词、释义或例句..."
                className="w-56 rounded-lg border border-[#E3E2E0] bg-white py-1.5 pr-3 pl-8 text-xs text-[#1A1C1A] outline-none focus:border-[#872016]"
              />
            </div>
          )}

          {items.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#6E1810]"
            >
              <Download className="h-3.5 w-3.5" />
              导出 CSV ({filtered.length})
            </button>
          )}
        </div>
      </div>

      {/* Mode 2: Flip Flashcards */}
      {items.length > 0 && viewMode === 'flashcard' && currentFlashcard && (
        <section className="mx-auto max-w-xl space-y-4 py-4">
          <div className="flex items-center justify-between text-xs text-[#8B716D]">
            <span>
              待复习闪卡（{(cardIndex % flashcardDeck.length) + 1} / {flashcardDeck.length}）
            </span>
            <button
              type="button"
              onClick={() => setCardFlipped((f) => !f)}
              className="inline-flex items-center gap-1 font-medium text-[#872016] hover:underline"
            >
              <RotateCw className="h-3.5 w-3.5" />
              翻转卡片
            </button>
          </div>

          <div
            onClick={() => setCardFlipped((f) => !f)}
            className="flex min-h-[290px] cursor-pointer flex-col justify-between rounded-2xl border border-[#E3E2E0] bg-white p-8 shadow-[0_6px_24px_rgba(26,28,26,0.05)] transition hover:border-[#872016]/45"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-md bg-[#F4F3F1] px-2.5 py-1 text-xs font-medium text-[#436654]">
                {currentFlashcard.pos} · {formatExamLevel(currentFlashcard.cefr)}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speak(currentFlashcard.word);
                }}
                className="rounded-lg border border-[#E3E2E0] p-2 text-[#58413E] hover:bg-[#F4F3F1] hover:text-[#872016]"
                title="朗读单词"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>

            {!cardFlipped ? (
              <div className="my-8 text-center">
                <div className="font-english text-[34px] font-semibold tracking-tight text-[#1A1C1A]">
                  {currentFlashcard.word}
                </div>
                {currentFlashcard.phonetic && (
                  <div className="font-mono-num mt-2 text-sm text-[#8B716D]">
                    {currentFlashcard.phonetic}
                  </div>
                )}
                <p className="mt-6 text-xs text-[#8B716D]">先回想释义与用法，点击卡片翻面核对</p>
              </div>
            ) : (
              <div className="my-4 space-y-4">
                <div>
                  <div className="mb-1 text-xs text-[#8B716D]">释义</div>
                  <p className="text-[15px] font-medium leading-relaxed text-[#1A1C1A]">
                    {currentFlashcard.meaning}
                  </p>
                </div>
                {(() => {
                  const cachedMeta =
                    lookupCefrWord(currentFlashcard.word) ||
                    getCachedWordMeta(currentFlashcard.word.toLowerCase());
                  const universalEn = cachedMeta?.exampleEn || currentFlashcard.contextSentence;
                  const universalZh = cachedMeta?.exampleZh || '';
                  return (
                    <>
                      {cachedMeta?.synonyms && cachedMeta.synonyms.length > 0 && (
                        <div>
                          <div className="mb-1 text-xs text-[#8B716D]">同义替换</div>
                          <p className="font-english text-[14px] leading-relaxed text-[#436654]">
                            {cachedMeta.synonyms.join(', ')}
                          </p>
                        </div>
                      )}
                      {cachedMeta?.collocations && cachedMeta.collocations.length > 0 && (
                        <div>
                          <div className="mb-1 text-xs text-[#8B716D]">常见搭配</div>
                          <div className="flex flex-wrap gap-1.5">
                            {cachedMeta.collocations.map((c, idx) => (
                              <span
                                key={idx}
                                className="rounded-md bg-[#FAF9F6] px-2.5 py-1 text-xs text-[#1A1C1A] ring-1 ring-[#E3E2E0]"
                              >
                                <strong className="font-english">{c.en}</strong>
                                {c.zh ? `（${c.zh}）` : ''}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {universalEn && (
                        <div className="border-l-2 border-[#436654] pl-3">
                          <div className="mb-0.5 text-[11px] text-[#8B716D]">通用例句</div>
                          <p className="font-english text-[14px] leading-relaxed text-[#1A1C1A]">
                            {universalEn}
                          </p>
                          {universalZh && (
                            <p className="mt-1 text-xs leading-relaxed text-[#58413E]">
                              {universalZh}
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            <div className="text-center text-[11px] text-[#8B716D]">
              {cardFlipped ? '点击翻回正面' : '点击查看背面'}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setCardFlipped(false);
                setCardIndex((i) => (i - 1 + flashcardDeck.length) % flashcardDeck.length);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2E0] bg-white px-4 py-2 text-xs font-medium text-[#58413E] hover:bg-[#F4F3F1]"
            >
              <ChevronLeft className="h-4 w-4" />
              上一张
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleMastered(currentFlashcard.id);
                setCardFlipped(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition ${
                currentFlashcard.mastered
                  ? 'border border-[#436654]/30 bg-[#C2E9D3]/35 text-[#436654]'
                  : 'bg-[#436654] text-white hover:bg-[#355243]'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              {currentFlashcard.mastered ? '已掌握（点此恢复待复习）' : '记住了 · 标为已掌握'}
            </button>

            <button
              type="button"
              onClick={() => {
                setCardFlipped(false);
                setCardIndex((i) => (i + 1) % flashcardDeck.length);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2E0] bg-white px-4 py-2 text-xs font-medium text-[#58413E] hover:bg-[#F4F3F1]"
            >
              下一张
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* Mode 3: Personalized Vocab Micro-Drill (New Context Cloze + Sentence Creation) */}
      {items.length > 0 && viewMode === 'drill' && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_360px]">
          {/* Left: New Context Cloze Drill */}
          <section className="rounded-xl border border-[#E3E2E0] bg-white p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E2E0] pb-3">
              <h2 className="text-sm font-semibold text-[#1A1C1A]">
                生词新语境选词填空（基于你的待复习生词动态出题）
              </h2>
              <button
                type="button"
                disabled={drillLoading}
                onClick={handleStartDrill}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#58413E] hover:bg-[#EFEEEB] disabled:opacity-50"
              >
                {drillLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#872016]" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                换一组题
              </button>
            </div>

            {drillLoading ? (
              <div className="flex items-center justify-center py-12 text-xs text-[#8B716D]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#872016]" />
                正在为你的生词生成全新迁移语境题...
              </div>
            ) : (
              <div className="space-y-4">
                {drillList.map((q, idx) => {
                  const chosen = drillAnswers[q.id];
                  const isRight = chosen?.toLowerCase() === q.targetWord.toLowerCase();
                  const [beforeBlank, afterBlank] = q.sentenceWithBlank.split('_____');
                  const matchedEntry = items.find(
                    (it) => it.word.toLowerCase() === q.targetWord.toLowerCase()
                  );

                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-4"
                    >
                      <div className="font-mono-num mb-2 text-[11px] font-semibold text-[#872016]">
                        Q{idx + 1} · 迁移语境填空
                      </div>
                      <p className="font-english mb-3 text-[15px] leading-relaxed text-[#1A1C1A]">
                        {beforeBlank}
                        <span
                          className={`mx-1 inline-block min-w-[84px] border-b-[1.5px] px-2 text-center font-medium ${
                            drillSubmitted
                              ? isRight
                                ? 'border-[#436654] text-[#436654]'
                                : 'border-[#872016] text-[#872016]'
                              : chosen
                                ? 'border-[#872016] text-[#872016]'
                                : 'border-[#8B716D]/50 text-[#8B716D]'
                          }`}
                        >
                          {chosen || '______'}
                        </span>
                        {afterBlank}
                      </p>

                      <div className="flex flex-wrap gap-2">
                        {q.options.map((opt) => {
                          const selected = chosen === opt;
                          const isAns = opt.toLowerCase() === q.targetWord.toLowerCase();
                          let cls =
                            'border-[#E3E2E0] bg-white text-[#1A1C1A] hover:border-[#8B716D]';
                          if (drillSubmitted) {
                            if (isAns) {
                              cls = 'border-[#436654] bg-[#C2E9D3]/45 text-[#1A1C1A] font-medium';
                            } else if (selected && !isAns) {
                              cls = 'border-[#872016] bg-[#FCDBD6]/50 text-[#872016] line-through';
                            } else {
                              cls = 'border-[#E3E2E0]/60 bg-white/50 text-[#8B716D]';
                            }
                          } else if (selected) {
                            cls = 'border-[#872016] bg-[#872016] text-white font-medium';
                          }
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={drillSubmitted}
                              onClick={() =>
                                setDrillAnswers((prev) => ({ ...prev, [q.id]: opt }))
                              }
                              className={`font-english rounded-full border px-3.5 py-1 text-xs transition ${cls}`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>

                      {drillSubmitted && (
                        <div className="mt-3 space-y-1.5 rounded-lg border border-[#E3E2E0] bg-white p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              className={`font-semibold ${
                                isRight ? 'text-[#436654]' : 'text-[#872016]'
                              }`}
                            >
                              {isRight
                                ? `✓ 答对了 · ${q.targetWord}（${q.meaning}）`
                                : `× 正确答案：${q.targetWord}（${q.meaning}）`}
                            </span>
                            {matchedEntry && !matchedEntry.mastered && isRight && (
                              <button
                                type="button"
                                onClick={() => onToggleMastered(matchedEntry.id)}
                                className="text-[11px] font-medium text-[#436654] hover:underline"
                              >
                                ✓ 标记已掌握
                              </button>
                            )}
                          </div>
                          {q.translationZh && (
                            <p className="text-[#1A1C1A]">参考译文：{q.translationZh}</p>
                          )}
                          <p className="text-[#58413E]">{q.clue}</p>
                        </div>
                      )}
                    </div>
                  );
                })}

                {!drillSubmitted && drillList.length > 0 && (
                  <button
                    type="button"
                    disabled={Object.keys(drillAnswers).length < drillList.length}
                    onClick={() => setDrillSubmitted(true)}
                    className="rounded-lg bg-[#872016] px-5 py-2 text-xs font-medium text-white hover:bg-[#6E1810] disabled:opacity-50"
                  >
                    提交核对
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Right: Active Sentence Creation Check */}
          <aside className="rounded-xl border border-[#E3E2E0] bg-white p-5 space-y-4">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1A1C1A]">
              <PenLine className="h-4 w-4 text-[#872016]" />
              选 1 个生词造句（AI 即时纠偏）
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#8B716D]">选择目标生词</label>
              <select
                value={sentenceTargetWord || activeDrillPool[0]?.word || ''}
                onChange={(e) => {
                  setSentenceTargetWord(e.target.value);
                  setSentenceResult(null);
                }}
                className="font-english w-full rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3 py-2 text-sm text-[#1A1C1A] outline-none focus:border-[#872016]"
              >
                {activeDrillPool.slice(0, 20).map((it) => (
                  <option key={it.id} value={it.word}>
                    {it.word} — {it.meaning.slice(0, 18)}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={3}
              value={studentSentence}
              onChange={(e) => setStudentSentence(e.target.value)}
              placeholder={`用 "${sentenceTargetWord || activeDrillPool[0]?.word || ''}" 写一句英文...`}
              className="font-english w-full resize-none rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3 text-sm leading-relaxed text-[#1A1C1A] outline-none focus:border-[#872016]"
            />

            <button
              type="button"
              disabled={checkingSentence || !studentSentence.trim()}
              onClick={handleCheckSentence}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#436654] py-2.5 text-xs font-medium text-white transition hover:bg-[#355243] disabled:opacity-50"
            >
              {checkingSentence && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              检查用法与搭配
            </button>

            {sentenceResult && (
              <div className="space-y-2 rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span
                    className={`font-semibold ${
                      sentenceResult.passed ? 'text-[#436654]' : 'text-[#872016]'
                    }`}
                  >
                    {sentenceResult.passed ? '✓ 用法准确' : '再微调一下'} · {sentenceResult.score} 分
                  </span>
                </div>
                <p className="leading-relaxed text-[#58413E]">{sentenceResult.feedbackZh}</p>
                <div className="rounded-lg bg-white p-2.5 ring-1 ring-[#E3E2E0]">
                  <div className="mb-0.5 text-[11px] text-[#8B716D]">地道参考</div>
                  <p className="font-english text-[13.5px] text-[#1A1C1A]">
                    {sentenceResult.polishedEn}
                  </p>
                </div>
                <div className="text-[11.5px] text-[#436654]">
                  高频搭配：{sentenceResult.collocationTip}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Mode 1: Classic Two-Column Word List */}
      {viewMode === 'list' && (
        <>
          {/* Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-[#EFEEEB] p-0.5 text-xs">
          {[
            { id: 'all' as const, label: `全部 (${items.length})` },
            { id: 'review' as const, label: `待复习 (${reviewCount})` },
            { id: 'mastered' as const, label: `已掌握 (${masteredCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-[6px] px-3 py-1 font-medium transition ${
                statusFilter === tab.id
                  ? 'bg-white text-[#1A1C1A] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                  : 'text-[#58413E] hover:text-[#1A1C1A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-[#8B716D]">
          <span>难度：</span>
          <select
            value={cefrFilter}
            onChange={(e) => setCefrFilter(e.target.value as 'ALL' | CefrLevel)}
            className="rounded-lg border border-[#E3E2E0] bg-white px-2.5 py-1 text-xs font-medium text-[#1A1C1A] outline-none focus:border-[#872016]"
          >
            <option value="ALL">全部难度</option>
            <option value="B1">基础/大一</option>
            <option value="B2">四级核心</option>
            <option value="C1">六级核心</option>
            <option value="C2">考研拔高</option>
          </select>
        </div>
      </div>

      {/* Main Two-Column Vocabulary Workspace */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E3E2E0] bg-white py-20 text-center text-xs text-[#8B716D]">
          生词本还是空的。在「单句精析」或「篇章伴读」中点击任意生词即可一键收藏。
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_360px]">
          {/* Left Word List Card */}
          <section className="divide-y divide-[#E3E2E0] rounded-xl border border-[#E3E2E0] bg-white">
            {filtered.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#8B716D]">
                当前筛选条件下暂无词汇
              </div>
            ) : (
              filtered.map((item) => {
                const isActive = activeItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={`flex cursor-pointer items-center justify-between gap-4 px-5 py-4 transition ${
                      isActive ? 'bg-[#F4F3F1]/80' : 'hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-english text-[16.5px] font-semibold text-[#1A1C1A]">
                          {item.word}
                        </span>
                        <span className="text-xs text-[#436654]">
                          {item.pos} · {formatExamLevel(item.cefr)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#58413E]">
                        {item.meaning}
                      </p>
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleMastered(item.id)}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                          item.mastered ? 'text-[#436654]' : 'text-[#872016]'
                        }`}
                        title="点击切换掌握状态"
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.mastered ? 'bg-[#436654]' : 'bg-[#872016]'
                          }`}
                        />
                        {item.mastered ? '已掌握' : '待复习'}
                      </button>
                      <button
                        type="button"
                        onClick={() => speak(item.word)}
                        className="rounded p-1 text-[#8B716D] hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
                        title="朗读"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>

          {/* Right Selected Word Detail Card */}
          <aside className="space-y-4 lg:sticky lg:top-6">
            {activeItem && (
              <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
                <div className="mb-4 flex items-start justify-between gap-2 border-b border-[#E3E2E0] pb-4">
                  <div>
                    <h2 className="font-english text-[24px] font-semibold text-[#1A1C1A]">
                      {activeItem.word}
                    </h2>
                    <div className="font-mono-num mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      {activeItem.phonetic && (
                        <span className="text-[#8B716D]">{activeItem.phonetic}</span>
                      )}
                      <span className="text-[#436654]">
                        {activeItem.pos} · {formatExamLevel(activeItem.cefr)}
                      </span>
                      {getExamTagForCefr(activeItem.cefr, activeItem.word) && (
                        <span className="text-[#872016]">
                          · {getExamTagForCefr(activeItem.cefr, activeItem.word)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => speak(activeItem.word)}
                    className="rounded-md p-1.5 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="mb-1 text-xs text-[#8B716D]">释义</div>
                    <p className="text-[14px] leading-relaxed text-[#1A1C1A]">
                      {activeItem.meaning}
                    </p>
                  </div>

                  {activeDictMeta && (
                    <div>
                      <div className="mb-1 text-xs text-[#8B716D]">地道例句</div>
                      <p className="font-english text-[14px] leading-relaxed text-[#1A1C1A]">
                        {activeDictMeta.exampleEn}
                      </p>
                      <p className="mt-0.5 text-xs text-[#58413E]">
                        {activeDictMeta.exampleZh}
                      </p>
                    </div>
                  )}

                  {activeItem.contextSentence && (
                    <div className="border-l-2 border-[#436654] pl-3.5">
                      <div className="mb-1 text-[11px] font-medium text-[#436654]">
                        原句语境
                      </div>
                      <p className="font-english text-[14px] leading-relaxed text-[#1A1C1A]">
                        {activeItem.contextSentence}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate text-[#8B716D]">
                          {activeItem.sourceLabel || `收藏于 ${activeItem.addedAt}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToSentence(activeItem.contextSentence!)}
                          className="shrink-0 font-medium text-[#872016] hover:underline"
                        >
                          拆解原句 →
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 border-t border-[#E3E2E0] pt-4">
                    <button
                      type="button"
                      onClick={() => onToggleMastered(activeItem.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#EFEEEB]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#436654]" />
                      {activeItem.mastered ? '标记为待复习' : '标记为已掌握'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(activeItem.id)}
                      className="text-xs text-[#8B716D] transition hover:text-[#872016]"
                    >
                      移出生词本
                    </button>
                  </div>
                </div>
              </section>
            )}

            <button
              type="button"
              onClick={onOpenTutor}
              className="flex w-full items-center justify-between rounded-xl border border-[#E3E2E0] bg-[#F4F3F1] px-4 py-3 text-xs font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
            >
              <span className="inline-flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-[#872016]" />
                想对比近义词或造句练习？向助教提问
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[#8B716D]" />
            </button>
          </aside>
        </div>
      )}
        </>
      )}
    </div>
  );
};
