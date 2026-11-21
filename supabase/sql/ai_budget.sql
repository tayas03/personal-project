-- AI 기능 누적 비용 한도 (2026-11-21): 모든 사람 합쳐 10달러까지
-- ai_usage.sql, ai_usage_2.sql을 실행한 뒤 Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다.
--
-- 팀 OpenRouter 키에 직접 한도를 걸 수 없어서, 앱 안에서 막는다.
-- AI를 부를 때마다(use_ai_quota) 그 1회의 **최대** 비용을 spent_usd에 더하고, limit_usd(10달러)를 넘으면 거절한다.
-- 실제 비용은 보통 이보다 훨씬 적다 → 실제 사용액은 항상 한도보다 작다.
-- 한도 바꾸기: update public.ai_budget set limit_usd = 15;   다시 0부터: update public.ai_budget set spent_usd = 0;
-- 지금까지 쓴 양 보기: select spent_usd, limit_usd from public.ai_budget;  (ops_check.sql ⑧)

create table if not exists public.ai_budget (
  id boolean primary key default true check (id),  -- 한 줄만
  limit_usd numeric(10, 4) not null default 10 check (limit_usd >= 0),
  spent_usd numeric(12, 6) not null default 0 check (spent_usd >= 0),
  updated_at timestamptz not null default now()
);
insert into public.ai_budget (id) values (true) on conflict (id) do nothing;
alter table public.ai_budget enable row level security;
revoke all on public.ai_budget from anon, authenticated;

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
  cost numeric;      -- 이번 1회 최대 비용(달러, 넉넉히)
  spent numeric;
  cap numeric;
begin
  if uid is null then raise exception '로그인이 필요해요'; end if;
  per_user := case kind when 'read' then 20 when 'guess' then 50 when 'summary' then 5 when 'record' then 30 end;
  if per_user is null then raise exception '알 수 없는 AI 기능이에요'; end if;
  -- Claude Haiku 5.5(입력 $0.10, 출력 $0.50 / 100만 토큰) 기준 1회 최대 비용. 입력 길이 제한과 max_tokens로 계산한 넉넉한 값
  -- 모델을 바꾸면 이 숫자도 바꿔야 한다 (docs/operations.md)
  cost := case kind when 'read' then 0.003 when 'guess' then 0.001 when 'summary' then 0.002 when 'record' then 0.002 end;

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

  -- 누적 비용 한도 (모든 사람 합쳐). 넘으면 모든 AI 기능을 막는다
  select b.spent_usd, b.limit_usd into spent, cap from public.ai_budget b where b.id for update;
  if spent is null then raise exception 'AI 사용 한도 정보를 찾지 못했어요. 운영자에게 알려 주세요'; end if;
  if spent + cost > cap then
    raise exception 'AI 사용 한도를 다 썼어요. 운영자에게 알려 주세요';
  end if;
  update public.ai_budget b set spent_usd = b.spent_usd + cost, updated_at = now() where b.id;

  update public.ai_usage u set count = u.count + 1
  where u.user_id = uid and u.day = today and u.kind = use_ai_quota.kind;

  -- 오래된 기록 정리 (30일 지난 것)
  delete from public.ai_usage u where u.day < today - 30;

  return per_user - used - 1;
end;
$$;

revoke execute on function public.use_ai_quota(text) from public, anon;
grant execute on function public.use_ai_quota(text) to authenticated;
