import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Loader2,
  MessageSquareText,
  PenLine,
  Send,
  Volume2,
} from 'lucide-react';
import {
  CefrLevel,
  ImitationFeedback,
  ModelConfig,
  SavedVocabEntry,
  SentenceAnalysis,
} from '../types';
import { evaluateImitation } from '../services/analyzer';

interface Props {
  analysis: SentenceAnalysis;
  config: ModelConfig;
  vocabBook: SavedVocabEntry[];
  onAddVocab: (entry: Omit<SavedVocabEntry, 'id' | 'addedAt'>) => void;
  onOpenTutor: () => void;
  onRecordImitation?: (item: {
    sourceSentence: string;
    pattern: string;
    studentSentence: string;
    polishedVersion: string;
    score: number;
  }) => void;
}

export const RightPanel: React.FC<Props> = ({
  analysis,
  config,
  vocabBook,
  onAddVocab,
  onOpenTutor,
  onRecordImitation,
}) => {
  const [showTransSteps, setShowTransSteps] = useState(false);
  const [bottomTab, setBottomTab] = useState<'vocab' | 'rewrite'>('vocab');
  const [rewriteSubTab, setRewriteSubTab] = useState<'simplified' | 'template'>('simplified');

  const [practiceOpen, setPracticeOpen] = useState(false);
  const [showWordBank, setShowWordBank] = useState(false);
  const [imitationInput, setImitationInput] = useState('');
  const [imitationLoading, setImitationLoading] = useState(false);
  const [feedback, setFeedback] = useState<ImitationFeedback | null>(null);

  useEffect(() => {
    setShowTransSteps(false);
    setPracticeOpen(false);
    setShowWordBank(false);
    setImitationInput('');
    setFeedback(null);
  }, [analysis.sentence]);

  const speakWord = (word: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = 'en-US';
    utter.rate = 0.9;
    window.speechSynthesis.speak(utter);
  };

  const isInVocabBook = (word: string) =>
    vocabBook.some((v) => v.word.toLowerCase() === word.toLowerCase());

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imitationInput.trim() || imitationLoading) return;
    setImitationLoading(true);
    try {
      const res = await evaluateImitation(imitationInput.trim(), analysis, config);
      setFeedback(res);
      if (res.score > 0 && onRecordImitation) {
        onRecordImitation({
          sourceSentence: analysis.sentence,
          pattern: analysis.rewrites.template.pattern,
          studentSentence: imitationInput.trim(),
          polishedVersion: res.polishedVersion,
          score: res.score,
        });
      }
    } catch (err) {
      setFeedback({
        score: 0,
        structureMatched: false,
        praise: '批改请求暂时未连通',
        issues: [
          {
            original: '连接异常',
            suggestion: err instanceof Error ? err.message : '请检查左下角模型配置',
            reason: '网络或 API Key 配置问题',
          },
        ],
        polishedVersion: imitationInput,
        encouragement: '检查配置后可以随时再试一次。',
      });
    } finally {
      setImitationLoading(false);
    }
  };

  const hasSteps =
    (analysis.translation.steps && analysis.translation.steps.length > 0) ||
    Boolean(analysis.translation.literal);

  return (
    <div className="space-y-4">
      {/* 1. Translation Paper Card */}
      <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-semibold text-[#1A1C1A]">中文释义</h3>
          {hasSteps && (
            <button
              type="button"
              onClick={() => setShowTransSteps((v) => !v)}
              className="inline-flex items-center gap-0.5 text-xs text-[#8B716D] transition hover:text-[#1A1C1A]"
            >
              {showTransSteps ? '收起拆分' : '语序拆分'}
              {showTransSteps ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>

        <p className="text-[14px] leading-[1.75] text-[#1A1C1A]">
          {analysis.translation.smooth}
        </p>

        {showTransSteps && hasSteps && (
          <div className="mt-3 space-y-1.5 rounded-lg bg-[#F4F3F1] p-3 text-xs leading-relaxed text-[#58413E]">
            {analysis.translation.literal && (
              <div>
                <span className="font-medium text-[#1A1C1A]">顺译直译：</span>
                {analysis.translation.literal}
              </div>
            )}
            {analysis.translation.steps && analysis.translation.steps.length > 0 && (
              <ol className="list-decimal space-y-1 pl-4">
                {analysis.translation.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>

      {/* 2. Underline Tabbed Card: Key Vocabulary | Rewrite & Imitation */}
      <section className="rounded-xl border border-[#E3E2E0] bg-white p-5">
        <div className="mb-3 flex items-center gap-5 border-b border-[#E3E2E0]">
          <button
            type="button"
            onClick={() => setBottomTab('vocab')}
            className={`relative pb-2.5 text-[13.5px] font-medium transition ${
              bottomTab === 'vocab'
                ? 'text-[#872016]'
                : 'text-[#8B716D] hover:text-[#1A1C1A]'
            }`}
          >
            重点词汇 ({analysis.vocabulary.length})
            {bottomTab === 'vocab' && (
              <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#872016]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setBottomTab('rewrite')}
            className={`relative pb-2.5 text-[13.5px] font-medium transition ${
              bottomTab === 'rewrite'
                ? 'text-[#872016]'
                : 'text-[#8B716D] hover:text-[#1A1C1A]'
            }`}
          >
            改写与仿写
            {bottomTab === 'rewrite' && (
              <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#872016]" />
            )}
          </button>
        </div>

        {bottomTab === 'vocab' ? (
          <div className="divide-y divide-[#E3E2E0]/80">
            {analysis.vocabulary.map((item, idx) => {
              const saved = isInVocabBook(item.word);
              const cefr: CefrLevel = item.cefr || 'B2';
              return (
                <div key={`${item.word}-${idx}`} className="py-3 first:pt-1 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-english text-[15.5px] font-semibold text-[#1A1C1A]">
                        {item.word}
                      </span>
                      <span className="font-mono-num text-[11.5px] text-[#436654]">
                        {item.pos} · {cefr}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => speakWord(item.word)}
                        className="rounded-md p-1.5 text-[#8B716D] transition hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
                        title="朗读"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          !saved &&
                          onAddVocab({
                            word: item.word,
                            phonetic: item.phonetic,
                            pos: item.pos,
                            cefr,
                            meaning: item.contextMeaning,
                            contextSentence: analysis.sentence,
                            sourceLabel: '单句精析',
                          })
                        }
                        className={`rounded-md p-1.5 transition ${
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
                  <p className="mt-1 text-[13px] text-[#58413E]">{item.contextMeaning}</p>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3.5 pt-1">
            <div className="inline-flex rounded-lg bg-[#EFEEEB] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setRewriteSubTab('simplified')}
                className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                  rewriteSubTab === 'simplified'
                    ? 'bg-white text-[#1A1C1A]'
                    : 'text-[#58413E]'
                }`}
              >
                通俗拆句
              </button>
              <button
                type="button"
                onClick={() => setRewriteSubTab('template')}
                className={`rounded-[6px] px-2.5 py-1 font-medium transition ${
                  rewriteSubTab === 'template'
                    ? 'bg-white text-[#1A1C1A]'
                    : 'text-[#58413E]'
                }`}
              >
                句型仿写
              </button>
            </div>

            {rewriteSubTab === 'simplified' ? (
              <div>
                <div className="space-y-2 rounded-lg bg-[#F4F3F1] p-3.5">
                  {analysis.rewrites.simplified.sentences.map((s, idx) => (
                    <p
                      key={idx}
                      className="font-english text-[14.5px] leading-relaxed text-[#1A1C1A]"
                    >
                      {s}
                    </p>
                  ))}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#8B716D]">
                  {analysis.rewrites.simplified.explanation}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="border-l-2 border-[#872016] pl-3">
                  <p className="text-xs font-medium text-[#1A1C1A]">
                    {analysis.rewrites.template.pattern}
                  </p>
                  <p className="font-english mt-0.5 text-xs text-[#872016]">
                    {analysis.rewrites.template.formula}
                  </p>
                </div>

                <div className="rounded-lg bg-[#F4F3F1] p-3.5">
                  <p className="font-english text-[14px] leading-relaxed text-[#1A1C1A]">
                    {analysis.rewrites.template.exampleEn}
                  </p>
                  <p className="mt-1 text-xs text-[#58413E]">
                    {analysis.rewrites.template.exampleZh}
                  </p>
                </div>

                {!practiceOpen ? (
                  <button
                    type="button"
                    onClick={() => setPracticeOpen(true)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#872016]/30 bg-[#FAF9F6] px-3.5 py-2 text-xs font-medium text-[#872016] transition hover:bg-[#FCDBD6]/35"
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    用这个骨架仿写一句
                  </button>
                ) : (
                  <div className="space-y-2.5 rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#1A1C1A]">仿写练习</span>
                      <div className="flex items-center gap-2.5">
                        {analysis.rewrites.template.wordBank &&
                          analysis.rewrites.template.wordBank.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowWordBank((v) => !v)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#436654] hover:underline"
                            >
                              <Lightbulb className="h-3 w-3" />
                              {showWordBank ? '收起提示' : '词汇提示'}
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => setPracticeOpen(false)}
                          className="text-[11px] text-[#8B716D] hover:text-[#1A1C1A]"
                        >
                          收起
                        </button>
                      </div>
                    </div>

                    {showWordBank && analysis.rewrites.template.wordBank && (
                      <div className="space-y-1 rounded-md bg-[#F4F3F1] p-2.5 text-[11px] text-[#58413E]">
                        {analysis.rewrites.template.wordBank.map((hint, idx) => (
                          <div key={idx}>• {hint}</div>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleEvaluate} className="space-y-2">
                      <textarea
                        value={imitationInput}
                        onChange={(e) => setImitationInput(e.target.value)}
                        rows={2}
                        placeholder={
                          analysis.rewrites.template.practicePrompt ||
                          '套用上方骨架写一句英文，提交后获取即时点评与润色...'
                        }
                        className="font-english w-full rounded-lg border border-[#E3E2E0] bg-white px-3 py-2 text-[14px] leading-relaxed text-[#1A1C1A] outline-none focus:border-[#872016]"
                      />
                      <button
                        type="submit"
                        disabled={!imitationInput.trim() || imitationLoading}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#872016] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
                      >
                        {imitationLoading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            正在批改润色...
                          </>
                        ) : (
                          <>
                            <Send className="h-3.5 w-3.5" />
                            提交仿写，获取点评
                          </>
                        )}
                      </button>
                    </form>

                    {feedback && (
                      <div className="space-y-2 rounded-lg border border-[#E3E2E0] bg-white p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#436654]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            仿写反馈
                          </span>
                          {feedback.score > 0 && (
                            <span className="font-mono-num font-semibold text-[#872016]">
                              {feedback.score} 分
                            </span>
                          )}
                        </div>
                        <p className="text-[#58413E]">{feedback.praise}</p>
                        {feedback.issues.length > 0 && (
                          <div className="space-y-1 rounded-md bg-[#FCDBD6]/35 p-2 text-[#58413E]">
                            {feedback.issues.map((issue, i) => (
                              <div key={i}>
                                <span className="font-medium text-[#872016]">建议：</span>
                                {issue.suggestion}（{issue.reason}）
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="rounded-md bg-[#F4F3F1] p-2">
                          <span className="font-medium text-[#436654]">润色参考：</span>
                          <p className="font-english mt-0.5 text-[13.5px] text-[#1A1C1A]">
                            {feedback.polishedVersion}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Integrated Quiet Tutor Trigger (Replaces Floating Bright-Blue Button) */}
      <button
        type="button"
        onClick={onOpenTutor}
        className="flex w-full items-center justify-between rounded-xl border border-[#E3E2E0] bg-[#F4F3F1] px-4 py-3 text-xs font-medium text-[#58413E] transition hover:bg-[#EFEEEB] hover:text-[#1A1C1A]"
      >
        <span className="inline-flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-[#872016]" />
          对这句的语法或翻译有疑问？向助教提问
        </span>
        <ArrowRight className="h-3.5 w-3.5 text-[#8B716D]" />
      </button>
    </div>
  );
};
