# RefillMe 설치·배포 가이드

새 Supabase 프로젝트와 Vercel에 RefillMe를 처음부터 설치하는 순서입니다. 비밀 값(키, 비밀번호)은 이 문서와 저장소에 적지 않고, 정해진 곳(`.env.local`, Vercel 환경변수, Supabase Secrets)에만 넣습니다.

## 1. 실행 환경

| 항목 | 버전·준비물 |
| --- | --- |
| OS | macOS, Linux(Ubuntu 24.04에서 개발), Windows(WSL 권장) |
| Node.js | **22.18 이상** (개발은 22.23). `npm test`가 TypeScript를 그대로 실행하는 데 필요 |
| npm | Node에 포함된 것 (10 이상) |
| 계정 | GitHub, Supabase(무료 플랜 가능), Vercel(무료 가능), Google Cloud(로그인용 OAuth), Resend(메일, 선택) |

## 2. 설치·배포 순서 (요약)

1. 저장소 받기 → `npm ci`
2. Supabase 프로젝트 만들기 → SQL Editor에서 `supabase/schema.sql` 실행 (아래 4)
3. Google 로그인 설정, URL Configuration (아래 4)
4. `.env.local` 작성 (아래 3) → `npm test` → `npm run build` → `npm run dev`로 확인
5. GitHub에 올리고 Vercel에서 가져오기, 환경변수 입력 → 배포
6. Edge Function 배포, Secrets 입력, Cron 등록 (아래 5)
7. 동작 확인 (아래 6)

```bash
git clone <저장소 주소>
cd personal-project
npm ci                       # package-lock.json 그대로 설치
cp .env.example .env.local   # 값은 아래 3번을 보고 채운다
npm test                     # 자동 시험 54개
npm run build                # 운영용 빌드 확인
npm run dev                  # http://localhost:3000 (PORT 환경변수로 바꿀 수 있음)
```

## 3. 환경변수 (`.env.example`)

화면(Next.js)이 쓰는 값은 세 개이고, 모두 브라우저에 보이는 공개용 값입니다. `.env.local`(개발)과 Vercel → Settings → Environment Variables(운영)에 같은 이름으로 넣습니다.

| 이름 | 어디서 | 설명 |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API의 Project URL | Supabase 주소 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API Keys의 **Publishable key** | 공개 키. 데이터는 RLS가 지킨다. service_role 키를 넣으면 안 됨 |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `npx web-push generate-vapid-keys`의 Public Key | 휴대폰 알림 공개키. 비우면 휴대폰 알림만 꺼짐 |

비밀 값은 Edge Function Secrets에만 넣습니다(아래 5). 단, **AI 기능(선택)**을 쓰면 아래 세 값을 더합니다.

| 이름 | 어디서 | 설명 |
| --- | --- | --- |
| `NEXT_PUBLIC_AI_ENABLED` | 직접 | `true`일 때만 AI 버튼이 보임. 비우면 AI 기능 전체가 숨겨짐 |
| `OPENROUTER_API_KEY` | openrouter.ai → Keys | **비밀 값, 서버 전용**(`NEXT_PUBLIC_` 금지). 키를 만들 때 **Credit limit**(사용 한도)을 건다 |
| `OPENROUTER_MODEL` | openrouter.ai 모델 목록 | 비우면 `anthropic/claude-haiku-5.5` |

AI 기능은 데이터베이스의 하루 횟수 제한 함수(`use_ai_quota`, `supabase/schema.sql` 8-1)가 있어야 동작합니다.

## 4. Supabase 설정

### 4-1. 프로젝트와 데이터베이스

1. Supabase에서 새 프로젝트를 만듭니다(지역은 사용자와 가까운 곳, 예: Seoul).
2. **SQL Editor → New query**에 `supabase/schema.sql` 전체를 붙여 넣고 **Run**. "Success. No rows returned"면 끝입니다.
   - 만드는 것: 테이블 8개(profiles, products, purchases, user_settings, push_subscriptions, households, household_members, household_join_attempts), 모든 테이블 RLS와 정책, 데이터베이스 함수(물건 등록, 우리 집, 캘린더), 보안 트리거, 입력 제약 조건, 사진 버킷 `product-photos`(비공개, 1MB, JPEG)와 Storage 정책.
   - 맨 아래 9번(Cron)은 주석이라 실행되지 않습니다. 아래 5에서 따로 실행합니다.
   - 이 파일은 2026-11-14에 빈 PostgreSQL에서 처음부터 실행해 보고, 운영 DB 구조와 같은지(`supabase/sql/export_structure.sql`로 비교) 확인했습니다.
3. 확인: SQL Editor에서 `select tablename, rowsecurity from pg_tables where schemaname = 'public';` → 8개 모두 `true`.

### 4-2. Google 로그인

1. Google Cloud Console → APIs & Services → **Credentials** → OAuth 클라이언트 ID 만들기(웹 애플리케이션).
   - 승인된 리디렉션 URI: `https://<프로젝트 ID>.supabase.co/auth/v1/callback`
2. Supabase → Authentication → **Providers → Google**을 켜고 Client ID와 Client Secret을 넣습니다.

### 4-3. URL Configuration

Supabase → Authentication → **URL Configuration**

- Site URL: 배포 주소 (예: `https://refillme.vercel.app`)
- Redirect URLs: `https://<배포 주소>/**`, 개발용 `http://localhost:3000/**` (포트를 바꿨다면 그 포트)

이게 빠지면 로그인 뒤 `localhost`로 가거나 로그인이 실패합니다.

## 5. 알림(Edge Function, Secrets, Cron)

메일·휴대폰 알림을 쓰지 않으면 이 단계는 건너뛰어도 화면 기능은 모두 됩니다.

### 5-1. Edge Function 배포

1. Supabase → **Edge Functions** → 새 함수(이름 예: `send-reminders`).
2. **Code**에 `supabase/functions/send-reminders/index.ts` 내용을 붙여 넣고 **Deploy**.
3. 함수 설정에서 **Verify JWT(JWT 검사)를 끕니다.** 함수는 대신 `x-cron-secret` 헤더로 Cron만 받아들입니다.
4. 함수 URL 끝부분(slug)을 적어 둡니다(Cron에 필요).

### 5-2. Secrets

Edge Functions → **Secrets**에 아래 이름으로 넣습니다. `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`는 Supabase가 자동으로 넣어 줍니다.

| 이름 | 값 |
| --- | --- |
| `RESEND_API_KEY` | Resend → API Keys에서 만든 키 |
| `CRON_SECRET` | 직접 만든 긴 무작위 문자열 (`openssl rand -hex 32`) |
| `APP_URL` | 배포 주소 (메일 속 링크) |
| `VAPID_PUBLIC_KEY` · `VAPID_PRIVATE_KEY` | `npx web-push generate-vapid-keys` 결과. 공개키는 화면 환경변수와 같은 값 |
| `VAPID_SUBJECT` | `mailto:내이메일` |

Resend는 도메인을 등록하지 않으면 테스트 발신 주소(`onboarding@resend.dev`)로 **Resend 계정 이메일에게만** 보낼 수 있습니다. 다른 사용자에게 메일을 보내려면 Resend Domains에 도메인을 등록하고 함수의 `from`을 바꿉니다. 휴대폰 알림은 도메인 없이 모든 사용자에게 갑니다.

### 5-3. 매시 알림 Cron

`supabase/schema.sql` 맨 아래 **9번**의 주석을 풀고 `<프로젝트 주소>`, `<함수 주소>`, `<CRON_SECRET 값>`을 채워 SQL Editor에서 실행합니다. 채운 SQL은 저장소에 저장하지 않습니다. 응답 대기 시간은 30초(`timeout_milliseconds := 30000`)로 둡니다.

## 6. Vercel 배포

1. GitHub에 저장소를 올립니다(`.env.local`은 `.gitignore`로 빠짐).
2. Vercel → **Add New → Project**에서 저장소를 가져옵니다. 프레임워크는 Next.js로 자동 인식됩니다.
3. **Environment Variables**에 위 3번의 세 값을 넣고 **Deploy**.
4. 배포 주소를 Supabase URL Configuration(4-3)과 Secrets의 `APP_URL`에 넣습니다.
5. 이후에는 `master`에 push할 때마다 자동 배포됩니다.

## 7. 동작 확인

| # | 확인 | 기대 결과 |
| --- | --- | --- |
| 1 | `npm test` | `pass 54`, `fail 0` |
| 2 | 배포 주소 접속 → Google 로그인 → 계정 메뉴 [예시 물건 넣어보기] | 대시보드에 물건 3개가 남은 날·게이지와 함께 보임. [예시 물건 지우기]로 사라짐 |
| 3 | [물건 등록](휴대폰은 + 버튼)에서 사용 기간 30일, 개수 2개, 오늘 날짜로 등록 | 카드에 "D-60"쯤, 물건 정보 화면의 다 쓰는 날이 오늘 + 60일 |
| 4 | (알림을 설정했다면) SQL Editor에서 `supabase/sql/ops_check.sql` | 정각이 지난 뒤 ① `succeeded`, ② `200` |
| 5 | 로그아웃 상태로 `https://<프로젝트 ID>.supabase.co/rest/v1/products?select=*`에 공개 키로 요청 | 빈 목록 `[]` (RLS) |

문제가 생기면 [docs/operations.md](docs/operations.md)의 "증상별로 먼저 볼 곳"을 봅니다.
