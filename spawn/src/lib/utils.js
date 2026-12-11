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
// Emails the beta invite (same endpoint as danielagapov.com's sign-up form).
export const SPAWN_ANDROID_BETA_SIGNUP_URL = 'https://www.danielagapov.com/api/beta';
export const SPAWN_ANDROID_TESTING_OPT_IN_URL = `https://play.google.com/apps/testing/${SPAWN_ANDROID_PACKAGE}`;
// Flip to true once Spawn is live in Google Play production. Until then the public listing
// is "not found", so Android visitors without the app get the beta steps instead.
export const SPAWN_PLAY_STORE_PUBLIC = false;
export const SPAWN_ANDROID_DOWNLOAD_URL = SPAWN_PLAY_STORE_PUBLIC
  ? SPAWN_PLAY_STORE_URL
  : SPAWN_ANDROID_TESTERS_GROUP_URL;
// Anchor of the download badges on share pages.
export const STORE_BADGES_ANCHOR = 'get-spawn';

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
 * Where an Android visitor without the app goes: Google Play once it's public, otherwise
 * this share page's download section (badges plus the beta steps).
 * @param {string} cleanPath - e.g. "/activity/gentle-rose"
 */
const androidFallbackUrl = (cleanPath) => (SPAWN_PLAY_STORE_PUBLIC
  ? SPAWN_PLAY_STORE_URL
  : `https://getspawn.com${cleanPath}#${STORE_BADGES_ANCHOR}`);

/**
 * Chrome intent URL that opens getspawn.com/<path> in the installed Android app
 * (verified App Links cover /activity/* and /profile/*), or the Android download if it isn't installed.
 * @param {string} path - e.g. "/activity/gentle-rose"
 */
export const buildAndroidIntentUrl = (path) => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `intent://getspawn.com${cleanPath}#Intent;scheme=https;package=${SPAWN_ANDROID_PACKAGE};` +
    `S.browser_fallback_url=${encodeURIComponent(androidFallbackUrl(cleanPath))};end`;
};

/**
 * Chrome intent URL that launches the installed Android app on its home screen,
 * or falls back to this page's download section.
 */
export const buildAndroidLaunchUrl = () => {
  const here = typeof window !== 'undefined' ? window.location.pathname : '/';
  return `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;` +
    `package=${SPAWN_ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(androidFallbackUrl(here))};end`;
};

/** Scrolls the visible download badges into view. */
export const scrollToStoreBadges = () => {
  const badges = [...document.querySelectorAll('[data-store-badges]')]
    .find((el) => el.offsetParent !== null);
  badges?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

/**
 * Open a getspawn.com path in the Android app, falling back to the Android download.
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
      if (SPAWN_PLAY_STORE_PUBLIC) window.location.href = SPAWN_PLAY_STORE_URL;
      else scrollToStoreBadges();
    }
  }, 2500);
  document.addEventListener('visibilitychange', cancelFallback);

  window.location.href = buildAndroidIntentUrl(path);
};

/**
 * Custom-scheme link that opens the Spawn iOS app (accepts ids and share codes).
 * @param {'activity' | 'profile'} kind
 * @param {string} idOrCode
 */
export const buildIOSDeepLink = (kind, idOrCode) => `spawn://${kind}/${encodeURIComponent(idOrCode)}`;

/**
 * Open Spawn's App Store page
 */
export const openAppStore = () => {
  window.location.href = SPAWN_APP_STORE_URL;
};

/**
 * Handle the primary "spawn in" button.
 * Android: open the app, else Google Play. iOS: get the app from the App Store (universal links
 * already failed to open the app if we're on this page; "Already have Spawn?" uses buildIOSDeepLink).
 * Desktop: the web flow.
 * @param {string} activityId - The activity ID or share code
 * @param {Function} navigateCallback - Navigation callback for web fallback
 */
export const handleActivityInvite = (activityId, navigateCallback) => {
  const platform = getPlatform();
  if (platform === PLATFORM.ANDROID) {
    openInAndroidApp(`/activity/${encodeURIComponent(activityId)}`);
  } else if (platform === PLATFORM.IOS) {
    openAppStore();
  } else {
    navigateCallback();
  }
};

/**
 * Handle the primary "connect" button on a profile link. Same platform rules as handleActivityInvite.
 * @param {string} profileId - The profile ID or share code
 * @param {Function} fallbackCallback - Called on desktop, where there's no app to open
 */
export const handleProfileInvite = (profileId, fallbackCallback) => {
  const platform = getPlatform();
  if (platform === PLATFORM.ANDROID) {
    openInAndroidApp(`/profile/${encodeURIComponent(profileId)}`);
  } else if (platform === PLATFORM.IOS) {
    openAppStore();
  } else {
    fallbackCallback();
  }
};
