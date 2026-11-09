-- 휴대폰 알림(웹 푸시) 주소 테이블
-- Supabase SQL Editor에서 실행한다. 이 파일은 사본이다.
-- 기기마다 한 줄. 브라우저가 만들어 준 알림 주소(endpoint)와 암호화 열쇠(p256dh, auth)를 저장한다.
-- 알림 함수(send-reminders)가 관리자 권한으로 읽어서 알림을 보내고, 더 이상 쓸 수 없는 주소는 지운다.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

-- 본인 기기 주소만 조회·추가·수정·삭제
create policy "본인 알림 주소 조회" on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "본인 알림 주소 추가" on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "본인 알림 주소 수정" on public.push_subscriptions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "본인 알림 주소 삭제" on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);
