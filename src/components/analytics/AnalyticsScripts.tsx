'use client'

import { usePathname } from 'next/navigation'
import Script from 'next/script'

const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
// Meta Pixel (Dataset) — env override 가능, 기본값은 발급된 데이터셋 ID
const metaPixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '1180526664237073'

export function AnalyticsScripts() {
  const pathname = usePathname()
  /* Vercel Web Analytics는 2026-12에 뺐다. 방문 집계는 PostHog(instrumentation-client.ts)가 맡고,
     Vercel 쪽 스크립트·비콘 요청이 한 주 약 1만 건씩 CDN 요청 한도를 먹었다(Hobby 전환 준비). */
  // 인증·해지 토큰을 분석 서비스로 전송하지 않는다.
  if (pathname?.startsWith('/email/')) return null
  return (
    <>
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
