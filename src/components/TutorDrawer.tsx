import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Copy,
  Loader2,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Trash2,
  X,
} from 'lucide-react';
import { ChatMessage, ModelConfig, SentenceAnalysis } from '../types';
import { askTutor } from '../services/analyzer';

export interface TutorContextPayload {
  label: string;
  sentence: string;
  displayText?: string;
  summary?: string;
  quickQuestions?: string[];
}

interface Props {
  open: boolean;
  onClose: () => void;
  analysis: SentenceAnalysis;
  customContext?: TutorContextPayload | null;
  config: ModelConfig;
  messages: ChatMessage[];
  onAddMessage: (msg: ChatMessage) => void;
  onClearMessages: () => void;
}

const WIDTH_STORAGE_KEY = 'clause_tutor_width_v1';
const MIN_WIDTH = 340;
const MAX_WIDTH = 760;

/**
 * 渲染行内 Markdown：**加粗**、`行内代码`、*斜体*
 */
function renderInlineMarkdown(text: string): React.ReactNode[] {
  // Handle **bold**, `code`, and *italic* safely (including Chinese punctuation inside **...**)
  const tokenRegex = /(\*\*[\s\S]+?\*\*|`[^`]+`|\*[^*\n]+?\*)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2);
      return (
        <strong key={idx} className="font-semibold text-[#1A1C1A]">
          {inner}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const inner = part.slice(1, -1);
      return (
        <code
          key={idx}
          className="font-english mx-0.5 rounded bg-[#F4F3F1] px-1.5 py-0.5 text-[12.5px] font-medium text-[#872016]"
        >
          {inner}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      const inner = part.slice(1, -1);
      return (
        <em key={idx} className="font-english italic text-[#58413E]">
          {inner}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * 面向 Clause Editorial 风格的轻量 Markdown 块级渲染器
 */
const EditorialMarkdown: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      i++;
      continue;
    }

    // Headings (# / ## / ###)
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <h4
          key={`h-${i}`}
          className="mt-3 mb-1.5 text-[13.5px] font-semibold text-[#872016] first:mt-0"
        >
          {renderInlineMarkdown(headingMatch[2])}
        </h4>
      );
      i++;
      continue;
    }

    // Unordered list (- / * / •)
    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2 space-y-1.5 pl-1">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 text-[13.5px] leading-[1.7] text-[#1A1C1A]">
              <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#436654]" />
              <span className="flex-1">{renderInlineMarkdown(item)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. 2. 3.)
    if (/^\d+\.\s+/.test(line)) {
      const items: { num: string; text: string }[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const m = lines[i].trim().match(/^(\d+)\.\s+(.+)$/);
        if (m) items.push({ num: m[1], text: m[2] });
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-2 space-y-1.5 pl-0.5">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 text-[13.5px] leading-[1.7] text-[#1A1C1A]">
              <span className="font-mono-num mt-0.5 shrink-0 text-[11.5px] font-semibold text-[#872016]">
                {item.num}.
              </span>
              <span className="flex-1">{renderInlineMarkdown(item.text)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Blockquote (> ...)
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-2 rounded-r-lg border-l-2 border-[#436654] bg-[#F4F3F1] px-3 py-2 text-[13px] leading-relaxed text-[#58413E]"
        >
          {renderInlineMarkdown(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    // Regular paragraph (group consecutive plain lines until empty line or structural line)
    const paraLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s+|[-*•]\s+|\d+\.\s+|>)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    // Detect label-led paragraphs like "**结论：** ..." for subtle visual hierarchy
    const joined = paraLines.join('\n');
    const isSectionLead = /^\*\*(结论|大白话理由|核心原因|超短对比|对比示例|记忆口诀|小思考|提示)[：:]\s*\*\*/.test(
      joined
    );

    blocks.push(
      <p
        key={`p-${i}`}
        className={`text-[13.5px] leading-[1.78] whitespace-pre-line text-[#1A1C1A] ${
          isSectionLead ? 'mt-3 first:mt-0' : 'mt-2 first:mt-0'
        }`}
      >
        {renderInlineMarkdown(joined)}
      </p>
    );
  }

  return <div className="space-y-1">{blocks}</div>;
};

export const TutorDrawer: React.FC<Props> = ({
  open,
  onClose,
  analysis,
  customContext,
  config,
  messages,
  onAddMessage,
  onClearMessages,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [width, setWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(WIDTH_STORAGE_KEY));
      return saved >= MIN_WIDTH && saved <= MAX_WIDTH ? saved : 440;
    } catch {
      return 440;
    }
  });
  const [isDragging, setIsDragging] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    localStorage.setItem(WIDTH_STORAGE_KEY, String(width));
  }, [width]);

  useEffect(() => {
    if (!isDragging) return;
    const handleMouseMove = (e: MouseEvent) => {
      const maxAllowed = Math.min(MAX_WIDTH, window.innerWidth - 48);
      const nextWidth = Math.max(MIN_WIDTH, Math.min(maxAllowed, window.innerWidth - e.clientX));
      setWidth(nextWidth);
    };
    const handleMouseUp = () => setIsDragging(false);

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  if (!open) return null;

  const effectiveAnalysis: SentenceAnalysis = customContext
    ? {
        ...analysis,
        sentence: customContext.sentence,
        difficultyReason: customContext.summary || '当前阅读文章语境',
        translation: {
          smooth: customContext.summary || '',
          literal: '',
        },
        quickQuestions:
          customContext.quickQuestions && customContext.quickQuestions.length > 0
            ? customContext.quickQuestions
            : [
                '这句话的主干和修饰结构怎么划分？',
                '句中关键词在当前语境下怎么理解？',
                '如何把这段话翻译得更自然地道？',
              ],
      }
    : analysis;

  const contextLabel = customContext?.label || '当前讨论句';
  const contextDisplay = customContext?.displayText || effectiveAnalysis.sentence;

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;

    onAddMessage({
      id: `u-${Date.now()}`,
      role: 'user',
      content: q,
    });
    setInput('');
    setLoading(true);

    try {
      const reply = await askTutor(
        q,
        effectiveAnalysis,
        customContext?.label || '',
        messages.map((m) => ({ role: m.role, content: m.content })),
        config
      );
      onAddMessage({
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: reply,
      });
    } catch (err) {
      onAddMessage({
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: `请求失败：${err instanceof Error ? err.message : '请检查左下角模型配置'}`,
      });
    } finally {
      setLoading(false);
    }
  };

  const isWide = width >= 580;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex justify-end">
      <div
        style={{ width: `min(100vw, ${width}px)` }}
        className="pointer-events-auto relative flex h-full flex-col border-l border-[#E3E2E0] bg-white shadow-[-8px_0_28px_rgba(26,28,26,0.12)]"
      >
        {/* Left Edge Resize Handle */}
        <div
          onMouseDown={() => setIsDragging(true)}
          title="按住左右拖拽调整窗口宽度"
          className={`group absolute top-0 bottom-0 -left-1.5 z-10 w-3 cursor-col-resize items-center justify-center hidden sm:flex ${
            isDragging ? 'bg-[#872016]/15' : 'hover:bg-[#872016]/10'
          }`}
        >
          <div
            className={`h-10 w-1 rounded-full transition ${
              isDragging
                ? 'bg-[#872016]'
                : 'bg-[#DBDAD7] group-hover:bg-[#872016]/70'
            }`}
          />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E3E2E0] px-5 py-4">
          <div className="flex items-center gap-2 text-sm">
            <MessageSquareText className="h-4 w-4 text-[#872016]" />
            <span className="font-semibold text-[#1A1C1A]">问助教</span>
            <span className="text-xs text-[#8B716D]">· 可拖拽左边框调宽</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setWidth(isWide ? 440 : 640)}
              className="hidden rounded-md p-1.5 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#1A1C1A] sm:inline-flex"
              title={isWide ? '恢复标准宽度' : '展开宽屏阅读'}
            >
              {isWide ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearMessages}
                className="rounded-md p-1.5 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
                title="清空对话"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-[#8B716D] hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Context Banner */}
        <div className="border-b border-[#E3E2E0] bg-[#F4F3F1] px-5 py-3">
          <div className="mb-1 text-[11px] font-medium text-[#8B716D]">{contextLabel}</div>
          <p className="font-english line-clamp-3 text-xs leading-relaxed text-[#58413E]">
            “{contextDisplay}”
          </p>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {messages.length === 0 ? (
            <div className="space-y-3">
              <p className="text-xs text-[#8B716D]">
                对当前内容的语法、词义或翻译有疑问？可以点选下方高频问题，或直接提问：
              </p>
              <div className="flex flex-col gap-2">
                {effectiveAnalysis.quickQuestions.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendQuestion(q)}
                    className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-3.5 py-2.5 text-left text-xs text-[#1A1C1A] transition hover:border-[#8B716D] hover:bg-[#F4F3F1]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) =>
                msg.role === 'user' ? (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[88%] rounded-xl bg-[#F4F3F1] px-4 py-3 text-[13.5px] leading-relaxed text-[#1A1C1A]">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="border-l-2 border-[#872016] pl-4">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-[#872016]">助教解答</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(msg.content);
                          setCopiedId(msg.id);
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] text-[#8B716D] hover:text-[#1A1C1A]"
                      >
                        {copiedId === msg.id ? (
                          <Check className="h-3 w-3 text-[#436654]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        复制
                      </button>
                    </div>
                    <EditorialMarkdown content={msg.content} />
                  </div>
                )
              )}

              {!loading && (
                <div className="border-t border-[#E3E2E0]/80 pt-3">
                  <div className="mb-2 text-[11px] text-[#8B716D]">继续追问</div>
                  <div className="flex flex-wrap gap-1.5">
                    {effectiveAnalysis.quickQuestions.slice(0, 2).map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => sendQuestion(q)}
                        className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] px-2.5 py-1.5 text-left text-[11.5px] text-[#58413E] transition hover:bg-[#F4F3F1] hover:text-[#1A1C1A]"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#8B716D]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#872016]" />
              助教正在组织通俗解答...
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Bottom Input Box */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="border-t border-[#E3E2E0] bg-[#FAF9F6] p-4"
        >
          <div className="rounded-xl border border-[#E3E2E0] bg-white p-3 focus-within:border-[#872016]">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendQuestion(input);
                }
              }}
              rows={2}
              placeholder="输入你的语法、词汇或翻译疑问..."
              className="w-full resize-none text-xs leading-relaxed text-[#1A1C1A] outline-none placeholder:text-[#8B716D]/70"
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="font-mono-num text-[11px] text-[#8B716D]">Enter 发送</span>
              <button
                type="submit"
                disabled={!input.trim() || loading}
                className="inline-flex items-center gap-1 rounded-lg bg-[#872016] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#6E1810] disabled:opacity-50"
              >
                发送
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
