import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  BookTag,
  CefrLevel,
  DiscoveryArticle,
  LearnerProfile,
  LearningRecords,
  PassageParagraph,
  ReflectionRecordItem,
  SavedVocabEntry,
  ThemeDomainId,
} from '../types';
import { buildParagraphsFromTexts } from './analyzer';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const SUPABASE_SCHEMA = 'reading_assistant';

export let isSupabaseReady = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export let supabase: SupabaseClient<any, 'reading_assistant'> | null = isSupabaseReady
  ? createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      db: { schema: SUPABASE_SCHEMA },
    })
  : null;

/**
 * 适配 Cloudflare Workers 仅支持 Runtime Variables 的部署环境：
 * 前端启动时从 /api/ai 读取公开的 SUPABASE_URL 与 SUPABASE_ANON_KEY 完成动态初始化。
 */
export function initSupabaseRuntime(url?: string | null, anonKey?: string | null): boolean {
  if (supabase) return true;
  const cleanUrl = (url || '').trim().replace(/\/+$/, '');
  const cleanKey = (anonKey || '').trim();
  if (!cleanUrl || !cleanKey) return false;
  supabase = createClient(cleanUrl, cleanKey, {
    db: { schema: SUPABASE_SCHEMA },
  });
  isSupabaseReady = true;
  return true;
}

export function isSupabaseConfiguredNow(): boolean {
  return Boolean(supabase);
}

export interface UserSessionProfile {
  id: string;
  email: string;
  name: string;
  studentNo: string;
  className: string;
  role: 'student' | 'teacher';
  accessToken: string;
}

export interface CloudArticleRow {
  id: string;
  title: string;
  title_zh: string;
  hook_zh: string;
  raw_text: string;
  summary_zh: string;
  theme_domain: ThemeDomainId;
  book_tag: BookTag;
  unit_ref: string;
  cefr_level: CefrLevel;
  source_name: string;
  source_url: string;
  key_expressions: string[];
  paragraphs_json: PassageParagraph[];
  adapted_versions: Record<string, unknown>;
  status: 'draft' | 'published' | 'rejected';
  is_pinned: boolean;
  ai_relevance_score: number;
  ai_safety_note: string;
  created_at: string;
  published_at?: string | null;
}

export interface TeacherClassRow {
  id: string;
  name: string;
  semester: string;
  created_at: string;
}

export interface ClassStudentMetric {
  userId: string;
  name: string;
  studentNo: string;
  className: string;
  email: string;
  sentencesCount: number;
  vocabCount: number;
  imitationsCount: number;
  quizzesCount: number;
  quizAccuracy: number | null;
  weakGrammarTop: string;
  diffCet4Count: number;
  diffCet6Count: number;
  diffOriginalCount: number;
  originalRatio: number | null;
  reflectionsCount: number;
  reflections: ReflectionRecordItem[];
  rawRecords: Partial<LearningRecords>;
  topVocabWords: Array<{ word: string; meaning: string }>;
  updatedAt: string;
}

export async function getCurrentUserProfile(): Promise<UserSessionProfile | null> {
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return null;

  const { data: prof } = await supabase
    .from('profiles')
    .select('name, student_no, class_name, role, email')
    .eq('id', session.user.id)
    .maybeSingle();

  return {
    id: session.user.id,
    email: prof?.email || session.user.email || '',
    name: prof?.name || '',
    studentNo: prof?.student_no || '',
    className: prof?.class_name || '',
    role: prof?.role === 'teacher' ? 'teacher' : 'student',
    accessToken: session.access_token,
  };
}

export function resolveStudentLoginEmail(studentNo: string): string {
  const safeId = studentNo.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return `${safeId}@student.zhidu.local`;
}

export function deriveStudentAuthPassword(name: string, studentNo: string): string {
  const safeId = studentNo.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  return `zhidu_${name.trim()}_${safeId}`;
}

export async function signInStudentByNameAndNo(
  name: string,
  studentNo: string
): Promise<UserSessionProfile> {
  if (!supabase) throw new Error('尚未配置 Supabase 环境变量');
  const email = resolveStudentLoginEmail(studentNo);
  const password = deriveStudentAuthPassword(name, studentNo);
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(
      error.message.includes('Invalid login credentials')
        ? '姓名或学号不匹配，请核对后重试（需先由教师导入名单）'
        : error.message
    );
  }
  const profile = await getCurrentUserProfile();
  if (!profile) throw new Error('登录成功但未能读取学生资料');
  return profile;
}

export async function signInWithEmail(email: string, password: string): Promise<UserSessionProfile> {
  if (!supabase) throw new Error('尚未配置 Supabase 环境变量');
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) {
    throw new Error(
      error.message.includes('Invalid login credentials')
        ? '教师邮箱或密码不正确，请核对后再试'
        : error.message
    );
  }
  const profile = await getCurrentUserProfile();
  if (!profile) throw new Error('登录成功但未能读取用户资料');
  return profile;
}

export async function signUpStudent(params: {
  email: string;
  password: string;
  name: string;
  studentNo: string;
  className: string;
}): Promise<{ needsEmailConfirm: boolean; profile: UserSessionProfile | null }> {
  if (!supabase) throw new Error('尚未配置 Supabase 环境变量');
  const { data, error } = await supabase.auth.signUp({
    email: params.email.trim(),
    password: params.password,
    options: {
      data: {
        name: params.name.trim(),
        student_no: params.studentNo.trim(),
        class_name: params.className.trim(),
      },
    },
  });
  if (error) throw new Error(error.message);
  if (!data.session) {
    return { needsEmailConfirm: true, profile: null };
  }
  const profile = await getCurrentUserProfile();
  return { needsEmailConfirm: false, profile };
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function loadCloudLearningState(userId: string): Promise<{
  records?: LearningRecords;
  vocabBook?: SavedVocabEntry[];
  learnerProfile?: LearnerProfile;
} | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('learning_records')
    .select('records_json, vocab_json, profile_json')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    records: data.records_json as LearningRecords,
    vocabBook: data.vocab_json as SavedVocabEntry[],
    learnerProfile: data.profile_json as LearnerProfile,
  };
}

export async function saveCloudLearningState(
  userId: string,
  state: {
    records: LearningRecords;
    vocabBook: SavedVocabEntry[];
    learnerProfile: LearnerProfile;
    weakGrammarTop: string;
  }
): Promise<void> {
  if (!supabase) return;
  const totalQ = state.records.quizzes.reduce((sum, q) => sum + q.totalCount, 0);
  const rightQ = state.records.quizzes.reduce((sum, q) => sum + q.correctCount, 0);
  const quizAccuracy = totalQ > 0 ? Math.round((rightQ / totalQ) * 100) : null;

  await supabase.from('learning_records').upsert(
    {
      user_id: userId,
      records_json: state.records,
      vocab_json: state.vocabBook,
      profile_json: state.learnerProfile,
      sentences_count: state.records.sentences.length,
      vocab_count: state.vocabBook.length,
      imitations_count: state.records.imitations.length,
      quizzes_count: state.records.quizzes.length,
      quiz_accuracy: quizAccuracy,
      weak_grammar_top: state.weakGrammarTop,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
}

export function mapCloudRowToDiscoveryArticle(row: CloudArticleRow): DiscoveryArticle {
  const paragraphs =
    Array.isArray(row.paragraphs_json) && row.paragraphs_json.length > 0
      ? row.paragraphs_json
      : buildParagraphsFromTexts(
          row.raw_text
            .split(/\n\s*\n+/)
            .map((t) => ({ text: t.trim() }))
            .filter((x) => x.text),
          row.id
        );

  const wordCount = row.raw_text.split(/\s+/).filter(Boolean).length;
  const readingMinutes = Math.max(2, Math.round(wordCount / 110));

  return {
    id: row.id,
    title: row.title,
    titleZh: row.title_zh || row.title,
    hookZh: row.hook_zh || row.summary_zh || `精选自 ${row.source_name}`,
    themeDomain: row.theme_domain || 'digital',
    bookTag: (row.book_tag as BookTag) || '时文拓展',
    unitRef: row.unit_ref || '单元时文拓展',
    cefrLevel: (row.cefr_level as CefrLevel) || 'B2',
    readingMinutes,
    wordCount,
    sourceLabel: row.source_name || '开放源外刊',
    isPinned: Boolean(row.is_pinned),
    keyExpressions: Array.isArray(row.key_expressions) ? row.key_expressions : [],
    passage: {
      id: row.id,
      title: row.title,
      titleZh: row.title_zh,
      hookZh: row.hook_zh || row.summary_zh,
      keyExpressions: Array.isArray(row.key_expressions) ? row.key_expressions : [],
      rawText: row.raw_text,
      summaryZh: row.summary_zh,
      logicFlow: paragraphs.map((p, i) => `第 ${i + 1} 段 · ${p.roleLabel}`),
      crossReferences: [],
      paragraphs,
      themeDomain: row.theme_domain,
      bookTag: (row.book_tag as BookTag) || '时文拓展',
      unitRef: row.unit_ref,
      cefrLevel: (row.cefr_level as CefrLevel) || 'B2',
      sourceLabel: row.source_name,
      sourceUrl: row.source_url || undefined,
      adaptedVersions: (row.adapted_versions as DiscoveryArticle['passage']['adaptedVersions']) || {},
    },
  };
}

export async function fetchPublishedCloudArticles(): Promise<DiscoveryArticle[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from('articles')
      .select('*')
      .eq('status', 'published')
      .order('is_pinned', { ascending: false })
      .order('published_at', { ascending: false })
      .limit(50);
    if (!error && Array.isArray(data)) {
      return (data as CloudArticleRow[]).map(mapCloudRowToDiscoveryArticle);
    }
  }

  // Fallback to Cloudflare Worker public endpoint (/api/articles)
  try {
    const res = await fetch('/api/articles');
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.articles)) {
        return (json.articles as CloudArticleRow[]).map(mapCloudRowToDiscoveryArticle);
      }
    }
  } catch {
    // Offline/local fallback
  }
  return [];
}

const HIDDEN_BUILTINS_KEY = 'zhidu_hidden_builtins_v1';

export function getLocalHiddenBuiltinIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_BUILTINS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveLocalHiddenBuiltinIds(ids: string[]): void {
  try {
    localStorage.setItem(HIDDEN_BUILTINS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage issues
  }
}

export async function fetchHiddenBuiltinIds(): Promise<string[]> {
  try {
    const res = await fetch('/api/articles');
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (Array.isArray(json.hiddenBuiltinIds)) {
          saveLocalHiddenBuiltinIds(json.hiddenBuiltinIds);
          return json.hiddenBuiltinIds;
        }
      }
    }
  } catch {
    // Fallback to local
  }
  return getLocalHiddenBuiltinIds();
}

export async function fetchTeacherClasses(): Promise<TeacherClassRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('classes')
    .select('id, name, semester, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error || !Array.isArray(data)) return [];
  return data as TeacherClassRow[];
}

export async function createTeacherClass(
  name: string,
  semester = ''
): Promise<TeacherClassRow> {
  if (!supabase) throw new Error('尚未配置 Supabase 环境变量');
  const trimmed = name.trim();
  if (!trimmed) throw new Error('请输入班级名称');
  const { data, error } = await supabase
    .from('classes')
    .insert({ name: trimmed, semester: semester.trim() })
    .select('id, name, semester, created_at')
    .single();
  if (error) {
    throw new Error(
      error.message.includes('duplicate')
        ? `班级「${trimmed}」已存在`
        : error.message.includes('does not exist')
          ? '尚未在 Supabase 创建 classes 表：请先在 Supabase SQL Editor 运行 supabase/add_classes_table.sql'
          : error.message
    );
  }
  return data as TeacherClassRow;
}

export async function deleteTeacherClass(id: string): Promise<void> {
  if (!supabase) throw new Error('尚未配置 Supabase 环境变量');
  const { error } = await supabase.from('classes').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchClassAnalyticsForTeacher(): Promise<ClassStudentMetric[]> {
  if (!supabase) return [];
  const [{ data: profiles }, { data: recs }] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, name, student_no, class_name, email, role')
      .eq('role', 'student')
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('learning_records')
      .select(
        'user_id, sentences_count, vocab_count, imitations_count, quizzes_count, quiz_accuracy, weak_grammar_top, records_json, vocab_json, updated_at'
      )
      .limit(300),
  ]);

  const recMap = new Map<string, Record<string, unknown>>();
  (recs || []).forEach((r) => recMap.set(String(r.user_id), r));

  return (profiles || []).map((p) => {
    const r = recMap.get(String(p.id));
    const recordsJson = (r?.records_json || {}) as Partial<LearningRecords>;
    const vocabJson = Array.isArray(r?.vocab_json) ? (r.vocab_json as SavedVocabEntry[]) : [];
    const diffLogs = Array.isArray(recordsJson.difficultyLogs) ? recordsJson.difficultyLogs : [];
    const diffCet4Count = diffLogs.filter((d) => d.variant === 'b1').length;
    const diffCet6Count = diffLogs.filter((d) => d.variant === 'b2').length;
    const diffOriginalCount = diffLogs.filter((d) => d.variant === 'original').length;
    const diffTotal = diffCet4Count + diffCet6Count + diffOriginalCount;
    const originalRatio = diffTotal > 0 ? Math.round((diffOriginalCount / diffTotal) * 100) : null;
    const reflections = Array.isArray(recordsJson.reflections) ? recordsJson.reflections : [];
    const topVocabWords = vocabJson
      .filter((v) => v && typeof v.word === 'string' && v.word.trim())
      .slice(0, 40)
      .map((v) => ({
        word: v.word.trim().toLowerCase(),
        meaning: String(v.meaning || '').trim(),
      }));

    return {
      userId: String(p.id),
      name: String(p.name || '未填姓名'),
      studentNo: String(p.student_no || '—'),
      className: String(p.class_name || '未分班'),
      email: String(p.email || ''),
      sentencesCount: Number(r?.sentences_count || 0),
      vocabCount: Number(r?.vocab_count || 0),
      imitationsCount: Number(r?.imitations_count || 0),
      quizzesCount: Number(r?.quizzes_count || 0),
      quizAccuracy: r?.quiz_accuracy !== null && r?.quiz_accuracy !== undefined ? Number(r.quiz_accuracy) : null,
      weakGrammarTop: String(r?.weak_grammar_top || '暂无'),
      diffCet4Count,
      diffCet6Count,
      diffOriginalCount,
      originalRatio,
      reflectionsCount: reflections.length,
      reflections,
      rawRecords: recordsJson,
      topVocabWords,
      updatedAt: r?.updated_at ? new Date(String(r.updated_at)).toLocaleString('zh-CN') : '尚未活跃',
    };
  });
}

export async function insertManualTeacherArticle(input: {
  title: string;
  titleZh: string;
  hookZh: string;
  rawText: string;
  themeDomain: ThemeDomainId;
  bookTag: BookTag;
  unitRef: string;
  cefrLevel: CefrLevel;
  sourceName: string;
  sourceUrl: string;
  isPinned: boolean;
}): Promise<CloudArticleRow> {
  if (!supabase) throw new Error('尚未配置 Supabase');
  const id = `manual-${Date.now()}`;
  const paragraphs = buildParagraphsFromTexts(
    input.rawText
      .split(/\n\s*\n+/)
      .map((t) => ({ text: t.trim() }))
      .filter((x) => x.text),
    id
  );
  const { data, error } = await supabase
    .from('articles')
    .insert({
      id,
      title: input.title.trim(),
      title_zh: input.titleZh.trim() || input.title.trim(),
      hook_zh: input.hookZh.trim(),
      raw_text: input.rawText.trim(),
      summary_zh: input.hookZh.trim(),
      theme_domain: input.themeDomain,
      book_tag: input.bookTag,
      unit_ref: input.unitRef.trim() || '教师精选拓展',
      cefr_level: input.cefrLevel,
      source_name: input.sourceName.trim() || '教师精选语料',
      source_url: input.sourceUrl.trim(),
      key_expressions: [],
      paragraphs_json: paragraphs,
      adapted_versions: {},
      status: 'published',
      is_pinned: input.isPinned,
      ai_relevance_score: 10,
      ai_safety_note: '教师手动审核上架',
      published_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as CloudArticleRow;
}
