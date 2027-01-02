import {
  AdaptedPassageVersion,
  CefrLevel,
  ImitationFeedback,
  ModelConfig,
  ParagraphSentence,
  PassageAnalysis,
  PassageClozeQuestion,
  PassageParagraph,
  PassageQuizQuestion,
  ReflectionFeedback,
  SentenceAnalysis,
  SentenceSegment,
} from '../types';
import { CEFR_DICTIONARY, CEFR_ORDER, CefrWordMeta, lookupCefrWord } from '../utils/cefr';
import { sampleThemeTextbookWords } from '../utils/textbookVocab';
import {
  buildImitationFeedbackPrompt,
  buildTutorSystemPrompt,
  FAST_PASSAGE_CLAUSE_PROMPT,
  MAIN_ANALYSIS_SYSTEM_PROMPT,
  PARAGRAPH_TRIAGE_SYSTEM_PROMPT,
  PASSAGE_VISION_OCR_PROMPT,
  VISION_OCR_PROMPT,
} from '../prompts/systemPrompts';
import { PRESET_ANALYSES, SAMPLE_PASSAGE } from '../data/presets';
import { lookupPreanalyzedSentence } from '../data/preanalyzedSentences';

export const PROVIDER_PRESETS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    visionModel: 'deepseek-chat',
  },
  {
    id: 'qwen',
    name: '通义千问 (DashScope)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    visionModel: 'qwen-vl-plus',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-plus',
    visionModel: 'glm-4v-plus',
  },
  {
    id: 'openai',
    name: 'OpenAI / 兼容中转',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
  },
];

function extractJson(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export interface ServerProxyStatus {
  configured: boolean;
  model: string | null;
  hasVision: boolean;
  supabaseUrl?: string | null;
  supabaseAnonKey?: string | null;
}

let cachedProxyStatus: ServerProxyStatus | null = null;

/**
 * 探活 Cloudflare Workers 安全业务代理 (/api/ai)
 */
export async function detectServerProxy(): Promise<ServerProxyStatus> {
  if (cachedProxyStatus) return cachedProxyStatus;
  try {
    const res = await fetch('/api/ai', { method: 'GET' });
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        cachedProxyStatus = {
          configured: Boolean(data?.configured),
          model: data?.model || null,
          hasVision: Boolean(data?.hasVision),
          supabaseUrl: data?.supabaseUrl || null,
          supabaseAnonKey: data?.supabaseAnonKey || null,
        };
        return cachedProxyStatus;
      }
    }
  } catch {
    // Local Vite dev server without Cloudflare Worker
  }
  cachedProxyStatus = { configured: false, model: null, hasVision: false };
  return cachedProxyStatus;
}

function hasAvailableAI(config: ModelConfig): boolean {
  return Boolean(config.apiKey.trim() || cachedProxyStatus?.configured);
}

/**
 * 通过后端安全路由 /api/ai 调用（提示词锁死在服务端，防止接口被滥用）
 */
async function callSecureWorkerAction(
  action: string,
  payload: Record<string, unknown>
): Promise<string> {
  const proxyRes = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  });

  if (!proxyRes.ok) {
    const errJson = await proxyRes.json().catch(() => null);
    throw new Error(
      errJson?.error || `内置模型服务返回 ${proxyRes.status}，请检查配置或改用自定义 Key`
    );
  }

  const data = await proxyRes.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('模型未返回有效文本内容');
  return typeof content === 'string' ? content : JSON.stringify(content);
}

async function callDirectUserKey(
  config: ModelConfig,
  messages: Array<{ role: string; content: unknown }>,
  options?: { jsonMode?: boolean; useVision?: boolean; temperature?: number }
): Promise<string> {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const model = options?.useVision ? config.visionModel || config.model : config.model;

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: options?.temperature ?? 0.25,
  };
  if (options?.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`模型接口返回 ${res.status}: ${errText.slice(0, 200) || res.statusText}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('模型未返回有效文本内容');
  return typeof content === 'string' ? content : JSON.stringify(content);
}

async function callAiTask(
  config: ModelConfig,
  action: string,
  workerPayload: Record<string, unknown>,
  directMessages: Array<{ role: string; content: unknown }>,
  options?: { jsonMode?: boolean; useVision?: boolean; temperature?: number }
): Promise<string> {
  if (config.apiKey.trim()) {
    return callDirectUserKey(config, directMessages, options);
  }
  return callSecureWorkerAction(action, workerPayload);
}

/**
 * 智能分句（用于长段落输入）
 */
export function splitParagraphHeuristic(text: string): ParagraphSentence[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const rawSentences = normalized
    .split(/(?<=[.!?])\s+(?=[A-Z"“'])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);

  const clausesRegex = /\b(which|that|who|whom|whose|wherever|whatever|although|though|while|whereas|because|unless|if|when|where)\b/gi;
  const scored = rawSentences.map((sentence, idx) => {
    const words = sentence.split(/\s+/).length;
    const commas = (sentence.match(/,/g) || []).length;
    const clauseHits = (sentence.match(clausesRegex) || []).length;
    const score = Math.min(5, Math.max(1, Math.round(words / 10 + commas * 0.6 + clauseHits * 0.8)));

    let tag = '基础句型';
    if (clauseHits >= 2) tag = '多从句嵌套';
    else if (commas >= 2) tag = '多修饰/插入语';
    else if (clauseHits === 1) tag = '复合从句结构';
    else if (words >= 18) tag = '较长修饰链';

    return {
      index: idx + 1,
      text: sentence,
      difficulty: score,
      recommended: false,
      tag,
    };
  });

  const sorted = [...scored].sort((a, b) => b.difficulty - a.difficulty || b.text.length - a.text.length);
  const topIds = new Set(sorted.slice(0, Math.min(3, scored.length)).map((s) => s.index));
  return scored.map((s) => ({ ...s, recommended: topIds.has(s.index) && s.difficulty >= 2 }));
}

export async function triageParagraph(
  text: string,
  config: ModelConfig
): Promise<ParagraphSentence[]> {
  if (!hasAvailableAI(config)) {
    return splitParagraphHeuristic(text);
  }
  try {
    const raw = await callAiTask(
      config,
      'triage_paragraph',
      { text },
      [
        { role: 'system', content: PARAGRAPH_TRIAGE_SYSTEM_PROMPT },
        { role: 'user', content: text },
      ],
      { jsonMode: true }
    );
    const parsed = JSON.parse(extractJson(raw));
    if (Array.isArray(parsed.sentences) && parsed.sentences.length > 0) {
      return parsed.sentences;
    }
  } catch {
    // Fallback gracefully to heuristic splitting
  }
  return splitParagraphHeuristic(text);
}

/**
 * 离线启发式兜底解析（未配置 API Key 时用于任意新句子体验）
 */
function buildOfflineFallbackAnalysis(sentence: string): SentenceAnalysis {
  const clean = sentence.trim();
  const chunks = clean
    .split(/(,\s+|\b(?:which|that|who|wherever|although|while|because|when|if|but)\b)/gi)
    .filter((p) => p && p.trim().length > 0);

  const subordinatorSet = new Set([
    'which',
    'that',
    'who',
    'wherever',
    'although',
    'while',
    'because',
    'when',
    'if',
  ]);

  const segments: SentenceSegment[] = [];
  let inClause = false;
  chunks.forEach((chunk, i) => {
    const lower = chunk.trim().toLowerCase();
    if (subordinatorSet.has(lower)) {
      inClause = true;
    }
    const isComma = chunk.trim() === ',';
    if (isComma) {
      if (segments.length > 0) {
        segments[segments.length - 1].text += chunk;
      }
      return;
    }
    const role: SentenceSegment['role'] = inClause
      ? 'clause'
      : i === 0 && clean.includes(',') && chunk.split(/\s+/).length <= 5
        ? 'modifier'
        : 'trunk';
    segments.push({
      id: `off-seg-${i}`,
      text: chunk,
      role,
      nodeId: role === 'clause' ? 'off-clause-2' : role === 'modifier' ? 'off-mod-1' : 'off-clause-1',
      label: role === 'clause' ? '从句片段' : role === 'modifier' ? '前置修饰语' : '主干片段',
    });
  });

  const words = clean.replace(/[.,!?;:()"]/g, '').split(/\s+/);
  const commonVerbs = new Set([
    'is',
    'are',
    'was',
    'were',
    'has',
    'have',
    'had',
    'can',
    'could',
    'will',
    'would',
    'makes',
    'make',
    'shows',
    'show',
    'risk',
    'sailed',
    'becomes',
    'remains',
    'provides',
    'suggests',
    'requires',
  ]);
  const guessVerb = words.find((w) => commonVerbs.has(w.toLowerCase())) || words[Math.min(3, words.length - 1)] || 'is';

  const longWords = Array.from(
    new Set(
      words.filter((w) => w.length >= 7 && !/^[A-Z]/.test(w)).slice(0, 3)
    )
  );

  return {
    sentence: clean,
    sourceTag: '离线规则初析（配置 API Key 可解锁完整大模型深度解析）',
    difficulty: Math.min(5, Math.max(2, Math.round(words.length / 8))),
    difficultyReason: '当前为离线规则快速断句；点击右上角「模型设置」填入 API Key 即可启动完整 AI 句法树与精准翻译',
    mode: 'offline',
    segments: segments.length > 0 ? segments : [{ id: 'off-seg-0', text: clean, role: 'trunk', nodeId: 'off-clause-1', label: '全句主干' }],
    challenge: {
      question: '先挑战 5 秒：请点击你认为的【句子核心动词】',
      targetWords: [guessVerb],
      hint: '提示：先跳过句首逗号前的状语，寻找主语后面最核心的谓语动词或系动词。',
      explanation: `在离线快速模式下，系统初步定位核心动词为 "${guessVerb}"。配置大模型 API 后可获得完整精准的句法树与中文顺译。`,
    },
    clauses: [
      {
        id: 'off-clause-1',
        title: '分句 1',
        type: '主句（规则初判）',
        functionNote: '已按标点与连词自动切分，建议配置大模型 API 获取高精度句法角色标注',
        parentNodeId: null,
        tokens: segments
          .filter((s) => s.role === 'trunk')
          .map((s, idx) => ({
            id: `off-tok-${idx}`,
            text: s.text.trim(),
            role: idx === 0 ? '主干成分' : '延续主干',
            segmentIds: [s.id],
          })),
        modifiers: segments
          .filter((s) => s.role === 'modifier')
          .map((s) => ({
            id: 'off-mod-1',
            type: '前置修饰/状语',
            text: s.text.trim(),
            target: '修饰主句',
            plainTip: '逗号前置片段通常交代背景、条件或伴随状态，阅读时可先略过抓主干。',
            segmentIds: [s.id],
          })),
      },
      ...(segments.some((s) => s.role === 'clause')
        ? [
            {
              id: 'off-clause-2',
              title: '分句 2',
              type: '从句（规则初判）',
              functionNote: '由连词/关系词引导的从属结构',
              parentNodeId: 'off-clause-1',
              tokens: segments
                .filter((s) => s.role === 'clause')
                .map((s, idx) => ({
                  id: `off-ctok-${idx}`,
                  text: s.text.trim(),
                  role: idx === 0 ? '引导词/从句起首' : '从句内容',
                  segmentIds: [s.id],
                  isGuideWord: idx === 0,
                })),
              modifiers: [],
            },
          ]
        : []),
    ],
    senseGroups: segments.map((s) => ({
      en: s.text.trim(),
      zh: s.role === 'modifier' ? '（背景/修饰意群）' : s.role === 'clause' ? '（从句补充意群）' : '（核心主干意群）',
      note: s.label,
    })),
    translation: {
      smooth: '当前处于离线演示模式，暂未调用在线翻译模型。点击右上角「模型设置」填入 DeepSeek / 通义千问 / 智谱 / OpenAI Key 即可获得流畅意译与直译对照。',
      literal: '离线模式已保留英文原句线性断句结构，方便先练习意群切分。',
    },
    vocabulary:
      longWords.length > 0
        ? longWords.map((w) => ({
            word: w,
            phonetic: '—',
            pos: '词条',
            contextMeaning: '高频长词（接入 API 后自动生成语境义与构词巧记）',
            explanation: '建议结合上下文词根词缀猜测含义，或在右上角配置 API Key 获取深度解析。',
          }))
        : [
            {
              word: 'API Key',
              phonetic: '/ˌeɪ piː ˈaɪ kiː/',
              pos: '提示',
              contextMeaning: '接入真实大模型',
              explanation: '你也可以直接点击顶部「教材预设例句」体验完整 100% 精校效果！',
            },
          ],
    rewrites: {
      simplified: {
        sentences: [clean],
        explanation: '配置大模型 API Key 后，系统将自动把任意长难句保真拆解为 2-3 个 B1 难度的易懂短句。',
      },
      template: {
        pattern: '接入大模型后自动提炼本句专属写作骨架',
        formula: 'Configure API Key -> Get reusable sentence template',
        exampleEn: 'Click "模型设置" in the top-right corner to connect DeepSeek, Qwen, GLM, or OpenAI.',
        exampleZh: '点击右上角“模型设置”即可接入 DeepSeek、通义千问、智谱或 OpenAI 实时解析任意新句子。',
        practicePrompt: '你也可以先切换到顶部内置的《大学英语3》例句体验完整的句型仿写与批改流程！',
      },
    },
    quickQuestions: [
      '如何配置 DeepSeek / 通义千问 API 来解析任意新句子？',
      '遇到长难句时，怎么 3 秒找到主干？',
    ],
  };
}

const SENTENCE_CACHE_KEY = 'clause_sentence_analysis_cache_v1';

function getCachedAnalysis(normalizedLower: string): SentenceAnalysis | null {
  try {
    const raw = localStorage.getItem(SENTENCE_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SentenceAnalysis>;
    return map[normalizedLower] || null;
  } catch {
    return null;
  }
}

function saveCachedAnalysis(normalizedLower: string, data: SentenceAnalysis): void {
  try {
    const raw = localStorage.getItem(SENTENCE_CACHE_KEY);
    const map: Record<string, SentenceAnalysis> = raw ? JSON.parse(raw) : {};
    map[normalizedLower] = data;
    const keys = Object.keys(map);
    if (keys.length > 80) {
      delete map[keys[0]];
    }
    localStorage.setItem(SENTENCE_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

/**
 * 篇章伴读右侧极速拆句（仅输出译文+主干修饰+意群，速度提升 2-3 倍）
 */
export async function analyzeSentenceQuick(
  sentence: string,
  config: ModelConfig
): Promise<SentenceAnalysis> {
  const normalized = sentence.trim().replace(/\s+/g, ' ');
  const key = normalized.toLowerCase();

  const preset =
    lookupPreanalyzedSentence(normalized) ||
    PRESET_ANALYSES.find(
      (p) => p.sentence.trim().replace(/\s+/g, ' ').toLowerCase() === key
    );
  if (preset) return preset;

  const cached = getCachedAnalysis(key);
  if (cached) return cached;

  if (!hasAvailableAI(config)) {
    return buildOfflineFallbackAnalysis(normalized);
  }

  const raw = await callAiTask(
    config,
    'fast_clause',
    { text: normalized },
    [
      { role: 'system', content: FAST_PASSAGE_CLAUSE_PROMPT },
      { role: 'user', content: normalized },
    ],
    { jsonMode: true, temperature: 0.15 }
  );

  const partial = JSON.parse(extractJson(raw));
  const fallback = buildOfflineFallbackAnalysis(normalized);
  return {
    ...fallback,
    sentence: normalized,
    translation: {
      smooth: partial?.translation?.smooth || fallback.translation.smooth,
      literal: '',
    },
    clauses: Array.isArray(partial?.clauses) && partial.clauses.length > 0 ? partial.clauses : fallback.clauses,
    senseGroups:
      Array.isArray(partial?.senseGroups) && partial.senseGroups.length > 0
        ? partial.senseGroups
        : fallback.senseGroups,
    mode: 'ai',
  };
}

/**
 * 主解析入口：内置精校例句 -> 本地持久缓存（0ms秒开）-> 调用真实大模型 -> 离线兜底
 */
export async function analyzeSentence(
  sentence: string,
  config: ModelConfig,
  forceAI = false
): Promise<SentenceAnalysis> {
  const normalized = sentence.trim().replace(/\s+/g, ' ');
  const key = normalized.toLowerCase();

  if (!forceAI) {
    const matched = PRESET_ANALYSES.find(
      (p) => p.sentence.trim().replace(/\s+/g, ' ').toLowerCase() === key
    );
    if (matched) return matched;

    const cached = getCachedAnalysis(key);
    if (cached && cached.vocabulary && cached.vocabulary.length > 0) {
      return cached;
    }
  }

  if (!hasAvailableAI(config)) {
    return buildOfflineFallbackAnalysis(normalized);
  }

  const raw = await callAiTask(
    config,
    'analyze_sentence',
    { text: normalized },
    [
      { role: 'system', content: MAIN_ANALYSIS_SYSTEM_PROMPT },
      { role: 'user', content: `请解析以下英语长难句：\n${normalized}` },
    ],
    { jsonMode: true, temperature: 0.2 }
  );

  const parsed = JSON.parse(extractJson(raw)) as SentenceAnalysis;
  const full: SentenceAnalysis = {
    ...parsed,
    sentence: parsed.sentence || normalized,
    challenge: parsed.challenge || { question: '', targetWords: [], hint: '', explanation: '' },
    mode: 'ai',
  };
  saveCachedAnalysis(key, full);
  return full;
}

/**
 * 节点级追问助教
 */
export async function askTutor(
  question: string,
  analysis: SentenceAnalysis,
  focusedNodeLabel: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  config: ModelConfig
): Promise<string> {
  if (!hasAvailableAI(config)) {
    const q = question.toLowerCase();
    if (q.includes('connected') || q.includes('connecting')) {
      return `**结论**：这里必须用过去分词 \`connected\`，不能用 \`connecting\`。\n\n**大白话理由**：判断用 \`-ed\` 还是 \`-ing\`，只需要找主句主语（这里是 \`we\`）。在英语习惯里，“人与某个地方/网络保持连接”表达为 \`be connected to\`（处于被连接的状态），省略 \`we are\` 后就留下 \`connected to\`。\n\n**超短对比**：\n- ✅ \`Connected to Wi-Fi, we can attend class.\`（处于连网状态）\n- ❌ \`Connecting to Wi-Fi\` 强调“正在动手去连网”的动作。\n\n💡 小思考：如果把句首的 \`Technology-enabled\` 还原成完整从句，主语是谁呀？`;
    }
    if (q.includes('wherever') || q.includes('no matter')) {
      return `**结论**：这里**不能**换成 \`no matter where\`。\n\n**大白话理由**：\`no matter + 疑问词\` 只能引导**让步状语从句**（放句子外围，删掉不影响主干完整）；但本句的 \`wherever we want to be\` 紧跟在介词 \`to\` 后面，作**宾语从句**，相当于 \`any place where\`。\n\n**超短对比**：\n- ✅ 状语从句：\`Wherever / No matter where you go, I'll support you.\`\n- ✅ 宾语从句：\`Connect to wherever you want to be.\`（只能用 wherever）\n\n💡 小思考：试着把本句的 \`wherever\` 换成 \`any place where\` 读一遍，是不是瞬间顺畅了？`;
    }
    if (q.includes('断句') || q.includes('逗号') || q.includes('主干')) {
      return `**结论**：记住 **“去两头、找谓语、切连词”** 三步 3 秒断句法！\n\n**大白话步骤**：\n1. **去两头**：句首/句尾逗号隔开的 \`-ed / -ing / 介词短语\` 先用括号括起来；\n2. **找谓语**：找剩下部分里“没有 \`to\`、没有 \`-ing\`、不在从句里”的那个核心动词（本句就是 \`are\`）；\n3. **切连词**：看到 \`that / which / who / wherever / while\` 就画一条斜杠 \`/\`，从句单独看。\n\n💡 提示：点击右上角「模型设置」配置 API Key 后，我可以针对你的任何个性化疑问实时解答哦！`;
    }
    return `针对你关注的 **「${focusedNodeLabel || '当前长难句'}」**：\n\n**核心思路**：先抓住主干（切换到上方「① 只看主干」视图），确认主语和核心谓语，再把修饰语按“谁发出动作 / 修饰哪个词”的逻辑挂回去。\n\n💡 当前处于**离线演示模式**；点击右上角「模型设置」填入 DeepSeek / 通义千问 / 智谱 / OpenAI API Key，即可解锁针对任意句子的全量 AI 实时追问对话！`;
  }

  const summary = `难度:${analysis.difficulty}/5；难点:${analysis.difficultyReason}；流畅译文:${analysis.translation.smooth}`;
  const sysPrompt = buildTutorSystemPrompt(analysis.sentence, focusedNodeLabel, summary);
  const messages = [
    { role: 'system', content: sysPrompt },
    ...history.slice(-6),
    { role: 'user', content: question },
  ];

  return callAiTask(
    config,
    'tutor',
    {
      sentence: analysis.sentence,
      focusedNode: focusedNodeLabel,
      analysisSummary: summary,
      question,
      history: history.slice(-6),
    },
    messages,
    { temperature: 0.4 }
  );
}

/**
 * 句型仿写批改
 */
export async function evaluateImitation(
  studentSentence: string,
  analysis: SentenceAnalysis,
  config: ModelConfig
): Promise<ImitationFeedback> {
  if (!hasAvailableAI(config)) {
    const hasComma = studentSentence.includes(',');
    const wordCount = studentSentence.trim().split(/\s+/).length;
    return {
      score: hasComma && wordCount >= 8 ? 86 : 75,
      structureMatched: hasComma,
      praise: hasComma
        ? '很棒！你已经尝试用逗号分隔出清晰的层次结构，迈出了模仿长难句骨架的第一步。'
        : '句意表达很清晰，词汇选择也比较贴近日常主题！',
      issues: hasComma
        ? []
        : [
            {
              original: studentSentence,
              suggestion: '尝试在句首或句尾加上一个分词短语或从句支架，并用逗号隔开。',
              reason: '这样能更好地贴合本句提炼出的“万能写作骨架”。',
            },
          ],
      polishedVersion: studentSentence.trim().endsWith('.')
        ? studentSentence.trim()
        : `${studentSentence.trim()}.`,
      encouragement:
        '离线模式仅做基础结构检查；配置右上角大模型 API Key 后，可获得逐词语法纠错与地道润色建议！',
    };
  }

  const sysPrompt = buildImitationFeedbackPrompt(
    analysis.sentence,
    analysis.rewrites.template.pattern,
    analysis.rewrites.template.formula
  );

  const raw = await callAiTask(
    config,
    'imitation',
    {
      sentence: analysis.sentence,
      pattern: analysis.rewrites.template.pattern,
      formula: analysis.rewrites.template.formula,
      studentSentence,
    },
    [
      { role: 'system', content: sysPrompt },
      { role: 'user', content: `我的仿写句子是：${studentSentence}` },
    ],
    { jsonMode: true, temperature: 0.3 }
  );

  return JSON.parse(extractJson(raw)) as ImitationFeedback;
}

/**
 * 读后微思辨轻点评（核验原文理解准确性 + 回应“带着问题读” + 语言润色）
 */
export async function evaluateReflection(
  studentResponse: string,
  passageTitle: string,
  promptZh: string,
  keyExpressions: string[],
  passageContext: string,
  config: ModelConfig
): Promise<ReflectionFeedback> {
  const cleanResponse = studentResponse.trim();
  const cleanExprs = keyExpressions
    .map((e) => e.split(/[·•—–-]/)[0].trim())
    .filter((e) => e.length >= 3);
  const usedLocal = cleanExprs.filter((expr) =>
    cleanResponse.toLowerCase().includes(expr.toLowerCase())
  );

  if (!hasAvailableAI(config)) {
    const polished =
      cleanResponse.endsWith('.') || cleanResponse.endsWith('!') || cleanResponse.endsWith('?')
        ? cleanResponse
        : `${cleanResponse}.`;
    return {
      clarityPraise:
        '离线模式提示：已记录你的观点；连接在线大模型后，助教将对照原文事实为你核验理解准确性并给出针对性纠偏与润色。',
      polishedVersion: polished,
      expressionTip:
        usedLocal.length > 0
          ? `你自然迁移了本篇高分表达「${usedLocal.join(' / ')}」，下次可再补一句原文依据让论证更扎实。`
          : cleanExprs[0]
            ? `可尝试在观点中融入本篇高分表达「${cleanExprs[0]}」，让表达更贴近外刊语境。`
            : '可以加上 because / while / for example 等衔接词，让观点与原文事实衔接更紧密。',
      usedExpressions: usedLocal,
    };
  }

  const sysPrompt = `你是严谨又温和的大学英语阅读与思辨伴学助教。学生刚读完英文外刊《${passageTitle}》，针对导读问题「${promptZh}」写下了 1–2 句简短英文回答。

【原文主旨与核心内容摘录】：
${passageContext.slice(0, 1400)}

【本篇可供迁移的高分表达】：${cleanExprs.join(', ') || '无'}

请严格按以下要求评估，输出紧凑 JSON（不要盲目夸奖！必须先核对学生是否读懂了原文）：
1. "clarityPraise"（原文理解与观点核验，60字以内）：
   - 先对照【原文主旨与核心内容】核验学生的回答是否理解准确、是否切题：
   - 若理解准确：明确点出学生抓住了原文哪一核心事实/逻辑，并肯定其思考角度；
   - 若存在误读、偏题或事实理解偏差：必须温和且明确地指出偏差，并用一句话说明原文实际表达的核心意思，切勿盲目附和。
2. "polishedVersion"：若学生理解准确，保留原意做 B1-B2 友好地道润色（1–2 句）；若理解明显偏离原文，给出紧扣原文主旨且保留其表达框架的示范修正句。
3. "expressionTip"：1 条具体可落地的语言纠偏或本篇高分表达迁移建议（45字以内）。
4. "usedExpressions"：["学生回答中成功用到的本篇高分表达英文短语，若无则空数组"]`;

  const raw = await callAiTask(
    config,
    'reflection',
    {
      text: passageTitle,
      question: promptZh,
      studentSentence: cleanResponse,
      pattern: cleanExprs.join(' | '),
      contextSentence: passageContext.slice(0, 1400),
    },
    [
      { role: 'system', content: sysPrompt },
      { role: 'user', content: `我的读后回答：${cleanResponse}` },
    ],
    { jsonMode: true, temperature: 0.3 }
  );

  const parsed = JSON.parse(extractJson(raw)) as Partial<ReflectionFeedback>;
  return {
    clarityPraise: parsed.clarityPraise || '已对照原文核验你的观点，切入角度清晰。',
    polishedVersion: parsed.polishedVersion || cleanResponse,
    expressionTip: parsed.expressionTip || '表达自然流畅，继续保持结合原文论据支撑观点的习惯。',
    usedExpressions: Array.isArray(parsed.usedExpressions) ? parsed.usedExpressions : usedLocal,
  };
}

/**
 * 图片 OCR 提取英文句子（需要支持视觉的模型）
 */
export async function extractTextFromImage(
  base64DataUrl: string,
  config: ModelConfig,
  mode: 'sentence' | 'passage' = 'sentence'
): Promise<string> {
  if (!hasAvailableAI(config)) {
    throw new Error(
      '图片识图功能需要配置支持视觉的大模型 API Key（如通义千问 qwen-vl-plus / 智谱 glm-4v-plus / OpenAI gpt-4o-mini）。请点击左下角「模型配置」进行设置。'
    );
  }

  const content = await callAiTask(
    config,
    mode === 'passage' ? 'ocr_passage' : 'ocr_sentence',
    { imageDataUrl: base64DataUrl },
    [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: mode === 'passage' ? PASSAGE_VISION_OCR_PROMPT : VISION_OCR_PROMPT,
          },
          { type: 'image_url', image_url: { url: base64DataUrl } },
        ],
      },
    ],
    { useVision: true, temperature: 0.1 }
  );

  return content.trim().replace(/^["']|["']$/g, '');
}

/**
 * 篇章伴读解析：分段、标注长难句、生成段落主旨与逻辑脉络
 */
export async function analyzePassage(
  title: string,
  rawText: string,
  config: ModelConfig
): Promise<PassageAnalysis> {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (normalized === SAMPLE_PASSAGE.rawText.trim()) {
    return SAMPLE_PASSAGE;
  }

  const rawParagraphs = normalized
    .split(/\n\s*\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0);

  const clausesRegex =
    /\b(which|that|who|whom|whose|wherever|whatever|although|though|while|whereas|because|unless|if|when|where)\b/gi;

  const paragraphs: PassageParagraph[] = rawParagraphs.map((pText, pIdx) => {
    const sents = pText
      .split(/(?<=[.!?])\s+(?=[A-Z"“'])/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    return {
      index: pIdx,
      roleLabel: pIdx === 0 ? '引入段' : pIdx === rawParagraphs.length - 1 ? '总结段' : `展开段 ${pIdx + 1}`,
      gistZh: '点击文中任意长难句，右侧将为你实时拆解句法主干与译文。',
      translationZh: undefined,
      sentences: sents.map((text, sIdx) => {
        const words = text.split(/\s+/).length;
        const commas = (text.match(/,/g) || []).length;
        const hits = (text.match(clausesRegex) || []).length;
        const difficulty = Math.min(5, Math.max(1, Math.round(words / 10 + commas * 0.55 + hits * 0.75)));
        const isComplex = difficulty >= 3 || words >= 20;
        const startsWithTurn = /^(However|Nevertheless|Yet|But|Therefore|Consequently|Ultimately)\b/i.test(text);
        return {
          id: `p${pIdx}-s${sIdx}`,
          paragraphIndex: pIdx,
          text,
          isComplex,
          isTopicSentence: sIdx === 0 || startsWithTurn,
          difficulty,
          tag: hits >= 2 ? '多从句嵌套' : commas >= 2 ? '多修饰/非谓语' : isComplex ? '长难句' : undefined,
        };
      }),
    };
  });

  const fallback: PassageAnalysis = {
    title: title || '导入的英文文章',
    rawText: normalized,
    summaryZh:
      '文章已按自然段加载完成，系统已自动标出长难句与 CEFR 生词。点击文中任意句子即可在右侧查看精析；配置右上角大模型 API 后可自动生成全文中文主旨、逐段大意与跨句指代。',
    logicFlow: paragraphs.map(
      (p) => `第 ${p.index + 1} 段 · ${p.roleLabel}（含 ${p.sentences.length} 句，其中长难句 ${p.sentences.filter((s) => s.isComplex).length} 句）`
    ),
    crossReferences: [],
    paragraphs,
  };

  if (!hasAvailableAI(config)) {
    return fallback;
  }

  try {
    const prompt = `你是大学英语篇章伴读助手。请分析这篇英文文章（共 ${paragraphs.length} 段），严格返回合法 JSON：
{
  "summaryZh": "2句以内的全文核心中文主旨",
  "logicFlow": ["第1段：简短逻辑概括", "第2段：..."],
  "crossReferences": [{ "expression": "文中跨句指代词(如 This trend)", "refersTo": "指代前文具体内容" }],
  "paragraphMeta": [{ "index": 0, "roleLabel": "2-4字功能标签如背景引入/转折论证", "gistZh": "一句话中文段意" }]
}`;
    const raw = await callAiTask(
      config,
      'analyze_passage',
      { text: normalized.slice(0, 6000), paragraphCount: paragraphs.length },
      [
        { role: 'system', content: prompt },
        { role: 'user', content: normalized.slice(0, 6000) },
      ],
      { jsonMode: true, temperature: 0.25 }
    );
    const parsed = JSON.parse(extractJson(raw));
    const metaMap = new Map<number, { roleLabel?: string; gistZh?: string }>();
    if (Array.isArray(parsed.paragraphMeta)) {
      parsed.paragraphMeta.forEach((m: { index: number; roleLabel?: string; gistZh?: string }) => {
        metaMap.set(m.index, m);
      });
    }

    return {
      ...fallback,
      summaryZh: parsed.summaryZh || fallback.summaryZh,
      logicFlow: Array.isArray(parsed.logicFlow) && parsed.logicFlow.length > 0 ? parsed.logicFlow : fallback.logicFlow,
      crossReferences: Array.isArray(parsed.crossReferences) ? parsed.crossReferences : [],
      paragraphs: paragraphs.map((p) => {
        const m = metaMap.get(p.index);
        return {
          ...p,
          roleLabel: m?.roleLabel || p.roleLabel,
          gistZh: m?.gistZh || p.gistZh,
        };
      }),
    };
  } catch {
    return fallback;
  }
}

/**
 * 按需翻译单个段落（避免整篇机翻导致学生不读英文）
 */
export async function translateParagraph(
  paragraphText: string,
  config: ModelConfig
): Promise<string> {
  if (!hasAvailableAI(config)) {
    return '当前处于离线演示模式；点击左下角「模型配置」接入 DeepSeek / 通义千问 / 智谱 / OpenAI 后，即可按需生成任意导入文章的流畅段落译文。';
  }
  const res = await callAiTask(
    config,
    'translate_paragraph',
    { text: paragraphText },
    [
      {
        role: 'system',
        content: '你是专业英语翻译助教，请将以下英文段落翻译为自然、准确、通顺的中文，仅输出中文译文，不要附加任何说明。',
      },
      { role: 'user', content: paragraphText },
    ],
    { temperature: 0.25 }
  );
  return res.trim();
}

/**
 * 为当前篇章生成 2 道六级/考研风格理解自测题（带原文定位句与同义替换对照）
 */
export async function generatePassageQuiz(
  passage: PassageAnalysis,
  config: ModelConfig
): Promise<PassageQuizQuestion[]> {
  if (passage.quiz && passage.quiz.length > 0) {
    return passage.quiz;
  }

  const allSents = passage.paragraphs.flatMap((p) => p.sentences);
  if (!hasAvailableAI(config)) {
    const firstEvidence = allSents.find((s) => s.isTopicSentence) || allSents[0];
    return [
      {
        id: 'offline-q1',
        type: '主旨/细节定位提示',
        question: '接入大模型 API 后，系统将基于你导入的这篇文章实时生成 2 道六级/考研风格理解自测题（含原文定位高亮与同义替换对照）。',
        options: [
          'A. 点击左下角「模型配置」接入 DeepSeek / 通义千问 / 智谱 / OpenAI',
          'B. 或先体验内置示例文章的完整 2 道六级/考研模拟题',
        ],
        answerIndex: 0,
        evidenceSentenceId: firstEvidence?.id || 'p0-s0',
        paraphrases: [],
        explanation: '配置在线大模型后即可为任意导入文章实时出题并精准定位原文依据。',
      },
    ];
  }

  const numberedText = allSents.map((s) => `[${s.id}] ${s.text}`).join('\n');
  const prompt = `你是大学英语四六级（CET-4/CET-6）原创仿真阅读命题专家。请基于带编号的英文文章，命制 2 道高质量原创英文四选一理解题（第1题为“细节同义替换/推理题”，第2题为“主旨/作者态度题”）。
要求：正确选项须同义转述、四项长度均衡；干扰项采用真实四六级设错机制（偷换焦点、概念替换、范围过大/过小、因果倒置、误把让步当立场、过度推断），explanation 点出定位句、同义替换与干扰项设错类型。
严格返回合法 JSON：
{
  "quiz": [
    {
      "id": "q1",
      "type": "细节同义替换题",
      "question": "英文题干",
      "options": ["A. ...", "B. ...", "C. ...", "D. ..."],
      "answerIndex": 1,
      "evidenceSentenceId": "对应的原文句子id如 p1-s1",
      "paraphrases": [
        { "original": "原文表达", "option": "正确选项中的同义替换表达" }
      ],
      "explanation": "简明中文解题思路（指出定位句与同义替换）"
    }
  ]
}`;

  const raw = await callAiTask(
    config,
    'passage_quiz',
    { text: numberedText.slice(0, 6000) },
    [
      { role: 'system', content: prompt },
      { role: 'user', content: numberedText.slice(0, 6000) },
    ],
    { jsonMode: true, temperature: 0.3 }
  );

  const parsed = JSON.parse(extractJson(raw));
  return Array.isArray(parsed.quiz) ? parsed.quiz : [];
}

/**
 * 为当前篇章生成 3 道六级/考研风格「语境选词填空」题
 */
export async function generatePassageCloze(
  passage: PassageAnalysis,
  config: ModelConfig
): Promise<PassageClozeQuestion[]> {
  if (passage.clozeQuiz && passage.clozeQuiz.length > 0) {
    return passage.clozeQuiz;
  }

  const allSents = passage.paragraphs.flatMap((p) => p.sentences);

  // Build offline fallback cloze items directly from verified CEFR words in the passage
  const buildOfflineCloze = (): PassageClozeQuestion[] => {
    const picked: PassageClozeQuestion[] = [];
    const usedLemmas = new Set<string>();
    const dictPool = Object.values(CEFR_DICTIONARY);

    for (const s of allSents) {
      if (picked.length >= 3) break;
      const words = s.text.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) || [];
      for (const w of words) {
        const meta = lookupCefrWord(w);
        if (meta && CEFR_ORDER[meta.cefr] >= CEFR_ORDER.B2 && !usedLemmas.has(meta.lemma)) {
          usedLemmas.add(meta.lemma);
          const distractors = dictPool
            .filter((d) => d.lemma !== meta.lemma && d.pos === meta.pos)
            .slice(0, 3)
            .map((d) => d.lemma);
          while (distractors.length < 3) {
            const extra = dictPool.find((d) => d.lemma !== meta.lemma && !distractors.includes(d.lemma));
            if (!extra) break;
            distractors.push(extra.lemma);
          }
          const options = [w, ...distractors].sort((a, b) => a.localeCompare(b));
          const blanked = s.text.replace(new RegExp(`\\b${w}\\b`), '_____');
          picked.push({
            id: `off-clz-${picked.length + 1}`,
            targetWord: w,
            cefr: meta.cefr,
            pos: meta.pos,
            meaning: meta.meaning,
            sentenceWithBlank: blanked,
            options,
            clue: `结合上下文语境与词性（${meta.pos}），此处应填入表示“${meta.meaning}”的 ${w}。`,
            evidenceSentenceId: s.id,
          });
          break;
        }
      }
    }
    return picked;
  };

  if (!hasAvailableAI(config)) {
    return buildOfflineCloze();
  }

  try {
    const numberedText = allSents.map((s) => `[${s.id}] ${s.text}`).join('\n');
    const prompt = `你是大学英语四六级词汇迁移命题专家。请从这篇英文文章挑选 3 个最具学习价值的 B2/C1 核心词，命制 3 道词汇迁移测验题：
【铁律：严禁照抄原文原句挖空！】
- 第 1–2 题（全新语境搭配填空）：用目标词编写全新的校园/科研/日常生活语境句并挖空 "_____"；
- 第 3 题（语境同义替换/熟词僻义）：围绕文中 1 个核心词在原文中的语境义，编写同义改写新句并挖空 "_____"。
严格返回合法 JSON：
{
  "clozeQuiz": [
    {
      "id": "clz-1",
      "targetWord": "正确答案单词(需与options中某项完全一致)",
      "cefr": "B2|C1|C2",
      "pos": "v./adj./adv./n.",
      "meaning": "简洁中文释义",
      "sentenceWithBlank": "全新迁移英文语境句（严禁照抄原文，包含 _____）",
      "options": ["词1", "词2", "词3", "词4"],
      "clue": "【新语境搭配/同义替换】一句指出用法与搭配线索的大白话解析",
      "evidenceSentenceId": "该词在原文出现的句子id如 p1-s0"
    }
  ]
}`;
    const raw = await callAiTask(
      config,
      'passage_cloze',
      { text: numberedText.slice(0, 6000) },
      [
        { role: 'system', content: prompt },
        { role: 'user', content: numberedText.slice(0, 6000) },
      ],
      { jsonMode: true, temperature: 0.35 }
    );
    const parsed = JSON.parse(extractJson(raw));
    if (Array.isArray(parsed.clozeQuiz) && parsed.clozeQuiz.length > 0) {
      return parsed.clozeQuiz;
    }
  } catch {
    // Fallback to offline generator
  }
  return buildOfflineCloze();
}

const WORD_CACHE_KEY = 'clausemind_word_cache_v3';
const memoryWordCache = new Map<string, CefrWordMeta>();
const inflightWordLookups = new Map<string, Promise<CefrWordMeta>>();

function readPersistentWordCache(): Record<string, CefrWordMeta> {
  try {
    const raw = localStorage.getItem(WORD_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getCachedWordMeta(wordKey: string): CefrWordMeta | null {
  if (memoryWordCache.has(wordKey)) {
    return memoryWordCache.get(wordKey)!;
  }
  const store = readPersistentWordCache();
  const hit = store[wordKey];
  if (hit) {
    memoryWordCache.set(wordKey, hit);
    return hit;
  }
  return null;
}

function saveCachedWordMeta(keys: string[], meta: CefrWordMeta): void {
  const store = readPersistentWordCache();
  for (const k of keys) {
    const norm = k.trim().toLowerCase();
    if (!norm) continue;
    memoryWordCache.set(norm, meta);
    store[norm] = meta;
  }
  // Keep cache bounded to 1500 entries
  const entries = Object.entries(store);
  const trimmed = entries.length > 1500 ? Object.fromEntries(entries.slice(-1500)) : store;
  try {
    localStorage.setItem(WORD_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * 右侧面板点击查词：
 * 1) 优先匹配内置 CEFR 权威词典（0ms）；
 * 2) 其次命中浏览器永久本地缓存（查过一次永不再调 API，0ms）；
 * 3) 仅首次未命中时按需调大模型返回精准释义与简短例句并永久缓存。
 */
export async function lookupWordDetail(
  word: string,
  contextSentence: string,
  config: ModelConfig
): Promise<CefrWordMeta> {
  const local = lookupCefrWord(word);
  if (local) return local;

  const clean = word.replace(/^[^a-zA-Z]+|[^a-zA-Z-]+$/g, '');
  const lowerKey = clean.toLowerCase();
  if (!lowerKey) {
    return {
      lemma: word,
      cefr: 'B1',
      pos: 'word',
      phonetic: '',
      meaning: '无法识别该词条',
      exampleEn: contextSentence,
      exampleZh: '',
    };
  }

  // Hit persistent local cache (instant 0ms, zero API cost)
  const cached = getCachedWordMeta(lowerKey);
  if (cached) return cached;

  if (!hasAvailableAI(config)) {
    return {
      lemma: lowerKey,
      cefr: 'B1',
      pos: 'word',
      phonetic: '',
      meaning: '暂未收录于内置词库；配置左下角模型 API 后查过一次将自动永久缓存。',
      exampleEn: contextSentence,
      exampleZh: '（以上为当前文章中的原句语境）',
    };
  }

  // Deduplicate concurrent clicks on the same word
  if (inflightWordLookups.has(lowerKey)) {
    return inflightWordLookups.get(lowerKey)!;
  }

  const reqPromise = (async (): Promise<CefrWordMeta> => {
    try {
      const prompt = `你是权威牛津英语学习词典助手。请给出单词尽量完整的全部常见词性与主要中文含义、3-4 个英文同义替换词、3 组高频常见搭配以及 1 句简短通用双语例句（10-14词）。严格返回紧凑 JSON：
{"lemma":"词元","cefr":"A1|A2|B1|B2|C1|C2","pos":"n. / v.","phonetic":"英 /.../ 美 /.../","meaning":"尽量包含全部常见词性与含义","synonyms":["近义词1","近义词2","近义词3"],"collocations":[{"en":"搭配1","zh":"中文"},{"en":"搭配2","zh":"中文"},{"en":"搭配3","zh":"中文"}],"exampleEn":"简短通用例句","exampleZh":"中文译文"}`;
      const raw = await callAiTask(
        config,
        'lookup_word',
        { word: clean, contextSentence: contextSentence.slice(0, 240) },
        [
          { role: 'system', content: prompt },
          { role: 'user', content: `词：${clean}\n句：${contextSentence.slice(0, 240)}` },
        ],
        { jsonMode: true, temperature: 0.1 }
      );
      const parsed = JSON.parse(extractJson(raw));
      const validLevels: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
      const cefr: CefrLevel = validLevels.includes(parsed.cefr) ? parsed.cefr : 'B1';
      const synonyms = Array.isArray(parsed.synonyms)
        ? parsed.synonyms
            .filter((s: unknown) => typeof s === 'string' && s.trim().length > 0)
            .slice(0, 5)
            .map((s: string) => s.trim())
        : undefined;
      const collocations = Array.isArray(parsed.collocations)
        ? parsed.collocations
            .filter((c: { en?: unknown; zh?: unknown }) => c && typeof c.en === 'string')
            .slice(0, 4)
            .map((c: { en: string; zh?: string }) => ({ en: c.en.trim(), zh: String(c.zh || '').trim() }))
        : undefined;
      const meta: CefrWordMeta = {
        lemma: parsed.lemma || lowerKey,
        cefr,
        pos: parsed.pos || 'word',
        phonetic: parsed.phonetic || '',
        meaning: parsed.meaning || '暂无释义',
        synonyms,
        collocations,
        exampleEn: parsed.exampleEn || contextSentence,
        exampleZh: parsed.exampleZh || '',
      };
      // Permanently cache under both surface form and lemma
      saveCachedWordMeta([lowerKey, meta.lemma], meta);
      return meta;
    } catch {
      return {
        lemma: lowerKey,
        cefr: 'B1',
        pos: 'word',
        phonetic: '',
        meaning: '查询失败，请检查模型 API 配置。',
        exampleEn: contextSentence,
        exampleZh: '',
      };
    } finally {
      inflightWordLookups.delete(lowerKey);
    }
  })();

  inflightWordLookups.set(lowerKey, reqPromise);
  return reqPromise;
}

/**
 * 将英文篇章段落转为结构化 PassageParagraph[]
 */
export function buildParagraphsFromTexts(
  rawParagraphs: Array<{ text: string; translationZh?: string }>,
  prefix = 'adp'
): PassageParagraph[] {
  const clausesRegex =
    /\b(which|that|who|whom|whose|wherever|whatever|although|though|while|whereas|because|unless|if|when|where)\b/gi;

  return rawParagraphs.map((item, pIdx) => {
    const cleanText = item.text.replace(/\s+/g, ' ').trim();
    const sents = cleanText
      .split(/(?<=[.!?])\s+(?=[A-Z"“'])/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    return {
      index: pIdx,
      roleLabel:
        pIdx === 0
          ? '引入段'
          : pIdx === rawParagraphs.length - 1
            ? '总结段'
            : `展开段 ${pIdx + 1}`,
      gistZh: '',
      translationZh: item.translationZh,
      sentences: sents.map((text, sIdx) => {
        const words = text.split(/\s+/).length;
        const commas = (text.match(/,/g) || []).length;
        const hits = (text.match(clausesRegex) || []).length;
        const difficulty = Math.min(
          5,
          Math.max(1, Math.round(words / 10 + commas * 0.55 + hits * 0.75))
        );
        const isComplex = difficulty >= 3 || words >= 20;
        const startsWithTurn =
          /^(However|Nevertheless|Yet|But|Therefore|Consequently|Ultimately)\b/i.test(text);
        return {
          id: `${prefix}-p${pIdx}-s${sIdx}`,
          paragraphIndex: pIdx,
          text,
          isComplex,
          isTopicSentence: sIdx === 0 || startsWithTurn,
          difficulty,
          tag:
            hits >= 2
              ? '多从句嵌套'
              : commas >= 2
                ? '多修饰/非谓语'
                : isComplex
                  ? '长难句'
                  : undefined,
        };
      }),
    };
  });
}

/**
 * AI 一键阶梯难度自适应（四级 ↔ 六级 ↔ 原版）
 * 优先命中文章内置的分级版本（0ms 秒切），未内置时通过安全后端 /api/ai 或自定义 Key 实时改写
 */
export async function adaptPassageDifficulty(
  passage: PassageAnalysis,
  targetLevel: 'b1' | 'b2',
  config: ModelConfig
): Promise<AdaptedPassageVersion> {
  const prebuilt = passage.adaptedVersions?.[targetLevel];
  if (prebuilt && prebuilt.paragraphs.length > 0) {
    return prebuilt;
  }

  if (!hasAvailableAI(config)) {
    throw new Error(
      '当前为自定义导入文章且未连接在线模型：请点击左下角「模型配置」接入 API，或在主题导览体验已内置四级/六级/原版三级版本的精选文章。'
    );
  }

  const fullText = passage.paragraphs
    .map((p) => p.sentences.map((s) => s.text).join(' '))
    .join('\n\n')
    .slice(0, 6500);

  const targetWords = sampleThemeTextbookWords(passage.themeDomain, 12);
  const vocabHint =
    targetWords.length > 0
      ? `\n候选课本核心词（仅在语境完全自然贴合时择优融入 3-5 个替换同义表达，切勿生硬凑词）：${targetWords.join(', ')}`
      : '';

  const levelGuide =
    targetLevel === 'b1'
      ? '大学英语四级难度：拆分多层复杂从句为清晰句子，替换超纲低频词为四级核心高频词，保留全部原观点与事实。'
      : '大学英语六级难度：保留常见从句与六级核心学术词汇，适度简化极生僻表达与晦涩倒装，保持地道书面语感。';

  const directPrompt = `你是大学英语分级阅读改写专家。请将输入的英文文章逐段改写为【${levelGuide}】，保持相同段落数与顺序，严格返回 JSON：
{
  "noteZh": "一句话概括本次难度调整策略",
  "paragraphs": [{ "text": "改写后英文段落", "translationZh": "对应中文译文" }]
}${vocabHint}`;

  const raw = await callAiTask(
    config,
    'adapt_difficulty',
    { text: fullText, targetLevel, targetWords },
    [
      { role: 'system', content: directPrompt },
      { role: 'user', content: fullText },
    ],
    { jsonMode: true, temperature: 0.3 }
  );

  const parsed = JSON.parse(extractJson(raw));
  if (!Array.isArray(parsed.paragraphs) || parsed.paragraphs.length === 0) {
    throw new Error('模型未返回有效的分级改写段落，请重试。');
  }

  return {
    level: targetLevel,
    noteZh:
      parsed.noteZh ||
      (targetLevel === 'b1'
        ? '四级难度版：已拆分多层长难从句并替换为四级核心高频词。'
        : '六级难度版：已适度简化超纲低频词，保留六级地道书面表达。'),
    paragraphs: buildParagraphsFromTexts(parsed.paragraphs, targetLevel),
  };
}

export interface VocabDrillQuestion {
  id: string;
  targetWord: string;
  meaning: string;
  sentenceWithBlank: string;
  translationZh?: string;
  options: string[];
  clue: string;
}

export interface VocabSentenceCheckResult {
  passed: boolean;
  score: number;
  feedbackZh: string;
  polishedEn: string;
  collocationTip: string;
}

/**
 * 生词本专属微测验：基于学生自己收藏的待复习生词生成 3 道全新迁移语境填空题
 */
export async function generateVocabBookDrill(
  words: Array<{ word: string; pos: string; meaning: string }>,
  config: ModelConfig
): Promise<VocabDrillQuestion[]> {
  const targetList = words.slice(0, 3);
  if (targetList.length === 0) return [];

  const dictPool = Object.values(CEFR_DICTIONARY);
  const buildOfflineDrill = (): VocabDrillQuestion[] =>
    targetList.map((item, idx) => {
      const dictHit = lookupCefrWord(item.word);
      const baseExample =
        dictHit?.exampleEn ||
        `In college study, understanding how to use ${item.word} accurately is very helpful.`;
      const escaped = item.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const blanked = new RegExp(`\\b${escaped}[a-z]*\\b`, 'i').test(baseExample)
        ? baseExample.replace(new RegExp(`\\b${escaped}[a-z]*\\b`, 'i'), '_____')
        : `Students should practice using _____ (${item.meaning}) naturally in writing.`;
      const distractors = dictPool
        .filter((d) => d.lemma.toLowerCase() !== item.word.toLowerCase())
        .slice(idx * 3, idx * 3 + 3)
        .map((d) => d.lemma);
      const options = [item.word, ...distractors].sort((a, b) => a.localeCompare(b));
      return {
        id: `vd-off-${idx + 1}`,
        targetWord: item.word,
        meaning: item.meaning,
        sentenceWithBlank: blanked,
        translationZh: dictHit?.exampleZh || '',
        options,
        clue: `结合语境与词性（${item.pos}），此处需填入表示“${item.meaning}”的 ${item.word}。`,
      };
    });

  if (!hasAvailableAI(config)) {
    return buildOfflineDrill();
  }

  try {
    const wordPromptText = targetList
      .map((w, i) => `${i + 1}. ${w.word} (${w.pos}) - ${w.meaning}`)
      .join('\n');
    const directPrompt = `你是大学英语词汇巩固命题助手。请用下列学生生词本中的目标词，命制 ${targetList.length} 道「全新迁移语境选词填空」题（每题 1 句 12-18 词的全新英文例句，目标词处用 "_____" 替代，4 个同词性选项含正确答案，附整句参考中文译文 translationZh 和大白话搭配提示 clue）。
严格返回 JSON：
{"questions":[{"id":"vd-1","targetWord":"正确答案","meaning":"中文释义","sentenceWithBlank":"含 _____ 的全新例句","translationZh":"填入答案后的整句中文译文","options":["词1","词2","词3","词4"],"clue":"搭配与语境线索"}]}`;
    const raw = await callAiTask(
      config,
      'vocab_drill',
      { text: wordPromptText },
      [
        { role: 'system', content: directPrompt },
        { role: 'user', content: wordPromptText },
      ],
      { jsonMode: true, temperature: 0.35 }
    );
    const parsed = JSON.parse(extractJson(raw));
    if (Array.isArray(parsed.questions) && parsed.questions.length > 0) {
      return parsed.questions;
    }
  } catch {
    // Graceful fallback
  }
  return buildOfflineDrill();
}

/**
 * 生词本选词造句即时批改
 */
export async function checkVocabSentenceUsage(
  word: string,
  meaning: string,
  studentSentence: string,
  config: ModelConfig
): Promise<VocabSentenceCheckResult> {
  if (!hasAvailableAI(config)) {
    const used = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(
      studentSentence
    );
    return {
      passed: used && studentSentence.trim().split(/\s+/).length >= 5,
      score: used ? 85 : 65,
      feedbackZh: used
        ? `很棒！你已主动把 "${word}" 放进了完整英文句子里（接入在线大模型后可获得逐词语法与地道搭配批改）。`
        : `句子里似乎还没有用上目标词 "${word}"（${meaning}），试着把它放进句子再检查一次吧！`,
      polishedEn: studentSentence.trim().endsWith('.')
        ? studentSentence.trim()
        : `${studentSentence.trim()}.`,
      collocationTip: `${word}（${meaning}）`,
    };
  }

  const directPrompt = `你是温和精准的大学英语词汇用法助教。请检查学生使用目标词 "${word}"（${meaning}）造的英文句子，严格返回合法 JSON：
{"passed":true,"score":88,"feedbackZh":"肯定亮点+1个最关键的搭配/语法建议(60字内)","polishedEn":"微调后更地道的一版","collocationTip":"1个高频英文搭配及中文"}`;
  const raw = await callAiTask(
    config,
    'vocab_sentence_check',
    { word, studentSentence },
    [
      { role: 'system', content: directPrompt },
      { role: 'user', content: `目标生词：${word}\n学生造句：${studentSentence}` },
    ],
    { jsonMode: true, temperature: 0.25 }
  );
  const parsed = JSON.parse(extractJson(raw));
  return {
    passed: Boolean(parsed.passed),
    score: Number(parsed.score) || 82,
    feedbackZh: parsed.feedbackZh || '表达清晰，继续巩固该词的常见搭配。',
    polishedEn: parsed.polishedEn || studentSentence,
    collocationTip: parsed.collocationTip || `${word}（${meaning}）`,
  };
}
