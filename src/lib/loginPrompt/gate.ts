import { storageAdapter } from '@/lib/adapters/storage'

/**
 * 재방문 로그인 권유 — 비로그인 재방문자에게 "관심 영화 소식을 보내 드릴까요?"를 한 번 묻는다.
 *
 * 2026-12: 재방문 설문을 2회차에서 4회차로 미루고(설문 gate.ts), 그 자리를 이 권유에 쓴다.
 * 가입이 60일 69명(하루 1명 남짓)인데, 로그인하면 기존 이메일 구독 팝업(EmailNotificationPrompt)이
 * 이어서 뜨므로 이 권유가 "관심 영화 저장 → 이메일 소식"으로 들어가는 문이 된다.
 *
 * 노출 규칙(decideLoginPrompt):
 * - 2회차 이상 방문. 이미 2회차를 지난 기존 방문자도 아직 본 적 없으면 다음 방문에 한 번 본다.
 * - 기기마다 평생 한 번. "닫기"도 "로그인"도 다시 묻지 않는다.
 * - 설문 차례인 방문(4·8·15회차)은 건너뛴다 — 한 방문에 두 창을 띄우지 않는다. 다음 방문에 뜬다.
 */
export const LOGIN_PROMPT_MIN_VISITS = 2

const SHOWN_KEY = 'movie:login-prompt-shown:v1'

export function decideLoginPrompt(input: {
  visits: number
  alreadyShown: boolean
  surveyDue: boolean
}): boolean {
  if (input.alreadyShown) return false
  if (input.visits < LOGIN_PROMPT_MIN_VISITS) return false
  if (input.surveyDue) return false
  return true
}

export async function wasLoginPromptShown(): Promise<boolean> {
  return Boolean(await storageAdapter.getItem(SHOWN_KEY))
}

/** 띄운 순간 기록한다 — 닫든 로그인하든 다시 묻지 않는다 */
export async function markLoginPromptShown(visits: number): Promise<void> {
  await storageAdapter.setItem(SHOWN_KEY, String(visits))
}
