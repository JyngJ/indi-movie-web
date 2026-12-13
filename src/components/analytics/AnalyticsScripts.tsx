'use client'

import { useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import Script from 'next/script'
import { Analytics } from '@vercel/analytics/next'
import { isLikelyCrawler } from '@/lib/http/crawlerUserAgent'

const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
// Meta Pixel (Dataset) — env override 가능, 기본값은 발급된 데이터셋 ID
const metaPixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '1180526664237073'

const subscribeNothing = () => () => {}
/* 브라우저 UA는 바뀌지 않으므로 구독할 것이 없다. 서버 렌더에선 false — 하이드레이션 뒤에만 켠다. */
const readIsHumanBrowser = () => !navigator.webdriver && !isLikelyCrawler(navigator.userAgent)
const readOnServer = () => false

export function AnalyticsScripts() {
  const pathname = usePathname()
  /* 렌더링 봇에는 Vercel Web Analytics를 붙이지 않는다. 봇 비콘은 Vercel이 202로 받고 집계에서
     버리지만 요청은 CDN 한도에 잡힌다(2026-12 한 주 약 5,500건, lib/http/crawlerUserAgent.ts). */
  const isHumanBrowser = useSyncExternalStore(subscribeNothing, readIsHumanBrowser, readOnServer)
  // 인증·해지 토큰을 분석 서비스로 전송하지 않는다.
  if (pathname?.startsWith('/email/')) return null
  return (
    <>
      {isHumanBrowser && <Analytics />}
      {gaId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
            strategy="afterInteractive"
          />
          <Script id="google-analytics" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${gaId}', { send_page_view: true });
            `}
          </Script>
        </>
      )}
      {metaPixelId && (
        <>
          <Script id="meta-pixel" strategy="afterInteractive">
            {`
              !function(f,b,e,v,n,t,s)
              {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
              n.callMethod.apply(n,arguments):n.queue.push(arguments)};
              if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
              n.queue=[];t=b.createElement(e);t.async=!0;
              t.src=v;s=b.getElementsByTagName(e)[0];
              s.parentNode.insertBefore(t,s)}(window, document,'script',
              'https://connect.facebook.net/en_US/fbevents.js');
              fbq('init', '${metaPixelId}');
              fbq('track', 'PageView');
            `}
          </Script>
          <noscript>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              height="1"
              width="1"
              style={{ display: 'none' }}
              src={`https://www.facebook.com/tr?id=${metaPixelId}&ev=PageView&noscript=1`}
              alt="Meta Pixel"
            />
          </noscript>
        </>
      )}
    </>
  )
}
