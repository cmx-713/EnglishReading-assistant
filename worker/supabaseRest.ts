export interface SupabaseEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  TEACHER_ADMIN_CODE?: string;
}

export function isSupabaseConfigured(env: SupabaseEnv): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

function restBase(env: SupabaseEnv): string {
  return `${env.SUPABASE_URL!.replace(/\/+$/, '')}/rest/v1`;
}

const SUPABASE_SCHEMA = 'reading_assistant';

function serviceHeaders(env: SupabaseEnv, extra?: Record<string, string>): Record<string, string> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
    'Accept-Profile': SUPABASE_SCHEMA,
    'Content-Profile': SUPABASE_SCHEMA,
    ...extra,
  };
  // Legacy service_role JWTs (eyJ...) require Bearer auth; new sb_secret_ keys authenticate via apikey header
  if (key.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * 全站共享 AI 缓存读取 (ai_cache)
 */
export async function getSharedAiCache(
  env: SupabaseEnv,
  cacheKey: string
): Promise<unknown | null> {
  if (!isSupabaseConfigured(env)) return null;
  try {
    const url = `${restBase(env)}/ai_cache?cache_key=eq.${encodeURIComponent(cacheKey)}&select=payload_json&limit=1`;
    const res = await fetch(url, { headers: serviceHeaders(env) });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ payload_json: unknown }>;
    return rows?.[0]?.payload_json ?? null;
  } catch {
    return null;
  }
}

/**
 * 全站共享 AI 缓存写入 (ai_cache)
 */
export async function setSharedAiCache(
  env: SupabaseEnv,
  params: { cacheKey: string; action: string; articleId?: string; payload: unknown }
): Promise<void> {
  if (!isSupabaseConfigured(env)) return;
  try {
    const url = `${restBase(env)}/ai_cache`;
    await fetch(url, {
      method: 'POST',
      headers: serviceHeaders(env, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify({
        cache_key: params.cacheKey,
        action: params.action,
        article_id: params.articleId || null,
        payload_json: params.payload,
      }),
    });
  } catch {
    // Cache write failures should never break user requests
  }
}

/**
 * 校验请求是否来自教师身份：
 * 支持 1) Supabase 登录 JWT 且 profiles.role = 'teacher'；或 2) 可选环境变量 TEACHER_ADMIN_CODE
 */
export async function verifyTeacherAuth(
  request: Request,
  env: SupabaseEnv
): Promise<{ ok: boolean; email?: string }> {
  const adminCode = request.headers.get('X-Teacher-Code')?.trim();
  if (env.TEACHER_ADMIN_CODE && adminCode && adminCode === env.TEACHER_ADMIN_CODE) {
    return { ok: true, email: 'admin-code' };
  }

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !isSupabaseConfigured(env)) {
    return { ok: false };
  }

  try {
    const userRes = await fetch(`${env.SUPABASE_URL!.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: {
        apikey: env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY!,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!userRes.ok) return { ok: false };
    const user = (await userRes.json()) as { id?: string; email?: string };
    if (!user?.id) return { ok: false };

    const profRes = await fetch(
      `${restBase(env)}/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,email&limit=1`,
      { headers: serviceHeaders(env) }
    );
    if (!profRes.ok) return { ok: false };
    const rows = (await profRes.json()) as Array<{ role?: string; email?: string }>;
    if (rows?.[0]?.role === 'teacher') {
      return { ok: true, email: rows[0].email || user.email };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function listArticlesFromSupabase(
  env: SupabaseEnv,
  onlyPublished: boolean
): Promise<unknown[]> {
  if (!isSupabaseConfigured(env)) return [];
  const filter = onlyPublished ? 'status=eq.published&' : '';
  const order = onlyPublished
    ? 'is_pinned.desc,published_at.desc.nullslast,created_at.desc'
    : 'created_at.desc';
  const url = `${restBase(env)}/articles?${filter}order=${order}&limit=80`;
  const res = await fetch(url, { headers: serviceHeaders(env) });
  if (!res.ok) return [];
  return (await res.json()) as unknown[];
}

export async function upsertArticleRows(
  env: SupabaseEnv,
  rows: Array<Record<string, unknown>>
): Promise<{ ok: boolean; count: number; error?: string }> {
  if (!isSupabaseConfigured(env)) {
    return { ok: false, count: 0, error: '未配置 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY' };
  }
  if (rows.length === 0) return { ok: true, count: 0 };
  const res = await fetch(`${restBase(env)}/articles`, {
    method: 'POST',
    headers: serviceHeaders(env, { Prefer: 'resolution=ignore-duplicates,return=minimal' }),
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return { ok: false, count: 0, error: `写入 articles 失败 (${res.status}): ${txt.slice(0, 180)}` };
  }
  return { ok: true, count: rows.length };
}

export async function patchArticleRow(
  env: SupabaseEnv,
  id: string,
  patch: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured(env)) {
    return { ok: false, error: '未配置 Supabase 环境变量' };
  }
  const url = `${restBase(env)}/articles?id=eq.${encodeURIComponent(id)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: serviceHeaders(env, { Prefer: 'return=minimal' }),
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    return { ok: false, error: `更新文章失败 (${res.status}): ${txt.slice(0, 160)}` };
  }
  return { ok: true };
}

export interface StudentImportRow {
  studentNo: string;
  name: string;
  className: string;
  password?: string;
}

export interface StudentImportResult {
  created: number;
  skippedExisting: number;
  failed: number;
  errors: string[];
}

/**
 * 教师端批量导入学生账号（免邮箱验证，直接以 学号@student.zhidu.local 建号并同步 profiles）
 */
export async function batchCreateStudentsInSupabase(
  env: SupabaseEnv,
  students: StudentImportRow[],
  defaultPassword?: string
): Promise<StudentImportResult> {
  if (!isSupabaseConfigured(env)) {
    return {
      created: 0,
      skippedExisting: 0,
      failed: students.length,
      errors: ['服务端未配置 SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY'],
    };
  }

  const key = env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  const authAdminHeaders: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  };

  const baseUrl = env.SUPABASE_URL!.replace(/\/+$/, '');
  const result: StudentImportResult = {
    created: 0,
    skippedExisting: 0,
    failed: 0,
    errors: [],
  };

  for (const row of students.slice(0, 150)) {
    const studentNo = String(row.studentNo || '')
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '');
    const name = String(row.name || '').trim();
    const className = String(row.className || '').trim() || '默认班级';
    if (!studentNo || !name) {
      result.failed += 1;
      if (result.errors.length < 10) {
        result.errors.push(`跳过无效行：${row.studentNo || '无学号'} / ${row.name || '无姓名'}`);
      }
      continue;
    }

    const email = `${studentNo.toLowerCase()}@student.zhidu.local`;
    const pwd =
      (row.password && row.password.trim().length >= 6 ? row.password.trim() : '') ||
      (defaultPassword && defaultPassword.trim().length >= 6 ? defaultPassword.trim() : '') ||
      (studentNo.length >= 6 ? studentNo.slice(-6) : studentNo.padStart(6, '0'));

    try {
      const createRes = await fetch(`${baseUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: authAdminHeaders,
        body: JSON.stringify({
          email,
          password: pwd,
          email_confirm: true,
          user_metadata: {
            name,
            student_no: studentNo,
            class_name: className,
          },
        }),
      });

      const bodyText = await createRes.text();
      if (!createRes.ok) {
        if (
          createRes.status === 422 ||
          bodyText.toLowerCase().includes('already been registered') ||
          bodyText.toLowerCase().includes('already exists')
        ) {
          result.skippedExisting += 1;
          continue;
        }
        result.failed += 1;
        if (result.errors.length < 10) {
          result.errors.push(`${studentNo}(${name}): HTTP ${createRes.status}`);
        }
        continue;
      }

      const createdUser = JSON.parse(bodyText) as { id?: string };
      if (createdUser?.id) {
        await fetch(`${restBase(env)}/profiles?on_conflict=id`, {
          method: 'POST',
          headers: serviceHeaders(env, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify({
            id: createdUser.id,
            email,
            name,
            student_no: studentNo,
            class_name: className,
            role: 'student',
          }),
        }).catch(() => {});
      }
      result.created += 1;
    } catch (err) {
      result.failed += 1;
      if (result.errors.length < 10) {
        result.errors.push(
          `${studentNo}(${name}): ${err instanceof Error ? err.message : '网络异常'}`
        );
      }
    }
  }

  return result;
}
