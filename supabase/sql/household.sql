-- 룸메이트·가족과 함께 쓰기: "우리 집" (2026-11-09)
-- Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다.
--
-- 구조
-- - households: 집 하나 (이름, 초대 코드 6자리)
-- - household_members: 사람마다 한 줄 (user_id가 기본키라 한 사람은 집 하나에만)
-- - products.household_id: 값이 있으면 "우리 집과 함께" 쓰는 물건, null이면 "나만 보기"
-- 규칙
-- - 함께 쓰는 물건: 같은 집 사람 모두가 보고, 정보 고치기·구매 기록 추가·고치기·삭제를 할 수 있다.
-- - 물건 삭제와 공유 바꾸기는 만든 사람(user_id)만 (기존 "본인 데이터" 정책).
-- - 물건 주인은 바꿀 수 없고, 내가 속하지 않은 집에는 물건을 넣을 수 없다 (트리거).
-- - 기존 정책은 그대로 두고 "함께 쓰는 물건" 정책을 더한다 (Postgres 정책은 하나라도 맞으면 허용).

-- ── 테이블 ──
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default '우리 집' check (char_length(name) between 1 and 20),
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  display_name text not null default '',
  joined_at timestamptz not null default now()
);
create index if not exists household_members_household_id_idx on public.household_members (household_id);

alter table public.products
  add column if not exists household_id uuid references public.households (id) on delete set null;
create index if not exists products_household_id_idx on public.products (household_id);

alter table public.households enable row level security;
alter table public.household_members enable row level security;

-- ── 도우미 함수 ──
-- 지금 로그인한 사람의 집 id (없으면 null). 정책 안에서 쓰므로 security definer로 RLS를 거치지 않는다.
create or replace function public.my_household_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select household_id from public.household_members where user_id = auth.uid()
$$;

-- 초대 코드 6자리 (헷갈리는 0·O·1·I 제외)
create or replace function public.new_invite_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6)
$$;

-- 집 사람 목록에 보여줄 이름: Google 이름, 없으면 이메일 앞부분
create or replace function public.member_display_name(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    nullif(u.raw_user_meta_data ->> 'name', ''),
    split_part(u.email, '@', 1),
    '함께 쓰는 사람'
  )
  from auth.users u
  where u.id = uid
$$;

-- ── 집 정책 ──
drop policy if exists "우리 집 보기" on public.households;
create policy "우리 집 보기" on public.households
  for select to authenticated using (id = (select public.my_household_id()));

drop policy if exists "우리 집 이름 바꾸기" on public.households;
create policy "우리 집 이름 바꾸기" on public.households
  for update to authenticated
  using (id = (select public.my_household_id()))
  with check (id = (select public.my_household_id()));

drop policy if exists "우리 집 사람 보기" on public.household_members;
create policy "우리 집 사람 보기" on public.household_members
  for select to authenticated using (household_id = (select public.my_household_id()));
-- 들어가기·나가기는 아래 함수로만 (직접 추가·삭제 정책 없음)

-- ── 함께 쓰는 물건 정책 (기존 "본인 데이터" 정책에 더함) ──
drop policy if exists "우리 집 물건 조회" on public.products;
create policy "우리 집 물건 조회" on public.products
  for select to authenticated
  using (household_id is not null and household_id = (select public.my_household_id()));

drop policy if exists "우리 집 물건 수정" on public.products;
create policy "우리 집 물건 수정" on public.products
  for update to authenticated
  using (household_id is not null and household_id = (select public.my_household_id()))
  with check (household_id = (select public.my_household_id()));

-- 구매 기록: 볼 수 있는 물건(내 물건 + 함께 쓰는 물건)의 기록은 볼 수 있다
drop policy if exists "보이는 물건의 구매 기록 조회" on public.purchases;
create policy "보이는 물건의 구매 기록 조회" on public.purchases
  for select to authenticated
  using (exists (select 1 from public.products p where p.id = purchases.product_id));

drop policy if exists "우리 집 물건에 구매 기록 추가" on public.purchases;
create policy "우리 집 물건에 구매 기록 추가" on public.purchases
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.household_id = (select public.my_household_id())
    )
  );

drop policy if exists "우리 집 물건 구매 기록 수정" on public.purchases;
create policy "우리 집 물건 구매 기록 수정" on public.purchases
  for update to authenticated
  using (exists (
    select 1 from public.products p
    where p.id = purchases.product_id and p.household_id = (select public.my_household_id())
  ))
  with check (exists (
    select 1 from public.products p
    where p.id = product_id and p.household_id = (select public.my_household_id())
  ));

drop policy if exists "우리 집 물건 구매 기록 삭제" on public.purchases;
create policy "우리 집 물건 구매 기록 삭제" on public.purchases
  for delete to authenticated
  using (exists (
    select 1 from public.products p
    where p.id = purchases.product_id and p.household_id = (select public.my_household_id())
  ));

-- 함께 쓰는 물건의 사진은 같은 집 사람도 볼 수 있다
drop policy if exists "우리 집 물건 사진 보기" on storage.objects;
create policy "우리 집 물건 사진 보기" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'product-photos'
    and exists (select 1 from public.products p where p.image_path = objects.name)
  );

-- ── 보안 트리거: 물건 주인은 바꿀 수 없고, 내가 속한 집에만 넣을 수 있다 ──
create or replace function public.check_product_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception '물건을 만든 사람은 바꿀 수 없어요';
  end if;
  if new.household_id is not null
     and (tg_op = 'INSERT' or new.household_id is distinct from old.household_id)
     and new.household_id is distinct from
       (select m.household_id from public.household_members m where m.user_id = new.user_id) then
    raise exception '만든 사람이 속한 집에만 함께 쓸 수 있어요';
  end if;
  return new;
end;
$$;

drop trigger if exists check_product_household on public.products;
create trigger check_product_household
  before insert or update on public.products
  for each row execute function public.check_product_household();

-- ── 집 만들기·들어가기·나가기·코드 새로 만들기 ──
create or replace function public.create_household(household_name text default '우리 집')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
begin
  if uid is null then raise exception '로그인이 필요해요'; end if;
  if exists (select 1 from public.household_members where user_id = uid) then
    raise exception '이미 다른 집에 들어가 있어요. 먼저 나와 주세요';
  end if;
  loop
    begin
      insert into public.households (name, invite_code)
      values (coalesce(nullif(btrim(household_name), ''), '우리 집'), public.new_invite_code())
      returning id into hid;
      exit;
    exception when unique_violation then
      -- 초대 코드가 겹치면 다시 만든다
    end;
  end loop;
  insert into public.household_members (user_id, household_id, display_name)
  values (uid, hid, public.member_display_name(uid));
  return hid;
end;
$$;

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
  select id into hid from public.households where invite_code = upper(btrim(code));
  if hid is null then raise exception '초대 코드를 찾을 수 없어요. 다시 확인해 주세요'; end if;
  select household_id into mine from public.household_members where user_id = uid;
  if mine = hid then return hid; end if;
  if mine is not null then raise exception '이미 다른 집에 들어가 있어요. 먼저 나와 주세요'; end if;
  insert into public.household_members (user_id, household_id, display_name)
  values (uid, hid, public.member_display_name(uid));
  return hid;
end;
$$;

-- 나가면 내가 만든 함께 쓰는 물건은 다시 "나만 보기"가 된다. 마지막 사람이 나가면 집도 지운다.
create or replace function public.leave_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
begin
  select household_id into hid from public.household_members where user_id = uid;
  if hid is null then return; end if;
  update public.products set household_id = null where user_id = uid and household_id = hid;
  delete from public.household_members where user_id = uid;
  if not exists (select 1 from public.household_members where household_id = hid) then
    delete from public.households where id = hid;
  end if;
end;
$$;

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
      update public.households set invite_code = code where id = hid;
      exit;
    exception when unique_violation then
    end;
  end loop;
  return code;
end;
$$;

-- 실행 권한: 로그인한 사람만. 내부용 함수는 직접 못 부르게
revoke execute on function public.member_display_name(uuid) from public, anon, authenticated;
revoke execute on function public.new_invite_code() from public, anon, authenticated;
revoke execute on function public.create_household(text) from public, anon;
revoke execute on function public.join_household(text) from public, anon;
revoke execute on function public.leave_household() from public, anon;
revoke execute on function public.regenerate_invite_code() from public, anon;
grant execute on function public.my_household_id() to authenticated;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.leave_household() to authenticated;
grant execute on function public.regenerate_invite_code() to authenticated;

-- ── 캘린더도 함께 쓰는 물건을 포함 (calendar.sql의 함수를 바꿈) ──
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
  from public.user_settings s
  join public.products p
    on p.user_id = s.user_id
    or (p.household_id is not null
        and p.household_id = (select m.household_id from public.household_members m where m.user_id = s.user_id))
  where s.calendar_token = feed_token
    and p.is_sample = false;
$$;
