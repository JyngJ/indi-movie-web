'use client'

import Link from 'next/link'
import { isFilmsPath } from '@/lib/navigation/filmsPath'

import { useProgressRouter } from '@/hooks/useProgressRouter'
import type { ReactNode } from 'react'
import { IconButton, Icon } from '@/components/primitives'
import { getPrevPathname } from '@/components/navigation/GlobalNav'

const IcoChevronLeft = () => (
  <Icon name="chevron-left" size={22} />
)

interface DetailTopBarProps {
  /** breadcrumb 카테고리 라벨 (예: '영화') */
  crumbLabel: string
  /** 카테고리 클릭 시 이동 경로 (예: '/films') */
  crumbHref: string
  /** 현재 항목명 (영화 제목·극장명·감독명) */
  title: string
  /** 우측 위젯 (지역 칩 등) */
  trailing?: ReactNode
  isDesktop: boolean
  /** 뒤로가기 커스텀 — 지도 흐름(/movie)처럼 crumbHref 규칙이 안 맞는 라우트용 */
  onBack?: () => void
}

/** 상세 화면 공통 상단 바 — 뒤로가기 + [카테고리 > 현재명] breadcrumb + 우측 위젯.
 *  DetailShell(본문 1000 컬럼) 안에서 sticky — 화면별 자체 NavBar 대신 이걸 쓸 것. */
export function DetailTopBar({ crumbLabel, crumbHref, title, trailing, isDesktop, onBack }: DetailTopBarProps) {
  const router = useProgressRouter()
  return (
    <div style={{ position: 'sticky', top: 0, zIndex: 50, paddingTop: 'env(safe-area-inset-top)', backgroundColor: 'var(--color-surface-bg)', borderBottom: '1px solid var(--color-border)' }}>
      <div style={{ height: 52, display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: isDesktop ? 4 : 0, paddingRight: 12, gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
          <IconButton
            variant="ghost"
            size={44}
            onClick={() => {
              if (onBack) { onBack(); return }
              // 직전이 상영작 흐름(/films*)이면 히스토리 back, 아니면(지도 등 다른 탭 경유)
              // 상영작 탭으로 — "직전 페이지"가 아니라 "이 흐름의 이전"으로 가는 규칙
              const prev = getPrevPathname()
              if (prev && (crumbHref === '/films' ? isFilmsPath(prev) : prev.startsWith(crumbHref))) router.back()
              else router.push(crumbHref)
            }}
            aria-label="뒤로가기"
          >
            <IcoChevronLeft />
          </IconButton>
          {/* 상위 경로는 진짜 링크다(2026-12) — 버튼이면 검색엔진이 따라갈 수 없다.
              '/films'는 '/'로 영구 리다이렉트되니 링크는 도착지로 바로 건다(next.config.ts). */}
          <Link
            href={crumbHref === '/films' ? '/' : crumbHref}
            prefetch={false}
            style={{ color: 'var(--color-text-caption)', fontSize: 'var(--text-meta)', minHeight: 'auto', padding: 0, flexShrink: 0, textDecoration: 'none' }}
          >
            {crumbLabel}
          </Link>
          <span style={{ color: 'var(--color-text-caption)', fontSize: 'var(--text-meta)', flexShrink: 0 }}>&gt;</span>
          <span style={{ fontSize: 'var(--text-meta)', fontWeight: 600, color: 'var(--color-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {title}
          </span>
        </div>
        {trailing && <div style={{ flexShrink: 0 }}>{trailing}</div>}
      </div>
    </div>
  )
}
