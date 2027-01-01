-- 增量建表脚本（无破坏性操作，可直接在 Supabase SQL Editor 运行）
-- 在现有 reading_assistant schema 下新增 classes 班级表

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
