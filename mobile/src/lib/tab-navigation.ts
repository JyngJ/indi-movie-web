import { pathForTab, type TabName } from '@/lib/navigation-policy';

/**
 * 탭 사이 이동 요청 — 웹뷰(탭 또는 공용 웹뷰)가 다른 탭의 경로를 열려고 할 때,
 * 대상 탭이 그 주소로 이동하도록 전달한다. 대상 탭이 아직 안 열렸으면 처음 열 때 가져간다.
 */
type Listener = (url: string) => void;

const pending = new Map<TabName, string>();
const listeners = new Map<TabName, Set<Listener>>();

function requestTabUrl(tab: TabName, url: string) {
  const subs = listeners.get(tab);
  if (subs && subs.size > 0) {
    subs.forEach((fn) => fn(url));
  } else {
    pending.set(tab, url);
  }
}

/** 대상 탭이 처음 열릴 때 쌓여 있던 주소를 가져간다 */
export function takePendingTabUrl(tab: TabName): string | undefined {
  const url = pending.get(tab);
  pending.delete(tab);
  return url;
}

export function subscribeTabUrl(tab: TabName, fn: Listener): () => void {
  const subs = listeners.get(tab) ?? new Set<Listener>();
  subs.add(fn);
  listeners.set(tab, subs);
  return () => {
    subs.delete(fn);
  };
}

/** 탭의 앱 라우트 */
export function hrefForTab(tab: TabName) {
  return tab === 'index' ? '/' : (`/${tab}` as const);
}

/** 대상 탭에 주소를 넘긴다. 탭 루트 그대로면 그 탭의 상태(지도 위치 등)를 유지하도록 아무것도 하지 않는다 */
export function handOffTabUrl(tab: TabName, url: string) {
  const target = new URL(url);
  if (`${target.pathname}${target.search}` !== pathForTab(tab)) requestTabUrl(tab, url);
}
