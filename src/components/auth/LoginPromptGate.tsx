'use client'

// ================================
// LoginPromptGate — 비로그인 재방문자에게 로그인을 한 번 권한다
// 노출 조건은 decideLoginPrompt(src/lib/loginPrompt/gate.ts). 진입 15초 뒤, 다른 창이 없을 때 띄운다.
// 띄우는 그릇은 전역 LoginSheet — 닫힘·로그인 계측은 시트가 source를 보고 남긴다.
// ================================

import { useEffect } from 'react'
import { useAuth } from './AuthProvider'
import { useUIStore } from '@/store/uiStore'
import { trackEvent } from '@/lib/analytics/client'
import { EMAIL_SCHEDULE_LABEL } from '@/lib/emailNotifications/domain'
import { isSurveyDue, recordVisit } from '@/lib/survey/gate'
import { decideLoginPrompt, markLoginPromptShown, wasLoginPromptShown } from '@/lib/loginPrompt/gate'

const DELAY_MS = 15000
const POLL_MS = 1000
/** 로그인·알림 설정 화면에서는 권하지 않는다 */
const SKIP_PATH = /^\/(email|admin|my|auth|login)/

export const LOGIN_PROMPT_SOURCE = 'revisit_prompt'

const EMAIL_ENABLED = process.env.NEXT_PUBLIC_EMAIL_NOTIFICATIONS_ENABLED === 'true'

export function LoginPromptGate() {
  const { status } = useAuth()

  useEffect(() => {
    if (status !== 'signed-out') return
    let cancelled = false
    let delay: ReturnType<typeof setTimeout> | undefined
    let poll: ReturnType<typeof setInterval> | undefined

    void (async () => {
      const visits = await recordVisit()
      const show = decideLoginPrompt({
        visits,
        alreadyShown: await wasLoginPromptShown(),
        surveyDue: await isSurveyDue(visits),
      })
      if (cancelled || !show) return

      delay = setTimeout(() => {
        // 설문·위치 권한·다른 시트와 겹치지 않도록 화면이 빌 때까지 기다린다
        poll = setInterval(() => {
          if (cancelled) return
          if (document.visibilityState !== 'visible' || SKIP_PATH.test(window.location.pathname)) return
          if (document.querySelector('[data-overlay-root], dialog[open]')) return
          clearInterval(poll)
          void markLoginPromptShown(visits)
          useUIStore.getState().openLoginSheet({
            title: '관심 영화의 새 상영 소식을 보내 드릴까요?',
            description: EMAIL_ENABLED
              ? `로그인하고 관심 영화를 저장하면 새 상영 소식을 ${EMAIL_SCHEDULE_LABEL}에 이메일로 보내 드려요`
              : '로그인하면 관심 영화를 저장하고 새 상영 소식을 모아 볼 수 있어요',
            source: LOGIN_PROMPT_SOURCE,
          })
          trackEvent('login prompt shown', { source: LOGIN_PROMPT_SOURCE, visits })
        }, POLL_MS)
      }, DELAY_MS)
    })()

    return () => {
      cancelled = true
      if (delay) clearTimeout(delay)
      if (poll) clearInterval(poll)
    }
  }, [status])

  return null
}
