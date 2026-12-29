import { TAB_ROUTES, TAB_TO_SWITCH_JS, stayPathsFor, type WebViewHost } from '../navigation-policy.ts';
import { KEEP_ZOOM_LOCKED_JS } from './viewport.ts';

/**
 * 웹 문서가 그려지기 전에 주입하는 스크립트.
 *
 * 1. 웹 자체 탭 바를 숨긴다 — 앱은 네이티브 탭 바를 쓴다.
 *    웹은 하단 요소 여백을 --nav-mobile-height(+ safe-area) 하나로 계산하므로(루트 src/styles/tokens.css)
 *    이 값을 네이티브 탭 바 높이로 덮는다. iOS 26 탭 바는 콘텐츠 위에 떠 있어서 0으로 두면 바텀 시트가 가려진다.
 *    공용 웹뷰에는 탭 바가 없으므로 0이고, 앱이 헤더를 그리므로 웹의 헤더와 뒤로가기도 숨긴다.
 * 2. navigator.geolocation / permissions.query('geolocation')을 네이티브 위치로 연결한다.
 *    WKWebView 기본 구현은 앱 권한과 별개로 사이트 권한을 한 번 더 묻고, 그 팝업에 퓨니코드 주소가 보인다.
 * 3. 다른 탭이 맡는 경로로 가는 링크 클릭을 가로채 네이티브 탭 전환으로 넘긴다.
 *    Next.js 클라이언트 라우팅(pushState)은 onShouldStartLoadWithRequest에 안 잡혀서 클릭 단계에서 잡는다.
 * 4. 화면 확대를 막는다 (viewport.ts).
 *
 * 웹 마크업에 의존하는 부분(1, 3의 선택자)은 웹이 앱 감지 분기를 갖게 되면 웹 쪽으로 옮긴다.
 */
/** iOS 탭 바 높이(홈 인디케이터 제외). 홈 인디케이터 몫은 웹이 env(safe-area-inset-bottom)으로 더한다 */
const NATIVE_TAB_BAR_HEIGHT = 49;

/**
 * 공용 웹뷰에서 숨기는 웹 헤더. 화면마다 마크업이 달라 따로 적는다(경로는 루트 src/ 기준).
 * 웹의 뒤로가기는 상영작 홈이나 웹 MY로 보내서, 남겨 두면 앱 헤더와 다른 곳으로 간다.
 */
const HIDE_WEB_HEADERS = [
  // 관심 목록·버그 리포트·출처 표기 — components/map/SettingsPanel.tsx의 SettingsHeader
  'div:has(> button[aria-label="뒤로가기"] + .display-h2){display:none!important}',
  // 이용약관·개인정보 처리방침 — components/legal/LegalDocument.tsx의 돌아가기와 제목
  'main > button:first-child:has(+ h1.display-h1){display:none!important}',
  'main > button:first-child + h1.display-h1{display:none!important}',
  // 자주 묻는 질문 — app/(tabs)/faq/FaqClient.tsx의 헤더
  'header:has(> h1.display-h1){display:none!important}',
  // 영화·극장·감독 상세 — components/navigation/DetailTopBar.tsx의 왼쪽(뒤로가기·경로)만.
  // 바는 남긴다: 오른쪽에 지역 필터가 있고, 상세의 고정 머리 줄이 이 바 높이(52px)만큼 비켜 붙는다
  'div:has(> button[aria-label="뒤로가기"] + a){visibility:hidden!important}',
];

// 선택자마다 규칙을 나눈다 — 쉼표로 묶으면 하나만 해석되지 않아도 전부 무시된다
function buildStyle(host: WebViewHost): string {
  const inWebScreen = host === 'web';
  return [
    'nav[aria-label="주요 메뉴"]{display:none!important}',
    `:root{--nav-mobile-height:${inWebScreen ? 0 : NATIVE_TAB_BAR_HEIGHT}px!important}`,
    ...(inWebScreen ? HIDE_WEB_HEADERS : []),
  ].join('');
}

export function buildInjectedScript(host: WebViewHost, siteHost: string): string {
  const config = JSON.stringify({
    host,
    siteHost,
    routes: TAB_ROUTES,
    stayPaths: stayPathsFor(host),
    style: buildStyle(host),
  });
  return `(function () {
  var CONFIG = ${config};
  // 외부 페이지(카카오 로그인 등)에는 아무것도 깔지 않는다 — 앱도 그 페이지의 메시지는 받지 않는다
  if (location.host !== CONFIG.siteHost) return;
  if (window.__ymBridge) return;
  function post(msg) { window.ReactNativeWebView.postMessage(JSON.stringify(msg)); }

  // 1. 웹 탭 바(공용 웹뷰는 웹 헤더까지) 숨기기
  var style = document.createElement('style');
  style.textContent = CONFIG.style;
  (document.head || document.documentElement).appendChild(style);

  // 2. 위치 — 네이티브로 연결
  var seq = 0;
  var pending = {};
  function makeError(code, message) {
    return { code: code, message: message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
  }
  function call(type, extra, onOk, onErr, keep) {
    var id = String(++seq);
    pending[id] = { ok: onOk, err: onErr, keep: !!keep };
    var msg = { type: type, id: id };
    for (var k in extra) msg[k] = extra[k];
    post(msg);
    return id;
  }
  var geo = {
    getCurrentPosition: function (ok, err, opts) {
      call('geo:get', { highAccuracy: !!(opts && opts.enableHighAccuracy), timeout: opts && opts.timeout }, ok, err);
    },
    watchPosition: function (ok, err, opts) {
      return Number(call('geo:watch', { highAccuracy: !!(opts && opts.enableHighAccuracy) }, ok, err, true));
    },
    clearWatch: function (id) {
      delete pending[String(id)];
      post({ type: 'geo:clear', id: String(id) });
    }
  };
  try { Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true }); } catch (e) {}

  if (navigator.permissions && navigator.permissions.query) {
    var origQuery = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = function (desc) {
      if (!desc || desc.name !== 'geolocation') return origQuery(desc);
      return new Promise(function (resolve) {
        call('geo:permission', {}, function (state) { resolve({ state: state, onchange: null }); }, function () { resolve({ state: 'prompt', onchange: null }); });
      });
    };
  }

  // 3. 다른 탭 경로로 가는 링크 → 네이티브 탭 전환
  ${TAB_TO_SWITCH_JS}
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.target === '_blank') return;
    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;
    if (!tabToSwitch(CONFIG.routes, CONFIG.stayPaths, CONFIG.host, url.pathname)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    post({ type: 'switch-tab', url: url.href, back: false });
  }, true);

  // 3-1. 코드로 하는 이동(router.push('/map?theater=…'))은 클릭에 안 잡힌다.
  //      pushState를 막으면 Next 라우터 상태가 어긋나므로 이동은 그대로 두고,
  //      앱이 탭을 전환한 뒤 이 웹뷰를 한 칸 뒤로 돌린다(back: true).
  var origPush = history.pushState;
  history.pushState = function (state, title, href) {
    var result = origPush.apply(this, arguments);
    if (href != null) {
      try {
        var next = new URL(String(href), location.href);
        if (tabToSwitch(CONFIG.routes, CONFIG.stayPaths, CONFIG.host, next.pathname)) post({ type: 'switch-tab', url: next.href, back: true });
      } catch (err) {}
    }
    return result;
  };

  // 4. 확대 막기
  ${KEEP_ZOOM_LOCKED_JS}

  window.__ymBridge = {
    resolve: function (id, value) {
      var p = pending[id]; if (!p) return;
      if (!p.keep) delete pending[id];
      p.ok && p.ok(value);
    },
    reject: function (id, code, message) {
      var p = pending[id]; if (!p) return;
      delete pending[id];
      p.err && p.err(makeError(code, message));
    }
  };
})();
true;`;
}
