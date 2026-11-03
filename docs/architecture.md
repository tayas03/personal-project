# 아키텍처 설계 (Architecture)

> 문서 버전: v0.2 · 작성일: 2026-10-24 · 작성자:
> 관련 문서: [prd.md](./prd.md) · [wireframe.md](./wireframe.md)

## 1. 개요

리필미는 **모바일 우선 PWA** 형태의 웹 서비스다. 사용자는 제품을 등록하고, 서버는 매일 정해진 시각에 각 제품의 소진 예정일을 확인해 재구매 알림(웹 푸시)을 발송한다. AI는 자연어 문장을 등록 폼 데이터로 변환하는 **입력 보조** 역할만 하며, 최종 저장은 항상 사용자가 확인한 뒤에 이뤄진다.

설계 원칙:
1. **예측 값은 저장하지 않고 계산한다.** 잔여량·소진 예정일은 "마지막 확인 시점의 상태 + 사용 속도"로부터 언제든 다시 계산한다. 저장하는 것은 사실(이벤트)뿐이다.
2. **모든 변경은 이벤트로 남긴다.** 확인·보정·구매 이력이 쌓여야 기간형 예측을 학습할 수 있다.
3. **1인 개발/소규모 팀이 운영 가능한 구성.** 관리형 서비스(BaaS, 서버리스)를 적극 활용한다.

## 2. 시스템 구성도

```
┌──────────────────────────── 사용자 기기 ────────────────────────────┐
│  브라우저 / 홈 화면 PWA                                              │
│  ┌──────────────────────┐     ┌──────────────────────────────────┐  │
│  │  Next.js 클라이언트   │     │  Service Worker                  │  │
│  │  (React, TanStack Q) │     │  - push 이벤트 수신 → 알림 표시   │  │
│  └──────────┬───────────┘     │  - notificationclick → /go/:id   │  │
│             │                 │  - 정적 리소스 캐시(오프라인)     │  │
│             │                 └───────────────▲──────────────────┘  │
└─────────────┼─────────────────────────────────┼─────────────────────┘
              │ HTTPS                           │ Web Push Protocol
              ▼                                 │ (VAPID 서명)
┌────────────────────────── Vercel ───────────────┼───────────────────┐
│  Next.js 서버 (App Router)                      │                   │
│  ├─ Route Handlers  /api/*                      │                   │
│  │   ├─ products, events, purchases             │                   │
│  │   ├─ ai/parse ──────────────┐                │                   │
│  │   ├─ push/subscribe          │                │                   │
│  │   └─ cron/notify ◀── Vercel Cron (매시 정각)  │                   │
│  │         │                    │                │                   │
│  │         └── 발송 대상 조회 → web-push 라이브러리 ┘                   │
│  └─ /go/:productId  (클릭 기록 후 구매처로 302)                       │
└──────────┬──────────────────────┬──────────────────────────────────┘
           │                      │
           ▼                      ▼
┌─────────────────────┐   ┌──────────────────────┐   ┌──────────────────┐
│ Supabase            │   │ Claude API           │   │ 브라우저 푸시     │
│ - PostgreSQL        │   │ (claude-haiku-5-5)   │   │ 서비스 (FCM,      │
│ - Auth (카카오/구글) │   │ 자연어 → JSON 추출    │   │ APNs, Mozilla 등) │
│ - Row Level Security│   └──────────────────────┘   └──────────────────┘
└─────────────────────┘
           ▲
           │ (대체 알림)
┌─────────────────────┐
│ Resend (이메일)      │
└─────────────────────┘
```

## 3. 기술 스택

| 영역 | 기술 | 선정 이유 |
|------|------|----------|
| 프론트엔드 | Next.js 15 (App Router) + TypeScript, Tailwind CSS, shadcn/ui | SSR 랜딩 + CSR 앱 화면을 한 프로젝트에서 처리, 빠른 UI 구성 |
| 서버 상태 | TanStack Query | 대시보드 캐시, 낙관적 업데이트(보정 버튼 즉시 반영) |
| 폼 / 검증 | React Hook Form + Zod | AI 결과로 폼 프리필, 클라이언트·서버 공용 스키마 |
| 백엔드 | Next.js Route Handlers (서버리스) | 별도 서버 없이 API 구성, 배포 단일화 |
| 데이터베이스 | Supabase PostgreSQL | 관계형 데이터 + RLS로 사용자별 데이터 격리 |
| ORM | Drizzle ORM | 타입 안전 쿼리, 가벼운 마이그레이션 |
| 인증 | Supabase Auth (카카오, 구글 OAuth) | 타깃 사용자의 카카오 사용률, 구현 비용 최소 |
| 웹 푸시 | Web Push API + Service Worker + `web-push`(VAPID) | 표준 기반, 별도 푸시 SaaS 불필요 |
| 스케줄러 | Vercel Cron (매시 정각 `/api/cron/notify`) | 사용자별 알림 시간대를 1시간 단위로 처리 |
| AI | Claude API (`claude-haiku-5-5`), tool use로 JSON 스키마 강제 | 짧은 추출 작업에 적합한 속도·비용, 구조화 출력 |
| 이메일 | Resend | 푸시 불가 환경 대체 알림 |
| 호스팅 / 배포 | Vercel | Next.js 최적화, Preview 배포, Cron 내장 |
| 기타 | Sentry(에러), PostHog(제품 분석), next-pwa 또는 Serwist(서비스 워커) | KPI 측정, 장애 추적 |

## 4. 프론트엔드 구조

### 4.1 디렉터리 구조
```
src/
├── app/
│   ├── (marketing)/
│   │   └── page.tsx                 # 랜딩 (SSR, SEO 대상)
│   ├── (app)/                       # 로그인 필요 영역
│   │   ├── layout.tsx               # 하단 탭바, 인증 가드
│   │   ├── home/page.tsx            # 대시보드
│   │   ├── products/
│   │   │   ├── new/page.tsx         # 등록 (AI 입력 + 폼)
│   │   │   └── [id]/
│   │   │       ├── page.tsx         # 상세
│   │   │       └── edit/page.tsx
│   │   ├── notifications/page.tsx   # 알림함
│   │   └── settings/page.tsx        # 알림 설정, 계정
│   ├── login/page.tsx
│   ├── go/[productId]/route.ts      # 클릭 기록 → 구매처 리다이렉트
│   └── api/                         # Route Handlers (5.1 참고)
├── components/
│   ├── product/                     # ProductCard, DepletionBadge, AdjustSheet ...
│   ├── form/                        # ProductForm, CountFields, DurationFields
│   ├── ai/                          # NaturalLanguageInput, AiFilledHighlight
│   └── ui/                          # shadcn/ui 기반 공통 컴포넌트
├── lib/
│   ├── prediction/                  # 소진 예측 순수 함수 (테스트 대상 핵심)
│   │   ├── count.ts
│   │   ├── duration.ts
│   │   └── index.ts
│   ├── ai/                          # 프롬프트, 스키마, 파서
│   ├── push/                        # 구독 등록, VAPID
│   ├── db/                          # Drizzle 스키마, 쿼리
│   └── validators/                  # Zod 스키마 (클라이언트·서버 공용)
├── hooks/
└── sw/
    └── service-worker.ts            # push, notificationclick, 캐시
```

### 4.2 라우팅
| 경로 | 페이지 | 설명 |
|------|--------|------|
| `/` | 랜딩 | 서비스 소개, 로그인 CTA (비로그인), 로그인 시 `/home`으로 이동 |
| `/login` | 로그인 | 카카오 / 구글 로그인 |
| `/home` | 대시보드 | 소진 임박 순 제품 카드, 확인 필요 섹션, 구매 확인 카드 |
| `/products/new` | 제품 등록 | AI 자연어 입력 → 폼 자동 완성 → 확인 후 저장 |
| `/products/[id]` | 제품 상세 | 잔여량·예측, 보정, 구매처 링크, 이력 타임라인 |
| `/products/[id]/edit` | 제품 수정 | 등록 폼 재사용 |
| `/notifications` | 알림함 | 발송된 알림 목록, 미확인 표시 |
| `/settings` | 설정 | 알림 시간대, 기본 리드 타임, 푸시 권한 상태, 홈 화면 추가 안내, 탈퇴 |
| `/go/[productId]` | (리다이렉트) | 클릭 이벤트 기록 후 저장된 구매처로 302 이동 |

### 4.3 상태 관리
- **서버 상태**: TanStack Query. 쿼리 키 `['products']`, `['product', id]`, `['notifications']`.
  - 보정/구매 완료는 **낙관적 업데이트** 후 서버 응답으로 확정.
- **예측 계산 위치**: `lib/prediction`의 순수 함수를 **클라이언트와 서버가 공유**한다. 대시보드는 서버가 내려준 원천 데이터로 클라이언트에서 계산하고, 알림 크론은 같은 함수로 서버에서 계산한다. 계산식이 한 곳에만 존재하도록 유지한다.
- **폼 상태**: React Hook Form. AI 결과는 `reset(aiResult)`로 주입하고, AI가 채운 필드 목록을 별도 상태로 관리해 하이라이트한다.
- **UI 상태**: 바텀시트 열림 등 국소 상태는 컴포넌트 내부 `useState`. 전역 UI 상태 라이브러리는 도입하지 않는다.
- **오프라인**: 서비스 워커가 앱 셸과 마지막 `GET /api/products` 응답을 캐시해 읽기 전용으로 표시.

## 5. 백엔드 구조

### 5.1 API 명세 (요약)
| Method | Endpoint | 설명 | 인증 필요 |
|--------|----------|------|----------|
| GET | `/api/products` | 내 제품 목록 (보관 제외, 예측 계산용 원천 데이터 포함) | O |
| POST | `/api/products` | 제품 등록 | O |
| GET | `/api/products/:id` | 제품 상세 + 최근 이벤트 20건 | O |
| PATCH | `/api/products/:id` | 제품 정보 수정 (이름, 사용량, 리드 타임 등) | O |
| DELETE | `/api/products/:id` | 보관 처리 (soft delete) | O |
| POST | `/api/products/:id/check` | 확인/보정 이벤트 기록 (`unchanged`, `more`, `less`, `empty`, `set_quantity`) | O |
| POST | `/api/products/:id/restock` | 구매 완료 (수량 추가 / 새 개봉 / 예비 +1) | O |
| POST | `/api/products/:id/links` | 구매처 링크 추가 | O |
| DELETE | `/api/products/:id/links/:linkId` | 구매처 링크 삭제 | O |
| POST | `/api/ai/parse` | 자연어 → 등록 폼 JSON | O (Rate limit) |
| POST | `/api/push/subscribe` | 웹 푸시 구독 정보 저장 | O |
| DELETE | `/api/push/subscribe` | 구독 해제 | O |
| GET | `/api/notifications` | 알림함 목록 | O |
| POST | `/api/notifications/:id/snooze` | 3일 뒤 다시 알림 | O |
| PATCH | `/api/settings` | 알림 시간대, 기본 리드 타임 등 | O |
| GET | `/go/:productId?n=:notificationId` | 클릭 기록 후 구매처 리다이렉트 | O |
| GET | `/api/cron/notify` | 알림 발송 배치 (Vercel Cron 전용) | Cron Secret |

**요청/응답 예시 — `POST /api/products`**
```json
{
  "name": "원데이 렌즈",
  "category": "lens",
  "trackingType": "COUNT",
  "count": { "quantity": 30, "usageAmount": 5, "usagePeriodDays": 7 },
  "alertLeadDays": 7,
  "links": [{ "url": "https://www.coupang.com/vp/products/...", "label": "쿠팡" }]
}
```
```json
{
  "id": "prd_01J...",
  "prediction": {
    "estimatedRemaining": 30,
    "depletionDate": "2026-12-05",
    "alertDate": "2026-11-28",
    "daysLeft": 42,
    "confidence": "high"
  }
}
```

### 5.2 인증 / 권한
- Supabase Auth로 카카오·구글 OAuth 로그인. 최초 로그인 시 `profiles` 행 자동 생성(DB 트리거).
- 세션은 `@supabase/ssr`로 HttpOnly 쿠키에 저장, Next.js 미들웨어에서 `(app)` 그룹 접근 시 검증.
- 권한 레벨은 `user` 단일. 모든 테이블에 **RLS 정책 `user_id = auth.uid()`** 적용.
- 크론 엔드포인트는 `Authorization: Bearer ${CRON_SECRET}` 헤더 검증, 서비스 롤 키로 DB 접근.

## 6. 데이터 모델

### 6.1 ERD
```
profiles 1 ──── N products 1 ──── N product_events
   │                 │  1
   │                 ├──── N purchase_links
   │                 │
   │                 └──── N notifications
   │
   ├──── N push_subscriptions
   └──── N ai_parse_logs
```

### 6.2 주요 엔티티

- **profiles** — 사용자 설정
  - 필드: `id (uuid, = auth.users.id)`, `nickname`, `email`, `notify_hour (0~23, 기본 9)`, `timezone (기본 'Asia/Seoul')`, `default_lead_days (기본 7)`, `quiet_start`, `quiet_end`, `email_fallback (bool)`, `created_at`
  - 관계: products, push_subscriptions 1:N

- **products** — 관리 대상 제품 (현재 상태의 기준점)
  - 필드
    - 공통: `id`, `user_id`, `name`, `category`, `tracking_type ('COUNT' | 'DURATION')`, `alert_lead_days`, `last_checked_at`, `cycle_started_at`, `archived_at`, `created_at`, `updated_at`
    - 개수형: `qty_at_check (numeric)` — 마지막 확인 시점의 잔여 개수, `usage_amount`, `usage_period_days`, `last_restock_qty`
    - 기간형: `opened_at (date)`, `expected_duration_days`, `remaining_ratio_at_check (0~1)` — 마지막 확인 시점 잔여 비율, `spare_count (예비 재고, 기본 0)`, `learned_duration_days (nullable)`
  - 관계: product_events, purchase_links, notifications 1:N

- **product_events** — 모든 상태 변경 이력 (append-only)
  - 필드: `id`, `product_id`, `type ('CREATE' | 'CHECK' | 'ADJUST' | 'RESTOCK' | 'EMPTY' | 'EDIT')`, `payload (jsonb)` — 변경 전후 값, 보정 종류 등, `source ('manual' | 'ai' | 'notification')`, `created_at`
  - 용도: 마지막 확인일 근거, 기간형 실제 사용 기간 학습, 통계

- **purchase_links** — 구매처
  - 필드: `id`, `product_id`, `url`, `label`, `sort_order`, `click_count`, `last_clicked_at`
  - 제약: `url`은 `https?://`만 허용, 제품당 최대 3개

- **notifications** — 알림 발송 기록 (중복 발송 방지 겸용)
  - 필드: `id`, `user_id`, `product_id`, `kind ('RESTOCK' | 'RESTOCK_REMIND' | 'CHECK_REQUEST')`, `cycle_key` — `product_id + cycle_started_at`, `scheduled_for`, `sent_at`, `channel ('push' | 'email' | 'inapp')`, `status ('pending' | 'sent' | 'failed' | 'clicked' | 'snoozed')`, `clicked_at`, `read_at`
  - 제약: `UNIQUE (product_id, cycle_key, kind)` — 사이클당 같은 종류 알림 1회

- **push_subscriptions** — 웹 푸시 구독
  - 필드: `id`, `user_id`, `endpoint (unique)`, `p256dh`, `auth`, `user_agent`, `created_at`, `last_success_at`, `failure_count`
  - 정책: 푸시 서비스가 404/410 응답 시 즉시 삭제

- **ai_parse_logs** — AI 파싱 품질 측정
  - 필드: `id`, `user_id`, `input_text`, `output_json`, `final_saved_json (nullable)`, `latency_ms`, `model`, `created_at`
  - 정책: `input_text`는 30일 후 삭제(배치), 무수정 저장 비율 KPI 산출에 사용

- **categories** (정적 시드 테이블)
  - 필드: `key`, `label`, `icon`, `default_tracking_type`, `default_duration_days`, `default_lead_days`
  - 예: `shampoo / 샴푸 / DURATION / 60 / 7`, `lens / 렌즈 / COUNT / - / 7`, `supplement / 영양제 / COUNT / - / 7`

### 6.3 소진 예측 로직

> `lib/prediction`의 순수 함수로 구현, 단위 테스트 필수.

**개수형 (COUNT)**
```
dailyRate          = usage_amount / usage_period_days          # 예: 5/7 ≈ 0.714개/일
elapsedDays        = today − last_checked_at
estimatedRemaining = max(0, qty_at_check − dailyRate × elapsedDays)
depletionDate      = last_checked_at + ceil(qty_at_check / dailyRate)
alertDate          = depletionDate − alert_lead_days
```
- 예: 30개, 주 5개 → 42일 뒤 소진, 7일 전 알림 → 35일 뒤 알림.
- 표시: 남은 개수는 정수 내림(`약 23개`), 소진일은 날짜로 표시.

**기간형 (DURATION)**
```
duration           = learned_duration_days ?? expected_duration_days
dailyRatio         = 1 / duration
elapsedDays        = today − last_checked_at
estimatedRatio     = max(0, remaining_ratio_at_check − dailyRatio × elapsedDays)
daysLeft           = round(estimatedRatio / dailyRatio)
depletionDate      = today + daysLeft
alertDate          = depletionDate − alert_lead_days
```
- 신규 개봉 시 `remaining_ratio_at_check = 1.0`, `last_checked_at = opened_at`.
- **보정 버튼**은 `remaining_ratio_at_check`를 현재 추정치에서 조정하고 `last_checked_at = now`로 갱신한다.

  | 버튼 | 처리 |
  |------|------|
  | 넉넉해요 | `ratio = min(1, estimatedRatio × 1.2)` |
  | 그대로예요 | `ratio = estimatedRatio` (확인일만 갱신) |
  | 생각보다 적어요 | `ratio = estimatedRatio × 0.8` |
  | 다 썼어요 | `ratio = 0` → 예비 재고가 있으면 "예비 개봉" 제안, 없으면 즉시 구매 알림 |

- **표시 규칙** (대략적 추정치임을 드러냄)
  - `daysLeft ≥ 14` → "약 N주 뒤" (반올림)
  - `3 ≤ daysLeft < 14` → "약 N일 뒤"
  - `daysLeft < 3` → "곧 떨어져요"

- **사이클 학습 (F-15)**: 구매 완료(새 개봉) 또는 '다 썼어요' 시점에 실제 사용 기간 `actual = 소진일 − opened_at`을 계산하고,
  `learned_duration_days = round(0.5 × actual + 0.5 × 이전 duration)` 으로 갱신한다(이동 가중 평균). 사용자가 기간 직접 수정 시 학습값을 초기화한다.

- **예비 재고**: `spare_count > 0`이면 재구매 알림 대신 "예비 제품이 있어요" 앱 내 알림만 표시하고, 예비 개봉 시 `spare_count − 1`.

**신뢰도 (confidence)**
| 조건 | 값 | UI |
|------|----|----|
| 마지막 확인 14일 이내 | high | 기본 표시 |
| 14~30일 | medium | "마지막 확인 N일 전" 주황색 강조 |
| 30일 초과 | low | "확인이 필요해요" 배지, 확인 요청 알림 대상 |

## 7. 외부 연동

- **Supabase Auth – 카카오 / 구글 OAuth**: 로그인. 카카오는 이메일 동의를 선택 항목으로 두고, 미동의 시 이메일 대체 알림 비활성화.
- **Claude API – 자연어 입력 보조**
  - 엔드포인트: `POST /api/ai/parse` (서버에서만 호출, API 키는 서버 환경변수)
  - 모델: `claude-haiku-5-5` (짧은 추출 작업, 저지연·저비용)
  - 방식: tool use로 아래 스키마를 강제해 항상 JSON을 받는다. 시스템 프롬프트에 **오늘 날짜(KST)**를 넣어 "어제 뜯음", "1주일 전에 알려줘" 같은 상대 표현을 해석한다.
  - 출력 스키마
    ```json
    {
      "name": "렌즈",
      "category": "lens",
      "trackingType": "COUNT",
      "count": { "quantity": 30, "usageAmount": 5, "usagePeriodDays": 7 },
      "duration": null,
      "alertLeadDays": 7,
      "missingFields": [],
      "notes": null
    }
    ```
    - 기간형 예: "샴푸 오늘 새로 뜯음" → `trackingType: "DURATION"`, `duration: { "openedAt": "2026-10-24", "expectedDurationDays": null }`, `missingFields: ["duration.expectedDurationDays"]` → 클라이언트가 카테고리 기본값(60일)으로 채우고 "기본값" 표시.
  - 규칙: 문장에 없는 값은 `null` + `missingFields`에 기록(추측 금지). 여러 제품이 섞인 문장은 첫 제품만 처리하고 `notes`로 안내.
  - 보호 장치: 입력 200자 제한, 사용자당 일 30회 / 분당 5회 rate limit, 5초 타임아웃, 응답은 Zod로 재검증 후 실패 시 수동 폼 전환.
- **Web Push (VAPID)**: `web-push` 라이브러리로 각 브라우저 푸시 서비스에 발송. 페이로드는 4KB 이하, 제목·본문·`productId`·`notificationId`만 포함.
- **Resend**: 이메일 대체 알림 (푸시 구독이 없고 `email_fallback = true`인 사용자).
- **PostHog**: 이벤트 분석 (`product_created`, `ai_parse_used`, `ai_parse_saved_unmodified`, `notification_sent`, `notification_clicked`, `restock_completed` 등).

### 7.1 알림 발송 흐름
```
[Vercel Cron 매시 00분] → GET /api/cron/notify
   1. 현재 시각(KST)의 notify_hour와 일치하고 방해 금지 시간이 아닌 사용자 조회
   2. 해당 사용자의 활성 제품 로드 → lib/prediction으로 alertDate 계산
   3. 대상 선정
      - RESTOCK        : alertDate ≤ today, 이번 사이클 미발송, spare_count = 0
      - RESTOCK_REMIND : RESTOCK 발송 후 3일 경과 & 미구매 & 미클릭
      - CHECK_REQUEST  : confidence = low (주 1회, 제품 묶음 1건)
   4. notifications 행 INSERT (UNIQUE 제약으로 중복 방지) → status = pending
   5. 사용자 단위로 묶어 발송 (제품 2개 이상이면 "렌즈 외 1개가 곧 떨어져요")
   6. 결과 반영: 성공 sent / 410·404는 구독 삭제 / 그 외 failed + 재시도 1회
   7. 푸시 구독 없음 → email_fallback이면 Resend, 아니면 inapp만 기록

[사용자 알림 클릭] → Service Worker notificationclick
   → clients.openWindow('/go/{productId}?n={notificationId}')
   → 서버: notifications.status = clicked, purchase_links.click_count++
   → 302 Redirect → 저장된 구매처 (없으면 /products/{id}?addLink=1)

[사용자 재방문] → /home 진입 시 최근 24시간 내 clicked & 미구매 알림이 있으면
   "구매하셨나요?" 카드 노출 → POST /api/products/:id/restock
```

## 8. 인프라 및 배포

### 8.1 환경 구성
- **개발 (Dev)**: 로컬 Next.js + Supabase CLI(로컬 Docker DB), 테스트용 VAPID 키, AI는 실제 API(저비용 모델) 또는 목 응답 스위치(`AI_MOCK=true`)
- **스테이징 (Staging)**: Vercel Preview 배포(PR마다) + Supabase 스테이징 프로젝트, Cron 비활성화(수동 호출로 테스트)
- **운영 (Production)**: Vercel Production + Supabase 운영 프로젝트(서울 리전), Vercel Cron 활성화

주요 환경 변수: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, `RESEND_API_KEY`, `SENTRY_DSN`, `POSTHOG_KEY`

### 8.2 CI/CD
- GitHub Actions (PR 시): `lint` → `typecheck` → `vitest`(예측 로직·파서 단위 테스트) → `playwright`(등록·보정·구매 완료 E2E 핵심 3개)
- 머지 시: Vercel 자동 배포, DB 마이그레이션은 `drizzle-kit migrate`를 배포 전 단계에서 실행
- `main` 브랜치 보호, 스테이징 확인 후 프로덕션 승격

## 9. 보안 고려사항
- **데이터 격리**: 모든 사용자 테이블에 RLS 적용, 서비스 롤 키는 크론·서버 전용
- **오픈 리다이렉트 방지**: `/go/:productId`는 **본인 소유 제품의 저장된 링크**로만 이동. 쿼리스트링으로 URL을 받지 않는다.
- **URL 검증**: 저장 시 `http/https` 스킴만 허용, `javascript:` 등 차단, 화면 표시 시 도메인만 노출
- **AI 프롬프트 인젝션**: 사용자 입력은 추출 대상 데이터로만 취급, 출력은 스키마 검증 후 폼 프리필에만 사용(서버 동작·저장 트리거 없음)
- **비밀 관리**: API 키는 Vercel 환경변수, 클라이언트 번들 노출 금지(`NEXT_PUBLIC_` 접두사는 공개 키만)
- **Rate limit**: AI 파싱, 로그인, 링크 추가 엔드포인트에 사용자/IP 기반 제한 (Upstash Redis 또는 DB 카운터)
- **개인정보**: AI 입력 원문 30일 보관 후 삭제, 탈퇴 시 CASCADE 삭제

## 10. 성능 및 확장성
- 대시보드는 `GET /api/products` 1회 호출, 예측은 클라이언트 계산 → 서버 부하 최소화
- 인덱스: `products(user_id, archived_at)`, `notifications(user_id, created_at desc)`, `notifications(product_id, cycle_key, kind) unique`, `profiles(notify_hour)`
- 크론은 사용자를 `notify_hour`로 시간대 분산 처리 → 1회 실행당 처리량 = 전체 사용자 / 24
- 사용자 1만 명 이상 시: 크론 → 큐(Supabase Queues / Upstash QStash) 기반 팬아웃으로 전환, 푸시 발송 병렬도 제한(동시 50)
- 랜딩 페이지는 정적 생성(SSG) + CDN 캐시

## 11. 모니터링 및 로깅
- **에러**: Sentry (클라이언트·서버·서비스 워커)
- **크론 헬스체크**: 실행마다 `cron_runs` 기록(대상 수, 성공/실패 수, 소요 시간), 2시간 이상 미실행 시 이메일 경보
- **푸시 품질**: 일별 발송 성공률, 구독 만료(410) 비율 대시보드
- **AI 품질**: 평균 지연, 실패율, 무수정 저장 비율(ai_parse_logs) 주간 리포트
- **제품 지표**: PostHog 퍼널 — 가입 → 첫 등록 → 푸시 허용 → 첫 알림 클릭 → 첫 구매 완료

## 12. 기술적 결정 기록 (ADR)
| 날짜 | 결정 사항 | 배경 | 대안 |
|------|----------|------|------|
| 2026-10-24 | 네이티브 앱 대신 PWA + 웹 푸시 | 1인/소규모 개발, 설치 허들 제거, 링크 공유로 유입 | React Native(개발·심사 비용), 카카오 알림톡(비즈 채널·건당 비용) |
| 2026-10-24 | 예측값을 저장하지 않고 "확인 시점 상태 + 사용 속도"로 매번 계산 | 시간 경과에 따른 값 갱신 배치가 불필요, 보정 로직 단순화 | 매일 잔여량 차감 배치(누락·중복 위험) |
| 2026-10-24 | 기간형 잔여량을 비율(0~1)로 관리 | 용량(ml)을 모르는 사용자가 대부분, 보정 버튼과 자연스럽게 연결 | ml 단위 관리(입력 부담), 단순 날짜 계산(보정 불가) |
| 2026-10-24 | AI는 폼 프리필만, 저장은 사용자 확인 후 | 파싱 오류가 데이터 오염으로 이어지는 것 방지, 신뢰 확보 | AI 결과 자동 저장(속도↑, 오류 리스크↑) |
| 2026-10-24 | Supabase(BaaS) 채택 | Auth·DB·RLS 일괄 제공, 운영 부담 최소 | Firebase(NoSQL로 이력 집계 불리), 자체 Express + RDS |
| 2026-10-24 | 크론 매시 실행 + 사용자 알림 시간대 | 사용자가 원하는 시간에 알림, 처리량 분산 | 하루 1회 일괄 발송(알림 시간 선택 불가) |
