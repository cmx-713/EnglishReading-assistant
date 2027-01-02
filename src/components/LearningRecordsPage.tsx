import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileDown,
  FileUp,
  KeyRound,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  DifficultyVariant,
  LearningRecords,
  SavedVocabEntry,
  SentenceAnalysis,
} from '../types';

function encodeSyncCode(payload: unknown): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return `CM2:${btoa(binary)}`;
}

function decodeSyncCode(code: string): {
  records?: LearningRecords;
  vocabBook?: SavedVocabEntry[];
} {
  const cleaned = code.trim();
  const base64 = cleaned.startsWith('CM2:') ? cleaned.slice(4) : cleaned;
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json);
  if (!parsed || (!parsed.records && !parsed.vocabBook)) {
    throw new Error('同步码格式无效，请确认已完整复制 CM2: 开头的字符');
  }
  return parsed;
}

interface Props {
  records: LearningRecords;
  vocabBook: SavedVocabEntry[];
  availablePassageTitles?: string[];
  onOpenPassageByTitle?: (title: string, variant?: DifficultyVariant) => void;
  onJumpToVocab?: () => void;
  onJumpToSentence: (sentence: string, preloaded?: SentenceAnalysis) => void;
  onImportBackup: (data: { records?: LearningRecords; vocabBook?: SavedVocabEntry[] }) => void;
  onClearRecords: () => void;
}

export const LearningRecordsPage: React.FC<Props> = ({
  records,
  vocabBook,
  availablePassageTitles = [],
  onOpenPassageByTitle,
  onJumpToVocab,
  onJumpToSentence,
  onImportBackup,
  onClearRecords,
}) => {
  const [activeTab, setActiveTab] = useState<'sentences' | 'reflections' | 'imitations' | 'quizzes'>(
    'sentences'
  );
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [importTip, setImportTip] = useState<string | null>(null);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncCodeInput, setSyncCodeInput] = useState('');
  const [copiedSync, setCopiedSync] = useState(false);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const detailsSectionRef = useRef<HTMLElement | null>(null);

  const reflections = records.reflections || [];

  const availableTitleSet = useMemo(
    () => new Set(availablePassageTitles.map((t) => t.trim().toLowerCase())),
    [availablePassageTitles]
  );

  const canOpenPassage = (title: string) =>
    Boolean(onOpenPassageByTitle && availableTitleSet.has(title.trim().toLowerCase()));

  const toggleExpand = (id: string) =>
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const jumpToTab = (nextTab: 'sentences' | 'reflections' | 'imitations' | 'quizzes') => {
    setActiveTab(nextTab);
    detailsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const avgImitationScore =
    records.imitations.length > 0
      ? Math.round(
          records.imitations.reduce((acc, cur) => acc + cur.score, 0) /
            records.imitations.length
        )
      : null;

  const totalQuizQ = records.quizzes.reduce((a, b) => a + b.totalCount, 0);
  const totalQuizRight = records.quizzes.reduce((a, b) => a + b.correctCount, 0);
  const quizAccuracy =
    totalQuizQ > 0 ? Math.round((totalQuizRight / totalQuizQ) * 100) : null;

  const diffLogs = records.difficultyLogs || [];
  const cet4Count = diffLogs.filter((d) => d.variant === 'b1').length;
  const cet6Count = diffLogs.filter((d) => d.variant === 'b2').length;
  const origCount = diffLogs.filter((d) => d.variant === 'original').length;
  const diffTotal = cet4Count + cet6Count + origCount;
  const cet4Pct = diffTotal > 0 ? Math.round((cet4Count / diffTotal) * 100) : 0;
  const cet6Pct = diffTotal > 0 ? Math.round((cet6Count / diffTotal) * 100) : 0;
  const origPct = diffTotal > 0 ? Math.max(0, 100 - cet4Pct - cet6Pct) : 0;

  const handleExportReport = () => {
    const today = new Date().toLocaleDateString('zh-CN');
    const lines: string[] = [
      `# 智读 · 个人学习报告`,
      `> 导出日期：${today}`,
      ``,
      `## 一、学习统计概览`,
      `- 精析长难句：**${records.sentences.length}** 句`,
      `- 收藏高阶生词：**${vocabBook.length}** 词`,
      `- 完成读后微思辨：**${reflections.length}** 篇`,
      `- 完成句型仿写：**${records.imitations.length}** 句${avgImitationScore !== null ? `（平均分 ${avgImitationScore}）` : ''}`,
      `- 完成篇章自测：**${records.quizzes.length}** 次${quizAccuracy !== null ? `（总正确率 ${quizAccuracy}%）` : ''}`,
      ...(diffTotal > 0
        ? [
            `- 阶梯阅读轨迹：四级 **${cet4Count}** 次（${cet4Pct}%） · 六级 **${cet6Count}** 次（${cet6Pct}%） · 原版 **${origCount}** 次（${origPct}%）`,
          ]
        : []),
      ``,
    ];

    if (records.sentences.length > 0) {
      lines.push(`## 二、精析长难句记录`);
      records.sentences.forEach((s, i) => {
        lines.push(`${i + 1}. **${s.sentence}**`);
        lines.push(`   - 译文：${s.translation}`);
        lines.push(`   - 记录时间：${s.analyzedAt}`);
      });
      lines.push(``);
    }

    if (records.imitations.length > 0) {
      lines.push(`## 三、句型仿写成果`);
      records.imitations.forEach((im, i) => {
        lines.push(`${i + 1}. **句型骨架**：${im.pattern}（得分：${im.score}）`);
        lines.push(`   - 我的仿写：${im.studentSentence}`);
        lines.push(`   - 润色参考：${im.polishedVersion}`);
      });
      lines.push(``);
    }

    if (vocabBook.length > 0) {
      lines.push(`## 四、生词本汇总`);
      vocabBook.forEach((v, i) => {
        lines.push(`${i + 1}. **${v.word}** [${v.cefr}] (${v.pos}) — ${v.meaning}`);
      });
      lines.push(``);
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clause-learning-report-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      records,
      vocabBook,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clause-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed.records && !parsed.vocabBook) {
        throw new Error('不是有效的 Clause 备份文件');
      }
      onImportBackup({ records: parsed.records, vocabBook: parsed.vocabBook });
      setImportTip('✓ 已成功恢复学习记录与生词本');
      setTimeout(() => setImportTip(null), 3000);
    } catch (err) {
      setImportTip(err instanceof Error ? err.message : '导入备份失败');
    }
  };

  return (
    <div className="space-y-6">
      {/* Editorial Top Header (Matching clause_6) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E3E2E0] pb-4">
        <div>
          <h1 className="text-[18px] font-semibold text-[#1A1C1A]">学习记录</h1>
          <p className="mt-0.5 text-xs text-[#8B716D]">
            自动保存在当前浏览器本地，免登录即用；支持一键导出学习报告或跨设备备份恢复
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#6E1810]"
          >
            <FileDown className="h-3.5 w-3.5" />
            导出学习报告 (.md)
          </button>

          <button
            type="button"
            onClick={() => setSyncOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
              syncOpen
                ? 'border-[#872016] bg-[#FCDBD6]/40 text-[#872016]'
                : 'border-[#E3E2E0] bg-white text-[#1A1C1A] hover:bg-[#F4F3F1]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5 text-[#872016]" />
            跨设备同步码
          </button>

          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-white px-3 py-2 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#F4F3F1]"
          >
            <Download className="h-3.5 w-3.5 text-[#58413E]" />
            备份数据
          </button>

          <input
            ref={backupInputRef}
            type="file"
            accept=".json"
            onChange={handleRestoreBackup}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E2E0] bg-white px-3 py-2 text-xs font-medium text-[#1A1C1A] transition hover:bg-[#F4F3F1]"
          >
            <FileUp className="h-3.5 w-3.5 text-[#58413E]" />
            恢复备份
          </button>
        </div>
      </div>

      {syncOpen && (
        <section className="rounded-xl border border-[#872016]/30 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#1A1C1A]">
                免登录跨设备同步码（Base64 离线编码）
              </h2>
              <p className="mt-0.5 text-xs text-[#8B716D]">
                无需注册账号：复制当前设备生成的同步码（CM2:...），在手机或另一台电脑粘贴即可瞬间恢复全部生词本与学习记录。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSyncOpen(false)}
              className="rounded p-1 text-[#8B716D] hover:bg-[#F4F3F1]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5">
              <div className="mb-2 text-xs font-semibold text-[#1A1C1A]">1. 导出本机同步码</div>
              <p className="mb-3 text-[11.5px] text-[#58413E]">
                包含 {records.sentences.length} 条拆句、{records.imitations.length} 条仿写、
                {records.quizzes.length} 次自测与 {vocabBook.length} 个生词。
              </p>
              <button
                type="button"
                onClick={async () => {
                  const code = encodeSyncCode({ v: 2, records, vocabBook });
                  await navigator.clipboard.writeText(code);
                  setCopiedSync(true);
                  setTimeout(() => setCopiedSync(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#872016] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#6E1810]"
              >
                {copiedSync ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedSync ? '已复制同步码到剪贴板' : '生成并复制同步码'}
              </button>
            </div>

            <div className="rounded-lg border border-[#E3E2E0] bg-[#FAF9F6] p-3.5">
              <div className="mb-2 text-xs font-semibold text-[#1A1C1A]">2. 粘贴同步码恢复</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={syncCodeInput}
                  onChange={(e) => setSyncCodeInput(e.target.value)}
                  placeholder="粘贴 CM2:... 同步码"
                  className="flex-1 rounded-lg border border-[#E3E2E0] bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-[#872016]"
                />
                <button
                  type="button"
                  disabled={!syncCodeInput.trim()}
                  onClick={() => {
                    try {
                      const decoded = decodeSyncCode(syncCodeInput);
                      onImportBackup(decoded);
                      setSyncCodeInput('');
                      setSyncOpen(false);
                      setImportTip('✓ 已通过同步码成功恢复学习记录与生词本');
                      setTimeout(() => setImportTip(null), 3000);
                    } catch (err) {
                      setImportTip(err instanceof Error ? err.message : '同步码解析失败');
                    }
                  }}
                  className="rounded-lg bg-[#436654] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#355243] disabled:opacity-50"
                >
                  导入恢复
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {importTip && (
        <div className="rounded-lg border border-[#436654]/30 bg-[#C2E9D3]/35 px-4 py-2.5 text-xs font-medium text-[#436654]">
          {importTip}
        </div>
      )}

      {/* Unified 4-Column Interactive Metric Strip */}
      <section className="grid grid-cols-2 divide-y divide-[#E3E2E0] rounded-xl border border-[#E3E2E0] bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <button
          type="button"
          onClick={() => jumpToTab('sentences')}
          className="px-6 py-5 text-left transition hover:bg-[#FAF9F6]"
        >
          <div className="flex items-center justify-between text-xs text-[#8B716D]">
            <span>精析长难句</span>
            <span className="text-[11px] text-[#872016]">查看详情 →</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-english text-[30px] font-semibold leading-none text-[#1A1C1A]">
              {records.sentences.length}
            </span>
            <span className="text-xs text-[#8B716D]">句</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onJumpToVocab?.()}
          className="px-6 py-5 text-left transition hover:bg-[#FAF9F6]"
        >
          <div className="flex items-center justify-between text-xs text-[#8B716D]">
            <span>收藏高阶词</span>
            <span className="text-[11px] text-[#436654]">打开生词本 →</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-english text-[30px] font-semibold leading-none text-[#436654]">
              {vocabBook.length}
            </span>
            <span className="text-xs text-[#8B716D]">词</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            jumpToTab(reflections.length >= records.imitations.length && reflections.length > 0 ? 'reflections' : 'imitations')
          }
          className="px-6 py-5 text-left transition hover:bg-[#FAF9F6]"
        >
          <div className="flex items-center justify-between text-xs text-[#8B716D]">
            <span>微思辨与仿写</span>
            <span className="text-[11px] text-[#872016]">查看详情 →</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-english text-[30px] font-semibold leading-none text-[#1A1C1A]">
              {reflections.length + records.imitations.length}
            </span>
            <span className="text-xs text-[#8B716D]">
              思辨 {reflections.length} · 仿写 {records.imitations.length}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToTab('quizzes')}
          className="px-6 py-5 text-left transition hover:bg-[#FAF9F6]"
        >
          <div className="flex items-center justify-between text-xs text-[#8B716D]">
            <span>篇章自测正确率</span>
            <span className="text-[11px] text-[#872016]">查看详情 →</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-english text-[30px] font-semibold leading-none text-[#872016]">
              {quizAccuracy !== null ? `${quizAccuracy}%` : '—'}
            </span>
            <span className="text-xs text-[#8B716D]">共 {records.quizzes.length} 次</span>
          </div>
        </button>
      </section>

      {/* Adaptive Difficulty Climbing Trajectory */}
      <section className="rounded-xl border border-[#E3E2E0] bg-white px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#1A1C1A]">阶梯阅读爬坡轨迹</h2>
          <span className="font-mono-num text-xs text-[#8B716D]">
            共记录 {diffTotal} 次篇章阅读 / 难度切换
          </span>
        </div>

        {diffTotal === 0 ? (
          <p className="mt-3 text-xs text-[#8B716D]">
            暂无难度切换记录；进入「阅读工作台」阅读或切换「四级 / 六级 / 原版」后将自动留痕。
          </p>
        ) : (
          <div className="mt-3.5 space-y-3">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#EFEEEB]">
              {cet4Pct > 0 && (
                <div
                  style={{ width: `${cet4Pct}%` }}
                  className="bg-[#D97706] transition-all"
                  title={`四级 ${cet4Count} 次 (${cet4Pct}%)`}
                />
              )}
              {cet6Pct > 0 && (
                <div
                  style={{ width: `${cet6Pct}%` }}
                  className="bg-[#436654] transition-all"
                  title={`六级 ${cet6Count} 次 (${cet6Pct}%)`}
                />
              )}
              {origPct > 0 && (
                <div
                  style={{ width: `${origPct}%` }}
                  className="bg-[#872016] transition-all"
                  title={`原版 ${origCount} 次 (${origPct}%)`}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#58413E]">
                <span className="h-2 w-2 rounded-full bg-[#D97706]" />
                四级：<strong className="font-mono-num text-[#1A1C1A]">{cet4Count}</strong> 次（{cet4Pct}%）
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#58413E]">
                <span className="h-2 w-2 rounded-full bg-[#436654]" />
                六级：<strong className="font-mono-num text-[#1A1C1A]">{cet6Count}</strong> 次（{cet6Pct}%）
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#58413E]">
                <span className="h-2 w-2 rounded-full bg-[#872016]" />
                原版：<strong className="font-mono-num text-[#1A1C1A]">{origCount}</strong> 次（{origPct}%）
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {diffLogs.slice(0, 8).map((item) => {
                const label =
                  item.variant === 'b1' ? '四级' : item.variant === 'b2' ? '六级' : '原版';
                const badgeCls =
                  item.variant === 'b1'
                    ? 'bg-[#FEF3C7] text-[#92400E]'
                    : item.variant === 'b2'
                      ? 'bg-[#C2E9D3]/50 text-[#436654]'
                      : 'bg-[#FCDBD6]/55 text-[#872016]';
                const clickable = canOpenPassage(item.passageTitle);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!clickable}
                    onClick={() =>
                      clickable && onOpenPassageByTitle?.(item.passageTitle, item.variant)
                    }
                    title={clickable ? `点击以「${label}」档位回看《${item.passageTitle}》` : item.passageTitle}
                    className={`inline-flex items-center gap-1.5 rounded-md border border-[#E3E2E0] bg-[#FAF9F6] px-2.5 py-1 text-[11px] text-[#58413E] transition ${
                      clickable ? 'cursor-pointer hover:border-[#872016]/45 hover:bg-white' : ''
                    }`}
                  >
                    <span className="max-w-[180px] truncate font-english font-medium text-[#1A1C1A]">
                      {item.passageTitle}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${badgeCls}`}>
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Detailed Records Paper Sheet */}
      <section
        ref={detailsSectionRef}
        className="rounded-xl border border-[#E3E2E0] bg-white px-6 py-5"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E2E0]">
          <div className="flex flex-wrap items-center gap-6">
            {[
              { id: 'sentences' as const, label: `长难句历史 (${records.sentences.length})` },
              { id: 'reflections' as const, label: `微思辨记录 (${reflections.length})` },
              { id: 'imitations' as const, label: `仿写成果 (${records.imitations.length})` },
              { id: 'quizzes' as const, label: `自测记录 (${records.quizzes.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative pb-3 text-[13.5px] font-medium transition ${
                  activeTab === tab.id
                    ? 'text-[#872016]'
                    : 'text-[#8B716D] hover:text-[#1A1C1A]'
                }`}
              >
                {tab.label}
                {activeTab === tab.id && (
                  <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#872016]" />
                )}
              </button>
            ))}
          </div>

          {(records.sentences.length > 0 ||
            reflections.length > 0 ||
            records.imitations.length > 0 ||
            records.quizzes.length > 0) && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('确定清空本地学习记录吗？（不会删除生词本）')) {
                  onClearRecords();
                }
              }}
              className="mb-2 inline-flex items-center gap-1 text-xs text-[#8B716D] transition hover:text-[#872016]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空记录
            </button>
          )}
        </div>

        {activeTab === 'sentences' && (
          records.sentences.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#8B716D]">
              还没有解析记录。在「阅读工作台」或「长难句精析」中拆解任意句子，这里会自动为你沉淀。
            </div>
          ) : (
            <div className="divide-y divide-[#E3E2E0]">
              {records.sentences.map((item) => {
                const open = Boolean(expandedIds[item.id]);
                return (
                  <div key={item.id} className="py-4">
                    <div
                      onClick={() => toggleExpand(item.id)}
                      className="flex cursor-pointer items-start justify-between gap-4 rounded-lg px-2 py-1 transition hover:bg-[#FAF9F6]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-english text-[16.5px] leading-relaxed text-[#1A1C1A]">
                          {item.sentence}
                        </p>
                        <p className="mt-1 text-[13px] text-[#58413E]">{item.translation}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                          <span className="text-[#436654]">{item.analysis.difficultyReason}</span>
                          <span className="text-[#8B716D]">· {item.analyzedAt}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 pt-1 text-xs">
                        <span className="inline-flex items-center gap-1 text-[#58413E]">
                          {open ? '收起详情' : '展开拆解'}
                          {open ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToSentence(item.sentence, item.analysis);
                          }}
                          className="font-medium text-[#872016] hover:underline"
                        >
                          去精析台 →
                        </button>
                      </div>
                    </div>

                    {open && (
                      <div className="mt-3 space-y-3 rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-4 text-xs">
                        {item.analysis.clauses && item.analysis.clauses.length > 0 && (
                          <div className="space-y-2.5">
                            <div className="font-semibold text-[#1A1C1A]">主干与从句结构</div>
                            {item.analysis.clauses.map((clause) => (
                              <div
                                key={clause.id}
                                className={`border-l-2 pl-3 ${
                                  !clause.parentNodeId ? 'border-[#872016]' : 'border-[#004E5A]'
                                }`}
                              >
                                <div className="mb-1 text-[11px] font-medium text-[#872016]">
                                  {clause.type}
                                  {clause.functionNote ? ` · ${clause.functionNote}` : ''}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {clause.tokens.map((tok) => (
                                    <span
                                      key={tok.id}
                                      className="rounded bg-white px-2 py-1 ring-1 ring-[#E3E2E0]"
                                    >
                                      <span className="font-english font-medium text-[#1A1C1A]">
                                        {tok.text}
                                      </span>
                                      <span className="ml-1 text-[10.5px] text-[#8B716D]">
                                        ({tok.role})
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {item.analysis.senseGroups && item.analysis.senseGroups.length > 0 && (
                          <div>
                            <div className="mb-1.5 font-semibold text-[#1A1C1A]">中文意群对照</div>
                            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                              {item.analysis.senseGroups.map((g, gIdx) => (
                                <div
                                  key={gIdx}
                                  className="rounded-lg bg-white px-3 py-2 ring-1 ring-[#E3E2E0]/80"
                                >
                                  <div className="font-english text-[#1A1C1A]">{g.en}</div>
                                  <div className="mt-0.5 text-[#436654]">{g.zh}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}

        {activeTab === 'reflections' && (
          reflections.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#8B716D]">
              还没有读后微思辨记录。在「阅读工作台」文末回应「带着问题读」提交 1–2 句英文观点即可沉淀于此。
            </div>
          ) : (
            <div className="divide-y divide-[#E3E2E0]">
              {reflections.map((rf) => {
                const open = expandedIds[rf.id] ?? true;
                const clickable = canOpenPassage(rf.passageTitle);
                return (
                  <div key={rf.id} className="py-4 text-xs">
                    <div
                      onClick={() => toggleExpand(rf.id)}
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1 transition hover:bg-[#FAF9F6]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-english text-[15px] font-semibold text-[#1A1C1A]">
                          {rf.passageTitle}
                        </span>
                        {rf.usedExpressions && rf.usedExpressions.length > 0 && (
                          <span className="rounded-full bg-[#E6F4F1] px-2 py-0.5 text-[10.5px] font-medium text-[#0F766E]">
                            迁移表达：{rf.usedExpressions.join(' · ')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-num text-[11px] text-[#8B716D]">
                          {rf.createdAt}
                        </span>
                        {clickable && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenPassageByTitle?.(rf.passageTitle);
                            }}
                            className="font-medium text-[#872016] hover:underline"
                          >
                            回看原文 →
                          </button>
                        )}
                        {open ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#8B716D]" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#8B716D]" />
                        )}
                      </div>
                    </div>

                    {open && (
                      <div className="mt-2.5 space-y-2.5 rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-4">
                        <div className="text-[#58413E]">
                          <span className="font-semibold text-[#872016]">导读问题：</span>
                          {rf.promptZh}
                        </div>
                        <div className="rounded-lg bg-white p-3 ring-1 ring-[#E3E2E0]/80">
                          <div className="mb-1 text-[11px] text-[#8B716D]">我的英文回答</div>
                          <p className="font-english text-[14.5px] leading-relaxed text-[#1A1C1A]">
                            {rf.studentResponse}
                          </p>
                        </div>
                        {rf.praise && (
                          <div className="text-[#1A1C1A]">
                            <span className="font-semibold text-[#436654]">
                              原文理解与观点核验：
                            </span>
                            {rf.praise}
                          </div>
                        )}
                        {rf.polishedVersion && (
                          <div className="rounded-lg bg-white p-3 ring-1 ring-[#E3E2E0]/80">
                            <div className="mb-1 text-[11px] text-[#436654]">地道温和润色版</div>
                            <p className="font-english text-[14.5px] leading-relaxed text-[#1A1C1A]">
                              {rf.polishedVersion}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}

        {activeTab === 'imitations' && (
          records.imitations.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#8B716D]">
              还没有仿写记录。在「长难句精析 → 改写与仿写 → 句型仿写」中提交一句仿写即可保存。
            </div>
          ) : (
            <div className="divide-y divide-[#E3E2E0]">
              {records.imitations.map((im) => {
                const open = Boolean(expandedIds[im.id]);
                return (
                  <div key={im.id} className="py-4 text-xs">
                    <div
                      onClick={() => toggleExpand(im.id)}
                      className="cursor-pointer rounded-lg px-2 py-1 transition hover:bg-[#FAF9F6]"
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[#436654]">骨架：{im.pattern}</span>
                        <div className="font-mono-num flex items-center gap-3">
                          {im.score > 0 && (
                            <span className="font-semibold text-[#872016]">{im.score} 分</span>
                          )}
                          <span className="text-[#8B716D]">{im.createdAt}</span>
                          {im.sourceSentence && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToSentence(im.sourceSentence);
                              }}
                              className="font-sans font-medium text-[#872016] hover:underline"
                            >
                              回看原句精析 →
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[#58413E]">
                        我的仿写：
                        <span className="font-english text-[14.5px] text-[#1A1C1A]">
                          {im.studentSentence}
                        </span>
                      </p>
                      <p className="mt-1 text-[#58413E]">
                        润色参考：
                        <span className="font-english text-[14.5px] text-[#436654]">
                          {im.polishedVersion}
                        </span>
                      </p>
                    </div>

                    {open && im.sourceSentence && (
                      <div className="mt-2.5 rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-3.5">
                        <div className="mb-1 text-[11px] text-[#8B716D]">被仿写原句</div>
                        <p className="font-english text-[14px] leading-relaxed text-[#1A1C1A]">
                          {im.sourceSentence}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}

        {activeTab === 'quizzes' && (
          records.quizzes.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#8B716D]">
              还没有篇章自测记录。在「阅读工作台」文末完成阅读理解或语境词测后成绩与题目详情会沉淀在此。
            </div>
          ) : (
            <div className="divide-y divide-[#E3E2E0]">
              {records.quizzes.map((qz) => {
                const rate = Math.round((qz.correctCount / Math.max(1, qz.totalCount)) * 100);
                const open = Boolean(expandedIds[qz.id]);
                const clickable = canOpenPassage(qz.passageTitle);
                const hasDetails = Array.isArray(qz.details) && qz.details.length > 0;
                return (
                  <div key={qz.id} className="py-4 text-xs">
                    <div
                      onClick={() => toggleExpand(qz.id)}
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-lg px-2 py-1 transition hover:bg-[#FAF9F6]"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-[#436654]">{qz.quizType}</span>
                          <span className="text-[#E3E2E0]">·</span>
                          <span className="font-english text-[14.5px] font-medium text-[#1A1C1A]">
                            {qz.passageTitle}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-[#8B716D]">{qz.createdAt}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono-num text-[#58413E]">
                          {qz.correctCount} / {qz.totalCount} 题
                        </span>
                        <span
                          className={`font-mono-num font-semibold ${
                            rate >= 80 ? 'text-[#436654]' : 'text-[#872016]'
                          }`}
                        >
                          {rate}%
                        </span>
                        {clickable && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenPassageByTitle?.(qz.passageTitle);
                            }}
                            className="font-medium text-[#872016] hover:underline"
                          >
                            回看原文 →
                          </button>
                        )}
                        <span className="inline-flex items-center gap-0.5 text-[#58413E]">
                          {open ? '收起' : '题目详情'}
                          {open ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </span>
                      </div>
                    </div>

                    {open && (
                      <div className="mt-3 space-y-2.5 rounded-xl border border-[#E3E2E0] bg-[#FAF9F6] p-4">
                        {hasDetails ? (
                          qz.details!.map((d, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-[#E3E2E0] bg-white p-3"
                            >
                              <div className="mb-1 flex items-start justify-between gap-2">
                                <p className="font-english text-[13.5px] font-medium leading-relaxed text-[#1A1C1A]">
                                  {idx + 1}. {d.question}
                                </p>
                                {d.isCorrect ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#436654]" />
                                ) : (
                                  <XCircle className="h-4 w-4 shrink-0 text-[#872016]" />
                                )}
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
                                <span className={d.isCorrect ? 'text-[#436654]' : 'text-[#872016]'}>
                                  我的作答：<span className="font-english">{d.userAnswer}</span>
                                </span>
                                {!d.isCorrect && (
                                  <span className="text-[#436654]">
                                    正确答案：<span className="font-english">{d.correctAnswer}</span>
                                  </span>
                                )}
                              </div>
                              {d.explanation && (
                                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#58413E]">
                                  解析：{d.explanation}
                                </p>
                              )}
                            </div>
                          ))
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[#58413E]">
                            <span>
                              该条为早期简略记录；新提交的自测题将在此完整保存每道题的作答与解析快照。
                            </span>
                            {clickable && (
                              <button
                                type="button"
                                onClick={() => onOpenPassageByTitle?.(qz.passageTitle)}
                                className="font-medium text-[#872016] hover:underline"
                              >
                                打开原文查看自测题 →
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </section>
    </div>
  );
};
