import Constants from 'expo-constants';

/**
 * 앱이 띄우는 웹(JyngJ/indi-movie-web 운영 사이트).
 * 테스트 빌드는 EXPO_PUBLIC_SITE_URL로 Vercel 프리뷰나 로컬 서버를 가리킨다.
 */
export const PRODUCTION_SITE_URL = 'https://www.xn--hq1bv8o5phw2d7wt.com';

export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL || PRODUCTION_SITE_URL).replace(/\/$/, '');

/** 웹이 앱 여부를 판정하는 UA 접미사. 형식을 바꾸면 웹 판정도 같이 바꿀 것 */
export const APP_USER_AGENT = `YeonghwaApp/${Constants.expoConfig?.version ?? '0.0.0'}`;
