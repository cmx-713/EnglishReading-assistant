import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  HelpCircle,
  ImagePlus,
  Layers,
  Loader2,
  MapPin,
  MessageSquareText,
  Pause,
  Play,
  Sparkles,
  Square,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import {
  AdaptedPassageVersion,
  DifficultyVariant,
  ModelConfig,
  PassageAnalysis,
  PassageClozeQuestion,
  PassageParagraph,
  PassageQuizQuestion,
  PassageSentence,
  QuizQuestionSnapshot,
  ReflectionFeedback,
  SavedVocabEntry,
  SentenceAnalysis,
} from '../types';
import {
  CEFR_ORDER,
  CefrWordMeta,
  formatExamLevel,
  getExamTagForCefr,
  getSynonymsForWord,
  lookupCefrWord,
} from '../utils/cefr';
import { parseArticleFile } from '../utils/fileImporter';
import { selectTopComplexSentences } from '../utils/complexPreanalyzer';
import { lookupPreanalyzedSentence } from '../data/preanalyzedSentences';
import { THEME_DOMAINS } from '../data/discoveryCatalog';
import { lookupOfflineDictWord, preloadOfflineDict } from '../utils/offlineDict';
import {
  extractPassageTextbookHits,
  lookupTextbookWord,
  preloadTextbookVocab,
  textbookMatchToWordMeta,
} from '../utils/textbookVocab';
import {
  pauseSpeech,
  resumeSpeech,
  speakNaturalEnglish,
  stopAllSpeech,
} from '../utils/speech';
import {
  adaptPassageDifficulty,
  analyzePassage,
  analyzeSentenceQuick,
  evaluateReflection,
  extractTextFromImage,
  generatePassageCloze,
  generatePassageQuiz,
  getCachedWordMeta,
  lookupWordDetail,
  translateParagraph,
} from '../services/analyzer';

import { TutorContextPayload } from './TutorDrawer';

interface Props {
  passage: PassageAnalysis;
  mode?: 'catalog' | 'custom';
  onClearCustom?: () => void;
  initialDifficultyVariant?: DifficultyVariant;
  onChangePassage: (p: PassageAnalysis) => void;
  config: ModelConfig;
  vocabBook: SavedVocabEntry[];
  onAddVocab: (entry: Omit<SavedVocabEntry, 'id' | 'addedAt'>) => void;
  onJumpToSingleMode: (sentence: string, preloaded?: SentenceAnalysis) => void;
  onOpenTutor: (ctx?: TutorContextPayload) => void;
  onBackToDiscovery?: () => void;
  onRecordSentence?: (analysis: SentenceAnalysis) => void;
  onRecordQuiz?: (item: {
    passageTitle: string;
    quizType: '阅读理解' | '语境词测';
    correctCount: number;
    totalCount: number;
    details?: QuizQuestionSnapshot[];
  }) => void;
  onRecordDifficulty?: (item: {
    passageTitle: string;
    variant: DifficultyVariant;
  }) => void;
  onRecordReflection?: (item: {
    passageTitle: string;
    promptZh: string;
    studentResponse: string;
    feedback: ReflectionFeedback;
  }) => void;
}

type CefrFilter = 'OFF' | 'B1' | 'B2' | 'C1' | 'C2';

const QUIZ_STATE_STORAGE_KEY = 'clausemind_passage_quiz_state_v1';

interface SavedPassageQuizState {
  quizOpen: boolean;
  quizTab: 'reading' | 'cloze' | 'reflect';
  quizList: PassageQuizQuestion[];
  selectedAnswers: Record<string, number>;
  quizSubmitted: boolean;
  clozeList: PassageClozeQuestion[];
  clozeAnswers: Record<string, string>;
  clozeSubmitted: boolean;
  reflectionText?: string;
  reflectionFeedback?: ReflectionFeedback | null;
}

function getQuizStorageKey(p: PassageAnalysis): string {
  return (p.id || p.title || 'default').trim().toLowerCase();
}

function readAllSavedQuizStates(): Record<string, SavedPassageQuizState> {
  try {
    const raw = localStorage.getItem(QUIZ_STATE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function loadSavedQuizState(p: PassageAnalysis): SavedPassageQuizState | null {
  const all = readAllSavedQuizStates();
  return all[getQuizStorageKey(p)] || null;
}

function savePassageQuizState(p: PassageAnalysis, state: SavedPassageQuizState): void {
  const all = readAllSavedQuizStates();
  all[getQuizStorageKey(p)] = state;
  const entries = Object.entries(all);
  const trimmed = entries.length > 40 ? Object.fromEntries(entries.slice(-40)) : all;
  try {
    localStorage.setItem(QUIZ_STATE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

interface ActiveWordState {
  surfaceWord: string;
  meta: CefrWordMeta | null;
  loading: boolean;
  sentence: PassageSentence;
}

export const PassageReader: React.FC<Props> = ({
  passage,
  mode = 'catalog',
  onClearCustom,
  initialDifficultyVariant = 'original',
  onChangePassage,
  config,
  vocabBook,
  onAddVocab,
  onJumpToSingleMode,
  onOpenTutor,
  onBackToDiscovery,
  onRecordSentence,
  onRecordQuiz,
  onRecordDifficulty,
  onRecordReflection,
}) => {
  const cefrFilter: CefrFilter = 'B2';
  const [fontSize, setFontSize] = useState<'base' | 'lg'>('base');
  const [hoveredSentenceId, setHoveredSentenceId] = useState<string | null>(null);
  const [floatingSentBar, setFloatingSentBar] = useState<{
    sent: PassageSentence;
    top: number;
    left: number;
  } | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const hideFloatingTimerRef = useRef<number | null>(null);

  const clearHideFloatingTimer = () => {
    if (hideFloatingTimerRef.current !== null) {
      window.clearTimeout(hideFloatingTimerRef.current);
      hideFloatingTimerRef.current = null;
    }
  };

  const scheduleHideFloatingBar = () => {
    clearHideFloatingTimer();
    hideFloatingTimerRef.current = window.setTimeout(() => {
      setHoveredSentenceId(null);
      setFloatingSentBar(null);
    }, 220);
  };

  // Resizable right-hand inspector rail (280px ~ 560px, persisted)
  const [rightRailWidth, setRightRailWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('zhidu_right_rail_width_v1'));
      if (Number.isFinite(saved) && saved >= 280 && saved <= 560) return saved;
    } catch {
      // Ignore
    }
    return 360;
  });
  const [isDraggingRail, setIsDraggingRail] = useState(false);

  const handleStartDragRail = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = rightRailWidth;
    setIsDraggingRail(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = startX - moveEvent.clientX;
      const next = Math.min(560, Math.max(280, startWidth + delta));
      setRightRailWidth(next);
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      const delta = startX - upEvent.clientX;
      const finalWidth = Math.min(560, Math.max(280, startWidth + delta));
      setRightRailWidth(finalWidth);
      setIsDraggingRail(false);
      try {
        localStorage.setItem('zhidu_right_rail_width_v1', String(Math.round(finalWidth)));
      } catch {
        // Ignore
      }
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Adaptive difficulty scaffolding (Original <-> CET-4 B2 <-> Foundation B1)
  const [difficultyVariant, setDifficultyVariant] =
    useState<DifficultyVariant>(initialDifficultyVariant);
  const [adaptedCache, setAdaptedCache] = useState<
    Partial<Record<'b1' | 'b2', AdaptedPassageVersion>>
  >(passage.adaptedVersions || {});
  const [adaptingLevel, setAdaptingLevel] = useState<'b1' | 'b2' | null>(null);
  const [adaptError, setAdaptError] = useState<string | null>(null);

  // Audio playback state (full passage & per-paragraph, British English only)
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [speakingTarget, setSpeakingTarget] = useState<string | null>(null);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);

  // Vocab mask self-test state (anti-passive reading)
  const [maskVocabMeanings, setMaskVocabMeanings] = useState(false);
  const [revealedWords, setRevealedWords] = useState<Record<string, boolean>>({});

  // On-demand paragraph translations
  const [openTranslations, setOpenTranslations] = useState<Record<number, boolean>>({});
  const [translationCache, setTranslationCache] = useState<Record<number, string>>({});
  const [translatingIdx, setTranslatingIdx] = useState<number | null>(null);

  // Import / paste state
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [importing, setImporting] = useState(false);
  const [ocrImporting, setOcrImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Right panel state
  const [activeWord, setActiveWord] = useState<ActiveWordState | null>(null);
  const [enrichingWord, setEnrichingWord] = useState(false);
  const [textbookReady, setTextbookReady] = useState(false);
  const [selectedSentence, setSelectedSentence] = useState<PassageSentence | null>(null);
  const [sentenceCache, setSentenceCache] = useState<Record<string, SentenceAnalysis>>({});
  const [sentenceLoading, setSentenceLoading] = useState(false);
  const [miniTab, setMiniTab] = useState<'trunk' | 'modifiers' | 'sense'>('modifiers');
  const [copiedExample, setCopiedExample] = useState(false);

  // Quiz, Cloze & Micro-Reflection state (persisted per passage in localStorage)
  const initialQuizState = useMemo(() => loadSavedQuizState(passage), [passage.id, passage.title]);
  const [quizOpen, setQuizOpen] = useState(() => Boolean(initialQuizState?.quizOpen));
  const [quizTab, setQuizTab] = useState<'reading' | 'cloze' | 'reflect'>(
    () => initialQuizState?.quizTab || 'reading'
  );
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizList, setQuizList] = useState<PassageQuizQuestion[]>(
    () => initialQuizState?.quizList || []
  );
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>(
    () => initialQuizState?.selectedAnswers || {}
  );
  const [quizSubmitted, setQuizSubmitted] = useState(
    () => Boolean(initialQuizState?.quizSubmitted)
  );
  const [evidenceSentenceId, setEvidenceSentenceId] = useState<string | null>(null);

  const [clozeList, setClozeList] = useState<PassageClozeQuestion[]>(
    () => initialQuizState?.clozeList || []
  );
  const [clozeAnswers, setClozeAnswers] = useState<Record<string, string>>(
    () => initialQuizState?.clozeAnswers || {}
  );
  const [clozeSubmitted, setClozeSubmitted] = useState(
    () => Boolean(initialQuizState?.clozeSubmitted)
  );

  const [reflectionText, setReflectionText] = useState(
    () => initialQuizState?.reflectionText || ''
  );
  const [reflectionFeedback, setReflectionFeedback] = useState<ReflectionFeedback | null>(
    () => initialQuizState?.reflectionFeedback || null
  );
  const [reflectionLoading, setReflectionLoading] = useState(false);
  const [reflectionError, setReflectionError] = useState<string | null>(null);
  const [copiedReflection, setCopiedReflection] = useState(false);

  const activeParagraphs = useMemo(() => {
    if (difficultyVariant === 'original') return passage.paragraphs;
    return adaptedCache[difficultyVariant]?.paragraphs || passage.paragraphs;
  }, [passage.paragraphs, difficultyVariant, adaptedCache]);

  const activeDifficultyNote =
    difficultyVariant === 'original' ? null : adaptedCache[difficultyVariant]?.noteZh || null;

  const activeWordCount = useMemo(
    () =>
      activeParagraphs.reduce(
        (sum, p) =>
          sum +
          p.sentences.reduce((sSum, s) => sSum + s.text.split(/\s+/).filter(Boolean).length, 0),
        0
      ),
    [activeParagraphs]
  );
  const activeReadingMinutes = Math.max(1, Math.round(activeWordCount / 160));

  const { textbookHits } = useMemo(
    () => extractPassageTextbookHits(activeParagraphs),
    [activeParagraphs, textbookReady]
  );

  useEffect(() => {
    preloadOfflineDict();
    preloadTextbookVocab().then((map) => {
      if (map) setTextbookReady(true);
    });
  }, []);

  useEffect(() => {
    const hasPrebuilt =
      initialDifficultyVariant === 'original' ||
      Boolean(passage.adaptedVersions?.[initialDifficultyVariant]);
    const resolvedVariant: DifficultyVariant = hasPrebuilt ? initialDifficultyVariant : 'original';
    setDifficultyVariant(resolvedVariant);
    onRecordDifficulty?.({ passageTitle: passage.title, variant: resolvedVariant });
    setAdaptedCache(passage.adaptedVersions || {});
    setAdaptingLevel(null);
    setAdaptError(null);
    setOpenTranslations({});
    setTranslationCache({});
    setSelectedSentence(null);
    setActiveWord(null);
    setRevealedWords({});
    setEvidenceSentenceId(null);

    const saved = loadSavedQuizState(passage);
    if (saved) {
      setQuizOpen(saved.quizOpen);
      setQuizTab(saved.quizTab);
      setQuizList(saved.quizList);
      setSelectedAnswers(saved.selectedAnswers);
      setQuizSubmitted(saved.quizSubmitted);
      setClozeList(saved.clozeList);
      setClozeAnswers(saved.clozeAnswers);
      setClozeSubmitted(saved.clozeSubmitted);
      setReflectionText(saved.reflectionText || '');
      setReflectionFeedback(saved.reflectionFeedback || null);
    } else {
      setQuizOpen(false);
      setQuizTab('reading');
      setQuizList([]);
      setSelectedAnswers({});
      setQuizSubmitted(false);
      setClozeList([]);
      setClozeAnswers({});
      setClozeSubmitted(false);
      setReflectionText('');
      setReflectionFeedback(null);
    }
    setReflectionError(null);

    stopAllSpeech();
    setSpeakingTarget(null);
  }, [passage.rawText, passage.id, initialDifficultyVariant]);

  useEffect(() => {
    return () => stopAllSpeech();
  }, []);

  useEffect(() => {
    if (quizList.length === 0 && clozeList.length === 0 && !reflectionText && !reflectionFeedback) {
      return;
    }
    savePassageQuizState(passage, {
      quizOpen,
      quizTab,
      quizList,
      selectedAnswers,
      quizSubmitted,
      clozeList,
      clozeAnswers,
      clozeSubmitted,
      reflectionText,
      reflectionFeedback,
    });
  }, [
    passage,
    quizOpen,
    quizTab,
    quizList,
    selectedAnswers,
    quizSubmitted,
    clozeList,
    clozeAnswers,
    clozeSubmitted,
    reflectionText,
    reflectionFeedback,
  ]);

  const allSentences = useMemo(
    () => activeParagraphs.flatMap((p) => p.sentences),
    [activeParagraphs]
  );
  const complexSentences = useMemo(
    () => selectTopComplexSentences(activeParagraphs, 5),
    [activeParagraphs]
  );
  const topComplexIdSet = useMemo(
    () => new Set(complexSentences.map((s) => s.id)),
    [complexSentences]
  );

  const passageCefrWords = useMemo(() => {
    const map = new Map<string, { meta: CefrWordMeta; sentence: PassageSentence }>();
    const minLevel = CEFR_ORDER.B2;
    for (const s of allSentences) {
      const tokens = s.text.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) || [];
      for (const tok of tokens) {
        const meta = lookupCefrWord(tok);
        if (meta && CEFR_ORDER[meta.cefr] >= minLevel) {
          const key = meta.lemma.toLowerCase();
          if (!map.has(key)) {
            map.set(key, { meta, sentence: s });
          }
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => CEFR_ORDER[b.meta.cefr] - CEFR_ORDER[a.meta.cefr]
    );
  }, [allSentences, cefrFilter]);

  const isSavedWord = (w: string) =>
    vocabBook.some((v) => v.word.toLowerCase() === w.toLowerCase());

  // Unmastered vocab set for cross-text incidental re-encounter highlighting
  const reviewVocabSet = useMemo(() => {
    const set = new Set<string>();
    for (const v of vocabBook) {
      if (!v.mastered && v.word.trim().length >= 3) {
        set.add(v.word.trim().toLowerCase());
      }
    }
    return set;
  }, [vocabBook]);

  const isReviewReencounter = (rawWord: string, lemma?: string): boolean => {
    if (reviewVocabSet.size === 0) return false;
    const lower = rawWord.toLowerCase();
    if (reviewVocabSet.has(lower)) return true;
    if (lemma && reviewVocabSet.has(lemma.toLowerCase())) return true;
    const stems = [
      lower.replace(/ies$/, 'y'),
      lower.replace(/ied$/, 'y'),
      lower.replace(/es$/, ''),
      lower.replace(/s$/, ''),
      lower.replace(/ing$/, ''),
      lower.replace(/ing$/, 'e'),
      lower.replace(/ed$/, ''),
      lower.replace(/ed$/, 'e'),
    ];
    return stems.some((st) => st.length >= 3 && reviewVocabSet.has(st));
  };

  const speak = (text: string, rate = speechRate, targetKey?: string) => {
    if (targetKey && speakingTarget === targetKey) {
      stopAllSpeech();
      setSpeakingTarget(null);
      setIsSpeechPaused(false);
      return;
    }
    setIsSpeechPaused(false);
    if (targetKey) setSpeakingTarget(targetKey);
    speakNaturalEnglish(text, {
      rate,
      onEnd: () => {
        if (targetKey) {
          setSpeakingTarget((curr) => (curr === targetKey ? null : curr));
          setIsSpeechPaused(false);
        }
      },
      onError: () => {
        if (targetKey) {
          setSpeakingTarget((curr) => (curr === targetKey ? null : curr));
          setIsSpeechPaused(false);
        }
      },
    });
  };

  const handlePlayPauseFullPassage = () => {
    if (speakingTarget === 'full-passage') {
      if (isSpeechPaused) {
        if (resumeSpeech(speechRate)) {
          setIsSpeechPaused(false);
          return;
        }
      } else {
        if (pauseSpeech()) {
          setIsSpeechPaused(true);
          return;
        }
      }
    }

    const fullText = activeParagraphs
      .map((p) => p.sentences.map((s) => s.text).join(' '))
      .join(' ');
    setSpeakingTarget('full-passage');
    setIsSpeechPaused(false);
    speakNaturalEnglish(fullText, {
      rate: speechRate,
      onEnd: () => {
        setSpeakingTarget((curr) => (curr === 'full-passage' ? null : curr));
        setIsSpeechPaused(false);
      },
      onError: () => {
        setSpeakingTarget((curr) => (curr === 'full-passage' ? null : curr));
        setIsSpeechPaused(false);
      },
    });
  };

  const handleStopSpeech = () => {
    stopAllSpeech();
    setSpeakingTarget(null);
    setIsSpeechPaused(false);
  };

  const handleSwitchDifficulty = async (target: DifficultyVariant) => {
    if (target === difficultyVariant) return;
    setAdaptError(null);
    if (target === 'original') {
      setDifficultyVariant('original');
      onRecordDifficulty?.({ passageTitle: passage.title, variant: 'original' });
      setOpenTranslations({});
      setSelectedSentence(null);
      setActiveWord(null);
      return;
    }
    if (adaptedCache[target]) {
      setDifficultyVariant(target);
      onRecordDifficulty?.({ passageTitle: passage.title, variant: target });
      setOpenTranslations({});
      setSelectedSentence(null);
      setActiveWord(null);
      return;
    }
    setAdaptingLevel(target);
    try {
      const adapted = await adaptPassageDifficulty(passage, target, config);
      setAdaptedCache((prev) => ({ ...prev, [target]: adapted }));
      setDifficultyVariant(target);
      onRecordDifficulty?.({ passageTitle: passage.title, variant: target });
      setOpenTranslations({});
      setSelectedSentence(null);
      setActiveWord(null);
    } catch (err) {
      setAdaptError(err instanceof Error ? err.message : '难度调节失败，请稍后重试');
    } finally {
      setAdaptingLevel(null);
    }
  };

  const resetPassageTransientState = () => {
    setSelectedSentence(null);
    setSentenceCache({});
    setActiveWord(null);
    setOpenTranslations({});
    setTranslationCache({});
    setQuizOpen(false);
    setQuizTab('reading');
    setQuizList([]);
    setSelectedAnswers({});
    setQuizSubmitted(false);
    setEvidenceSentenceId(null);
    setClozeList([]);
    setClozeAnswers({});
    setClozeSubmitted(false);
    setReflectionText('');
    setReflectionFeedback(null);
    setReflectionError(null);
  };

  const reflectionPromptZh = useMemo(() => {
    const raw = (passage.hookZh || '').trim();
    if (!raw) {
      return '读完这篇文章，你最认同或最受启发的一个观点是什么？请用 1–2 句简单英文说说理由。';
    }
    if (/[?？]/.test(raw)) {
      return raw;
    }
    return `围绕本文主题「${raw.replace(/[。！!]+$/, '')}」，你最认同或最担忧其中的哪一点？请说说你的看法。`;
  }, [passage.hookZh]);

  const handleSubmitReflection = async () => {
    const clean = reflectionText.trim();
    if (!clean || reflectionLoading) return;
    setReflectionLoading(true);
    setReflectionError(null);
    try {
      const excerpt = activeParagraphs
        .slice(0, 4)
        .map((p) => p.sentences.map((s) => s.text).join(' '))
        .join('\n');
      const passageContext = [
        passage.summaryZh ? `主旨概要：${passage.summaryZh}` : '',
        `正文核心段落：\n${excerpt}`,
      ]
        .filter(Boolean)
        .join('\n');

      const fb = await evaluateReflection(
        clean,
        passage.title,
        reflectionPromptZh,
        passage.keyExpressions || [],
        passageContext,
        config
      );
      setReflectionFeedback(fb);
      onRecordReflection?.({
        passageTitle: passage.title,
        promptZh: reflectionPromptZh,
        studentResponse: clean,
        feedback: fb,
      });
    } catch (err) {
      setReflectionError(err instanceof Error ? err.message : '微思辨点评暂时失败，请稍后重试');
    } finally {
      setReflectionLoading(false);
    }
  };

  const handleToggleParagraphTranslation = async (para: PassageParagraph) => {
    const idx = para.index;
    if (openTranslations[idx]) {
      setOpenTranslations((prev) => ({ ...prev, [idx]: false }));
      return;
    }

    setOpenTranslations((prev) => ({ ...prev, [idx]: true }));
    if (para.translationZh || translationCache[idx]) return;

    setTranslatingIdx(idx);
    try {
      const text = para.sentences.map((s) => s.text).join(' ');
      const zh = await translateParagraph(text, config);
      setTranslationCache((prev) => ({ ...prev, [idx]: zh }));
    } catch (err) {
      setTranslationCache((prev) => ({
        ...prev,
        [idx]: `翻译失败：${err instanceof Error ? err.message : '请检查模型配置'}`,
      }));
    } finally {
      setTranslatingIdx(null);
    }
  };

  const handleOpenQuiz = async () => {
    if (quizOpen) {
      setQuizOpen(false);
      setEvidenceSentenceId(null);
      return;
    }
    setQuizOpen(true);
    if (quizList.length > 0 && clozeList.length > 0) return;

    setQuizLoading(true);
    try {
      const [qs, cz] = await Promise.all([
        quizList.length > 0 ? Promise.resolve(quizList) : generatePassageQuiz(passage, config),
        clozeList.length > 0 ? Promise.resolve(clozeList) : generatePassageCloze(passage, config),
      ]);
      setQuizList(qs);
      setClozeList(cz);
    } catch {
      // Graceful fallback
    } finally {
      setQuizLoading(false);
    }
  };

  const handleLocateEvidence = (sentenceId?: string, fallbackWord?: string) => {
    const cleanId = (sentenceId || '').replace(/^\[|\]$/g, '').trim();
    const allSents = activeParagraphs.flatMap((p) => p.sentences);

    let matchedSent =
      (cleanId ? allSents.find((s) => s.id === cleanId) : undefined) ||
      (cleanId ? allSents.find((s) => s.id.endsWith(cleanId) || cleanId.endsWith(s.id)) : undefined);

    if (!matchedSent && fallbackWord) {
      const cleanWord = fallbackWord.trim().toLowerCase();
      const stem = cleanWord.length >= 5 ? cleanWord.slice(0, cleanWord.length - 1) : cleanWord;
      const exactRe = new RegExp(`\\b${cleanWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
      const stemRe = new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
      matchedSent =
        allSents.find((s) => exactRe.test(s.text)) ||
        allSents.find((s) => stemRe.test(s.text));
    }

    const targetId = matchedSent?.id || cleanId;
    if (!targetId) return;
    setEvidenceSentenceId(targetId);
    const el = document.getElementById(`passage-sent-${targetId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleWordClick = async (word: string, sent: PassageSentence) => {
    setSelectedSentence(null);
    setCopiedExample(false);
    setEnrichingWord(false);

    const cleanWord = word.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, '').toLowerCase();
    const tbMatch = lookupTextbookWord(word);
    const offlineHit = lookupOfflineDictWord(word);
    const curatedOrCache = lookupCefrWord(word) || getCachedWordMeta(cleanWord);

    const localMeta = curatedOrCache
      ? curatedOrCache
      : tbMatch
        ? textbookMatchToWordMeta(tbMatch, offlineHit)
        : offlineHit;

    if (localMeta) {
      setActiveWord({
        surfaceWord: word,
        meta: localMeta,
        loading: false,
        sentence: sent,
      });
      return;
    }

    setActiveWord({
      surfaceWord: word,
      meta: null,
      loading: true,
      sentence: sent,
    });
    const detail = await lookupWordDetail(word, sent.text, config);
    setActiveWord({
      surfaceWord: word,
      meta: detail,
      loading: false,
      sentence: sent,
    });
  };

  const handleEnrichActiveWord = async () => {
    if (!activeWord || enrichingWord) return;
    setEnrichingWord(true);
    try {
      const detail = await lookupWordDetail(
        activeWord.meta?.lemma || activeWord.surfaceWord,
        activeWord.sentence.text,
        config
      );
      setActiveWord((prev) =>
        prev
          ? {
              ...prev,
              meta: {
                ...prev.meta,
                ...detail,
                collocations:
                  detail.collocations && detail.collocations.length > 0
                    ? detail.collocations
                    : prev.meta?.collocations,
              },
            }
          : null
      );
    } finally {
      setEnrichingWord(false);
    }
  };

  const handleSelectSentence = async (sent: PassageSentence) => {
    setActiveWord(null);
    setSelectedSentence(sent);
    if (sentenceCache[sent.id]) return;

    const prebuilt = lookupPreanalyzedSentence(sent.text);
    if (prebuilt) {
      setSentenceCache((prev) => ({ ...prev, [sent.id]: prebuilt }));
      onRecordSentence?.(prebuilt);
      return;
    }

    setSentenceLoading(true);
    try {
      const res = await analyzeSentenceQuick(sent.text, config);
      setSentenceCache((prev) => ({ ...prev, [sent.id]: res }));
      onRecordSentence?.(res);
    } catch {
      // Keep UI responsive
    } finally {
      setSentenceLoading(false);
    }
  };

  const handleStepComplex = (dir: -1 | 1) => {
    if (complexSentences.length === 0) return;
    const scrollSentIntoView = (s: PassageSentence) => {
      const el = document.getElementById(`passage-sent-${s.id}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    if (!selectedSentence) {
      handleSelectSentence(complexSentences[0]);
      scrollSentIntoView(complexSentences[0]);
      return;
    }
    const idx = complexSentences.findIndex((s) => s.id === selectedSentence.id);
    const nextIdx =
      idx === -1
        ? 0
        : (idx + dir + complexSentences.length) % complexSentences.length;
    handleSelectSentence(complexSentences[nextIdx]);
    scrollSentIntoView(complexSentences[nextIdx]);
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error(`读取图片 ${file.name} 失败`));
      reader.readAsDataURL(file);
    });

  const handleImageImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    e.target.value = '';

    setOcrImporting(true);
    setImportError(null);
    try {
      const extractedParts: string[] = [];
      for (const file of files) {
        const base64 = await readFileAsDataUrl(file);
        const text = await extractTextFromImage(base64, config, 'passage');
        if (text) extractedParts.push(text);
      }
      const combined = extractedParts.join('\n\n').trim();
      if (!combined) {
        throw new Error('未能从图片中识别到有效英文正文，请换一张清晰照片重试。');
      }
      const title =
        files.length === 1
          ? files[0].name.replace(/\.[^.]+$/, '') || '图片导入篇章'
          : `图片导入篇章（共 ${files.length} 页）`;
      const analyzed = await analyzePassage(title, combined, config);
      onChangePassage(analyzed);
      resetPassageTransientState();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '图片识别失败');
    } finally {
      setOcrImporting(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.type.startsWith('image/')) {
      setOcrImporting(true);
      setImportError(null);
      try {
        const base64 = await readFileAsDataUrl(file);
        const text = await extractTextFromImage(base64, config, 'passage');
        const analyzed = await analyzePassage(
          file.name.replace(/\.[^.]+$/, '') || '图片导入篇章',
          text,
          config
        );
        onChangePassage(analyzed);
        resetPassageTransientState();
      } catch (err) {
        setImportError(err instanceof Error ? err.message : '图片识别失败');
      } finally {
        setOcrImporting(false);
      }
      return;
    }

    setImporting(true);
    setImportError(null);
    try {
      const imported = await parseArticleFile(file);
      const analyzed = await analyzePassage(imported.title, imported.content, config);
      onChangePassage(analyzed);
      resetPassageTransientState();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入文章失败');
    } finally {
      setImporting(false);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setImporting(true);
    setImportError(null);
    try {
      const analyzed = await analyzePassage(
        pasteTitle.trim() || '自定义英文篇章',
        pasteText.trim(),
        config
      );
      onChangePassage(analyzed);
      resetPassageTransientState();
      setPasteOpen(false);
      setPasteTitle('');
      setPasteText('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '篇章解析失败');
    } finally {
      setImporting(false);
    }
  };

  const highlightTargetInExample = (example: string, target: string) => {
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escaped}[a-z]*)`, 'ig');
    const pieces = example.split(regex);
    return pieces.map((p, i) =>
      i % 2 === 1 ? (
        <strong key={i} className="font-semibold text-[#872016]">
          {p}
        </strong>
      ) : (
        <React.Fragment key={i}>{p}</React.Fragment>
      )
    );
  };

  const renderPlainTextWords = (
    plainText: string,
    sent: PassageSentence,
    keyPrefix: string
  ) => {
    const parts = plainText.split(/([A-Za-z]+(?:-[A-Za-z]+)*)/g);

    return parts.map((part, idx) => {
      if (!/^[A-Za-z]/.test(part)) {
        return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
      }

      const lower = part.toLowerCase();
      const meta = lookupCefrWord(part);
      const tbMatch = textbookReady ? lookupTextbookWord(part) : null;
      const isReencounter = isReviewReencounter(part, meta?.lemma);
      const isCurrentlySelectedWord =
        activeWord?.sentence.id === sent.id &&
        activeWord.surfaceWord.toLowerCase() === lower;

      let wordClass =
        'cursor-pointer rounded-[3px] px-0.5 transition-colors hover:bg-[#EFEEEB] ';
      if (isCurrentlySelectedWord) {
        wordClass += 'bg-[#FCDBD6]/85 font-medium text-[#872016]';
      } else if (isReencounter) {
        wordClass += 'bg-[#FEF3C7]/85 border-b border-[#D97706]/70 font-medium text-[#92400E]';
      } else if (tbMatch?.isTextbook) {
        wordClass += 'bg-[#E6F4F1]/80 border-b border-[#0F766E]/55 text-[#115E59]';
      }

      const tooltip = isReencounter
        ? `生词本待复习词 · 跨文本重遇，点击快速核对释义`
        : tbMatch?.isTextbook
          ? `课本复现 · ${tbMatch.definition}`
          : tbMatch
            ? `词达人核心词 · ${tbMatch.definition}`
            : '点击在右侧查看释义与例句';

      return (
        <span
          key={`${keyPrefix}-${idx}`}
          onClick={(e) => {
            e.stopPropagation();
            handleWordClick(part, sent);
          }}
          className={wordClass}
          title={tooltip}
        >
          {part}
        </span>
      );
    });
  };

  const renderSentenceTokens = (sent: PassageSentence) =>
    renderPlainTextWords(sent.text, sent, sent.id);

  const currentAnalysis = selectedSentence ? sentenceCache[selectedSentence.id] : null;

  const buildSentenceTutorContext = (
    sent: PassageSentence,
    focusWord?: string
  ): TutorContextPayload => ({
    label: focusWord
      ? `当前讨论句 · 关注词「${focusWord}」`
      : `当前讨论句 · 《${passage.titleZh || passage.title}》`,
    sentence: sent.text,
    displayText: sent.text,
    summary: `选自文章《${passage.title}》${passage.titleZh ? `（${passage.titleZh}）` : ''}。${
      passage.hookZh || passage.summaryZh || ''
    }`,
    quickQuestions: focusWord
      ? [
          `「${focusWord}」在这句话里怎么理解和翻译？`,
          '这句话的主干和修饰结构怎么划分？',
          '帮我把这句话翻译成地道流畅的中文',
        ]
      : [
          '这句话的主干和从句结构怎么划分？',
          '句中哪个词或短语最容易理解错？',
          '帮我把这句话翻译成地道流畅的中文',
        ],
  });

  const buildPassageTutorContext = (): TutorContextPayload => {
    const excerpt = activeParagraphs
      .slice(0, 4)
      .map((p) => p.sentences.map((s) => s.text).join(' '))
      .join('\n')
      .slice(0, 1200);
    return {
      label: `当前讨论文章 · 《${passage.titleZh || passage.title}》`,
      sentence: `Article Title: ${passage.title}\n\n${excerpt}`,
      displayText: `${passage.title}${passage.titleZh ? ` — ${passage.titleZh}` : ''}`,
      summary: passage.hookZh || passage.summaryZh || passage.titleZh || passage.title,
      quickQuestions: [
        '用简洁中文概括这篇文章的核心观点与论证脉络',
        '这篇文章的标题或开头有什么深层含义？',
        '梳理本文最值得积累的 3 个高分表达及用法',
      ],
    };
  };

  const handleOpenContextualTutor = () => {
    if (selectedSentence) {
      onOpenTutor(buildSentenceTutorContext(selectedSentence));
      return;
    }
    if (activeWord) {
      onOpenTutor(buildSentenceTutorContext(activeWord.sentence, activeWord.surfaceWord));
      return;
    }
    onOpenTutor(buildPassageTutorContext());
  };

  return (
    <div className="space-y-5">
      {/* Editorial Top Toolbar (Shown ONLY in Custom Self-Selected Reading Mode) */}
      {mode === 'custom' && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E2E0] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown,.docx,.pdf,image/*"
              onChange={handleFileImport}
              className="hidden"
            />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleImageImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing || ocrImporting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
            >
              {importing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileUp className="h-3.5 w-3.5" />
              )}
              换一篇文档
            </button>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={importing || ocrImporting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-white px-3 py-2 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#F4F3F1] disabled:opacity-50"
              title="支持上传单张或多张文章/试卷照片自动识图"
            >
              {ocrImporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#872016]" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5 text-[#58413E]" />
              )}
              {ocrImporting ? '识图中...' : '导入图片'}
            </button>
            <button
              type="button"
              onClick={() => setPasteOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-white px-3 py-2 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#F4F3F1]"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-[#58413E]" />
              粘贴新文本
            </button>
            <span className="font-mono-num hidden text-[11px] text-[#8B716D] 2xl:inline">
              .txt · .md · .docx · .pdf · 图片
            </span>
          </div>

          {onClearCustom && (
            <button
              type="button"
              onClick={onClearCustom}
              className="text-xs text-[#8B716D] transition hover:text-[#872016]"
            >
              返回导入引导页
            </button>
          )}
        </div>
      )}

      {importError && (
        <div className="rounded-xl border border-[#872016]/30 bg-[#FCDBD6]/50 px-4 py-2.5 text-xs text-[#872016]">
          {importError}
        </div>
      )}

      {pasteOpen && (
        <form
          onSubmit={handlePasteSubmit}
          className="rounded-xl border border-[#E3E2E0] bg-white p-5"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-[#1A1C1A]">
              粘贴英文文章（空行自动分段）
            </span>
            <button
              type="button"
              onClick={() => setPasteOpen(false)}
              className="rounded p-1 text-[#8B716D] hover:bg-[#F4F3F1]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={pasteTitle}
            onChange={(e) => setPasteTitle(e.target.value)}
            placeholder="文章标题（可选）"
            className="mb-2.5 w-full rounded-lg border border-[#E3E2E0] px-3 py-2 text-xs outline-none focus:border-[#872016]"
          />
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={5}
            placeholder="在此粘贴英文文章正文..."
            className="font-english w-full rounded-lg border border-[#E3E2E0] p-3 text-sm leading-relaxed outline-none focus:border-[#872016]"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPasteOpen(false)}
              className="rounded-lg border border-[#E3E2E0] px-3.5 py-1.5 text-xs text-[#58413E] hover:bg-[#F4F3F1]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!pasteText.trim() || importing}
              className="inline-flex items-center gap-1 rounded-lg bg-[#872016] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#6E1810] disabled:opacity-50"
            >
              {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              开始伴读
            </button>
          </div>
        </form>
      )}

      {/* Main Split Reader Workspace (Independent Scrollable Panes + Resizable Right Rail on Desktop) */}
      <div
        className={`flex flex-col items-start gap-6 ${
          mode === 'catalog' ? 'lg:h-[calc(100vh-84px)]' : 'lg:h-[calc(100vh-146px)]'
        } lg:flex-row lg:items-stretch lg:gap-0 lg:overflow-hidden ${
          isDraggingRail ? 'select-none' : ''
        }`}
      >
        {/* Left: Independent Scrollable Editorial Paper Sheet */}
        <div
          onScroll={() => {
            if (floatingSentBar) {
              clearHideFloatingTimer();
              setHoveredSentenceId(null);
              setFloatingSentBar(null);
            }
          }}
          className="min-w-0 flex-1 space-y-5 lg:h-full lg:overflow-y-auto lg:pr-2"
        >
          <article
            ref={articleRef}
            className="relative rounded-xl border border-[#E3E2E0] bg-white px-7 py-8 sm:px-9"
          >
            {/* Zero-Jitter Out-of-Flow Sentence Floating Pill (Anchored directly above hovered sentence) */}
            {floatingSentBar && (
              <div
                style={{
                  top: `${floatingSentBar.top}px`,
                  left: `${floatingSentBar.left}px`,
                }}
                onMouseEnter={() => {
                  clearHideFloatingTimer();
                  setHoveredSentenceId(floatingSentBar.sent.id);
                }}
                onMouseLeave={scheduleHideFloatingBar}
                className="absolute z-20 inline-flex items-center gap-1.5 rounded-full border border-[#E3E2E0] bg-white/95 px-2.5 py-1 font-sans text-[11.5px] shadow-[0_4px_14px_rgba(26,28,26,0.10)] backdrop-blur-[2px]"
              >
                <button
                  type="button"
                  onClick={() => {
                    handleSelectSentence(floatingSentBar.sent);
                    setFloatingSentBar(null);
                  }}
                  className="font-medium text-[#872016] transition hover:underline"
                >
                  拆解此句
                </button>
                <span className="text-[#E3E2E0]">·</span>
                <button
                  type="button"
                  onClick={() => {
                    onOpenTutor(buildSentenceTutorContext(floatingSentBar.sent));
                    setFloatingSentBar(null);
                  }}
                  className="font-medium text-[#436654] transition hover:text-[#0F766E] hover:underline"
                >
                  问助教
                </button>
                {topComplexIdSet.has(floatingSentBar.sent.id) && (
                  <span className="rounded-full bg-[#FCDBD6]/65 px-1.5 py-0.5 text-[10px] font-medium text-[#872016]">
                    长难句
                  </span>
                )}
              </div>
            )}
            <header className="mb-6 border-b border-[#E3E2E0]/80 pb-5">
              {/* Minimal Breadcrumb, Theme Tag, Source Section & Original Link */}
              {(onBackToDiscovery || passage.themeDomain || passage.sourceLabel || passage.sourceUrl) && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {onBackToDiscovery && (
                      <button
                        type="button"
                        onClick={onBackToDiscovery}
                        className="inline-flex items-center gap-1 rounded-full bg-[#F4F3F1] px-2.5 py-1 text-[11px] font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
                      >
                        <Compass className="h-3 w-3 text-[#872016]" />
                        返回外刊列表
                      </button>
                    )}
                    {passage.themeDomain && (
                      <span className="rounded-full bg-[#436654] px-3 py-1 text-[11px] font-medium text-white">
                        {THEME_DOMAINS.find((d) => d.id === passage.themeDomain)?.label ||
                          passage.themeDomain}
                      </span>
                    )}
                    {passage.sourceLabel && (
                      <span className="rounded-full border border-[#E3E2E0] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#58413E]">
                        {passage.sourceLabel}
                      </span>
                    )}
                  </div>
                  {passage.sourceUrl && (
                    <a
                      href={passage.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-[#E3E2E0] bg-[#FAF9F6] px-3 py-1 text-[11.5px] font-medium text-[#436654] transition hover:border-[#436654]/40 hover:bg-[#E6F4F1]/60"
                    >
                      查看原文
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              <h1 className="font-article-serif text-[27px] font-bold leading-[1.3] tracking-tight text-[#1A1C1A] sm:text-[30px]">
                {passage.title}
              </h1>
              {passage.titleZh && (
                <p className="mt-1 text-[13.5px] font-medium text-[#58413E]">{passage.titleZh}</p>
              )}

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="font-mono-num inline-flex items-center rounded-full border border-[#E3E2E0] bg-[#FAF9F6] px-3 py-0.5 text-[11.5px] font-medium text-[#58413E]">
                  约 {activeReadingMinutes} 分钟 · {activeWordCount} 词
                </span>
              </div>

              {/* Adaptive Difficulty & Full-Passage Audio Bar */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#FAF9F6] px-3.5 py-2.5 ring-1 ring-[#E3E2E0]/80">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#58413E]">
                    <Layers className="h-3.5 w-3.5 text-[#872016]" />
                    阶梯难度：
                  </span>
                  <div className="inline-flex rounded-lg bg-[#EFEEEB] p-0.5 text-[11.5px]">
                    {(
                      [
                        { id: 'b1' as const, label: '四级' },
                        { id: 'b2' as const, label: '六级' },
                        { id: 'original' as const, label: '原版' },
                      ]
                    ).map((opt) => {
                      const active = difficultyVariant === opt.id;
                      const isLoadingThis = adaptingLevel === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={adaptingLevel !== null}
                          onClick={() => handleSwitchDifficulty(opt.id)}
                          className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 font-medium transition ${
                            active
                              ? 'bg-white text-[#872016] shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                              : 'text-[#58413E] hover:text-[#1A1C1A]'
                          } disabled:opacity-60`}
                        >
                          {isLoadingThis && <Loader2 className="h-3 w-3 animate-spin" />}
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePlayPauseFullPassage}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition ${
                      speakingTarget === 'full-passage'
                        ? 'border-[#872016] bg-[#FCDBD6]/45 text-[#872016]'
                        : 'border-[#E3E2E0] bg-white text-[#1A1C1A] hover:bg-[#F4F3F1]'
                    }`}
                    title={
                      speakingTarget === 'full-passage'
                        ? isSpeechPaused
                          ? '从断点继续朗读'
                          : '暂停朗读'
                        : '英音朗读全文'
                    }
                  >
                    {speakingTarget === 'full-passage' && !isSpeechPaused ? (
                      <>
                        <Pause className="h-3 w-3 fill-current text-[#872016]" />
                        暂停
                      </>
                    ) : speakingTarget === 'full-passage' && isSpeechPaused ? (
                      <>
                        <Play className="h-3 w-3 fill-current text-[#872016]" />
                        继续
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3 fill-current text-[#872016]" />
                        播放
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleStopSpeech}
                    disabled={!speakingTarget}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition ${
                      speakingTarget
                        ? 'border-[#872016]/40 bg-white text-[#872016] hover:bg-[#FCDBD6]/35'
                        : 'cursor-not-allowed border-[#E3E2E0] bg-[#FAF9F6] text-[#8B716D]/60'
                    }`}
                    title="停止朗读"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    停止
                  </button>
                  <select
                    value={speechRate}
                    onChange={(e) => setSpeechRate(Number(e.target.value))}
                    aria-label="朗读语速"
                    className="font-mono-num cursor-pointer rounded-lg border border-[#E3E2E0] bg-white px-2 py-1 text-[11.5px] font-medium text-[#58413E] outline-none transition hover:bg-[#F4F3F1] focus:border-[#872016]"
                    title="选择朗读语速"
                  >
                    <option value={1.0}>1.0x</option>
                    <option value={0.8}>0.8x</option>
                  </select>
                  <div
                    className="ml-1 inline-flex items-center rounded-lg border border-[#E3E2E0] bg-white p-0.5 text-[11.5px]"
                    title="调整正文字号"
                  >
                    <button
                      type="button"
                      onClick={() => setFontSize('base')}
                      className={`rounded-md px-1.5 py-0.5 font-medium transition ${
                        fontSize === 'base'
                          ? 'bg-[#F4F3F1] text-[#872016]'
                          : 'text-[#58413E] hover:text-[#1A1C1A]'
                      }`}
                      title="标准字号"
                    >
                      A-
                    </button>
                    <button
                      type="button"
                      onClick={() => setFontSize('lg')}
                      className={`rounded-md px-1.5 py-0.5 font-medium transition ${
                        fontSize === 'lg'
                          ? 'bg-[#F4F3F1] text-[#872016]'
                          : 'text-[#58413E] hover:text-[#1A1C1A]'
                      }`}
                      title="大字号"
                    >
                      A+
                    </button>
                  </div>
                </div>
              </div>

              {activeDifficultyNote && (
                <div className="mt-2.5 rounded-lg border border-[#436654]/25 bg-[#C2E9D3]/25 px-3 py-2 text-[12px] text-[#436654]">
                  {activeDifficultyNote}
                </div>
              )}

              {adaptError && (
                <div className="mt-2.5 rounded-lg border border-[#872016]/30 bg-[#FCDBD6]/45 px-3 py-2 text-[12px] text-[#872016]">
                  {adaptError}
                </div>
              )}

              {/* Pre-Reading Guiding Question, Key Expressions & Textbook Vocab Re-encounter */}
              {(passage.hookZh ||
                (passage.keyExpressions && passage.keyExpressions.length > 0) ||
                textbookHits.length > 0) && (
                <div className="mt-4 space-y-2.5 rounded-xl border border-[#E3E2E0]/90 bg-[#FAF9F6] px-4 py-3.5">
                  {passage.hookZh && (
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 rounded-full bg-[#872016] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        带着问题读
                      </span>
                      <p className="text-[13.5px] leading-relaxed text-[#1A1C1A]">
                        {reflectionPromptZh}
                      </p>
                    </div>
                  )}
                  {passage.keyExpressions && passage.keyExpressions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="text-[11.5px] font-medium text-[#8B716D]">
                        本篇高分表达
                      </span>
                      {passage.keyExpressions.map((expr, idx) => (
                        <span
                          key={idx}
                          className="font-english rounded-full bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#436654] ring-1 ring-[#436654]/25"
                        >
                          {expr}
                        </span>
                      ))}
                    </div>
                  )}
                  {textbookHits.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11.5px] font-medium text-[#0F766E]">
                        课本词复现（{textbookHits.length}）
                      </span>
                      {textbookHits.slice(0, 8).map((item) => (
                        <button
                          key={item.match.lemma}
                          type="button"
                          onClick={() => handleWordClick(item.surfaceWord, item.sentence)}
                          className="font-english inline-flex items-center rounded-full bg-[#E6F4F1] px-2.5 py-0.5 text-[11.5px] font-medium text-[#115E59] transition hover:bg-[#CCF0E7]"
                          title={`课本复现 · ${item.match.definition}`}
                        >
                          {item.match.lemma}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </header>

            <div className="space-y-6">
              {activeParagraphs.map((para) => {
                const isTransOpen = Boolean(openTranslations[para.index]);
                const transText = para.translationZh || translationCache[para.index];
                const isTranslating = translatingIdx === para.index;
                const paraSpeakKey = `para-${difficultyVariant}-${para.index}`;
                const isParaSpeaking = speakingTarget === paraSpeakKey;

                return (
                  <div key={para.index} className="group">
                    <p
                      className={`font-article-serif text-[#181B20] ${
                        fontSize === 'lg'
                          ? 'text-[20.5px] leading-[2.02]'
                          : 'text-[18.5px] leading-[1.92]'
                      }`}
                    >
                      {para.sentences.map((sent) => {
                        const isSelected = selectedSentence?.id === sent.id;
                        const isEvidence = evidenceSentenceId === sent.id;
                        const isHovered = hoveredSentenceId === sent.id;

                        let sentBg = '';
                        if (isEvidence) {
                          sentBg = 'bg-[#C2E9D3]/70';
                        } else if (isSelected) {
                          sentBg = 'bg-[#F4F3F1]';
                        } else if (isHovered) {
                          sentBg = 'bg-[#F4F3F1]/80';
                        }

                        return (
                          <span
                            key={sent.id}
                            id={`passage-sent-${sent.id}`}
                            onMouseEnter={(e) => {
                              clearHideFloatingTimer();
                              setHoveredSentenceId(sent.id);
                              const artEl = articleRef.current;
                              const firstRect =
                                e.currentTarget.getClientRects()[0] ||
                                e.currentTarget.getBoundingClientRect();
                              if (artEl && firstRect) {
                                const artRect = artEl.getBoundingClientRect();
                                const rawTop = firstRect.top - artRect.top - 30;
                                const rawLeft = firstRect.left - artRect.left;
                                setFloatingSentBar({
                                  sent,
                                  top: Math.max(8, rawTop),
                                  left: Math.min(
                                    Math.max(16, artRect.width - 185),
                                    Math.max(16, rawLeft)
                                  ),
                                });
                              }
                            }}
                            onMouseLeave={scheduleHideFloatingBar}
                            className={`mr-1.5 inline rounded-[4px] px-0.5 py-0.5 transition-colors ${sentBg}`}
                          >
                            {renderSentenceTokens(sent)}
                            {topComplexIdSet.has(sent.id) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectSentence(sent);
                                }}
                                title="已预拆典型长难句，点击 0 秒查看主干与修饰结构"
                                className={`ml-1 inline-flex items-center rounded px-1.5 py-0.5 font-sans text-[10.5px] font-medium align-middle transition ${
                                  isSelected
                                    ? 'bg-[#872016] text-white'
                                    : 'bg-[#FCDBD6]/55 text-[#872016] hover:bg-[#FCDBD6]'
                                }`}
                              >
                                精析
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </p>

                    {/* Clean fixed-height paragraph audio & translation bar */}
                    <div className="mt-1 flex min-h-[20px] items-center justify-end gap-1.5 font-sans text-[11.5px] text-[#8B716D] opacity-65 transition group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() =>
                          speak(
                            para.sentences.map((item) => item.text).join(' '),
                            speechRate,
                            paraSpeakKey
                          )
                        }
                        className={`transition ${
                          isParaSpeaking
                            ? 'font-semibold text-[#872016]'
                            : 'hover:text-[#1A1C1A]'
                        }`}
                        title="朗读本段"
                      >
                        {isParaSpeaking ? '停' : '听'}
                      </button>
                      <span className="text-[#E3E2E0]">·</span>
                      <button
                        type="button"
                        onClick={() => handleToggleParagraphTranslation(para)}
                        className={`transition ${
                          isTransOpen
                            ? 'font-semibold text-[#1A1C1A]'
                            : 'hover:text-[#1A1C1A]'
                        }`}
                      >
                        {isTransOpen ? '收起译文' : '译'}
                      </button>
                    </div>

                    {isTransOpen && (
                      <div className="mt-3 rounded-lg bg-[#F4F3F1] px-4 py-3 text-[13px] leading-relaxed text-[#58413E]">
                        {isTranslating ? (
                          <span className="inline-flex items-center gap-1.5 text-[#8B716D]">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#872016]" />
                            正在生成本段译文...
                          </span>
                        ) : (
                          transText
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {passage.sourceUrl && (
              <div className="mt-7 rounded-xl bg-[#F4F3F1]/85 px-4 py-3 text-[12.5px] text-[#58413E]">
                {activeWordCount >= 1050 ? (
                  <>
                    已精选截取前{' '}
                    <span className="font-mono-num font-medium text-[#1A1C1A]">
                      {activeWordCount}
                    </span>{' '}
                    词作为标准精读篇幅，剩余内容可在{' '}
                    <a
                      href={passage.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 font-semibold text-[#0F766E] hover:underline"
                    >
                      原页面
                      <ExternalLink className="h-3 w-3" />
                    </a>{' '}
                    阅读完整全文。
                  </>
                ) : (
                  <>
                    本文已完整呈现（共{' '}
                    <span className="font-mono-num font-medium text-[#1A1C1A]">
                      {activeWordCount}
                    </span>{' '}
                    词），可在{' '}
                    <a
                      href={passage.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 font-semibold text-[#0F766E] hover:underline"
                    >
                      原页面
                      <ExternalLink className="h-3 w-3" />
                    </a>{' '}
                    查看原文出处。
                  </>
                )}
              </div>
            )}

            {/* Bottom Self-Check & Micro-Reflection Strip */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E2E0] pt-5">
              <div className="text-[14px] font-semibold text-[#1A1C1A]">
                检验我读懂了吗？
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuizOpen(true);
                    setQuizTab('reflect');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
                    reflectionFeedback
                      ? 'border-[#436654]/35 bg-[#E6F4F1]/60 text-[#0F766E]'
                      : 'border-[#436654]/30 bg-white text-[#436654] hover:bg-[#E6F4F1]/50'
                  }`}
                >
                  {reflectionFeedback ? '✓ 已完成微思辨' : '读后微思辨'}
                </button>
                <button
                  type="button"
                  onClick={handleOpenQuiz}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#EFEEEB]"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-[#872016]" />
                  {quizOpen ? '收起自测' : '开始自测'}
                </button>
              </div>
            </div>
          </article>

          {/* Expandable Quiz, Cloze & Micro-Reflection Card */}
          {quizOpen && (
            <section className="preserve-sans rounded-xl border border-[#E3E2E0] bg-white p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E2E0] pb-3">
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    onClick={() => setQuizTab('reading')}
                    className={`relative pb-2 text-xs font-semibold transition ${
                      quizTab === 'reading'
                        ? 'text-[#872016]'
                        : 'text-[#8B716D] hover:text-[#1A1C1A]'
                    }`}
                  >
                    阅读理解 ({quizList.length || 2})
                    {quizTab === 'reading' && (
                      <span className="absolute right-0 -bottom-[13px] left-0 h-[2px] bg-[#872016]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizTab('cloze')}
                    className={`relative pb-2 text-xs font-semibold transition ${
                      quizTab === 'cloze'
                        ? 'text-[#872016]'
                        : 'text-[#8B716D] hover:text-[#1A1C1A]'
                    }`}
                  >
                    语境词测 ({clozeList.length || 3})
                    {quizTab === 'cloze' && (
                      <span className="absolute right-0 -bottom-[13px] left-0 h-[2px] bg-[#872016]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuizTab('reflect')}
                    className={`relative inline-flex items-center gap-1 pb-2 text-xs font-semibold transition ${
                      quizTab === 'reflect'
                        ? 'text-[#872016]'
                        : 'text-[#8B716D] hover:text-[#1A1C1A]'
                    }`}
                  >
                    读后微思辨
                    {reflectionFeedback && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#436654]" />
                    )}
                    {quizTab === 'reflect' && (
                      <span className="absolute right-0 -bottom-[13px] left-0 h-[2px] bg-[#872016]" />
                    )}
                  </button>
                </div>

                {quizTab === 'reading' && quizSubmitted && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAnswers({});
                      setQuizSubmitted(false);
                      setEvidenceSentenceId(null);
                    }}
                    className="text-xs font-medium text-[#872016] hover:underline"
                  >
                    重做阅读题
                  </button>
                )}

                {quizTab === 'cloze' && clozeSubmitted && (
                  <button
                    type="button"
                    onClick={() => {
                      setClozeAnswers({});
                      setClozeSubmitted(false);
                      setEvidenceSentenceId(null);
                    }}
                    className="text-xs font-medium text-[#872016] hover:underline"
                  >
                    重做词测
                  </button>
                )}
              </div>

              {quizTab === 'reflect' ? (
                /* Tab 3: Low-Pressure Scaffolded Micro-Reflection */
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#436654]/25 bg-[#FAF9F6] p-4">
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="rounded-full bg-[#872016] px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
                        回应导读问题
                      </span>
                      <span className="text-[11px] text-[#8B716D]">
                        写 1–2 句简单英文（20–40 词即可），说清观点不求华丽
                      </span>
                    </div>
                    <p className="text-[13.5px] font-medium leading-relaxed text-[#1A1C1A]">
                      {reflectionPromptZh}
                    </p>
                  </div>

                  {/* B1-Friendly Sentence Starters */}
                  <div className="space-y-2">
                    <div className="text-[11.5px] font-medium text-[#58413E]">
                      点击填入句型开头支架：
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'In my view, ... because ',
                        'I agree that ..., yet ',
                        "From a student's perspective, ",
                      ].map((starter) => (
                        <button
                          key={starter}
                          type="button"
                          onClick={() =>
                            setReflectionText((prev) =>
                              prev.trim() ? `${prev.trim()} ${starter}` : starter
                            )
                          }
                          className="font-english rounded-full border border-[#E3E2E0] bg-white px-3 py-1 text-[12px] text-[#436654] transition hover:border-[#436654]/50 hover:bg-[#E6F4F1]/50"
                        >
                          + {starter}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Optional Key Expressions Borrow Strip */}
                  {passage.keyExpressions && passage.keyExpressions.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11.5px] font-medium text-[#58413E]">
                        可选借用本篇高分表达（点击插入）：
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {passage.keyExpressions.map((expr, idx) => {
                          const enPart = expr.split(/[·•—–-]/)[0].trim();
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() =>
                                setReflectionText((prev) =>
                                  prev.trim() ? `${prev.trim()} ${enPart} ` : `${enPart} `
                                )
                              }
                              className="font-english rounded-full bg-[#E6F4F1]/70 px-2.5 py-1 text-[11.5px] font-medium text-[#0F766E] transition hover:bg-[#CCF0E7]"
                              title={`点击插入：${expr}`}
                            >
                              + {expr}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <textarea
                      value={reflectionText}
                      onChange={(e) => setReflectionText(e.target.value)}
                      rows={3}
                      placeholder="例如：In my view, we should set deliberate boundaries with smartphones because face-to-face listening builds real trust."
                      className="font-english w-full rounded-xl border border-[#E3E2E0] bg-white p-3.5 text-[14px] leading-relaxed text-[#1A1C1A] outline-none transition focus:border-[#872016]"
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-num text-[11px] text-[#8B716D]">
                        当前约{' '}
                        {reflectionText.trim()
                          ? reflectionText.trim().split(/\s+/).filter(Boolean).length
                          : 0}{' '}
                        词（建议 1–2 句即可）
                      </span>
                      <button
                        type="button"
                        disabled={!reflectionText.trim() || reflectionLoading}
                        onClick={handleSubmitReflection}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
                      >
                        {reflectionLoading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            助教轻点评中...
                          </>
                        ) : (
                          <span>
                            {reflectionFeedback ? '重新提交点评' : '提交微思辨，获取轻点评'}
                          </span>
                        )}
                      </button>
                    </div>
                  </div>

                  {reflectionError && (
                    <div className="rounded-lg border border-[#872016]/30 bg-[#FCDBD6]/45 px-3 py-2 text-xs text-[#872016]">
                      {reflectionError}
                    </div>
                  )}

                  {reflectionFeedback && (
                    <div className="space-y-3 rounded-xl border border-[#436654]/30 bg-[#FAF9F6] p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#436654]">
                          <CheckCircle2 className="h-4 w-4" />
                          原文理解与观点核验
                        </span>
                        {reflectionFeedback.usedExpressions.length > 0 && (
                          <span className="rounded-full bg-[#E6F4F1] px-2.5 py-0.5 text-[11px] font-medium text-[#0F766E]">
                            成功迁移：{reflectionFeedback.usedExpressions.join(' · ')}
                          </span>
                        )}
                      </div>
                      <p className="leading-relaxed text-[#1A1C1A]">
                        {reflectionFeedback.clarityPraise}
                      </p>

                      <div className="rounded-lg border border-[#E3E2E0] bg-white p-3">
                        <div className="mb-1 flex items-center justify-between">
                          <span className="text-[11px] font-medium text-[#8B716D]">
                            地道温和润色版
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(
                                reflectionFeedback.polishedVersion
                              );
                              setCopiedReflection(true);
                              setTimeout(() => setCopiedReflection(false), 1500);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-[#8B716D] hover:text-[#1A1C1A]"
                          >
                            {copiedReflection ? (
                              <Check className="h-3 w-3 text-[#436654]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedReflection ? '已复制' : '复制'}
                          </button>
                        </div>
                        <p className="font-english text-[13.5px] leading-relaxed text-[#1A1C1A]">
                          {reflectionFeedback.polishedVersion}
                        </p>
                      </div>

                      <p className="leading-relaxed text-[#58413E]">
                        <span className="font-semibold text-[#872016]">表达小贴士：</span>
                        {reflectionFeedback.expressionTip}
                      </p>
                    </div>
                  )}
                </div>
              ) : quizLoading ? (
                <div className="flex items-center justify-center py-10 text-xs text-[#8B716D]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#872016]" />
                  正在生成理解与语境词测题...
                </div>
              ) : quizTab === 'reading' ? (
                <div className="space-y-5">
                  {quizList.map((q, qIdx) => {
                    const picked = selectedAnswers[q.id];
                    const isCorrect = picked === q.answerIndex;

                    return (
                      <div
                        key={q.id}
                        className="rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-4"
                      >
                        <div className="mb-1.5 text-[11px] font-medium text-[#872016]">
                          Q{qIdx + 1} · {q.type}
                        </div>
                        <p className="font-english mb-3 text-[15px] font-medium leading-relaxed text-[#1A1C1A]">
                          {q.question}
                        </p>

                        <div className="space-y-2">
                          {q.options.map((opt, oIdx) => {
                            const selected = picked === oIdx;
                            let optStyle =
                              'border-[#E3E2E0] bg-white text-[#1A1C1A] hover:border-[#8B716D]';
                            if (quizSubmitted) {
                              if (oIdx === q.answerIndex) {
                                optStyle =
                                  'border-[#436654] bg-[#C2E9D3]/40 text-[#1A1C1A] font-medium';
                              } else if (selected && oIdx !== q.answerIndex) {
                                optStyle = 'border-[#872016] bg-[#FCDBD6]/50 text-[#872016]';
                              } else {
                                optStyle = 'border-[#E3E2E0]/60 bg-white/60 text-[#8B716D]';
                              }
                            } else if (selected) {
                              optStyle =
                                'border-[#872016] bg-[#FCDBD6]/30 text-[#1A1C1A] font-medium';
                            }

                            return (
                              <button
                                key={oIdx}
                                type="button"
                                disabled={quizSubmitted}
                                onClick={() =>
                                  setSelectedAnswers((prev) => ({ ...prev, [q.id]: oIdx }))
                                }
                                className={`font-english flex w-full items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left text-[14px] transition ${optStyle}`}
                              >
                                <span>{opt}</span>
                                {quizSubmitted && oIdx === q.answerIndex && (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#436654]" />
                                )}
                                {quizSubmitted && selected && oIdx !== q.answerIndex && (
                                  <XCircle className="h-4 w-4 shrink-0 text-[#872016]" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {quizSubmitted && (
                          <div className="mt-3 space-y-2 rounded-lg border border-[#E3E2E0] bg-white p-3.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`font-semibold ${
                                  isCorrect ? 'text-[#436654]' : 'text-[#872016]'
                                }`}
                              >
                                {isCorrect ? '✓ 回答正确' : '× 选偏了一点，看看原文依据'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleLocateEvidence(q.evidenceSentenceId)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#F4F3F1] px-2.5 py-1 text-[11px] font-medium text-[#436654] transition hover:bg-[#C2E9D3]/40"
                              >
                                <MapPin className="h-3 w-3" />
                                高亮定位原文依据句
                              </button>
                            </div>
                            <p className="leading-relaxed text-[#58413E]">{q.explanation}</p>
                            {q.paraphrases.length > 0 && (
                              <div className="space-y-1 border-t border-[#E3E2E0]/70 pt-2">
                                <div className="text-[11px] font-medium text-[#8B716D]">
                                  同义替换对照：
                                </div>
                                {q.paraphrases.map((pair, pIdx) => (
                                  <div key={pIdx} className="text-[12px] text-[#58413E]">
                                    <span className="font-english text-[#1A1C1A]">
                                      {pair.original}
                                    </span>{' '}
                                    <span className="text-[#872016]">↔</span>{' '}
                                    <span className="font-english text-[#436654]">
                                      {pair.option}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {!quizSubmitted && quizList.length > 0 && (
                    <button
                      type="button"
                      disabled={Object.keys(selectedAnswers).length < quizList.length}
                      onClick={() => {
                        setQuizSubmitted(true);
                        if (quizList[0]?.evidenceSentenceId) {
                          setEvidenceSentenceId(quizList[0].evidenceSentenceId);
                        }
                        const correctCount = quizList.filter(
                          (q) => selectedAnswers[q.id] === q.answerIndex
                        ).length;
                        onRecordQuiz?.({
                          passageTitle: passage.title,
                          quizType: '阅读理解',
                          correctCount,
                          totalCount: quizList.length,
                          details: quizList.map((q) => {
                            const pickedIdx = selectedAnswers[q.id];
                            return {
                              question: q.question,
                              userAnswer:
                                pickedIdx !== undefined ? q.options[pickedIdx] || '未作答' : '未作答',
                              correctAnswer: q.options[q.answerIndex] || '',
                              isCorrect: pickedIdx === q.answerIndex,
                              explanation: q.explanation,
                            };
                          }),
                        });
                      }}
                      className="rounded-lg bg-[#872016] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
                    >
                      提交答案，查看原文定位与同义替换
                    </button>
                  )}
                </div>
              ) : (
                /* Tab 2: Banked-Cloze Vocabulary Test */
                <div className="space-y-4">
                  <p className="text-xs text-[#8B716D]">
                    点击候选词填入空格，强化高阶词在真实语境中的搭配与主动记忆：
                  </p>
                  {clozeList.map((item, idx) => {
                    const chosen = clozeAnswers[item.id];
                    const isRight = chosen?.toLowerCase() === item.targetWord.toLowerCase();
                    const saved = isSavedWord(item.targetWord);
                    const [beforeBlank, afterBlank] = item.sentenceWithBlank.split('_____');

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-4"
                      >
                        <div className="font-mono-num mb-2 flex items-center gap-2 text-[11px] text-[#436654]">
                          <span>词测 {idx + 1}</span>
                          <span>·</span>
                          <span>
                            {item.pos} · {formatExamLevel(item.cefr)}
                          </span>
                        </div>

                        <p className="font-english mb-3 text-[15.5px] leading-relaxed text-[#1A1C1A]">
                          {beforeBlank}
                          <span
                            className={`mx-1 inline-block min-w-[92px] border-b-[1.5px] px-2 py-0.5 text-center font-medium ${
                              clozeSubmitted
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
                          {item.options.map((opt) => {
                            const selected = chosen === opt;
                            const isAns = opt.toLowerCase() === item.targetWord.toLowerCase();
                            let pillStyle =
                              'border-[#E3E2E0] bg-white text-[#1A1C1A] hover:border-[#8B716D]';
                            if (clozeSubmitted) {
                              if (isAns) {
                                pillStyle =
                                  'border-[#436654] bg-[#C2E9D3]/45 text-[#1A1C1A] font-medium';
                              } else if (selected && !isAns) {
                                pillStyle =
                                  'border-[#872016] bg-[#FCDBD6]/50 text-[#872016] line-through';
                              } else {
                                pillStyle = 'border-[#E3E2E0]/60 bg-white/50 text-[#8B716D]';
                              }
                            } else if (selected) {
                              pillStyle = 'border-[#872016] bg-[#872016] text-white font-medium';
                            }

                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={clozeSubmitted}
                                onClick={() =>
                                  setClozeAnswers((prev) => ({ ...prev, [item.id]: opt }))
                                }
                                className={`font-english rounded-full border px-3.5 py-1 text-xs transition ${pillStyle}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>

                        {clozeSubmitted && (
                          <div className="mt-3 space-y-1.5 rounded-lg border border-[#E3E2E0] bg-white p-3 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`font-semibold ${
                                  isRight ? 'text-[#436654]' : 'text-[#872016]'
                                }`}
                              >
                                {isRight
                                  ? `✓ 填对了 · ${item.targetWord}（${item.meaning}）`
                                  : `× 正确答案：${item.targetWord}（${item.meaning}）`}
                              </span>
                              <div className="flex items-center gap-2">
                                {item.evidenceSentenceId || item.targetWord ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleLocateEvidence(
                                        item.evidenceSentenceId,
                                        item.targetWord
                                      )
                                    }
                                    className="text-[11px] text-[#8B716D] hover:text-[#1A1C1A] hover:underline"
                                  >
                                    定位原文
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() =>
                                    !saved &&
                                    onAddVocab({
                                      word: item.targetWord,
                                      phonetic: lookupCefrWord(item.targetWord)?.phonetic || '',
                                      pos: item.pos,
                                      cefr: item.cefr,
                                      meaning: item.meaning,
                                      contextSentence: item.sentenceWithBlank.replace(
                                        '_____',
                                        item.targetWord
                                      ),
                                      sourceLabel: `篇章伴读 · ${passage.title}`,
                                    })
                                  }
                                  className="text-[11px] font-medium text-[#872016] hover:underline"
                                >
                                  {saved ? '✓ 已在生词本' : '+ 加入生词本'}
                                </button>
                              </div>
                            </div>
                            <p className="text-[#58413E]">搭配线索：{item.clue}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {!clozeSubmitted && clozeList.length > 0 && (
                    <button
                      type="button"
                      disabled={Object.keys(clozeAnswers).length < clozeList.length}
                      onClick={() => {
                        setClozeSubmitted(true);
                        const correctCount = clozeList.filter(
                          (c) =>
                            clozeAnswers[c.id]?.toLowerCase() === c.targetWord.toLowerCase()
                        ).length;
                        onRecordQuiz?.({
                          passageTitle: passage.title,
                          quizType: '语境词测',
                          correctCount,
                          totalCount: clozeList.length,
                          details: clozeList.map((c) => {
                            const chosen = clozeAnswers[c.id] || '未填';
                            return {
                              question: c.sentenceWithBlank,
                              userAnswer: chosen,
                              correctAnswer: `${c.targetWord}（${c.meaning}）`,
                              isCorrect: chosen.toLowerCase() === c.targetWord.toLowerCase(),
                              explanation: c.clue,
                            };
                          }),
                        });
                      }}
                      className="rounded-lg bg-[#872016] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
                    >
                      核对词测答案与搭配线索
                    </button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Draggable Vertical Splitter Handle (Desktop Only) */}
        <div
          onMouseDown={handleStartDragRail}
          title="左右拖拽调节右侧词汇栏宽度"
          className="group hidden w-5 shrink-0 cursor-col-resize items-center justify-center self-stretch lg:flex"
        >
          <div
            className={`h-24 w-1 rounded-full transition ${
              isDraggingRail
                ? 'bg-[#872016]'
                : 'bg-[#E3E2E0] group-hover:bg-[#872016]/55'
            }`}
          />
        </div>

        {/* Right: Independent Scrollable Quiet Editorial Inspector Rail */}
        <aside
          style={{ ['--rail-w' as string]: `${rightRailWidth}px` }}
          className="w-full shrink-0 space-y-4 lg:h-full lg:w-[var(--rail-w)] lg:overflow-y-auto lg:pl-1"
        >
          {activeWord ? (
            <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
              <div className="mb-4 flex items-start justify-between gap-2 border-b border-[#E3E2E0] pb-3.5">
                <div>
                  <h3 className="font-english text-[22px] font-semibold text-[#1A1C1A]">
                    {activeWord.meta?.lemma || activeWord.surfaceWord}
                  </h3>
                  {activeWord.meta && (
                    <div className="font-mono-num mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      {activeWord.meta.phonetic && (
                        <span className="text-[#8B716D]">{activeWord.meta.phonetic}</span>
                      )}
                      <span className="text-[#436654]">
                        {activeWord.meta.pos} ·{' '}
                        {activeWord.meta.examTag || formatExamLevel(activeWord.meta.cefr)}
                      </span>
                      {!activeWord.meta.examTag &&
                        getExamTagForCefr(activeWord.meta.cefr, activeWord.meta.lemma) && (
                          <span className="text-[#872016]">
                            · {getExamTagForCefr(activeWord.meta.cefr, activeWord.meta.lemma)}
                          </span>
                        )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => speak(activeWord.meta?.lemma || activeWord.surfaceWord, 0.9)}
                    className="rounded-md p-1.5 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
                    title="朗读单词"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveWord(null)}
                    className="rounded-md p-1.5 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
                    title="关闭"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {activeWord.loading || !activeWord.meta ? (
                <div className="flex items-center justify-center py-10 text-xs text-[#8B716D]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#872016]" />
                  正在查询释义与例句...
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <div className="mb-1 text-xs text-[#8B716D]">释义</div>
                    <p className="text-[14px] leading-relaxed text-[#1A1C1A]">
                      {activeWord.meta.meaning}
                    </p>
                  </div>

                  {activeWord.meta.synonyms && activeWord.meta.synonyms.length > 0 && (
                    <div>
                      <div className="mb-1 text-xs text-[#8B716D]">同义替换</div>
                      <p className="font-english text-[13.5px] leading-relaxed text-[#436654]">
                        {activeWord.meta.synonyms.join(', ')}
                      </p>
                    </div>
                  )}

                  {activeWord.meta.collocations && activeWord.meta.collocations.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-xs text-[#8B716D]">常见搭配</div>
                      <ul className="space-y-1.5 text-[13px]">
                        {activeWord.meta.collocations.map((col, idx) => (
                          <li
                            key={idx}
                            className="flex items-baseline gap-1.5 rounded-md bg-[#FAF9F6] px-2.5 py-1.5"
                          >
                            <span className="text-[#872016]">•</span>
                            <span className="font-english font-medium text-[#1A1C1A]">
                              {col.en}
                            </span>
                            {col.zh && (
                              <span className="text-xs text-[#58413E]">（{col.zh}）</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeWord.meta.exampleEn ? (
                    <div>
                      <div className="mb-1.5 text-xs text-[#8B716D]">例句</div>
                      <div className="border-l-2 border-[#436654] pl-3.5">
                        <p className="font-english text-[14.5px] leading-relaxed text-[#1A1C1A]">
                          {highlightTargetInExample(
                            activeWord.meta.exampleEn,
                            activeWord.meta.lemma
                          )}
                        </p>
                        {activeWord.meta.exampleZh && (
                          <p className="mt-1 text-xs leading-relaxed text-[#58413E]">
                            {activeWord.meta.exampleZh}
                          </p>
                        )}
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(
                                `${activeWord.meta!.exampleEn}\n${activeWord.meta!.exampleZh}`
                              );
                              setCopiedExample(true);
                              setTimeout(() => setCopiedExample(false), 1500);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-[#8B716D] hover:text-[#1A1C1A]"
                          >
                            {copiedExample ? (
                              <Check className="h-3 w-3 text-[#436654]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedExample ? '已复制' : '复制例句'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={enrichingWord}
                      onClick={handleEnrichActiveWord}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#E3E2E0] bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#58413E] transition hover:border-[#872016]/40 hover:text-[#872016] disabled:opacity-60"
                    >
                      {enrichingWord ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#872016]" />
                          正在生成同义替换与例句...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5 text-[#872016]" />
                          AI 补充同义替换与通用例句
                        </>
                      )}
                    </button>
                  )}

                  <div className="flex flex-col gap-2 border-t border-[#E3E2E0] pt-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        !isSavedWord(activeWord.meta!.lemma) &&
                        onAddVocab({
                          word: activeWord.meta!.lemma,
                          phonetic: activeWord.meta!.phonetic,
                          pos: activeWord.meta!.pos,
                          cefr: activeWord.meta!.cefr,
                          meaning: activeWord.meta!.meaning,
                          contextSentence: activeWord.sentence.text,
                          sourceLabel: `篇章伴读 · ${passage.title}`,
                        })
                      }
                      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition ${
                        isSavedWord(activeWord.meta.lemma)
                          ? 'border border-[#436654]/30 bg-[#F4F3F1] text-[#436654]'
                          : 'bg-[#872016] text-white hover:bg-[#6E1810]'
                      }`}
                    >
                      {isSavedWord(activeWord.meta.lemma) ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          已在生词本
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="h-3.5 w-3.5" />
                          加入生词本
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectSentence(activeWord.sentence)}
                      className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[#E3E2E0] bg-white px-3 py-2 text-xs font-medium text-[#58413E] transition hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#872016]" />
                      拆解该词所在原句
                    </button>
                  </div>
                </div>
              )}
            </section>
          ) : selectedSentence ? (
            <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
              <div className="mb-3.5 flex items-center justify-between gap-2 border-b border-[#E3E2E0] pb-3">
                <button
                  type="button"
                  onClick={() => setSelectedSentence(null)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#58413E] hover:text-[#1A1C1A]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  返回高阶词
                </button>
                <div className="flex items-center gap-1.5">
                  {complexSentences.length > 0 && (
                    <span className="font-mono-num text-[11px] text-[#8B716D]">
                      核心句{' '}
                      {Math.max(
                        1,
                        complexSentences.findIndex((s) => s.id === selectedSentence.id) + 1
                      )}
                      /{complexSentences.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleStepComplex(-1)}
                    className="rounded border border-[#E3E2E0] p-1 text-[#58413E] hover:bg-[#F4F3F1]"
                    title="上一长难句"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepComplex(1)}
                    className="rounded border border-[#E3E2E0] p-1 text-[#58413E] hover:bg-[#F4F3F1]"
                    title="下一长难句"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {sentenceLoading || !currentAnalysis ? (
                <div className="space-y-4 py-4">
                  <div className="flex items-center gap-2 text-xs text-[#872016]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>极速拆解主干与意群中...</span>
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-[#EFEEEB]" />
                    <div className="h-3.5 w-full animate-pulse rounded bg-[#F4F3F1]" />
                    <div className="h-3.5 w-4/5 animate-pulse rounded bg-[#F4F3F1]" />
                  </div>
                  <div className="space-y-2 border-l-2 border-[#E3E2E0] pl-3">
                    <div className="h-3 w-1/4 animate-pulse rounded bg-[#EFEEEB]" />
                    <div className="h-4 w-5/6 animate-pulse rounded bg-[#F4F3F1]" />
                    <div className="h-3 w-2/3 animate-pulse rounded bg-[#F4F3F1]" />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <div className="mb-1 text-xs font-semibold text-[#1A1C1A]">中文释义</div>
                    <p className="text-[13px] leading-relaxed text-[#58413E]">
                      {currentAnalysis.translation.smooth}
                    </p>
                  </div>

                  <div>
                    <div className="mb-2.5 inline-flex rounded-lg bg-[#EFEEEB] p-0.5 text-[11px]">
                      {[
                        { id: 'trunk' as const, label: '只看主干' },
                        { id: 'modifiers' as const, label: '挂上修饰' },
                        { id: 'sense' as const, label: '中文意群' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setMiniTab(t.id)}
                          className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                            miniTab === t.id
                              ? 'bg-white text-[#1A1C1A]'
                              : 'text-[#58413E]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {miniTab === 'sense' ? (
                      <div className="divide-y divide-[#E3E2E0]/70">
                        {currentAnalysis.senseGroups.map((g, idx) => (
                          <div key={idx} className="py-2 text-xs">
                            <p className="font-english text-[#1A1C1A]">{g.en}</p>
                            <p className="mt-0.5 text-[#436654]">{g.zh}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-3.5">
                        {currentAnalysis.clauses
                          .filter((c) => miniTab === 'modifiers' || !c.parentNodeId)
                          .map((clause) => (
                            <div
                              key={clause.id}
                              className={`border-l-2 pl-3 ${
                                !clause.parentNodeId
                                  ? 'border-[#872016]'
                                  : 'border-[#004E5A]'
                              }`}
                            >
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                <span
                                  className={`font-medium ${
                                    !clause.parentNodeId
                                      ? 'text-[#872016]'
                                      : 'text-[#004E5A]'
                                  }`}
                                >
                                  {clause.type}
                                </span>
                                {clause.functionNote && (
                                  <span className="text-[#8B716D]">{clause.functionNote}</span>
                                )}
                              </div>

                              {/* Structured Tokens with Explicit Chinese Grammar Roles */}
                              <div className="flex flex-wrap items-start gap-x-2 gap-y-2">
                                {clause.tokens.map((tok, tIdx) => (
                                  <React.Fragment key={tok.id}>
                                    <div className="flex flex-col rounded-md bg-[#FAF9F6] px-2 py-1 ring-1 ring-[#E3E2E0]/70">
                                      <span className="font-english text-[13.5px] font-medium leading-snug text-[#1A1C1A]">
                                        {tok.text}
                                      </span>
                                      <span className="mt-0.5 text-[10.5px] text-[#8B716D]">
                                        {tok.role}
                                      </span>
                                    </div>
                                    {tIdx < clause.tokens.length - 1 && (
                                      <span className="mt-1.5 text-xs text-[#8B716D]/60">→</span>
                                    )}
                                  </React.Fragment>
                                ))}
                              </div>

                              {miniTab === 'modifiers' && clause.modifiers.length > 0 && (
                                <div className="mt-2.5 space-y-2 border-l-2 border-[#436654]/60 pl-2.5 text-[11.5px]">
                                  {clause.modifiers.map((m) => (
                                    <div key={m.id}>
                                      <div className="flex flex-wrap items-baseline gap-1.5">
                                        <span className="font-english font-medium text-[#1A1C1A]">
                                          {m.text}
                                        </span>
                                        <span className="text-[10.5px] text-[#436654]">
                                          {m.type}
                                        </span>
                                      </div>
                                      {m.plainTip && (
                                        <p className="mt-0.5 text-[11px] leading-relaxed text-[#58413E]">
                                          {m.plainTip}
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onJumpToSingleMode(currentAnalysis.sentence)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#872016]/30 bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#872016] transition hover:bg-[#FCDBD6]/35"
                  >
                    去「长难句精析」深度拆解与仿写 →
                  </button>
                </div>
              )}
            </section>
          ) : (
            /* Editorial Clean High-Level Vocabulary List (With Anti-Passive Mask Self-Test) */
            <section className="preserve-sans rounded-xl border border-[#E3E2E0] bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[#436654]" />
                  <h3 className="text-[14px] font-semibold text-[#1A1C1A]">
                    本篇高阶词 ({passageCefrWords.length})
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  {complexSentences.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const first = complexSentences[0];
                        handleSelectSentence(first);
                        const el = document.getElementById(`passage-sent-${first.id}`);
                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      className="rounded-md bg-[#FCDBD6]/55 px-2 py-1 text-[11px] font-medium text-[#872016] transition hover:bg-[#FCDBD6]"
                      title="浏览本篇已预拆解的 5 句典型长难句"
                    >
                      长难句 ({complexSentences.length})
                    </button>
                  )}
                  {passageCefrWords.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMaskVocabMeanings((v) => !v);
                        setRevealedWords({});
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                        maskVocabMeanings
                          ? 'bg-[#FCDBD6]/50 text-[#872016]'
                          : 'bg-[#F4F3F1] text-[#58413E] hover:text-[#1A1C1A]'
                      }`}
                      title="遮挡中文释义，先回忆再点击核对，防范被动浏览"
                    >
                      {maskVocabMeanings ? (
                        <>
                          <Eye className="h-3 w-3" />
                          显示释义
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3 w-3" />
                          遮挡自测
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {passageCefrWords.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#8B716D]">
                  当前筛选等级下暂无已收录高阶词，可点击文中任意单词查词。
                </p>
              ) : (
                <div className="divide-y divide-[#E3E2E0]/80 pr-1">
                  {passageCefrWords.map(({ meta, sentence }) => {
                    const saved = isSavedWord(meta.lemma);
                    const examTag = getExamTagForCefr(meta.cefr, meta.lemma);
                    const isMasked = maskVocabMeanings && !revealedWords[meta.lemma];
                    const cachedDetail = getCachedWordMeta(meta.lemma);
                    const synonyms = getSynonymsForWord(
                      meta.lemma,
                      meta.synonyms?.length ? meta.synonyms : cachedDetail?.synonyms
                    );
                    return (
                      <div
                        key={meta.lemma}
                        onClick={() =>
                          setActiveWord({
                            surfaceWord: meta.lemma,
                            meta: synonyms.length > 0 ? { ...meta, synonyms } : meta,
                            loading: false,
                            sentence,
                          })
                        }
                        className="cursor-pointer py-3.5 first:pt-1 transition hover:bg-[#FAF9F6]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            <span className="font-english text-[15.5px] font-semibold text-[#1A1C1A]">
                              {meta.lemma}
                            </span>
                            <span className="rounded bg-[#FEF3C7]/80 px-1.5 py-0.5 text-[10.5px] font-medium text-[#92400E]">
                              {formatExamLevel(meta.cefr)}
                              {examTag ? ` · ${examTag}` : ''}
                            </span>
                          </div>
                          <div
                            className="flex shrink-0 items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => speak(meta.lemma)}
                              className="rounded p-1 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                !saved &&
                                onAddVocab({
                                  word: meta.lemma,
                                  phonetic: meta.phonetic,
                                  pos: meta.pos,
                                  cefr: meta.cefr,
                                  meaning: meta.meaning,
                                  contextSentence: sentence.text,
                                  sourceLabel: `篇章伴读 · ${passage.title}`,
                                })
                              }
                              className={`rounded p-1 ${
                                saved
                                  ? 'text-[#436654]'
                                  : 'text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#872016]'
                              }`}
                              title={saved ? '已在生词本' : '加入生词本'}
                            >
                              {saved ? (
                                <Check className="h-3.5 w-3.5" />
                              ) : (
                                <BookmarkPlus className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                        {isMasked ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRevealedWords((prev) => ({ ...prev, [meta.lemma]: true }));
                            }}
                            className="mt-1.5 inline-flex items-center gap-1 rounded bg-[#F4F3F1] px-2 py-0.5 text-[11px] text-[#8B716D] transition hover:bg-[#EFEEEB] hover:text-[#872016]"
                          >
                            点击揭晓中文释义
                          </button>
                        ) : (
                          <>
                            <p className="mt-1 text-[12.5px] leading-relaxed text-[#58413E]">
                              {meta.pos && (
                                <span className="font-english mr-1 font-medium text-[#436654]">
                                  {meta.pos}
                                </span>
                              )}
                              {meta.meaning}
                            </p>
                            {synonyms.length > 0 && (
                              <div className="mt-2 rounded-r-lg border-l-[3px] border-[#0F766E] bg-[#E6F4F1]/60 px-2.5 py-1.5">
                                <div className="text-[10.5px] font-semibold text-[#0F766E]">
                                  高频同义替换
                                </div>
                                <p className="font-english mt-0.5 text-[12px] leading-snug text-[#1A1C1A]">
                                  {synonyms.join(', ')}
                                </p>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Integrated Quiet Tutor Entry */}
          <button
            type="button"
            onClick={handleOpenContextualTutor}
            className="flex w-full items-center justify-between rounded-xl border border-[#E3E2E0] bg-[#F4F3F1] px-4 py-3 text-xs font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-[#872016]" />
              {selectedSentence
                ? '对当前拆解句有疑问？向助教提问'
                : activeWord
                  ? `对「${activeWord.surfaceWord}」所在句有疑问？向助教提问`
                  : '对本篇文章或语法有疑问？向助教提问'}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#8B716D]" />
          </button>
        </aside>
      </div>
    </div>
  );
};
