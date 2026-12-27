import React from 'react';
import { SentenceAnalysis, SegmentRole } from '../types';

export type ViewMode = 'trunk' | 'modifiers' | 'sense';

interface Props {
  analysis: SentenceAnalysis;
  viewMode: ViewMode;
  hoveredNodeId: string | null;
  onHoverNode: (nodeId: string | null) => void;
}

const ROLE_STYLES: Record<SegmentRole, { base: string; active: string }> = {
  trunk: {
    base: 'border-b-[1.5px] border-[#872016] text-[#1A1C1A]',
    active: 'bg-[#FCDBD6]/70 border-b-[1.5px] border-[#872016] text-[#1A1C1A]',
  },
  modifier: {
    base: 'border-b border-dashed border-[#436654] text-[#1A1C1A]',
    active: 'bg-[#C2E9D3]/50 border-b border-dashed border-[#436654] text-[#1A1C1A]',
  },
  clause: {
    base: 'border-b-[1.5px] border-[#004E5A] text-[#1A1C1A]',
    active: 'bg-[#FCDBD6]/55 border-b-[1.5px] border-[#004E5A] text-[#1A1C1A]',
  },
  connector: {
    base: 'text-[#58413E]',
    active: 'bg-[#EFEEEB] text-[#1A1C1A]',
  },
};

export const InteractiveSentenceBar: React.FC<Props> = ({
  analysis,
  viewMode,
  hoveredNodeId,
  onHoverNode,
}) => {
  return (
    <div className="mb-6 rounded-xl border border-[#E3E2E0] bg-white px-6 py-5">
      <div className="font-english text-[21px] leading-[1.8] text-[#1A1C1A]">
        {viewMode === 'sense' ? (
          <div className="flex flex-wrap items-baseline gap-x-1">
            {analysis.senseGroups.map((g, idx) => (
              <React.Fragment key={idx}>
                <span>{g.en}</span>
                {idx < analysis.senseGroups.length - 1 && (
                  <span className="mx-2 font-sans text-sm font-medium text-[#872016]/70">
                    /
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        ) : (
          analysis.segments.map((seg) => {
            const isHovered = hoveredNodeId === seg.nodeId;
            const style = ROLE_STYLES[seg.role] || ROLE_STYLES.trunk;

            let classes = 'rounded-[3px] px-0.5 py-0.5 transition-colors duration-150 cursor-pointer ';
            if (viewMode === 'trunk') {
              if (seg.role === 'trunk') {
                classes += isHovered ? style.active : style.base;
              } else {
                classes += 'text-[#8B716D]/40';
              }
            } else {
              classes += isHovered ? style.active : style.base;
            }

            return (
              <span
                key={seg.id}
                onMouseEnter={() => onHoverNode(seg.nodeId)}
                onMouseLeave={() => onHoverNode(null)}
                className={classes}
                title={seg.label}
              >
                {seg.text}
              </span>
            );
          })
        )}
      </div>

      {/* Quiet Hairline Reference Strip */}
      {analysis.references && analysis.references.length > 0 && viewMode !== 'trunk' && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#E3E2E0]/80 pt-3 text-xs text-[#58413E]">
          <span className="text-[#8B716D]">指代还原：</span>
          {analysis.references.map((ref, idx) => (
            <span
              key={idx}
              onMouseEnter={() => ref.nodeId && onHoverNode(ref.nodeId)}
              onMouseLeave={() => onHoverNode(null)}
              className="cursor-default transition hover:text-[#872016]"
            >
              <span className="font-english italic text-[#1A1C1A]">{ref.pronoun}</span>
              <span className="mx-1 text-[#8B716D]">→</span>
              <span>{ref.refersTo}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
