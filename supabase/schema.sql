-- ============================================================================
-- 《英语精读助手》Phase 3 · 独立 Schema (reading_assistant) 建表与权限脚本
-- 完全隔离，绝不影响同一 Supabase 项目下原有 public schema 的任何表与触发器
-- ============================================================================

-- 0. 创建独立 Schema 并授予 API 角色访问权限
create schema if not exists reading_assistant;

grant usage on schema reading_assistant to anon, authenticated, service_role;
grant all on all tables in schema reading_assistant to anon, authenticated, service_role;
grant all on all routines in schema reading_assistant to anon, authenticated, service_role;
grant all on all sequences in schema reading_assistant to anon, authenticated, service_role;
alter default privileges in schema reading_assistant
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema reading_assistant
  grant all on routines to anon, authenticated, service_role;
alter default privileges in schema reading_assistant
  grant all on sequences to anon, authenticated, service_role;

-- 1. 用户档案与角色表 (student / teacher)
create table if not exists reading_assistant.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text default '',
  student_no text default '',
  class_name text default '',
  major text default '',
  role text not null default 'student' check (role in ('student', 'teacher')),
  created_at timestamptz not null default now()
);

-- 独立触发器：绝不覆盖原项目 public.handle_new_user
create or replace function reading_assistant.handle_new_user()
returns trigger as $$
begin
  insert into reading_assistant.profiles (id, email, name, student_no, class_name, role)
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

drop trigger if exists on_auth_user_created_reading_assistant on auth.users;
create trigger on_auth_user_created_reading_assistant
  after insert on auth.users
  for each row execute procedure reading_assistant.handle_new_user();

-- 辅助函数：判断当前登录用户是否为教师
create or replace function reading_assistant.is_teacher()
returns boolean as $$
  select exists (
    select 1 from reading_assistant.profiles
    where id = auth.uid() and role = 'teacher'
  );
$$ language sql security definer stable;

-- 2. 精选拓展与外刊文章库（含教师待审核池 draft -> published）
create table if not exists reading_assistant.articles (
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

create index if not exists idx_ra_articles_status_pinned
  on reading_assistant.articles (status, is_pinned desc, published_at desc);

-- 3. 全站共享 AI 解析与查词缓存表（省 Token + 0ms 秒开）
create table if not exists reading_assistant.ai_cache (
  cache_key text primary key,
  action text not null,
  article_id text,
  payload_json jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ra_ai_cache_action
  on reading_assistant.ai_cache (action);

-- 4. 学生过程性学习留痕与生词本云端同步表
create table if not exists reading_assistant.learning_records (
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

alter table reading_assistant.profiles enable row level security;
alter table reading_assistant.articles enable row level security;
alter table reading_assistant.ai_cache enable row level security;
alter table reading_assistant.learning_records enable row level security;

drop policy if exists "ra_profiles_select_self_or_teacher" on reading_assistant.profiles;
create policy "ra_profiles_select_self_or_teacher" on reading_assistant.profiles
  for select using (auth.uid() = id or reading_assistant.is_teacher());

drop policy if exists "ra_profiles_update_self" on reading_assistant.profiles;
create policy "ra_profiles_update_self" on reading_assistant.profiles
  for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from reading_assistant.profiles p where p.id = auth.uid())
  );

drop policy if exists "ra_articles_select_published_or_teacher" on reading_assistant.articles;
create policy "ra_articles_select_published_or_teacher" on reading_assistant.articles
  for select using (status = 'published' or reading_assistant.is_teacher());

drop policy if exists "ra_articles_write_teacher_only" on reading_assistant.articles;
create policy "ra_articles_write_teacher_only" on reading_assistant.articles
  for all using (reading_assistant.is_teacher()) with check (reading_assistant.is_teacher());

drop policy if exists "ra_ai_cache_public_read" on reading_assistant.ai_cache;
create policy "ra_ai_cache_public_read" on reading_assistant.ai_cache
  for select using (true);

drop policy if exists "ra_learning_records_select_self_or_teacher" on reading_assistant.learning_records;
create policy "ra_learning_records_select_self_or_teacher" on reading_assistant.learning_records
  for select using (auth.uid() = user_id or reading_assistant.is_teacher());

drop policy if exists "ra_learning_records_upsert_self" on reading_assistant.learning_records;
create policy "ra_learning_records_upsert_self" on reading_assistant.learning_records
  for insert with check (auth.uid() = user_id);

drop policy if exists "ra_learning_records_update_self" on reading_assistant.learning_records;
create policy "ra_learning_records_update_self" on reading_assistant.learning_records
  for update using (auth.uid() = user_id);

-- ============================================================================
-- 【最后 2 步提醒】
-- 1) 在 Supabase 控制台：Project Settings -> Data API -> Exposed schemas 中添加 reading_assistant 并保存。
-- 2) 注册完教师账号后，执行下面这行提权（把邮箱替换成你的登录邮箱）：
--    update reading_assistant.profiles set role = 'teacher' where email = '你的教师邮箱@example.com';
-- ============================================================================


-- 5. 班级表（教师创建班级，用于分班导入学生与分班学情看板）
create table if not exists reading_assistant.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  semester text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table reading_assistant.classes enable row level security;

drop policy if exists "ra_classes_select_auth" on reading_assistant.classes;
create policy "ra_classes_select_auth"
  on reading_assistant.classes for select
  using (auth.uid() is not null);

drop policy if exists "ra_classes_manage_teacher" on reading_assistant.classes;
create policy "ra_classes_manage_teacher"
  on reading_assistant.classes for all
  using (reading_assistant.is_teacher())
  with check (reading_assistant.is_teacher());

grant select, insert, update, delete on reading_assistant.classes to authenticated;
