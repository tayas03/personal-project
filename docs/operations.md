# RefillMe 운영 메모: 문제가 생겼을 때

8주차 강의 「문제가 생기면」 기준. 서비스를 운영하다 문제가 생겼을 때 어디를 먼저 보고, 어떻게 되돌리는지 정리한다. 비밀 값은 이 문서에 적지 않는다(이름과 위치만).

## 구성 한눈에 보기

```
사용자 브라우저·휴대폰 홈 화면 앱
  └─ Vercel (Next.js 화면, /api/calendar)  ← GitHub master에 push하면 자동 배포
       └─ Supabase
            ├─ Auth (Google 로그인)
            ├─ Postgres (테이블·RLS·데이터베이스 함수·트리거)
            ├─ Storage (product-photos, 비공개)
            ├─ Cron daily-reminders (매시 정각) → Edge Function send-reminders (주소 rapid-service)
            │                                       ├─ Resend (알림 메일)
            │                                       └─ 웹 푸시 (휴대폰 알림)
            └─ net._http_response (함수 응답 기록, 6시간)
```

## 로그 보는 곳

| 무엇 | 어디서 | 무엇을 알 수 있나 |
| --- | --- | --- |
| 빌드 로그 | Vercel → 프로젝트 → **Deployments** → 배포 하나 → **Building** | 배포가 왜 실패했는지 (타입 오류, 패키지 설치 실패) |
| 서버 함수 로그 | Vercel → 프로젝트 → **Logs** | `/auth/callback`(로그인), `/api/calendar`(캘린더 구독) 오류. 로그인 실패는 `[callback]`으로 남음 |
| 브라우저 콘솔 | 사이트에서 **Cmd+Option+J**(Chrome) | 화면 오류의 원본. 화면에는 쉬운 문구만 나오고 원본은 `[RefillMe 오류]`로 여기에 남음 |
| Supabase 로그 | Supabase → **Logs** (API, Postgres, Auth) | 데이터베이스 요청 실패, 로그인 기록 |
| Edge Function 로그 | Supabase → **Edge Functions** → send-reminders → **Logs** / **Invocations** | 알림 함수가 실행됐는지, 오류 메시지 |
| Cron 실행 기록 | Supabase → **Integrations → Cron** → daily-reminders → 실행 기록, 또는 SQL `cron.job_run_details` | 매시 정각 실행이 성공했는지 |
| 함수 응답 내용 | SQL `net._http_response` (최근 6시간) | 보낸 사람 수, 사용자별 메일 결과(`email`), 휴대폰 알림 결과(`push`, `pushErrors`) |
| 메일 발송 기록 | Resend → **Logs** / **Emails** | 메일이 실제로 나갔는지, 반송됐는지 |

## 증상별로 먼저 볼 곳

| 증상 | 먼저 볼 곳 | 흔한 원인과 해결 |
| --- | --- | --- |
| **빌드 실패** (Vercel 배포가 Error) | Vercel 빌드 로그의 빨간 줄 | 내 컴퓨터에서 `npm run build`를 먼저 돌려 같은 오류를 확인 → 고쳐서 다시 push. 급하면 아래 "되돌리기" |
| **404** | 주소 철자, `src/app/` 폴더 이름 | 없는 화면 주소. 물건 주소는 다른 계정이면 "물건을 찾을 수 없어요"가 정상(RLS) |
| **수정이 반영 안 됨** | `git status -sb`, Vercel Deployments | push를 안 함(`[ahead N]`) → `git push`. 배포가 아직 Building. 브라우저 캐시 → **Cmd+Shift+R**. 데이터베이스 함수·Edge Function은 push로 반영되지 않음 → SQL Editor에서 실행, 대시보드에서 Deploy |
| **로그인 실패** | Vercel Logs의 `[callback]`, Supabase Auth 로그 | Supabase **URL Configuration**(Site URL, Redirect URLs)에 배포 주소가 있는지, Google Cloud의 승인된 리디렉션 URI, Google Client Secret 만료 |
| **저장 안 됨** | 화면의 안내 문구, 브라우저 콘솔의 `[RefillMe 오류]` | 입력 규칙(이름 50자 등)에 걸림, 오래 열어 둔 탭의 로그인 만료 → 새로고침 후 다시 로그인, 인터넷 끊김 |
| **메일 안 옴** | `supabase/sql/ops_check.sql` 실행 → Edge Function 로그 → Resend Logs | Cron 실패·시간 초과(30초), 알림 시간이 아직 안 됨, 오늘 이미 보냄(`last_notified_at`), 메일 알림 꺼짐. Resend 테스트 발신 주소라 **Resend 계정 이메일로만** 감 |
| **휴대폰 알림 안 옴** | 계정 메뉴 [테스트 알림 보내기], `ops_check.sql` ⑥ | 기기 알림 권한, 아이폰은 홈 화면 앱에서만, 맥은 시스템 설정 → 알림 → Chrome. VAPID 키를 바꿨다면 기기마다 알림을 다시 켜야 함 |
| **사이트는 열리는데 데이터가 안 나옴 / `DNS_PROBE_FINISHED_NXDOMAIN`** | Supabase 대시보드 첫 화면 | 무료 플랜 일시정지 → 대시보드에서 **Restore project** |
| **캘린더 일정이 안 바뀜** | 캘린더 앱의 새로 고침 주기 | 구독 캘린더는 앱이 몇 시간~하루마다 가져옴. 주소를 새로 만들었다면 예전 주소는 빈 캘린더 |

## 되돌리기

### 화면 코드 (Vercel)

1. **바로 되돌리기 (Instant Rollback):** Vercel → Deployments → 잘 되던 배포의 **⋯** → **Promote to Production**(또는 **Instant Rollback**). 몇 초 안에 그 배포가 운영 주소에 나온다. 코드 저장소는 그대로다.
2. **코드도 되돌리기:** bash 터미널에서
   ```bash
   git log --oneline -5          # 되돌릴 커밋 확인
   git revert <커밋 번호>         # 그 커밋을 취소하는 새 커밋
   npm run build                 # 통과 확인 (개발 서버는 끄고)
   git push                      # 자동 배포
   ```
   `git reset --hard`나 강제 push는 쓰지 않는다(기록이 사라짐).
3. Instant Rollback을 했다면, 고친 코드를 push해서 새 배포가 나올 때 다시 그 배포가 운영이 된다.

### 데이터베이스 (Supabase)

- SQL은 Vercel처럼 자동으로 되돌릴 수 없다. 테이블 구조를 바꾸는 SQL을 실행하기 전에는 아래 "백업"으로 먼저 내보낸다.
- 지금까지 실행한 SQL 사본은 `supabase/sql/`에 있다. 보안 고치기(`security_fix_1~3.sql`)는 트리거·제약 조건을 더한 것이라, 문제가 생기면 해당 트리거(`drop trigger 이름 on 테이블`)나 제약 조건(`alter table … drop constraint 이름`)만 지우면 예전 동작으로 돌아간다. 이름은 각 파일 안에 있다.
- Edge Function: 대시보드 **Code** 탭에 저장소의 `supabase/functions/send-reminders/index.ts` 이전 버전(`git show <커밋>:supabase/functions/send-reminders/index.ts`)을 붙여 넣고 **Deploy**.

## Supabase 일시정지 (무료 플랜)

- 규칙: 무료 플랜 프로젝트는 **7일 동안 활동이 적으면** 일시정지된다. 공식 문서는 "API 호출이나 연결된 앱의 요청"으로 활동을 만들라고만 하고, 무엇이 활동으로 세어지는지 정확히 적지 않는다.
- RefillMe는 Cron이 **매시 정각** 알림 함수를 부르고, 함수가 데이터베이스를 읽고 쓴다. 활동으로 인정될 가능성이 높지만 **공식으로 확인된 것은 아니다.**
- 그래서 운영 메모: **주 1회** 사이트에 접속해 대시보드를 열고, `ops_check.sql`을 한 번 실행한다(아래 "실패 알아차리기"와 같이).
- Supabase는 일시정지 약 1주일 전과 일시정지 후에 프로젝트 주인 이메일로 알려 준다. 이 메일을 받으면 바로 접속한다.
- 일시정지됐다면: Supabase 대시보드 → 프로젝트 → **Restore project**. 몇 분 걸린다. 복구할 수 있는 기간이 정해져 있으니(대시보드에 표시) 미루지 않는다.

## 백업

### 어디에 얼마나 남나

- Supabase **무료 플랜은 자동 백업을 내려받거나 복원할 수 없다**(유료 플랜부터 매일 백업 제공). 정확한 범위는 대시보드 **Database → Backups** 화면에서 확인한다. 확인 결과(2026-11-14): "**Free Plan does not include project backups.** Upgrade to the Pro Plan for up to 7 days of scheduled backups." → 지금 RefillMe는 Supabase가 보관하는 백업이 **없다.** 직접 내보낸 파일만 백업이다.
- 그래서 중요한 변경 전과 과정 마무리 때 **직접 내보내기**를 한다.
- 데이터베이스 내보내기에는 **사진 파일(Storage)이 들어가지 않는다**(경로만 들어감). 사진은 다시 찍으면 되는 데이터라 따로 백업하지 않는다.
- 코드와 SQL 사본은 GitHub 저장소가 백업이다.

### 직접 내보내는 방법 (`pg_dump`)

준비: 내 컴퓨터에 PostgreSQL 클라이언트(`pg_dump`)가 있어야 하고, **Supabase와 같거나 더 높은 큰 버전**이어야 한다. RefillMe의 Supabase는 **PostgreSQL 17**(2026-11-14 `select version()` 확인)이라 `pg_dump` 17 이상이 필요하다. 개발 서버에는 16만 있어서 안 된다. 맥에서 `brew install postgresql@17` 후 사용.

1. Supabase 대시보드 위쪽 **Connect** → **Session pooler**의 연결 주소를 복사한다. 무료 플랜의 Direct connection은 IPv6 전용이라 집 인터넷에서 안 될 수 있어서 Session pooler(포트 5432)를 쓴다. Transaction pooler(6543)는 `pg_dump`가 중간에 실패할 수 있다.
2. 주소의 `[YOUR-PASSWORD]` 자리에 데이터베이스 비밀번호를 넣는다. 비밀번호를 모르면 **Database → Settings → Reset database password**(바꾸면 그 비밀번호를 쓰는 곳이 없어서 RefillMe 동작에는 영향 없음).
3. **bash 터미널**에서 (주소는 화면에 남지 않게 변수로):
   ```bash
   read -s DB_URL            # 연결 주소를 붙여넣고 Enter (화면에 안 보임)
   mkdir -p backups
   pg_dump "$DB_URL" --schema=public --format=custom --file="backups/refillme-$(date +%Y%m%d).dump"
   pg_dump "$DB_URL" --schema=public --schema-only --file="backups/refillme-schema-$(date +%Y%m%d).sql"
   unset DB_URL
   ```
   - 첫 번째: 테이블 구조 + 데이터 전체(복원용). 두 번째: 구조만(읽어 보기용).
   - 로그인 정보(`auth` 스키마)는 Supabase가 관리하므로 내보내지 않는다. 다시 로그인하면 계정이 새로 생긴다.
4. `backups/` 폴더는 `.gitignore`에 들어 있다. **내보낸 파일에는 사용자 이메일·구매 기록이 들어 있으니 커밋하거나 남에게 보내지 않는다.**

### 도구 없이 간단히: 표 내보내기(CSV)

`pg_dump`를 준비하기 어려우면, Supabase → **Table Editor** → 테이블 선택 → **Export → CSV**로 `products`, `purchases`를 내려받아 둔다. 구조는 `supabase/schema.sql`에 있으니 데이터만 있으면 된다. 내려받은 파일에도 개인정보가 있으니 저장소에 넣지 않는다.

복원(새 프로젝트에): `pg_restore --no-owner --dbname "$DB_URL" backups/refillme-날짜.dump`

## 실패 알아차리기

자동으로 알려 주는 것과, 직접 확인해야 하는 것으로 나뉜다.

| 무엇이 실패하면 | 어떻게 아나 |
| --- | --- |
| Vercel 배포 실패 | Vercel이 계정 이메일로 알림(기본 켜짐). Deployments에 Error |
| Supabase 일시정지 | Supabase가 계정 이메일로 미리 알림 |
| 알림 함수·Cron 실패, 메일·휴대폰 알림 실패 | **자동 알림 없음** → 주 1회 `supabase/sql/ops_check.sql` 실행 |
| 화면 오류 | 사용자가 알려 줌 + 브라우저 콘솔 `[RefillMe 오류]` |

### `ops_check.sql` 결과 보는 법

SQL Editor에서 `supabase/sql/ops_check.sql`을 붙여 넣고 Run.

| 항목 | 정상 | 이상하면 |
| --- | --- | --- |
| ① Cron 실행 (최근 7일) | `succeeded`만 있음 (약 168번) | `failed`가 있으면 Cron 화면의 실행 기록에서 오류 확인 |
| ② 알림 함수 응답 코드 (최근 6시간) | `200`만 있음 | `401`: `CRON_SECRET`과 Cron 헤더가 다름. `500`: Secrets 누락(예: `RESEND_API_KEY`), Edge Function 로그 확인. `시간 초과`: `timeout_milliseconds` 확인(30000) |
| ③ 마지막 응답 시각 | 최근 1시간 안 | 오래됐으면 Cron이 멈춤 또는 프로젝트 일시정지 |
| ④ 설정·알림 주소·집 정보를 못 읽은 응답 | 0 | 테이블이 없거나 권한 문제. Edge Function 로그 확인 |
| ⑤ 메일 실패 사용자 수 | 0 | Resend 테스트 발신 주소라 **Resend 계정이 아닌 사용자는 실패로 나오는 게 지금은 정상**(도메인 등록 전까지). 내 계정이 실패면 Resend Logs와 API 키 확인 |
| ⑥ 휴대폰 알림 실패가 있는 사용자 수 | 0 | 오래된 기기 구독(410)은 함수가 알아서 지움. 계속 나오면 VAPID 키 확인 |

- 첫 점검 결과(2026-11-14 13시): ① 성공 158·실패 0, ② 200 5번·503 1번(그 순간 함수가 잠깐 안 뜸, 다음 정각에 다시 실행되므로 반복될 때만 확인), ③ 13:00, ④ 0, ⑤ 8, ⑥ 0. ⑤는 모두 Resend의 "You can only send testing emails to your own email address" → Resend 계정이 아닌 사용자에게 매시 시도하다 실패한 것으로, 도메인 등록 전까지 정상이다.
- 실패를 메일·휴대폰으로 자동으로 알려 주는 장치는 새 기능이라 이번에는 만들지 않았다(`CLAUDE.md` "나중에 할 일").

## 키 관리

과정이 끝나거나 키가 새어 나갔다고 의심되면 아래 위치에서 다시 만들고, 넣는 곳을 함께 바꾼다. **값은 이 문서·저장소·대화에 적지 않는다.**

| 이름 | 만드는 곳 (다시 만들기) | 넣는 곳 | 바꾸면 |
| --- | --- | --- | --- |
| `RESEND_API_KEY` | Resend → **API Keys** → Create / 예전 키 Delete | Supabase → Edge Functions → **Secrets** | 바로 반영 |
| `CRON_SECRET` | 직접 만든 긴 무작위 문자열 (bash: `openssl rand -hex 32`) | Supabase Secrets **와** Cron 작업의 `x-cron-secret` 헤더(SQL `cron.alter_job` 또는 Cron 화면) | 두 곳이 같아야 함. 하나만 바꾸면 ②에 401 |
| `VAPID_PUBLIC_KEY` · `VAPID_PRIVATE_KEY` | bash: `npx web-push generate-vapid-keys` | Supabase Secrets(둘 다) + Vercel 환경변수 `NEXT_PUBLIC_VAPID_PUBLIC_KEY`(공개키) → 다시 배포 | 기존 기기 구독이 모두 무효 → 사용자가 휴대폰 알림을 다시 켜야 함 |
| `VAPID_SUBJECT` | `mailto:이메일` 형식 | Supabase Secrets | - |
| `APP_URL` | 배포 주소(https://refillme.vercel.app) | Supabase Secrets | 메일·알림 속 링크 |
| Google Client Secret | Google Cloud Console → APIs & Services → **Credentials** → OAuth 클라이언트 → 보안 비밀 추가 | Supabase → Authentication → **Providers → Google** | 새 값 저장 후 예전 보안 비밀 삭제 |
| Supabase 공개 키(`NEXT_PUBLIC_SUPABASE_ANON_KEY`), 주소(`NEXT_PUBLIC_SUPABASE_URL`) | Supabase → Settings → **API Keys** | `.env.local` + Vercel 환경변수 → 다시 배포 | 원래 공개용(RLS가 지킴). 바꾸면 화면 다시 배포 |
| 서비스 롤 키(`SUPABASE_SERVICE_ROLE_KEY`) | Supabase → Settings → API Keys (JWT 키 다시 만들기) | Edge Function에 Supabase가 자동으로 넣어 줌. **화면 코드·Vercel에는 절대 넣지 않음** | 키 체계를 바꾸면 공개 키도 바뀜 → 위 행도 함께 |
| 데이터베이스 비밀번호 | Supabase → Database → Settings → **Reset database password** | 백업(`pg_dump`)할 때만 사용 | RefillMe 동작에는 영향 없음 |
| `OPENROUTER_API_KEY` (AI 기능) | 팀 OpenRouter 계정 → **Keys** (팀 키라 팀원에게 요청) | `.env.local` + Vercel 환경변수(서버 전용, `NEXT_PUBLIC_` 금지) → 다시 배포 | 예전 키를 지우면 AI 기능이 그 순간 멈춤(버튼은 보이지만 "AI가 답하지 못했어요") |
| 캘린더 구독 주소 | 계정 메뉴 → [📅 캘린더에 연결] → **주소 새로 만들기** | 사용자 캘린더 앱 | 예전 주소는 빈 캘린더 |

## AI 기능 비용 지키기 (2026-11-21)

- 키: OpenRouter **팀** 키(팀 전체 한도 20달러, 이 앱은 10달러 안쪽으로 쓰기로 함). 팀 계정에 들어갈 수 있으면 키에 **Credit limit 10달러**를 걸어 둔다.
- 모델: `OPENROUTER_MODEL=anthropic/claude-haiku-5.5` (100만 토큰당 입력 $0.10, 출력 $0.50). 1회 비용은 1센트 미만. 키에 한도를 걸기 전에는 더 비싼 모델(Sonnet·Opus)로 바꾸지 않는다.
- 앱 안의 제한(`use_ai_quota`): 한 사람 하루 읽기 20·추천 50·요약 5·말로 기록 30번, 모든 사람 합쳐 하루 300번.
- **누적 비용 한도 10달러** (`supabase/sql/ai_budget.sql`, 표 `ai_budget`): AI를 부를 때마다 그 1회의 **최대** 비용(읽기 0.003, 추천 0.001, 요약 0.002, 말로 기록 0.002달러)을 더하고, 10달러를 넘으면 모든 AI 기능을 "AI 사용 한도를 다 썼어요"로 막는다. 실제 비용은 이보다 작아서 실제 사용액은 항상 10달러 아래다.
  - 지금까지: `ops_check.sql` ⑧ 또는 `select spent_usd, limit_usd from public.ai_budget;`
  - 한도 바꾸기: `update public.ai_budget set limit_usd = 15;` / 다시 0부터: `update public.ai_budget set spent_usd = 0;`
  - **모델을 바꾸면** 1회 최대 비용 숫자(`ai_budget.sql`의 `cost := case ...`)도 그 모델 가격에 맞게 바꿔서 다시 실행한다. 안 바꾸면 한도가 실제보다 느슨해진다.
- 실제 비용: Vercel **Logs**에서 `[AI] 비용`으로 찾으면 호출마다 OpenRouter가 알려 준 달러 금액과 토큰 수가 있다.
- 사용량 보기: SQL Editor에서 `ops_check.sql`의 ⑦(오늘 AI 사용 횟수), 실제 금액은 팀 OpenRouter의 **Activity**.
- **급히 끄기:** Vercel 환경변수 `NEXT_PUBLIC_AI_ENABLED`를 지우거나 `false`로 → **Redeploy**(버튼이 사라짐). 더 급하면 `OPENROUTER_API_KEY`를 지우고 Redeploy(API가 "AI 기능이 아직 준비되지 않았어요"로 거절).
- 증상별: "AI가 답하지 못했어요" → Vercel **Logs**에서 `[AI]`로 시작하는 줄(OpenRouter 응답 코드). 402면 크레딧 소진, 401이면 키가 틀림/삭제됨, 429면 잠시 많음.

### 과정이 끝나면

1. `pg_dump`로 마지막 백업.
2. Resend API 키, Google Client Secret, `CRON_SECRET`을 다시 만들고 넣는 곳을 바꿈(필요하면).
3. 계속 운영하지 않는다면 Supabase Cron `daily-reminders`를 끄고(비활성), 프로젝트를 일시정지하거나 삭제.
4. 저장소를 공개했다면 과거 커밋 기록에 비밀 값이 없는지 다시 확인.
