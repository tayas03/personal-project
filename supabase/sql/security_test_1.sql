-- 보안 시험 1 (2026-11-14): 구매 기록·사진 경로 바꾸기
-- Supabase SQL Editor에서 통째로 실행한다. 실제 데이터는 바뀌지 않는다 (시험마다 되돌림).
-- 고치기 전: 1~3번이 "실패", 4~5번이 "통과"
-- 고친 뒤(security_fix_1.sql 실행 후): 1~5번 모두 "통과"
-- 6번은 이미 저장된 사진 경로 점검 (보통 0개, 함께 쓰는 물건에 집 사람이 올린 사진이 있으면 그 수만큼)

drop table if exists pg_temp.security_test;
create temp table security_test (no int, test text, result text);

do $$
declare
  u uuid;              -- 시험할 사용자 (자기 물건에 구매 기록이 있는 사람)
  pur uuid;            -- 그 사람의 구매 기록
  pur_product uuid;    -- 그 기록의 물건
  other_product uuid;  -- 다른 물건 (남의 물건 우선)
  my_product uuid;     -- 그 사람의 물건
  hp uuid;             -- 함께 쓰는 물건의 구매 기록
  hu uuid;             -- 그 기록의 산 사람
  hh uuid;             -- 그 집
  hother uuid;         -- 같은 집의 다른 사람
  n int;
  r text;
begin
  select pu.user_id, pu.id, pu.product_id into u, pur, pur_product
  from public.purchases pu
  join public.products p on p.id = pu.product_id and p.user_id = pu.user_id
  limit 1;

  if u is null then
    insert into security_test values (0, '시험 데이터', '건너뜀: 구매 기록이 있는 물건이 없어요');
    return;
  end if;

  select id into other_product from public.products
  where id <> pur_product
  order by (user_id = u)  -- false(남의 물건)가 먼저
  limit 1;
  select id into my_product from public.products where user_id = u limit 1;

  -- 1. 내 구매 기록을 다른 물건으로 옮기기 → 막혀야 한다
  if other_product is null then
    r := '건너뜀: 다른 물건이 없어요';
  else
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      update public.purchases set product_id = other_product where id = pur;
      get diagnostics n = row_count;
      if n = 0 then raise exception 'BLOCKED'; end if;
      raise exception 'NOT_BLOCKED';
    exception when others then
      r := case when sqlerrm = 'NOT_BLOCKED' then '실패: 막히지 않았어요' else '통과: 막혔어요 (' || sqlerrm || ')' end;
    end;
  end if;
  insert into security_test values (1, '내 구매 기록을 다른 물건으로 옮기기', r);

  -- 2. 함께 쓰는 물건에서 남이 산 기록을 내가 산 것으로 바꾸기 → 막혀야 한다
  select pu.id, pu.user_id, p.household_id into hp, hu, hh
  from public.purchases pu
  join public.products p on p.id = pu.product_id
  where p.household_id is not null
    and (select count(*) from public.household_members m where m.household_id = p.household_id) >= 2
  limit 1;
  select m.user_id into hother from public.household_members m
  where m.household_id = hh and m.user_id is distinct from hu
  limit 1;

  if hp is null or hother is null then
    r := '건너뜀: 2명 이상인 집의 함께 쓰는 물건 구매 기록이 없어요';
  else
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', hother, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      update public.purchases set user_id = hother where id = hp;
      get diagnostics n = row_count;
      if n = 0 then raise exception 'BLOCKED'; end if;
      raise exception 'NOT_BLOCKED';
    exception when others then
      r := case when sqlerrm = 'NOT_BLOCKED' then '실패: 막히지 않았어요' else '통과: 막혔어요 (' || sqlerrm || ')' end;
    end;
  end if;
  insert into security_test values (2, '함께 쓰는 물건에서 산 사람 바꾸기', r);

  -- 3. 내 물건 사진 경로를 남의 폴더 사진으로 바꾸기 → 막혀야 한다
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    update public.products
    set image_path = '00000000-0000-0000-0000-000000000000/' || gen_random_uuid() || '.jpg'
    where id = my_product;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'BLOCKED'; end if;
    raise exception 'NOT_BLOCKED';
  exception when others then
    r := case when sqlerrm = 'NOT_BLOCKED' then '실패: 막히지 않았어요' else '통과: 막혔어요 (' || sqlerrm || ')' end;
  end;
  insert into security_test values (3, '내 물건에 남의 사진 경로 넣기', r);

  -- 4. 내 구매 기록 고치기 (원래 기능) → 되어야 한다
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    update public.purchases set quantity = quantity where id = pur;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'BLOCKED'; end if;
    raise exception 'DONE_OK';
  exception when others then
    r := case when sqlerrm = 'DONE_OK' then '통과: 잘 고쳐져요' else '실패: 막혔어요 (' || sqlerrm || ')' end;
  end;
  insert into security_test values (4, '내 구매 기록 고치기 (원래 기능)', r);

  -- 5. 내 폴더의 사진으로 바꾸기 (원래 기능) → 되어야 한다
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    update public.products
    set image_path = u::text || '/' || gen_random_uuid() || '.jpg'
    where id = my_product;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'BLOCKED'; end if;
    raise exception 'DONE_OK';
  exception when others then
    r := case when sqlerrm = 'DONE_OK' then '통과: 잘 바뀌어요' else '실패: 막혔어요 (' || sqlerrm || ')' end;
  end;
  insert into security_test values (5, '내 사진으로 바꾸기 (원래 기능)', r);

  -- 6. 이미 저장된 사진 경로 점검 (읽기만)
  select count(*) into n from public.products
  where image_path is not null and split_part(image_path, '/', 1) <> user_id::text;
  insert into security_test values (6, '저장된 사진 중 만든 사람 폴더가 아닌 것', n || '개');
end;
$$;

select * from security_test order by no;
