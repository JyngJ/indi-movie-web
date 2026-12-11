const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

/**
 * iOS 27부터 씬(UIScene) 생명주기를 쓰지 않는 앱은 실행하자마자 종료된다
 * (UIKit `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`).
 * Expo 57에는 `ExpoAppSceneDelegate`가 있지만 템플릿이 아직 연결하지 않아서 여기서 붙인다.
 *
 * - Info.plist: 씬 델리게이트를 `EXExpoAppSceneDelegate`로 지정
 * - AppDelegate: 창 생성·React Native 시작을 씬 델리게이트에 넘기고, 씬 델리게이트가 팩토리를 찾을 수 있게 한다
 *
 * Expo 템플릿이 씬 생명주기를 기본으로 갖게 되면 이 플러그인을 지운다.
 */

const CLASS_DECLARATION = 'class AppDelegate: ExpoAppDelegate {';
const PROVIDER_DECLARATION = 'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {';
const WINDOW_START_BLOCK =
  /\n#if os\(iOS\) \|\| os\(tvOS\)\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\n\s*factory\.startReactNative\([\s\S]*?\n#endif\n/;

function withSceneManifest(config) {
  return withInfoPlist(config, (cfg) => {
    cfg.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: 'EXExpoAppSceneDelegate',
          },
        ],
      },
    };
    return cfg;
  });
}

function withSceneAppDelegate(config) {
  return withAppDelegate(config, (cfg) => {
    const { language, contents } = cfg.modResults;
    if (language !== 'swift') throw new Error('with-scene-lifecycle: Swift AppDelegate만 지원한다');
    if (contents.includes(PROVIDER_DECLARATION)) return cfg;

    // 템플릿이 바뀌어 고칠 자리를 못 찾으면 조용히 넘어가지 말고 멈춘다 — 그대로 빌드하면 iOS 27에서 다시 튕긴다
    if (!contents.includes(CLASS_DECLARATION) || !WINDOW_START_BLOCK.test(contents)) {
      throw new Error('with-scene-lifecycle: AppDelegate가 Expo 템플릿과 달라 씬 생명주기를 붙이지 못했다');
    }
    cfg.modResults.contents = contents
      .replace(CLASS_DECLARATION, PROVIDER_DECLARATION)
      .replace(WINDOW_START_BLOCK, '\n    // 창 생성과 React Native 시작은 ExpoAppSceneDelegate가 맡는다 (plugins/with-scene-lifecycle.js)\n');
    return cfg;
  });
}

module.exports = function withSceneLifecycle(config) {
  return withSceneAppDelegate(withSceneManifest(config));
};
