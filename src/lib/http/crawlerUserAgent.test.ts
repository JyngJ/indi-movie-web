import { describe, expect, it } from 'vitest'
import { isLikelyCrawler, shouldSkipOgCard } from './crawlerUserAgent'

const HUMAN_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const HUMAN_CUBOT = 'Mozilla/5.0 (Linux; Android 12; CUBOT KINGKONG 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
const META_WEBINDEXER = 'meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)'
const KAKAO = 'facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/'
const FACEBOOK = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
const TWITTER = 'Twitterbot/1.0'
const DISCORD = 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'
const GOOGLEBOT = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.69 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const NAVER = 'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)'
const SEMRUSH = 'Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)'
const AHREFS = 'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)'

describe('shouldSkipOgCard', () => {
  it('미리보기와 무관한 색인·SEO 봇은 카드를 그리지 않는다', () => {
    expect(shouldSkipOgCard(META_WEBINDEXER)).toBe(true)
    expect(shouldSkipOgCard(SEMRUSH)).toBe(true)
    expect(shouldSkipOgCard(AHREFS)).toBe(true)
    for (const ua of [
      'Mozilla/5.0 (compatible; SiteAuditBot/0.97; +http://www.semrush.com/bot.html)',
      'rogerbot/1.2 (https://moz.com/help/guides/moz-procedures/what-is-rogerbot, rogerbot-crawler+aardwolf@moz.com)',
      'serpstatbot/2.1 (advanced backlink tracking bot; https://serpstatbot.com/; abuse@serpstatbot.com)',
      'Mozilla/5.0 (compatible; MegaIndex.ru/2.0; +http://megaindex.com/crawler)',
    ]) {
      expect(shouldSkipOgCard(ua)).toBe(true)
    }
  })

  it('링크 미리보기 봇과 검색엔진에는 카드를 그려 준다', () => {
    for (const ua of [KAKAO, FACEBOOK, TWITTER, DISCORD, GOOGLEBOT, NAVER]) {
      expect(shouldSkipOgCard(ua)).toBe(false)
    }
  })

  it('사람과 빈 UA는 막지 않는다', () => {
    expect(shouldSkipOgCard(HUMAN_IPHONE)).toBe(false)
    expect(shouldSkipOgCard('')).toBe(false)
    expect(shouldSkipOgCard(null)).toBe(false)
    expect(shouldSkipOgCard(undefined)).toBe(false)
  })
})

describe('isLikelyCrawler', () => {
  it('자바스크립트를 실행하는 크롤러를 가린다', () => {
    for (const ua of [META_WEBINDEXER, GOOGLEBOT, NAVER, SEMRUSH, AHREFS, 'Mozilla/5.0 HeadlessChrome/120.0']) {
      expect(isLikelyCrawler(ua)).toBe(true)
    }
  })

  it('사람 브라우저는 크롤러로 보지 않는다 — bot이 들어간 제조사명 포함', () => {
    expect(isLikelyCrawler(HUMAN_IPHONE)).toBe(false)
    expect(isLikelyCrawler(HUMAN_CUBOT)).toBe(false)
    expect(isLikelyCrawler(undefined)).toBe(false)
  })
})
