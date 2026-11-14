-- 보안 고치기 3 (2026-11-14): 1단계 보안 점검 9번, 초대 코드 남용 방지
-- Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다 (household.sql의 함수 두 개를 바꾼다).
-- 확인: security_test_3.sql (고친 뒤 모두 "통과")
--
-- 문제
-- - 초대 코드를 틀려도 횟수 제한이 없고, 코드에 기한이 없었다.
-- - 같은 집 사람이 households 줄을 직접 고쳐 초대 코드를 마음대로(쉬운 값으로) 바꿀 수 있었다.
-- 해결
-- - 틀린 코드는 기록하고, 한 사람이 1시간에 10번 틀리면 1시간 동안 막는다.
-- - 초대 코드는 만든 뒤 7일 동안만 쓸 수 있다. [코드 새로 만들기]를 누르면 다시 7일.
-- - households는 이름(name)만 직접 고칠 수 있다. 초대 코드·기한은 함수로만 바뀐다.

-- ── 초대 코드 기한 ──
alter table public.households
  add column if not exists invite_expires_at timestamptz not null default now() + interval '7 days';

-- ── 틀린 초대 코드 기록 (함수만 읽고 쓴다. 직접 접근 정책 없음) ──
create table if not exists public.household_join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists household_join_attempts_user_idx
  on public.household_join_attempts (user_id, attempted_at);
alter table public.household_join_attempts enable row level security;
revoke all on public.household_join_attempts from anon, authenticated;

-- ── 들어가기: 횟수 제한·기한 확인 ──
-- 틀린 코드는 오류 대신 null을 돌려준다 (오류를 내면 틀린 기록도 함께 취소되기 때문).
-- 화면은 null이면 "코드를 찾을 수 없거나 기한이 지났어요"로 안내한다.
create or replace function public.join_household(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  mine uuid;
begin
  if uid is null then raise exception '로그인이 필요해요'; end if;

  if (select count(*) from public.household_join_attempts
      where user_id = uid and attempted_at > now() - interval '1 hour') >= 10 then
    raise exception '초대 코드를 너무 많이 틀렸어요. 1시간 뒤 다시 시도해 주세요';
  end if;

  select id into hid from public.households
  where invite_code = upper(btrim(code)) and invite_expires_at > now();

  if hid is null then
    delete from public.household_join_attempts where user_id = uid and attempted_at < now() - interval '1 day';
    insert into public.household_join_attempts (user_id) values (uid);
    return null;
  end if;

  select household_id into mine from public.household_members where user_id = uid;
  if mine = hid then return hid; end if;
  if mine is not null then raise exception '이미 다른 집에 들어가 있어요. 먼저 나와 주세요'; end if;
  insert into public.household_members (user_id, household_id, display_name)
  values (uid, hid, public.member_display_name(uid));
  delete from public.household_join_attempts where user_id = uid;
  return hid;
end;
$$;

-- ── 코드 새로 만들기: 기한도 다시 7일 ──
create or replace function public.regenerate_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  hid uuid := public.my_household_id();
  code text;
begin
  if hid is null then raise exception '들어가 있는 집이 없어요'; end if;
  loop
    begin
      code := public.new_invite_code();
      update public.households
      set invite_code = code, invite_expires_at = now() + interval '7 days'
      where id = hid;
      exit;
    exception when unique_violation then
    end;
  end loop;
  return code;
end;
$$;

revoke execute on function public.join_household(text) from public, anon;
revoke execute on function public.regenerate_invite_code() from public, anon;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.regenerate_invite_code() to authenticated;

-- ── households는 이름만 직접 고칠 수 있다 ──
revoke update on public.households from anon, authenticated;
grant update (name) on public.households to authenticated;
