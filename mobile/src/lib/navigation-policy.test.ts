/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';

import {
  OWNER_TAB_JS,
  TAB_ROUTES,
  decideNavigation,
  isSiteUrl,
  tabForPath,
  type TabName,
} from './navigation-policy.ts';

const SITE = 'https://www.xn--hq1bv8o5phw2d7wt.com';

const injectedOwnerTab = vm.runInNewContext(`(${OWNER_TAB_JS})`) as (
  routes: typeof TAB_ROUTES,
  path: string,
) => TabName | null;

const TAB_CASES: [path: string, tab: TabName | null][] = [
  ['/map', 'map'],
  ['/', 'index'],
  ['/feed', 'feed'],
  ['/my/favorites', 'my'],
  ['/movie/123', null],
  ['/mypage', null],
  ['/map/extra', null],
];

test('탭 경로 판정 — 상영작은 루트만, 소식·MY는 하위 경로까지 (앱·주입 스크립트 같은 답)', () => {
  for (const [path, tab] of TAB_CASES) {
    assert.equal(tabForPath(path), tab, `tabForPath ${path}`);
    assert.equal(injectedOwnerTab(TAB_ROUTES, path), tab, `ownerTab ${path}`);
  }
});

test('우리 사이트 판정 — 브리지 메시지는 사이트 페이지에서 온 것만 받는다', () => {
  assert.equal(isSiteUrl(`${SITE}/map?theater=7`, SITE), true);
  assert.equal(isSiteUrl('https://kauth.kakao.com/oauth/authorize', SITE), false);
  assert.equal(isSiteUrl('about:blank', SITE), false);
  assert.equal(isSiteUrl('not a url', SITE), false);
});

test('상세 화면은 지금 탭에서 연다', () => {
  assert.deepEqual(decideNavigation(`${SITE}/movie/123`, SITE, 'map'), { kind: 'stay' });
  assert.deepEqual(decideNavigation(`${SITE}/festival/biff`, SITE, 'index'), { kind: 'stay' });
});

test('다른 탭 경로는 탭 전환 — 쿼리를 유지한다', () => {
  assert.deepEqual(decideNavigation(`${SITE}/map?theater=7`, SITE, 'index'), {
    kind: 'switchTab',
    tab: 'map',
    url: `${SITE}/map?theater=7`,
  });
  assert.deepEqual(decideNavigation(`${SITE}/my/favorites`, SITE, 'map'), {
    kind: 'switchTab',
    tab: 'my',
    url: `${SITE}/my/favorites`,
  });
});

test('자기 탭 경로는 그대로 둔다 (첫 로드·탭 안 이동)', () => {
  assert.deepEqual(decideNavigation(`${SITE}/map`, SITE, 'map'), { kind: 'stay' });
  assert.deepEqual(decideNavigation(`${SITE}/`, SITE, 'index'), { kind: 'stay' });
});

test('카카오 로그인 도메인은 웹뷰 안에서, 나머지 외부 주소는 인앱 브라우저로', () => {
  assert.deepEqual(decideNavigation('https://kauth.kakao.com/oauth/authorize?x=1', SITE, 'my'), { kind: 'stay' });
  assert.deepEqual(decideNavigation('https://www.dtryx.com/booking/1', SITE, 'index'), {
    kind: 'browser',
    url: 'https://www.dtryx.com/booking/1',
  });
});

test('http(s)가 아닌 주소와 잘못된 주소는 웹뷰에 맡긴다', () => {
  assert.deepEqual(decideNavigation('about:blank', SITE, 'map'), { kind: 'stay' });
  assert.deepEqual(decideNavigation('tel:0212345678', SITE, 'map'), { kind: 'stay' });
  assert.deepEqual(decideNavigation('not a url', SITE, 'map'), { kind: 'stay' });
});
