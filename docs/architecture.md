# RefillMe 구조 설명 (Architecture)

2026년 11월 현재 구현 기준. 첫 초안은 [archive/architecture.md](./archive/architecture.md)에 남겨 두었다.

관련 문서: [prd.md](./prd.md) · [wireframe.md](./wireframe.md)

## 시스템 구성

화면은 Vercel에 배포한 Next.js 웹사이트가 맡고, 로그인과 데이터 저장과 알림은 Supabase가 맡는다. 서버를 따로 운영하지 않고 두 서비스를 조합했다.

```mermaid
flowchart LR
    user["사용자<br>휴대폰·PC 브라우저"]
    github["GitHub<br>tayas03/personal-project"]
    vercel["Vercel<br>Next.js 웹사이트"]
    google["Google 로그인"]
    resend["Resend<br>메일 발송"]

    subgraph supabase["Supabase"]
        auth["Auth<br>로그인 세션"]
        db[("Postgres<br>products · purchases<br>RLS")]
        storage[("Storage<br>product-photos<br>비공개")]
        cron["Cron<br>매일 09:00 KST"]
        fn["Edge Function<br>send-reminders"]
    end

    github -- "push하면 자동 배포" --> vercel
    user -- "화면 사용" --> vercel
    vercel -- "Google 로그인 요청" --> auth
    auth <--> google
    vercel -- "본인 데이터만 읽기·쓰기" --> db
    vercel -- "본인 사진만 올리기·보기·지우기" --> storage
    cron -- "POST + x-cron-secret" --> fn
    fn -- "전체 물건 읽기<br>보낸 날짜 기록" --> db
    fn -- "사용자별 메일 한 통" --> resend
    resend -- "알림 메일" --> user
```

사용자는 웹사이트에서 물건을 기록하고, 웹사이트는 브라우저에서 바로 Supabase에 접속해 본인 데이터만 읽고 쓴다. 웹사이트에 따로 만든 API 서버는 없다. 매일 아침에는 Supabase 안의 예약 작업이 알림 함수를 깨우고, 함수가 Resend를 통해 메일을 보낸다.

### 로그인 흐름

1. 로그인 화면에서 [Google로 계속하기]를 누르면 Supabase를 거쳐 Google 로그인 화면으로 간다. 돌아올 주소는 `/auth/callback`이다.
2. `/auth/callback`(`src/app/auth/callback/route.ts`)이 받은 code를 `exchangeCodeForSession`으로 세션으로 바꾸고 쿠키에 저장한다(PKCE 방식).
3. 성공하면 `/dashboard`로, 실패하면 `/login?error=auth`로 보낸다. 로그인 화면은 이 표시를 보고 "로그인하지 못했어요" 안내를 띄운다.

화면 접근은 각 화면이 `supabase.auth.getUser()`로 로그인 여부를 확인해서 막는다. 대시보드와 물건 정보 화면은 로그인하지 않았으면 `/login`으로 보낸다. 물건 등록 화면은 저장 버튼을 누를 때 확인한다. 데이터 자체는 아래의 RLS가 지킨다.

### 주요 코드 위치

| 경로 | 역할 |
| --- | --- |
| `src/app/page.tsx` | 로그인 여부에 따라 `/dashboard` 또는 `/login`으로 이동 |
| `src/app/login/page.tsx` | 로그인 화면 |
| `src/app/auth/callback/route.ts` | Google 로그인 후 세션 저장 |
| `src/app/dashboard/page.tsx` | 대시보드 |
| `src/app/shopping/page.tsx` | 장보기 목록. 곧 사야 하는 물건 + 직접 담은 물건 체크리스트, 체크한 물건을 `register_products`(`product_id`)로 한 번에 구매 기록. 체크·담은 물건·개수·낸 돈은 `localStorage`(`refillme-shopping-사용자ID`)에만 저장 |
| `src/app/stats/page.tsx` | 지출 통계. 가격 있는 구매 기록을 월별·분류별·물건별로 더함(예시 물건 제외). 그래프 라이브러리 없이 HTML/CSS 막대 |
| `src/utils/priceStats.ts` | 1개 가격(낸 돈 ÷ 개수) 기준 지난번·가장 쌀 때·평균 계산과 비교 문구. `src/components/PriceHint.tsx`가 [샀어요] 입력 창·장보기 목록에서 보여준다 |
| `src/utils/bundle.ts` | 같이 사면 좋은 물건(곧 사야 해요는 아니고 14일 안에 다 씀)과 구매처 주소 → 쇼핑몰 이름 |
| `src/utils/dday.ts` | D-day 글자, 남은 양 문구, 게이지·배지 색 (대시보드·장보기 공용) |
| `src/app/products/new/page.tsx` | 물건 등록. 구매 내역으로 채우기(`PurchaseImport` `target="form"` `collapsible`)로 칸 채우기, 비슷한 기존 물건이면 `register_products`에 `product_id`로 구매 기록만 추가 |
| `src/app/products/bulk/page.tsx` | 여러 개 한 번에 등록 |
| `src/app/products/[id]/page.tsx` | 물건 정보 (수정, 구매 기록 고치기·추가·삭제, 물건 삭제). 구매 기록은 `purchases`에 바로 update·insert·delete하고 구매 기록만 다시 불러온다 |
| `src/app/icons/[size]/route.tsx` | 앱 아이콘 이미지를 코드로 그려서 만듦 (192, 512, 180px) |
| `src/app/manifest.ts`, `src/app/layout.tsx` | 홈 화면 앱 정보, 제목, 테마 색 |
| `src/app/globals.css` | Tailwind 불러오기, 색상 토큰, Pretendard 글꼴 |
| `src/components/IconPicker.tsx` | 아이콘 직접 고르기 |
| `src/components/TopNav.tsx` | 청록 헤더 안의 위쪽 메뉴 (로고, 넓은 화면의 탭, 계정 메뉴) |
| `src/utils/ui.ts` | 여러 화면이 같이 쓰는 스타일 (선택된 칩·알약 버튼, 카드, 입력 칸) |
| `src/components/FieldLabel.tsx` | 입력 칸 라벨과 옆의 회색 짧은 설명 |
| `src/components/Wave.tsx` | 청록 헤더 아래 물결 |
| `src/utils/categories.ts` | 물건 분류 다섯 가지 |
| `src/utils/purchaseImport/` | 구매 내역 읽기·정리 (위의 "구매 내역으로 채우기" 참고) |
| `src/components/BoughtDialog.tsx` | [샀어요] 입력 창 (개수, 낸 돈) |
| `src/components/PriceInput.tsx` | 낸 돈 입력 칸 (`src/utils/money.ts`의 `parsePrice`·`formatWon`과 함께 씀) |
| `src/app/api/calendar/[token]/route.ts`, `src/utils/ics.ts` | 캘린더 구독 주소. 비밀 토큰으로 데이터베이스 함수 `calendar_products`를 불러 물건마다 다 쓰는 날 일정을 담은 `.ics`를 만든다 |
| `src/components/CalendarDialog.tsx` | 계정 메뉴의 캘린더 연결 창 |
| `src/utils/household.ts`, `src/components/HouseholdDialog.tsx`, `src/app/join/page.tsx` | 우리 집 만들기·초대 코드/링크로 들어가기·나가기 |
| `public/sw.js` | 서비스 워커. 휴대폰 알림을 받아 보여주고, 누르면 앱으로 이동 |
| `src/utils/push.ts`, `src/components/PushToggle.tsx` | 휴대폰 알림 켜기·끄기(브라우저 구독을 `push_subscriptions`에 저장), 계정 메뉴 스위치와 테스트 알림 |
| `src/components/LoadingSkeleton.tsx` | 대시보드·물건 정보 화면을 불러오는 동안 보여주는 회색 자리 표시 (진짜 화면과 같은 배치) |
| `src/components/PhotoAreaPicker.tsx` | 고른 사진 위를 끌어서 읽을 부분(네모)을 고른다. 고른 부분 밖은 어둡게 보인다. 너무 작은 네모(그냥 누른 것)는 고르지 않은 것으로 본다 |
| `src/components/PurchaseImport.tsx` | 구매 내역으로 채우기 상자 |
| `src/utils/registerProducts.ts` | 데이터베이스 함수 `register_products` 호출 |
| `supabase/sql/register_products.sql` | 데이터베이스 함수 SQL 사본 |
| `src/utils/sampleProducts.ts` | 예시 물건 목록, 예시 물건 넣기·지우기 |
| `src/components/PhotoPicker.tsx` | 사진 고르기 (카메라로 찍기, 앨범에서 고르기, 사진 빼기) |
| `src/components/ProductThumb.tsx` | 사진이 있으면 사진, 없으면 아이콘을 보여주는 칸 |
| `src/utils/productPhoto.ts` | 사진 줄이기, Storage에 올리기·지우기, 보기용 임시 주소 만들기 |
| `src/utils/useObjectUrl.ts` | 아직 올리지 않은 사진의 미리보기 주소 |
| `src/utils/restock.ts` | 다음 구매일 계산, 날짜 함수, 물건 데이터 타입 |
| `src/utils/productEmoji.ts` | 이름으로 이모지 자동 선택, 직접 고를 수 있는 아이콘 목록 |
| `src/utils/quickProducts.ts` | 등록 화면의 "자주 사는 물건" 칩 목록 (이름, 분류, 사용 기간) |
| `src/utils/supabase.ts` | 브라우저용 Supabase 연결 |
| `supabase/functions/send-reminders/index.ts` | 이메일 알림 함수 코드 사본 |

## 기술 스택

| 구분 | 사용 기술 |
| --- | --- |
| 화면 | Next.js 15.5 (App Router, Turbopack), React 19.1, TypeScript |
| 글자 인식 | Tesseract.js 7.0.0 (브라우저 안에서 실행, 구매 내역으로 채우기) |
| 디자인 | Tailwind CSS 4, Pretendard 글꼴 |
| 로그인·데이터 | Supabase Auth(Google), Postgres, RLS, @supabase/ssr, @supabase/supabase-js |
| 알림 | Supabase Edge Functions(Deno), Supabase Cron, Resend |
| 배포 | GitHub → Vercel 자동 배포 (Hobby 플랜) |
| 개발 환경 | 원격 Ubuntu 서버에 VS Code Remote-SSH로 접속, 개발 서버 포트 3043 |

알림 함수는 웹사이트와 다른 실행 환경(Deno)에서 돌아간다. 그래서 `tsconfig.json`과 `eslint.config.mjs`에서 `supabase` 폴더를 검사 대상에서 뺐다.

## 데이터 구조와 보안

데이터는 물건(`products`)과 구매 기록(`purchases`) 두 테이블에 저장한다. 다음 구매일은 저장하지 않고 볼 때마다 계산한다. 그래서 기록과 예측이 어긋날 일이 없다. 테이블은 Supabase SQL Editor에서 직접 만들었다. 새로 설치할 때는 전체 구조를 모은 `supabase/schema.sql`을 한 번에 실행한다(운영 DB와 같은지 2026-11-14에 확인).

| 테이블 | 칸 | 설명 |
| --- | --- | --- |
| products | `id`, `user_id` | 물건 번호, 주인 (`user_id` 기본값은 `auth.uid()`) |
| products | `name`, `category` | 이름, 분류 (생활용품·화장품·영양제·식품·기타) |
| products | `icon` | 직접 고른 아이콘. 비어 있으면 이름을 보고 자동으로 고른다 |
| products | `is_sample` | 대시보드의 [예시 물건 넣어보기]로 넣은 예시 물건이면 true, 기본 false. 알림 함수는 false인 물건만 읽는다 |
| products | `image_path` | Storage에 올린 사진의 경로(`사용자ID/파일이름.jpg`). 비어 있으면 아이콘을 보여준다 |
| products | `purchase_url` | 구매처 링크 |
| products | `expected_days` | 처음 등록할 때 입력한 1개 사용 기간(일) |
| products | `remind_before_days` | 다음 구매일 며칠 전에 알릴지, 기본 7일 |
| products | `ran_out_at` | [다 썼어요]를 누른 날 (다시 사면 비움) |
| products | `snoozed_until` | [아직 남았어요]로 미룬 날짜 |
| products | `last_notified_at` | 마지막으로 알림 메일을 보낸 날짜 |
| products | `created_at` | 만든 시각 |
| purchases | `id`, `product_id`, `user_id` | 기록 번호, 어떤 물건인지, 주인 |
| purchases | `purchased_at`, `quantity`, `price` | 산 날짜, 산 개수, 낸 돈 전체(원, 선택, 0~1억) |
| purchases | `created_at` | 만든 시각 |
| households | `id`, `name`, `invite_code` | 우리 집 (이름 1~20자, 6자리 초대 코드) |
| households | `invite_expires_at` | 초대 코드 기한 (만든 뒤 7일, [코드 새로 만들기]로 다시 7일) |
| household_join_attempts | `user_id`, `attempted_at` | 틀린 초대 코드 기록 (1시간에 10번 틀리면 막음, 함수만 읽고 씀) |
| household_members | `user_id`, `household_id`, `display_name` | 집 사람 (한 사람은 집 하나에만) |
| products | `household_id` | 함께 쓰는 집 (null이면 나만 보기) |
| push_subscriptions | `user_id`, `endpoint`, `p256dh`, `auth` | 휴대폰 알림을 켠 기기마다 한 줄 (알림 주소와 암호화 열쇠) |
| user_settings | `user_id` | 주인 (기본키, 한 사람당 한 줄, 계정 삭제 시 함께 삭제) |
| user_settings | `calendar_token` | 캘린더 구독 주소용 비밀 토큰 (사람마다 다름, 새로 만들 수 있음) |
| user_settings | `email_reminders`, `reminder_hour`, `updated_at` | 메일 알림 받기(기본 true), 받을 시간(한국 시간 0~23, 기본 9), 바꾼 시각 |

입력 규칙은 데이터베이스도 검사한다(제약 조건, `security_fix_2.sql`): 물건 이름 1~50자, 사용 기간 1~3650일, 알림 시점 0~365일, 구매처 링크는 `http(s)://`만(앞부분이 없으면 `https://`를 붙임), 구매 개수 1~999, 산 날짜 2000-01-01~오늘(한국 시간). 화면 검사(`src/utils/inputRules.ts`)도 같은 범위를 쓴다.

물건을 지우면 그 물건의 구매 기록도 함께 지워진다(`on delete cascade`). 우리 집과 함께 쓰는 물건은 같은 집 사람도 보고 기록할 수 있다(`household.sql`의 추가 정책). 지출(대시보드 카드, 통계)은 내가 기록한 구매만 더한다. 로그인할 때 자동으로 만들어지는 `profiles` 테이블은 그대로 두었다. 설정은 `profiles` 대신 `user_settings`에 둔다. 줄이 없으면 기본값(메일 알림 받기)이고, 계정 메뉴에서 처음 바꿀 때 upsert로 줄이 생긴다. RLS 정책은 본인 줄 조회·추가·수정이고, SQL 사본은 `supabase/sql/user_settings.sql`이다.

물건 등록(한 개, 여러 개 모두)은 데이터베이스 함수 `register_products` 한 번으로 저장한다. 함수는 품목마다 `products`에 물건을 넣고 그 `id`로 `purchases`에 첫 구매 기록을 넣는다. 한 번의 호출이 하나의 트랜잭션이라, 품목 하나라도 실패하면 아무것도 저장되지 않는다. 그래서 구매 기록 없이 물건만 남아 대시보드에 안 보이는 일이 생기지 않는다.

- SQL Editor에서 실행해 만들었고, 사본은 `supabase/sql/register_products.sql`에 있다.
- `security invoker`라서 부른 사용자의 권한으로 실행되고, 두 테이블의 RLS(본인 데이터만)가 그대로 적용된다. `user_id`는 함수 안에서 `auth.uid()`로 넣는다. 로그인하지 않은 사용자(anon)는 함수를 부를 수 없다.
- 받는 값은 품목 배열(JSON)이고, 한 번에 50개까지다. 이름이 비었거나 사용 기간·개수·알림 시점이 맞지 않으면 "N번째 품목: ..." 오류를 내고 전부 취소한다.
- 품목마다 `price`(선택)를 받아 구매 기록에 넣는다. 비어 있으면 null이고, 0원보다 작으면 거절한다. 2026-11-07에 `purchases.price` 칸과 함께 추가했다(SQL 사본 맨 위의 `alter table`).
- 품목에 `product_id`가 있으면 새 물건 대신 그 물건에 구매 기록을 추가하고 `snoozed_until`을 비운다([샀어요]와 같은 효과). 구매 내역으로 채우기에서 "기존 물건에 샀어요 기록 추가"를 고를 때 쓸 자리다.
- 등록 화면에서 사진이 있으면 사진을 먼저 올리고 경로를 함께 넘긴다. 함수가 실패하면 올린 사진을 지운다.

### 구매 내역으로 채우기 (베타)

여러 개 등록 화면에서 사진(영수증, 주문 내역 캡처)이나 붙여넣은 글자로 목록을 미리 채운다. 읽는 부분과 정리하는 부분을 나눠 두었다.

| 파일 | 하는 일 |
| --- | --- |
| `src/utils/purchaseImport/readImage.ts` | 사진에서 고른 부분(`ReadArea`, 0~1 비율, 없으면 전체)만 회색조로 바꾸고(긴 쪽 최대 2400px), 흐릿한 사진이면 대비를 높인 뒤 Tesseract.js(`kor+eng`)로 글자를 읽는다. 확신 점수 45 미만 낱말(상품 사진 속 글자, 아이콘 등)은 빼고 줄을 만든다. AI로 바꿀 때는 이 파일만 바꾼다 |
| `src/utils/purchaseImport/parseText.ts` | 읽은 글자에서 산 날짜, 품목 이름, 개수를 뽑는다. 가격·합계·바코드·할인·배송비·결제·매장 이름 줄을 걸러 낸다 |
| `src/utils/purchaseImport/guessProduct.ts` | 읽은 이름의 오타를 고치고, 이름으로 분류·사용 기간을 짐작하고(낱말 표), 이미 등록된 비슷한 물건을 찾는다 |
| `src/components/PurchaseImport.tsx` | 여러 개 등록 화면(`target="list"`)과 등록 화면(`target="form"`, 접어 두기 `collapsible`)이 같이 씀. 방법 고르기, 사진 고르기·글자 붙여넣기(기기별 사진 속 글자 복사 방법 안내), 진행 표시, 읽은 글자 보기 |

- 글자 인식은 브라우저 안에서 한다. 사진과 붙여넣은 글자는 서버에 보내지 않고, 화면을 떠나면 사라진다.
- 사진으로 읽으면 줄마다 남은 낱말들의 위치(box)를 기억한다. `parseText.ts`는 품목마다 몇 번째 줄에서 나왔는지(`lineIndex`)를 돌려주고, 여러 개 등록 화면은 그 줄 부분을 잘라(`cropLine`, JPEG data URL) 줄 아래에 "사진 원본"으로 보여준다. 이 조각도 메모리에만 있고 저장하지 않는다.
- Tesseract.js는 처음 쓸 때 jsDelivr에서 글자 인식 프로그램(worker, wasm)과 한국어·영어 데이터를 내려받는다. 사진은 보내지 않는다. 프로그램은 필요할 때만 불러와서(`import()`), 처음 화면을 무겁게 하지 않는다.
- 오타 고치기(`correctName`): 한 글자씩 떨어져 읽힌 한글을 붙이고(예: '제 로' → '제로'), 사전 낱말(분류 표 낱말 + 이미 등록한 물건 이름의 낱말)과 자음·모음 하나만 다른 낱말은 사전 낱말로 바꾼다(예: 펜시 → 펩시). 글자가 아니라 자음·모음 단위로 비교해서 '라임'이 '라면'으로 바뀌지 않는다. 사전에 없는 낱말의 오타는 고치지 못한다.
- 한글이 2글자 미만인 줄은 품목으로 보지 않는다. 한글이 없고 기호가 절반 이상인 조각은 줄에서 지운다.
- 쇼핑몰 배지(로켓배송, 로켓 새벽 등)는 줄에서 먼저 지운다. 상품 사진 옆 점이나 배지를 잘못 읽은 이름 앞 조각(예: `· AE (ME)`), 번호, 짧은 괄호 꼬리표도 지운다.
- 같은 이름의 품목이 여러 번 나오면 개수를 더해 한 줄로 합친다(예: 같은 물건을 분리 배송으로 세 번 받으면 3개). 가격이 함께 있는 줄, '수량'이 있는 줄, 'N개'만 있는 줄만 개수로 보고, '2L, 18개' 같은 규격 줄은 개수로 보지 않는다.
- 휴대폰 글자 복사처럼 줄이 나뉘어 오는 글자: 숫자만 있는 줄(예: `2`)은 '품목 → 가격 줄 → 숫자' 또는 '품목 → 숫자 → 가격 줄' 순서일 때만 그 품목의 개수로 본다. 품목 바로 다음 줄이 가격·개수 줄이 아니고, 규격으로 시작하거나(`SPEC_START`, 예: `30롤, 1팩`) 앞 줄이 쉼표로 끝나면 앞 품목 이름에 이어 붙인다. 대문자 M은 규격으로 보지 않는다(예: `3M 테이프`).
- 이름 맨 앞의 면세·행사 표시(`*`, `#` 등)는 지운다.
- 글자를 나누기 전에 NFKC로 바꿔 전각 글자(`２Ｌ`)와 단위 기호(`㎖`)를 보통 글자로 맞춘다. 이름 뒤에 숫자와 단위가 띄어 읽히면(`18 개`) 붙여서 이름에 넣는다(`UNIT_TOKEN`).
- 대비 높이기: 회색조 값의 아래·위 1%를 뺀 범위가 170보다 좁을 때만(흐릿한 사진) 그 범위를 0~255로 늘린다. 쿠팡 캡처로 시험했을 때 깨끗한 캡처는 대비 높이기·흑백 바꾸기·2배 키우기 모두 결과가 나빠졌고, 일부러 흐리게 만든 사진은 대비 높이기로 더 많이 읽었다.
- 산 날짜는 주문·결제·거래·일시 같은 말이 있는 줄의 날짜를 먼저 쓰고, 없으면 연도가 있는 첫 날짜를 쓴다. 오늘보다 뒤 날짜는 쓰지 않는다.
- 비슷한 물건: 한쪽 이름이 다른 쪽에 들어 있거나, 같은 낱말 묶음(예: 휴지·화장지)이거나, 두 글자씩 묶어 절반 이상 겹치면 비슷하다고 본다. 예시 물건은 비교하지 않는다.
- "기존 물건에 샀어요 기록 추가"를 고른 줄은 `register_products`에 `product_id`로 넘겨, 새 물건 없이 구매 기록만 추가한다. 새 물건 줄과 함께 한 번에 저장된다.

### 물건 사진 (Storage)

사진은 Supabase Storage의 비공개 버킷 `product-photos`에 `사용자ID/무작위이름.jpg`로 저장하고, 그 경로를 `products.image_path`에 넣는다. 버킷은 파일 하나에 1MB까지, JPEG만 받는다.

- 올리기 전에 브라우저에서 긴 쪽 800px 이하, 품질 0.8 JPEG로 줄인다. 다시 그려 저장하므로 촬영 위치 같은 사진 속 정보(EXIF)도 빠진다.
- 비공개 버킷이라 주소만으로는 볼 수 없다. 화면은 1시간짜리 임시 주소(signed URL)를 받아서 보여준다. 대시보드는 사진이 있는 물건의 주소를 한 번에 받는다.
- 매번 새 이름으로 올리고 덮어쓰지 않는다. 사진을 바꾸면 물건 정보를 저장한 뒤 예전 파일을 지우고, 저장이 실패하면 방금 올린 파일을 지운다.
- 등록할 때는 사진을 먼저 올리고 물건을 저장한다. 물건이나 첫 구매 기록 저장이 실패해 되돌리면 사진도 지운다.
- 물건을 삭제하면 행이 지워진 뒤 사진 파일을 지운다. 파일 지우기가 실패하면 쓰지 않는 파일이 Storage에 남을 수 있지만 화면에는 영향이 없다.

보안 규칙(`storage.objects`의 RLS 정책 3개): 로그인한 사용자는 `product-photos` 버킷에서 첫 폴더 이름이 자기 사용자 ID인 파일만 보기(select)·올리기(insert)·지우기(delete)를 할 수 있다. 덮어쓰기를 하지 않으므로 수정(update) 정책은 두지 않았다.

### 보안

- 모든 테이블(8개)에 행 단위 보안(RLS)을 켰다. 물건·구매 기록은 로그인한 본인 데이터만 조회·추가·수정·삭제할 수 있다(테이블마다 4개). 구매 기록은 본인 물건(또는 함께 쓰는 물건)에만 추가할 수 있다.
- 웹사이트는 공개해도 되는 Publishable key만 쓴다. 이 키로는 RLS를 넘을 수 없다.
- 알림 함수는 여러 사용자의 데이터를 읽어야 해서 관리자 권한 키(service role)를 쓴다. 이 키는 Supabase 함수 안에서만 쓰이고 웹사이트에는 없다.
- 함께 쓰기 정책(`household.sql`)을 더해 같은 집 사람은 함께 쓰는 물건과 그 구매 기록·사진을 볼 수 있다. 물건 삭제와 공유 바꾸기는 만든 사람만.
- 보안 트리거(`security_fix_1.sql`): 구매 기록은 만든 뒤 물건과 산 사람을 바꿀 수 없다(`lock_purchase_owner`). 물건 사진 경로는 내 폴더의 사진만 넣을 수 있다(`check_product_image_path`). 물건 주인은 바꿀 수 없고 내가 속한 집에만 넣을 수 있다(`check_product_household`).
- 초대 코드 남용 방지(`security_fix_3.sql`): 1시간에 10번 틀리면 막고, 코드는 7일 동안만 쓸 수 있다. 집 정보는 이름만 직접 고칠 수 있다(열 권한).
- 화면에는 원본 오류 대신 쉬운 문구만 보여 주고(`src/utils/errors.ts`), 원본은 브라우저 콘솔에만 남긴다.
- 점검 판정 표와 고친 기록, 시험 결과는 `docs/security-check.md`.
- 알림 함수는 JWT 검사를 끄는 대신, 요청 헤더 `x-cron-secret`이 저장해 둔 `CRON_SECRET`과 같을 때만 실행한다. 그래서 대시보드의 Test 버튼으로 실행하면 `unauthorized`가 나오는 게 정상이다.

비밀 값은 저장소에 넣지 않는다. 보관 위치는 다음과 같다.

| 비밀 값 | 보관 위치 | 용도 |
| --- | --- | --- |
| Supabase 주소, Publishable key | `.env.local`, Vercel 환경변수 (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) | 웹사이트가 Supabase에 접속 |
| Google Client ID, Secret | Supabase Google 로그인 설정 | Google 로그인 |
| `RESEND_API_KEY` | Supabase Edge Function Secrets | 메일 발송 |
| `CRON_SECRET` | Supabase Edge Function Secrets, Cron 요청 헤더 | 예약 작업만 알림 함수 실행 |
| `APP_URL` | Supabase Edge Function Secrets | 메일 속 대시보드 링크 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Supabase Edge Function Secrets (공개키는 Vercel `NEXT_PUBLIC_VAPID_PUBLIC_KEY`에도) | 휴대폰 알림(웹 푸시) |

다시 만드는 위치와 바꿀 때 주의할 점은 `docs/operations.md`의 "키 관리".

`.env.local`은 `.gitignore`의 `.env*` 규칙으로 GitHub에 올라가지 않는다.

## 계산 규칙

계산은 `src/utils/restock.ts`와 알림 함수가 똑같은 규칙을 쓴다. 한쪽을 바꾸면 다른 쪽도 같이 바꿔야 한다. 둘이 같은지는 `npm test`(`tests/reminder-same.test.ts`)가 확인하고, 규칙별 시험 표는 `docs/quality-test.md`에 있다.

**같은 날 산 기록**

- 계산하기 전에 같은 날 산 기록을 하나로 합치고 개수를 더한다.

**다 쓰는 날 (다음 구매일): 재고를 쌓는 방식**

- 1개는 입력한 사용 기간(`expected_days`)만큼 쓴다고 본다. 정확한 사용 기간을 배우지 않는다. 대략 언제쯤 살지 알려주는 것이 목적이다.
- 산 날짜 순으로 보면서, 아직 재고가 남아 있을 때 더 사면 남은 기간 뒤에 `사용 기간 × 개수`를 이어 붙이고, 다 쓴 뒤에 사면 그날부터 새로 센다.

```
다 쓰는 날 = 산 날짜 순으로: max(지금까지 다 쓰는 날, 이번에 산 날) + 사용 기간 × 이번 개수
예) 30일 쓰는 물건을 11/1에 1개, 11/10에 2개 → 11/1 + 30일 × 3개 = 1/30
```

- 처음에는 구매 간격 ÷ 개수로 사용 기간을 배웠지만, 다 쓰기 전에 미리 사 두면 사용 기간이 엉뚱하게 짧아져서(예: 45일 쓰는 앰플이 "3일"로 계산됨) 2026-11-09에 바꿨다.

**[다 썼어요] (`products.ran_out_at`)**

- 마지막으로 산 날 이후(같은 날 포함)에 [다 썼어요]를 눌렀으면 지금 재고는 그날 떨어진 것으로 본다: 다 쓰는 날 = 알림 날짜 = 누른 날. 바로 "곧 사야 해요"가 되고 배지는 "다 씀".
- 누른 날 뒤에 산 기록이 있으면 그 전 재고는 누른 날 끝난 것으로 보고, 산 날부터 새로 센다.
- [샀어요], 장보기 목록, `register_products`(기존 물건 기록 추가)는 `snoozed_until`과 함께 `ran_out_at`을 비운다. 카드의 [다 쓴 기록 취소]도 비운다.

**알림 날짜**

```
알림 날짜 = 다 쓰는 날 − 며칠 전 알림(remind_before_days)
단, 마지막으로 산 날 + (다 쓰는 날 − 마지막으로 산 날) ÷ 2(올림)보다 이르면 그 날짜
```

- 사용 기간이 짧은데 알림 시점이 길면(예: 3일 쓰는 물건, 7일 전 알림) 사자마자 "곧 사야 해요"가 되는 문제가 있어서, 마지막으로 산 날부터 남은 기간의 절반이 지나기 전에는 알리지 않는다.
- [아직 남았어요]를 누르면 `snoozed_until`이 오늘 + 3일이 된다. 이 날짜가 원래 알림 날짜보다 늦으면 이 날짜를 쓴다.
- [샀어요]를 누르면 입력 창(`BoughtDialog`)에서 개수와 낸 돈(선택)을 받아 오늘 날짜로 구매 기록을 추가하고 `snoozed_until`을 지운다. 가격은 다음 구매일 계산에 쓰지 않고, 대시보드의 "N월 생필품 지출"(가격을 넣은 이번 달·지난달 구매 기록 합계, 예시 물건 제외)에만 쓴다.

**대시보드 표시**

- 남은 일수 = 다음 구매일 − 오늘. D-day 배지와 "약 N일분 남았어요" 문구에 쓴다.
- 게이지 길이 = 남은 일수 ÷ 지금 재고로 쓸 수 있는 전체 기간(지금 재고를 쓰기 시작한 날부터 다 쓰는 날까지). 0~100%로 자른다.
- 날짜는 "○월 ○일"로 보여주고, 올해가 아니면 "2027년 5월 2일"처럼 연도를 붙인다(`dday.ts`의 `formatMonthDay`, 알림 메일도 같음).
- 색: 남은 일수가 0 이하면 빨강, 알림 날짜가 지났으면 주황, 그 외는 초록.

**예시**

휴지를 10월 1일에 1개 사고 60일 사용으로 등록하면 다음 구매일은 11월 30일이고, 7일 전 알림이면 11월 23일부터 "곧 사야 해요"에 올라간다. 실제로 11월 25일에 다시 1개를 사면 간격 55일이 반영되어 다음 구매일은 다음 해 1월 19일이 된다.

**오늘 날짜 기준**

웹사이트는 사용자 기기의 시간으로, 알림 함수는 한국 시간으로 오늘을 정한다.

## 이메일 알림

| 항목 | 내용 |
| --- | --- |
| 함수 이름 | 화면 표시 이름 `send-reminders`, 실제 주소(slug) `rapid-service` |
| 코드 | Supabase 대시보드에 배포된 코드가 실제로 돌아간다. 저장소의 `supabase/functions/send-reminders/index.ts`는 사본이다 |
| 예약 작업 | Supabase Cron `daily-reminders`, `0 * * * *` (매시 정각), POST, 응답 대기 시간 30초(`timeout_milliseconds := 30000`) |
| 발신 주소 | Resend 테스트 주소 `onboarding@resend.dev` |

실행 순서는 다음과 같다.

1. Cron이 매시 정각에 함수를 부른다. 요청에는 `x-cron-secret` 헤더가 들어 있다. 함수가 처음 켜지는 시간까지 있어 5초를 넘길 수 있으므로 응답을 30초까지 기다린다. 실행 결과는 `net._http_response`에 남는다.
2. 함수는 헤더가 `CRON_SECRET`과 같은지 확인하고, 다르면 401 `unauthorized`로 끝낸다.
3. 관리자 권한 키로 모든 물건(예시 물건 `is_sample = true`는 빼고)과 구매 기록을 읽어, 웹사이트와 같은 규칙으로 알림 날짜를 계산한다. 오늘은 한국 시간 기준이다.
4. 계정 메뉴에서 메일 알림을 끈 사용자(`user_settings.email_reminders = false`)의 물건은 빼고, 지금 시각(한국 시간)이 사용자가 고른 시간(`reminder_hour`, 없으면 9시)보다 이르면 이번에는 건너뛴다. 고른 시간이 지났으면 보내므로, 그 시간 실행이 실패해도 다음 정각에 보낸다. 설정을 읽지 못하면 모두 기본값(받기, 9시)으로 보고 응답의 `settingsError`에 남긴다. 알림 날짜가 지났고, 오늘 아직 보내지 않은(`last_notified_at`이 없거나 오늘보다 이전인) 물건만 고른다. 사용자가 [샀어요](다음 구매일이 뒤로 감)나 [아직 남았어요](3일 뒤로 미룸)를 누를 때까지 매일 보낸다.
5. 사용자별로 물건을 모아 메일 한 통을 Resend로 보낸다. 받는 주소는 Supabase Auth에 있는 사용자 이메일이다.
6. 같은 사용자의 휴대폰 알림 주소(`push_subscriptions`)마다 `web-push`로 알림을 보낸다(VAPID 키가 Secrets에 있을 때). 404·410 응답이면 그 주소를 지운다. 메일 알림을 껐어도 휴대폰 알림을 켰으면 대상이다.
7. 메일이나 휴대폰 알림 중 하나라도 갔으면 보낸 물건의 `last_notified_at`을 오늘 날짜로 기록해, 같은 날 다시 실행돼도 두 번 보내지 않게 한다.

메일 제목은 `[RefillMe] 앰플, 곧 다시 살 때예요`(여러 개면 `앰플 외 N개, ...`, 가장 급한 물건 이름)이다. 본문(`buildEmail`)은 메일 프로그램에서도 보이도록 표(table)와 글자 안 스타일로 만든다: 청록 상자(RefillMe, "곧 다시 살 물건이 N개 있어요"), 급한 순서의 물건 카드(아이콘 또는 분류 아이콘, 이름, 분류, 대시보드와 같은 D-day 배지·남은 양 문구, 다음 구매일, [🛒 구매처 열기]·[자세히 보기]), [RefillMe에서 모두 보기], 매일 알림 안내. 색은 `globals.css` 토큰과 같은 값을 직접 적는다. 글자만 보는 메일 프로그램용 `text`도 함께 보낸다. 물건 이름·아이콘·링크는 HTML로 해석되지 않게 바꿔서 넣고, 구매처 링크는 http/https 주소일 때만 버튼으로 넣는다.

Resend 테스트 주소는 Resend 계정과 같은 이메일로만 보낼 수 있다. 다른 사용자에게 보내려면 발신용 도메인을 등록해야 한다.

함수 코드를 고칠 때는 저장소 파일을 고친 뒤 Supabase 대시보드의 Code 탭에 붙여넣고 Deploy해야 반영된다. 대시보드에서 고쳤다면 저장소 파일도 맞춰 둔다.

## 문제 해결 기록

문제 대부분은 코드보다 설정과 연결 과정에서 생겼다. 증상만으로는 원인이 잘 보이지 않아서, 터미널 로그와 브라우저 주소를 단서로 하나씩 좁혀 갔다.

| 증상 | 원인 | 해결 |
| --- | --- | --- |
| /login 접속 시 404 | 로그인 페이지가 프로젝트 안의 또 다른 프로젝트(`refill-me` 폴더)에만 있었음 | 필요한 파일을 바깥 프로젝트로 옮기고 안쪽 폴더는 분리 |
| VS Code 원격 접속이 멈춤 (LocalLockTimeout, 서버 초기화 대기) | 서버에 9일 넘게 남아 있던 VS Code 프로세스와 서로 다른 버전이 엉킴 | 내 계정의 VS Code 서버 프로세스를 끝내고 설치 폴더를 지운 뒤 다시 접속 |
| Supabase 주소를 찾을 수 없음 (`DNS_PROBE_FINISHED_NXDOMAIN`) | 무료 플랜 프로젝트가 오래 쓰지 않아 일시정지됨 | 대시보드에서 프로젝트 재개 |
| Google 로그인 후 404 | 로그인 후 돌아올 `/auth/callback`이 없었음 | code를 세션으로 바꾸는 `route.ts` 작성 |
| `Unable to exchange external code` | Supabase에 입력한 Google Client Secret이 맞지 않음 | 새 Secret을 만들어 Supabase에 다시 입력 |
| 세션 교환 실패 (ByteString 오류) | `.env.local`의 키 자리에 한글 안내 문구가 그대로 들어 있었음 | Supabase Publishable key로 바꾸고 개발 서버 재시작 |
| 로그인 후 다시 로그인 화면 | 첫 화면이 로그인 여부와 상관없이 `/login`으로 보냄 | 로그인 상태에 따라 `/dashboard` 또는 `/login`으로 보내도록 수정 |
| 기존 테이블과 이름 충돌 | 초안 기준으로 만든 빈 테이블이 남아 있었음 | 데이터가 없는 것을 확인하고 지운 뒤 새 구조로 생성 |
| 물건 저장 시 `new row violates row-level security policy` | 오래 열어둔 탭에서 로그인 세션이 사라진 상태로 저장 | 새로고침 후 다시 로그인. 저장 전에 로그인 확인과 `user_id` 지정 추가 |
| 스타일이 적용되지 않음 | Tailwind 4에 3버전 문법(`@tailwind`)을 씀 | `@import "tailwindcss"`로 변경 |
| 숫자 칸에 045처럼 표시 | 숫자 입력에 숫자 값을 그대로 넘기면 앞의 0이 남음 | `value={String(값)}`처럼 문자열로 넘김 |
| 배포 사이트에서 로그인 후 localhost:3000으로 이동 | Supabase Site URL이 기본값이고 배포 주소가 허용 목록에 없었음 | Site URL을 배포 주소로 바꾸고 Redirect URLs에 개발·배포 주소를 모두 등록 |
| 알림 함수 코드를 저장소에 넣자 TypeScript 검사 실패 (그대로 두면 `npm run build`와 Vercel 배포도 실패) | 웹사이트 검사가 Deno 코드(`Deno`, `npm:` import)를 이해하지 못함 | `tsconfig.json`과 `eslint.config.mjs`에서 `supabase` 폴더 제외 |
| 배포 사이트가 예전 화면 | 커밋만 하고 `git push`를 하지 않음 | `git status -sb`에 `[ahead N]`이 보이면 push |
| 등록 중 구매 기록 저장이 실패하면 대시보드에 안 보이는 물건이 남음 (코드 점검 중 발견) | 물건과 구매 기록을 따로 저장해서, 두 번째만 실패하면 물건만 남음 | 처음엔 물건을 지워 되돌렸고, 지금은 데이터베이스 함수 `register_products` 하나로 둘을 함께 저장해 중간 실패가 없게 함 |
