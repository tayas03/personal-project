-- register_products: 여러 품목을 한 번에 저장하는 데이터베이스 함수
-- Supabase SQL Editor에서 실행해서 만든다. 이 파일은 기록용 사본이다.
--
-- 받는 값: 품목 배열(JSON). 품목마다 둘 중 하나다.
--   1) 새 물건: name, category, expected_days, quantity, purchased_at
--      (선택: icon, image_path, purchase_url, remind_before_days, price, shared)
--      shared가 true면 내가 속한 "우리 집"과 함께 쓰는 물건으로 만든다 (household.sql 먼저 실행)
--      → products에 물건을 만들고 purchases에 첫 구매 기록을 넣는다.
--   2) 기존 물건에 구매 기록 추가: product_id, quantity, purchased_at (선택: price)
--   price는 그 구매에서 낸 돈 전체(원). 없거나 null이면 가격 없이 저장한다.
--      → purchases에 기록을 넣고, [샀어요]처럼 snoozed_until과 ran_out_at(다 쓴 날)을 비운다.
--
-- 돌려주는 값: 저장한 물건 id 목록
--
-- 한 번의 호출은 하나의 트랜잭션이라, 품목 하나라도 실패하면 전부 저장되지 않는다.
-- security invoker라서 부른 사람의 권한으로 실행되고, 기존 RLS 정책(본인 데이터만)이 그대로 적용된다.
--
-- 2026-11-07: 구매 기록에 가격(price) 추가. 아래 alter table을 먼저 실행한 뒤 함수를 다시 만든다.

alter table public.purchases
  add column if not exists price integer check (price is null or (price >= 0 and price <= 100000000));

-- 2026-11-09: 물건에 [다 썼어요]를 누른 날(ran_out_at) 추가. 다시 사면 비운다.
alter table public.products
  add column if not exists ran_out_at date;

create or replace function public.register_products(items jsonb)
returns setof uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  item jsonb;
  item_no int := 0;
  new_id uuid;
  item_price int;
begin
  if uid is null then
    raise exception '로그인이 필요해요';
  end if;

  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) = 0 then
    raise exception '저장할 품목이 없어요';
  end if;

  if jsonb_array_length(items) > 50 then
    raise exception '한 번에 50개까지 저장할 수 있어요';
  end if;

  for item in select value from jsonb_array_elements(items)
  loop
    item_no := item_no + 1;

    -- 모든 품목에 공통: 개수와 산 날짜
    if coalesce((item->>'quantity')::int, 0) < 1 then
      raise exception '%번째 품목: 개수는 1 이상이어야 해요', item_no;
    end if;
    if item->>'purchased_at' is null then
      raise exception '%번째 품목: 산 날짜가 없어요', item_no;
    end if;
    item_price := nullif(item->>'price', '')::int;
    if item_price is not null and item_price < 0 then
      raise exception '%번째 품목: 가격은 0원 이상이어야 해요', item_no;
    end if;

    if item ? 'product_id' then
      -- 기존 물건에 구매 기록 추가
      insert into public.purchases (user_id, product_id, purchased_at, quantity, price)
      values (
        uid,
        (item->>'product_id')::uuid,
        (item->>'purchased_at')::date,
        (item->>'quantity')::int,
        item_price
      );

      update public.products
      set snoozed_until = null, ran_out_at = null
      where id = (item->>'product_id')::uuid
      returning id into new_id;

      if new_id is null then
        raise exception '%번째 품목: 기존 물건을 찾을 수 없어요', item_no;
      end if;
    else
      -- 새 물건 + 첫 구매 기록
      if coalesce(btrim(item->>'name'), '') = '' then
        raise exception '%번째 품목: 이름이 비어 있어요', item_no;
      end if;
      if coalesce((item->>'expected_days')::int, 0) < 1 then
        raise exception '%번째 품목: 사용 기간은 1일 이상이어야 해요', item_no;
      end if;
      if coalesce((item->>'remind_before_days')::int, 7) < 0 then
        raise exception '%번째 품목: 알림 시점은 0일 이상이어야 해요', item_no;
      end if;

      insert into public.products
        (user_id, name, category, icon, image_path, purchase_url, expected_days, remind_before_days, household_id)
      values (
        uid,
        btrim(item->>'name'),
        coalesce(item->>'category', '기타'),
        nullif(item->>'icon', ''),
        nullif(item->>'image_path', ''),
        nullif(btrim(item->>'purchase_url'), ''),
        (item->>'expected_days')::int,
        coalesce((item->>'remind_before_days')::int, 7),
        case when coalesce((item->>'shared')::boolean, false) then public.my_household_id() end
      )
      returning id into new_id;

      insert into public.purchases (user_id, product_id, purchased_at, quantity, price)
      values (uid, new_id, (item->>'purchased_at')::date, (item->>'quantity')::int, item_price);
    end if;

    return next new_id;
    new_id := null;
  end loop;
end;
$$;

-- 로그인한 사용자만 부를 수 있게
revoke execute on function public.register_products(jsonb) from public, anon;
grant execute on function public.register_products(jsonb) to authenticated;
