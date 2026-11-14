-- 보안 고치기 2 준비 (2026-11-14): 지금 저장된 데이터가 새 입력 규칙에 걸리는지 세기 (읽기만)
-- 모두 0이어야 security_fix_2.sql이 오류 없이 실행된다. 0이 아니면 고치기 전에 그 줄을 먼저 정리한다.

select '물건 이름이 비었거나 50자 넘음' as 규칙, count(*) as 걸리는_수
  from public.products where char_length(btrim(name)) not between 1 and 50
union all
select '분류가 20자 넘음', count(*) from public.products where char_length(category) > 20
union all
select '아이콘이 16자 넘음', count(*) from public.products where char_length(icon) > 16
union all
select '사용 기간이 1~3650일 밖', count(*) from public.products where expected_days not between 1 and 3650
union all
select '알림 시점이 0~365일 밖', count(*) from public.products where remind_before_days not between 0 and 365
union all
select '구매처 링크가 http(s)가 아니거나 2000자 넘음 (앞에 https:// 붙여도)', count(*)
  from public.products
  where nullif(btrim(purchase_url), '') is not null
    and (char_length(btrim(purchase_url)) > 2000
         or (case when btrim(purchase_url) ~* '^[a-z][a-z0-9+.-]*:' then btrim(purchase_url)
                  else 'https://' || btrim(purchase_url) end) !~* '^https?://[^[:space:]]+$')
union all
select '구매처 링크에 https:// 가 없어 자동으로 붙일 것', count(*)
  from public.products
  where nullif(btrim(purchase_url), '') is not null and btrim(purchase_url) !~* '^[a-z][a-z0-9+.-]*:'
union all
select '구매 개수가 1~999 밖', count(*) from public.purchases where quantity not between 1 and 999
union all
select '산 날짜가 2000년 전이거나 오늘(한국) 뒤', count(*)
  from public.purchases
  where purchased_at < date '2000-01-01' or purchased_at > (now() at time zone 'Asia/Seoul')::date;
