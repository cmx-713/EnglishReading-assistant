import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  Compass,
  FileUp,
  Sparkles,
  Volume2,
  Square,
} from 'lucide-react';
import { BookTag, CefrLevel, DiscoveryArticle, ThemeDomainId } from '../types';
import { BOOK_TAGS, DISCOVERY_ARTICLES, THEME_DOMAINS } from '../data/discoveryCatalog';

interface Props {
  onOpenArticle: (article: DiscoveryArticle) => void;
  onJumpToImport: () => void;
  onJumpToSingleSentence: () => void;
}

export const DiscoveryHall: React.FC<Props> = ({
  onOpenArticle,
  onJumpToImport,
  onJumpToSingleSentence,
}) => {
  const [selectedBook, setSelectedBook] = useState<'ALL' | BookTag>('ALL');
  const [selectedDomain, setSelectedDomain] = useState<'ALL' | ThemeDomainId>('ALL');
  const [selectedLevel, setSelectedLevel] = useState<'ALL' | CefrLevel>('ALL');
  const [playingId, setPlayingId] = useState<string | null>(null);

  const domainMap = useMemo(() => {
    const map = new Map<ThemeDomainId, (typeof THEME_DOMAINS)[number]>();
    THEME_DOMAINS.forEach((d) => map.set(d.id, d));
    return map;
  }, []);

  const filteredArticles = useMemo(() => {
    return DISCOVERY_ARTICLES.filter((art) => {
      if (selectedBook !== 'ALL' && art.bookTag !== selectedBook) return false;
      if (selectedDomain !== 'ALL' && art.themeDomain !== selectedDomain) return false;
      if (selectedLevel !== 'ALL' && art.cefrLevel !== selectedLevel) return false;
      return true;
    });
  }, [selectedBook, selectedDomain, selectedLevel]);

  const handlePreviewSpeak = (e: React.MouseEvent, article: DiscoveryArticle) => {
    e.stopPropagation();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    if (playingId === article.id) {
      window.speechSynthesis.cancel();
      setPlayingId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const leadSentence =
      article.passage.paragraphs[0]?.sentences.slice(0, 2).map((s) => s.text).join(' ') ||
      article.title;
    const utter = new SpeechSynthesisUtterance(leadSentence);
    utter.lang = 'en-US';
    utter.rate = 0.92;
    utter.onend = () => setPlayingId(null);
    utter.onerror = () => setPlayingId(null);
    setPlayingId(article.id);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="space-y-6">
      {/* Editorial Hero Header */}
      <section className="rounded-2xl border border-[#E3E2E0] bg-white px-6 py-6 sm:px-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[#F4F3F1] px-3 py-1 text-[11px] font-medium text-[#872016]">
              <Compass className="h-3.5 w-3.5" />
              《大学英语 1–4》跨册主题域 · 同主题拓展阅读大厅
            </div>
            <h1 className="text-[24px] font-semibold tracking-tight text-[#1A1C1A] sm:text-[26px]">
              不知道读什么？按你的学期与主题选一篇开始精读
            </h1>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[#58413E]">
              围绕 4 册教材 24 个单元重构为 <strong className="font-semibold text-[#1A1C1A]">6 大螺旋进阶主题域</strong>，每篇均内置 <strong className="font-semibold text-[#436654]">原版 / 四级 B2 / 基础支架 B1</strong> 三级难度切换、逐词查词、段落译文与高阶词遮挡自测；也可随时导入课本段落或 PDF 自由精析。
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onJumpToImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[#6E1810]"
            >
              <FileUp className="h-3.5 w-3.5" />
              导入课本 / PDF / 拍照
            </button>
            <button
              type="button"
              onClick={onJumpToSingleSentence}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#EFEEEB]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#872016]" />
              直接拆长难句
            </button>
          </div>
        </div>
      </section>

      {/* Dual-Axis Filter Bar: Book/Channel + 6 Cross-Book Thematic Domains */}
      <section className="space-y-3 rounded-xl border border-[#E3E2E0] bg-[#F4F3F1]/75 p-4">
        {/* Row 1: Book / Semester Tabs + Difficulty Level */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-[#8B716D]">按册次频道：</span>
            {(['ALL', ...BOOK_TAGS] as const).map((tag) => {
              const active = selectedBook === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedBook(tag)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-[#872016] text-white shadow-[0_1px_2px_rgba(135,32,22,0.2)]'
                      : 'bg-white text-[#58413E] ring-1 ring-[#E3E2E0] hover:bg-[#FAF9F6] hover:text-[#1A1C1A]'
                  }`}
                >
                  {tag === 'ALL' ? `全部 (${DISCOVERY_ARTICLES.length})` : tag}
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded-lg bg-white p-0.5 text-[11.5px] ring-1 ring-[#E3E2E0]">
            {(
              [
                { id: 'ALL', label: '全部难度' },
                { id: 'B1', label: '大一 B1' },
                { id: 'B2', label: '大二 B2' },
                { id: 'C1', label: '拔高 C1' },
              ] as const
            ).map((lv) => (
              <button
                key={lv.id}
                type="button"
                onClick={() => setSelectedLevel(lv.id)}
                className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                  selectedLevel === lv.id
                    ? 'bg-[#F4F3F1] text-[#872016]'
                    : 'text-[#58413E] hover:text-[#1A1C1A]'
                }`}
              >
                {lv.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: 6 Cross-Book Thematic Domains */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E3E2E0]/80 pt-3">
          <span className="mr-1 text-[11px] font-medium text-[#8B716D]">跨册主题域：</span>
          <button
            type="button"
            onClick={() => setSelectedDomain('ALL')}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              selectedDomain === 'ALL'
                ? 'bg-[#1A1C1A] text-white'
                : 'bg-white text-[#58413E] ring-1 ring-[#E3E2E0] hover:bg-[#FAF9F6]'
            }`}
          >
            全部 6 大主题
          </button>
          {THEME_DOMAINS.map((domain) => {
            const active = selectedDomain === domain.id;
            const count = DISCOVERY_ARTICLES.filter((a) => a.themeDomain === domain.id).length;
            return (
              <button
                key={domain.id}
                type="button"
                onClick={() => setSelectedDomain(domain.id)}
                title={`${domain.label}（${domain.bookUnits}）`}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-[#436654] text-white'
                    : 'bg-white text-[#58413E] ring-1 ring-[#E3E2E0] hover:bg-[#FAF9F6] hover:text-[#1A1C1A]'
                }`}
              >
                {domain.shortLabel}
                <span className={`ml-1 font-mono-num text-[10.5px] ${active ? 'text-white/80' : 'text-[#8B716D]'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Domain Context Strip */}
      {selectedDomain !== 'ALL' && domainMap.get(selectedDomain) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#436654]/25 bg-[#C2E9D3]/20 px-4 py-2.5 text-xs text-[#1A1C1A]">
          <div>
            <span className="font-semibold text-[#436654]">
              {domainMap.get(selectedDomain)!.label}
            </span>
            <span className="mx-2 text-[#8B716D]">·</span>
            <span className="text-[#58413E]">{domainMap.get(selectedDomain)!.description}</span>
          </div>
          <span className="font-mono-num text-[11px] text-[#436654]">
            关联教材：{domainMap.get(selectedDomain)!.bookUnits}
          </span>
        </div>
      )}

      {/* Editorial Bento Article Grid */}
      {filteredArticles.length === 0 ? (
        <div className="rounded-xl border border-[#E3E2E0] bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-[#1A1C1A]">当前筛选条件下暂无匹配文章</p>
          <p className="mt-1 text-xs text-[#8B716D]">
            你可以放宽筛选条件，或直接点击右上角导入自己的英文教材与阅读材料。
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedBook('ALL');
              setSelectedDomain('ALL');
              setSelectedLevel('ALL');
            }}
            className="mt-4 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#872016] hover:bg-[#F4F3F1]"
          >
            重置全部筛选
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {filteredArticles.map((article) => {
            const domain = domainMap.get(article.themeDomain);
            const isPlaying = playingId === article.id;

            return (
              <article
                key={article.id}
                onClick={() => onOpenArticle(article)}
                className="group flex cursor-pointer flex-col justify-between rounded-xl border border-[#E3E2E0] bg-white p-5 transition hover:border-[#872016]/45 hover:shadow-[0_6px_20px_rgba(26,28,26,0.05)]"
              >
                <div>
                  {/* Top Metadata Badges */}
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-[#F4F3F1] px-2 py-0.5 text-[11px] font-semibold text-[#872016]">
                        {article.unitRef}
                      </span>
                      {domain && (
                        <span className="rounded-md bg-[#C2E9D3]/35 px-2 py-0.5 text-[11px] font-medium text-[#436654]">
                          {domain.shortLabel}
                        </span>
                      )}
                      <span className="font-mono-num rounded-md border border-[#E3E2E0] px-1.5 py-0.5 text-[10.5px] font-medium text-[#58413E]">
                        {article.cefrLevel}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#8B716D]">{article.sourceLabel}</span>
                  </div>

                  {/* Editorial Hook & Titles */}
                  <h2 className="font-english text-[19px] font-semibold leading-snug text-[#1A1C1A] transition group-hover:text-[#872016]">
                    {article.title}
                  </h2>
                  <p className="mt-1 text-[13px] font-medium text-[#58413E]">
                    {article.titleZh}
                  </p>
                  <p className="mt-2.5 text-[13px] leading-relaxed text-[#58413E]/90">
                    {article.hookZh}
                  </p>

                  {/* Key Expressions Preview */}
                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    {article.keyExpressions.map((expr) => (
                      <span
                        key={expr}
                        className="font-english rounded-md bg-[#FAF9F6] px-2 py-0.5 text-[11.5px] text-[#58413E] ring-1 ring-[#E3E2E0]/80"
                      >
                        {expr}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Footer Action Bar */}
                <div className="mt-5 flex items-center justify-between border-t border-[#E3E2E0]/75 pt-3.5">
                  <div className="font-mono-num flex items-center gap-3 text-[11.5px] text-[#8B716D]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      约 {article.readingMinutes} 分钟
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="h-3.5 w-3.5" />
                      {article.wordCount} 词
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => handlePreviewSpeak(e, article)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition ${
                        isPlaying
                          ? 'border-[#872016] bg-[#FCDBD6]/40 text-[#872016]'
                          : 'border-[#E3E2E0] bg-[#FAF9F6] text-[#58413E] hover:bg-[#EFEEEB] hover:text-[#1A1C1A]'
                      }`}
                      title="试听开篇两句英文朗读"
                    >
                      {isPlaying ? (
                        <>
                          <Square className="h-3 w-3 fill-current" />
                          停止
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5" />
                          导听
                        </>
                      )}
                    </button>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#872016] px-3 py-1.5 text-[11.5px] font-medium text-white transition group-hover:bg-[#6E1810]">
                      立即精读
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
