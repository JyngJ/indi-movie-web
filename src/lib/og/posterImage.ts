import { licensedImageUrl } from '@/lib/media/imageUrl'

/* OG 카드에 얹는 포스터를 미리 받아 작은 JPEG data URI로 만든다.
 *
 * 2026-12 /api/og 런타임 오류 두 묶음이 모두 포스터에서 났다.
 * 1) "Can't load image …: Unsupported image type: unknown" (2026-09~12, 영화 3편)
 *    영화 카드가 DB의 poster_url을 satori에 그대로 넘겼다. satori는 받은 바이트 머리로
 *    형식을 가리는데, JPEG·PNG·GIF·SVG가 아니면 카드 전체를 버린다(WebP·AVIF·에러 페이지).
 * 2) "failed to pipe response" ← "Input buffer has corrupt header: … XML parse error …
 *    Buffer size limit exceeded" (2026-12-10~12, 6건)
 *    satori는 이미지를 base64로 SVG에 박는다. Next 16의 next/og는 sharp가 있으면 그 SVG를
 *    sharp(libvips·librsvg)로 PNG로 굽는데, librsvg는 10MB가 넘는 SVG를 거절한다.
 *    포스터 원본이 수 MB면 SVG가 그 한도를 넘는다.
 *
 * 그래서 포스터는 카드에 그려질 크기로 줄여 JPEG로 다시 굽고, 줄일 수 없으면 형식·크기를
 * 확인한 경우에만 원본을 쓴다. 어느 쪽도 안 되면 null — 카드는 포스터 자리만 비우고 그려진다.
 */

/** satori가 읽는 래스터 형식 */
export type OgRasterType = 'image/jpeg' | 'image/png' | 'image/gif'

/** 이보다 큰 응답은 받지 않는다 — 포스터가 이럴 리 없고, 받는 것만으로 메모리를 쓴다 */
export const MAX_POSTER_DOWNLOAD_BYTES = 15 * 1024 * 1024
/** 줄이지 못할 때 원본을 그대로 넣어도 되는 크기. base64로 4/3배가 돼 SVG에 들어간다 */
export const MAX_RAW_POSTER_BYTES = 1024 * 1024

const FETCH_TIMEOUT_MS = 3000
const JPEG_QUALITY = 82
/** 포스터 자리 색(neutral/200) — 투명 PNG를 JPEG로 구울 때 바탕 */
const FLATTEN_BACKGROUND = '#EAE5E1'

export type PosterBox = { width: number; height: number }
export type PosterResize = (bytes: Uint8Array, box: PosterBox) => Promise<Uint8Array | null>

/** 바이트 머리로 satori가 읽는 형식인지 가린다. 아니면 null (WebP·AVIF·HTML 에러 페이지 등) */
export function sniffOgRasterType(bytes: Uint8Array): OgRasterType | null {
  const starts = (sig: number[]) => bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b)
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (starts([0x47, 0x49, 0x46, 0x38])) return 'image/gif'
  return null
}

const toDataUri = (type: string, bytes: Uint8Array) => `data:${type};base64,${Buffer.from(bytes).toString('base64')}`

type SharpFactory = typeof import('sharp')
let sharpModule: Promise<SharpFactory | null> | null = null

/* sharp는 next의 선택 의존성으로 함께 깔린다(next/og도 같은 방식으로 불러 쓴다).
   못 불러오면 null — 그때는 원본 확인 경로로 내려간다. */
function loadSharp() {
  sharpModule ??= import('sharp').then((m) => (m.default ?? m) as unknown as SharpFactory).catch(() => null)
  return sharpModule
}

/** 카드에 그려질 크기(object-fit: cover)로 잘라 JPEG로 다시 굽는다. sharp가 없거나 못 읽으면 null */
export const resizeWithSharp: PosterResize = async (bytes, box) => {
  const sharp = await loadSharp()
  if (!sharp) return null
  try {
    const out = await sharp(bytes, { failOn: 'none' })
      .rotate()
      .resize({ width: box.width, height: box.height, fit: 'cover' })
      .flatten({ background: FLATTEN_BACKGROUND })
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer()
    return new Uint8Array(out)
  } catch {
    return null
  }
}

/** 받은 포스터 바이트를 satori에 넣을 data URI로. 쓸 수 없으면 null */
export async function posterBytesToDataUri(
  bytes: Uint8Array,
  box: PosterBox,
  resize: PosterResize = resizeWithSharp,
): Promise<string | null> {
  const resized = await resize(bytes, box)
  if (resized) return toDataUri('image/jpeg', resized)

  const type = sniffOgRasterType(bytes)
  if (!type || bytes.length > MAX_RAW_POSTER_BYTES) return null
  return toDataUri(type, bytes)
}

/**
 * 포스터 URL → 카드용 data URI. 허용 호스트(이용허락 근거가 있는 곳)의 이미지만 받는다 —
 * 언론사 포스터(image.cine21.com 등)는 광고 붙는 서비스 밖으로 내보낼 근거가 없다.
 * 실패하면 null이고 카드는 포스터 없이 그려진다. 한 장 실패로 카드 전체가 깨지지 않는다.
 */
export async function loadPosterDataUri(
  url: string | null | undefined,
  box: PosterBox,
  deps: { fetch?: typeof fetch; resize?: PosterResize } = {},
): Promise<string | null> {
  const src = licensedImageUrl(url)
  if (!src) return null
  const doFetch = deps.fetch ?? fetch
  try {
    const res = await doFetch(src, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) return null
    const declared = Number(res.headers.get('content-length') ?? 0)
    if (declared > MAX_POSTER_DOWNLOAD_BYTES) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length === 0 || bytes.length > MAX_POSTER_DOWNLOAD_BYTES) return null
    return await posterBytesToDataUri(bytes, box, deps.resize)
  } catch {
    return null
  }
}
