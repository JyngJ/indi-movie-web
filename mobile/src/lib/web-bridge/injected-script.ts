import { TAB_ROUTES, type TabName } from '@/lib/navigation-policy';

/**
 * 웹 문서가 그려지기 전에 주입하는 스크립트.
 *
 * 1. 웹 자체 탭 바를 숨긴다 — 앱은 네이티브 탭 바를 쓴다.
 *    웹은 하단 요소 여백을 --nav-mobile-height(+ safe-area) 하나로 계산하므로(웹 레포 src/styles/tokens.css)
 *    이 값을 네이티브 탭 바 높이로 덮는다. iOS 26 탭 바는 콘텐츠 위에 떠 있어서 0으로 두면 바텀 시트가 가려진다.
 * 2. navigator.geolocation / permissions.query('geolocation')을 네이티브 위치로 연결한다.
 *    WKWebView 기본 구현은 앱 권한과 별개로 사이트 권한을 한 번 더 묻고, 그 팝업에 퓨니코드 주소가 보인다.
 * 3. 다른 탭이 맡는 경로로 가는 링크 클릭을 가로채 네이티브 탭 전환으로 넘긴다.
 *    Next.js 클라이언트 라우팅(pushState)은 onShouldStartLoadWithRequest에 안 잡혀서 클릭 단계에서 잡는다.
 *
 * 웹 마크업에 의존하는 부분(1, 3의 선택자)은 웹이 앱 감지 분기를 갖게 되면 웹 쪽으로 옮긴다.
 */
/** iOS 탭 바 높이(홈 인디케이터 제외). 홈 인디케이터 몫은 웹이 env(safe-area-inset-bottom)으로 더한다 */
const NATIVE_TAB_BAR_HEIGHT = 49;

export function buildInjectedScript(tab: TabName): string {
  const config = JSON.stringify({ tab, routes: TAB_ROUTES });
  return `(function () {
  if (window.__ymBridge) return;
  var CONFIG = ${config};
  function post(msg) { window.ReactNativeWebView.postMessage(JSON.stringify(msg)); }

  // 1. 웹 탭 바 숨기기
  var style = document.createElement('style');
  style.textContent = 'nav[aria-label="주요 메뉴"]{display:none!important}:root{--nav-mobile-height:${NATIVE_TAB_BAR_HEIGHT}px!important}';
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
  function ownerTab(path) {
    for (var i = 0; i < CONFIG.routes.length; i++) {
      var r = CONFIG.routes[i];
      if (path === r.path || (r.prefix && path.indexOf(r.path + '/') === 0)) return r.tab;
    }
    return null;
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.target === '_blank') return;
    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;
    var owner = ownerTab(url.pathname);
    if (!owner || owner === CONFIG.tab) return;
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
        var owner = ownerTab(next.pathname);
        if (owner && owner !== CONFIG.tab) post({ type: 'switch-tab', url: next.href, back: true });
      } catch (err) {}
    }
    return result;
  };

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
