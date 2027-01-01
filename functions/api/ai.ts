import worker from '../../worker/index';

interface PagesContext {
  request: Request;
  env: Record<string, string | undefined>;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  // Reuse the unified secure Worker handler for Cloudflare Pages Functions deployments
  return worker.fetch(context.request, context.env as never);
}
