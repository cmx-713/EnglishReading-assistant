interface Fetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

interface Env {
  ASSETS: Fetcher;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
  LLM_VISION_MODEL?: string;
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

async function handleApiChat(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method === 'GET') {
    const configured = Boolean(env.LLM_API_KEY && env.LLM_BASE_URL && env.LLM_MODEL);
    return jsonResponse({
      configured,
      model: configured ? env.LLM_MODEL : null,
      hasVision: Boolean(configured && (env.LLM_VISION_MODEL || env.LLM_MODEL)),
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/chat') {
      return handleApiChat(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
