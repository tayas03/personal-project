-- 사용자 설정 테이블 (메일 알림 켜기/끄기)
-- Supabase SQL Editor에서 실행한다. 이 파일은 사본이다.
-- 한 사람당 한 줄. 줄이 없으면 메일 알림을 받는 것으로 본다.

create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  email_reminders boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

-- 본인 설정만 조회·추가·수정 (삭제는 계정이 지워질 때 함께 지워짐)
create policy "본인 설정 조회" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "본인 설정 추가" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "본인 설정 수정" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
