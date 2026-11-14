-- 보안 시험 2 (2026-11-14): 서버 쪽 입력 검사
-- Supabase SQL Editor에서 통째로 실행한다. 실제 데이터는 바뀌지 않는다 (시험마다 되돌림).
-- 고치기 전: 1~8번 대부분 "실패", 9~10번 "통과"
-- 고친 뒤(security_fix_2.sql 실행 후): 1~10번 모두 "통과"

-- 시험 도우미: 로그인한 사람(uid)처럼 SQL 한 줄을 실행해 보고 결과를 글자로 돌려준다 (이 창에서만 쓰는 임시 함수)
create or replace function pg_temp.try_as(uid uuid, stmt text, should_block boolean, check_sql text default null)
returns text
language plpgsql
as $$
declare
  n int;
  ok boolean;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    execute stmt;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'BLOCKED(0줄)'; end if;
    if check_sql is not null then
      execute check_sql into ok;
      if not coalesce(ok, false) then raise exception 'CHECK_FAILED'; end if;
    end if;
    raise exception 'DONE';  -- 성공했어도 되돌리기 위해 일부러 오류
  exception when others then
    if sqlerrm = 'DONE' then
      return case when should_block then '실패: 막히지 않았어요' else '통과: 잘 돼요' end;
    elsif sqlerrm = 'CHECK_FAILED' then
      return '실패: 저장은 됐지만 값이 정리되지 않았어요';
    else
      return case when should_block then '통과: 막혔어요 (' || sqlerrm || ')'
                  else '실패: 막혔어요 (' || sqlerrm || ')' end;
    end if;
  end;
end;
$$;

drop table if exists pg_temp.security_test;
create temp table security_test (no int, test text, result text);

do $$
declare
  u uuid;      -- 시험할 사용자
  prod uuid;   -- 그 사람의 물건
  pur uuid;    -- 그 물건의 구매 기록
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select pu.user_id, pu.product_id, pu.id into u, prod, pur
  from public.purchases pu
  join public.products p on p.id = pu.product_id and p.user_id = pu.user_id
  limit 1;

  if u is null then
    insert into security_test values (0, '시험 데이터', '건너뜀: 구매 기록이 있는 물건이 없어요');
    return;
  end if;

  insert into security_test values
  (1, '물건 이름 51자',
    pg_temp.try_as(u, format('update public.products set name = %L where id = %L', repeat('가', 51), prod), true)),
  (2, '물건 이름이 빈칸뿐',
    pg_temp.try_as(u, format('update public.products set name = %L where id = %L', '   ', prod), true)),
  (3, '사용 기간 5000일',
    pg_temp.try_as(u, format('update public.products set expected_days = 5000 where id = %L', prod), true)),
  (4, '알림 시점 1000일 전',
    pg_temp.try_as(u, format('update public.products set remind_before_days = 1000 where id = %L', prod), true)),
  (5, '구매처 링크에 javascript: 주소',
    pg_temp.try_as(u, format('update public.products set purchase_url = %L where id = %L', 'javascript:alert(1)', prod), true)),
  (6, '구매처 링크 앞부분 없이 → https:// 자동으로 붙음',
    pg_temp.try_as(u, format('update public.products set purchase_url = %L where id = %L', 'coupang.com/x', prod), false,
      format('select purchase_url = %L from public.products where id = %L', 'https://coupang.com/x', prod))),
  (7, '구매 개수 5000개',
    pg_temp.try_as(u, format('update public.purchases set quantity = 5000 where id = %L', pur), true)),
  (8, '산 날짜가 내일',
    pg_temp.try_as(u, format('insert into public.purchases (user_id, product_id, purchased_at, quantity) values (%L, %L, %L, 1)', u, prod, today + 1), true)),
  (9, '물건 정보 그대로 저장 (원래 기능)',
    pg_temp.try_as(u, format('update public.products set name = name, expected_days = expected_days, remind_before_days = remind_before_days, purchase_url = purchase_url where id = %L', prod), false)),
  (10, '오늘 날짜로 샀어요 기록 (원래 기능)',
    pg_temp.try_as(u, format('insert into public.purchases (user_id, product_id, purchased_at, quantity) values (%L, %L, %L, 1)', u, prod, today), false));
end;
$$;

select * from security_test order by no;
