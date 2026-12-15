'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from '@/components/primitives'
import { useIsDesktopLayout } from '@/hooks/useIsDesktopLayout'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import { useUIStore } from '@/store/uiStore'
import { useAuth } from './AuthProvider'
import { LoginPanel } from './LoginPanel'
import { Icon } from '@/components/primitives'
import { trackEvent } from '@/lib/analytics/client'

/**
 * 전역 로그인 시트 (IA 42). 어디서든 useUIStore().openLoginSheet({ title, description, returnTo })로 연다.
 * 모바일: 하단 시트, 데스크톱: 중앙 카드. 로그인되면 자동으로 닫힌다.
 * app/providers.tsx에 한 번 마운트 — 포털이라 지도·상영작·상세 어디서든 뜬다.
 */
export function LoginSheet() {
  const state = useUIStore((s) => s.loginSheet)
  const closeSheet = useUIStore((s) => s.closeLoginSheet)
  const source = state?.source
  // 스스로 띄운 권유(source)를 로그인 없이 닫으면 계측한다 — 스크림·ESC·X 모두 여기로 온다
  const close = useCallback(() => {
    if (source) trackEvent('login prompt dismissed', { source })
    closeSheet()
  }, [source, closeSheet])
  const { status } = useAuth()
  const isDesktop = useIsDesktopLayout()

  const open = state !== null
  const [mounted, setMounted] = useState(false)
  const [visible, setVisible] = useState(false)

  useLockBodyScroll(open)

  // 열리면 시트 안으로 초점을 옮기고, 닫히면 열기 전 자리로 돌려준다 (BottomSheet a11y 규칙)
  const dialogRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!visible) return
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => { previous?.focus?.() }
  }, [visible])

  // 개발 편의: 콘솔에서 window.__openLoginSheet({ description }) 로 시트 확인 (프로덕션 번들엔 없음)
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    const w = window as unknown as { __openLoginSheet?: (o?: Partial<NonNullable<typeof state>>) => void }
    w.__openLoginSheet = (o) => useUIStore.getState().openLoginSheet(o)
    return () => { delete w.__openLoginSheet }
  }, [])

  useEffect(() => {
    if (!open) {
      setVisible(false)
      const t = setTimeout(() => setMounted(false), 260)
      return () => clearTimeout(t)
    }
    setMounted(true)
    const raf = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(raf)
  }, [open])

  // 이미 로그인됐거나 로그인이 완료되면 시트는 의미 없음
  useEffect(() => {
    if (open && status === 'signed-in') closeSheet()
  }, [open, status, closeSheet])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  if (!mounted || typeof document === 'undefined') return null

  return createPortal(
    <div
      onClick={close}
      data-overlay-root=""
      style={{
        position: 'fixed', inset: 0, zIndex: 9100,   /* 위치권한 모달(9000) 위 */
        display: 'flex',
        alignItems: isDesktop ? 'center' : 'flex-end',
        justifyContent: 'center',
        background: visible ? 'var(--color-scrim)' : 'transparent',
        transition: 'background 280ms ease',
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="로그인"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          background: 'var(--color-surface-card)',
          borderRadius: isDesktop ? 'var(--radius-popover)' : 'var(--radius-sheet) var(--radius-sheet) 0 0',
          width: isDesktop ? 440 : '100%',   // 내용 376(=440-32×2) — display-h2 한 줄 제목(약 368px)이 들어가는 폭
          maxHeight: 'calc(100dvh - 24px)',
          overflowY: 'auto',
          boxShadow: 'var(--shadow-sheet)',
          transform: visible ? 'translateY(0)' : isDesktop ? 'scale(0.96) translateY(12px)' : 'translateY(100%)',
          opacity: visible ? 1 : 0,
          transition: 'transform 280ms cubic-bezier(0.32,0.72,0,1), opacity 200ms ease',
          outline: 'none',
          // 인증 폼 거터: 시트는 --gutter-sheet(24), 넓은 화면 카드는 --gutter-form-wide(32)
          padding: isDesktop ? 'var(--gutter-form-wide)' : 'var(--gutter-sheet)',
          paddingBottom: isDesktop ? 'var(--gutter-form-wide)' : 'max(var(--gutter-sheet), env(safe-area-inset-bottom))',
        }}
      >
        <div style={{ display: 'flex', justifyContent: isDesktop ? 'flex-end' : 'center', alignItems: 'center', minHeight: 24, marginBottom: 8 }}>
          {isDesktop
            ? <IconButton variant="ghost" size={32} aria-label="닫기" onClick={close}><Icon name="x" size={18} strokeWidth={1.75} /></IconButton>
            : <div style={{ width: 'var(--comp-sheet-handle-width)', height: 'var(--comp-sheet-handle-height)', borderRadius: 'var(--comp-sheet-handle-radius)', background: 'var(--color-border)' }} />}
        </div>
        <LoginPanel
          title={state?.title}
          description={state?.description}
          returnTo={state?.returnTo}
          source={source}
          // 데스크톱은 우상단 X가 같은 일을 하므로 모바일 시트에만 둔다
          onDismiss={source && !isDesktop ? close : undefined}
        />
      </div>
    </div>,
    document.body,
  )
}
