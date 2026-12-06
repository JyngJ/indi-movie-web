import { build } from 'esbuild'
import { chromium } from 'playwright-chromium'
import { expect, it } from 'vitest'
import { readFileSync, mkdirSync } from 'node:fs'

it.skipIf(process.env.RUN_BROWSER_TESTS !== '1')('필터 결과 안내는 최신 조회를 기다리고 복구 가능한 칩만 경고한다', async () => {
  const bundle = await build({
    stdin: { contents: `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{useFilterFeedback}from'./src/hooks/useFilterFeedback';import{useKstDate}from'./src/hooks/useKstDate';import{FilterBar}from'./src/components/domain/FilterBar';import{Toast}from'./src/components/primitives/Toast';
      function Probe(){const day=useKstDate();const[s,set]=useState({signature:'initial',ready:true,failed:false,message:'처음'});const[empty,setEmpty]=useState([]);const toast=useFilterFeedback(s);window.update=(next)=>set(x=>({...x,...next}));window.empty=setEmpty;return <><time>{day}</time><output data-trigger={toast.trigger}>{toast.message}</output><Toast {...toast} duration={60000}/><FilterBar holdRegionHint movieFilter={{id:'movie',title:'테스트 영화'}} directorFilter={{name:'테스트 감독'}} emptyFilters={empty}/></>};createRoot(document.getElementById('root')).render(<Probe/>);`, resolveDir: process.cwd(), loader: 'tsx' },
    plugins: [{ name: 'isolate-services', setup(builder) {
      builder.onResolve({ filter: /AuthProvider$|useCurrentLocationRegion$/ }, args => ({ path: args.path, namespace: 'fixture' }))
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const useAuth=()=>({status:"anonymous"});export const useCurrentLocationRegion=()=>null;' }))
    } }],
    jsx: 'automatic', bundle: true, write: false,
    loader: { '.css': 'empty', '.module.css': 'empty' }, platform: 'browser', format: 'iife', tsconfig: 'tsconfig.json',
    define: { 'process.env': '{}', 'process.env.NODE_ENV': '"production"' },
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.route('https://fixture.test/**', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }))
    await page.clock.install({ time: new Date('2026-12-31T14:59:59Z') })
    await page.goto('https://fixture.test/')
    await page.addStyleTag({ content: readFileSync('src/styles/tokens.css', 'utf8') + '\n' + (readFileSync('src/app/globals.css', 'utf8').match(/\.filter-chip \{[\s\S]*?\}/)?.[0] ?? '') + 'body{font-family:system-ui;margin:0}' })
    page.on('pageerror', error => console.error('fixture error', error.message))
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    await page.locator('output[data-trigger="0"]').waitFor({ state: 'attached' })
    expect(await page.locator('time').textContent()).toBe('2026-12-31')
    await page.clock.runFor(1100)
    await page.getByText('2027-01-01', { exact: true }).waitFor()
    await page.clock.setSystemTime(new Date('2027-01-02T00:00:00Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.getByText('2027-01-02', { exact: true }).waitFor()
    await page.evaluate(`window.update({signature:'genre-1',ready:false,message:'빈 결과'})`)
    await page.waitForTimeout(50)
    expect(await page.locator('output').getAttribute('data-trigger')).toBe('0')
    // 로딩 중 연속 변경은 마지막 조합의 완료 결과만 안내한다.
    await page.evaluate(`window.update({signature:'genre-2',ready:false})`)
    await page.evaluate(`window.update({ready:true,message:'필터를 적용해 극장 2곳·상영 5회를 표시했어요'})`)
    await page.locator('output[data-trigger="1"]').waitFor()
    expect(await page.locator('[role="status"]').textContent()).toBe('필터를 적용해 극장 2곳·상영 5회를 표시했어요')
    // 백그라운드 새로고침은 같은 필터의 토스트를 반복하지 않는다.
    await page.evaluate(`window.update({ready:false})`)
    await page.evaluate(`window.update({ready:true,message:'갱신 결과'})`)
    await page.waitForTimeout(50)
    expect(await page.locator('output').getAttribute('data-trigger')).toBe('1')
    await page.evaluate(`window.update({signature:'failed',failed:true})`)
    await page.locator('output[data-trigger="2"]').waitFor()
    expect(await page.locator('output').textContent()).toContain('불러오지 못했어요')
    // 기존 칩에 색뿐 아니라 아이콘과 복구 설명을 붙인다.
    await page.evaluate(`window.empty(['movie'])`)
    await page.locator('[data-rc="filter-chip-movie"][data-empty-result="true"]').waitFor()
    expect(await page.locator('[data-rc="filter-chip-movie"]').getAttribute('aria-label')).toContain('해제하면 상영을 볼 수 있어요')
    expect(await page.locator('[data-rc="filter-chip-director"]').getAttribute('data-empty-result')).toBeNull()
    await expect.poll(() => page.locator('[data-rc="filter-chip-movie"]').evaluate((element) => getComputedStyle(element).borderTopColor)).toBe('rgb(189, 78, 76)')
    if (process.env.FILTER_FEEDBACK_SCREENSHOT_DIR) {
      mkdirSync(process.env.FILTER_FEEDBACK_SCREENSHOT_DIR, { recursive: true })
      await page.evaluate(`window.update({signature:'empty',failed:false,message:'조건에 맞는 극장·상영 회차가 없어요. 필터를 바꿔 보세요'})`)
      await page.locator('output[data-trigger="3"]').waitFor()
      await page.clock.runFor(400)
      await page.addStyleTag({ content: 'time,output{display:none}' })
      await page.screenshot({ path: process.env.FILTER_FEEDBACK_SCREENSHOT_DIR + '/filter-empty-mobile.png' })
    }
    // OS별 글꼴 너비와 무관하게 최대폭에 닿는 문구로 패딩 포함 실제 너비를 검사한다.
    const longMessage = '조건에 맞는 극장·상영 회차가 없어요. 지역과 상영 일정을 바꿔 보세요. '.repeat(3)
    await page.evaluate(`window.update({signature:'long-result',failed:false,message:${JSON.stringify(longMessage)}})`)
    const toast = page.locator('[role="status"][aria-live="polite"]')
    await expect.poll(() => toast.textContent()).toBe(longMessage)
    expect(await toast.evaluate((element) => (element as HTMLElement).offsetWidth)).toBe(358)
    // 입장 애니메이션의 확대·축소가 아니라 최종 배치를 검사한다.
    await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()))
    const toastBox = await toast.boundingBox()
    expect(toastBox!.x).toBeCloseTo(16, 0)
    expect(toastBox!.x + toastBox!.width).toBeCloseTo(374, 0)
    await page.evaluate(`window.empty([])`)
    await page.locator('[data-rc="filter-chip-movie"]:not([data-empty-result])').waitFor()
  } finally { await browser.close() }
}, 20000)
