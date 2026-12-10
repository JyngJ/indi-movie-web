/** 웹뷰 → 앱 메시지. injected-script.ts의 post() 호출과 짝을 이룬다 */
export type BridgeMessage =
  | { type: 'geo:get'; id: string; highAccuracy: boolean; timeout?: number }
  | { type: 'geo:watch'; id: string; highAccuracy: boolean }
  | { type: 'geo:clear'; id: string }
  | { type: 'geo:permission'; id: string }
  /** back: 웹이 이미 이 웹뷰에서 이동해 버린 경우(코드 이동) — 전환 후 이 웹뷰를 한 칸 뒤로 */
  | { type: 'switch-tab'; url: string; back: boolean };

export function parseBridgeMessage(data: string): BridgeMessage | null {
  try {
    const msg = JSON.parse(data) as { type?: unknown };
    return typeof msg?.type === 'string' ? (msg as BridgeMessage) : null;
  } catch {
    return null;
  }
}

/** 앱 → 웹뷰 응답 스크립트. 값은 JSON으로 직렬화해서 주입 문자열이 깨지지 않게 한다 */
export function resolveScript(id: string, value: unknown): string {
  return `window.__ymBridge && window.__ymBridge.resolve(${JSON.stringify(id)}, ${JSON.stringify(value)}); true;`;
}

export function rejectScript(id: string, code: 1 | 2 | 3, message: string): string {
  return `window.__ymBridge && window.__ymBridge.reject(${JSON.stringify(id)}, ${code}, ${JSON.stringify(message)}); true;`;
}
