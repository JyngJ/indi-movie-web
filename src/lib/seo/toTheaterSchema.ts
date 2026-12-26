import type { Theater } from '@/types/api'
import { safeUrl } from './safeUrl'

/** 극장 JSON-LD의 @id — 극장 상세 주소 + #theater */
export function theaterSchemaId(theaterId: string, baseUrl: string): string {
  return `${theaterPageUrl(theaterId, baseUrl)}#theater`
}

export function theaterPageUrl(theaterId: string, baseUrl: string): string {
  return `${baseUrl}/films/theater/${theaterId}`
}

export function toTheaterSchema(theater: Theater, baseUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'MovieTheater',
    name: theater.name,
    address: {
      '@type': 'PostalAddress',
      streetAddress: theater.address,
      addressLocality: theater.city,
      addressCountry: 'KR',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: theater.lat,
      longitude: theater.lng,
    },
    ...(theater.phone && { telephone: theater.phone }),
    ...(safeUrl(theater.website) && { url: safeUrl(theater.website) }),
    /* 이 극장을 가리키는 고유 id — 영화 상세의 ScreeningEvent location이 같은 id를 써서 한 극장으로 묶인다.
       예전엔 자기 페이지 주소를 sameAs에 넣었는데, sameAs는 "같은 대상의 다른 곳(공식 사이트·SNS)"이라
       자기 자신을 가리키면 뜻이 없다(2026-12 점검). /theater/:id는 영구 리다이렉트라 최종 URL로 쓴다. */
    '@id': theaterSchemaId(theater.id, baseUrl),
  }
}
