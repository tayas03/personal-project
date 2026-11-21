-- AI 기능 사용 횟수 제한 2 (2026-11-21): "말로 빠르게 기록"(kind 'record', 한 사람 하루 30번) 추가
-- ai_usage.sql을 실행한 뒤에 Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다.
-- 전체 하루 300번 제한은 그대로다.

alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check check (kind in ('read', 'guess', 'summary', 'record'));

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
