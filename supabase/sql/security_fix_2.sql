-- 보안 고치기 2 (2026-11-14): 1단계 보안 점검 6번, 서버 쪽 입력 검사
-- Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다.
-- 실행 전: security_check_2.sql이 모두 0 (https:// 붙일 것 제외)
-- 확인: security_test_2.sql (고친 뒤 모두 "통과")
-- 화면 검사도 같은 범위를 쓴다: src/utils/inputRules.ts
--
-- 규칙
-- - 물건 이름 1~50자(앞뒤 빈칸은 지움), 분류 20자, 아이콘 16자 이하
-- - 사용 기간 1~3650일, 알림 시점 0~365일
-- - 구매처 링크: http(s) 주소만, 2000자 이하. 앞부분이 없으면 https://를 붙인다 (javascript: 같은 주소 막기)
-- - 구매 개수 1~999, 산 날짜 2000-01-01 ~ 오늘(한국 시간)

-- ── 물건: 저장 전에 이름·링크 정리 (제약 조건보다 먼저 실행된다) ──
create or replace function public.normalize_product_input()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.purchase_url := nullif(btrim(new.purchase_url), '');
  if new.purchase_url is not null and new.purchase_url !~* '^[a-z][a-z0-9+.-]*:' then
    new.purchase_url := 'https://' || new.purchase_url;
  end if;
  return new;
end;
$$;

drop trigger if exists normalize_product_input on public.products;
create trigger normalize_product_input
  before insert or update on public.products
  for each row execute function public.normalize_product_input();

-- 이미 저장된 링크 정리 (security_check_2.sql에서 1개)
update public.products
set purchase_url = 'https://' || btrim(purchase_url)
where nullif(btrim(purchase_url), '') is not null
  and btrim(purchase_url) !~* '^[a-z][a-z0-9+.-]*:';

-- ── 물건 제약 조건 ──
alter table public.products drop constraint if exists products_expected_days_check;
alter table public.products drop constraint if exists products_remind_before_days_check;
alter table public.products drop constraint if exists products_name_length;
alter table public.products drop constraint if exists products_category_length;
alter table public.products drop constraint if exists products_icon_length;
alter table public.products drop constraint if exists products_expected_days_range;
alter table public.products drop constraint if exists products_remind_before_days_range;
alter table public.products drop constraint if exists products_purchase_url_format;

alter table public.products
  add constraint products_name_length check (char_length(btrim(name)) between 1 and 50),
  add constraint products_category_length check (char_length(category) <= 20),
  add constraint products_icon_length check (icon is null or char_length(icon) <= 16),
  add constraint products_expected_days_range check (expected_days between 1 and 3650),
  add constraint products_remind_before_days_range check (remind_before_days between 0 and 365),
  add constraint products_purchase_url_format check (
    purchase_url is null
    or (char_length(purchase_url) <= 2000 and purchase_url ~* '^https?://[^[:space:]]+$')
  );

-- ── 구매 기록 제약 조건 ──
alter table public.purchases drop constraint if exists purchases_quantity_check;
alter table public.purchases drop constraint if exists purchases_quantity_range;
alter table public.purchases drop constraint if exists purchases_date_min;

alter table public.purchases
  add constraint purchases_quantity_range check (quantity between 1 and 999),
  add constraint purchases_date_min check (purchased_at >= date '2000-01-01');

-- 산 날짜가 오늘(한국 시간)보다 늦으면 안 된다. "오늘"은 매일 바뀌어서 제약 조건 대신 트리거로 검사한다.
create or replace function public.check_purchase_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.purchased_at is distinct from old.purchased_at)
     and new.purchased_at > (now() at time zone 'Asia/Seoul')::date then
    raise exception '산 날짜는 오늘보다 늦을 수 없어요';
  end if;
  return new;
end;
$$;

drop trigger if exists check_purchase_date on public.purchases;
create trigger check_purchase_date
  before insert or update on public.purchases
  for each row execute function public.check_purchase_date();
