import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  cn,
  PLATFORM,
  SPAWN_ANDROID_BETA_SIGNUP_URL,
  SPAWN_ANDROID_DOWNLOAD_URL,
  SPAWN_APP_STORE_URL,
  SPAWN_PLAY_STORE_PUBLIC,
  STORE_BADGES_ANCHOR,
  getPlatform,
} from '@/lib/utils';

import appStoreBadge from '@/assets/app_promo/download_button.png';
import googlePlayBadge from '@/assets/app_promo/google_play_badge.png';

/**
 * Android beta sign-up, the same one as danielagapov.com: the visitor leaves their Google
 * account email and the invite (join the testers group, then opt in) arrives by email.
 */
function AndroidBetaForm({ inputRef }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle');

  async function submit(e) {
    e.preventDefault();
    setState('sending');
    try {
      const r = await fetch(SPAWN_ANDROID_BETA_SIGNUP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, app: 'Spawn', source: 'getspawn.com', website: e.target.website.value }),
      });
      setState(r.ok ? 'sent' : 'error');
    } catch {
      setState('error');
    }
  }

  if (state === 'sent') {
    return <p className="mt-3 text-sm text-gray-700">Check your inbox for the Android invite.</p>;
  }
  return (
    <div className="mt-3 w-full max-w-sm">
      <p className="text-xs text-gray-500 mb-1.5">Android is in beta. Get an invite:</p>
      <form onSubmit={submit} className="flex gap-2">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <input
          ref={inputRef}
          type="email"
          required
          placeholder="you@gmail.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-label="Google account email"
          className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-spawn-purple focus:outline-none"
        />
        <button
          type="submit"
          disabled={state === 'sending'}
          className="shrink-0 rounded-lg bg-spawn-purple px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {state === 'sending' ? 'Sending…' : 'Request access'}
        </button>
      </form>
      {state === 'error' && <p className="mt-1.5 text-xs text-red-600">Something went wrong. Please try again.</p>}
    </div>
  );
}

AndroidBetaForm.propTypes = {
  inputRef: PropTypes.oneOfType([PropTypes.func, PropTypes.shape({ current: PropTypes.any })]),
};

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
  const emailRef = useRef(null);
  const androidBeta = showGooglePlay && !SPAWN_PLAY_STORE_PUBLIC;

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
          <a
            href={SPAWN_ANDROID_DOWNLOAD_URL}
            className="inline-block"
            {...linkProps}
            // In the beta the Play badge leads to the invite form below instead.
            onClick={androidBeta ? (e) => { e.preventDefault(); emailRef.current?.focus(); } : undefined}
          >
            <img src={googlePlayBadge} alt="Get it on Google Play" className={badgeClassName} />
          </a>
        )}
      </div>
      {androidBeta && <AndroidBetaForm inputRef={emailRef} />}
    </div>
  );
}

StoreBadges.propTypes = {
  platform: PropTypes.oneOf(Object.values(PLATFORM)),
  badgeClassName: PropTypes.string,
  className: PropTypes.string,
};

export default StoreBadges;
