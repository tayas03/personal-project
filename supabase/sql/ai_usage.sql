-- AI 기능 사용 횟수 제한 (2026-11-21)
-- Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다.
--
-- AI 기능(구매 내역 읽기, 사용 기간 추천, 지출 요약)은 서버(Next.js API)가 OpenRouter를 부른다.
-- 팀 키라 비용을 지키려고, 부르기 전에 이 함수로 횟수를 센다.
-- - 한 사람 하루(한국 날짜) 한도: 구매 내역 읽기 20번, 사용 기간 추천 50번, 지출 요약 5번, 말로 기록 30번(2026-11-21 추가, ai_usage_2.sql)
-- - 모든 사람 합쳐 하루 300번
-- - 넘으면 오류(한국어 문구)로 막는다. 화면은 그 문구를 그대로 보여준다.
-- 표는 직접 읽고 쓸 수 없고(정책 없음, 권한 회수), 함수만 쓴다.

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null constraint ai_usage_kind_check check (kind in ('read', 'guess', 'summary', 'record')),
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day, kind)
);
create index if not exists ai_usage_day_idx on public.ai_usage (day);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.use_ai_quota(kind text)
returns integer  -- 오늘 남은 횟수
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Seoul')::date;
  per_user integer;
  used integer;
  total integer;
begin
  if uid is null then raise exception '로그인이 필요해요'; end if;
  per_user := case kind when 'read' then 20 when 'guess' then 50 when 'summary' then 5 when 'record' then 30 end;
  if per_user is null then raise exception '알 수 없는 AI 기능이에요'; end if;

  -- 같은 사람이 동시에 여러 번 눌러도 정확히 세도록 줄을 잠근다
  insert into public.ai_usage (user_id, day, kind, count) values (uid, today, kind, 0)
  on conflict on constraint ai_usage_pkey do nothing;
  select u.count into used from public.ai_usage u
  where u.user_id = uid and u.day = today and u.kind = use_ai_quota.kind
  for update;

  if used >= per_user then
    raise exception '오늘 AI 사용 횟수(%번)를 다 썼어요. 내일 다시 쓸 수 있어요', per_user;
  end if;

  select coalesce(sum(u.count), 0) into total from public.ai_usage u where u.day = today;
  if total >= 300 then
    raise exception '오늘은 AI 기능 사용량이 많아 잠시 쉬어요. 내일 다시 쓸 수 있어요';
  end if;

  update public.ai_usage u set count = u.count + 1
  where u.user_id = uid and u.day = today and u.kind = use_ai_quota.kind;

  -- 오래된 기록 정리 (30일 지난 것)
  delete from public.ai_usage u where u.day < today - 30;

  return per_user - used - 1;
end;
$$;

revoke execute on function public.use_ai_quota(text) from public, anon;
grant execute on function public.use_ai_quota(text) to authenticated;
