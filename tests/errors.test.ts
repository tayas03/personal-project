// 오류 문구 시험 (src/utils/errors.ts): 화면에 원본 오류가 나오지 않는지
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { friendlyError } from '../src/utils/errors.ts'

console.error = () => {} // 시험 중에는 콘솔 기록을 숨긴다

const cases: [string, unknown, string][] = [
  [
    '제약 조건 위반 → 규칙 안내',
    { message: 'new row for relation "products" violates check constraint "products_name_length"' },
    '저장하지 못했어요. 물건 이름은 1~50자로 넣어 주세요.',
  ],
  [
    '데이터베이스 함수의 한국어 문구 → 그대로',
    { message: '초대 코드를 너무 많이 틀렸어요. 1시간 뒤 다시 시도해 주세요' },
    '저장하지 못했어요. 초대 코드를 너무 많이 틀렸어요. 1시간 뒤 다시 시도해 주세요.',
  ],
  ['권한 없음', { message: 'permission denied for table households' }, '저장하지 못했어요. 이 작업을 할 권한이 없어요.'],
  ['인터넷 끊김', new TypeError('Failed to fetch'), '저장하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'],
  ['모르는 오류 → 일반 문구', { message: 'relation "public.x" does not exist' }, '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'],
  ['오류 값이 없음', null, '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'],
]

for (const [name, error, expected] of cases) {
  test(name, () => {
    const text = friendlyError('저장하지 못했어요.', error)
    assert.equal(text, expected)
    assert.doesNotMatch(text, /relation|constraint|permission|TypeError|fetch/i, '원본 오류 단어가 화면 문구에 있으면 안 돼요')
  })
}
