/**
 * 오프라인 안내가 떠 있는 화면들의 다시 시도 함수.
 * 연결이 돌아왔을 때 탭마다 버튼을 누르지 않게, 한 곳에서 누르면 실패한 화면을 모두 다시 불러온다.
 * 정상으로 열린 화면은 등록되지 않으므로 지도 위치나 스크롤을 잃지 않는다.
 */
type Retry = () => void;

const failed = new Set<Retry>();

/** 안내가 떠 있는 동안 등록한다. 돌려준 함수로 해제한다 */
export function registerRetry(retry: Retry): () => void {
  failed.add(retry);
  return () => {
    failed.delete(retry);
  };
}

/** 실패한 화면을 모두 다시 불러온다. 도는 중에 다시 실패해 등록된 화면까지 부르지 않도록 지금 목록만 돈다 */
export function retryAll() {
  [...failed].forEach((retry) => retry());
}
