import worker from '../../worker/index';

interface PagesContext {
  request: Request;
  env: Record<string, string | undefined>;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  // Forward all /api/* routes (/api/ai, /api/articles, /api/admin/*) to the unified Worker handler
  return worker.fetch(context.request, context.env as never);
}
