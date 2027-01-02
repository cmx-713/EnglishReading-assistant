import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookMarked,
  BookOpen,
  BookOpenText,
  Cloud,
  Compass,
  ImagePlus,
  Loader2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  SplitSquareHorizontal,
} from 'lucide-react';
import {
  ChatMessage,
  DifficultyVariant,
  DiscoveryArticle,
  LearnerProfile,
  LearningRecords,
  ModelConfig,
  ParagraphSentence,
  PassageAnalysis,
  QuizQuestionSnapshot,
  ReflectionFeedback,
  SavedVocabEntry,
  SentenceAnalysis,
} from './types';
import { PRESET_ANALYSES } from './data/presets';
import { DISCOVERY_ARTICLES } from './data/discoveryCatalog';
import {
  analyzeSentence,
  detectServerProxy,
  extractTextFromImage,
  PROVIDER_PRESETS,
  ServerProxyStatus,
  triageParagraph,
} from './services/analyzer';
import { SyntaxTreePanel } from './components/SyntaxTreePanel';
import { ViewMode } from './components/InteractiveSentenceBar';
import { RightPanel } from './components/RightPanel';
import { TutorContextPayload, TutorDrawer } from './components/TutorDrawer';
import { SettingsModal } from './components/Modals';
import { DiscoveryHall } from './components/DiscoveryHall';
import { PassageReader } from './components/PassageReader';
import { CustomReaderHub } from './components/CustomReaderHub';
import { VocabBookPage } from './components/VocabBookDrawer';
import { LearningRecordsPage } from './components/LearningRecordsPage';
import { AuthModal } from './components/AuthModal';
import { TeacherDashboard } from './components/TeacherDashboard';
import { diagnoseLearner } from './utils/recommender';
import {
  fetchHiddenBuiltinIds,
  fetchPublishedCloudArticles,
  getCurrentUserProfile,
  getLocalHiddenBuiltinIds,
  initSupabaseRuntime,
  loadCloudLearningState,
  saveCloudLearningState,
  saveLocalHiddenBuiltinIds,
  signOutUser,
  UserSessionProfile,
} from './services/supabase';

const STORAGE_CONFIG_KEY = 'clausemind_model_config_v1';
const STORAGE_VOCAB_KEY = 'clausemind_vocab_book_v1';
const STORAGE_RECORDS_KEY = 'clausemind_learning_records_v1';
const STORAGE_PROFILE_KEY = 'clausemind_learner_profile_v1';
const STORAGE_LAST_ARTICLE_KEY = 'zhidu_last_article_id_v1';
const STORAGE_CUSTOM_PASSAGE_KEY = 'zhidu_custom_passage_v1';

const DEFAULT_LEARNER_PROFILE: LearnerProfile = {
  bookTag: '大英 3',
  targetLevel: 'B2',
  preferredDomains: [],
};

const DEFAULT_CONFIG: ModelConfig = {
  provider: PROVIDER_PRESETS[0].id,
  baseUrl: PROVIDER_PRESETS[0].baseUrl,
  apiKey: '',
  model: PROVIDER_PRESETS[0].model,
  visionModel: PROVIDER_PRESETS[0].visionModel,
  depth: 'standard',
};

const EMPTY_RECORDS: LearningRecords = {
  sentences: [],
  imitations: [],
  quizzes: [],
};

type AppMode = 'discovery' | 'sentence' | 'passage' | 'vocab' | 'records' | 'teacher';

export function App() {
  const [appMode, setAppMode] = useState<AppMode>('discovery');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [config, setConfig] = useState<ModelConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CONFIG_KEY);
      return saved ? { ...DEFAULT_CONFIG, ...JSON.parse(saved) } : DEFAULT_CONFIG;
    } catch {
      return DEFAULT_CONFIG;
    }
  });

  const [vocabBook, setVocabBook] = useState<SavedVocabEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_VOCAB_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [records, setRecords] = useState<LearningRecords>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_RECORDS_KEY);
      return saved ? { ...EMPTY_RECORDS, ...JSON.parse(saved) } : EMPTY_RECORDS;
    } catch {
      return EMPTY_RECORDS;
    }
  });

  const [learnerProfile, setLearnerProfile] = useState<LearnerProfile>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PROFILE_KEY);
      return saved ? { ...DEFAULT_LEARNER_PROFILE, ...JSON.parse(saved) } : DEFAULT_LEARNER_PROFILE;
    } catch {
      return DEFAULT_LEARNER_PROFILE;
    }
  });

  // Single-sentence state
  const [demoIndex, setDemoIndex] = useState(0);
  const [input, setInput] = useState<string>(PRESET_ANALYSES[0].sentence);
  const [analysis, setAnalysis] = useState<SentenceAnalysis>(PRESET_ANALYSES[0]);
  const [viewMode, setViewMode] = useState<ViewMode>('modifiers');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [paragraphSentences, setParagraphSentences] = useState<ParagraphSentence[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // Catalog reading state ("外刊阅读": list <-> clean immersive reader)
  const hasUserPickedPassageRef = useRef(false);
  const [catalogReadingOpen, setCatalogReadingOpen] = useState(false);
  const [passage, setPassage] = useState<PassageAnalysis>(() => {
    const localHidden = getLocalHiddenBuiltinIds();
    const visible = DISCOVERY_ARTICLES.filter((a) => !localHidden.includes(a.id));
    let savedId = '';
    try {
      savedId = localStorage.getItem(STORAGE_LAST_ARTICLE_KEY) || '';
    } catch {
      // Ignore
    }
    const matched = visible.find((a) => a.id === savedId);
    return (matched || visible[0] || DISCOVERY_ARTICLES[0]).passage;
  });
  const [initialDifficultyVariant, setInitialDifficultyVariant] =
    useState<DifficultyVariant>('original');

  // Self-selected companion reading state ("自选伴读": completely isolated from teacher catalog)
  const [customPassage, setCustomPassage] = useState<PassageAnalysis | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CUSTOM_PASSAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Loading & UI drawers/modals
  const [loading, setLoading] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorContext, setTutorContext] = useState<TutorContextPayload | null>(null);
  const [userSession, setUserSession] = useState<UserSessionProfile | null>(null);
  const [cloudArticles, setCloudArticles] = useState<DiscoveryArticle[]>([]);
  const [hiddenBuiltinIds, setHiddenBuiltinIds] = useState<string[]>(() =>
    getLocalHiddenBuiltinIds()
  );
  const [serverProxy, setServerProxy] = useState<ServerProxyStatus>({
    configured: false,
    model: null,
    hasVision: false,
  });
  const [returnTarget, setReturnTarget] = useState<{
    mode: AppMode;
    label: string;
    reopenCatalog?: boolean;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenTutor = (ctx?: TutorContextPayload | null) => {
    if (ctx) {
      if (tutorContext?.sentence !== ctx.sentence) {
        setMessages([]);
      }
      setTutorContext(ctx);
    } else {
      if (tutorContext !== null) {
        setTutorContext(null);
        setMessages([]);
      }
    }
    setTutorOpen(true);
  };

  const refreshCloudArticles = () => {
    fetchPublishedCloudArticles().then((list) => {
      setCloudArticles(list);
    });
    fetchHiddenBuiltinIds().then((ids) => {
      setHiddenBuiltinIds(ids);
    });
  };

  const handleUpdateHiddenBuiltins = (nextIds: string[]) => {
    setHiddenBuiltinIds(nextIds);
    saveLocalHiddenBuiltinIds(nextIds);
  };

  useEffect(() => {
    let active = true;
    detectServerProxy().then(async (status) => {
      if (!active) return;
      setServerProxy(status);
      if (status.supabaseUrl && status.supabaseAnonKey) {
        initSupabaseRuntime(status.supabaseUrl, status.supabaseAnonKey);
      }
      refreshCloudArticles();
      const prof = await getCurrentUserProfile();
      if (!active || !prof) return;
      setUserSession(prof);
      const cloud = await loadCloudLearningState(prof.id);
      if (!active) return;
      if (cloud?.records) setRecords({ ...EMPTY_RECORDS, ...cloud.records });
      if (cloud?.vocabBook) setVocabBook(cloud.vocabBook);
      if (cloud?.learnerProfile) {
        setLearnerProfile({ ...DEFAULT_LEARNER_PROFILE, ...cloud.learnerProfile });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Debounced cloud sync whenever logged-in user updates learning state
  useEffect(() => {
    if (!userSession) return;
    const timer = setTimeout(() => {
      const diag = diagnoseLearner(records, vocabBook, learnerProfile);
      saveCloudLearningState(userSession.id, {
        records,
        vocabBook,
        learnerProfile,
        weakGrammarTop: diag.topWeakGrammar || '',
      }).catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [userSession, records, vocabBook, learnerProfile]);

  useEffect(() => {
    localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
  }, [config]);

  useEffect(() => {
    localStorage.setItem(STORAGE_VOCAB_KEY, JSON.stringify(vocabBook));
  }, [vocabBook]);

  useEffect(() => {
    localStorage.setItem(STORAGE_RECORDS_KEY, JSON.stringify(records));
  }, [records]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(learnerProfile));
  }, [learnerProfile]);

  const nowStr = () =>
    new Date().toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  const recordSentenceAnalysis = (res: SentenceAnalysis) => {
    setRecords((prev) => {
      const filtered = prev.sentences.filter(
        (s) => s.sentence.trim().toLowerCase() !== res.sentence.trim().toLowerCase()
      );
      return {
        ...prev,
        sentences: [
          {
            id: `sr-${Date.now()}`,
            sentence: res.sentence,
            translation: res.translation.smooth,
            difficulty: res.difficulty,
            analyzedAt: nowStr(),
            timestamp: Date.now(),
            analysis: res,
          },
          ...filtered,
        ].slice(0, 100),
      };
    });
  };

  const recordImitation = (item: {
    sourceSentence: string;
    pattern: string;
    studentSentence: string;
    polishedVersion: string;
    score: number;
  }) => {
    setRecords((prev) => ({
      ...prev,
      imitations: [
        {
          id: `im-${Date.now()}`,
          ...item,
          createdAt: nowStr(),
          timestamp: Date.now(),
        },
        ...prev.imitations,
      ].slice(0, 100),
    }));
  };

  const recordQuiz = (item: {
    passageTitle: string;
    quizType: '阅读理解' | '语境词测';
    correctCount: number;
    totalCount: number;
    details?: QuizQuestionSnapshot[];
  }) => {
    setRecords((prev) => ({
      ...prev,
      quizzes: [
        {
          id: `qz-${Date.now()}`,
          ...item,
          createdAt: nowStr(),
          timestamp: Date.now(),
        },
        ...prev.quizzes,
      ].slice(0, 100),
    }));
  };

  const recordReflection = (item: {
    passageTitle: string;
    promptZh: string;
    studentResponse: string;
    feedback: ReflectionFeedback;
  }) => {
    const now = Date.now();
    setRecords((prev) => {
      const existing = prev.reflections || [];
      const filtered = existing.filter(
        (r) => r.passageTitle !== item.passageTitle || r.studentResponse !== item.studentResponse
      );
      return {
        ...prev,
        reflections: [
          {
            id: `rf-${now}`,
            passageTitle: item.passageTitle,
            promptZh: item.promptZh,
            studentResponse: item.studentResponse,
            polishedVersion: item.feedback.polishedVersion,
            praise: item.feedback.clarityPraise,
            usedExpressions: item.feedback.usedExpressions,
            createdAt: nowStr(),
            timestamp: now,
          },
          ...filtered,
        ].slice(0, 100),
      };
    });
  };

  const recordReadingLog = (passageTitle: string, wordCount: number) => {
    const cleanTitle = passageTitle.trim();
    if (!cleanTitle) return;
    const now = Date.now();
    const d = new Date(now);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const safeWords = Math.max(80, Math.round(wordCount || 0));

    setRecords((prev) => {
      const existing = prev.readingLogs || [];
      const alreadyToday = existing.some(
        (l) => l.passageTitle === cleanTitle && l.dateStr === dateStr
      );
      if (alreadyToday) return prev;
      return {
        ...prev,
        readingLogs: [
          {
            id: `rd-${now}`,
            passageTitle: cleanTitle,
            wordCount: safeWords,
            dateStr,
            timestamp: now,
          },
          ...existing,
        ].slice(0, 300),
      };
    });
  };

  const recordDifficultyUsage = (item: {
    passageTitle: string;
    variant: DifficultyVariant;
  }) => {
    const now = Date.now();
    setRecords((prev) => {
      const existing = prev.difficultyLogs || [];
      const latest = existing[0];
      if (
        latest &&
        latest.passageTitle === item.passageTitle &&
        latest.variant === item.variant &&
        now - latest.timestamp < 20_000
      ) {
        return prev;
      }
      return {
        ...prev,
        difficultyLogs: [
          {
            id: `df-${now}`,
            passageTitle: item.passageTitle,
            variant: item.variant,
            createdAt: nowStr(),
            timestamp: now,
          },
          ...existing,
        ].slice(0, 200),
      };
    });
  };

  const handleAddVocab = (entry: Omit<SavedVocabEntry, 'id' | 'addedAt'>) => {
    setVocabBook((prev) => {
      if (prev.some((v) => v.word.toLowerCase() === entry.word.toLowerCase())) {
        return prev;
      }
      return [
        {
          ...entry,
          id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          mastered: false,
          addedAt: new Date().toLocaleDateString('zh-CN'),
        },
        ...prev,
      ];
    });
  };

  const handleToggleMastered = (id: string) => {
    setVocabBook((prev) =>
      prev.map((v) => (v.id === id ? { ...v, mastered: !v.mastered } : v))
    );
  };

  const handleDeleteVocab = (id: string) => {
    setVocabBook((prev) => prev.filter((v) => v.id !== id));
  };

  const runAnalysisForSingle = async (targetSentence: string) => {
    setLoading(true);
    setErrorMsg(null);
    setMessages([]);
    try {
      const result = await analyzeSentence(targetSentence, config);
      setAnalysis(result);
      setViewMode('modifiers');
      recordSentenceAnalysis(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '解析失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyzeClick = async () => {
    const trimmed = input.trim();
    if (!trimmed) return;

    const roughCount = trimmed
      .split(/(?<=[.!?])\s+(?=[A-Z"“'])/)
      .filter((s) => s.trim().length > 8).length;

    if (roughCount >= 2) {
      setLoading(true);
      setErrorMsg(null);
      try {
        const list = await triageParagraph(trimmed, config);
        setParagraphSentences(list);
        const topRecommended = list.find((s) => s.recommended) || list[0];
        if (topRecommended) {
          await runAnalysisForSingle(topRecommended.text);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '段落分句失败');
        setLoading(false);
      }
      return;
    }

    setParagraphSentences([]);
    await runAnalysisForSingle(trimmed);
  };

  const handleSwitchDemo = () => {
    const nextIdx = (demoIndex + 1) % PRESET_ANALYSES.length;
    const next = PRESET_ANALYSES[nextIdx];
    setDemoIndex(nextIdx);
    setInput(next.sentence);
    setAnalysis(next);
    setParagraphSentences([]);
    setMessages([]);
    setErrorMsg(null);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setOcrLoading(true);
    setErrorMsg(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.readAsDataURL(file);
      });
      const extracted = await extractTextFromImage(base64, config);
      setInput(extracted);
      await runAnalysisForSingle(extracted);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '图片识图失败');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleJumpToSingleMode = (
    sentence: string,
    preloaded?: SentenceAnalysis,
    from?: { mode: AppMode; label: string; reopenCatalog?: boolean }
  ) => {
    setInput(sentence);
    setParagraphSentences([]);
    setReturnTarget(from || null);
    setAppMode('sentence');
    if (preloaded) {
      setAnalysis(preloaded);
      setViewMode('modifiers');
    } else {
      runAnalysisForSingle(sentence);
    }
  };

  const handleOpenDiscoveryArticle = (
    article: DiscoveryArticle,
    initialVariant: DifficultyVariant = 'original'
  ) => {
    hasUserPickedPassageRef.current = true;
    try {
      localStorage.setItem(STORAGE_LAST_ARTICLE_KEY, article.id);
    } catch {
      // Ignore
    }
    setPassage(article.passage);
    setInitialDifficultyVariant(initialVariant);
    setTutorContext(null);
    setMessages([]);
    recordReadingLog(article.title, article.wordCount);
    setCatalogReadingOpen(true);
    setAppMode('discovery');
  };

  const handleUpdateCustomPassage = (nextP: PassageAnalysis | null) => {
    setCustomPassage(nextP);
    setTutorContext(null);
    setMessages([]);
    try {
      if (nextP) {
        localStorage.setItem(STORAGE_CUSTOM_PASSAGE_KEY, JSON.stringify(nextP));
        const wc = nextP.rawText.trim().split(/\s+/).filter(Boolean).length;
        recordReadingLog(nextP.title, wc);
      } else {
        localStorage.removeItem(STORAGE_CUSTOM_PASSAGE_KEY);
      }
    } catch {
      // Ignore storage quota issues
    }
  };

  const isHandlingPopStateRef = useRef(false);
  const lastPushedRouteRef = useRef<string>('');

  // Parse URL hash on initial load & keep browser Back/Forward buttons working smoothly inside SPA
  useEffect(() => {
    const parseHashToState = (hash: string): { mode: AppMode; openArticleId?: string } => {
      const clean = hash.replace(/^#\/?/, '');
      if (clean.startsWith('reading/')) {
        return { mode: 'discovery', openArticleId: decodeURIComponent(clean.slice(8)) };
      }
      if (clean === 'custom') return { mode: 'passage' };
      if (clean === 'sentence') return { mode: 'sentence' };
      if (clean === 'vocab') return { mode: 'vocab' };
      if (clean === 'records') return { mode: 'records' };
      if (clean === 'teacher') return { mode: 'teacher' };
      return { mode: 'discovery' };
    };

    const initial = parseHashToState(window.location.hash);
    if (initial.mode !== 'discovery' || initial.openArticleId) {
      isHandlingPopStateRef.current = true;
      setAppMode(initial.mode);
      setCatalogReadingOpen(Boolean(initial.openArticleId));
    }
    const initRoute = window.location.hash || '#/reading';
    lastPushedRouteRef.current = initRoute;
    window.history.replaceState(
      {
        appMode: initial.mode,
        catalogReadingOpen: Boolean(initial.openArticleId),
        articleKey: initial.openArticleId || '',
      },
      '',
      initRoute
    );

    const onPopState = (e: PopStateEvent) => {
      isHandlingPopStateRef.current = true;
      const st = e.state as
        | { appMode?: AppMode; catalogReadingOpen?: boolean; articleKey?: string }
        | null;
      const parsed = parseHashToState(window.location.hash);
      const nextMode = st?.appMode || parsed.mode;
      const nextOpen = st ? Boolean(st.catalogReadingOpen) : Boolean(parsed.openArticleId);
      const targetKey = st?.articleKey || parsed.openArticleId || '';

      if (nextOpen && targetKey) {
        const hit = mergedCatalogRef.current.find(
          (a) => a.id === targetKey || a.title === targetKey
        );
        if (hit) {
          hasUserPickedPassageRef.current = true;
          setPassage(hit.passage);
        }
      }
      setAppMode(nextMode);
      setCatalogReadingOpen(nextOpen);
      setTutorContext(null);
      lastPushedRouteRef.current = window.location.hash || '#/reading';
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Push history entry whenever user navigates between sections or opens/closes an article
  useEffect(() => {
    const articleKey = passage.id || passage.title;
    let nextHash = '#/reading';
    if (appMode === 'discovery') {
      nextHash = catalogReadingOpen
        ? `#/reading/${encodeURIComponent(articleKey)}`
        : '#/reading';
    } else if (appMode === 'passage') {
      nextHash = '#/custom';
    } else if (appMode === 'sentence') {
      nextHash = '#/sentence';
    } else if (appMode === 'vocab') {
      nextHash = '#/vocab';
    } else if (appMode === 'records') {
      nextHash = '#/records';
    } else if (appMode === 'teacher') {
      nextHash = '#/teacher';
    }

    if (isHandlingPopStateRef.current) {
      isHandlingPopStateRef.current = false;
      lastPushedRouteRef.current = nextHash;
      return;
    }

    if (lastPushedRouteRef.current && lastPushedRouteRef.current !== nextHash) {
      lastPushedRouteRef.current = nextHash;
      window.history.pushState(
        { appMode, catalogReadingOpen, articleKey },
        '',
        nextHash
      );
    }
  }, [appMode, catalogReadingOpen, passage.id, passage.title]);

  const handleSelectNavMode = (nextMode: AppMode) => {
    if (nextMode === 'discovery') {
      setCatalogReadingOpen(false);
    }
    setTutorContext(null);
    setAppMode(nextMode);
  };

  const visibleBuiltInArticles = DISCOVERY_ARTICLES.filter(
    (a) => !hiddenBuiltinIds.includes(a.id)
  );
  const mergedCatalogArticles = [...cloudArticles, ...visibleBuiltInArticles].sort(
    (a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned))
  );
  const mergedCatalogRef = useRef(mergedCatalogArticles);
  mergedCatalogRef.current = mergedCatalogArticles;

  // Keep default catalog passage in sync with live catalog (never stay stuck on a hidden/deleted built-in article)
  useEffect(() => {
    if (mergedCatalogArticles.length === 0) return;
    const currentStillExists = mergedCatalogArticles.some(
      (a) =>
        (passage.id && a.id === passage.id) ||
        a.title.trim().toLowerCase() === passage.title.trim().toLowerCase()
    );
    if (!hasUserPickedPassageRef.current || !currentStillExists) {
      let savedId = '';
      try {
        savedId = localStorage.getItem(STORAGE_LAST_ARTICLE_KEY) || '';
      } catch {
        // Ignore
      }
      const preferred =
        mergedCatalogArticles.find((a) => a.id === savedId) || mergedCatalogArticles[0];
      if (preferred && preferred.passage.title !== passage.title) {
        setPassage(preferred.passage);
      }
    }
  }, [cloudArticles, hiddenBuiltinIds]);

  const navItems: {
    id: AppMode;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'discovery', label: '外刊阅读', icon: Compass },
    { id: 'passage', label: '自选伴读', icon: BookOpenText },
    { id: 'sentence', label: '长难句精析', icon: SplitSquareHorizontal },
    { id: 'vocab', label: '生词本', icon: BookMarked, badge: vocabBook.length },
    { id: 'records', label: '学习记录', icon: BarChart3 },
    ...(userSession?.role === 'teacher'
      ? [{ id: 'teacher' as const, label: '教师看板', icon: ShieldCheck }]
      : []),
  ];

  return (
    <div className="flex min-h-screen bg-[#FAF9F6] text-[#1A1C1A]">
      {/* Left Tonal Paper Sidebar (200px, Matching Stitch clause_1~clause_6) */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-[#E3E2E0] bg-[#F4F3F1] transition-all duration-200 md:flex ${
          sidebarCollapsed ? 'w-[64px]' : 'w-[200px]'
        }`}
      >
        {/* Brand Row (Click Logo to Return Home) */}
        <div
          className={`flex items-center px-4 py-5 ${
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => handleSelectNavMode('discovery')}
              title="返回智读首页"
              className="group flex cursor-pointer items-center gap-2 text-left transition opacity-95 hover:opacity-100"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#872016] text-white transition group-hover:bg-[#6E1810]">
                <BookOpen className="h-3.5 w-3.5" />
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-[15px] font-semibold tracking-tight text-[#1A1C1A] group-hover:text-[#872016]">
                  智读
                </span>
                <span className="font-english text-[10px] font-medium tracking-wide text-[#8B716D]">
                  Reading Copilot
                </span>
              </div>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="rounded-md p-1.5 text-[#8B716D] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
            title={sidebarCollapsed ? '展开导航栏' : '收起导航栏'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 px-3 py-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = appMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNavMode(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-[13.5px] transition ${
                  active
                    ? 'border border-[#E3E2E0] bg-white font-semibold text-[#1A1C1A] shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                    : 'border border-transparent text-[#58413E] hover:bg-[#EFEEEB] hover:text-[#1A1C1A]'
                } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
                title={item.label}
              >
                <div className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#872016]' : 'text-[#8B716D]'
                    }`}
                  />
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </div>
                {!sidebarCollapsed && item.badge !== undefined && item.badge > 0 && (
                  <span className="font-mono-num text-[11px] text-[#8B716D]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Account & Model Config */}
        <div className="space-y-1 border-t border-[#E3E2E0] p-3">
          {userSession ? (
            <div
              className={`flex items-center justify-between gap-1 rounded-lg bg-white/80 px-2.5 py-2 text-[11.5px] ring-1 ring-[#E3E2E0] ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              }`}
            >
              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-[#1A1C1A]">
                    {userSession.name || userSession.email.split('@')[0]}
                  </div>
                  <div className="truncate text-[10px] text-[#436654]">
                    {userSession.role === 'teacher' ? '教师 · 云端已连接' : '学生 · 云端同步中'}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={async () => {
                  await signOutUser();
                  setUserSession(null);
                  if (appMode === 'teacher') setAppMode('discovery');
                }}
                className="rounded p-1 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#872016]"
                title="退出登录"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A] ${
                sidebarCollapsed ? 'justify-center px-0' : ''
              }`}
              title="学生 / 教师登录云端同步"
            >
              <Cloud className="h-3.5 w-3.5 shrink-0 text-[#436654]" />
              {!sidebarCollapsed && <span className="truncate">登录 · 云端留痕</span>}
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A] ${
              sidebarCollapsed ? 'justify-center px-0' : ''
            }`}
            title="API 与模型设置"
          >
            <Settings
              className={`h-3.5 w-3.5 shrink-0 ${
                config.apiKey.trim() || serverProxy.configured
                  ? 'text-[#436654]'
                  : 'text-[#8B716D]'
              }`}
            />
            {!sidebarCollapsed && <span className="truncate">设置</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-16">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E3E2E0] bg-[#FAF9F6]/95 px-4 py-3 backdrop-blur-md md:hidden">
          <button
            type="button"
            onClick={() => handleSelectNavMode('discovery')}
            title="返回智读首页"
            className="flex cursor-pointer items-center gap-2 text-left"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#872016] text-white">
              <BookOpen className="h-3.5 w-3.5" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-[15px] font-semibold text-[#1A1C1A]">智读</span>
              <span className="font-english text-[9.5px] font-medium text-[#8B716D]">
                Reading Copilot
              </span>
            </div>
          </button>
          <div className="flex items-center gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNavMode(item.id)}
                className={`rounded-md px-2 py-1 text-xs font-medium ${
                  appMode === item.id
                    ? 'bg-white text-[#872016] ring-1 ring-[#E3E2E0]'
                    : 'text-[#58413E]'
                }`}
              >
                {item.label.slice(0, 2)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-md p-1.5 text-[#58413E]"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1140px] px-5 pt-7 sm:px-8">
          {appMode === 'discovery' ? (
            catalogReadingOpen ? (
              <PassageReader
                mode="catalog"
                passage={passage}
                initialDifficultyVariant={initialDifficultyVariant}
                onChangePassage={(nextP) => {
                  setInitialDifficultyVariant('original');
                  setPassage(nextP);
                  setTutorContext(null);
                  setMessages([]);
                }}
                config={config}
                vocabBook={vocabBook}
                onAddVocab={handleAddVocab}
                onJumpToSingleMode={(sent, preloaded) =>
                  handleJumpToSingleMode(sent, preloaded, {
                    mode: 'discovery',
                    reopenCatalog: true,
                    label: `外刊阅读《${passage.title}》`,
                  })
                }
                onOpenTutor={(ctx) => handleOpenTutor(ctx || null)}
                onBackToDiscovery={() => {
                  setCatalogReadingOpen(false);
                  setTutorContext(null);
                }}
                onRecordSentence={recordSentenceAnalysis}
                onRecordQuiz={recordQuiz}
                onRecordDifficulty={recordDifficultyUsage}
                onRecordReflection={recordReflection}
              />
            ) : (
              <DiscoveryHall
                articles={mergedCatalogArticles}
                records={records}
                vocabBook={vocabBook}
                learnerProfile={learnerProfile}
                onUpdateProfile={setLearnerProfile}
                onOpenArticle={handleOpenDiscoveryArticle}
              />
            )
          ) : appMode === 'teacher' && userSession?.role === 'teacher' ? (
            <TeacherDashboard
              user={userSession}
              onArticlesUpdated={refreshCloudArticles}
              hiddenBuiltinIds={hiddenBuiltinIds}
              onUpdateHiddenBuiltins={handleUpdateHiddenBuiltins}
            />
          ) : appMode === 'sentence' ? (
            <>
              {/* Input Section (Matching clause_1) */}
              <section className="mb-8">
                <div className="mb-2.5 flex items-center justify-between">
                  <label className="text-[14px] font-semibold text-[#1A1C1A]">
                    输入英语长难句
                  </label>
                  <div className="flex items-center gap-4 text-xs text-[#58413E]">
                    <button
                      type="button"
                      onClick={handleSwitchDemo}
                      className="inline-flex items-center gap-1 transition hover:text-[#872016]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      换一句示例
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={ocrLoading}
                      className="inline-flex items-center gap-1 transition hover:text-[#872016] disabled:opacity-50"
                    >
                      {ocrLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#872016]" />
                      ) : (
                        <ImagePlus className="h-3.5 w-3.5" />
                      )}
                      {ocrLoading ? '识图中...' : '上传图片'}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E3E2E0] bg-white px-5 py-4 focus-within:border-[#872016]/60">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <textarea
                      value={input}
                      onChange={(e) => setInput(e.target.value.slice(0, 6000))}
                      rows={2}
                      placeholder="粘贴一句英语长难句，或点击右上角上传图片..."
                      className="font-english flex-1 resize-none bg-transparent text-[17px] leading-[1.7] text-[#1A1C1A] outline-none placeholder:text-[#8B716D]/60"
                    />
                    <div className="flex shrink-0 items-center justify-end gap-3.5">
                      <span className="font-mono-num text-xs text-[#8B716D]">
                        {input.length} / 6000
                      </span>
                      <button
                        type="button"
                        onClick={handleAnalyzeClick}
                        disabled={loading || !input.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
                      >
                        {loading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            解析中
                          </>
                        ) : (
                          <>
                            开始解析
                            <ArrowRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <div className="mt-3 rounded-lg bg-[#FCDBD6]/50 px-3.5 py-2 text-xs text-[#872016]">
                    {errorMsg}
                  </div>
                )}

                {paragraphSentences.length > 1 && (
                  <div className="mt-3 space-y-1.5 rounded-xl border border-[#E3E2E0] bg-white p-3.5">
                    <div className="text-xs text-[#8B716D]">
                      检测到多句输入（{paragraphSentences.length} 句），点击任意一句切换解析：
                    </div>
                    {paragraphSentences.map((s) => {
                      const active = s.text.trim() === analysis.sentence.trim();
                      return (
                        <button
                          key={s.index}
                          type="button"
                          onClick={() => runAnalysisForSingle(s.text)}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition ${
                            active
                              ? 'bg-[#F4F3F1] font-medium text-[#1A1C1A]'
                              : 'text-[#58413E] hover:bg-[#FAF9F6]'
                          }`}
                        >
                          <span className="font-english line-clamp-1 flex-1">{s.text}</span>
                          {s.recommended && (
                            <span className="shrink-0 text-[11px] font-medium text-[#872016]">
                              长难句
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Editorial Two-Column Workspace */}
              <div
                className={`grid grid-cols-1 items-start gap-7 transition-opacity duration-200 lg:grid-cols-[minmax(0,1.45fr)_340px] ${
                  loading ? 'pointer-events-none opacity-55' : 'opacity-100'
                }`}
              >
                <SyntaxTreePanel
                  analysis={analysis}
                  viewMode={viewMode}
                  onChangeViewMode={setViewMode}
                  hoveredNodeId={hoveredNodeId}
                  onHoverNode={setHoveredNodeId}
                />

                <RightPanel
                  analysis={analysis}
                  config={config}
                  vocabBook={vocabBook}
                  onAddVocab={handleAddVocab}
                  onOpenTutor={() => handleOpenTutor(null)}
                  onRecordImitation={recordImitation}
                />
              </div>
            </>
          ) : appMode === 'passage' ? (
            customPassage ? (
              <PassageReader
                mode="custom"
                passage={customPassage}
                initialDifficultyVariant="original"
                onChangePassage={(nextP) => handleUpdateCustomPassage(nextP)}
                onClearCustom={() => handleUpdateCustomPassage(null)}
                config={config}
                vocabBook={vocabBook}
                onAddVocab={handleAddVocab}
                onJumpToSingleMode={(sent, preloaded) =>
                  handleJumpToSingleMode(sent, preloaded, {
                    mode: 'passage',
                    label: `自选伴读《${customPassage.title}》`,
                  })
                }
                onOpenTutor={(ctx) => handleOpenTutor(ctx || null)}
                onRecordSentence={recordSentenceAnalysis}
                onRecordQuiz={recordQuiz}
                onRecordDifficulty={recordDifficultyUsage}
                onRecordReflection={recordReflection}
              />
            ) : (
              <CustomReaderHub
                config={config}
                onImported={(nextP) => handleUpdateCustomPassage(nextP)}
              />
            )
          ) : appMode === 'vocab' ? (
            <VocabBookPage
              items={vocabBook}
              config={config}
              onToggleMastered={handleToggleMastered}
              onDelete={handleDeleteVocab}
              onJumpToSentence={(sent) =>
                handleJumpToSingleMode(sent, undefined, {
                  mode: 'vocab',
                  label: '生词本',
                })
              }
              onOpenTutor={() => setTutorOpen(true)}
            />
          ) : (
            <LearningRecordsPage
              records={records}
              vocabBook={vocabBook}
              availablePassageTitles={[
                ...mergedCatalogArticles.map((a) => a.title),
                ...(customPassage ? [customPassage.title] : []),
              ]}
              onOpenPassageByTitle={(title, variant = 'original') => {
                const found = mergedCatalogArticles.find(
                  (a) => a.title.trim().toLowerCase() === title.trim().toLowerCase()
                );
                if (found) {
                  handleOpenDiscoveryArticle(found, variant);
                  return;
                }
                if (
                  customPassage &&
                  customPassage.title.trim().toLowerCase() === title.trim().toLowerCase()
                ) {
                  setAppMode('passage');
                }
              }}
              onJumpToVocab={() => setAppMode('vocab')}
              onJumpToSentence={(sent, preloaded) =>
                handleJumpToSingleMode(sent, preloaded, {
                  mode: 'records',
                  label: '学习记录',
                })
              }
              onImportBackup={(data) => {
                if (data.records) setRecords({ ...EMPTY_RECORDS, ...data.records });
                if (data.vocabBook) setVocabBook(data.vocabBook);
              }}
              onClearRecords={() => setRecords(EMPTY_RECORDS)}
            />
          )}
        </main>
      </div>

      {/* Floating Return Pill (Always Visible While Scrolling in Single-Sentence Mode) */}
      {appMode === 'sentence' && returnTarget && (
        <button
          type="button"
          onClick={() => {
            if (returnTarget.reopenCatalog) {
              setCatalogReadingOpen(true);
            }
            setAppMode(returnTarget.mode);
            setReturnTarget(null);
          }}
          className="fixed right-6 bottom-6 z-40 inline-flex items-center gap-2 rounded-full border border-[#872016]/30 bg-white px-4 py-2.5 text-xs font-semibold text-[#872016] shadow-[0_4px_16px_rgba(26,28,26,0.10)] transition hover:bg-[#872016] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回{returnTarget.label}
        </button>
      )}

      {/* Slide-out Editorial Tutor Rail (Matching clause_4) */}
      <TutorDrawer
        open={tutorOpen}
        onClose={() => setTutorOpen(false)}
        analysis={analysis}
        customContext={
          (appMode === 'discovery' && catalogReadingOpen) ||
          (appMode === 'passage' && Boolean(customPassage))
            ? tutorContext
            : null
        }
        config={config}
        messages={messages}
        onAddMessage={(msg) => setMessages((prev) => [...prev, msg])}
        onClearMessages={() => setMessages([])}
      />

      {/* Editorial Model Settings Modal (Matching clause_5) */}
      <SettingsModal
        open={settingsOpen}
        config={config}
        serverProxy={serverProxy}
        onClose={() => setSettingsOpen(false)}
        onSave={setConfig}
      />

      {/* Dual-Track Student / Teacher Auth Modal */}
      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSignedIn={async (prof) => {
          setUserSession(prof);
          const cloud = await loadCloudLearningState(prof.id);
          if (cloud?.records) setRecords({ ...EMPTY_RECORDS, ...cloud.records });
          if (cloud?.vocabBook) setVocabBook(cloud.vocabBook);
          if (cloud?.learnerProfile) {
            setLearnerProfile({ ...DEFAULT_LEARNER_PROFILE, ...cloud.learnerProfile });
          }
          if (prof.role === 'teacher') {
            setAppMode('teacher');
          }
        }}
      />
    </div>
  );
}

export default App;
