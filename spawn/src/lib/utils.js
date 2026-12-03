import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export const SPAWN_APP_STORE_URL = 'https://apps.apple.com/app/id6738635871';
export const SPAWN_ANDROID_PACKAGE = 'com.danielagapov.spawn';
export const SPAWN_PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${SPAWN_ANDROID_PACKAGE}`;
// Spawn on Android is in Google Play closed testing: testers join the Google Group, then opt in.
export const SPAWN_ANDROID_TESTERS_GROUP_URL = 'https://groups.google.com/g/danielagapov-app-testers';
export const SPAWN_ANDROID_TESTING_OPT_IN_URL = `https://play.google.com/apps/testing/${SPAWN_ANDROID_PACKAGE}`;

export const PLATFORM = Object.freeze({
  IOS: 'ios',
  ANDROID: 'android',
  DESKTOP: 'desktop',
});

/**
 * Work out which store a visitor needs from their browser details.
 * @param {{ userAgent?: string, platform?: string, maxTouchPoints?: number }} info
 * @returns {'ios' | 'android' | 'desktop'}
 */
export const detectPlatform = ({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) => {
  const ua = userAgent.toLowerCase();
  if (ua.includes('android')) return PLATFORM.ANDROID;
  if (/iphone|ipad|ipod/.test(ua)) return PLATFORM.IOS;
  // iPadOS reports a desktop Mac user agent; a touch screen gives it away.
  if (platform.toLowerCase().includes('mac') && maxTouchPoints > 1) return PLATFORM.IOS;
  return PLATFORM.DESKTOP;
};

/**
 * The current visitor's platform ('ios', 'android' or 'desktop').
 */
export const getPlatform = () => {
  if (typeof navigator === 'undefined') return PLATFORM.DESKTOP;
  return detectPlatform({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
  });
};

/**
 * Detect if the user is on an iPhone or iPad
 */
export const isIOSDevice = () => getPlatform() === PLATFORM.IOS;

/**
 * Detect if the user is on an Android device
 */
export const isAndroidDevice = () => getPlatform() === PLATFORM.ANDROID;

/**
 * Chrome intent URL that opens getspawn.com/<path> in the installed Android app
 * (verified App Links cover /activity/* and /profile/*), or Google Play if it isn't installed.
 * @param {string} path - e.g. "/activity/gentle-rose"
 */
export const buildAndroidIntentUrl = (path) => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `intent://getspawn.com${cleanPath}#Intent;scheme=https;package=${SPAWN_ANDROID_PACKAGE};` +
    `S.browser_fallback_url=${encodeURIComponent(SPAWN_PLAY_STORE_URL)};end`;
};

/**
 * Open a getspawn.com path in the Android app, falling back to Google Play.
 * Chrome handles the fallback itself; the timer covers in-app browsers that
 * silently ignore intent:// links.
 * @param {string} path - e.g. "/activity/gentle-rose"
 */
export const openInAndroidApp = (path) => {
  let fallbackTimer;
  const cancelFallback = () => {
    if (document.hidden) {
      clearTimeout(fallbackTimer);
      document.removeEventListener('visibilitychange', cancelFallback);
    }
  };

  fallbackTimer = setTimeout(() => {
    document.removeEventListener('visibilitychange', cancelFallback);
    if (!document.hidden) {
      window.location.href = SPAWN_PLAY_STORE_URL;
    }
  }, 2500);
  document.addEventListener('visibilitychange', cancelFallback);

  window.location.href = buildAndroidIntentUrl(path);
};

/**
 * Check if the Spawn iOS app is installed by attempting to open its custom URL scheme
 * @param {string} deepLinkUrl - e.g. "spawn://activity/<id>"
 * @returns {Promise<boolean>} - Returns true if app is installed, false otherwise
 */
const tryOpenIOSApp = (deepLinkUrl) => {
  return new Promise((resolve) => {
    // Set up a timeout to check if the app opened
    const checkTimeout = setTimeout(() => {
      // If we're still here after the timeout, the app probably isn't installed
      resolve(false);
    }, 2000);
    
    // Listen for page visibility changes (indicates app might have opened)
    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimeout(checkTimeout);
        resolve(true);
      }
    };
    
    // Listen for blur events (indicates app might have opened)
    const handleBlur = () => {
      clearTimeout(checkTimeout);
      resolve(true);
    };
    
    // Add event listeners
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    
    // Clean up event listeners after timeout
    setTimeout(() => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
    }, 2500);
    
    // Try to open the app
    try {
      window.location.href = deepLinkUrl;
    } catch {
      clearTimeout(checkTimeout);
      resolve(false);
    }
  });
};

/**
 * Check if the Spawn app is installed by attempting to open a custom URL scheme
 * @param {string} activityId - The activity ID to deep link to
 * @returns {Promise<boolean>} - Returns true if app is installed, false otherwise
 */
export const checkSpawnAppInstalled = (activityId) => {
  if (!isIOSDevice()) return Promise.resolve(false);
  return tryOpenIOSApp(`spawn://activity/${activityId}`);
};

/**
 * Check if the Spawn app is installed by attempting to open a custom URL scheme for profiles
 * @param {string} profileId - The profile ID to deep link to
 * @returns {Promise<boolean>} - Returns true if app is installed, false otherwise
 */
export const checkSpawnAppInstalledForProfile = (profileId) => {
  if (!isIOSDevice()) return Promise.resolve(false);
  return tryOpenIOSApp(`spawn://profile/${profileId}`);
};

/**
 * Open Spawn's App Store page
 */
export const openAppStore = () => {
  window.location.href = SPAWN_APP_STORE_URL;
};

/**
 * Handle activity invite click with app installation detection.
 * iOS: open the app, else the App Store. Android: open the app, else Google Play.
 * Desktop: the web flow.
 * @param {string} activityId - The activity ID or share code
 * @param {Function} navigateCallback - Navigation callback for web fallback
 */
export const handleActivityInvite = async (activityId, navigateCallback) => {
  const platform = getPlatform();

  if (platform === PLATFORM.ANDROID) {
    openInAndroidApp(`/activity/${encodeURIComponent(activityId)}`);
    return;
  }

  if (platform !== PLATFORM.IOS) {
    // Desktop, proceed with normal web flow
    navigateCallback();
    return;
  }

  // On iOS, check if app is installed
  const isAppInstalled = await checkSpawnAppInstalled(activityId);
  
  if (!isAppInstalled) {
    // App not installed, open App Store
    openAppStore();
  } else {
    // App is installed, it should have opened via the deep link
    // If for some reason it didn't open, fall back to web
    setTimeout(() => {
      navigateCallback();
    }, 1000);
  }
};

/**
 * Handle profile invite click with app installation detection.
 * iOS: open the app, else the App Store. Android: open the app, else Google Play.
 * Desktop: the fallback callback.
 * @param {string} profileId - The profile ID or share code
 * @param {Function} fallbackCallback - Called on desktop, where there's no app to open
 */
export const handleProfileInvite = async (profileId, fallbackCallback) => {
  const platform = getPlatform();

  if (platform === PLATFORM.ANDROID) {
    openInAndroidApp(`/profile/${encodeURIComponent(profileId)}`);
    return;
  }

  if (platform !== PLATFORM.IOS) {
    fallbackCallback();
    return;
  }

  // On iOS, check if app is installed; if not, open the App Store
  const isAppInstalled = await checkSpawnAppInstalledForProfile(profileId);
  if (!isAppInstalled) {
    openAppStore();
  }
};
