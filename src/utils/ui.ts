// 여러 화면에서 같이 쓰는 스타일

// 고를 수 있는 칩·알약 버튼·타일은 선택되면 "연한 청록 배경 + 청록 테두리"로 바뀐다.
// 글자는 읽기 쉽게 ink를 그대로 쓴다(청록 글자는 연한 배경 위에서 대비가 부족함).
export function choiceClass(selected: boolean) {
  return selected
    ? 'border border-tide bg-tide/10 font-semibold text-ink'
    : 'border border-ink/10 bg-white text-ink/70 hover:border-ink/25'
}

// 흰 카드: 덜 둥근 모서리 + 얇은 테두리
export const cardClass = 'rounded-xl border border-ink/10 bg-white p-5 md:p-6'

// 글자·날짜·숫자 입력 칸
export const inputClass =
  'w-full rounded-lg border border-ink/15 bg-white px-3.5 py-2.5 outline-none focus:border-tide focus:ring-2 focus:ring-tide/20 disabled:bg-mist disabled:text-ink/50'

// 화면 내용 폭 (헤더 메뉴와 본문이 같은 폭을 써야 왼쪽·오른쪽 끝이 맞는다)
// - pageWidth: 휴대폰 max-w-xl, 넓은 화면(md, 768px~) 5xl. 입력 화면(등록·정보·여러 개 등록)
// - wideWidth: 대시보드. 노트북(xl, 1280px~) 6xl, 큰 모니터(2xl, 1536px~) 90rem까지 넓혀 카드를 3·4열로 놓는다
export const pageWidth = 'max-w-xl md:max-w-5xl'
export const wideWidth = 'max-w-xl md:max-w-5xl xl:max-w-6xl 2xl:max-w-[90rem]'
