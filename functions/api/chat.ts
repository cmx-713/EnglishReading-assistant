interface Env {
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
  LLM_VISION_MODEL?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * GET /api/chat
 * 前端启动时静默探活，确认服务端是否已配置内置大模型（绝不返回 API Key）
 */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { env } = context;
  const configured = Boolean(env.LLM_API_KEY && env.LLM_BASE_URL && env.LLM_MODEL);
  return jsonResponse({
    configured,
    model: configured ? env.LLM_MODEL : null,
    hasVision: Boolean(configured && (env.LLM_VISION_MODEL || env.LLM_MODEL)),
  });
}

/**
 * POST /api/chat
 * 将前端请求安全转发至大模型接口，API Key 仅保留在 Cloudflare 环境变量中
 */
export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  if (!env.LLM_API_KEY || !env.LLM_BASE_URL || !env.LLM_MODEL) {
    return jsonResponse(
      { error: '服务端暂未配置内置大模型环境变量，请点击左下角填写自定义 API Key。' },
      503
    );
  }

  let payload: {
    messages?: unknown[];
    jsonMode?: boolean;
    useVision?: boolean;
    temperature?: number;
    maxTokens?: number;
  };

  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: '请求体 JSON 格式无效' }, 400);
  }

  if (!Array.isArray(payload.messages) || payload.messages.length === 0) {
    return jsonResponse({ error: '缺少有效的 messages 参数' }, 400);
  }

  const endpoint = `${env.LLM_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
  const targetModel = payload.useVision
    ? env.LLM_VISION_MODEL || env.LLM_MODEL
    : env.LLM_MODEL;

  const upstreamBody: Record<string, unknown> = {
    model: targetModel,
    messages: payload.messages,
    temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.25,
  };
  if (payload.jsonMode) {
    upstreamBody.response_format = { type: 'json_object' };
  }
  if (typeof payload.maxTokens === 'number') {
    upstreamBody.max_tokens = payload.maxTokens;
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
