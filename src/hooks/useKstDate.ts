'use client'

import { useEffect, useState } from 'react'
import { toKstIsoDate } from '@/lib/date'

/** 지도를 계속 열어 두거나 절전에서 돌아와도 한국 날짜에 맞춰 상대 날짜 필터를 갱신한다. */
export function useKstDate(): string {
  const [today, setToday] = useState(() => toKstIsoDate(new Date()))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      clearTimeout(timer)
      const now = new Date()
      const iso = toKstIsoDate(now)
      setToday(iso)
      const nextMidnight = Date.parse(`${iso}T00:00:00+09:00`) + 86_400_000
      timer = setTimeout(refresh, Math.max(1, nextMidnight - now.getTime()))
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return today
}
