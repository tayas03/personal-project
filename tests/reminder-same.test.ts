// 알림 함수(supabase/functions/send-reminders/index.ts)의 계산이 웹사이트(restock.ts)와 같은지 시험
// 알림 함수는 Deno에서 돌아서 그대로 불러올 수 없다. 그래서 파일에서 계산 부분(DAY_MS ~ getSchedule)만
// 잘라 TypeScript를 JavaScript로 바꿔 실행하고, restock.test.ts의 시험 표를 똑같이 넣어 결과를 비교한다.
// 한쪽만 고치면 이 시험이 실패한다.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { getSchedule } from '../src/utils/restock.ts'
import { CASES } from './cases.ts'

type EdgeSchedule = { nextDay: number; remindDay: number; ranOut: boolean } | null
type Edge = {
  getSchedule: (product: unknown) => EdgeSchedule
  toDay: (date: string) => number
  fromDay: (day: number) => string
}

function loadEdgeCalc(): Edge {
  const source = readFileSync(new URL('../supabase/functions/send-reminders/index.ts', import.meta.url), 'utf8')
  const start = source.indexOf('const DAY_MS')
  const end = source.indexOf('function escapeHtml')
  assert.ok(start >= 0 && end > start, '알림 함수에서 계산 부분을 찾지 못했어요 (DAY_MS ~ escapeHtml)')
  const js = ts.transpileModule(source.slice(start, end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText
  return new Function(`${js}\nreturn { getSchedule, toDay, fromDay }`)() as Edge
}

const edge = loadEdgeCalc()

for (const c of CASES) {
  test(`알림 함수와 같음: ${c.name}`, () => {
    const web = getSchedule(c.product, c.today)
    const fn = edge.getSchedule(c.product)
    assert.ok(web && fn)
    assert.deepEqual(
      {
        next: edge.fromDay(fn.nextDay),
        remind: edge.fromDay(fn.remindDay),
        isDue: edge.toDay(c.today) >= fn.remindDay,
        ranOut: fn.ranOut,
      },
      { next: web.nextPurchaseDate, remind: web.remindDate, isDue: web.isDue, ranOut: web.ranOut }
    )
  })
}
