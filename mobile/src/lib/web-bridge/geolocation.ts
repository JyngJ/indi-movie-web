import * as Location from 'expo-location';

/**
 * 웹뷰의 navigator.geolocation 요청을 네이티브 위치로 처리한다.
 * 앱 권한 하나로 끝나서 WKWebView의 사이트 권한 팝업이 뜨지 않는다.
 */

/** 웹 GeolocationPosition과 같은 모양 — 웹 코드는 position.coords.latitude 등을 읽는다 */
export interface WebPosition {
  coords: {
    latitude: number;
    longitude: number;
    accuracy: number;
    altitude: number | null;
    altitudeAccuracy: number | null;
    heading: number | null;
    speed: number | null;
  };
  timestamp: number;
}

export class GeoError extends Error {
  constructor(
    readonly code: 1 | 2 | 3,
    message: string,
  ) {
    super(message);
  }
}

function toWebPosition(loc: Location.LocationObject): WebPosition {
  const c = loc.coords;
  return {
    coords: {
      latitude: c.latitude,
      longitude: c.longitude,
      accuracy: c.accuracy ?? 0,
      altitude: c.altitude,
      altitudeAccuracy: c.altitudeAccuracy,
      heading: c.heading,
      speed: c.speed,
    },
    timestamp: loc.timestamp,
  };
}

function accuracyOf(highAccuracy: boolean) {
  return highAccuracy ? Location.Accuracy.High : Location.Accuracy.Balanced;
}

/** 웹 permissions.query 결과 형식으로 */
export async function getPermissionState(): Promise<'granted' | 'denied' | 'prompt'> {
  const { status } = await Location.getForegroundPermissionsAsync();
  if (status === Location.PermissionStatus.GRANTED) return 'granted';
  if (status === Location.PermissionStatus.DENIED) return 'denied';
  return 'prompt';
}

async function ensurePermission() {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return;
  // 이미 거절했으면 iOS가 다시 묻지 않는다 — 웹은 PERMISSION_DENIED를 받고 자기 안내를 띄운다
  const next = current.canAskAgain ? await Location.requestForegroundPermissionsAsync() : current;
  if (!next.granted) throw new GeoError(1, '위치 권한이 없어요');
}

export async function getPosition(highAccuracy: boolean, timeoutMs?: number): Promise<WebPosition> {
  await ensurePermission();
  const request = Location.getCurrentPositionAsync({ accuracy: accuracyOf(highAccuracy) })
    .then(toWebPosition)
    .catch(() => {
      throw new GeoError(2, '현재 위치를 확인하지 못했어요');
    });
  if (!timeoutMs || !Number.isFinite(timeoutMs)) return request;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new GeoError(3, '위치 확인 시간이 지났어요')), timeoutMs);
  });
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function watchPosition(
  highAccuracy: boolean,
  onPosition: (pos: WebPosition) => void,
  onError: (err: GeoError) => void,
): Promise<Location.LocationSubscription> {
  await ensurePermission();
  return Location.watchPositionAsync(
    { accuracy: accuracyOf(highAccuracy), distanceInterval: 20 },
    (loc) => onPosition(toWebPosition(loc)),
    () => onError(new GeoError(2, '현재 위치를 확인하지 못했어요')),
  );
}
