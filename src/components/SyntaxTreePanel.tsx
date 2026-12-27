import React, { useState } from 'react';
import { SentenceAnalysis } from '../types';
import { InteractiveSentenceBar, ViewMode } from './InteractiveSentenceBar';

interface Props {
  analysis: SentenceAnalysis;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  hoveredNodeId: string | null;
  onHoverNode: (id: string | null) => void;
}

export const SyntaxTreePanel: React.FC<Props> = ({
  analysis,
  viewMode,
  onChangeViewMode,
  hoveredNodeId,
  onHoverNode,
}) => {
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});

  const mainClause = analysis.clauses.find((c) => !c.parentNodeId) || analysis.clauses[0];
  const subClauses = analysis.clauses.filter((c) => c.id !== mainClause?.id);

  return (
    <section>
      {/* Editorial Section Header */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-[#1A1C1A]">句法结构</h2>

        {/* Tonal Segmented Pill Tabs */}
        <div className="inline-flex rounded-lg bg-[#EFEEEB] p-0.5 text-xs">
          {[
            { id: 'trunk' as ViewMode, label: '只看主干' },
            { id: 'modifiers' as ViewMode, label: '挂上修饰' },
            { id: 'sense' as ViewMode, label: '中文意群' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeViewMode(tab.id)}
              className={`rounded-[6px] px-3 py-1 font-medium transition ${
                viewMode === tab.id
                  ? 'bg-white text-[#1A1C1A] shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                  : 'text-[#58413E] hover:text-[#1A1C1A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Sentence Paper Sheet */}
      <InteractiveSentenceBar
        analysis={analysis}
        viewMode={viewMode}
        hoveredNodeId={hoveredNodeId}
        onHoverNode={onHoverNode}
      />

      {/* Editorial Left-Border Clause Tree (Zero Nested Box Clutter) */}
      {viewMode === 'sense' ? (
        <div className="divide-y divide-[#E3E2E0] rounded-xl border border-[#E3E2E0] bg-white px-5">
          {analysis.senseGroups.map((group, idx) => (
            <div key={idx} className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-baseline sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="font-english text-[16px] text-[#1A1C1A]">{group.en}</p>
                <p className="mt-0.5 text-[13.5px] text-[#436654]">{group.zh}</p>
              </div>
              <span className="shrink-0 text-[11px] text-[#8B716D]">{group.note}</span>
            </div>
          ))}
        </div>
      ) : (
        mainClause && (
          <div className="space-y-4 px-1">
            {/* Main Clause */}
            <div
              onMouseEnter={() => onHoverNode(mainClause.id)}
              onMouseLeave={() => onHoverNode(null)}
              className={`border-l-2 border-[#872016] py-1 pl-4 transition ${
                hoveredNodeId === mainClause.id ? 'bg-[#FCDBD6]/20' : ''
              }`}
            >
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-[#872016]">
                  {mainClause.title} · {mainClause.type}
                </span>
                <span className="text-[#8B716D]">{mainClause.functionNote}</span>
              </div>

              <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                {mainClause.tokens.map((tok, idx) => (
                  <React.Fragment key={tok.id}>
                    <div className="flex flex-col">
                      <span className="font-english text-[17px] leading-snug text-[#1A1C1A]">
                        {tok.text}
                      </span>
                      <span className="mt-0.5 text-[11px] text-[#8B716D]">{tok.role}</span>
                    </div>
                    {idx < mainClause.tokens.length - 1 && (
                      <span className="mt-1 text-sm text-[#8B716D]/60">→</span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Modifiers (Indented Sage Left Guide) */}
            {viewMode === 'modifiers' && mainClause.modifiers.length > 0 && (
              <div className="ml-3 space-y-3.5">
                {mainClause.modifiers.map((mod) => {
                  const isNoteOpen = Boolean(openNotes[mod.id]);
                  const attachedSubs = subClauses.filter((sc) => sc.parentNodeId === mod.id);

                  return (
                    <div
                      key={mod.id}
                      onMouseEnter={() => onHoverNode(mod.id)}
                      onMouseLeave={() => onHoverNode(null)}
                      className={`border-l-2 border-[#436654]/70 py-1 pl-4 transition ${
                        hoveredNodeId === mod.id ? 'bg-[#C2E9D3]/20' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-2.5">
                          <span className="font-english text-[16px] text-[#1A1C1A]">
                            {mod.text}
                          </span>
                          <span className="text-xs text-[#436654]">{mod.type}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenNotes((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }))
                          }
                          className="text-xs text-[#8B716D] transition hover:text-[#1A1C1A]"
                        >
                          {isNoteOpen ? '收起语法注解' : '展开语法注解'}
                        </button>
                      </div>

                      {isNoteOpen && (
                        <p className="mt-2 rounded-lg bg-[#F4F3F1] px-3 py-2 text-xs leading-relaxed text-[#58413E]">
                          <span className="font-medium text-[#436654]">{mod.target}：</span>
                          {mod.plainTip}
                        </p>
                      )}

                      {/* Nested Subclauses Attached to this Modifier */}
                      {attachedSubs.map((sub) => (
                        <div
                          key={sub.id}
                          onMouseEnter={(e) => {
                            e.stopPropagation();
                            onHoverNode(sub.id);
                          }}
                          onMouseLeave={() => onHoverNode(null)}
                          className={`mt-3 ml-1 border-l-2 border-[#004E5A] py-1 pl-4 transition ${
                            hoveredNodeId === sub.id ? 'bg-[#FCDBD6]/20' : ''
                          }`}
                        >
                          <div className="mb-1.5 text-xs font-medium text-[#004E5A]">
                            {sub.title} · {sub.type}（{sub.functionNote}）
                          </div>
                          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                            {sub.tokens.map((tok, idx) => (
                              <React.Fragment key={tok.id}>
                                <div className="flex flex-col">
                                  <span className="font-english text-[16px] leading-snug text-[#1A1C1A]">
                                    {tok.text}
                                  </span>
                                  <span className="mt-0.5 text-[11px] text-[#8B716D]">
                                    {tok.role}
                                  </span>
                                </div>
                                {idx < sub.tokens.length - 1 && (
                                  <span className="mt-0.5 text-sm text-[#8B716D]/60">→</span>
                                )}
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Subclauses Attached Directly to Main Clause */}
            {viewMode === 'modifiers' &&
              subClauses
                .filter((sc) => !mainClause.modifiers.some((m) => m.id === sc.parentNodeId))
                .map((sub) => (
                  <div
                    key={sub.id}
                    onMouseEnter={() => onHoverNode(sub.id)}
                    onMouseLeave={() => onHoverNode(null)}
                    className={`ml-3 border-l-2 border-[#004E5A] py-1 pl-4 transition ${
                      hoveredNodeId === sub.id ? 'bg-[#FCDBD6]/20' : ''
                    }`}
                  >
                    <div className="mb-1.5 text-xs font-medium text-[#004E5A]">
                      {sub.title} · {sub.type}（{sub.functionNote}）
                    </div>
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                      {sub.tokens.map((tok, idx) => (
                        <React.Fragment key={tok.id}>
                          <div className="flex flex-col">
                            <span className="font-english text-[16px] leading-snug text-[#1A1C1A]">
                              {tok.text}
                            </span>
                            <span className="mt-0.5 text-[11px] text-[#8B716D]">{tok.role}</span>
                          </div>
                          {idx < sub.tokens.length - 1 && (
                            <span className="mt-0.5 text-sm text-[#8B716D]/60">→</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
          </div>
        )
      )}
    </section>
  );
};
