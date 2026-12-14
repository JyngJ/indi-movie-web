import { buildRobots, DAUM_WEBMASTER_TOOL_LINE, serializeRobotsTxt } from '@/lib/seo/robots'

/*
 * /robots.txt — 규칙은 src/lib/seo/robots.ts. 예전 app/robots.ts와 같은 1시간 주기.
 * 텍스트 응답으로 바꾼 이유(다음 웹마스터도구 인증 줄)도 거기 적어 두었다.
 */
export const revalidate = 3600

export async function GET() {
  const body = serializeRobotsTxt(await buildRobots(), [DAUM_WEBMASTER_TOOL_LINE])
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
