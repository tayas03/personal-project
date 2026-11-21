# RefillMe

이 파일은 이 프로젝트에서 일하는 Claude가 처음에 읽고 따라야 할 내용이다. 지금까지 claude.ai 대화에서 진행한 작업을 이어받는 용도로 정리했다.

## 서비스 한 줄 소개

반복해서 사는 생필품(휴지, 샴푸, 렌즈, 영양제 등)의 구매 기록을 바탕으로 다음 구매 시점을 예측해 알려주고, 저장한 구매처로 바로 연결해 주는 웹 서비스. 자취 대학생·청년이 대상이다.

- 배포 주소: https://refillme.vercel.app
- 저장소: GitHub tayas03/personal-project (비공개), 브랜치 `master`

## 사용자와 소통하는 방식

- 사용자는 개발을 배우는 중이다. 한국어로, 쉬운 말로, 한 번에 한 단계씩 설명한다.
- 명령어를 안내할 때는 어느 터미널에서 실행하는지 꼭 말한다. 개발 서버가 도는 **npm 터미널**과 명령 입력용 **bash 터미널**을 구분한다.
- 문서를 쓸 때는 사람이 직접 쓴 것처럼 자연스럽게, 확인된 사실만 쓴다.
- 비밀 값(API 키, `.env.local` 내용, SSH 키 등)을 출력하거나 커밋하지 않는다. 사용자에게도 비밀 값을 캡처해 보내지 않도록 안내한다.
- Supabase 대시보드처럼 Claude가 직접 접근할 수 없는 곳의 작업은, 사용자가 할 일을 순서대로 안내한다.

## 개발 환경

- 원격 Ubuntu 서버(dev-server-02, 계정 user43)에 VS Code Remote-SSH로 접속해 작업한다. 프로젝트 경로는 `~/personal-project`.
- 개발 서버: `npm run dev` → http://localhost:3043 (VS Code 포트 포워딩으로 맥북 브라우저에서 접속). 포트는 `package.json`이 아니라 셸 환경변수 `PORT=3043`으로 정해진다.
- 개발 서버는 npm 터미널에서 계속 켜둔다. 이미 켜져 있는데 또 실행하면 `EADDRINUSE: address already in use :::3043`이 난다.
- `npm run build` 전에는 개발 서버를 끈다(같은 `.next` 폴더를 써서 꼬일 수 있음). 빌드 후 다시 켠다.
- `.env.local`을 바꾸면 개발 서버를 재시작해야 반영된다.
- 작업을 마칠 때 VS Code 원격 연결을 닫도록 안내한다. 예전에 서버에 오래된 VS Code 프로세스가 쌓여 접속이 멈춘 적이 있다.

## 기술 스택

| 구분 | 사용 기술 |
| --- | --- |
| 화면 | Next.js 15 (App Router, Turbopack), React, TypeScript |
| 디자인 | Tailwind CSS 4, Pretendard 글꼴 |
| 로그인·데이터 | Supabase Auth(Google), Postgres, RLS, @supabase/ssr |
| 알림 | Supabase Edge Functions, Supabase Cron, Resend |
| 배포 | GitHub → Vercel 자동 배포 |
| 글자 인식 | Tesseract.js 7.0.0 (브라우저 안, 구매 내역으로 채우기) |

- 패키지(2026-11-14): `next`·`eslint-config-next`는 정확한 버전(15.5.29)으로 고정. `package.json`의 `overrides`로 Next 안의 `postcss`를 8.5.31로 맞춤(취약점 수정 버전). Next를 올리면 `npm audit --omit=dev`로 다시 확인하고, 필요 없어지면 overrides를 지운다. shadcn 관련 패키지는 쓰지 않아 지웠다.

## 주요 파일

| 경로 | 역할 |
| --- | --- |
| `src/app/login/page.tsx` | 로그인 화면, Google OAuth 시작 (`redirectTo: origin + /auth/callback`). 넓은 화면은 가운데 정렬 + 특징 3열 |
| `src/app/auth/callback/route.ts` | OAuth code를 세션으로 교환하고 쿠키에 저장, 성공 시 `/dashboard` |
| `src/app/page.tsx` | 로그인 여부에 따라 `/dashboard` 또는 `/login`으로 이동 |
| `src/app/dashboard/page.tsx` | 물건 목록, 게이지, D-day, [샀어요](`BoughtDialog`: 개수·낸 돈)·[아직 남았어요]·[구매처 열기]·작은 [다 썼어요]/[다 쓴 기록 취소](`ran_out_at`). 가격을 넣은 기록이 있으면 "N월 생필품 지출" 카드(`getMonthlySpending`, 지난달 비교, 예시 물건 제외, 내가 기록한 구매만). 함께 쓰는 물건 카드에 "🏠 함께" 배지. 물건이 4개(`SEARCH_MIN`) 이상이면 이름 찾기 칸 + 분류 칩(가진 분류만)으로 거르기, [전체/곧 사야 해요/여유 있어요]와 함께 적용 |
| `src/app/shopping/page.tsx` | 장보기 목록. 곧 사야 하는 물건 + [+ 담기]로 담은 물건 체크리스트, 체크하면 개수·낸 돈 칸, [체크한 N개 샀어요]로 `register_products`(`product_id`) 한 번에 기록, [📋 목록 복사]. 살 물건은 구매처(`storeName`)별로 묶어 보여주고, 14일 안에 다 쓸 물건은 "같이 사 두면 좋은 물건"으로 따로 보여줌. 체크·담은 물건은 `localStorage` `refillme-shopping-사용자ID`에만(브라우저 저장 실패해도 동작). 휴대폰은 대시보드 카드(넓은 화면은 같이 사면 좋은 물건이 있을 때만 카드), 넓은 화면은 `TopNav` [장보기] 탭 |
| `src/utils/bundle.ts` | 같이 사면 좋은 물건: `BUNDLE_DAYS`(14), `isBundleCandidate`(곧 사야 해요는 아니고 14일 안에 다 씀), `storeName`(구매처 주소 → 쿠팡·네이버·올리브영 등, 모르면 주소 이름) |
| `src/utils/dday.ts` | `dDayText`·`remainingText`·`formatMonthDay`·`levelColor`·`badgeStyle`·`Schedule` (대시보드·장보기 공용, 알림 메일에도 같은 글자) |
| `src/app/stats/page.tsx` | 지출 통계(가격 있는 기록만, 예시 물건 제외). 큰 숫자 3개(이번 달·6개월 월평균·지난달 비교), 월별 지출 한 색 막대그래프(최근 6개월, 막대 누르면 금액 말풍선, 기본은 이번 달, [표로 보기]), 기간 [이번 달/3개월/6개월] → 분류별 지출·많이 쓴 물건 상위 5개 순위 막대(`RankBar`). 원그래프 쓰지 않음. 대시보드 지출 카드의 [지출 통계 보기 →]와 `TopNav` [통계] 탭으로 들어옴 |
| `src/app/products/bulk/page.tsx` | 여러 개 한 번에 등록. 줄마다 이름·분류·사용 기간·개수·산 날짜·낸 돈(휴대폰 위아래, 태블릿·좁은 노트북 `md` 2열, 넓은 노트북 `xl` 한 줄 표 `TABLE_COLS`, 폭은 `wideWidth`), 체크한 줄만 `register_products`로 저장. 저장 후 `/dashboard?saved=N` |
| `src/app/products/new/page.tsx` | 물건 등록 (위쪽에 "자주 사는 물건" 칩, 그 아래 접힌 "구매 내역으로 채우기": 1개면 칸 채우기, 여러 개면 "읽은 물건"에서 하나 고르기, 비슷한 기존 물건이면 [기존 물건에 샀어요 기록 추가]로 `product_id` 저장). 휴대폰은 [←] 헤더 + 미리보기 카드, `md` 이상은 청록 헤더(TopNav) 가운데 미리보기 + 입력 칸 2열 |
| `src/app/products/[id]/page.tsx` | 물건 정보 수정, 구매 기록 카드 위 1개 가격 요약(지난번·가장 쌀 때·평균), 구매 기록 [고치기]·[+ 지난 구매 추가]·[삭제](누르면 바로 저장, `purchaseProblem`으로 오늘 이후 날짜·개수 1~99 확인, 저장 후 `reloadPurchases`로 기록만 다시 읽음), 물건 삭제. 화면 배치는 등록 화면과 같은 규칙(휴대폰 한 줄, `md` 이상 헤더 미리보기 + 2열) |
| `src/app/icons/[size]/route.tsx` | 앱 아이콘 이미지 생성 (`/icons/192`, `/icons/512`, `/icons/180`) |
| `src/app/manifest.ts`, `src/app/layout.tsx` | PWA 정보, 메타데이터, 테마 색 |
| `src/app/globals.css` | Tailwind 4 불러오기와 색상 토큰 |
| `src/utils/supabase.ts` | 브라우저용 Supabase 클라이언트 (`createBrowserClient`) |
| `src/utils/restock.ts` | 다음 구매일 계산, 날짜 함수, `ProductWithPurchases` 타입 |
| `src/utils/productEmoji.ts` | 물건 이름으로 이모지 자동 선택, `ICON_CHOICES` |
| `src/utils/quickProducts.ts` | "자주 사는 물건" 칩 목록 `QUICK_PRODUCTS`. 칩을 고칠 때는 이 파일만 바꾼다. `category`는 등록 화면의 분류 다섯 가지 중 하나 |
| `src/components/IconPicker.tsx` | 아이콘 직접 고르기 |
| `src/components/TopNav.tsx` | 청록 헤더 안의 위쪽 메뉴. 휴대폰은 로고 + [⋯], `md` 이상은 로고 + 탭(대시보드·장보기·통계·물건 등록, 밑줄) + [내 계정]. 계정 메뉴(이메일, [🏠 우리 집 (함께 쓰기)], 메일 알림 받기 스위치, 알림 시간 고르기(메일·휴대폰 공통, 항상 보임), 휴대폰 알림 스위치(`PushToggle`), 예시 물건 넣기/지우기, 로그아웃)를 직접 처리. 메뉴를 열 때마다 예시 물건 개수와 메일 알림 설정을 읽는다. `onSamplesChange`를 넘기면 예시 물건 변경 뒤 그 함수를, 안 넘기면 `/dashboard`로 이동 |
| `src/utils/ui.ts` | 공통 스타일. `pageWidth`·`wideWidth`(화면 내용 폭). `choiceClass(selected)`: 선택된 칩·알약 버튼·타일은 연한 청록 배경 + 청록 테두리. `cardClass`(흰 카드), `inputClass`(입력 칸) |
| `src/components/FieldLabel.tsx` | 입력 칸 라벨 + 옆 회색 짧은 설명 |
| `src/components/Wave.tsx` | 청록 헤더 아래 물결 |
| `src/components/LoadingSkeleton.tsx` | 불러오는 동안의 회색 자리 표시. 대시보드 `ProductCardSkeleton`·`HeadlineSkeleton`(헤더·메뉴는 바로 보임), 물건 정보 화면 `ProductFormSkeleton`. 진짜 화면과 같은 배치, `motion-safe:animate-pulse` |
| `src/utils/categories.ts` | 분류 다섯 가지 `CATEGORIES`, `Category` 타입 (등록·여러 개 등록·정보 화면, `quickProducts.ts`가 같이 씀) |
| `src/utils/purchaseImport/readImage.ts` | 사진(+고른 부분 `ReadArea`) → `{ text, cropLine }` (Tesseract.js `kor+eng`, 회색조·긴 쪽 2400px, 흐릿한 사진만 대비 높이기, 확신 점수 45 미만 낱말 제외). 깨끗한 캡처는 대비·흑백·키우기 모두 결과가 나빠져서 하지 않음. `cropLine(n)`은 n번째 줄의 사진 조각(data URL). AI로 바꿀 때 이 파일만 교체 |
| `src/utils/purchaseImport/parseText.ts` | 글자 → 산 날짜·품목·개수. 걸러 낼 낱말 `SKIP_WORDS`, 쇼핑몰 배지 `BADGE_PATTERN`, 매장 이름 `STORE_NAMES`. 같은 이름은 개수를 더해 합침. 한글 2글자 미만 줄은 품목 아님. 가격: 줄의 마지막 가격(`PRICE_VALUE`: 쉼표·'원'·네 자리 이상)을 낸 돈으로, 품목 뒤 3줄 안의 가격만 있는 줄·개수 줄은 그 품목 가격으로(마지막 것이 금액), 같은 이름 합칠 때 둘 다 있으면 더함. NFKC로 전각 글자 맞춤, '18 개'처럼 띄어 읽힌 숫자+단위는 이름에 붙임(`UNIT_TOKEN`). 휴대폰 글자 복사처럼 줄이 나뉜 글자: 가격 줄 옆 숫자만 있는 줄은 개수, 규격(`SPEC_START`)으로 시작하거나 앞 줄이 쉼표로 끝나면 앞 이름에 이어 붙임 |
| `src/utils/purchaseImport/guessProduct.ts` | 오타 고치기 `correctName`(한 글자씩 띄운 한글 붙이기, `RULES` 낱말·기존 물건 이름과 자음·모음 하나 차이면 교체), 이름 → 분류·사용 기간 짐작(낱말 표 `RULES`), 비슷한 기존 물건 찾기 |
| `src/components/PhotoAreaPicker.tsx` | 사진 위를 끌어서 읽을 부분(네모) 고르기. [고른 부분 읽기]/[사진 전체 읽기]·[다시 고르기]·[다른 사진 고르기] |
| `src/components/PurchaseImport.tsx` | 구매 내역으로 채우기 상자(베타). 여러 개 등록(`target="list"`)·등록 화면(`target="form"`, `collapsible`) 공용: 사진으로 읽기([카메라로 찍기]·[사진으로 등록하기] → `PhotoAreaPicker`로 부분 고르기, 영수증·주문 캡처 공용, 붙여넣기 권하는 안내) / 글자 붙여넣기(아이폰·갤럭시·Google 렌즈·컴퓨터 복사 방법 안내) |
| `src/utils/registerProducts.ts` | `register_products` 호출. 새 물건 품목, 기존 물건 구매 기록 추가 품목(`product_id`) 두 가지 |
| `supabase/sql/register_products.sql` | 데이터베이스 함수 SQL 사본. 함수를 고치면 사용자가 SQL Editor에서 다시 실행해야 반영된다 |
| `src/utils/money.ts` | `formatWon`(8490 → 8,490원), `parsePrice`(입력 글자 → 숫자, 빈칸은 null, 쉼표·원 무시), `priceProblem`, `MAX_PRICE`(1억, DB check와 같음) |
| `src/components/PriceInput.tsx` | 낸 돈 입력 칸(선택, 숫자 자판, 뒤에 '원'). 값은 글자로 들고 저장할 때 `parsePrice` |
| `src/utils/priceStats.ts` | 가격 기억과 비교. 1개 가격(낸 돈 ÷ 개수) 기준 `getPriceInfo`(지난번·가장 쌀 때·평균, 가격 없는 기록 제외), `comparePrice`(비싸요/싸요/같아요/가장 싸게) |
| `src/components/PriceHint.tsx` | 낸 돈 칸 아래 "지난번 1개 ○원 · 가장 쌀 때 ○원" + 넣은 값 비교(싸면 plenty, 비싸면 out). [샀어요] 입력 창·장보기 목록에서 사용 |
| `src/components/BoughtDialog.tsx` | [샀어요] 입력 창(개수 −/+, 낸 돈, `PriceHint`). 휴대폰은 아래에서 올라오고 넓은 화면은 가운데, 바깥·Esc로 닫힘 |
| `src/utils/userSettings.ts` | 사용자 설정 읽기·저장 `getCalendarToken`(줄이 없으면 만듦)·`resetCalendarToken`, `getUserSettings`(줄이 없으면 받기·오전 9시), `setEmailReminders`·`setReminderHour`(넘긴 칸만 upsert), 고를 수 있는 시간 `REMINDER_HOURS`, `hourLabel`(알림 함수에도 같은 함수가 있음) |
| `supabase/sql/user_settings.sql` | `user_settings` 테이블·RLS 정책 SQL 사본 |
| `src/app/api/calendar/[token]/route.ts` | 캘린더 구독 주소 `/api/calendar/<토큰>.ics`. anon 키로 `calendar_products(토큰)`을 불러 `buildCalendar`로 .ics를 돌려줌(로그인 없음, 매번 새로) |
| `src/utils/ics.ts` | `.ics` 만들기: 물건마다 다 쓰는 날 하루 종일 일정("🛒 이름 다 쓸 때쯤", 다 썼으면 "다 썼어요 · 지금 사기"), 75바이트 줄 접기, CRLF |
| `src/components/CalendarDialog.tsx` | 계정 메뉴 [📅 캘린더에 연결] 창: 아이폰·맥(webcal), 구글 캘린더(cid), 주소 복사, [주소 새로 만들기] |
| `supabase/sql/calendar.sql` | `user_settings.calendar_token` 추가, `calendar_products(feed_token)` 함수(security definer, anon 실행 가능, 예시 물건 제외) SQL 사본 |
| `src/utils/household.ts` | 우리 집: `getMyHousehold`(집·사람 목록), `createHousehold`·`joinHousehold`·`leaveHousehold`·`regenerateInviteCode`(데이터베이스 함수), `renameHousehold`, `inviteLink`(`/join?code=`) |
| `src/components/HouseholdDialog.tsx` | 계정 메뉴 [🏠 우리 집 (함께 쓰기)] 창: 없으면 만들기·코드로 들어가기, 있으면 이름·사람·초대 코드/링크 복사·코드 새로 만들기·나가기 |
| `src/app/join/page.tsx` | 초대 링크 화면. 로그인했으면 [들어가기], 아니면 로그인 안내, 이미 다른 집이면 나오라고 안내 |
| `supabase/sql/household.sql` | 우리 집 테이블·정책·트리거·함수, 함께 쓰는 물건 정책(물건·구매 기록·사진), 캘린더 함수 갱신 SQL 사본 |
| `public/sw.js` | 서비스 워커: 휴대폰 알림(웹 푸시) `{ title, body, url, tag }`을 받아 보여주고, 누르면 앱 창으로 이동 |
| `src/utils/push.ts` | 휴대폰 알림 켜기·끄기(`enablePush`: 허용 요청 → 구독 → `push_subscriptions` upsert, `disablePush`), 상태(`getPushState`: 미설정·미지원·아이폰은 홈 화면 앱 필요·막힘·켬·끔), `showTestNotification`. 공개키 `NEXT_PUBLIC_VAPID_PUBLIC_KEY` |
| `src/components/PushToggle.tsx` | 계정 메뉴 "휴대폰 알림 받기" 스위치(이 기기에만) + [테스트 알림 보내기] |
| `supabase/sql/push_subscriptions.sql` | 알림 주소 테이블·RLS 정책 SQL 사본 |
| `supabase/sql/security_fix_1.sql` | 보안 고치기 1: 구매 기록의 물건·산 사람 고정(`lock_purchase_owner`), 물건 사진은 내 폴더 것만(`check_product_image_path`) |
| `supabase/sql/security_test_1.sql` | 보안 시험 1: SQL Editor에서 로그인한 사람처럼 바꾸기를 시도하고 막히는지 표로 보여줌 (데이터는 되돌림) |
| `supabase/sql/security_check_2.sql` · `security_fix_2.sql` · `security_test_2.sql` | 보안 고치기 2: 기존 데이터 점검(읽기만), 입력 제약 조건·트리거, 시험 |
| `supabase/sql/security_fix_3.sql` · `security_test_3.sql` | 보안 고치기 3: 초대 코드 시도 제한(1시간 10번)·기한(7일)·households는 이름만 직접 수정, 시험 |
| `src/utils/errors.ts` | 오류를 쉬운 문구로: `friendlyError('무엇을 못 했는지.', error)`, `errorReason(error)`. 원본은 브라우저 콘솔에만. 화면에 `error.message`를 직접 쓰지 않는다. 새 제약 조건을 만들면 `KNOWN`에 문구를 더한다 |
| `src/utils/inputRules.ts` | 입력 규칙(이름 50자, 사용 기간 1~3650, 알림 0~365, 개수 1~999, 날짜 2000-01-01~오늘, 구매처 http(s))과 검사 함수 `productProblem`·`purchaseDateQuantityProblem`·`normalizeUrl`. 데이터베이스 제약 조건과 같은 범위 |
| `tests/` | 자동 시험(`npm test`, Node 내장 `node:test`, Node 22.18 이상): `cases.ts`(계산 시험 표), `restock.test.ts`, `reminder-same.test.ts`(알림 함수 계산이 웹사이트와 같은지), `errors.test.ts`, `purchase-import.test.ts`. `tsconfig.json`의 `exclude`에 `tests`(시험 파일은 `.ts` 확장자로 불러와서) |
| `docs/quality-test.md` | 3단계 품질 확인: 계산 시험 표와 결과, 알림 함수 비교, 일부러 망가뜨려 본 결과, 구매 내역 읽기 시험 |
| `README.md` · `INSTALL.md` · `.env.example` | 4단계 넘길 준비: 소개·체험 방법·기능 / 설치·배포 가이드 / 환경변수 이름과 설명(값 없음, `.gitignore`에 `!.env.example`) |
| `supabase/schema.sql` | 새로 설치용 DB 전체 구조. 0 기본(profiles·products·purchases·사진 버킷, 이 파일에만 있음) + `supabase/sql/` 파일들을 실행 순서대로 이어 붙임 + 9 Cron(주석, 값 채워 따로 실행). SQL 사본을 고치면 이 파일도 맞춘다 |
| `supabase/sql/export_structure.sql` | 운영 DB 구조를 글자 하나로 뽑는 조회 SQL(데이터·비밀 값 없음). `schema.sql`과 비교할 때 사용 |
| `src/app/api/ai/*` · `src/utils/ai/*` · `AiGuessButton.tsx` · `AiSummary.tsx` · `supabase/sql/ai_usage.sql` | AI 기능 (아래 "AI 기능") |
| `docs/operations.md` | 운영 메모: 로그 보는 곳, 증상별 먼저 볼 곳, 되돌리기(Instant Rollback, `git revert`), 일시정지, 백업(`pg_dump`), 실패 알아차리기, 키 관리 |
| `supabase/sql/ops_check.sql` | 운영 점검(읽기만): Cron 7일 실행 결과, 함수 응답 코드·마지막 시각, 메일·휴대폰 알림 실패 수. 주 1회 실행 |
| `docs/security-check.md` | 1단계 보안 점검 판정 표와 고친 내용·시험 결과 |
| `src/utils/sampleProducts.ts` | 예시 물건 3개 목록 `SAMPLE_PRODUCTS`, 넣기·지우기 함수 |
| `src/components/PhotoPicker.tsx` | 사진 고르기 ([카메라로 찍기] `capture="environment"`, [앨범에서 고르기], [사진 빼기]) |
| `src/components/ProductThumb.tsx` | 사진이 있으면 사진, 없으면 아이콘. 대시보드 카드와 미리보기 카드에서 사용 |
| `src/utils/productPhoto.ts` | 사진 줄이기(긴 쪽 800px JPEG), Storage 올리기·지우기, signed URL 만들기 |
| `src/utils/useObjectUrl.ts` | 아직 올리지 않은 사진의 미리보기 주소 |
| `supabase/functions/send-reminders/index.ts` | 이메일 알림 Edge Function 코드 사본 |

`docs/`의 `prd.md`, `architecture.md`, `wireframe.md`는 현재 구현 기준 문서다. 코드를 바꿔 내용이 달라지면 이 문서들도 맞춘다. `docs/archive/`는 첫 초안 기록(벤치마킹 포함)이라 현재 구현과 다르다(예: `tracking_type`, `product_events`, API 라우트 목록). 구조를 판단할 때 따르지 않는다.

## 데이터베이스 (Supabase)

마이그레이션 파일은 저장소에 없다. 테이블은 Supabase SQL Editor에서 직접 만들었다. 구조를 바꿀 때는 사용자에게 실행할 SQL을 안내하고, 아래 코드도 함께 고친다.

- `restock.ts`의 `ProductWithPurchases` 타입
- `dashboard/page.tsx`와 `products/[id]/page.tsx`의 `.select(...)` 문자열
- 물건 정보 화면의 update 객체, 등록은 `register_products` 함수(SQL 사본과 사용자가 다시 실행할 SQL)와 `registerProducts.ts`의 품목 타입

테이블:

- **products**: `id`, `user_id`(기본값 `auth.uid()`), `name`, `category`, `icon`(null이면 자동), `image_path`(Storage 사진 경로, null이면 아이콘), `is_sample`(예시 물건이면 true, 기본 false), `purchase_url`, `expected_days`, `remind_before_days`(기본 7), `snoozed_until`, `ran_out_at`([다 썼어요]를 누른 날, 다시 사면 null, 2026-11-09 추가), `last_notified_at`, `created_at`
- **purchases**: `id`, `product_id`(products 삭제 시 함께 삭제), `user_id`, `purchased_at`(date), `quantity`, `price`(그 구매에서 낸 돈 전체(원), null 가능, 0~1억 check, 2026-11-07 추가), `created_at`. 가격은 다음 구매일 계산에 쓰지 않는다
- **households**: `id`, `name`(1~20자, 기본 '우리 집'), `invite_code`(6자리, unique), `created_at`. RLS: 내 집만 보기·이름 바꾸기
- **household_members**: `user_id`(기본키라 한 사람은 집 하나), `household_id`, `display_name`(Google 이름 또는 이메일 앞부분), `joined_at`. RLS: 같은 집 사람만 보기. 들어가기·나가기는 함수(`create_household`·`join_household`·`leave_household`·`regenerate_invite_code`, security definer)로만
- **products.household_id**: 값이 있으면 그 집과 함께 쓰는 물건(null이면 나만 보기). 2026-11-09 추가
- **push_subscriptions**: `id`, `user_id`(기본값 `auth.uid()`, 계정 삭제 시 함께 삭제), `endpoint`(unique), `p256dh`, `auth`, `created_at`. 휴대폰 알림을 켠 기기마다 한 줄. RLS: 본인 조회·추가·수정·삭제. 알림 함수가 404·410 응답을 받으면 그 줄을 지운다. 사본은 `supabase/sql/push_subscriptions.sql`
- **user_settings**: `user_id`(기본키, 기본값 `auth.uid()`, 계정 삭제 시 함께 삭제), `email_reminders`(기본 true), `reminder_hour`(한국 시간 0~23, 기본 9), `calendar_token`(캘린더 구독 주소용 비밀 uuid, 기본 `gen_random_uuid()`, unique, 2026-11-09 추가), `updated_at`. 한 사람당 한 줄이고, 줄이 없으면 메일 알림을 받는 것으로 본다. RLS: 본인 조회·추가·수정. 사본은 `supabase/sql/user_settings.sql`

규칙:

- 두 테이블 모두 RLS가 켜져 있고, 본인 데이터만 조회·추가·수정·삭제하는 정책이 있다. 구매 기록은 본인 물건에만 추가할 수 있다.
- 저장할 때는 `supabase.auth.getUser()`로 로그인을 확인하고 `user_id`를 명시해서 넣는다.
- `profiles` 테이블은 로그인 시 자동 생성되는 것으로 그대로 둔다.
- 우리 집(2026-11-09, `household.sql`): 기존 "본인 데이터" 정책은 그대로 두고 함께 쓰는 물건 정책을 더했다. 같은 집 사람은 함께 쓰는 물건을 보고·고치고(공유 해제 불가), 그 물건의 구매 기록을 보고·추가·고치기·삭제할 수 있다. 구매 기록 조회는 "볼 수 있는 물건의 기록". 사진도 같은 집 사람이 볼 수 있다(storage select 정책). 물건 삭제와 함께 쓰기 바꾸기는 만든 사람만(화면에서도 막음). 트리거 `check_product_household`: 물건 주인 변경 금지, 만든 사람이 속한 집에만 넣기. 집에서 나가면 내가 만든 함께 쓰는 물건은 나만 보기로, 마지막 사람이 나가면 집 삭제. `my_household_id()`는 정책용 security definer 함수
- 보안 트리거(2026-11-14, `security_fix_1.sql`): 구매 기록은 만들어진 뒤 `product_id`·`user_id`를 바꿀 수 없다. 물건 `image_path`는 새로 넣거나 바꿀 때 `auth.uid()/uuid.jpg` 형식이어야 한다(관리자는 검사 안 함). 사진 경로 규칙을 바꾸면 이 트리거도 바꿔야 한다
- 입력 제약 조건(2026-11-14, `security_fix_2.sql`): products `products_name_length`(btrim 1~50), `products_category_length`(20), `products_icon_length`(16), `products_expected_days_range`(1~3650), `products_remind_before_days_range`(0~365), `products_purchase_url_format`(http(s), 2000자). purchases `purchases_quantity_range`(1~999), `purchases_date_min`(2000-01-01). 트리거 `normalize_product_input`(이름 앞뒤 빈칸 지움, 링크에 https:// 붙임), `check_purchase_date`(오늘(한국 시간) 뒤 날짜 금지). 범위를 바꾸면 `src/utils/inputRules.ts`도 같이 바꾼다
- 초대 코드 남용 방지(2026-11-14, `security_fix_3.sql`): `households.invite_expires_at`(기본 7일 뒤, `regenerate_invite_code`가 다시 7일). `join_household`는 틀리거나 기한이 지난 코드면 `household_join_attempts`에 기록하고 **null**을 돌려준다(화면이 안내 문구로 바꿈). 1시간에 10번 틀리면 오류로 막는다. `household_join_attempts`는 정책 없음·권한 회수(함수만 사용). `households`는 열 권한으로 `name`만 직접 update 가능
- 캘린더: `calendar_products(feed_token uuid)`는 security definer라 RLS를 거치지 않고, 토큰이 맞는 사람의 물건(예시 제외)과 구매 기록(날짜·개수만)을 JSON으로 돌려준다. anon도 실행 가능(캘린더 앱은 로그인 못 함). 토큰이 곧 비밀이라 [주소 새로 만들기]로 바꿀 수 있다. 사본은 `supabase/sql/calendar.sql`
- 물건 등록(한 개, 여러 개)은 데이터베이스 함수 `register_products(items jsonb)` 한 번으로 저장한다. 하나의 트랜잭션이라 하나라도 실패하면 전부 취소된다. `security invoker`라 RLS가 그대로 적용되고, `user_id`는 함수 안에서 `auth.uid()`로 넣는다. anon은 실행 권한이 없다. 품목에 `product_id`가 있으면 기존 물건에 구매 기록만 추가하고 `snoozed_until`·`ran_out_at`을 비운다. 품목마다 `price`(선택)를 받아 구매 기록에 넣는다. 새 물건 품목의 `shared`가 true면 `household_id = my_household_id()`. 한 번에 50개까지. 사본은 `supabase/sql/register_products.sql`
- `is_sample`은 대시보드에서만 읽는다(`ProductWithPurchases`에는 없고 대시보드의 `DashboardProduct` 타입에 있음). 알림 함수는 `.eq('is_sample', false)`로 예시 물건을 뺀다.
- 무료 플랜이라 오래 쓰지 않으면 프로젝트가 일시정지된다. 주소를 찾을 수 없다는 오류(`DNS_PROBE_FINISHED_NXDOMAIN`)가 나면 대시보드에서 재개한다.

물건 사진(Storage):

- 비공개 버킷 `product-photos`(파일당 1MB, `image/jpeg`만). SQL Editor에서 `storage.buckets`에 insert해서 만들었다.
- 경로는 `사용자ID/무작위이름.jpg`. `storage.objects` 정책 3개(select·insert·delete)가 첫 폴더 이름(`storage.foldername(name)[1]`)이 `auth.uid()`와 같은지 검사한다. 경로 규칙을 바꾸면 정책도 바꿔야 한다.
- 덮어쓰기(upsert)는 하지 않아서 update 정책이 없다. 사진을 바꿀 때는 새 이름으로 올리고, 물건 저장이 성공하면 예전 파일을 지운다. 저장이 실패하면 방금 올린 파일을 지운다.
- 물건을 삭제하면 행을 지운 뒤 사진 파일도 지운다. 등록이 실패해 되돌릴 때도 사진을 지운다.
- 화면에서는 `createSignedUrls`로 1시간짜리 주소를 받아 `<img>`로 보여준다(`next/image` 아님).
- 알림 메일에는 사진을 넣지 않는다.
- 메일 본문은 알림 함수의 `buildEmail`이 만든다(표 + 글자 안 스타일, 색은 `globals.css` 토큰 값을 직접 적음, `text`도 함께). D-day·남은 양 문구는 대시보드와 같게 맞춘다.

구매 내역으로 채우기(베타):

- 영수증·주문 캡처 **사진**은 브라우저 안에서만 글자로 바꾼다. 서버(Supabase Storage 포함)에 올리거나 저장하지 않는다. 예외(2026-11-21, 사용자 결정): "✨ AI로 읽기"를 켜면 민감한 숫자를 지운 **글자만** 우리 서버를 거쳐 AI(OpenRouter)로 보낸다. 저장하지 않는다. 카드 번호 일부, 매장·주소 정보가 들어 있을 수 있다.
- 자동 저장하지 않는다. 여러 개 등록 화면 목록이나 물건 등록 화면 입력 칸만 채우고, 사용자가 확인·수정한 뒤 저장한다.
- 사진으로 읽은 줄에는 원본 사진 조각(`sourceImage`)을 함께 보여준다. 이것도 메모리에만 두고 저장 객체에 넣지 않는다.
- 이름이 비슷한 기존 물건이 있으면 줄마다 "기존 물건에 샀어요 기록 추가"(기본) / "새 물건으로 등록"을 고른다. 기존 쪽은 `register_products`에 `product_id`로 넘긴다.

## 다음 구매일 계산 규칙

- 계산 전에 같은 날 산 기록은 개수를 더해 하나로 합친다(`mergeByDate`).
- 재고를 쌓는 방식(2026-11-09): 1개는 입력한 `expected_days`만큼 쓴다. 산 날짜 순으로 `다 쓰는 날 = max(지금까지 다 쓰는 날, 산 날) + expected_days × 개수`. 구매 간격으로 사용 기간을 배우지 않는다(미리 사 두면 사용 기간이 엉뚱하게 짧아지는 문제가 있었음). 사용자 취지: 정확한 날짜가 아니라 "대략 이쯤 살 때"를 알려주는 것.
- 알림 날짜 = max(다 쓰는 날 − `remind_before_days`, 마지막으로 산 날 + ceil((다 쓰는 날 − 마지막으로 산 날) ÷ 2)). 사자마자 "곧 사야 해요"가 되는 문제 방지. `snoozed_until`이 더 늦으면 그 날짜.
- [다 썼어요](`ran_out_at`): 마지막으로 산 날 이후에 눌렀으면 다 쓰는 날 = 알림 날짜 = 그날(바로 "곧 사야 해요", 배지 "다 씀"). 그 뒤에 산 기록이 있으면 그 전 재고는 그날 끝난 것으로 보고 새로 센다. [샀어요]·장보기·`register_products`는 `ran_out_at`을 비운다. 카드의 작은 [다 썼어요]/[다 쓴 기록 취소] 버튼. 다 쓴 물건에는 [아직 남았어요]를 숨긴다.
- 게이지 기준(`totalDays`) = 다 쓰는 날 − 지금 재고를 쓰기 시작한 날. 날짜 표시는 올해가 아니면 연도를 붙인다(`formatMonthDay`).
- [아직 남았어요]: `snoozed_until`을 오늘 + 3일로. [샀어요]: 입력 창에서 개수·낸 돈(선택)을 받아 오늘 날짜로 구매 기록 추가, `snoozed_until`·`ran_out_at`을 null로.
- 이 규칙은 `restock.ts`와 알림 함수에 똑같이 들어 있다. 한쪽을 바꾸면 다른 쪽도 맞춘다.

## 로그인 설정

- Google OAuth, PKCE 방식. 콜백에서 `exchangeCodeForSession` 사용.
- 환경변수: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`(값은 Supabase의 Publishable key), `NEXT_PUBLIC_VAPID_PUBLIC_KEY`(휴대폰 알림 공개키, 2026-11-09 추가). `.env.local`과 Vercel 환경변수에 들어 있다. 공개키가 없으면 휴대폰 알림 스위치가 "아직 준비 중이에요"로 눌리지 않는다.
- Supabase URL Configuration: Site URL은 `https://refillme.vercel.app`, Redirect URLs에 `http://localhost:3043/**`와 `https://refillme.vercel.app/**`.

## 이메일 알림

- Edge Function: 화면 표시 이름은 `send-reminders`, 실제 주소(slug)는 `rapid-service`. 코드 사본은 `supabase/functions/send-reminders/index.ts`에 있다. 실제로 돌아가는 건 Supabase 대시보드에 배포된 코드라서, 이 파일을 고치면 사용자가 대시보드 Code 탭에 붙여넣고 Deploy해야 반영된다. 대시보드에서 고쳤다면 이 파일도 맞춘다.
- 이 함수는 Deno에서 돌아가서 웹사이트 검사 대상이 아니다. `tsconfig.json`의 `exclude`와 `eslint.config.mjs`의 `ignores`에 `supabase`를 넣어 두었다. 빼면 `npm run build`가 실패한다.
- Cron `daily-reminders`: `0 * * * *`(매시 정각)에 POST, 헤더 `x-cron-secret`. 이름은 그대로지만 2026-11-07부터 매시 실행(전에는 `0 0 * * *` 하루 1번). 응답 대기 시간 `timeout_milliseconds := 30000`(30초). 기본 5초로는 함수가 끝나기 전에 끊겨 메일이 안 갔다(2026-11-07에 SQL `cron.alter_job`으로 바꿈, 대시보드 Cron 화면은 5초까지만 설정 가능).
- 한 번에 점검: `supabase/sql/ops_check.sql` (보는 법은 `docs/operations.md`)
- Cron 실행 결과 확인: SQL Editor에서 `select created, status_code, timed_out, error_msg, content from net._http_response order by created desc limit 3;`
- 함수는 `CRON_SECRET`과 헤더가 같을 때만 실행한다. JWT 검사는 꺼져 있다.
- Secrets: `RESEND_API_KEY`, `CRON_SECRET`, `APP_URL`(https://refillme.vercel.app), `VAPID_PUBLIC_KEY`·`VAPID_PRIVATE_KEY`·`VAPID_SUBJECT`(`mailto:이메일`, 휴대폰 알림용). VAPID 키는 사용자가 bash 터미널에서 `npx web-push generate-vapid-keys`로 만든다(개인키는 대화에 붙여넣지 않음).
- 휴대폰 알림: 알림 함수가 `npm:web-push`로 `push_subscriptions`의 기기마다 보낸다(제목 RefillMe, 내용은 메일 제목에서 `[RefillMe] ` 뺀 것, 누르면 `/dashboard`). 메일 알림을 껐어도 휴대폰 알림을 켠 사용자는 대상이고, 메일이나 휴대폰 알림 중 하나라도 가면 `last_notified_at`을 기록한다. 응답에 `pushReady`·`pushDevices`·사용자별 `push`(보낸 수)·`pushErrors`가 남는다. 아이폰은 홈 화면에 추가한 앱(iOS 16.4 이상)에서만 켤 수 있다.
- 알림 받는 사람: 나만 보기 물건은 만든 사람, 함께 쓰는 물건은 같은 집 사람 모두(메일이나 휴대폰 알림 중 하나라도 받는 사람). 함께 쓰는 물건은 그중 가장 이른 알림 시간에 모두에게 한 번에 보내고, 물건마다 `last_notified_at`이 하나라 그날은 다시 안 보낸다.
- 알림 대상: 메일 알림을 끄지 않았거나 휴대폰 알림을 켠 사용자의, 예시 물건이 아니고(`is_sample = false`), 알림 날짜가 지났고 오늘 아직 보내지 않은(`last_notified_at`이 오늘보다 이전이거나 없는) 물건. 사용자가 고른 시간(`reminder_hour`, 없으면 9시)이 지난 첫 실행에 보낸다(그 시간 실행이 실패해도 다음 정각에 보냄). [샀어요]·[아직 남았어요]를 누를 때까지 매일 보낸다. 보낸 뒤 `last_notified_at`을 오늘(한국 시간)로 기록. 설정을 읽지 못해도 알림은 보내고, 응답의 `settingsError`에 남긴다.
- Resend는 테스트 발신 주소(`onboarding@resend.dev`)를 쓰고 있어서 Resend 계정 이메일로만 보낼 수 있다.
- 함수가 암호를 검사하므로 Supabase 대시보드의 Test 버튼으로 실행하면 `unauthorized`가 나는 게 정상이다.

## 디자인 규칙

- 색상 토큰(`globals.css`의 `@theme`): `ink`(글자, 주요 버튼), `mist`(배경), `tide`(헤더 청록, 포인트), `plenty`(넉넉함 초록), `soon`(곧 떨어짐 주황), `out`(다 씀 빨강). `bg-tide`, `text-ink`처럼 쓴다.
- 색은 아낀다: 배경 mist, 글자·주요 버튼 ink, 포인트 tide. 상태 색은 D-day 배지, 게이지, "곧 사야 해요" 카드 테두리, 오류·성공 안내에만 쓴다.
- 휴대폰 우선. 휴대폰은 모든 화면이 한 줄 배치이고, `md`(768px) 이상에서만 2열·3열로 바꾼다. 칸이 많은 배치(여러 개 등록의 9칸 한 줄 표)는 `md`·`lg`에서 좁아지니 `xl`(1280px)부터 쓴다. 화면 폭 점검: 360·375·768·1024·1280·1920. 본문은 `max-w-xl`, 넓은 화면은 `md:max-w-5xl`(`ui.ts`의 `pageWidth`). 대시보드와 여러 개 등록만 `wideWidth`(`xl:max-w-6xl`, `2xl:max-w-[90rem]`)로 넓히고 카드 `md` 2열 · `xl` 3열 · `2xl` 4열. `TopNav`는 본문과 같은 폭을 써야 해서 이 두 화면은 `wide`를 넘긴다.
- 모든 화면 위쪽은 청록 헤더 + 물결(`Wave`). 넓은 화면은 헤더 안에 `TopNav`(로고, 탭 밑줄, [내 계정]). 등록·정보 화면은 휴대폰에서 [←] 제목 줄 + 청록 미리보기 카드, 넓은 화면에서 헤더 가운데 미리보기.
- 카드는 `cardClass`(흰 바탕, `border-ink/10`, `rounded-xl`), 입력 칸은 `inputClass`(흰 바탕, 얇은 테두리, `rounded-lg`, 누르면 청록 테두리). 버튼·칩은 `rounded-full`.
- 선택 상태는 검은색 꽉 찬 스타일 대신 `choiceClass(selected)`(연한 청록 배경 + 청록 테두리, 글자는 ink).
- 라벨은 `FieldLabel`로 쓰고 옆에 회색 짧은 설명(`text-sm text-ink/50`)을 붙인다.
- 저장 버튼은 아래 고정(`env(safe-area-inset-bottom)` 반영). 휴대폰은 꽉 차게, 넓은 화면은 오른쪽.
- 글자 크기 단계: 큰 제목 `text-2xl`(`md:text-3xl`) / 섹션 제목 `text-lg` / 본문 `text-base` / 보조 `text-sm` / 배지 `text-xs`. 이 밖의 크기는 새로 만들지 않는다.
- 숫자 입력칸은 `value={String(값)}`으로 넘긴다(앞에 0이 붙는 문제 방지).
- 한글 줄바꿈은 `word-break: keep-all`.

## 배포 순서

1. 개발 서버를 끄고 `npm test`와 `npm run build`가 통과하는지 확인
2. 개발 서버 다시 켜기
3. `git add .` → `git commit -m "..."` → `git push`
4. Vercel이 자동 배포. Deployments에서 Ready 확인

`.env.local`은 `.gitignore`의 `.env*`로 제외되어 있다.

## 과거에 겪은 문제 (같은 증상이면 먼저 확인)

| 증상 | 원인 |
| --- | --- |
| 스타일이 안 먹음 | Tailwind 4에서 `@tailwind` 문법을 씀 → `@import "tailwindcss"` |
| `new row violates row-level security policy` | 오래 열어둔 탭에서 세션이 사라짐 → 새로고침 후 재로그인 |
| 로그인 후 `localhost:3000`으로 이동 | Supabase Site URL·Redirect URLs 설정 문제 |
| 사이트가 안 열림 (`ERR_CONNECTION_REFUSED`) | 개발 서버가 꺼졌거나 VS Code 연결이 끊김 |
| 알림 메일이 안 옴, `net._http_response`의 `status_code`가 NULL | Cron 응답 대기 시간 초과(`timed_out` true) → `timeout_milliseconds`를 30000으로 |
| 개발 서버를 다시 켠 뒤 브라우저 탭이 "제목 없음"으로 멈추고 npm 터미널에 `GET` 기록이 없음 | VS Code 포트 전달이 끊김(서버 쪽 `curl localhost:3043`은 200) → 포트 탭에서 3043 포트 전달 중지 → 다시 포트 전달 |
| 휴대폰 알림 켤 때 `Could not find the table 'public.push_subscriptions'` | `push_subscriptions.sql`을 실행 안 함 또는 스키마 캐시 → SQL 실행 후 `notify pgrst, 'reload schema';` |
| 맥에서 [테스트 알림 보내기]를 눌러도 아무것도 안 뜸(오류 창도 없음) | 맥 시스템 설정 → 알림 → Google Chrome 알림 허용·스타일, 집중 모드 확인 |
| 배포 사이트가 예전 화면 | 커밋만 하고 `git push`를 안 함 (`git status -sb`에 `[ahead N]`) |

## 8주차 강의 기준 마무리 (2026-11-13~14, 끝남)

- **새 기능은 만들지 않는다.** `docs/refillme-lecture-checklist.md`의 순서(1 보안 점검 → 2 운영 대비 → 3 품질 확인 → 4 넘길 준비 → 5 방문 분석(선택) → 6 최종 배포와 제출)대로 진행한다. 이 파일이 예전 계획 파일(next-steps.md 등)을 대신한다.
- 점검 중 위험이 나오면 그 부분만 고친다. 단계마다 확인받고 커밋, `CLAUDE.md`와 `docs/`를 함께 고친다.
- 1단계 완료(2026-11-14): 위험 항목 3·6·9·10·13·14를 고쳤다. 계정 두 개로 하는 직접 확인은 6단계 최종 점검 때 사용자가 했고 모두 통과(`docs/security-check.md`).
- README 정리(2026-11-14): 맨 위 첫 화면·대시보드 캡처, 문제·해결, 계산 예시, 3분 체험, 체험 전에 알아 둘 점(메일은 운영자에게만, 예시 물건은 알림 없음), 기능별 캡처, 보안·품질, 개인정보, 자주 묻는 질문, 개발 명령어·구조(접기), 앞으로 할 일. 기능·알림 시간·문구가 바뀌면 README도 맞춘다. 로그인 화면 소개 문구도 재고 쌓기·정한 시간 알림으로 고쳤다(`src/app/login/page.tsx`).
- 5단계(GA): 선택이라 하지 않음(외부 스크립트·개인정보 안내가 늘어남). 수업 제출 기준에 있으면 그때 한다.
- 6단계(2026-11-14): 과거 커밋 53개 비밀 값 검사 0건(커밋 작성자 이메일만 기록에 있음), 배포 사이트 최종 점검 1~6 통과. 저장소는 비공개 유지 + 평가자 초대(Settings → Collaborators, 평가자 아이디는 사용자에게 받기).
- 4단계(2026-11-14): README·INSTALL·`.env.example`·`schema.sql`. `schema.sql`은 이 서버의 PostgreSQL 16(`/usr/lib/postgresql/16/bin`)으로 임시 DB를 띄우고 Supabase 흉내(auth·storage·역할)를 만든 뒤 처음부터 실행 → `export_structure.sql` 결과가 운영 DB와 같음(차이: `user_settings` 칸 순서뿐) → 가짜 데이터로 보안 시험 1~3 모두 통과. 캘린더 함수가 `ran_out_at`을 쓰므로 그 칸은 0 기본에서 만든다. README 화면 캡처는 `docs/images/`(예시 물건 대시보드, 장보기, 지출 통계, 물건 등록 2장). 장보기·통계 캡처에는 사용자의 실제 물건·지출이 보이며 사용자가 공개해도 괜찮다고 함. 계정 메뉴 캡처는 이메일이 보여서 쓰지 않음.
- 3단계(2026-11-14): `npm test` 48개 통과. `restock.ts`나 알림 함수의 계산을 고치면 `npm test`를 돌린다. 한쪽만 고치면 `reminder-same.test.ts`가 실패한다. 알림 함수에서 계산 부분은 `const DAY_MS`부터 `function escapeHtml` 앞까지로 잘라 시험하니, 그 순서를 바꾸지 않는다.
- 2단계(2026-11-14): `docs/operations.md`, `supabase/sql/ops_check.sql`, `.gitignore`에 `/backups/`·`*.dump`. 보안 점검 19·20번은 이 문서로 해결.
- 1단계 진행: 판정 표와 고친 기록은 `docs/security-check.md`. 고칠 순서 3·10(완료) → 6(완료) → 9(완료) → 13(완료) → 14(완료), 19·20은 2단계 운영 문서에서. 고칠 때마다 `supabase/sql/security_test_N.sql`로 고치기 전 실패·고친 뒤 통과를 확인한다.

## AI 기능 (2026-11-21)

- 사용자 결정: OpenRouter **팀** 키(팀 전체 20달러, 이 앱은 10달러 안쪽). 팀 계정 로그인이 없어 키별 한도는 아직 못 걸었다 → 앱 안 하루 횟수 제한이 지킨다. 모델 `anthropic/claude-haiku-5.5`(OpenRouter 공개 목록에서 확인, $0.10/$0.50 per 1M). 한도를 걸기 전에는 비싼 모델로 바꾸지 않는다.
- 영수증: **사진은 보내지 않고**, 카드·전화·승인·사업자·주문 번호를 지운 글자만 보낸다(`mask.ts`, 브라우저·서버 둘 다). 보낸 글자·AI 답은 저장하지 않는다.
- 기능: D `QuickRecord.tsx` 말로 빠르게 기록(대시보드 지출 카드 아래, `/api/ai/quick-record`, 물건 번호로 답 → 미리 보기 → 사용자가 [기록하기]로 `register_products`, kind `record` 30번, `ai_usage_2.sql` 실행함, 2026-11-21 운영에서 동작 확인) / A `PurchaseImport.tsx` "✨ AI로 읽기"(기본 켬, localStorage `refillme-ai-read`, 실패하면 기존 규칙) + 분류·사용 기간 추천(`ParsedItem.category/days`, 등록·여러 개 등록이 사용) / B `AiGuessButton.tsx`(물건 등록·물건 정보) / C `AiSummary.tsx`(지출 통계, 화면이 계산한 숫자만 보냄)
- 서버: `src/app/api/ai/{read-purchases,guess-product,spending-summary}/route.ts` → `src/utils/ai/server.ts`(쿠키 로그인 확인 → `use_ai_quota` RPC → OpenRouter `chat/completions`, `reasoning: {effort: 'low'}`, 25초, 원본 오류는 `[AI]` 서버 로그만) → `validate.ts`(AI 답 범위 검사). 화면은 `client.ts`(`NEXT_PUBLIC_AI_ENABLED === 'true'`일 때만 버튼)
- DB: `supabase/sql/ai_usage.sql`(실행함): `ai_usage` 표(정책 없음·권한 회수) + `use_ai_quota(kind)`(한 사람 하루 읽기 20·추천 50·요약 5·말로 기록 30, 전체 300, 줄 잠금). `ai_usage_2.sql`이 `record`를 더함(실행함). `ai_budget.sql`(2026-11-21 실행함, 처음 0/10): 누적 비용 한도 10달러(표 `ai_budget` 한 줄, `use_ai_quota`가 1회 최대 비용 read 0.003·guess 0.001·summary 0.002·record 0.002를 더하고 넘으면 전체 차단). **모델을 바꾸면 이 숫자도 바꾼다.** 실제 비용은 OpenRouter `usage: {include: true}`로 받아 `[AI] 비용` 서버 로그. 함수 입력 이름 `kind`가 칸 이름과 같아서 `on conflict on constraint ai_usage_pkey`와 `use_ai_quota.kind`로 구분한다
- 환경변수: `NEXT_PUBLIC_AI_ENABLED`, `OPENROUTER_API_KEY`(서버 전용 비밀, Vercel에서 Sensitive라 Production·Preview 두 줄로 보임), `OPENROUTER_MODEL`. `.env.local`과 Vercel(Production and Preview)에 넣음 → 캐시 없이 Redeploy → 운영에서 AI 추천 동작 확인(2026-11-21). 확인 요령: 로그인 없이 `POST /api/ai/guess-product`가 401이면 키가 있는 것(없으면 503)
- 시험: `tests/ai.test.ts`, 시험에서 `@/` 경로는 `tests/setup/`이 찾는다. 실제 AI 호출은 로컬에서 사용자가 3종 확인
- 비용·끄기·키 관리: `docs/operations.md` "AI 기능 비용 지키기", 보안: `docs/security-check.md` 6

## 나중에 할 일 (지금은 하지 않음)

- (2026-11-21에 AI 기능으로 진행함, 위 "AI 기능") 예전 메모: AI로 읽기: 구매 내역으로 채우기의 정확도가 부족하면 Claude API 키가 준비된 뒤 `readImage.ts`(와 필요하면 `parseText.ts`)를 AI 호출로 교체. 키는 서버 쪽에서만 사용. 팀 프로젝트 키를 쓰려면 팀원 허락, 모델(Haiku부터), 사진을 AI에 보내는 규칙 변경, 1달러 안 넘게 하는 횟수 제한이 먼저 정해져야 함. 2026-11-14: 사용자가 OpenRouter 키를 쓸 수 있음. 넣는다면 6단계 제출 뒤에, 키는 Vercel 환경변수 `OPENROUTER_API_KEY`(서버 전용, `NEXT_PUBLIC_` 금지)에만, 화면은 우리 서버 주소(`/api/read-receipt` 등)만 부르고, OpenRouter에서 키별 사용 한도를 걸고, 로그인 사용자·하루 횟수·사진 크기·글자 길이 제한, 사진 규칙을 "AI로 읽기를 누를 때만 보내고 저장하지 않음"으로 바꾼 뒤 1단계 보안 점검·3단계 시험을 다시 한다
- Resend 발신 도메인 등록 (다른 사용자에게도 메일 발송). 도메인을 사야 해서 2026-11-08에 하지 않기로 함. 그때까지 알림 메일은 Resend 계정 이메일로만 간다(휴대폰 알림은 모든 사용자에게 감). 하게 되면: 도메인 구입 → Resend Domains에 추가 → DNS 값 입력 → 알림 함수 `from`을 `RefillMe <noreply@도메인>`으로 바꾸고 배포
- 실제 영수증·주문 캡처·붙여넣기로 정확도를 더 시험하고 `parseText.ts`·`guessProduct.ts` 다듬기 (시험 결과 표는 마무리 3단계에서 남김)

- 실패 자동 알림: 알림 함수·Cron이 실패하면 메일이나 휴대폰으로 알려 주기 (지금은 `ops_check.sql`을 주 1회 직접 실행)

## 완료한 일

- 알림 함수 코드 저장소 보관, `docs/` 현재 구현 기준으로 정리(초안은 `docs/archive/`), 물건 사진(Storage), 아이폰 홈 화면 앱 로그인 점검, `register_products`로 등록 한 번에 저장, 구매 내역으로 목록 채우기(베타), `refill-me` 폴더 삭제
- 2026-11-09: 장보기 목록, 가격 기억과 비교, 재고를 쌓는 다음 구매일 계산, 같이 사면 좋은 물건 묶기, [다 썼어요], 지출 통계, 휴대폰 알림(웹 푸시), 캘린더 연결, 우리 집(함께 쓰기)

쿠팡·네이버쇼핑 주문 내역 자동 가져오기는 공개 API가 없고 페이지를 긁어오는 방식은 약관 문제가 있어 하지 않기로 했다. 쇼핑몰은 사용자가 저장한 상품 링크로만 연결한다.
