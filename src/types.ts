export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type SegmentRole = 'trunk' | 'modifier' | 'clause' | 'connector';

export interface SentenceSegment {
  id: string;
  text: string;
  role: SegmentRole;
  nodeId: string;
  label: string;
}

export interface ReferenceItem {
  pronoun: string;
  refersTo: string;
  nodeId?: string;
}

export interface ChallengeTask {
  question: string;
  targetWords: string[];
  hint: string;
  explanation: string;
}

export interface ClauseToken {
  id: string;
  text: string;
  role: string;
  segmentIds: string[];
  isGuideWord?: boolean;
}

export interface ModifierNode {
  id: string;
  type: string;
  text: string;
  target: string;
  plainTip: string;
  segmentIds: string[];
}

export interface ClauseNode {
  id: string;
  title: string;
  type: string;
  functionNote: string;
  guideWordNote?: string;
  parentNodeId: string | null;
  tokens: ClauseToken[];
  modifiers: ModifierNode[];
}

export interface SenseGroup {
  en: string;
  zh: string;
  note: string;
}

export interface VocabItem {
  word: string;
  phonetic: string;
  pos: string;
  cefr?: CefrLevel;
  tag?: '熟词僻义' | '逻辑信号' | '构词法' | '核心搭配' | string;
  contextMeaning: string;
  explanation: string;
}

export interface RewriteResult {
  simplified: {
    sentences: string[];
    explanation: string;
  };
  template: {
    pattern: string;
    formula: string;
    exampleEn: string;
    exampleZh: string;
    practicePrompt: string;
    wordBank?: string[];
  };
}

export interface SentenceAnalysis {
  id?: string;
  sourceTag?: string;
  sentence: string;
  difficulty: number;
  difficultyReason: string;
  segments: SentenceSegment[];
  references?: ReferenceItem[];
  challenge: ChallengeTask;
  clauses: ClauseNode[];
  senseGroups: SenseGroup[];
  translation: {
    smooth: string;
    literal: string;
    steps?: string[];
  };
  vocabulary: VocabItem[];
  rewrites: RewriteResult;
  quickQuestions: string[];
  mode?: 'preset' | 'ai' | 'offline';
}

export interface ParagraphSentence {
  index: number;
  text: string;
  difficulty: number;
  recommended: boolean;
  tag: string;
}

export interface PassageSentence {
  id: string;
  paragraphIndex: number;
  text: string;
  isComplex: boolean;
  isTopicSentence?: boolean;
  difficulty: number;
  tag?: string;
}

export interface PassageParagraph {
  index: number;
  gistZh: string;
  roleLabel: string;
  translationZh?: string;
  sentences: PassageSentence[];
}

export interface PassageQuizQuestion {
  id: string;
  type: '主旨/态度题' | '细节同义替换题' | string;
  question: string;
  options: string[];
  answerIndex: number;
  evidenceSentenceId: string;
  paraphrases: { original: string; option: string }[];
  explanation: string;
}

export interface PassageClozeQuestion {
  id: string;
  targetWord: string;
  cefr: CefrLevel;
  pos: string;
  meaning: string;
  sentenceWithBlank: string; // Use "_____" for blank
  options: string[];
  clue: string;
  evidenceSentenceId?: string;
}

export type DifficultyVariant = 'original' | 'b2' | 'b1';

export type ThemeDomainId =
  | 'growth'
  | 'humanities'
  | 'mission'
  | 'digital'
  | 'economy'
  | 'sustainability';

export type BookTag = '大英 1' | '大英 2' | '大英 3' | '大英 4' | '时文拓展';

export interface AdaptedPassageVersion {
  level: 'b1' | 'b2';
  noteZh: string;
  paragraphs: PassageParagraph[];
}

export interface PassageAnalysis {
  id?: string;
  title: string;
  titleZh?: string;
  hookZh?: string;
  keyExpressions?: string[];
  rawText: string;
  summaryZh: string;
  logicFlow: string[];
  crossReferences: { expression: string; refersTo: string }[];
  paragraphs: PassageParagraph[];
  quiz?: PassageQuizQuestion[];
  clozeQuiz?: PassageClozeQuestion[];
  themeDomain?: ThemeDomainId;
  bookTag?: BookTag;
  unitRef?: string;
  cefrLevel?: CefrLevel;
  sourceLabel?: string;
  sourceUrl?: string;
  adaptedVersions?: Partial<Record<'b1' | 'b2', AdaptedPassageVersion>>;
}

export interface DiscoveryArticle {
  id: string;
  title: string;
  titleZh: string;
  hookZh: string;
  themeDomain: ThemeDomainId;
  bookTag: BookTag;
  unitRef: string;
  cefrLevel: CefrLevel;
  readingMinutes: number;
  wordCount: number;
  sourceLabel: string;
  isPinned?: boolean;
  keyExpressions: string[];
  passage: PassageAnalysis;
}

export interface SavedVocabEntry {
  id: string;
  word: string;
  phonetic: string;
  pos: string;
  cefr: CefrLevel;
  meaning: string;
  contextSentence?: string;
  sourceLabel?: string;
  mastered?: boolean;
  addedAt: string;
}

export interface SentenceRecordItem {
  id: string;
  sentence: string;
  translation: string;
  difficulty: number;
  analyzedAt: string;
  timestamp?: number;
  analysis: SentenceAnalysis;
}

export interface ImitationRecordItem {
  id: string;
  sourceSentence: string;
  pattern: string;
  studentSentence: string;
  polishedVersion: string;
  score: number;
  createdAt: string;
  timestamp?: number;
}

export interface QuizQuestionSnapshot {
  question: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  explanation?: string;
}

export interface QuizRecordItem {
  id: string;
  passageTitle: string;
  quizType: '阅读理解' | '语境词测';
  correctCount: number;
  totalCount: number;
  createdAt: string;
  timestamp?: number;
  details?: QuizQuestionSnapshot[];
}

export interface DifficultyRecordItem {
  id: string;
  passageTitle: string;
  variant: DifficultyVariant; // 'b1' = 四级, 'b2' = 六级, 'original' = 原版
  createdAt: string;
  timestamp: number;
}

export interface ReflectionFeedback {
  clarityPraise: string;
  polishedVersion: string;
  expressionTip: string;
  usedExpressions: string[];
}

export interface ReflectionRecordItem {
  id: string;
  passageTitle: string;
  promptZh: string;
  studentResponse: string;
  polishedVersion: string;
  praise: string;
  usedExpressions: string[];
  createdAt: string;
  timestamp: number;
}

export interface ReadingLogItem {
  id: string;
  passageTitle: string;
  wordCount: number;
  dateStr: string; // YYYY-MM-DD
  timestamp: number;
}

export interface SemesterConfig {
  name: string;
  startDate: string; // YYYY-MM-DD, e.g. 2027-02-22
  totalWeeks: number; // e.g. 16
}

export interface LearningRecords {
  sentences: SentenceRecordItem[];
  imitations: ImitationRecordItem[];
  quizzes: QuizRecordItem[];
  difficultyLogs?: DifficultyRecordItem[];
  reflections?: ReflectionRecordItem[];
  readingLogs?: ReadingLogItem[];
}

export interface ImitationFeedback {
  score: number;
  structureMatched: boolean;
  praise: string;
  issues: {
    original: string;
    suggestion: string;
    reason: string;
  }[];
  polishedVersion: string;
  encouragement: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  contextLabel?: string;
}

export interface LearnerProfile {
  bookTag: BookTag | 'ALL';
  targetLevel: 'B1' | 'B2' | 'C1';
  preferredDomains: ThemeDomainId[];
}

export interface ModelConfig {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel: string;
  depth?: 'concise' | 'standard' | 'deep';
}
