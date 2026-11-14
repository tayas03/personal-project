-- 보안 고치기 1 (2026-11-14): 1단계 보안 점검 3번·10번
-- Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다.
-- 확인: supabase/sql/security_test_1.sql (고친 뒤 1~5번 모두 "통과")
--
-- 문제
-- - 구매 기록 기본 정책(purchases_update_own)이 산 사람만 확인해서, 내 기록을 남의 물건으로 옮길 수 있었다.
-- - 함께 쓰는 물건의 구매 기록에서 산 사람(user_id)을 다른 사람으로 바꿀 수 있었다 (지출이 남에게 잡힘).
-- - 물건의 사진 경로(image_path)를 남의 폴더 사진으로 바꾸면 "우리 집 물건 사진 보기" 정책으로 그 사진을 볼 수 있었다.
-- 해결
-- - 구매 기록이 만들어진 뒤에는 물건과 산 사람을 바꿀 수 없다 (화면에서도 바꾸는 기능이 없다).
-- - 사진 경로는 지금 로그인한 사람의 폴더("내 id/무작위.jpg")일 때만 새로 넣을 수 있다.

-- ── 구매 기록: 물건·산 사람 고정 ──
create or replace function public.lock_purchase_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.product_id is distinct from old.product_id then
    raise exception '구매 기록의 물건은 바꿀 수 없어요';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception '구매 기록의 산 사람은 바꿀 수 없어요';
  end if;
  return new;
end;
$$;

drop trigger if exists lock_purchase_owner on public.purchases;
create trigger lock_purchase_owner
  before update on public.purchases
  for each row execute function public.lock_purchase_owner();

-- ── 물건 사진: 내 폴더의 사진만 ──
-- 관리자(SQL Editor, 알림 함수)는 auth.uid()가 없어서 검사하지 않는다.
create or replace function public.check_product_image_path()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.image_path is not null
     and (tg_op = 'INSERT' or new.image_path is distinct from old.image_path)
     and auth.uid() is not null
     and new.image_path !~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.jpg$') then
    raise exception '내가 올린 사진만 쓸 수 있어요';
  end if;
  return new;
end;
$$;

drop trigger if exists check_product_image_path on public.products;
create trigger check_product_image_path
  before insert or update on public.products
  for each row execute function public.check_product_image_path();
