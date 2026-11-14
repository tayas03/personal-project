-- 보안 시험 3 (2026-11-14): 초대 코드 남용 방지
-- Supabase SQL Editor에서 통째로 실행한다. 실제 데이터는 바뀌지 않는다 (시험마다 시험용 집을 만들고 모두 되돌림).
-- 고치기 전: 1~3번 "실패", 4~5번 "통과"
-- 고친 뒤(security_fix_3.sql 실행 후): 1~5번 모두 "통과"

-- 시험 도우미: 이 창 안에서 uid로 로그인한 사람처럼 바꾼다 (되돌리면 원래대로)
create or replace function pg_temp.act_as(uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

drop table if exists pg_temp.security_test;
create temp table security_test (no int, test text, result text);

do $$
declare
  y uuid := (select id from auth.users order by created_at limit 1);  -- 시험할 사용자
  h uuid;
  code text;
  got uuid;
  n int;
  r text;
begin
  if y is null then
    insert into security_test values (0, '시험 데이터', '건너뜀: 사용자가 없어요');
    return;
  end if;

  -- 1. 틀린 코드 10번 뒤 11번째 → 막혀야 한다 (0은 코드에 쓰지 않는 글자라 절대 맞지 않음)
  begin
    for i in 1..10 loop
      begin
        perform pg_temp.act_as(y);
        perform public.join_household('ZZZZZ0');
      exception when others then null;
      end;
    end loop;
    begin
      perform pg_temp.act_as(y);
      perform public.join_household('ZZZZZ0');
      r := '실패: 11번째도 막히지 않았어요';
    exception when others then
      r := case when sqlerrm like '%너무 많이%' then '통과: 막혔어요 (' || sqlerrm || ')'
                else '실패: 횟수 제한이 없어요 (' || sqlerrm || ')' end;
    end;
    raise exception 'ROLLBACK';
  exception when others then
    if sqlerrm <> 'ROLLBACK' then r := '오류: ' || sqlerrm; end if;
  end;
  insert into security_test values (1, '틀린 코드 10번 뒤 11번째 시도', r);

  -- 2. 기한이 지난 코드로 들어가기 → 막혀야 한다
  begin
    delete from public.household_members where user_id = y;
    code := 'T' || substr(md5(random()::text), 1, 5);
    execute 'insert into public.households (name, invite_code, invite_expires_at) values ($1, upper($2), now() - interval ''1 day'')'
      using '시험 집', code;
    perform pg_temp.act_as(y);
    got := public.join_household(code);
    r := case when got is null then '통과: 막혔어요 (코드를 찾을 수 없거나 기한이 지남)' else '실패: 들어가졌어요' end;
    raise exception 'ROLLBACK';
  exception when others then
    if sqlerrm <> 'ROLLBACK' then r := '실패: 기한 기능이 없어요 (' || sqlerrm || ')'; end if;
  end;
  insert into security_test values (2, '기한이 지난 코드로 들어가기', r);

  -- 3. 집 사람이 초대 코드를 직접 쉬운 값으로 바꾸기 → 막혀야 한다
  begin
    delete from public.household_members where user_id = y;
    insert into public.households (name, invite_code) values ('시험 집', 'T' || upper(substr(md5(random()::text), 1, 5)))
      returning id into h;
    insert into public.household_members (user_id, household_id) values (y, h);
    begin
      perform pg_temp.act_as(y);
      update public.households set invite_code = 'AAAAAA' where id = h;
      get diagnostics n = row_count;
      r := case when n = 0 then '통과: 막혔어요 (0줄)' else '실패: 막히지 않았어요' end;
    exception when others then
      r := '통과: 막혔어요 (' || sqlerrm || ')';
    end;
    raise exception 'ROLLBACK';
  exception when others then
    if sqlerrm <> 'ROLLBACK' then r := '오류: ' || sqlerrm; end if;
  end;
  insert into security_test values (3, '집 사람이 초대 코드를 직접 바꾸기', r);

  -- 4. 집 이름 바꾸기 (원래 기능) → 되어야 한다
  begin
    delete from public.household_members where user_id = y;
    insert into public.households (name, invite_code) values ('시험 집', 'T' || upper(substr(md5(random()::text), 1, 5)))
      returning id into h;
    insert into public.household_members (user_id, household_id) values (y, h);
    begin
      perform pg_temp.act_as(y);
      update public.households set name = '새 이름' where id = h;
      get diagnostics n = row_count;
      r := case when n = 1 then '통과: 잘 돼요' else '실패: 바뀌지 않았어요' end;
    exception when others then
      r := '실패: 막혔어요 (' || sqlerrm || ')';
    end;
    raise exception 'ROLLBACK';
  exception when others then
    if sqlerrm <> 'ROLLBACK' then r := '오류: ' || sqlerrm; end if;
  end;
  insert into security_test values (4, '집 이름 바꾸기 (원래 기능)', r);

  -- 5. 맞는 코드로 들어가기 (원래 기능) → 되어야 한다
  begin
    delete from public.household_members where user_id = y;
    code := 'T' || upper(substr(md5(random()::text), 1, 5));
    insert into public.households (name, invite_code) values ('시험 집', code) returning id into h;
    begin
      perform pg_temp.act_as(y);
      got := public.join_household(code);
      r := case when got = h then '통과: 잘 돼요' else '실패: 들어가지지 않았어요' end;
    exception when others then
      r := '실패: 막혔어요 (' || sqlerrm || ')';
    end;
    raise exception 'ROLLBACK';
  exception when others then
    if sqlerrm <> 'ROLLBACK' then r := '오류: ' || sqlerrm; end if;
  end;
  insert into security_test values (5, '맞는 코드로 들어가기 (원래 기능)', r);
end;
$$;

select * from security_test order by no;
