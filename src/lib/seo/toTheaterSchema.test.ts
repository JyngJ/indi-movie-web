import { describe, expect, it } from 'vitest'
import { theaterSchemaId, toTheaterSchema } from './toTheaterSchema'
import type { Theater } from '@/types/api'

describe('toTheaterSchema', () => {
  const theater = {
    id: 't1', name: '아트나인', address: '서울 동작구 동작대로 89', city: '서울',
    lat: 37.48, lng: 126.98, website: 'https://linktr.ee/artnine',
  } as unknown as Theater

  it('자기 페이지를 sameAs에 넣지 않고 @id로 쓴다 — 영화 상세 ScreeningEvent와 같은 id', () => {
    const schema = toTheaterSchema(theater, 'https://example.com') as Record<string, unknown>
    expect(schema.sameAs).toBeUndefined()
    expect(schema['@id']).toBe('https://example.com/films/theater/t1#theater')
    expect(schema['@id']).toBe(theaterSchemaId('t1', 'https://example.com'))
    expect(schema.url).toBe('https://linktr.ee/artnine')
  })
})
