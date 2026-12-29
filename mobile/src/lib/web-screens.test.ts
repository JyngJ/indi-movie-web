/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { WEB_SCREENS, findWebScreen, webScreenTitle } from './web-screens.ts';

const SITE = 'https://www.xn--hq1bv8o5phw2d7wt.com';

test('표에 있는 화면 이름만 연다 — 주소·중복 파라미터·빈 값은 받지 않는다', () => {
  for (const screen of WEB_SCREENS) assert.equal(findWebScreen(screen.key), screen);
  for (const page of [undefined, '', 'https://example.com', '//example.com', '/terms', 'constructor', ['terms', 'faq']]) {
    assert.equal(findWebScreen(page), null, String(page));
  }
});

test('앱 헤더 제목 — 지금 주소에 맞추고, 표에 없는 상세는 비워 둔다', () => {
  for (const screen of WEB_SCREENS) assert.equal(webScreenTitle(`${SITE}${screen.path}`), screen.title);
  assert.equal(webScreenTitle(`${SITE}/more?page=report&category=${encodeURIComponent('데이터 수정')}`), '버그 리포트');
  assert.equal(webScreenTitle(`${SITE}/more`), '');
  assert.equal(webScreenTitle(`${SITE}/movie/123`), '');
  assert.equal(webScreenTitle('about:blank'), '');
  assert.equal(webScreenTitle(''), '');
});
