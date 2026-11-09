-- 캘린더 연결 (2026-11-09)
-- Supabase SQL Editor에서 실행한다. 이 파일은 사본이다.
--
-- 1) user_settings에 캘린더 주소용 비밀 토큰(calendar_token)을 둔다. 사람마다 다르고 추측하기 어렵다.
--    이미 있는 줄에도 줄마다 다른 값이 채워진다. 웹사이트의 [주소 새로 만들기]가 새 값으로 바꾼다.
-- 2) calendar_products(feed_token): 토큰이 맞는 사람의 물건과 구매 기록을 JSON으로 돌려준다.
--    캘린더 앱은 로그인을 못 해서, 로그인 없이(anon) 부를 수 있게 security definer로 만든다.
--    토큰을 모르면 아무것도 돌려주지 않는다. 예시 물건은 뺀다. 가격·사진 같은 정보는 넣지 않는다.
--
-- ※ household.sql이 이 함수를 "우리 집과 함께 쓰는 물건"까지 포함하는 버전으로 바꾼다.
--    household.sql을 실행한 뒤에는 이 파일의 함수 부분을 다시 실행하지 않는다.

alter table public.user_settings
  add column if not exists calendar_token uuid not null default gen_random_uuid();

create unique index if not exists user_settings_calendar_token_key
  on public.user_settings (calendar_token);

create or replace function public.calendar_products(feed_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'category', p.category,
    'icon', p.icon,
    'image_path', null,
    'purchase_url', p.purchase_url,
    'expected_days', p.expected_days,
    'remind_before_days', p.remind_before_days,
    'snoozed_until', p.snoozed_until,
    'ran_out_at', p.ran_out_at,
    'purchases', coalesce(
      (select jsonb_agg(jsonb_build_object('purchased_at', u.purchased_at, 'quantity', u.quantity))
         from public.purchases u
        where u.product_id = p.id),
      '[]'::jsonb)
  )), '[]'::jsonb)
  from public.products p
  join public.user_settings s on s.user_id = p.user_id
  where s.calendar_token = feed_token
    and p.is_sample = false;
$$;

revoke execute on function public.calendar_products(uuid) from public;
grant execute on function public.calendar_products(uuid) to anon, authenticated;
