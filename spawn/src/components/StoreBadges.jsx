import { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import {
  cn,
  PLATFORM,
  SPAWN_ANDROID_DOWNLOAD_URL,
  SPAWN_ANDROID_TESTERS_GROUP_URL,
  SPAWN_ANDROID_TESTING_OPT_IN_URL,
  SPAWN_APP_STORE_URL,
  SPAWN_PLAY_STORE_PUBLIC,
  STORE_BADGES_ANCHOR,
  getPlatform,
} from '@/lib/utils';

import appStoreBadge from '@/assets/app_promo/download_button.png';
import googlePlayBadge from '@/assets/app_promo/google_play_badge.png';

/**
 * App download badges for the visitor's platform: the App Store on iOS, Google Play
 * (plus how to join the Android beta) on Android, and both on desktop.
 */
function StoreBadges({ platform = getPlatform(), badgeClassName = 'h-10', className = '' }) {
  const showAppStore = platform !== PLATFORM.ANDROID;
  const showGooglePlay = platform !== PLATFORM.IOS;
  // On a phone, open the store in the same tab so the OS hands it to the store app.
  const linkProps = platform === PLATFORM.DESKTOP
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : {};
  const ref = useRef(null);

  // Android's "open in app" falls back to <share page>#get-spawn when the app isn't installed.
  useEffect(() => {
    if (window.location.hash === `#${STORE_BADGES_ANCHOR}` && ref.current?.offsetParent !== null) {
      ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  return (
    <div ref={ref} data-store-badges className={cn('flex flex-col items-center', className)}>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {showAppStore && (
          <a href={SPAWN_APP_STORE_URL} className="inline-block" {...linkProps}>
            <img src={appStoreBadge} alt="Download on the App Store" className={badgeClassName} />
          </a>
        )}
        {showGooglePlay && (
          <a href={SPAWN_ANDROID_DOWNLOAD_URL} className="inline-block" {...linkProps}>
            <img src={googlePlayBadge} alt="Get it on Google Play" className={badgeClassName} />
          </a>
        )}
      </div>
      {showGooglePlay && !SPAWN_PLAY_STORE_PUBLIC && (
        <p className="text-xs text-gray-500 mt-2">
          Android beta:{' '}
          <a
            href={SPAWN_ANDROID_TESTERS_GROUP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-spawn-purple font-medium underline"
          >
            join the tester group
          </a>
          , then{' '}
          <a
            href={SPAWN_ANDROID_TESTING_OPT_IN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-spawn-purple font-medium underline"
          >
            opt in
          </a>
        </p>
      )}
    </div>
  );
}

StoreBadges.propTypes = {
  platform: PropTypes.oneOf(Object.values(PLATFORM)),
  badgeClassName: PropTypes.string,
  className: PropTypes.string,
};

export default StoreBadges;
