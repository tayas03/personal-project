# RefillMe

**데모: https://refillme.vercel.app**

생활용품을 산 날과 개수를 적어 두면, 다 떨어지기 전에 "이제 살 때예요"라고 알려 주는 재구매 알림 서비스입니다.

휴지, 샴푸, 세제처럼 주기적으로 사는 물건은 떨어지고 나서야 알아차리기 쉽습니다. RefillMe는 물건마다 "1개를 며칠 쓰는지"를 정해 두고, 산 개수만큼 쌓인 재고로 다 쓰는 날을 계산합니다. 그 며칠 전에 메일과 휴대폰 알림으로 알려 주고, 쇼핑몰 링크로 바로 다시 살 수 있게 합니다.

![대시보드: 곧 사야 할 물건 카드(남은 날, 남은 양 게이지, 샀어요·아직 남았어요·다 썼어요)](docs/images/dashboard.png)

## 체험 방법

1. https://refillme.vercel.app 에서 **Google 계정으로 로그인**합니다.
2. 오른쪽 위 계정 메뉴(넓은 화면은 [내 계정], 휴대폰은 [⋯])에서 **[예시 물건 넣어보기]**를 누르면 물건 3개가 들어갑니다. 대시보드에서 남은 날(D-day)과 게이지, [샀어요]·[아직 남았어요]·[다 썼어요]를 눌러 볼 수 있습니다. 다 본 뒤에는 같은 메뉴의 [예시 물건 지우기]로 지웁니다.
3. 위쪽 **[물건 등록]**(휴대폰은 오른쪽 아래 **+** 버튼)으로 직접 등록해 봅니다. 영수증·주문 내역 글자를 붙여 넣으면 목록을 미리 채워 주는 [구매 내역으로 채우기(베타)]도 있습니다.
4. **함께 쓰기 체험:** 계정 메뉴 → [🏠 우리 집] → [만들기] → [초대 링크 복사]. 다른 Google 계정(시크릿 창)으로 그 링크를 열어 [들어가기]를 누르고, 처음 계정에서 물건 하나를 "우리 집과 함께"로 바꾸면 두 계정에 같이 보입니다.
5. 휴대폰에서는 브라우저 메뉴의 **홈 화면에 추가**로 앱처럼 쓸 수 있고, 계정 메뉴에서 휴대폰 알림을 켤 수 있습니다(아이폰은 홈 화면 앱에서만).

## 주요 기능

| 기능 | 설명 |
| --- | --- |
| 다시 살 날 계산 | 1개 사용 기간 × 산 개수만큼 재고가 쌓입니다. 남아 있을 때 더 사면 이어 붙이고, 다 쓴 뒤에 사면 새로 셉니다 |
| 대시보드 | 남은 날, 남은 양 게이지, 곧 사야 할 물건 먼저. [샀어요] [아직 남았어요] [다 썼어요] |
| 알림 | 정한 시간(한국 시간)에 메일과 휴대폰 알림(웹 푸시). 사거나 미룰 때까지 매일 |
| 장보기 목록 | 곧 사야 할 물건을 한 화면에, 같은 쇼핑몰끼리 묶어서 한 번에 [샀어요] |
| 물건 등록 | 한 개 / 여러 개 한 번에, 사진(카메라·앨범), 자주 사는 물건 빠른 선택, 구매 내역 글자로 채우기(베타) |
| 가격 기억 | 산 가격을 적으면 지난번·평균과 비교, 이번 달 지출 |
| 지출 통계 | 이번 달·월평균·지난달 비교, 월별 막대그래프, 분류별·물건별 순위 |
| 우리 집(함께 쓰기) | 초대 코드·링크로 룸메이트·가족과 물건을 같이 관리, 산 사람 표시 |
| 캘린더 연결 | 비밀 주소(.ics)로 아이폰·구글 캘린더에 "다 쓰는 날" 일정 |
| 화면 크기 맞춤 | 휴대폰 1열, 태블릿 2열, 노트북 3~4열, 넓은 화면에서 여러 개 등록은 표 |

### 화면

| 장보기 목록: 살 물건 체크, 여유 있는 물건도 담기 | 지출 통계: 이번 달·월평균·지난달, 월별 막대 |
| --- | --- |
| ![장보기 목록](docs/images/shopping.png) | ![지출 통계](docs/images/stats.png) |
| **물건 등록: 자주 사는 물건 빠른 선택** | **물건 등록: 이름·분류·사진·함께 쓰기·아이콘** |
| ![물건 등록 화면 위쪽](docs/images/new-product.png) | ![물건 등록 입력 칸](docs/images/new-product-form.png) |

## 기술 구성

- 화면: Next.js 15(App Router) + React 19 + TypeScript + Tailwind CSS 4, Vercel 배포
- 데이터·로그인: Supabase(Postgres, RLS, Auth Google 로그인, Storage)
- 알림: Supabase Cron(매시 정각) → Edge Function → Resend(메일), 웹 푸시(휴대폰)
- 글자 인식: Tesseract.js(브라우저 안에서만 읽고 사진은 서버에 올리지 않음)

```
브라우저·홈 화면 앱 ── Vercel(Next.js) ── Supabase(Auth · Postgres · Storage)
                                            └ Cron ─ Edge Function ─ Resend 메일 · 웹 푸시
```

## 설치

새로 설치해서 직접 운영하려면 **[INSTALL.md](INSTALL.md)**를 따라 합니다. 요약:

```bash
git clone <저장소 주소> && cd personal-project
npm ci
cp .env.example .env.local   # 값 채우기
# Supabase SQL Editor에서 supabase/schema.sql 실행
npm test && npm run build
```

## 문서

| 문서 | 내용 |
| --- | --- |
| [INSTALL.md](INSTALL.md) | 설치·배포 가이드 |
| [docs/prd.md](docs/prd.md) | 기획(무엇을 왜 만드는지) |
| [docs/architecture.md](docs/architecture.md) | 설계와 데이터 구조 |
| [docs/security-check.md](docs/security-check.md) | 보안 점검 판정 표와 고친 내용 |
| [docs/operations.md](docs/operations.md) | 운영 메모: 로그, 증상별 점검, 되돌리기, 백업, 키 관리 |
| [docs/quality-test.md](docs/quality-test.md) | 계산 규칙 시험(`npm test`) 결과 |
| [supabase/schema.sql](supabase/schema.sql) | 데이터베이스 전체 구조 |
