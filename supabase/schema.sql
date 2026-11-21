-- ============================================================
-- RefillMe 데이터베이스 전체 구조 (새로 설치용)
-- ============================================================
-- 만든 날: 2026-11-14. 운영 DB 구조(supabase/sql/export_structure.sql 결과)와 맞춰 확인했다.
-- 사용법: 새 Supabase 프로젝트의 SQL Editor에 이 파일 전체를 붙여 넣고 한 번에 Run.
--         맨 아래 "9. 매시 알림 Cron"만 따로, 값을 채워서 실행한다 (Edge Function 배포 뒤).
-- 구성: 0~8은 아래 파일들을 실행 순서대로 이어 붙인 것이다. 고칠 때는 원본 파일을 고치고 이 파일도 맞춘다.
--   0 기본(이 파일에만 있음) → 1 user_settings.sql → 2 push_subscriptions.sql → 3 calendar.sql
--   → 4 household.sql → 5 register_products.sql → 6 security_fix_1.sql → 7 security_fix_2.sql → 8 security_fix_3.sql
--   → 8-1 ai_usage.sql → 8-2 ai_budget.sql (AI 기능을 쓸 때)
-- 비밀 값은 들어 있지 않다. Cron 암호(CRON_SECRET)는 9번에서 직접 채우고, 채운 내용은 커밋하지 않는다.

-- ============================================================
-- 0. 기본: 확장 기능, 프로필, 물건, 구매 기록, 사진 버킷
-- ============================================================
-- 처음에는 대시보드에서 만든 부분이다. 칸 순서·기본값은 운영 DB와 같다.

-- 매시 알림(9번)에 필요. 대시보드 Integrations → Cron을 켜도 된다.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 프로필: 로그인하면 자동으로 한 줄 생긴다 (handle_new_user 트리거).
-- notify_hour 등 일부 칸은 초기 설계에서 만든 것으로 지금 화면에서는 쓰지 않는다 (알림 설정은 user_settings).
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text,
  email text,
  notify_hour integer default 9,
  timezone text default 'Asia/Seoul',
  default_lead_days integer default 7,
  quiet_start integer,
  quiet_end integer,
  email_fallback boolean default false,
  created_at timestamptz not null default timezone('utc', now())
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, nickname)
  values (new.id, new.email, new.raw_user_meta_data ->> 'name');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 물건. household_id는 4번에서 더한다. 입력 규칙(제약 조건)은 7번.
-- ran_out_at은 원래 5번(register_products.sql)에서 더했지만, 3번 캘린더 함수가 이 칸을 쓰므로 여기서 미리 만든다.
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  category text not null default '생활용품',
  purchase_url text,
  expected_days integer not null,
  remind_before_days integer not null default 7,
  snoozed_until date,           -- [아직 남았어요]로 미룬 날짜
  created_at timestamptz not null default now(),
  last_notified_at date,        -- 마지막으로 알림을 보낸 날 (한국 날짜)
  icon text,                    -- 사용자가 고른 아이콘 (null = 자동)
  image_path text,              -- Storage 사진 경로 "사용자ID/무작위.jpg"
  is_sample boolean not null default false,  -- [예시 물건 넣어보기]로 넣은 물건
  ran_out_at date               -- [다 썼어요]를 누른 날. 다시 사면 비운다
);

-- 구매 기록. price는 5번에서 더한다.
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchased_at date not null default current_date,
  quantity integer not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists purchases_product_id_idx on public.purchases (product_id);

-- 본인 데이터만 (운영 DB와 같은 정책 이름)
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.purchases enable row level security;

create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);
create policy "Users can update own profile" on public.profiles for update using (auth.uid() = id);

create policy products_select_own on public.products for select using (auth.uid() = user_id);
create policy products_insert_own on public.products for insert with check (auth.uid() = user_id);
create policy products_update_own on public.products for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy products_delete_own on public.products for delete using (auth.uid() = user_id);

create policy purchases_select_own on public.purchases for select using (auth.uid() = user_id);
create policy purchases_insert_own on public.purchases for insert with check (
  auth.uid() = user_id
  and exists (select 1 from public.products p where p.id = purchases.product_id and p.user_id = auth.uid())
);
create policy purchases_update_own on public.purchases for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy purchases_delete_own on public.purchases for delete using (auth.uid() = user_id);

-- 물건 사진: 비공개 버킷, 파일당 1MB, JPEG만. 경로 첫 폴더가 내 사용자 ID인 파일만 보기·올리기·지우기
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

create policy "본인 사진 보기" on storage.objects for select to authenticated
  using (bucket_id = 'product-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "본인 사진 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "본인 사진 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'product-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ============================================================
-- 1. 사용자 설정 (supabase/sql/user_settings.sql)
-- ============================================================

-- 사용자 설정 테이블 (메일 알림 켜기/끄기, 알림 시간)
-- Supabase SQL Editor에서 실행한다. 이 파일은 사본이다.
-- 한 사람당 한 줄. 줄이 없으면 메일 알림을 받는 것으로 본다.

create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  email_reminders boolean not null default true,
  reminder_hour smallint not null default 9 check (reminder_hour between 0 and 23), -- 한국 시간 몇 시에 받을지
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

-- 본인 설정만 조회·추가·수정 (삭제는 계정이 지워질 때 함께 지워짐)
create policy "본인 설정 조회" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "본인 설정 추가" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "본인 설정 수정" on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2026-11-07 추가: 이미 만든 테이블에 알림 시간 칸 넣기 (위 create에는 이미 들어 있음)
alter table public.user_settings
  add column if not exists reminder_hour smallint not null default 9
  check (reminder_hour between 0 and 23);

-- 알림 Cron을 매일 1번(오전 9시) → 매시 정각으로 (알림 함수가 사용자별 시간을 확인함)
-- 알림 함수를 새 코드로 배포한 다음에 실행한다. 예전 함수가 매시 돌면 새벽에 메일이 갈 수 있다.
-- select cron.alter_job(
--   job_id   := (select jobid from cron.job where jobname = 'daily-reminders'),
--   schedule := '0 * * * *'
-- );

-- ============================================================
-- 2. 휴대폰 알림 주소 (supabase/sql/push_subscriptions.sql)
-- ============================================================

-- 휴대폰 알림(웹 푸시) 주소 테이블
-- Supabase SQL Editor에서 실행한다. 이 파일은 사본이다.
-- 기기마다 한 줄. 브라우저가 만들어 준 알림 주소(endpoint)와 암호화 열쇠(p256dh, auth)를 저장한다.
-- 알림 함수(send-reminders)가 관리자 권한으로 읽어서 알림을 보내고, 더 이상 쓸 수 없는 주소는 지운다.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

-- 본인 기기 주소만 조회·추가·수정·삭제
create policy "본인 알림 주소 조회" on public.push_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "본인 알림 주소 추가" on public.push_subscriptions
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "본인 알림 주소 수정" on public.push_subscriptions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "본인 알림 주소 삭제" on public.push_subscriptions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ============================================================
-- 3. 캘린더 구독 (supabase/sql/calendar.sql)
-- ============================================================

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

-- ============================================================
-- 4. 우리 집, 함께 쓰기 (supabase/sql/household.sql)
-- ============================================================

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

-- ============================================================
-- 5. 물건 등록 함수, 가격, 다 쓴 날 (supabase/sql/register_products.sql)
-- ============================================================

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

-- ============================================================
-- 6. 보안 고치기 1: 구매 기록 고정, 사진 경로 (supabase/sql/security_fix_1.sql)
-- ============================================================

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

-- ============================================================
-- 7. 보안 고치기 2: 입력 규칙 (supabase/sql/security_fix_2.sql)
-- ============================================================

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

-- ============================================================
-- 8. 보안 고치기 3: 초대 코드 남용 방지 (supabase/sql/security_fix_3.sql)
-- ============================================================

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

-- ============================================================
-- 8-1. AI 기능 사용 횟수 제한 (supabase/sql/ai_usage.sql, 2026-11-21)
-- ============================================================

-- AI 기능 사용 횟수 제한 (2026-11-21)
-- Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다.
--
-- AI 기능(구매 내역 읽기, 사용 기간 추천, 지출 요약)은 서버(Next.js API)가 OpenRouter를 부른다.
-- 팀 키라 비용을 지키려고, 부르기 전에 이 함수로 횟수를 센다.
-- - 한 사람 하루(한국 날짜) 한도: 구매 내역 읽기 20번, 사용 기간 추천 50번, 지출 요약 5번, 말로 기록 30번(2026-11-21 추가, ai_usage_2.sql)
-- - 모든 사람 합쳐 하루 300번
-- - 넘으면 오류(한국어 문구)로 막는다. 화면은 그 문구를 그대로 보여준다.
-- 표는 직접 읽고 쓸 수 없고(정책 없음, 권한 회수), 함수만 쓴다.

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  kind text not null constraint ai_usage_kind_check check (kind in ('read', 'guess', 'summary', 'record')),
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day, kind)
);
create index if not exists ai_usage_day_idx on public.ai_usage (day);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.use_ai_quota(kind text)
returns integer  -- 오늘 남은 횟수
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Seoul')::date;
  per_user integer;
  used integer;
  total integer;
begin
  if uid is null then raise exception '로그인이 필요해요'; end if;
  per_user := case kind when 'read' then 20 when 'guess' then 50 when 'summary' then 5 when 'record' then 30 end;
  if per_user is null then raise exception '알 수 없는 AI 기능이에요'; end if;

  -- 같은 사람이 동시에 여러 번 눌러도 정확히 세도록 줄을 잠근다
  insert into public.ai_usage (user_id, day, kind, count) values (uid, today, kind, 0)
  on conflict on constraint ai_usage_pkey do nothing;
  select u.count into used from public.ai_usage u
  where u.user_id = uid and u.day = today and u.kind = use_ai_quota.kind
  for update;

  if used >= per_user then
    raise exception '오늘 AI 사용 횟수(%번)를 다 썼어요. 내일 다시 쓸 수 있어요', per_user;
  end if;

  select coalesce(sum(u.count), 0) into total from public.ai_usage u where u.day = today;
  if total >= 300 then
    raise exception '오늘은 AI 기능 사용량이 많아 잠시 쉬어요. 내일 다시 쓸 수 있어요';
  end if;

  update public.ai_usage u set count = u.count + 1
  where u.user_id = uid and u.day = today and u.kind = use_ai_quota.kind;

  -- 오래된 기록 정리 (30일 지난 것)
  delete from public.ai_usage u where u.day < today - 30;

  return per_user - used - 1;
end;
$$;

revoke execute on function public.use_ai_quota(text) from public, anon;
grant execute on function public.use_ai_quota(text) to authenticated;

-- ============================================================
-- 8-2. AI 기능 누적 비용 한도 10달러 (supabase/sql/ai_budget.sql, 2026-11-21) — 위 use_ai_quota를 비용 한도가 있는 것으로 바꾼다
-- ============================================================

-- AI 기능 누적 비용 한도 (2026-11-21): 모든 사람 합쳐 10달러까지
-- ai_usage.sql, ai_usage_2.sql을 실행한 뒤 Supabase SQL Editor에서 한 번에 실행한다. 이 파일은 사본이다.
--
-- 팀 OpenRouter 키에 직접 한도를 걸 수 없어서, 앱 안에서 막는다.
-- AI를 부를 때마다(use_ai_quota) 그 1회의 **최대** 비용을 spent_usd에 더하고, limit_usd(10달러)를 넘으면 거절한다.
-- 실제 비용은 보통 이보다 훨씬 적다 → 실제 사용액은 항상 한도보다 작다.
-- 한도 바꾸기: update public.ai_budget set limit_usd = 15;   다시 0부터: update public.ai_budget set spent_usd = 0;
-- 지금까지 쓴 양 보기: select spent_usd, limit_usd from public.ai_budget;  (ops_check.sql ⑧)

create table if not exists public.ai_budget (
  id boolean primary key default true check (id),  -- 한 줄만
  limit_usd numeric(10, 4) not null default 10 check (limit_usd >= 0),
  spent_usd numeric(12, 6) not null default 0 check (spent_usd >= 0),
  updated_at timestamptz not null default now()
);
insert into public.ai_budget (id) values (true) on conflict (id) do nothing;
alter table public.ai_budget enable row level security;
revoke all on public.ai_budget from anon, authenticated;

create or replace function public.use_ai_quota(kind text)
returns integer  -- 오늘 남은 횟수
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Seoul')::date;
  per_user integer;
  used integer;
  total integer;
  cost numeric;      -- 이번 1회 최대 비용(달러, 넉넉히)
  spent numeric;
  cap numeric;
begin
  if uid is null then raise exception '로그인이 필요해요'; end if;
  per_user := case kind when 'read' then 20 when 'guess' then 50 when 'summary' then 5 when 'record' then 30 end;
  if per_user is null then raise exception '알 수 없는 AI 기능이에요'; end if;
  -- Claude Haiku 5.5(입력 $0.10, 출력 $0.50 / 100만 토큰) 기준 1회 최대 비용. 입력 길이 제한과 max_tokens로 계산한 넉넉한 값
  -- 모델을 바꾸면 이 숫자도 바꿔야 한다 (docs/operations.md)
  cost := case kind when 'read' then 0.003 when 'guess' then 0.001 when 'summary' then 0.002 when 'record' then 0.002 end;

  -- 같은 사람이 동시에 여러 번 눌러도 정확히 세도록 줄을 잠근다
  insert into public.ai_usage (user_id, day, kind, count) values (uid, today, kind, 0)
  on conflict on constraint ai_usage_pkey do nothing;
  select u.count into used from public.ai_usage u
  where u.user_id = uid and u.day = today and u.kind = use_ai_quota.kind
  for update;

  if used >= per_user then
    raise exception '오늘 AI 사용 횟수(%번)를 다 썼어요. 내일 다시 쓸 수 있어요', per_user;
  end if;

  select coalesce(sum(u.count), 0) into total from public.ai_usage u where u.day = today;
  if total >= 300 then
    raise exception '오늘은 AI 기능 사용량이 많아 잠시 쉬어요. 내일 다시 쓸 수 있어요';
  end if;

  -- 누적 비용 한도 (모든 사람 합쳐). 넘으면 모든 AI 기능을 막는다
  select b.spent_usd, b.limit_usd into spent, cap from public.ai_budget b where b.id for update;
  if spent is null then raise exception 'AI 사용 한도 정보를 찾지 못했어요. 운영자에게 알려 주세요'; end if;
  if spent + cost > cap then
    raise exception 'AI 사용 한도를 다 썼어요. 운영자에게 알려 주세요';
  end if;
  update public.ai_budget b set spent_usd = b.spent_usd + cost, updated_at = now() where b.id;

  update public.ai_usage u set count = u.count + 1
  where u.user_id = uid and u.day = today and u.kind = use_ai_quota.kind;

  -- 오래된 기록 정리 (30일 지난 것)
  delete from public.ai_usage u where u.day < today - 30;

  return per_user - used - 1;
end;
$$;

revoke execute on function public.use_ai_quota(text) from public, anon;
grant execute on function public.use_ai_quota(text) to authenticated;

-- ============================================================
-- 9. 매시 알림 Cron (따로 실행, 값 채우기)
-- ============================================================
-- Edge Function send-reminders를 배포하고 Secrets(CRON_SECRET 등)를 넣은 뒤에 실행한다.
-- <프로젝트 주소>: Settings → API의 Project URL (예: https://abcd1234.supabase.co)
-- <함수 주소>: Edge Functions 목록의 함수 URL 끝부분 (지금 운영은 rapid-service)
-- <CRON_SECRET 값>: Edge Function Secrets에 넣은 값과 같은 값. 채운 SQL은 저장소에 커밋하지 않는다.
-- 응답 대기 30초: 기본 5초로는 함수가 끝나기 전에 끊겨 메일이 안 간다 (docs/operations.md).
--
-- select cron.schedule(
--   'daily-reminders',
--   '0 * * * *',
--   $cron$
--   select net.http_post(
--     url := '<프로젝트 주소>/functions/v1/<함수 주소>',
--     headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET 값>'),
--     body := '{}'::jsonb,
--     timeout_milliseconds := 30000
--   );
--   $cron$
-- );
