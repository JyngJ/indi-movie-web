'use client'

import { useEffect, useRef, useState } from 'react'

interface ToastProps {
  message: string
  /** 1회성 표시 — 증가시키면 뜨고 duration 후 자동으로 사라짐. persistent 모드(visible)와 동시 사용 불가 */
  trigger?: number
  /** 지속 표시 모드 — true인 동안 계속 보임, 자동으로 사라지지 않음 (trigger보다 우선) */
  visible?: boolean
  duration?: number
}

export function Toast({ message, trigger = 0, visible, duration = 1600 }: ToastProps) {
  const [show, setShow] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (visible !== undefined) {
      setShow(visible)
      return
    }
    if (trigger === 0) return
    setShow(true)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setShow(false), duration)
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [trigger, duration, visible])

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        bottom: 100,
        left: '50%',
        transform: `translateX(-50%) translateY(${show ? 0 : 12}px) scale(${show ? 1 : 0.94})`,
        opacity: show ? 1 : 0,
        filter: show ? 'blur(0px)' : 'blur(4px)',
        transition: show
          ? 'opacity 0.24s ease, transform 0.3s cubic-bezier(0.22,1.2,0.36,1), filter 0.24s ease'
          : 'opacity 0.16s ease, transform 0.16s ease, filter 0.16s ease',
        pointerEvents: 'none',
        zIndex: 9999,
        background: 'var(--color-neutral-900)',
        color: 'var(--color-neutral-100)',
        fontSize: 14,
        fontWeight: 600,
        padding: '12px 16px',
        borderRadius: 12,
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
        /* 두 줄까지 접힌다 — 좁은 화면에서 한 줄로 버티면 문장이 화면 밖으로 나간다.
           (지역 안내처럼 40자쯤 되는 문장이 들어온다) */
        boxSizing: 'border-box',
        width: 'max-content',
        maxWidth: 'min(520px, calc(100vw - 32px))',
        textAlign: 'center',
        lineHeight: 1.4,
        wordBreak: 'keep-all',
        letterSpacing: '-0.01em',
      }}
    >
      {message}
    </div>
  )
}
