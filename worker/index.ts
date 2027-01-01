import {
  AiAction,
  buildAdaptDifficultyPrompt,
  buildImitationPrompt,
  buildPassageAnalysisPrompt,
  buildTutorPrompt,
  SERVER_PROMPTS,
} from './prompts';

interface Fetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

interface Env {
  ASSETS: Fetcher;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
  LLM_VISION_MODEL?: string;
  ALLOW_RAW_CHAT?: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// Lightweight per-IP sliding window rate limiter (best-effort within worker isolate)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 50;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (ipHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 2000) {
    // Periodic cleanup to keep memory bounded
    for (const [k, v] of ipHits.entries()) {
      const valid = v.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (valid.length === 0) ipHits.delete(k);
      else ipHits.set(k, valid);
    }
  }
  return false;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function safeStr(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

interface AiRequestBody {
  action?: AiAction;
  text?: string;
  word?: string;
  contextSentence?: string;
  paragraphCount?: number;
  targetLevel?: 'b1' | 'b2';
  sentence?: string;
  focusedNode?: string;
  analysisSummary?: string;
  question?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  pattern?: string;
  formula?: string;
  studentSentence?: string;
  imageDataUrl?: string;
}

function buildMessagesForAction(body: AiRequestBody): {
  messages: Array<{ role: string; content: unknown }>;
  jsonMode: boolean;
  useVision: boolean;
  temperature: number;
  maxTokens?: number;
} | { error: string } {
  const action = body.action;
  if (!action) {
    return { error: '缺少必填参数 action' };
  }

  switch (action) {
    case 'analyze_sentence': {
      const text = safeStr(body.text, 1200);
      if (!text) return { error: '缺少待解析句子 text' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.analyze_sentence },
          { role: 'user', content: `请解析以下英语长难句：\n${text}` },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.2,
      };
    }

    case 'fast_clause': {
      const text = safeStr(body.text, 1200);
      if (!text) return { error: '缺少待拆解句子 text' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.fast_clause },
          { role: 'user', content: text },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.15,
      };
    }

    case 'triage_paragraph': {
      const text = safeStr(body.text, 6000);
      if (!text) return { error: '缺少段落文本 text' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.triage_paragraph },
          { role: 'user', content: text },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.2,
      };
    }

    case 'translate_paragraph': {
      const text = safeStr(body.text, 3000);
      if (!text) return { error: '缺少待翻译段落 text' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.translate_paragraph },
          { role: 'user', content: text },
        ],
        jsonMode: false,
        useVision: false,
        temperature: 0.25,
      };
    }

    case 'analyze_passage': {
      const text = safeStr(body.text, 7000);
      if (!text) return { error: '缺少篇章文本 text' };
      const count = Math.min(30, Math.max(1, Number(body.paragraphCount) || 3));
      return {
        messages: [
          { role: 'system', content: buildPassageAnalysisPrompt(count) },
          { role: 'user', content: text },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.25,
      };
    }

    case 'passage_quiz': {
      const text = safeStr(body.text, 7000);
      if (!text) return { error: '缺少篇章编号文本 text' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.passage_quiz },
          { role: 'user', content: text },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.3,
      };
    }

    case 'passage_cloze': {
      const text = safeStr(body.text, 7000);
      if (!text) return { error: '缺少篇章编号文本 text' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.passage_cloze },
          { role: 'user', content: text },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.3,
      };
    }

    case 'lookup_word': {
      const word = safeStr(body.word, 80);
      const contextSentence = safeStr(body.contextSentence, 260);
      if (!word) return { error: '缺少单词 word' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.lookup_word },
          { role: 'user', content: `词：${word}\n句：${contextSentence}` },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.1,
        maxTokens: 180,
      };
    }

    case 'adapt_difficulty': {
      const text = safeStr(body.text, 7000);
      const targetLevel = body.targetLevel === 'b1' ? 'b1' : 'b2';
      if (!text) return { error: '缺少待改写文章 text' };
      return {
        messages: [
          { role: 'system', content: buildAdaptDifficultyPrompt(targetLevel) },
          { role: 'user', content: text },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.3,
      };
    }

    case 'tutor': {
      const sentence = safeStr(body.sentence, 1200);
      const question = safeStr(body.question, 600);
      if (!sentence || !question) return { error: '缺少原句或提问内容' };
      const focusedNode = safeStr(body.focusedNode, 120);
      const analysisSummary = safeStr(body.analysisSummary, 600);
      const safeHistory = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
            .map((m) => ({ role: m.role, content: safeStr(m.content, 800) }))
        : [];
      return {
        messages: [
          { role: 'system', content: buildTutorPrompt(sentence, focusedNode, analysisSummary) },
          ...safeHistory,
          { role: 'user', content: question },
        ],
        jsonMode: false,
        useVision: false,
        temperature: 0.4,
      };
    }

    case 'imitation': {
      const sentence = safeStr(body.sentence, 1200);
      const studentSentence = safeStr(body.studentSentence, 800);
      if (!sentence || !studentSentence) return { error: '缺少原句或学生仿写句' };
      const pattern = safeStr(body.pattern, 200);
      const formula = safeStr(body.formula, 200);
      return {
        messages: [
          { role: 'system', content: buildImitationPrompt(sentence, pattern, formula) },
          { role: 'user', content: `我的仿写句子是：${studentSentence}` },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.3,
      };
    }

    case 'ocr_sentence':
    case 'ocr_passage': {
      const imageDataUrl =
        typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
      if (!imageDataUrl.startsWith('data:image/') || imageDataUrl.length > 10_000_000) {
        return { error: '图片格式无效或体积超出 10MB 限制' };
      }
      return {
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text:
                  action === 'ocr_passage'
                    ? SERVER_PROMPTS.ocr_passage
                    : SERVER_PROMPTS.ocr_sentence,
              },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
        jsonMode: false,
        useVision: true,
        temperature: 0.1,
      };
    }

    default:
      return { error: `不支持的操作类型: ${String(action)}` };
  }
}

async function callUpstreamLlm(
  env: Env,
  params: {
    messages: Array<{ role: string; content: unknown }>;
    jsonMode: boolean;
    useVision: boolean;
    temperature: number;
    maxTokens?: number;
  }
): Promise<Response> {
  const endpoint = `${env.LLM_BASE_URL!.replace(/\/+$/, '')}/chat/completions`;
  const targetModel = params.useVision
    ? env.LLM_VISION_MODEL || env.LLM_MODEL!
    : env.LLM_MODEL!;

  const upstreamBody: Record<string, unknown> = {
    model: targetModel,
    messages: params.messages,
    temperature: params.temperature,
  };
  if (params.jsonMode) {
    upstreamBody.response_format = { type: 'json_object' };
  }
  if (typeof params.maxTokens === 'number') {
    upstreamBody.max_tokens = params.maxTokens;
  }

  try {
    const upstreamRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.LLM_API_KEY!.trim()}`,
      },
      body: JSON.stringify(upstreamBody),
    });

    const text = await upstreamRes.text();
    if (!upstreamRes.ok) {
      return jsonResponse(
        { error: `上游模型接口返回 ${upstreamRes.status}: ${text.slice(0, 240)}` },
        upstreamRes.status
      );
    }

    return new Response(text, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...CORS_HEADERS,
      },
    });
  } catch (err) {
    return jsonResponse(
      { error: `服务端转发请求失败: ${err instanceof Error ? err.message : '网络异常'}` },
      502
    );
  }
}

async function handleApiAi(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method === 'GET') {
    const configured = Boolean(env.LLM_API_KEY && env.LLM_BASE_URL && env.LLM_MODEL);
    return jsonResponse({
      configured,
      model: configured ? env.LLM_MODEL : null,
      hasVision: Boolean(configured && (env.LLM_VISION_MODEL || env.LLM_MODEL)),
      secured: true,
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }

  if (!env.LLM_API_KEY || !env.LLM_BASE_URL || !env.LLM_MODEL) {
    return jsonResponse(
      { error: '服务端暂未配置内置大模型环境变量，请点击左下角填写自定义 API Key。' },
      503
    );
  }

  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  if (isRateLimited(clientIp)) {
    return jsonResponse(
      { error: '请求过于频繁，请稍候几分钟再试，或在左下角配置个人 API Key。' },
      429
    );
  }

  let body: AiRequestBody;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: '请求体 JSON 格式无效' }, 400);
  }

  const built = buildMessagesForAction(body);
  if ('error' in built) {
    return jsonResponse({ error: built.error }, 400);
  }

  return callUpstreamLlm(env, built);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/ai') {
      return handleApiAi(request, env);
    }
    if (url.pathname === '/api/chat') {
      // Keep GET health check backward-compatible; block arbitrary raw message proxying by default
      if (request.method === 'GET' || request.method === 'OPTIONS') {
        return handleApiAi(request, env);
      }
      if (env.ALLOW_RAW_CHAT !== 'true') {
        return jsonResponse(
          { error: '安全策略已升级：请通过专用业务接口 /api/ai 调用教学智能体能力。' },
          403
        );
      }
    }
    return env.ASSETS.fetch(request);
  },
};
