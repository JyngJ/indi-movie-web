/**
 * 웹뷰에 주입하는 확대 막기.
 *
 * react-native-webview의 확대 설정은 Android 전용이라 iOS는 웹의 viewport 값으로 막는다.
 * maximum-scale은 입력창을 눌렀을 때의 자동 확대까지 막는다. 지도(Leaflet)는 손가락 움직임을 직접 받아 확대하므로 그대로 된다.
 * 웹이 앱 분기(PR-W1)를 갖게 되면 웹 쪽으로 옮긴다.
 */

/** viewport 값에 확대 막기를 더한다. 나머지 값(viewport-fit 등)은 그대로 두고, 이미 막혀 있으면 같은 문자열을 돌려준다 */
export const LOCK_ZOOM_JS = `function lockZoom(content) {
    var kept = content.split(',').map(function (part) { return part.trim(); }).filter(function (part) {
      return part && !/^(maximum-scale|user-scalable)\\s*=/i.test(part);
    });
    return kept.concat('maximum-scale=1', 'user-scalable=no').join(', ');
  }`;

/**
 * 주입 시점에는 head도 meta도 아직 없고, 페이지를 옮기면 Next.js가 meta를 원래 값으로 다시 그릴 수 있다.
 * 그래서 한 번 고치고 끝내지 않고 head를 지켜보다가 바뀔 때마다 다시 막는다.
 */
export const KEEP_ZOOM_LOCKED_JS = `(function () {
    ${LOCK_ZOOM_JS}
    var watchedHead = null;
    function apply() {
      if (document.head && document.head !== watchedHead) {
        watchedHead = document.head;
        observer.observe(watchedHead, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
      }
      document.querySelectorAll('meta[name="viewport"]').forEach(function (meta) {
        var current = meta.getAttribute('content') || '';
        var locked = lockZoom(current);
        // 값이 같을 때 다시 쓰면 이 감시가 스스로를 끝없이 부른다
        if (locked !== current) meta.setAttribute('content', locked);
      });
    }
    var observer = new MutationObserver(apply);
    observer.observe(document.documentElement, { childList: true });
    apply();
  })();`;
