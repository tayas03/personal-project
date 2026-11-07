-- 사용자 설정 테이블 (메일 알림 켜기/끄기, 알림 시간)
-- Supabase SQL Editor에서 실행한다. 이 파일은 사본이다.
-- 한 사람당 한 줄. 줄이 없으면 메일 알림을 받는 것으로 본다.

create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  email_reminders boolean not null default true,
  reminder_hour smallint not null default 9 check (reminder_hour between 0 and 23), -- 한국 시간 몇 시에 받을지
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

-- 2026-11-07 추가: 이미 만든 테이블에 알림 시간 칸 넣기 (위 create에는 이미 들어 있음)
alter table public.user_settings
  add column if not exists reminder_hour smallint not null default 9
  check (reminder_hour between 0 and 23);

-- 알림 Cron을 매일 1번(오전 9시) → 매시 정각으로 (알림 함수가 사용자별 시간을 확인함)
-- 알림 함수를 새 코드로 배포한 다음에 실행한다. 예전 함수가 매시 돌면 새벽에 메일이 갈 수 있다.
-- select cron.alter_job(
--   job_id   := (select jobid from cron.job where jobname = 'daily-reminders'),
--   schedule := '0 * * * *'
-- );
