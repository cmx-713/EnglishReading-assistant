import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileUp,
  SlidersHorizontal,
  Sparkles,
  Target,
  Volume2,
  Square,
} from 'lucide-react';
import {
  BookTag,
  CefrLevel,
  DifficultyVariant,
  DiscoveryArticle,
  LearnerProfile,
  LearningRecords,
  SavedVocabEntry,
  ThemeDomainId,
} from '../types';
import { BOOK_TAGS, DISCOVERY_ARTICLES, THEME_DOMAINS } from '../data/discoveryCatalog';
import { recommendArticles } from '../utils/recommender';

interface Props {
  articles?: DiscoveryArticle[];
  records: LearningRecords;
  vocabBook: SavedVocabEntry[];
  learnerProfile: LearnerProfile;
  onUpdateProfile: (profile: LearnerProfile) => void;
  onOpenArticle: (article: DiscoveryArticle, initialVariant?: DifficultyVariant) => void;
  onJumpToImport: () => void;
  onJumpToSingleSentence: () => void;
}

function formatLevelLabel(level: CefrLevel): string {
  if (level === 'B1' || level === 'A2' || level === 'A1') return '基础';
  if (level === 'B2') return '四级';
  return '六级/考研';
}

export const DiscoveryHall: React.FC<Props> = ({
  articles,
  records,
  vocabBook,
  learnerProfile,
  onUpdateProfile,
  onOpenArticle,
  onJumpToImport,
  onJumpToSingleSentence,
}) => {
  const catalogArticles = articles && articles.length > 0 ? articles : DISCOVERY_ARTICLES;
  const [selectedBook, setSelectedBook] = useState<'ALL' | BookTag>('ALL');
  const [selectedDomain, setSelectedDomain] = useState<'ALL' | ThemeDomainId>('ALL');
  const [selectedLevel, setSelectedLevel] = useState<'ALL' | CefrLevel>('ALL');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);

  const { items: recommendedItems } = useMemo(
    () => recommendArticles(catalogArticles, records, vocabBook, learnerProfile, 2),
    [catalogArticles, records, vocabBook, learnerProfile]
  );

  const togglePreferredDomain = (domainId: ThemeDomainId) => {
    const exists = learnerProfile.preferredDomains.includes(domainId);
    const next = exists
      ? learnerProfile.preferredDomains.filter((d) => d !== domainId)
      : [...learnerProfile.preferredDomains, domainId];
    onUpdateProfile({ ...learnerProfile, preferredDomains: next });
  };

  const domainMap = useMemo(() => {
    const map = new Map<ThemeDomainId, (typeof THEME_DOMAINS)[number]>();
    THEME_DOMAINS.forEach((d) => map.set(d.id, d));
    return map;
  }, []);

  const filteredArticles = useMemo(() => {
    return catalogArticles.filter((art) => {
      if (selectedBook !== 'ALL' && art.bookTag !== selectedBook) return false;
      if (selectedDomain !== 'ALL' && art.themeDomain !== selectedDomain) return false;
      if (selectedLevel !== 'ALL' && art.cefrLevel !== selectedLevel) return false;
      return true;
    });
  }, [catalogArticles, selectedBook, selectedDomain, selectedLevel]);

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
      {/* Editorial Minimal Header */}
      <section className="flex flex-col justify-between gap-4 border-b border-[#E3E2E0] pb-5 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#1A1C1A]">
            主题阅读导览
          </h1>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onJumpToImport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#6E1810]"
          >
            <FileUp className="h-3.5 w-3.5" />
            导入课本 / PDF / 拍照
          </button>
          <button
            type="button"
            onClick={onJumpToSingleSentence}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-white px-3.5 py-2 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#F4F3F1]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#872016]" />
            单句精析
          </button>
        </div>
      </section>

      {/* Clean Personalized Recommendation Strip (Top 2) */}
      <section className="rounded-2xl border border-[#E3E2E0] bg-white p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#436654] px-2.5 py-1 text-[11px] font-semibold text-white">
            <Target className="h-3 w-3" />
            为你推荐
          </span>
          <button
            type="button"
            onClick={() => setProfileEditorOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-2.5 py-1 text-[11.5px] font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
          >
            <SlidersHorizontal className="h-3 w-3 text-[#872016]" />
            {profileEditorOpen ? '收起设置' : '阅读偏好'}
          </button>
        </div>

        {profileEditorOpen && (
          <div className="mb-4 space-y-3 rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#58413E]">当前所在学期：</span>
              {(['ALL', ...BOOK_TAGS] as const).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onUpdateProfile({ ...learnerProfile, bookTag: tag })}
                  className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition ${
                    learnerProfile.bookTag === tag
                      ? 'bg-[#872016] text-white'
                      : 'bg-white text-[#58413E] ring-1 ring-[#E3E2E0] hover:bg-[#F4F3F1]'
                  }`}
                >
                  {tag === 'ALL' ? '不限学期' : tag}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#58413E]">目标阅读梯度：</span>
              {(
                [
                  { id: 'B1' as const, label: '基础（高中/大一）' },
                  { id: 'B2' as const, label: '四级（大二主流）' },
                  { id: 'C1' as const, label: '六级/考研（原版拔高）' },
                ]
              ).map((lv) => (
                <button
                  key={lv.id}
                  type="button"
                  onClick={() => onUpdateProfile({ ...learnerProfile, targetLevel: lv.id })}
                  className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition ${
                    learnerProfile.targetLevel === lv.id
                      ? 'bg-[#436654] text-white'
                      : 'bg-white text-[#58413E] ring-1 ring-[#E3E2E0] hover:bg-[#F4F3F1]'
                  }`}
                >
                  {lv.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-[#58413E]">关注主题域（可多选）：</span>
              {THEME_DOMAINS.map((d) => {
                const picked = learnerProfile.preferredDomains.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => togglePreferredDomain(d.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                      picked
                        ? 'bg-[#1A1C1A] text-white'
                        : 'bg-white text-[#58413E] ring-1 ring-[#E3E2E0] hover:bg-[#F4F3F1]'
                    }`}
                  >
                    {d.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {recommendedItems.map(({ article, suggestedVariant }) => {
            const domain = domainMap.get(article.themeDomain);
            return (
              <div
                key={`rec-${article.id}`}
                onClick={() => onOpenArticle(article, suggestedVariant)}
                className="group flex cursor-pointer flex-col justify-between rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-4 transition hover:border-[#872016]/45 hover:bg-white"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      {domain && (
                        <span className="rounded-md bg-[#C2E9D3]/40 px-2 py-0.5 font-medium text-[#436654]">
                          {domain.shortLabel}
                        </span>
                      )}
                      <span className="rounded-md border border-[#E3E2E0] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[#58413E]">
                        {formatLevelLabel(article.cefrLevel)}
                      </span>
                    </div>
                    {article.isPinned && (
                      <span className="rounded-md bg-[#FCDBD6]/60 px-2 py-0.5 text-[10.5px] font-semibold text-[#872016]">
                        置顶
                      </span>
                    )}
                  </div>
                  <h3 className="font-english text-[16.5px] font-semibold leading-snug text-[#1A1C1A] transition group-hover:text-[#872016]">
                    {article.title}
                  </h3>
                  <p className="mt-1 text-xs text-[#58413E]">{article.titleZh}</p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[#E3E2E0]/75 pt-2.5 text-[11.5px]">
                  <span className="font-mono-num text-[#8B716D]">
                    约 {article.readingMinutes} 分钟 · {article.wordCount} 词
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#872016]">
                    立即精读
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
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
                  {tag === 'ALL' ? `全部 (${catalogArticles.length})` : tag}
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded-lg bg-white p-0.5 text-[11.5px] ring-1 ring-[#E3E2E0]">
            {(
              [
                { id: 'ALL', label: '全部难度' },
                { id: 'B1', label: '基础' },
                { id: 'B2', label: '四级' },
                { id: 'C1', label: '六级/考研' },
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
            const count = catalogArticles.filter((a) => a.themeDomain === domain.id).length;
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
                      {domain && (
                        <span className="rounded-md bg-[#C2E9D3]/35 px-2 py-0.5 text-[11px] font-medium text-[#436654]">
                          {domain.shortLabel}
                        </span>
                      )}
                      <span className="rounded-md border border-[#E3E2E0] px-1.5 py-0.5 text-[10.5px] font-medium text-[#58413E]">
                        {formatLevelLabel(article.cefrLevel)}
                      </span>
                    </div>
                    {article.isPinned && (
                      <span className="rounded-md bg-[#FCDBD6]/60 px-2 py-0.5 text-[10.5px] font-semibold text-[#872016]">
                        置顶
                      </span>
                    )}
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
