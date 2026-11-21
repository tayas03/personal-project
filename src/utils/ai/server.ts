// AI 기능 서버 공통 (Next.js API에서만 쓴다. next/headers를 써서 브라우저 코드에서는 불러올 수 없다)
// - 로그인 확인 → 하루 횟수 세기(use_ai_quota) → OpenRouter 호출 → JSON 꺼내기
// - 키는 환경변수 OPENROUTER_API_KEY(서버 전용, NEXT_PUBLIC_ 아님). 모델은 OPENROUTER_MODEL
// - 보낸 글자와 AI 답은 저장하지 않는다

import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

export type AiKind = 'read' | 'guess' | 'summary' | 'record'

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
const DEFAULT_MODEL = 'anthropic/claude-haiku-5.5'
const TIMEOUT_MS = 25_000

// 화면에 보여 줄 문구를 가진 오류 (status는 HTTP 응답 코드)
export class AiError extends Error {
  constructor(
    message: string,
    public status = 500
  ) {
    super(message)
  }
}

export const aiConfigured = () => Boolean(process.env.OPENROUTER_API_KEY)

// 쿠키의 로그인 정보로 Supabase에 접속 (RLS가 그대로 적용됨)
async function supabaseForRequest() {
  const cookieStore = await cookies()
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // 응답을 이미 보내기 시작했으면 쿠키를 못 바꾼다 (다음 요청에서 다시 갱신됨)
        }
      },
    },
  })
}

// 로그인 확인 + 하루 횟수 하나 쓰기. 남은 횟수를 돌려준다
export async function startAiRequest(kind: AiKind): Promise<{ supabase: SupabaseClient; remaining: number }> {
  if (!aiConfigured()) throw new AiError('AI 기능이 아직 준비되지 않았어요.', 503)
  const supabase = await supabaseForRequest()
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) throw new AiError('로그인이 끝났어요. 다시 로그인해 주세요.', 401)
  const { data, error } = await supabase.rpc('use_ai_quota', { kind })
  if (error) {
    // 데이터베이스 함수가 만든 한국어 문구(횟수 초과)면 그대로, 아니면 일반 문구
    const korean = /[가-힣]/.test(error.message) && !/[A-Za-z]{3,}/.test(error.message)
    console.error('[AI] 횟수 확인 실패', error)
    throw new AiError(korean ? error.message : 'AI 사용 횟수를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.', korean ? 429 : 500)
  }
  return { supabase, remaining: data as number }
}

// OpenRouter 호출: system + user 글자 → 답 글자
export async function askModel(system: string, user: string, maxTokens: number, label = 'ai'): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'X-Title': 'RefillMe',
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || DEFAULT_MODEL,
        max_tokens: maxTokens, // 생각(reasoning)도 이 안에 들어간다
        reasoning: { effort: 'low' }, // 짧은 추출·추천이라 생각은 짧게 (비용·시간 절약)
        usage: { include: true }, // 실제 비용(달러)을 답에 함께 받아 서버 로그에 남긴다
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    })
    if (!res.ok) {
      // 원본 응답은 서버 로그에만 (키는 응답에 들어 있지 않다)
      console.error('[AI] OpenRouter 오류', res.status, (await res.text()).slice(0, 500))
      if (res.status === 402) throw new AiError('AI 사용 한도를 다 썼어요. 운영자에게 알려 주세요.', 503)
      if (res.status === 429) throw new AiError('AI 요청이 많아요. 잠시 뒤 다시 시도해 주세요.', 503)
      throw new AiError('AI가 답하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 502)
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: unknown } }[]
      usage?: { cost?: unknown; prompt_tokens?: unknown; completion_tokens?: unknown }
    }
    // 실제 비용 기록 (Vercel Logs에서 "[AI] 비용"으로 찾는다). 데이터베이스의 누적 한도는 넉넉한 예상값으로 따로 센다
    console.log('[AI] 비용', label, json.usage?.cost ?? '모름', '달러', json.usage?.prompt_tokens ?? '-', '/', json.usage?.completion_tokens ?? '-', '토큰')
    const content = json.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) throw new AiError('AI가 빈 답을 보냈어요. 다시 시도해 주세요.', 502)
    return content
  } catch (e) {
    if (e instanceof AiError) throw e
    console.error('[AI] 호출 실패', e)
    const aborted = e instanceof Error && e.name === 'AbortError'
    throw new AiError(aborted ? 'AI 답이 너무 늦어요. 다시 시도해 주세요.' : 'AI에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 502)
  } finally {
    clearTimeout(timer)
  }
}

// 답 글자에서 JSON 객체 하나 꺼내기 (```json 감싸기나 앞뒤 설명이 붙어도)
export function extractJson(text: string): unknown {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new AiError('AI 답을 이해하지 못했어요. 다시 시도해 주세요.', 502)
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new AiError('AI 답을 이해하지 못했어요. 다시 시도해 주세요.', 502)
  }
}

// API 응답 만들기
export function aiErrorResponse(e: unknown) {
  if (e instanceof AiError) return Response.json({ error: e.message }, { status: e.status })
  console.error('[AI] 예상하지 못한 오류', e)
  return Response.json({ error: '잠시 뒤 다시 시도해 주세요.' }, { status: 500 })
}

// 요청 본문 읽기 (너무 크면 거절)
export async function readBody(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const raw = await request.text()
  if (raw.length > maxBytes) throw new AiError('보낸 내용이 너무 길어요. 조금 줄여서 다시 시도해 주세요.', 413)
  try {
    const value = JSON.parse(raw)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
  } catch {}
  throw new AiError('요청 형식이 올바르지 않아요.', 400)
}
