import PropTypes from 'prop-types';
import { Button } from '@/components/ui/button';
import AppPromo from '@/components/AppPromo';
import {
  PLATFORM,
  buildAndroidLaunchUrl,
  getPlatform,
  openAppStore,
  scrollToStoreBadges,
} from '@/lib/utils';

const COPY = {
  activity: {
    emoji: '🌙',
    title: 'This plan isn’t around anymore',
    body: 'The host may have deleted it. Friends post new plans on Spawn all the time: get the app to see what’s happening next.',
  },
  profile: {
    emoji: '👋',
    title: 'This profile isn’t available',
    body: 'The account may have been deleted. Get Spawn to find your friends and see what they’re up to.',
  },
};

/**
 * What a share link shows when its activity or profile can't be loaded: never a dead end.
 * notFound: it's gone (404). Otherwise it's a network/server problem and we offer a retry.
 */
function ShareUnavailable({ kind, notFound, onRetry }) {
  const platform = getPlatform();
  const copy = notFound
    ? COPY[kind]
    : {
      emoji: '📡',
      title: 'Couldn’t load this invite',
      body: 'Check your connection and try again, or open it in the Spawn app.',
    };

  const handleGetSpawn = () => {
    if (platform === PLATFORM.IOS) openAppStore();
    else scrollToStoreBadges();
  };

  return (
    <div className="max-w-md w-full bg-white rounded-3xl shadow-lg overflow-hidden mx-auto">
      <div className="p-6 pb-2 text-center">
        <div className="text-spawn-purple text-3xl font-bold relative inline-block">
          spawn
          <span className="absolute text-spawn-purple text-2xl" style={{ right: '-22px', top: '-5px' }}>⭐</span>
        </div>
      </div>

      <div className="px-6 pt-4 pb-2 text-center">
        <div className="text-5xl mb-4" aria-hidden="true">{copy.emoji}</div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">{copy.title}</h1>
        <p className="text-gray-600">{copy.body}</p>
      </div>

      <div className="px-6 pt-4 pb-8 text-center">
        {!notFound && (
          <Button
            onClick={onRetry}
            className="w-full bg-spawn-purple hover:bg-spawn-purple/90 rounded-full py-6 text-white text-lg font-medium mb-3"
          >
            Try again
          </Button>
        )}
        <Button
          onClick={handleGetSpawn}
          className={notFound
            ? 'w-full bg-spawn-purple hover:bg-spawn-purple/90 rounded-full py-6 text-white text-lg font-medium'
            : 'w-full bg-white border-2 border-spawn-purple text-spawn-purple hover:bg-spawn-purple/10 rounded-full py-6 text-lg font-medium'}
        >
          Get Spawn
        </Button>

        {platform === PLATFORM.IOS && (
          <a href="spawn://" className="block text-sm text-spawn-purple font-medium underline mt-4">
            Already have Spawn? Open it
          </a>
        )}
        {platform === PLATFORM.ANDROID && (
          <a href={buildAndroidLaunchUrl()} className="block text-sm text-spawn-purple font-medium underline mt-4">
            Already have Spawn? Open it
          </a>
        )}

        <div className="mt-8">
          <AppPromo
            headline="Plans with friends, in seconds"
            body="Post what you're up to, see who's down, and spawn in."
          />
        </div>
      </div>
    </div>
  );
}

ShareUnavailable.propTypes = {
  kind: PropTypes.oneOf(['activity', 'profile']).isRequired,
  notFound: PropTypes.bool,
  onRetry: PropTypes.func,
};

export default ShareUnavailable;
