/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';

import type { WebViewHost } from '../navigation-policy.ts';
import { buildInjectedScript } from './injected-script.ts';

const HOST = 'www.xn--hq1bv8o5phw2d7wt.com';

/** 스크립트를 가짜 문서에서 돌리고, 넣은 스타일과 앱으로 보낸 메시지를 돌려준다 */
function run(host: WebViewHost, locationHost = HOST) {
  const styles: { textContent: string }[] = [];
  const messages: unknown[] = [];
  const history = { pushState: () => {} } as { pushState: (state: unknown, title: string, url: string) => void };
  const window: Record<string, unknown> = {
    ReactNativeWebView: { postMessage: (data: string) => messages.push(JSON.parse(data)) },
  };
  vm.runInNewContext(buildInjectedScript(host, HOST), {
    window,
    history,
    navigator: {},
    URL,
    location: { host: locationHost, href: `https://${locationHost}/terms`, origin: `https://${locationHost}` },
    MutationObserver: class {
      observe() {}
    },
    document: {
      head: { appendChild: (style: { textContent: string }) => styles.push(style) },
      documentElement: {},
      createElement: () => ({ textContent: '' }),
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
  });
  return { css: styles.map((s) => s.textContent).join(''), messages, push: (url: string) => history.pushState(null, '', url) };
}

test('탭 웹뷰는 네이티브 탭 바 높이를 비우고 웹 헤더를 남긴다', () => {
  const { css } = run('index');
  assert.match(css, /--nav-mobile-height:49px/);
  assert.doesNotMatch(css, /뒤로가기/);
});

test('공용 웹뷰는 탭 바 여백이 없고 웹 헤더와 뒤로가기를 숨긴다', () => {
  const { css } = run('web');
  assert.match(css, /--nav-mobile-height:0px/);
  assert.match(css, /뒤로가기/);
});

test('공용 웹뷰의 코드 이동 — 관심 목록과 상세는 두고 탭 경로만 앱에 알린다', () => {
  const { push, messages } = run('web');
  push('/my/favorites');
  push('/movie/123');
  assert.deepEqual(messages, []);
  push('/map?theater=7');
  assert.deepEqual(messages, [{ type: 'switch-tab', url: `https://${HOST}/map?theater=7`, back: true }]);
});

test('외부 페이지에는 아무것도 깔지 않는다', () => {
  assert.equal(run('web', 'kauth.kakao.com').css, '');
});
