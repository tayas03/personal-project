-- 운영 점검 (읽기만, 2026-11-14): 알림이 잘 돌고 있는지 한 번에 보기
-- 언제: 주 1회, 또는 "메일·휴대폰 알림이 안 와요" 할 때. Supabase SQL Editor에서 실행한다.
-- 보는 법: docs/operations.md의 "실패 알아차리기"
-- 참고: net._http_response는 최근 6시간 것만 남는다(pg_net 기본값). Cron 기록(cron.job_run_details)은 더 오래 남는다.

select '① Cron 실행 (최근 7일)' as 항목, d.status as 값, count(*)::text as 수
from cron.job_run_details d
join cron.job j on j.jobid = d.jobid
where j.jobname = 'daily-reminders' and d.start_time > now() - interval '7 days'
group by d.status

union all
select '② 알림 함수 응답 코드 (최근 6시간)',
       coalesce(r.status_code::text, case when r.timed_out then '시간 초과' else '응답 없음' end),
       count(*)::text
from net._http_response r
where r.created > now() - interval '6 hours'
group by 2

union all
select '③ 마지막 응답 시각 (한국 시간)',
       coalesce(to_char(max(r.created) at time zone 'Asia/Seoul', 'MM-DD HH24:MI'), '없음'),
       ''
from net._http_response r

union all
select '④ 설정·알림 주소·집 정보를 못 읽은 응답 (최근 6시간)', '', count(*)::text
from net._http_response r
where r.created > now() - interval '6 hours' and r.status_code = 200
  and coalesce(
        (case when r.status_code = 200 then r.content::jsonb end) ->> 'settingsError',
        (case when r.status_code = 200 then r.content::jsonb end) ->> 'subsError',
        (case when r.status_code = 200 then r.content::jsonb end) ->> 'membersError'
      ) is not null

union all
select '⑤ 메일 실패 사용자 수 (최근 6시간)', '', count(*)::text
from net._http_response r,
     jsonb_array_elements(case when r.status_code = 200 then r.content::jsonb -> 'results' end) e
where r.created > now() - interval '6 hours' and r.status_code = 200
  and e ? 'email' and e ->> 'email' <> 'sent'

union all
select '⑥ 휴대폰 알림 실패가 있는 사용자 수 (최근 6시간)', '', count(*)::text
from net._http_response r,
     jsonb_array_elements(case when r.status_code = 200 then r.content::jsonb -> 'results' end) e
where r.created > now() - interval '6 hours' and r.status_code = 200
  and e ? 'pushErrors'

union all
select '⑦ 오늘 AI 사용 횟수 (한국 날짜)', a.kind, sum(a.count)::text
from public.ai_usage a
where a.day = (now() at time zone 'Asia/Seoul')::date
group by a.kind

union all
select '⑧ AI 누적 비용 (넉넉한 예상값, 달러)', b.spent_usd::text || ' / ' || b.limit_usd::text, ''
from public.ai_budget b;
