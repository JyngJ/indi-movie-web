import { describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import {
  MAX_POSTER_DOWNLOAD_BYTES,
  MAX_RAW_POSTER_BYTES,
  loadPosterDataUri,
  posterBytesToDataUri,
  resizeWithSharp,
  sniffOgRasterType,
} from './posterImage'

const BOX = { width: 340, height: 510 }
const KMDB = 'https://file.koreafilm.or.kr/thm/02/99/19/04/tn_TEST.jpg'

const noResize = async () => null

async function solidImage(format: 'jpeg' | 'png' | 'webp', width: number, height: number) {
  const img = sharp({ create: { width, height, channels: 3, background: '#335577' } })
  return new Uint8Array(await img.toFormat(format).toBuffer())
}

function decodeDataUri(uri: string) {
  const [head, b64] = uri.split(',')
  return { type: head.slice('data:'.length, head.indexOf(';')), bytes: Buffer.from(b64, 'base64') }
}

function fakeFetch(body: Uint8Array | string, init: { status?: number; headers?: Record<string, string> } = {}) {
  return vi.fn(async () => new Response(body as BodyInit, { status: init.status ?? 200, headers: init.headers }))
}

describe('sniffOgRasterType', () => {
  it('satori가 읽는 형식만 알아본다', async () => {
    expect(sniffOgRasterType(await solidImage('jpeg', 4, 4))).toBe('image/jpeg')
    expect(sniffOgRasterType(await solidImage('png', 4, 4))).toBe('image/png')
    expect(sniffOgRasterType(new TextEncoder().encode('GIF89a'))).toBe('image/gif')
  })

  it('WebP·HTML 에러 페이지·빈 바이트는 거른다 — satori의 "Unsupported image type"', async () => {
    expect(sniffOgRasterType(await solidImage('webp', 4, 4))).toBeNull()
    expect(sniffOgRasterType(new TextEncoder().encode('<!DOCTYPE html><html>404</html>'))).toBeNull()
    expect(sniffOgRasterType(new Uint8Array())).toBeNull()
  })
})

describe('posterBytesToDataUri', () => {
  it('큰 원본은 카드 크기 JPEG로 줄인다 — SVG 10MB 한도를 넘기지 않게', async () => {
    const big = await solidImage('png', 3000, 4500)
    const uri = await posterBytesToDataUri(big, BOX)
    expect(uri).not.toBeNull()
    const { type, bytes } = decodeDataUri(uri!)
    expect(type).toBe('image/jpeg')
    const meta = await sharp(bytes).metadata()
    expect([meta.width, meta.height]).toEqual([BOX.width, BOX.height])
  })

  it('WebP도 JPEG로 다시 구워 satori가 읽게 한다', async () => {
    const uri = await posterBytesToDataUri(await solidImage('webp', 400, 600), BOX)
    expect(uri?.startsWith('data:image/jpeg;base64,')).toBe(true)
  })

  it('이미지가 아닌 바이트는 null — 카드는 포스터 없이 그려진다', async () => {
    expect(await posterBytesToDataUri(new TextEncoder().encode('<html>blocked</html>'), BOX)).toBeNull()
  })

  it('줄일 수 없을 때(sharp 없음)는 형식·크기를 확인한 원본만 쓴다', async () => {
    const small = await solidImage('jpeg', 100, 150)
    expect(await posterBytesToDataUri(small, BOX, noResize)).toMatch(/^data:image\/jpeg;base64,/)
    expect(await posterBytesToDataUri(await solidImage('webp', 100, 150), BOX, noResize)).toBeNull()

    const oversized = new Uint8Array(MAX_RAW_POSTER_BYTES + 1)
    oversized.set([0xff, 0xd8, 0xff])
    expect(await posterBytesToDataUri(oversized, BOX, noResize)).toBeNull()
  })
})

describe('resizeWithSharp', () => {
  it('읽을 수 없는 바이트는 null', async () => {
    expect(await resizeWithSharp(new TextEncoder().encode('not an image'), BOX)).toBeNull()
  })
})

describe('loadPosterDataUri', () => {
  it('허용 호스트가 아니면 받지도 않는다', async () => {
    const f = fakeFetch(await solidImage('jpeg', 10, 10))
    expect(await loadPosterDataUri('https://image.cine21.com/poster.jpg', BOX, { fetch: f })).toBeNull()
    expect(await loadPosterDataUri(null, BOX, { fetch: f })).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })

  it('http KMDb 주소는 https로 받는다', async () => {
    const f = fakeFetch(await solidImage('jpeg', 10, 10))
    await loadPosterDataUri('http://file.koreafilm.or.kr/thm/a.jpg', BOX, { fetch: f })
    expect(f).toHaveBeenCalledWith('https://file.koreafilm.or.kr/thm/a.jpg', expect.anything())
  })

  it('정상 응답이 아니면 null', async () => {
    expect(await loadPosterDataUri(KMDB, BOX, { fetch: fakeFetch('Not Found', { status: 404 }) })).toBeNull()
  })

  it('200이어도 이미지가 아니면 null', async () => {
    const f = fakeFetch('<html>error</html>', { headers: { 'content-type': 'image/jpeg' } })
    expect(await loadPosterDataUri(KMDB, BOX, { fetch: f })).toBeNull()
  })

  it('선언된 크기가 한도를 넘으면 받지 않는다', async () => {
    const f = fakeFetch(await solidImage('jpeg', 10, 10), {
      headers: { 'content-length': String(MAX_POSTER_DOWNLOAD_BYTES + 1) },
    })
    expect(await loadPosterDataUri(KMDB, BOX, { fetch: f })).toBeNull()
  })

  it('네트워크 오류는 null', async () => {
    const f = vi.fn(async () => { throw new Error('timeout') })
    expect(await loadPosterDataUri(KMDB, BOX, { fetch: f as unknown as typeof fetch })).toBeNull()
  })

  it('정상 포스터는 카드 크기 JPEG data URI', async () => {
    const f = fakeFetch(await solidImage('jpeg', 1000, 1500))
    const uri = await loadPosterDataUri(KMDB, BOX, { fetch: f })
    expect(uri?.startsWith('data:image/jpeg;base64,')).toBe(true)
  })
})
