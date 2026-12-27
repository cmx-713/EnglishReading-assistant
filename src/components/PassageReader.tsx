import React, { useMemo, useRef, useState } from 'react';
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
  Copy,
  FileUp,
  HelpCircle,
  ImagePlus,
  Loader2,
  MapPin,
  MessageSquareText,
  Sparkles,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import {
  ModelConfig,
  PassageAnalysis,
  PassageClozeQuestion,
  PassageParagraph,
  PassageQuizQuestion,
  PassageSentence,
  SavedVocabEntry,
  SentenceAnalysis,
} from '../types';
import {
  ATTITUDE_MARKERS,
  CEFR_ORDER,
  CEFR_UNDERLINE_STYLES,
  CefrWordMeta,
  getExamTagForCefr,
  LOGIC_MARKERS,
  lookupCefrWord,
  splitTextWithPhrases,
} from '../utils/cefr';
import { parseArticleFile } from '../utils/fileImporter';
import {
  analyzePassage,
  analyzeSentenceQuick,
  extractTextFromImage,
  generatePassageCloze,
  generatePassageQuiz,
  lookupWordDetail,
  translateParagraph,
} from '../services/analyzer';

interface Props {
  passage: PassageAnalysis;
  onChangePassage: (p: PassageAnalysis) => void;
  config: ModelConfig;
  vocabBook: SavedVocabEntry[];
  onAddVocab: (entry: Omit<SavedVocabEntry, 'id' | 'addedAt'>) => void;
  onJumpToSingleMode: (sentence: string, preloaded?: SentenceAnalysis) => void;
  onOpenTutor: () => void;
  onRecordSentence?: (analysis: SentenceAnalysis) => void;
  onRecordQuiz?: (item: {
    passageTitle: string;
    quizType: '阅读理解' | '语境词测';
    correctCount: number;
    totalCount: number;
  }) => void;
}

type CefrFilter = 'OFF' | 'B1' | 'B2' | 'C1' | 'C2';

interface ActiveWordState {
  surfaceWord: string;
  meta: CefrWordMeta | null;
  loading: boolean;
  sentence: PassageSentence;
}

export const PassageReader: React.FC<Props> = ({
  passage,
  onChangePassage,
  config,
  vocabBook,
  onAddVocab,
  onJumpToSingleMode,
  onOpenTutor,
  onRecordSentence,
  onRecordQuiz,
}) => {
  const [highlightTopic, setHighlightTopic] = useState(false);
  const [highlightComplex, setHighlightComplex] = useState(true);
  const [highlightLogicAttitude, setHighlightLogicAttitude] = useState(true);
  const [highlightPhrases, setHighlightPhrases] = useState(true);
  const cefrFilter: CefrFilter = 'B2';
  const [fontSize, setFontSize] = useState<'base' | 'lg'>('base');
  const [hoveredSentenceId, setHoveredSentenceId] = useState<string | null>(null);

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
  const [selectedSentence, setSelectedSentence] = useState<PassageSentence | null>(null);
  const [sentenceCache, setSentenceCache] = useState<Record<string, SentenceAnalysis>>({});
  const [sentenceLoading, setSentenceLoading] = useState(false);
  const [miniTab, setMiniTab] = useState<'trunk' | 'modifiers' | 'sense'>('modifiers');
  const [copiedExample, setCopiedExample] = useState(false);

  // Quiz & Cloze state
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizTab, setQuizTab] = useState<'reading' | 'cloze'>('reading');
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizList, setQuizList] = useState<PassageQuizQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [evidenceSentenceId, setEvidenceSentenceId] = useState<string | null>(null);

  const [clozeList, setClozeList] = useState<PassageClozeQuestion[]>([]);
  const [clozeAnswers, setClozeAnswers] = useState<Record<string, string>>({});
  const [clozeSubmitted, setClozeSubmitted] = useState(false);

  const allSentences = useMemo(
    () => passage.paragraphs.flatMap((p) => p.sentences),
    [passage]
  );
  const complexSentences = useMemo(
    () => allSentences.filter((s) => s.isComplex),
    [allSentences]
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

  const speak = (text: string, rate = 0.92) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = rate;
    window.speechSynthesis.speak(utter);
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

  const handleLocateEvidence = (sentenceId: string) => {
    setEvidenceSentenceId(sentenceId);
    const el = document.getElementById(`passage-sent-${sentenceId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleWordClick = async (word: string, sent: PassageSentence) => {
    setSelectedSentence(null);
    setCopiedExample(false);

    const localMeta = lookupCefrWord(word);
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

  const handleSelectSentence = async (sent: PassageSentence) => {
    setActiveWord(null);
    setSelectedSentence(sent);
    if (sentenceCache[sent.id]) return;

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
    if (!selectedSentence) {
      handleSelectSentence(complexSentences[0]);
      return;
    }
    const idx = complexSentences.findIndex((s) => s.id === selectedSentence.id);
    const nextIdx =
      idx === -1
        ? 0
        : (idx + dir + complexSentences.length) % complexSentences.length;
    handleSelectSentence(complexSentences[nextIdx]);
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
    const minOrder = CEFR_ORDER.B2;

    return parts.map((part, idx) => {
      if (!/^[A-Za-z]/.test(part)) {
        return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
      }

      const lower = part.toLowerCase();
      const isLogic = highlightLogicAttitude && LOGIC_MARKERS.has(lower);
      const attitudeTip = highlightLogicAttitude ? ATTITUDE_MARKERS[lower] : undefined;
      const meta = lookupCefrWord(part);
      const showCefr = meta && CEFR_ORDER[meta.cefr] >= minOrder;
      const isCurrentlySelectedWord =
        activeWord?.sentence.id === sent.id &&
        activeWord.surfaceWord.toLowerCase() === lower;

      let wordClass =
        'cursor-pointer rounded-[3px] px-0.5 transition-colors hover:bg-[#EFEEEB] ';
      if (isCurrentlySelectedWord) {
        wordClass += 'bg-[#FCDBD6]/85 font-medium text-[#872016]';
      } else if (isLogic) {
        wordClass += 'font-semibold text-[#872016]';
      } else if (attitudeTip) {
        wordClass += 'border-b border-dashed border-[#872016]/60 text-[#1A1C1A]';
      } else if (showCefr && meta) {
        wordClass += CEFR_UNDERLINE_STYLES[meta.cefr];
      }

      const tooltip = attitudeTip
        ? `态度信号词：${attitudeTip}${meta ? ` | ${meta.cefr} · ${meta.meaning}` : ''}`
        : isLogic
          ? '逻辑衔接词（重点关注句间转折/因果）'
          : showCefr && meta
            ? `${meta.cefr} · ${meta.meaning}`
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

  const renderSentenceTokens = (sent: PassageSentence) => {
    if (!highlightPhrases) {
      return renderPlainTextWords(sent.text, sent, sent.id);
    }

    const chunks = splitTextWithPhrases(sent.text);
    return chunks.map((chunk, cIdx) => {
      if (chunk.phraseMeta) {
        const meta = chunk.phraseMeta;
        const isSelectedPhrase =
          activeWord?.sentence.id === sent.id &&
          activeWord.meta?.lemma.toLowerCase() === meta.lemma.toLowerCase();

        return (
          <span
            key={`${sent.id}-phr-${cIdx}`}
            onClick={(e) => {
              e.stopPropagation();
              setSelectedSentence(null);
              setCopiedExample(false);
              setActiveWord({
                surfaceWord: chunk.text,
                meta,
                loading: false,
                sentence: sent,
              });
            }}
            className={`cursor-pointer rounded-[3px] px-0.5 transition-colors ${
              isSelectedPhrase
                ? 'bg-[#C2E9D3]/60 font-medium text-[#004E5A]'
                : 'underline decoration-wavy decoration-[#004E5A]/70 underline-offset-[4px] hover:bg-[#F4F3F1]'
            }`}
            title={`短语搭配 · ${meta.lemma}：${meta.meaning}（点击右侧查看例句）`}
          >
            {chunk.text}
          </span>
        );
      }

      return (
        <React.Fragment key={`${sent.id}-txt-${cIdx}`}>
          {renderPlainTextWords(chunk.text, sent, `${sent.id}-c${cIdx}`)}
        </React.Fragment>
      );
    });
  };

  const currentAnalysis = selectedSentence ? sentenceCache[selectedSentence.id] : null;

  return (
    <div className="space-y-5">
      {/* Editorial Top Toolbar (No Heavy Box Wrapper, Matching clause_2) */}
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
            导入文章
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
            粘贴文本
          </button>
          <span className="font-mono-num hidden text-[11px] text-[#8B716D] 2xl:inline">
            .txt · .md · .docx · .pdf · 图片
          </span>
        </div>

        {/* Reading Lens Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#EFEEEB] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setHighlightTopic((v) => !v)}
              className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                highlightTopic
                  ? 'bg-white text-[#1A1C1A] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                  : 'text-[#58413E] hover:text-[#1A1C1A]'
              }`}
            >
              中心句
            </button>
            <button
              type="button"
              onClick={() => setHighlightComplex((v) => !v)}
              className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                highlightComplex
                  ? 'bg-white text-[#1A1C1A] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                  : 'text-[#58413E] hover:text-[#1A1C1A]'
              }`}
            >
              长难句
            </button>
            <button
              type="button"
              onClick={() => setHighlightLogicAttitude((v) => !v)}
              className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                highlightLogicAttitude
                  ? 'bg-white text-[#1A1C1A] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                  : 'text-[#58413E] hover:text-[#1A1C1A]'
              }`}
            >
              逻辑与态度
            </button>
            <button
              type="button"
              onClick={() => setHighlightPhrases((v) => !v)}
              className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                highlightPhrases
                  ? 'bg-white text-[#004E5A] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                  : 'text-[#58413E] hover:text-[#1A1C1A]'
              }`}
              title="墨青色细波浪线标出常用英语短语与固定搭配，点击查整个短语"
            >
              短语搭配
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFontSize((f) => (f === 'base' ? 'lg' : 'base'))}
            className="rounded-lg border border-[#E3E2E0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#58413E] transition hover:bg-[#F4F3F1]"
            title="切换字号"
          >
            {fontSize === 'base' ? 'Aa+' : 'Aa-'}
          </button>
        </div>
      </div>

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

      {/* Main Split Reader Workspace */}
      <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[minmax(0,1.45fr)_340px]">
        {/* Left: Editorial Paper Sheet */}
        <div className="space-y-5">
          <article className="rounded-xl border border-[#E3E2E0] bg-white px-7 py-8 sm:px-9">
            <header className="mb-6 border-b border-[#E3E2E0]/80 pb-5">
              <h1 className="font-english text-[28px] font-semibold leading-[1.35] tracking-tight text-[#1A1C1A]">
                {passage.title}
              </h1>
              <p className="mt-2 text-xs text-[#8B716D]">
                点击单词右侧查词与例句 · 悬停句尾可拆解长难句或按需查看译文
              </p>
            </header>

            <div className="space-y-6">
              {passage.paragraphs.map((para) => {
                const isTransOpen = Boolean(openTranslations[para.index]);
                const transText = para.translationZh || translationCache[para.index];
                const isTranslating = translatingIdx === para.index;

                return (
                  <div key={para.index} className="group">
                    <p
                      className={`font-english text-[#1A1C1A] ${
                        fontSize === 'lg'
                          ? 'text-[19px] leading-[2.05]'
                          : 'text-[17px] leading-[1.95]'
                      }`}
                    >
                      {para.sentences.map((sent, sIdx) => {
                        const isSelected = selectedSentence?.id === sent.id;
                        const isEvidence = evidenceSentenceId === sent.id;
                        const isHovered = hoveredSentenceId === sent.id;
                        const isLastInPara = sIdx === para.sentences.length - 1;

                        let sentBg = '';
                        if (isEvidence) {
                          sentBg = 'bg-[#C2E9D3]/70';
                        } else if (isSelected) {
                          sentBg = 'bg-[#F4F3F1]';
                        } else if (highlightTopic && sent.isTopicSentence) {
                          sentBg = 'bg-[#FCDBD6]/40';
                        } else if (highlightComplex && sent.isComplex && isHovered) {
                          sentBg = 'bg-[#F4F3F1]';
                        }

                        return (
                          <span
                            key={sent.id}
                            id={`passage-sent-${sent.id}`}
                            onMouseEnter={() => setHoveredSentenceId(sent.id)}
                            onMouseLeave={() => setHoveredSentenceId(null)}
                            className={`mr-1.5 inline rounded-[4px] px-0.5 py-0.5 transition-colors ${sentBg}`}
                          >
                            {renderSentenceTokens(sent)}
                            {(isHovered || isSelected || (highlightComplex && sent.isComplex)) && (
                              <span className="ml-1 inline-flex items-center gap-1 font-sans text-[11px] align-baseline">
                                <button
                                  type="button"
                                  onClick={() => handleSelectSentence(sent)}
                                  className={`transition ${
                                    isSelected
                                      ? 'font-semibold text-[#872016]'
                                      : 'text-[#872016]/75 hover:text-[#872016] hover:underline'
                                  }`}
                                >
                                  拆解此句
                                </button>
                                {isLastInPara && (
                                  <>
                                    <span className="text-[#E3E2E0]">·</span>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleParagraphTranslation(para)}
                                      className={`transition ${
                                        isTransOpen
                                          ? 'font-semibold text-[#1A1C1A]'
                                          : 'text-[#8B716D] hover:text-[#1A1C1A]'
                                      }`}
                                    >
                                      {isTransOpen ? '收起译文' : '译'}
                                    </button>
                                  </>
                                )}
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </p>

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

            {/* Bottom Self-Check Strip */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E2E0] pt-5">
              <div className="text-[14px] font-semibold text-[#1A1C1A]">
                检验我读懂了吗？
              </div>
              <button
                type="button"
                onClick={handleOpenQuiz}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#EFEEEB]"
              >
                <HelpCircle className="h-3.5 w-3.5 text-[#872016]" />
                {quizOpen ? '收起自测' : '开始自测'}
              </button>
            </div>
          </article>

          {/* Expandable Quiz & Cloze Card */}
          {quizOpen && (
            <section className="rounded-xl border border-[#E3E2E0] bg-white p-6">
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

              {quizLoading ? (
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
                            {item.pos} · {item.cefr}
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
                                {item.evidenceSentenceId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleLocateEvidence(item.evidenceSentenceId!)
                                    }
                                    className="text-[11px] text-[#8B716D] hover:text-[#1A1C1A]"
                                  >
                                    定位原文
                                  </button>
                                )}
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

        {/* Right: Quiet Editorial Inspector Rail */}
        <aside className="space-y-4 lg:sticky lg:top-6">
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
                        {activeWord.meta.pos} · {activeWord.meta.cefr}
                      </span>
                      {getExamTagForCefr(activeWord.meta.cefr, activeWord.meta.lemma) && (
                        <span className="text-[#436654]">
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
                <div className="flex items-center gap-1">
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
                    去「单句精析」深度拆解与仿写 →
                  </button>
                </div>
              )}
            </section>
          ) : (
            /* Editorial Clean High-Level Vocabulary List (Matching clause_2) */
            <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
              <div className="mb-3 flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#436654]" />
                <h3 className="text-[14px] font-semibold text-[#1A1C1A]">
                  本篇高阶词 ({passageCefrWords.length})
                </h3>
              </div>

              {passageCefrWords.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#8B716D]">
                  当前筛选等级下暂无已收录高阶词，可点击文中任意单词查词。
                </p>
              ) : (
                <div className="max-h-[430px] divide-y divide-[#E3E2E0]/80 overflow-y-auto pr-1">
                  {passageCefrWords.map(({ meta, sentence }) => {
                    const saved = isSavedWord(meta.lemma);
                    const examTag = getExamTagForCefr(meta.cefr, meta.lemma);
                    return (
                      <div
                        key={meta.lemma}
                        onClick={() =>
                          setActiveWord({
                            surfaceWord: meta.lemma,
                            meta,
                            loading: false,
                            sentence,
                          })
                        }
                        className="cursor-pointer py-3 first:pt-1 transition hover:bg-[#FAF9F6]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            <span className="font-english text-[15px] font-semibold text-[#1A1C1A]">
                              {meta.lemma}
                            </span>
                            <span className="font-mono-num text-[11px] text-[#436654]">
                              {meta.cefr}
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
                        <p className="mt-0.5 truncate text-xs text-[#58413E]">
                          {meta.meaning}
                        </p>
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
            onClick={onOpenTutor}
            className="flex w-full items-center justify-between rounded-xl border border-[#E3E2E0] bg-[#F4F3F1] px-4 py-3 text-xs font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-[#872016]" />
              对文章或语法有疑问？向助教提问
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#8B716D]" />
          </button>
        </aside>
      </div>
    </div>
  );
};
