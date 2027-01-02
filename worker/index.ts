import {
  AiAction,
  buildAdaptDifficultyPrompt,
  buildImitationPrompt,
  buildPassageAnalysisPrompt,
  buildReflectionPrompt,
  buildTutorPrompt,
  SERVER_PROMPTS,
} from './prompts';
import {
  batchCreateStudentsInSupabase,
  getSharedAiCache,
  isSupabaseConfigured,
  listArticlesFromSupabase,
  patchArticleRow,
  setSharedAiCache,
  sha256Hex,
  StudentImportRow,
  SupabaseEnv,
  verifyTeacherAuth,
} from './supabaseRest';
import { FetcherEnv, runScheduledArticlePipeline } from './fetcher';

interface Fetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface Env extends SupabaseEnv, FetcherEnv {
  ASSETS: Fetcher;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
  LLM_VISION_MODEL?: string;
  ALLOW_RAW_CHAT?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Teacher-Code',
};

const CACHEABLE_ACTIONS = new Set<AiAction>([
  'lookup_word',
  'fast_clause',
  'translate_paragraph',
  'adapt_difficulty',
  'passage_quiz',
  'passage_cloze',
]);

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
    for (const [k, v] of ipHits.entries()) {
      const valid = v.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (valid.length === 0) ipHits.delete(k);
      else ipHits.set(k, valid);
    }
  }
  return false;
}

function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function safeStr(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

interface AiRequestBody {
  action?: AiAction;
  articleId?: string;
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

function buildMessagesForAction(body: AiRequestBody):
  | {
      messages: Array<{ role: string; content: unknown }>;
      jsonMode: boolean;
      useVision: boolean;
      temperature: number;
      maxTokens?: number;
      cacheSignature?: string;
    }
  | { error: string } {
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
        cacheSignature: `fast_clause:${text.toLowerCase()}`,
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
        cacheSignature: `translate:${text}`,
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
        cacheSignature: `quiz:${text.slice(0, 600)}`,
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
        temperature: 0.35,
        cacheSignature: `cloze_v2:${text.slice(0, 600)}`,
      };
    }

    case 'vocab_drill': {
      const text = safeStr(body.text, 1500);
      if (!text) return { error: '缺少目标生词列表 text' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.vocab_drill },
          { role: 'user', content: text },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.35,
      };
    }

    case 'vocab_sentence_check': {
      const word = safeStr(body.word, 80);
      const studentSentence = safeStr(body.studentSentence, 400);
      if (!word || !studentSentence) return { error: '缺少目标生词或学生造句' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.vocab_sentence_check },
          { role: 'user', content: `目标生词：${word}\n学生造句：${studentSentence}` },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.25,
      };
    }

    case 'lookup_word': {
      const word = safeStr(body.word, 80);
      const contextSentence = safeStr(body.contextSentence, 260);
      if (!word) return { error: '缺少单词 word' };
      return {
        messages: [
          { role: 'system', content: SERVER_PROMPTS.lookup_word },
          { role: 'user', content: `词：${word}\n语境句：${contextSentence}` },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.1,
        maxTokens: 360,
        cacheSignature: `word_v3:${word.toLowerCase()}`,
      };
    }

    case 'adapt_difficulty': {
      const text = safeStr(body.text, 7000);
      const targetLevel = body.targetLevel === 'b1' ? 'b1' : 'b2';
      const targetWords = Array.isArray(body.targetWords)
        ? body.targetWords
            .slice(0, 15)
            .map((w) => safeStr(w, 32))
            .filter(Boolean)
        : [];
      if (!text) return { error: '缺少待改写文章 text' };
      return {
        messages: [
          { role: 'system', content: buildAdaptDifficultyPrompt(targetLevel, targetWords) },
          { role: 'user', content: text },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.3,
        cacheSignature: `adapt_v2:${targetLevel}:${text.slice(0, 600)}`,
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

    case 'reflection': {
      const title = safeStr(body.text, 300);
      const promptZh = safeStr(body.question, 400);
      const studentSentence = safeStr(body.studentSentence, 1000);
      const keyExpressions = safeStr(body.pattern, 400);
      const passageContext = safeStr(body.contextSentence, 1500);
      if (!studentSentence) return { error: '缺少学生读后微思辨内容' };
      return {
        messages: [
          {
            role: 'system',
            content: buildReflectionPrompt(
              title || '外刊阅读',
              promptZh || '读后思考',
              keyExpressions,
              passageContext
            ),
          },
          { role: 'user', content: `我的读后回答：${studentSentence}` },
        ],
        jsonMode: true,
        useVision: false,
        temperature: 0.3,
      };
    }

    case 'ocr_sentence':
    case 'ocr_passage': {
      const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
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

async function handleApiAi(
  request: Request,
  env: Env,
  ctx?: ExecutionContext
): Promise<Response> {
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
      hasSharedCache: isSupabaseConfigured(env),
      hasGuardianKey: Boolean(env.GUARDIAN_API_KEY),
      supabaseUrl: env.SUPABASE_URL || env.VITE_SUPABASE_URL || null,
      supabaseAnonKey: env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || null,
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

  // 1. Check Supabase shared ai_cache first (0ms & 0 token cost!)
  let cacheKey: string | null = null;
  if (body.action && CACHEABLE_ACTIONS.has(body.action) && built.cacheSignature) {
    cacheKey = `${body.action}:${await sha256Hex(built.cacheSignature)}`;
    const cached = await getSharedAiCache(env, cacheKey);
    if (cached) {
      return jsonResponse(cached, 200, { 'X-Shared-Cache': 'HIT' });
    }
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

  const endpoint = `${env.LLM_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
  const targetModel = built.useVision
    ? env.LLM_VISION_MODEL || env.LLM_MODEL
    : env.LLM_MODEL;

  const upstreamBody: Record<string, unknown> = {
    model: targetModel,
    messages: built.messages,
    temperature: built.temperature,
  };
  if (built.jsonMode) {
    upstreamBody.response_format = { type: 'json_object' };
  }
  if (typeof built.maxTokens === 'number') {
    upstreamBody.max_tokens = built.maxTokens;
  }

  try {
    const upstreamRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.LLM_API_KEY.trim()}`,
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

    // 2. Async populate Supabase shared ai_cache on cache miss
    if (cacheKey && body.action) {
      try {
        const parsedResponse = JSON.parse(text);
        const writeTask = setSharedAiCache(env, {
          cacheKey,
          action: body.action,
          articleId: body.articleId,
          payload: parsedResponse,
        });
        if (ctx) ctx.waitUntil(writeTask);
        else await writeTask;
      } catch {
        // Ignore non-JSON cache write
      }
    }

    return new Response(text, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Shared-Cache': 'MISS',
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

async function handlePublicArticles(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }
  const [rows, hiddenCfg] = await Promise.all([
    listArticlesFromSupabase(env, true),
    getSharedAiCache(env, 'config:hidden_builtins'),
  ]);
  const hiddenBuiltinIds = Array.isArray((hiddenCfg as { ids?: string[] } | null)?.ids)
    ? (hiddenCfg as { ids: string[] }).ids
    : [];
  return jsonResponse({
    articles: rows,
    hiddenBuiltinIds,
    configured: isSupabaseConfigured(env),
  });
}

async function handleAdminRoutes(request: Request, env: Env, pathname: string): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const auth = await verifyTeacherAuth(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: '无教师权限：请先使用教师账号登录。' }, 403);
  }

  if (pathname === '/api/admin/articles' && request.method === 'GET') {
    const rows = await listArticlesFromSupabase(env, false);
    return jsonResponse({ articles: rows });
  }

  if (pathname === '/api/admin/fetch-now' && request.method === 'POST') {
    const summary = await runScheduledArticlePipeline(env);
    return jsonResponse(summary, summary.error ? 500 : 200);
  }

  if (pathname === '/api/admin/students/import' && request.method === 'POST') {
    let payload: { students?: StudentImportRow[] };
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: 'JSON 格式无效' }, 400);
    }
    const list = Array.isArray(payload.students) ? payload.students : [];
    if (list.length === 0) {
      return jsonResponse({ error: '学生名单为空' }, 400);
    }
    const summary = await batchCreateStudentsInSupabase(env, list);
    return jsonResponse(summary);
  }

  if (pathname === '/api/admin/articles/review' && request.method === 'POST') {
    let payload: {
      id?: string;
      status?: 'draft' | 'published' | 'rejected';
      is_pinned?: boolean;
      book_tag?: string;
      unit_ref?: string;
      theme_domain?: string;
      title_zh?: string;
      hook_zh?: string;
    };
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: 'JSON 格式无效' }, 400);
    }
    if (!payload.id) return jsonResponse({ error: '缺少文章 id' }, 400);

    const patch: Record<string, unknown> = {};
    if (payload.status) {
      patch.status = payload.status;
      if (payload.status === 'published') {
        patch.published_at = new Date().toISOString();
      }
    }
    if (typeof payload.is_pinned === 'boolean') patch.is_pinned = payload.is_pinned;
    if (typeof payload.title_zh === 'string') patch.title_zh = payload.title_zh.trim();
    if (typeof payload.hook_zh === 'string') patch.hook_zh = payload.hook_zh.trim();
    if (payload.book_tag) patch.book_tag = payload.book_tag;
    if (payload.unit_ref) patch.unit_ref = payload.unit_ref;
    if (payload.theme_domain) patch.theme_domain = payload.theme_domain;

    const result = await patchArticleRow(env, payload.id, patch);
    return jsonResponse(result, result.ok ? 200 : 500);
  }

  if (pathname === '/api/admin/articles/preanalyze' && request.method === 'POST') {
    let payload: { articleId?: string; sentences?: string[]; numberedText?: string };
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: 'JSON 格式无效' }, 400);
    }
    const rawList = Array.isArray(payload.sentences) ? payload.sentences : [];
    const sentences = rawList
      .map((s) => safeStr(s, 1500))
      .filter((s) => s.length >= 15)
      .slice(0, 5);
    const numberedText = safeStr(payload.numberedText, 6000);
    if (sentences.length === 0 && !numberedText) {
      return jsonResponse({ error: '缺少待预拆的典型长难句或篇章文本' }, 400);
    }
    if (!env.LLM_BASE_URL || !env.LLM_API_KEY || !env.LLM_MODEL) {
      return jsonResponse({ error: '服务端未配置大模型环境变量，无法预热缓存' }, 503);
    }

    const endpoint = `${env.LLM_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
    let cachedHit = 0;
    let newlyAnalyzed = 0;
    let failed = 0;

    for (const sentence of sentences) {
      const cacheKey = `fast_clause:${await sha256Hex(`fast_clause:${sentence.toLowerCase()}`)}`;
      const existing = await getSharedAiCache(env, cacheKey);
      if (existing) {
        cachedHit += 1;
        continue;
      }

      try {
        const upstreamRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.LLM_API_KEY.trim()}`,
          },
          body: JSON.stringify({
            model: env.LLM_MODEL,
            messages: [
              { role: 'system', content: SERVER_PROMPTS.fast_clause },
              { role: 'user', content: sentence },
            ],
            response_format: { type: 'json_object' },
            temperature: 0.15,
          }),
        });
        if (!upstreamRes.ok) {
          failed += 1;
          continue;
        }
        const parsed = await upstreamRes.json();
        await setSharedAiCache(env, {
          cacheKey,
          action: 'fast_clause',
          articleId: payload.articleId,
          payload: parsed,
        });
        newlyAnalyzed += 1;
      } catch {
        failed += 1;
      }
    }

    // Also pre-warm standardized Reading Quiz & Cloze cache so all students get identical questions at 0ms
    let quizWarmed = false;
    let clozeWarmed = false;
    if (numberedText) {
      const warmTasks: Array<{
        action: 'passage_quiz' | 'passage_cloze';
        sig: string;
        prompt: string;
        temp: number;
      }> = [
        {
          action: 'passage_quiz',
          sig: `quiz:${numberedText.slice(0, 600)}`,
          prompt: SERVER_PROMPTS.passage_quiz,
          temp: 0.3,
        },
        {
          action: 'passage_cloze',
          sig: `cloze_v2:${numberedText.slice(0, 600)}`,
          prompt: SERVER_PROMPTS.passage_cloze,
          temp: 0.35,
        },
      ];

      for (const task of warmTasks) {
        const cacheKey = `${task.action}:${await sha256Hex(task.sig)}`;
        const existing = await getSharedAiCache(env, cacheKey);
        if (existing) {
          if (task.action === 'passage_quiz') quizWarmed = true;
          else clozeWarmed = true;
          continue;
        }
        try {
          const upstreamRes = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${env.LLM_API_KEY.trim()}`,
            },
            body: JSON.stringify({
              model: env.LLM_MODEL,
              messages: [
                { role: 'system', content: task.prompt },
                { role: 'user', content: numberedText },
              ],
              response_format: { type: 'json_object' },
              temperature: task.temp,
            }),
          });
          if (upstreamRes.ok) {
            const parsed = await upstreamRes.json();
            await setSharedAiCache(env, {
              cacheKey,
              action: task.action,
              articleId: payload.articleId,
              payload: parsed,
            });
            if (task.action === 'passage_quiz') quizWarmed = true;
            else clozeWarmed = true;
          }
        } catch {
          // Non-fatal
        }
      }
    }

    return jsonResponse({
      total: sentences.length,
      cachedHit,
      newlyAnalyzed,
      failed,
      quizWarmed,
      clozeWarmed,
    });
  }

  if (pathname === '/api/admin/builtins/hidden' && request.method === 'POST') {
    let payload: { ids?: string[] };
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: 'JSON 格式无效' }, 400);
    }
    const ids = Array.isArray(payload.ids)
      ? payload.ids.map((s) => safeStr(s, 80)).filter(Boolean).slice(0, 50)
      : [];
    await setSharedAiCache(env, {
      cacheKey: 'config:hidden_builtins',
      action: 'config',
      payload: { ids },
    });
    return jsonResponse({ ok: true, hiddenBuiltinIds: ids });
  }

  return jsonResponse({ error: 'Not Found' }, 404);
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/ai') {
      return handleApiAi(request, env, ctx);
    }
    if (url.pathname === '/api/articles') {
      return handlePublicArticles(request, env);
    }
    if (url.pathname.startsWith('/api/admin/')) {
      return handleAdminRoutes(request, env, url.pathname);
    }
    if (url.pathname === '/api/chat') {
      if (request.method === 'GET' || request.method === 'OPTIONS') {
        return handleApiAi(request, env, ctx);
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

  async scheduled(_event: unknown, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduledArticlePipeline(env));
  },
};
