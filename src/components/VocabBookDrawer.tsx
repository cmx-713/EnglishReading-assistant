import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  MessageSquareText,
  Search,
  Volume2,
} from 'lucide-react';
import { CefrLevel, SavedVocabEntry } from '../types';
import { getExamTagForCefr, lookupCefrWord } from '../utils/cefr';

interface Props {
  items: SavedVocabEntry[];
  onToggleMastered: (id: string) => void;
  onDelete: (id: string) => void;
  onJumpToSentence: (sentence: string) => void;
  onOpenTutor: () => void;
}

export const VocabBookPage: React.FC<Props> = ({
  items,
  onToggleMastered,
  onDelete,
  onJumpToSentence,
  onOpenTutor,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'review' | 'mastered'>('all');
  const [cefrFilter, setCefrFilter] = useState<'ALL' | CefrLevel>('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id || null);

  const reviewCount = useMemo(() => items.filter((i) => !i.mastered).length, [items]);
  const masteredCount = useMemo(() => items.filter((i) => i.mastered).length, [items]);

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
        <div className="flex items-baseline gap-3">
          <h1 className="text-[18px] font-semibold text-[#1A1C1A]">生词本</h1>
          <span className="font-mono-num text-xs text-[#8B716D]">
            共 {items.length} 词 · 待复习 {reviewCount}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            className="font-mono-num rounded-lg border border-[#E3E2E0] bg-white px-2.5 py-1 text-xs font-medium text-[#1A1C1A] outline-none focus:border-[#872016]"
          >
            <option value="ALL">全部 CEFR</option>
            <option value="B1">B1</option>
            <option value="B2">B2</option>
            <option value="C1">C1</option>
            <option value="C2">C2</option>
          </select>
        </div>
      </div>

      {/* Main Two-Column Vocabulary Workspace */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E3E2E0] bg-white py-20 text-center text-xs text-[#8B716D]">
          生词本还是空的。在「单句精析」或「篇章伴读」中点击任意 CEFR 生词即可一键收藏。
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
                        <span className="font-mono-num text-xs text-[#436654]">
                          {item.pos} · {item.cefr}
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
                        {activeItem.pos} · {activeItem.cefr}
                      </span>
                      {getExamTagForCefr(activeItem.cefr, activeItem.word) && (
                        <span className="text-[#436654]">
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
    </div>
  );
};
