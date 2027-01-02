import { SupabaseEnv, upsertArticleRows } from './supabaseRest';

export interface FetcherEnv extends SupabaseEnv {
  GUARDIAN_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_MODEL?: string;
}

interface RawFetchedArticle {
  id: string;
  title: string;
  rawText: string;
  sourceName: string;
  sourceUrl: string;
  defaultDomain: 'growth' | 'humanities' | 'mission' | 'digital' | 'economy' | 'sustainability';
}

const GUARDIAN_EXCLUDED_SECTIONS = new Set([
  'politics',
  'us-news',
  'uk-news',
  'world',
  'australia-news',
  'commentisfree',
  'global-development',
]);

const POLITICS_BLOCK_REGEX =
  /\b(trump|biden|election|parliament|senate|congress|prime minister|war in|airstrike|sanctions|geopolitic|party leader|democrat|republican|labour party|conservative party|military strike)\b/i;

function stripHtml(html = ''): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugId(prefix: string, title: string): string {
  const clean = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${prefix}-${clean || Date.now()}`;
}

function trimToTeachingLength(rawText: string, maxParagraphs = 10): string {
  const paras = rawText
    .split(/\n\s*\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 45);
  if (paras.length === 0) return rawText.slice(0, 5200);

  const totalWords = paras.reduce((sum, p) => sum + p.split(/\s+/).length, 0);
  // Keep at least ~2/3 of the original article (up to ~950 words / maxParagraphs) for authentic depth
  const targetWords = Math.min(980, Math.max(580, Math.round(totalWords * 0.72)));
  const minParas = Math.min(paras.length, Math.max(4, Math.ceil(paras.length * 0.67)));

  const picked: string[] = [];
  let words = 0;
  for (const p of paras) {
    const w = p.split(/\s+/).length;
    if (picked.length >= maxParagraphs) break;
    if (words + w > targetWords && picked.length >= minParas) break;
    picked.push(p);
    words += w;
  }
  return picked.join('\n\n');
}

function buildParagraphsJson(rawText: string, idPrefix: string) {
  const clausesRegex =
    /\b(which|that|who|whom|whose|wherever|whatever|although|though|while|whereas|because|unless|if|when|where)\b/gi;
  const rawParas = rawText
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return rawParas.map((pText, pIdx) => {
    const sents = pText
      .split(/(?<=[.!?])\s+(?=[A-Z"“'])/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return {
      index: pIdx,
      roleLabel: pIdx === 0 ? '引入段' : pIdx === rawParas.length - 1 ? '总结段' : `展开段 ${pIdx + 1}`,
      gistZh: '',
      sentences: sents.map((text, sIdx) => {
        const words = text.split(/\s+/).length;
        const commas = (text.match(/,/g) || []).length;
        const hits = (text.match(clausesRegex) || []).length;
        const difficulty = Math.min(5, Math.max(1, Math.round(words / 10 + commas * 0.55 + hits * 0.75)));
        const isComplex = difficulty >= 3 || words >= 20;
        return {
          id: `${idPrefix}-p${pIdx}-s${sIdx}`,
          paragraphIndex: pIdx,
          text,
          isComplex,
          isTopicSentence: sIdx === 0,
          difficulty,
          tag: hits >= 2 ? '多从句嵌套' : commas >= 2 ? '多修饰/非谓语' : isComplex ? '长难句' : undefined,
        };
      }),
    };
  });
}

const GUARDIAN_SKIP_TITLE_REGEX =
  /(\|\s*letters?\b|\bquiz\b|\bcrossword\b|\blive\b|\bcorrections and clarifications\b|\bbriefing\b|\bthe filter\b|\bbest\s+\d+\b|\btested\b|\bsubscription\b|\bpromo code\b)/i;

/**
 * 源 1：The Guardian Open Platform API（严格锁定非政治、非读者来信、非软广深度特稿）
 */
async function fetchGuardianArticles(apiKey?: string): Promise<RawFetchedArticle[]> {
  if (!apiKey) return [];
  const tagSpecs: Array<{
    tag: string;
    domain: RawFetchedArticle['defaultDomain'];
  }> = [
    { tag: 'technology/artificialintelligenceai', domain: 'digital' },
    { tag: 'science/science', domain: 'mission' },
    { tag: 'environment/climate-crisis', domain: 'sustainability' },
    { tag: 'education/higher-education', domain: 'growth' },
    { tag: 'culture/books', domain: 'humanities' },
    { tag: 'business/economics', domain: 'economy' },
  ];

  const picked: RawFetchedArticle[] = [];
  // Pick 2 rotating tags per run to keep cron fast and diverse
  const dayOffset = new Date().getUTCDate() % tagSpecs.length;
  const chosenTags = [tagSpecs[dayOffset], tagSpecs[(dayOffset + 1) % tagSpecs.length]];

  for (const spec of chosenTags) {
    try {
      const tagQuery = `${spec.tag},-tone/letters`;
      const url = `https://content.guardianapis.com/search?tag=${encodeURIComponent(
        tagQuery
      )}&type=article&page-size=6&order-by=newest&show-fields=bodyText,wordcount&api-key=${encodeURIComponent(
        apiKey.trim()
      )}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const json = (await res.json()) as {
        response?: {
          results?: Array<{
            sectionId?: string;
            webTitle?: string;
            webUrl?: string;
            fields?: { bodyText?: string; wordcount?: string };
          }>;
        };
      };

      for (const item of json?.response?.results || []) {
        if (!item.webTitle || !item.fields?.bodyText) continue;
        if (item.sectionId && GUARDIAN_EXCLUDED_SECTIONS.has(item.sectionId)) continue;
        if (POLITICS_BLOCK_REGEX.test(item.webTitle)) continue;
        if (GUARDIAN_SKIP_TITLE_REGEX.test(item.webTitle)) continue;
        const wc = Number(item.fields.wordcount || 0);
        if (wc > 0 && wc < 380) continue;

        // Guardian bodyText is single-block plain text; group sentences into 6-9 readable paragraphs (~2/3 of article)
        const sents = item.fields.bodyText
          .replace(/\s+/g, ' ')
          .trim()
          .split(/(?<=[.!?])\s+(?=[A-Z"“'])/)
          .filter((s) => s.length > 20);
        if (sents.length < 6) continue;
        const keepSentCount = Math.min(sents.length, Math.max(20, Math.ceil(sents.length * 0.72)), 40);
        const grouped: string[] = [];
        for (let i = 0; i < keepSentCount; i += 4) {
          grouped.push(sents.slice(i, i + 4).join(' '));
        }
        const rawText = trimToTeachingLength(grouped.join('\n\n'), 10);
        if (rawText.split(/\s+/).length < 320) continue;

        picked.push({
          id: slugId('gdn', item.webTitle),
          title: item.webTitle.trim(),
          rawText,
          sourceName: 'The Guardian',
          sourceUrl: item.webUrl || '',
          defaultDomain: spec.domain,
        });
        if (picked.length >= 2) break;
      }
    } catch {
      // Ignore single source errors
    }
  }
  return picked;
}

/**
 * 源 2：The Conversation（自带 CC 开放版权，高校学者撰写，取非政治科普文）
 */
async function fetchConversationArticles(): Promise<RawFetchedArticle[]> {
  try {
    const res = await fetch('https://theconversation.com/global/articles.atom', {
      headers: { 'User-Agent': 'UniversityEnglishReader/1.0' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const entries = xml.match(/<entry[\s\S]*?<\/entry>/gi) || [];
    const results: RawFetchedArticle[] = [];

    for (const entry of entries.slice(0, 10)) {
      const title = stripHtml((entry.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
      const link = (entry.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '';
      const rawHtml = (entry.match(/<content[^>]*>([\s\S]*?)<\/content>/i) || [])[1] || '';
      if (!title || POLITICS_BLOCK_REGEX.test(title)) continue;

      const paras = (rawHtml.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) || [])
        .map((p) => stripHtml(p))
        .filter((p) => p.length > 60 && !/read more|disclosure statement/i.test(p));
      if (paras.length < 3) continue;

      const rawText = trimToTeachingLength(paras.join('\n\n'), 10);
      if (rawText.split(/\s+/).length < 320) continue;

      results.push({
        id: slugId('conv', title),
        title,
        rawText,
        sourceName: 'The Conversation (CC)',
        sourceUrl: link,
        defaultDomain: 'humanities',
      });
      if (results.length >= 2) break;
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * 源 3：ScienceDaily（纯科研/AI/太空/生态快讯）
 */
async function fetchScienceDailyArticles(): Promise<RawFetchedArticle[]> {
  try {
    const res = await fetch('https://www.sciencedaily.com/rss/top/technology.xml', {
      headers: { 'User-Agent': 'UniversityEnglishReader/1.0' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
    const results: RawFetchedArticle[] = [];

    for (const item of items.slice(0, 4)) {
      const title = stripHtml((item.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
      const link = stripHtml((item.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '');
      const desc = stripHtml((item.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || '');
      if (!title || !link) continue;

      // Try fetching full clean story paragraphs from ScienceDaily release page
      let fullText = desc;
      try {
        const artRes = await fetch(link, { headers: { 'User-Agent': 'UniversityEnglishReader/1.0' } });
        if (artRes.ok) {
          const html = await artRes.text();
          const textBlock =
            (html.match(/<div[^>]*id="text"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] ||
            (html.match(/<div[^>]*id="story_text"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] ||
            (html.match(/<article[^>]*>([\s\S]*?)<\/article>/i) || [])[1] ||
            html;
          const paras = (textBlock.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) || [])
            .map((p) => stripHtml(p))
            .filter(
              (p) =>
                p.length > 55 &&
                !/sciencedaily|story source:|journal reference:|materials provided by|cookie/i.test(p)
            );
          if (paras.length >= 2) {
            fullText = trimToTeachingLength(paras.join('\n\n'), 10);
          }
        }
      } catch {
        // Keep RSS description fallback
      }

      if (fullText.split(/\s+/).length < 320) continue;
      results.push({
        id: slugId('sci', title),
        title,
        rawText: fullText,
        sourceName: 'ScienceDaily',
        sourceUrl: link,
        defaultDomain: 'digital',
      });
      if (results.length >= 1) break;
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * 源 4：China Daily（官方中国故事 / 文化科技栏目页直抓）
 */
async function fetchChinaDailyArticles(): Promise<RawFetchedArticle[]> {
  try {
    const res = await fetch('https://www.chinadaily.com.cn/culture', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const rawLinks = Array.from(
      new Set(
        (html.match(/(?:https?:)?\/\/www\.chinadaily\.com\.cn\/a\/\d{6}\/\d{2}\/WS[a-z0-9]+\.html/gi) || []).map(
          (l) => (l.startsWith('http') ? l : `https:${l}`)
        )
      )
    );

    const results: RawFetchedArticle[] = [];
    for (const link of rawLinks.slice(0, 5)) {
      try {
        const artRes = await fetch(link, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!artRes.ok) continue;
        const artHtml = await artRes.text();
        const title = stripHtml((artHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');
        const contentBlock = (artHtml.match(/<div[^>]*id="Content"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '';
        const paras = (contentBlock.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) || [])
          .map((p) => stripHtml(p))
          .filter((p) => p.length > 50);
        if (!title || paras.length < 3) continue;

        const rawText = trimToTeachingLength(paras.join('\n\n'), 10);
        if (rawText.split(/\s+/).length < 320) continue;

        results.push({
          id: slugId('cd', title),
          title,
          rawText,
          sourceName: 'China Daily',
          sourceUrl: link,
          defaultDomain: 'mission',
        });
        if (results.length >= 2) break;
      } catch {
        // Ignore single article error
      }
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * AI 合规审查 + 6 大跨册主题域自动归类与中文导语加工
 */
async function classifyAndEnrichArticle(
  env: FetcherEnv,
  art: RawFetchedArticle
): Promise<{
  safe: boolean;
  relevanceScore: number;
  safetyNote: string;
  titleZh: string;
  hookZh: string;
  summaryZh: string;
  themeDomain: RawFetchedArticle['defaultDomain'];
  bookTag: string;
  unitRef: string;
  cefrLevel: 'B1' | 'B2' | 'C1';
  keyExpressions: string[];
}> {
  const fallback = {
    safe: !POLITICS_BLOCK_REGEX.test(art.title),
    relevanceScore: 8,
    safetyNote: '规则初筛通过，待教师终审确认',
    titleZh: art.title,
    hookZh: `来自 ${art.sourceName} 的真实英文拓展阅读，点击查看原文并支持 B1/B2 阶梯降维。`,
    summaryZh: `精选自 ${art.sourceName} 的主题拓展文章。`,
    themeDomain: art.defaultDomain,
    bookTag: '时文拓展',
    unitRef: '跨册主题拓展',
    cefrLevel: 'B2' as const,
    keyExpressions: [],
  };

  if (!env.LLM_API_KEY || !env.LLM_BASE_URL || !env.LLM_MODEL) {
    return fallback;
  }

  try {
    const prompt = `你是中国高校《大学英语 1–4》课程内容审核与主题编审助手。请审核以下真实英文外刊文章，判断是否适合中国大一大二课堂精读，并归类到以下 6 大跨册主题域之一：
- growth（青春成长与人生抉择：B1 U1/U6, B2 U2/U3, B4 U5）
- humanities（情感、人文与审美视野：B1 U2/U5, B2 U1, B3 U3, B4 U2）
- mission（时代楷模、家国担当与探索：B1 U3, B2 U4, B3 U2/U5）
- digital（数字时代与智慧社会：B1 U4, B3 U1, B4 U1）
- economy（经济、商业与劳动价值：B2 U5, B3 U4/U6, B4 U3）
- sustainability（极简生活、生态与全球挑战：B2 U6, B4 U4/U6）

安全红线：若涉及政党选举、地缘冲突、敏感外交争议或涉华偏见，必须设 safe: false！
严格返回合法 JSON：
{
  "safe": true,
  "relevanceScore": 8,
  "safetyNote": "简短合规与价值评估说明（15字内）",
  "titleZh": "准确自然的中文标题",
  "hookZh": "一句吸引大学生的中文导读悬念（35字内）",
  "summaryZh": "2句以内中文主旨",
  "themeDomain": "growth|humanities|mission|digital|economy|sustainability",
  "bookTag": "大英 1|大英 2|大英 3|大英 4|时文拓展",
  "unitRef": "如：配套 Book 3 · Unit 1",
  "cefrLevel": "B1|B2|C1",
  "keyExpressions": ["英文高分表达1 · 简明中文释义", "英文高分表达2 · 简明中文释义", "英文高分表达3 · 简明中文释义"]
}`;

    const endpoint = `${env.LLM_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.LLM_API_KEY.trim()}`,
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: prompt },
          { role: 'user', content: `来源：${art.sourceName}\n标题：${art.title}\n正文：\n${art.rawText.slice(0, 2600)}` },
        ],
      }),
    });

    if (!res.ok) return fallback;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;
    const parsed = JSON.parse(jsonMatch[0]);

    const validDomains = new Set(['growth', 'humanities', 'mission', 'digital', 'economy', 'sustainability']);
    const validLevels = new Set(['B1', 'B2', 'C1']);

    return {
      safe: parsed.safe !== false,
      relevanceScore: Math.min(10, Math.max(1, Number(parsed.relevanceScore) || 7)),
      safetyNote: String(parsed.safetyNote || fallback.safetyNote).slice(0, 80),
      titleZh: String(parsed.titleZh || fallback.titleZh),
      hookZh: String(parsed.hookZh || fallback.hookZh),
      summaryZh: String(parsed.summaryZh || fallback.summaryZh),
      themeDomain: validDomains.has(parsed.themeDomain) ? parsed.themeDomain : art.defaultDomain,
      bookTag: String(parsed.bookTag || '时文拓展'),
      unitRef: String(parsed.unitRef || '跨册主题拓展'),
      cefrLevel: validLevels.has(parsed.cefrLevel) ? parsed.cefrLevel : 'B2',
      keyExpressions: Array.isArray(parsed.keyExpressions) ? parsed.keyExpressions.slice(0, 3) : [],
    };
  } catch {
    return fallback;
  }
}

/**
 * 源 5：Sixth Tone（第六声，上海报业集团出品，当代中国青年/文化/科技/社会深度英文特稿）
 */
async function fetchSixthToneArticles(): Promise<RawFetchedArticle[]> {
  try {
    const res = await fetch('https://www.sixthtone.com/rss', {
      headers: { 'User-Agent': 'UniversityEnglishReader/1.0' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
    const results: RawFetchedArticle[] = [];

    for (const item of items.slice(0, 6)) {
      const title = stripHtml((item.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
      const link = stripHtml((item.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '');
      const desc = stripHtml((item.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || '');
      if (!title || !link || POLITICS_BLOCK_REGEX.test(title)) continue;

      let fullText = desc;
      try {
        const artRes = await fetch(link, {
          headers: { 'User-Agent': 'UniversityEnglishReader/1.0' },
        });
        if (artRes.ok) {
          const html = await artRes.text();
          const paras = (html.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) || [])
            .map((p) => stripHtml(p))
            .filter(
              (p) =>
                p.length > 65 &&
                !/copyright|all rights reserved|editor:|contributions:|sixth tone/i.test(p)
            );
          if (paras.length >= 3) {
            fullText = paras.slice(0, 12).join('\n\n');
          }
        }
      } catch {
        // Fallback to description
      }

      const rawText = trimToTeachingLength(fullText, 10);
      if (rawText.split(/\s+/).length < 320) continue;

      results.push({
        id: slugId('st', title),
        title,
        rawText,
        sourceName: 'Sixth Tone',
        sourceUrl: link,
        defaultDomain: 'mission',
      });
      if (results.length >= 2) break;
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * 执行一次五路外刊定向抓取 → 合规与主题过滤 → 写入 Supabase 待审核池 (status = 'draft')
 */
export async function runScheduledArticlePipeline(env: FetcherEnv): Promise<{
  fetched: number;
  accepted: number;
  rejected: number;
  inserted: number;
  sources: Record<string, number>;
  error?: string;
}> {
  const [guardian, conversation, sciencedaily, chinadaily, sixthtone] = await Promise.all([
    fetchGuardianArticles(env.GUARDIAN_API_KEY),
    fetchConversationArticles(),
    fetchScienceDailyArticles(),
    fetchChinaDailyArticles(),
    fetchSixthToneArticles(),
  ]);

  const allRaw = [...guardian, ...conversation, ...sciencedaily, ...chinadaily, ...sixthtone];
  const sources = {
    'The Guardian': guardian.length,
    'The Conversation': conversation.length,
    ScienceDaily: sciencedaily.length,
    'China Daily': chinadaily.length,
    'Sixth Tone': sixthtone.length,
  };

  const rowsToInsert: Array<Record<string, unknown>> = [];
  let rejected = 0;

  for (const raw of allRaw) {
    const meta = await classifyAndEnrichArticle(env, raw);
    if (!meta.safe || meta.relevanceScore < 6) {
      rejected += 1;
      continue;
    }

    rowsToInsert.push({
      id: raw.id,
      title: raw.title,
      title_zh: meta.titleZh,
      hook_zh: meta.hookZh,
      raw_text: raw.rawText,
      summary_zh: meta.summaryZh,
      theme_domain: meta.themeDomain,
      book_tag: meta.bookTag,
      unit_ref: meta.unitRef,
      cefr_level: meta.cefrLevel,
      source_name: raw.sourceName,
      source_url: raw.sourceUrl,
      key_expressions: meta.keyExpressions,
      paragraphs_json: buildParagraphsJson(raw.rawText, raw.id),
      adapted_versions: {},
      status: 'draft', // 严守高校安全底线：一律先进教师待审核池
      is_pinned: false,
      ai_relevance_score: meta.relevanceScore,
      ai_safety_note: meta.safetyNote,
    });
  }

  const saved = await upsertArticleRows(env, rowsToInsert);
  return {
    fetched: allRaw.length,
    accepted: rowsToInsert.length,
    rejected,
    inserted: saved.count,
    sources,
    error: saved.error,
  };
}
