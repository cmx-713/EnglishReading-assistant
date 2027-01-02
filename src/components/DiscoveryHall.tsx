import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileUp,
  Flame,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  Volume2,
  Square,
  X,
} from 'lucide-react';
import {
  CefrLevel,
  DifficultyVariant,
  DiscoveryArticle,
  LearnerProfile,
  LearningRecords,
  SavedVocabEntry,
  ThemeDomainId,
} from '../types';
import { DISCOVERY_ARTICLES, THEME_DOMAINS } from '../data/discoveryCatalog';
import { getArticleCoverVisual } from '../utils/coverArt';
import { recommendArticles } from '../utils/recommender';
import { speakNaturalEnglish, stopAllSpeech } from '../utils/speech';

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
  if (level === 'B1' || level === 'A2' || level === 'A1') return '四级';
  if (level === 'B2') return '六级';
  return '原版';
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
  const catalogArticles = articles ?? DISCOVERY_ARTICLES;
  const [selectedDomain, setSelectedDomain] = useState<'ALL' | ThemeDomainId>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(5); // 1 hero + 4 secondary cards initially
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);

  const { items: recommendedItems } = useMemo(
    () => recommendArticles(catalogArticles, records, vocabBook, learnerProfile, 2),
    [catalogArticles, records, vocabBook, learnerProfile]
  );

  // Lightweight student reading check-in metrics (this week / total words / streak / reflections)
  const readingCheckin = useMemo(() => {
    const logs = records.readingLogs || [];
    const now = new Date();
    const dayOfWeek = now.getDay() === 0 ? 7 : now.getDay(); // Mon=1..Sun=7
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (dayOfWeek - 1));
    const weekStartTs = weekStart.getTime();

    const weekTitles = new Set<string>();
    const activeDates = new Set<string>();
    let totalWords = 0;

    for (const l of logs) {
      totalWords += l.wordCount || 0;
      if (l.dateStr) activeDates.add(l.dateStr);
      if (l.timestamp >= weekStartTs) {
        weekTitles.add(l.passageTitle);
      }
    }

    // Also include dates from reflections / quizzes / difficultyLogs so streak reflects real study
    const toDateStr = (ts?: number) => {
      if (!ts) return '';
      const d = new Date(ts);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
    };
    (records.difficultyLogs || []).forEach((d) => {
      const ds = toDateStr(d.timestamp);
      if (ds) activeDates.add(ds);
      if (d.timestamp >= weekStartTs) weekTitles.add(d.passageTitle);
    });
    (records.reflections || []).forEach((r) => {
      const ds = toDateStr(r.timestamp);
      if (ds) activeDates.add(ds);
    });
    (records.quizzes || []).forEach((q) => {
      const ds = toDateStr(q.timestamp);
      if (ds) activeDates.add(ds);
    });

    // Compute consecutive streak days (starting from today, or yesterday if not read today yet)
    let streakDays = 0;
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayStr = toDateStr(cursor.getTime());
    if (!activeDates.has(todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (activeDates.has(toDateStr(cursor.getTime()))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    const totalArticles = new Set([
      ...logs.map((l) => l.passageTitle),
      ...(records.difficultyLogs || []).map((d) => d.passageTitle),
    ]).size;

    return {
      weekArticles: weekTitles.size,
      totalArticles,
      totalWords,
      streakDays,
      reflectionsCount: (records.reflections || []).length,
    };
  }, [records]);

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
    const q = searchQuery.trim().toLowerCase();
    return catalogArticles.filter((art) => {
      if (selectedDomain !== 'ALL' && art.themeDomain !== selectedDomain) return false;
      if (q) {
        const domainLabel = domainMap.get(art.themeDomain)?.label || '';
        const haystack = [
          art.title,
          art.titleZh,
          art.hookZh,
          art.sourceLabel,
          domainLabel,
          ...(art.keyExpressions || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [catalogArticles, selectedDomain, searchQuery, domainMap]);

  const displayedArticles = useMemo(
    () => filteredArticles.slice(0, visibleCount),
    [filteredArticles, visibleCount]
  );
  const remainingCount = Math.max(0, filteredArticles.length - displayedArticles.length);

  const handlePreviewSpeak = (e: React.MouseEvent, article: DiscoveryArticle) => {
    e.stopPropagation();
    if (playingId === article.id) {
      stopAllSpeech();
      setPlayingId(null);
      return;
    }

    const leadSentence =
      article.passage.paragraphs[0]?.sentences.slice(0, 2).map((s) => s.text).join(' ') ||
      article.title;
    setPlayingId(article.id);
    speakNaturalEnglish(leadSentence, {
      rate: 0.95,
      onEnd: () => setPlayingId((curr) => (curr === article.id ? null : curr)),
      onError: () => setPlayingId((curr) => (curr === article.id ? null : curr)),
    });
  };

  return (
    <div className="space-y-6">
      {/* Editorial Minimal Header */}
      <section className="flex flex-col justify-between gap-4 border-b border-[#E3E2E0] pb-5 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#1A1C1A]">
            主题阅读导览
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#58413E]">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5 text-[#436654]" />
              本周已读{' '}
              <strong className="font-mono-num font-semibold text-[#1A1C1A]">
                {readingCheckin.weekArticles}
              </strong>{' '}
              篇
            </span>
            <span className="text-[#E3E2E0]">·</span>
            <span className="inline-flex items-center gap-1">
              累计阅读{' '}
              <strong className="font-mono-num font-semibold text-[#1A1C1A]">
                {readingCheckin.totalWords.toLocaleString()}
              </strong>{' '}
              词
            </span>
            <span className="text-[#E3E2E0]">·</span>
            <span className="inline-flex items-center gap-1">
              <Flame
                className={`h-3.5 w-3.5 ${
                  readingCheckin.streakDays > 0 ? 'text-[#872016]' : 'text-[#8B716D]/60'
                }`}
              />
              连续阅读{' '}
              <strong
                className={`font-mono-num font-semibold ${
                  readingCheckin.streakDays > 0 ? 'text-[#872016]' : 'text-[#1A1C1A]'
                }`}
              >
                {readingCheckin.streakDays}
              </strong>{' '}
              天
            </span>
            {readingCheckin.reflectionsCount > 0 && (
              <>
                <span className="text-[#E3E2E0]">·</span>
                <span>
                  微思辨{' '}
                  <strong className="font-mono-num font-semibold text-[#436654]">
                    {readingCheckin.reflectionsCount}
                  </strong>{' '}
                  篇
                </span>
              </>
            )}
          </div>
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
              <span className="font-medium text-[#58413E]">目标阅读梯度：</span>
              {(
                [
                  { id: 'B1' as const, label: '四级' },
                  { id: 'B2' as const, label: '六级' },
                  { id: 'C1' as const, label: '原版（考研/拔高）' },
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

      {/* Single-Row Minimal Thematic Tabs + Search */}
      <section className="flex flex-col gap-2.5 border-b border-[#E3E2E0] pb-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={() => {
              setSelectedDomain('ALL');
              setVisibleCount(5);
            }}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
              selectedDomain === 'ALL'
                ? 'bg-[#872016] text-white'
                : 'text-[#58413E] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]'
            }`}
          >
            全部
            <span
              className={`ml-1 font-mono-num text-[10.5px] ${
                selectedDomain === 'ALL' ? 'text-white/80' : 'text-[#8B716D]'
              }`}
            >
              {catalogArticles.length}
            </span>
          </button>
          {THEME_DOMAINS.map((domain) => {
            const count = catalogArticles.filter((a) => a.themeDomain === domain.id).length;
            if (count === 0) return null;
            const active = selectedDomain === domain.id;
            return (
              <button
                key={domain.id}
                type="button"
                onClick={() => {
                  setSelectedDomain(domain.id);
                  setVisibleCount(5);
                }}
                title={domain.label}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-[#436654] text-white'
                    : 'text-[#58413E] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]'
                }`}
              >
                {domain.shortLabel}
                <span
                  className={`ml-1 font-mono-num text-[10.5px] ${
                    active ? 'text-white/80' : 'text-[#8B716D]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8B716D]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleCount(5);
            }}
            placeholder="搜索主题或关键词..."
            className="w-full rounded-full border border-[#E3E2E0] bg-white py-1.5 pl-8 pr-7 text-xs text-[#1A1C1A] outline-none transition sm:w-[190px] sm:focus:w-[230px] focus:border-[#872016]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8B716D] hover:text-[#1A1C1A]"
              title="清空搜索"
            >
              <X className="h-3 w-3" />
            </button>
          )}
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
              setSelectedDomain('ALL');
              setSearchQuery('');
              setVisibleCount(5);
            }}
            className="mt-4 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#872016] hover:bg-[#F4F3F1]"
          >
            重置全部筛选
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Featured Hero Cover Card (Pinned / Top Article) */}
          {(() => {
            const hero = displayedArticles[0];
            const domain = domainMap.get(hero.themeDomain);
            const cover = getArticleCoverVisual(
              hero.id,
              hero.themeDomain,
              `${hero.title} ${hero.titleZh || ''}`
            );
            const isPlaying = playingId === hero.id;
            return (
              <article
                key={hero.id}
                onClick={() => onOpenArticle(hero)}
                style={{ background: cover.fallbackGradient }}
                className="group relative flex min-h-[270px] cursor-pointer flex-col justify-end overflow-hidden rounded-2xl border border-[#E3E2E0]/80 shadow-[0_8px_28px_rgba(26,28,26,0.08)] sm:min-h-[300px]"
              >
                <img
                  src={cover.imageUrl}
                  alt={hero.title}
                  loading="eager"
                  className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />

                {hero.isPinned && (
                  <span className="absolute right-5 top-5 rounded-full bg-[#872016] px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
                    置顶
                  </span>
                )}

                <div className="relative z-10 p-6 sm:p-7">
                  <div className="mb-2.5 flex flex-wrap items-center gap-2">
                    {domain && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-sm ${cover.tagBg}`}
                      >
                        {domain.shortLabel}
                      </span>
                    )}
                    <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
                      {formatLevelLabel(hero.cefrLevel)}
                    </span>
                  </div>

                  <h2 className="text-[22px] font-bold leading-snug text-white sm:text-[26px]">
                    {hero.titleZh || hero.title}
                  </h2>
                  <p className="font-english mt-1.5 line-clamp-1 text-[14.5px] font-medium text-white/85">
                    {hero.title}
                  </p>
                  {hero.hookZh && (
                    <p className="mt-2 line-clamp-2 max-w-3xl text-[13px] leading-relaxed text-white/75">
                      {hero.hookZh}
                    </p>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="font-mono-num flex items-center gap-3 text-xs text-white/80">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        约 {hero.readingMinutes} 分钟
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="h-3.5 w-3.5" />
                        {hero.wordCount} 词
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => handlePreviewSpeak(e, hero)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium backdrop-blur-md transition ${
                          isPlaying
                            ? 'bg-[#872016] text-white'
                            : 'bg-white/20 text-white hover:bg-white/30'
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
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#872016] px-4 py-1.5 text-xs font-medium text-white shadow-sm transition group-hover:bg-[#A0281C]">
                        立即阅读
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            );
          })()}

          {/* Secondary Atmospheric Magazine Cover Cards */}
          {displayedArticles.length > 1 && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {displayedArticles.slice(1).map((article) => {
                const domain = domainMap.get(article.themeDomain);
                const cover = getArticleCoverVisual(
                  article.id,
                  article.themeDomain,
                  `${article.title} ${article.titleZh || ''}`
                );
                const isPlaying = playingId === article.id;

                return (
                  <article
                    key={article.id}
                    onClick={() => onOpenArticle(article)}
                    style={{ background: cover.fallbackGradient }}
                    className="group relative flex min-h-[235px] cursor-pointer flex-col justify-end overflow-hidden rounded-2xl border border-[#E3E2E0]/80 shadow-[0_4px_16px_rgba(26,28,26,0.06)] transition hover:shadow-[0_10px_28px_rgba(26,28,26,0.12)]"
                  >
                    <img
                      src={cover.imageUrl}
                      alt={article.title}
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/48 to-black/15" />

                    {article.isPinned && (
                      <span className="absolute right-4 top-4 rounded-full bg-[#872016] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
                        置顶
                      </span>
                    )}

                    <div className="relative z-10 p-5">
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        {domain && (
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-medium backdrop-blur-sm ${cover.tagBg}`}
                          >
                            {domain.shortLabel}
                          </span>
                        )}
                        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-sm">
                          {formatLevelLabel(article.cefrLevel)}
                        </span>
                      </div>

                      <h3 className="line-clamp-2 text-[17.5px] font-bold leading-snug text-white">
                        {article.titleZh || article.title}
                      </h3>
                      <p className="font-english mt-1 line-clamp-1 text-[13px] text-white/80">
                        {article.title}
                      </p>

                      <div className="mt-4 flex items-center justify-between gap-2 pt-1">
                        <div className="font-mono-num flex items-center gap-3 text-[11.5px] text-white/75">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            约 {article.readingMinutes} 分钟
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <BookOpen className="h-3.5 w-3.5" />
                            {article.wordCount} 词
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => handlePreviewSpeak(e, article)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition ${
                              isPlaying
                                ? 'bg-[#872016] text-white'
                                : 'bg-white/20 text-white hover:bg-white/30'
                            }`}
                            title="试听开篇两句英文朗读"
                          >
                            {isPlaying ? (
                              <>
                                <Square className="h-2.5 w-2.5 fill-current" />
                                停止
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3 w-3" />
                                导听
                              </>
                            )}
                          </button>
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-[#1A1C1A] transition group-hover:bg-[#872016] group-hover:text-white">
                            阅读
                            <ArrowRight className="h-3 w-3" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="flex justify-center pt-2">
            {remainingCount > 0 ? (
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 6)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E3E2E0] bg-white px-5 py-2 text-xs font-medium text-[#58413E] shadow-sm transition hover:border-[#872016]/40 hover:bg-[#FAF9F6] hover:text-[#872016]"
              >
                加载更多往期文章（剩余 {remainingCount} 篇）
              </button>
            ) : (
              <span className="text-[11.5px] text-[#8B716D]">
                已展示全部 {filteredArticles.length} 篇文章
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
