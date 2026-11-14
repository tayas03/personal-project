-- 데이터베이스 구조 뽑기 (읽기만, 2026-11-14)
-- Supabase SQL Editor에서 실행하면 칸 하나에 구조 전체가 글자로 나온다. supabase/schema.sql과 실제 DB가 같은지 확인할 때 쓴다.
-- 데이터(물건 이름, 이메일 등)와 비밀 값은 나오지 않는다. Cron 명령은 암호 헤더가 들어 있어서 이름·시간만 뽑는다.

with lines(sec, k1, k2, line) as (
  -- 1. 테이블 칸
  select 1, c.table_name::text, c.ordinal_position,
         format('%s.%s  %s%s%s', c.table_name, c.column_name,
                case when c.data_type = 'USER-DEFINED' then c.udt_name else c.data_type end,
                case when c.is_nullable = 'NO' then ' not null' else '' end,
                coalesce(' default ' || c.column_default, ''))
  from information_schema.columns c
  where c.table_schema = 'public'

  -- 2. 제약 조건 (기본키, 외래키, unique, check)
  union all
  select 2, cl.relname::text, 0, format('%s: %s  %s', cl.relname, co.conname, pg_get_constraintdef(co.oid))
  from pg_constraint co join pg_class cl on cl.oid = co.conrelid
  where co.connamespace = 'public'::regnamespace

  -- 3. 인덱스
  union all
  select 3, tablename::text, 0, indexdef from pg_indexes where schemaname = 'public'

  -- 4. RLS 켜짐 여부
  union all
  select 4, c.relname::text, 0, format('RLS %s: %s', c.relname, case when c.relrowsecurity then 'on' else 'OFF' end)
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'

  -- 5. 정책 (public, storage)
  union all
  select 5, schemaname || '.' || tablename, 0,
         format('policy "%s" on %s.%s for %s to %s%s%s', policyname, schemaname, tablename, cmd,
                array_to_string(roles, ', '),
                coalesce(' using (' || qual || ')', ''), coalesce(' with check (' || with_check || ')', ''))
  from pg_policies where schemaname in ('public', 'storage')

  -- 6. 트리거 (public 테이블, auth.users)
  union all
  select 6, n.nspname || '.' || cl.relname, 0, pg_get_triggerdef(t.oid)
  from pg_trigger t join pg_class cl on cl.oid = t.tgrelid join pg_namespace n on n.oid = cl.relnamespace
  where not t.tgisinternal and (n.nspname = 'public' or (n.nspname = 'auth' and cl.relname = 'users'))

  -- 7. 함수 이름과 설정 (전체 정의는 저장소 사본에 있음)
  union all
  select 7, p.proname::text, 0,
         format('function %s(%s) returns %s  %s  %s', p.proname, pg_get_function_identity_arguments(p.oid),
                pg_get_function_result(p.oid), case when p.prosecdef then 'security definer' else 'security invoker' end,
                coalesce(array_to_string(p.proconfig, ' '), ''))
  from pg_proc p where p.pronamespace = 'public'::regnamespace

  -- 8. 저장소 사본에 없는 함수는 전체 정의 (처음 대시보드에서 만든 profiles 자동 생성 함수 등)
  union all
  select 8, p.proname::text, 0, pg_get_functiondef(p.oid)
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
    and p.proname not in ('my_household_id', 'new_invite_code', 'member_display_name', 'create_household',
      'join_household', 'leave_household', 'regenerate_invite_code', 'calendar_products', 'register_products',
      'check_product_household', 'lock_purchase_owner', 'check_product_image_path', 'normalize_product_input',
      'check_purchase_date')

  -- 9. 함수 실행 권한 (anon, authenticated)
  union all
  select 9, routine_name::text, 0, format('grant execute %s → %s', routine_name, grantee)
  from information_schema.routine_privileges
  where routine_schema = 'public' and grantee in ('anon', 'authenticated')

  -- 10. 테이블 권한 중 눈여겨볼 것 (열 단위 update)
  union all
  select 10, table_name::text, 0, format('column grant %s %s.%s → %s', privilege_type, table_name, column_name, grantee)
  from information_schema.column_privileges
  where table_schema = 'public' and grantee = 'authenticated' and table_name = 'households' and privilege_type = 'UPDATE'

  -- 11. 사진 버킷
  union all
  select 11, id, 0, format('bucket %s public=%s size=%s types=%s', id, public, file_size_limit, allowed_mime_types)
  from storage.buckets

  -- 12. Cron 작업 (명령은 빼고 이름·시간만)
  union all
  select 12, jobname, 0, format('cron %s  "%s"  active=%s', jobname, schedule, active) from cron.job

  -- 13. 확장 기능
  union all
  select 13, extname, 0, format('extension %s %s', extname, extversion) from pg_extension
)
select string_agg(line, E'\n' order by sec, k1, k2, line) as 구조 from lines;
