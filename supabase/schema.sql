-- ============================================================================
-- 금산제일교회 아동부 출석관리 — Supabase 스키마 (schema.sql)
-- ----------------------------------------------------------------------------
-- 사용법
--   1) Supabase 무료 프로젝트를 만듭니다.
--   2) SQL Editor 에서 이 파일 전체를 붙여넣고 Run 합니다. (여러 번 실행해도 안전)
--   3) Authentication > Users 에서 스텝 계정(이메일/비밀번호)을 만든 뒤
--      파일 맨 아래 "최초 관리자(서기) 지정 SQL"을 실행합니다.
--
-- 안전 원칙
--   * 이 파일에는 실제 교사·스텝·학생 이름이나 사진이 단 한 건도 없습니다.
--   * 시드 데이터는 무지개 7반 "틀"(classes 7행)뿐이며,
--     staff / students / attendance 테이블은 완전히 빈 상태로 시작합니다.
--   * 하드코딩된 비밀번호나 백도어 계정은 없습니다. 관리자(서기) 권한은
--     Supabase Auth 사용자와 staff.user_id 를 연결하고 staff.role = 'admin'
--     으로 지정한 계정에만 부여됩니다.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. 확장
-- ---------------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------------

-- 1-1. 반 (무지개 7반 틀 — 시드 7행만 존재)
create table if not exists public.classes (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug in ('red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet')),
  name         text not null,
  color_hex    text not null check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order   integer not null,
  target_size  integer not null default 8 check (target_size > 0),
  created_at   timestamptz not null default now()
);

-- 1-2. 교사·스텝 (빈 테이블로 시작)
--      role: 'admin'(서기/관리자) | 'teacher'(교사) | 'pastor'(전도사) | 'director'(부장) | 'staff'(스텝)
create table if not exists public.staff (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid unique references auth.users (id) on delete set null,
  name        text not null check (char_length(btrim(name)) > 0),
  role        text not null default 'teacher' check (role in ('admin', 'teacher', 'pastor', 'director', 'staff')),
  class_id    uuid references public.classes (id) on delete set null,
  photo_path  text,
  phone_note  text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 1-3. 학생 (빈 테이블로 시작) — 무학년제, 반 이동 자유
create table if not exists public.students (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) > 0),
  class_id    uuid not null references public.classes (id) on delete restrict,
  photo_path  text,
  memo        text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 1-4. 출석 (빈 테이블로 시작) — 하루에 학생당 한 행
create table if not exists public.attendance (
  id               uuid primary key default gen_random_uuid(),
  attendance_date  date not null,
  student_id       uuid not null references public.students (id) on delete cascade,
  status           text not null check (status in ('present', 'late', 'absent')),
  note             text,
  checked_by       uuid references auth.users (id) on delete set null,
  updated_at       timestamptz not null default now(),
  unique (attendance_date, student_id)
);

-- ---------------------------------------------------------------------------
-- 2. 인덱스
-- ---------------------------------------------------------------------------
create index if not exists idx_staff_user_id        on public.staff (user_id);
create index if not exists idx_staff_class_id       on public.staff (class_id);
create index if not exists idx_students_class_id    on public.students (class_id);
create index if not exists idx_attendance_date      on public.attendance (attendance_date);
create index if not exists idx_attendance_student   on public.attendance (student_id);

-- ---------------------------------------------------------------------------
-- 3. updated_at 자동 갱신 트리거
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_students_touch on public.students;
create trigger trg_students_touch
  before update on public.students
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_attendance_touch on public.attendance;
create trigger trg_attendance_touch
  before update on public.attendance
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. 권한 도우미 함수 (security definer 로 staff RLS 재귀를 피한다)
-- ---------------------------------------------------------------------------
create or replace function public.is_registered_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.staff s
    where s.user_id = auth.uid()
      and s.is_active = true
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.staff s
    where s.user_id = auth.uid()
      and s.is_active = true
      and s.role = 'admin'
  );
$$;

revoke all on function public.is_registered_staff() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.is_registered_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Row Level Security (전 테이블 활성화)
-- ---------------------------------------------------------------------------
alter table public.classes    enable row level security;
alter table public.staff      enable row level security;
alter table public.students   enable row level security;
alter table public.attendance enable row level security;

-- 5-1. classes — 조회: 등록된 스텝 / 변경: 서기(관리자)만
drop policy if exists "classes_staff_select"   on public.classes;
drop policy if exists "classes_admin_insert"   on public.classes;
drop policy if exists "classes_admin_update"   on public.classes;
drop policy if exists "classes_admin_delete"   on public.classes;

create policy "classes_staff_select"
  on public.classes for select
  to authenticated
  using (public.is_registered_staff());

create policy "classes_admin_insert"
  on public.classes for insert
  to authenticated
  with check (public.is_admin());

create policy "classes_admin_update"
  on public.classes for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "classes_admin_delete"
  on public.classes for delete
  to authenticated
  using (public.is_admin());

-- 5-2. staff — 조회: 등록된 스텝 / 변경: 서기(관리자)만
drop policy if exists "staff_staff_select"     on public.staff;
drop policy if exists "staff_admin_insert"     on public.staff;
drop policy if exists "staff_admin_update"     on public.staff;
drop policy if exists "staff_admin_delete"     on public.staff;

create policy "staff_staff_select"
  on public.staff for select
  to authenticated
  using (public.is_registered_staff());

create policy "staff_admin_insert"
  on public.staff for insert
  to authenticated
  with check (public.is_admin());

create policy "staff_admin_update"
  on public.staff for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "staff_admin_delete"
  on public.staff for delete
  to authenticated
  using (public.is_admin());

-- 5-3. students — 조회: 등록된 스텝 / 변경: 서기(관리자)만
drop policy if exists "students_staff_select"  on public.students;
drop policy if exists "students_admin_insert"  on public.students;
drop policy if exists "students_admin_update"  on public.students;
drop policy if exists "students_admin_delete"  on public.students;

create policy "students_staff_select"
  on public.students for select
  to authenticated
  using (public.is_registered_staff());

create policy "students_admin_insert"
  on public.students for insert
  to authenticated
  with check (public.is_admin());

create policy "students_admin_update"
  on public.students for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "students_admin_delete"
  on public.students for delete
  to authenticated
  using (public.is_admin());

-- 5-4. attendance — 조회/기록/수정/삭제 모두 등록된 스텝이면 가능
drop policy if exists "attendance_staff_select" on public.attendance;
drop policy if exists "attendance_staff_insert" on public.attendance;
drop policy if exists "attendance_staff_update" on public.attendance;
drop policy if exists "attendance_staff_delete" on public.attendance;

create policy "attendance_staff_select"
  on public.attendance for select
  to authenticated
  using (public.is_registered_staff());

create policy "attendance_staff_insert"
  on public.attendance for insert
  to authenticated
  with check (public.is_registered_staff());

create policy "attendance_staff_update"
  on public.attendance for update
  to authenticated
  using (public.is_registered_staff())
  with check (public.is_registered_staff());

create policy "attendance_staff_delete"
  on public.attendance for delete
  to authenticated
  using (public.is_registered_staff());

-- ---------------------------------------------------------------------------
-- 6. Storage — 비공개 버킷 'avatars'
--    업로드/수정/삭제: 서기(관리자)만 / 조회(서명 URL 발급): 등록된 스텝
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  5242880, -- 5MB (클라이언트에서 512px WebP/JPEG로 먼저 압축)
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_staff_select" on storage.objects;
drop policy if exists "avatars_admin_insert" on storage.objects;
drop policy if exists "avatars_admin_update" on storage.objects;
drop policy if exists "avatars_admin_delete" on storage.objects;

create policy "avatars_staff_select"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'avatars' and public.is_registered_staff());

create policy "avatars_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'avatars' and public.is_admin());

create policy "avatars_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'avatars' and public.is_admin())
  with check (bucket_id = 'avatars' and public.is_admin());

create policy "avatars_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'avatars' and public.is_admin());

-- ---------------------------------------------------------------------------
-- 7. Realtime — attendance, students, staff 변경 사항을 교사 폰에 즉시 반영
--    (replica identity full: 삭제 이벤트에도 이전 행 전체가 실려 오도록)
-- ---------------------------------------------------------------------------
alter table public.attendance replica identity full;
alter table public.students   replica identity full;
alter table public.staff      replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.attendance;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.students;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.staff;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 8. API(grant) 권한 — RLS 가 행 단위 접근을 다시 제한한다
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.classes, public.staff, public.students, public.attendance to authenticated;

-- ---------------------------------------------------------------------------
-- 9. 시드 — 무지개 7반 "틀"만. 교사·스텝·학생 데이터는 절대 넣지 않는다.
-- ---------------------------------------------------------------------------
insert into public.classes (id, slug, name, color_hex, sort_order, target_size)
values
  ('00000000-0000-4000-8000-000000000001', 'red',    '빨강반', '#DC5A54', 1, 8),
  ('00000000-0000-4000-8000-000000000002', 'orange', '주황반', '#E8893F', 2, 8),
  ('00000000-0000-4000-8000-000000000003', 'yellow', '노랑반', '#D9A526', 3, 8),
  ('00000000-0000-4000-8000-000000000004', 'green',  '초록반', '#4E9E69', 4, 8),
  ('00000000-0000-4000-8000-000000000005', 'blue',   '파랑반', '#3F7FC4', 5, 8),
  ('00000000-0000-4000-8000-000000000006', 'indigo', '남색반', '#46549E', 6, 8),
  ('00000000-0000-4000-8000-000000000007', 'violet', '보라반', '#7D5BB5', 7, 8)
on conflict (slug) do update
  set name        = excluded.name,
      color_hex   = excluded.color_hex,
      sort_order  = excluded.sort_order,
      target_size = excluded.target_size;


-- ============================================================================
-- 최초 관리자(서기) 지정 SQL 예시  —  하드코딩 비밀번호/백도어 없음
-- ----------------------------------------------------------------------------
-- 준비: Supabase Dashboard > Authentication > Users > "Add user" 로
--       서기 계정의 이메일과 비밀번호를 먼저 만듭니다. (Auto Confirm User 켜기)
--
-- (A) 명단(staff)에 이미 등록된 사람을 관리자(서기)로 승격할 때
--     'admin@example.com' → 실제 이메일, '서기이름' → 명단의 이름
--
--   update public.staff
--   set role = 'admin',
--       user_id = (select id from auth.users where email = 'admin@example.com')
--   where name = '서기이름';
--
-- (B) 명단에 없는 새 서기 계정을 바로 만들 때
--
--   insert into public.staff (name, role, user_id)
--   values ('서기이름', 'admin', (select id from auth.users where email = 'admin@example.com'));
--
-- (C) 이미 연결된 계정(교사 등)을 관리자(서기)로 바꿀 때
--
--   update public.staff
--   set role = 'admin'
--   where user_id = (select id from auth.users where email = 'admin@example.com');
--
-- ※ 실행 후 앱에서 로그아웃 → 다시 로그인하면 관리자(서기) 화면이 열립니다.
-- ============================================================================
