-- ============================================================================
-- 《英语精读助手》Phase 3 · Supabase 数据库建表与权限策略 (SQL Editor 一键运行)
-- 包含 4 张核心表：profiles / articles / ai_cache / learning_records
-- ============================================================================

-- 1. 用户档案与角色表 (student / teacher)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text default '',
  student_no text default '',
  class_name text default '',
  major text default '',
  role text not null default 'student' check (role in ('student', 'teacher')),
  created_at timestamptz not null default now()
);

-- 自动为新注册用户创建 profile 记录
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, name, student_no, class_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', ''),
    coalesce(new.raw_user_meta_data->>'student_no', ''),
    coalesce(new.raw_user_meta_data->>'class_name', ''),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 辅助函数：判断当前登录用户是否为教师
create or replace function public.is_teacher()
returns boolean as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'teacher'
  );
$$ language sql security definer stable;

-- 2. 精选拓展与外刊文章库（含教师待审核池 draft -> published）
create table if not exists public.articles (
  id text primary key,
  title text not null,
  title_zh text not null default '',
  hook_zh text not null default '',
  raw_text text not null,
  summary_zh text not null default '',
  theme_domain text not null check (theme_domain in ('growth','humanities','mission','digital','economy','sustainability')),
  book_tag text not null default '时文拓展',
  unit_ref text not null default '单元拓展',
  cefr_level text not null default 'B2' check (cefr_level in ('A1','A2','B1','B2','C1','C2')),
  source_name text not null default '',
  source_url text not null default '',
  key_expressions jsonb not null default '[]'::jsonb,
  paragraphs_json jsonb not null default '[]'::jsonb,
  adapted_versions jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'published', 'rejected')),
  is_pinned boolean not null default false,
  ai_relevance_score int not null default 8,
  ai_safety_note text not null default '',
  created_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists idx_articles_status_pinned on public.articles (status, is_pinned desc, published_at desc);

-- 3. 全站共享 AI 解析与查词缓存表（省 Token + 0ms 秒开）
create table if not exists public.ai_cache (
  cache_key text primary key,
  action text not null,
  article_id text,
  payload_json jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_cache_action on public.ai_cache (action);

-- 4. 学生过程性学习留痕与生词本云端同步表
create table if not exists public.learning_records (
  user_id uuid primary key references auth.users(id) on delete cascade,
  records_json jsonb not null default '{"sentences":[],"imitations":[],"quizzes":[]}'::jsonb,
  vocab_json jsonb not null default '[]'::jsonb,
  profile_json jsonb not null default '{"bookTag":"大英 3","targetLevel":"B2","preferredDomains":[]}'::jsonb,
  sentences_count int not null default 0,
  vocab_count int not null default 0,
  imitations_count int not null default 0,
  quizzes_count int not null default 0,
  quiz_accuracy int,
  weak_grammar_top text default '',
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- Row Level Security (RLS) 行级权限隔离策略
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.articles enable row level security;
alter table public.ai_cache enable row level security;
alter table public.learning_records enable row level security;

-- profiles: 本人可读写，教师可读全班
drop policy if exists "profiles_select_self_or_teacher" on public.profiles;
create policy "profiles_select_self_or_teacher" on public.profiles
  for select using (auth.uid() = id or public.is_teacher());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (auth.uid() = id);

-- articles: 任何人(含免登录游客/评委)可读已上架文章；教师可读写全部(含待审核池)
drop policy if exists "articles_select_published_or_teacher" on public.articles;
create policy "articles_select_published_or_teacher" on public.articles
  for select using (status = 'published' or public.is_teacher());

drop policy if exists "articles_write_teacher_only" on public.articles;
create policy "articles_write_teacher_only" on public.articles
  for all using (public.is_teacher()) with check (public.is_teacher());

-- ai_cache: 任何人可读（写入由 Cloudflare Worker 使用 service_role 执行）
drop policy if exists "ai_cache_public_read" on public.ai_cache;
create policy "ai_cache_public_read" on public.ai_cache
  for select using (true);

-- learning_records: 学生只能读写自己的记录，教师可读全班学情用于看板
drop policy if exists "learning_records_select_self_or_teacher" on public.learning_records;
create policy "learning_records_select_self_or_teacher" on public.learning_records
  for select using (auth.uid() = user_id or public.is_teacher());

drop policy if exists "learning_records_upsert_self" on public.learning_records;
create policy "learning_records_upsert_self" on public.learning_records
  for insert with check (auth.uid() = user_id);

drop policy if exists "learning_records_update_self" on public.learning_records;
create policy "learning_records_update_self" on public.learning_records
  for update using (auth.uid() = user_id);

-- ============================================================================
-- 【教师账号提权命令】
-- 注册完你的教师账号后，在 SQL Editor 运行下面这一行（把邮箱替换成你的登录邮箱）：
-- update public.profiles set role = 'teacher' where email = '你的教师邮箱@example.com';
-- ============================================================================
