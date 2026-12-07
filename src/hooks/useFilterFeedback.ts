'use client'

import { useEffect, useRef, useState } from 'react'

/** 필터 조합이 바뀌었을 때만, 최신 조회가 끝난 결과를 기존 Toast로 전달한다. */
export function useFilterFeedback({ signature, ready, failed, message }: {
  signature: string
  ready: boolean
  failed: boolean
  message: string
}) {
  const previous = useRef(signature)
  const pending = useRef(false)
  const [toast, setToast] = useState({ message: '', trigger: 0 })
  useEffect(() => {
    if (previous.current !== signature) {
      previous.current = signature
      pending.current = true
    }
    if (!pending.current || !ready) return
    pending.current = false
    setToast((current) => ({
      message: failed ? '상영 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요' : message,
      trigger: current.trigger + 1,
    }))
  }, [signature, ready, failed, message])
  return toast
}
