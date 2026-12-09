import { useEffect, useState, useCallback } from 'react';
import { Button } from "@/components/ui/button";
import { useParams, useNavigate } from 'react-router-dom';
import { mapBackendToActivityInvite, isValidActivityInvite } from '@/types/ActivityInviteTypes';
import { handleActivityInvite, buildIOSDeepLink, getPlatform, PLATFORM, scrollToStoreBadges } from '@/lib/utils';
import AppPromo from '@/components/AppPromo';
import ShareUnavailable from '@/components/ShareUnavailable';
import PropTypes from 'prop-types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ActivityInvite() {
  const { activityId, shareCode } = useParams();
  const navigate = useNavigate();
  const [activityData, setActivityData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // true when the activity is gone (404), false for network/server trouble worth retrying
  const [notFound, setNotFound] = useState(false);

  // Use either activityId (UUID) or shareCode (share-code) from URL parameters
  const currentActivityId = activityId || shareCode;
  // The app shares /activity/<share-code> links, which land on the /activity/:activityId route,
  // so anything that isn't a UUID is a share code.
  const isShareCode = !!shareCode || !UUID_PATTERN.test(currentActivityId || '');

  const fetchActivityData = useCallback(async () => {
    if (!currentActivityId) {
      setError('No activity ID provided');
      setNotFound(true);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setNotFound(false);
      
      // Use production backend URL
      const apiBaseUrl = 'https://spawn-app-back-end-production.up.railway.app';
      
      let fetchUrl;
      if (isShareCode) {
        // Use share code endpoint
        fetchUrl = `${apiBaseUrl}/api/v1/share/activity/${currentActivityId}`;
        console.log(`Fetching activity data via share code from: ${fetchUrl}`);
      } else {
        // Use legacy UUID endpoint
        fetchUrl = `${apiBaseUrl}/api/v1/activities/${currentActivityId}?isActivityExternalInvite=true`;
        console.log(`Fetching activity data via UUID from: ${fetchUrl}`);
      }
      
      const response = await fetch(fetchUrl, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (response.ok) {
        const data = await response.json();
        console.log('Received activity data:', data);
        
        // Map first (handles both the share-code and UUID shapes), then validate the result
        const mappedData = mapBackendToActivityInvite(data);
        if (isValidActivityInvite(mappedData)) {
          setActivityData(mappedData);
        } else {
          console.error('Invalid activity data structure:', data);
          setError('Invalid activity data received');
          setNotFound(true);
        }
      } else if (response.status === 404 || response.status === 400 || response.status === 401) {
        // Deleted activity, unknown code, or a code for something else: nothing to retry.
        console.error('Activity not found:', currentActivityId, response.status);
        setError('Activity not found or no longer available');
        setNotFound(true);
      } else {
        console.error('Failed to fetch activity:', response.status, response.statusText);
        setError(`Failed to load activity details (${response.status})`);
      }
    } catch (err) {
      console.error('Network error fetching activity:', err);
      if (err.name === 'TypeError' && err.message.includes('fetch')) {
        setError('Unable to connect to the server. Please check your internet connection or try again later.');
      } else {
        setError('Failed to load activity details');
      }
    } finally {
      setLoading(false);
    }
  }, [currentActivityId, isShareCode]);

  useEffect(() => {
    fetchActivityData();
  }, [fetchActivityData]);

  useEffect(() => {
    document.title = activityData?.title ? `${activityData.title} · Spawn` : 'Spawn';
  }, [activityData]);

  const platform = getPlatform();
  const isExpired = !!activityData?.isExpired;
  const primaryLabel = isExpired
    ? 'Get Spawn'
    : platform === PLATFORM.IOS
      ? 'Get Spawn to spawn in'
      : platform === PLATFORM.ANDROID
        ? 'Open in Spawn'
        : 'Spawn In!';

  const scrollToBadges = scrollToStoreBadges;

  const handleSpawnIn = () => {
    if (isExpired) {
      if (platform === PLATFORM.DESKTOP) scrollToBadges();
      else handleActivityInvite(currentActivityId, scrollToBadges);
      return;
    }
    handleActivityInvite(currentActivityId, () => {
      // Navigate to guest sign-in page with the activity ID or share code
      // Universal Links will automatically open the app if installed
      const signInPath = isShareCode 
        ? `/a/${currentActivityId}/sign-in`
        : `/activity/${currentActivityId}/sign-in`;
      navigate(signInPath);
    });
  };

  const formatDateTime = (dateTimeString, timeZone) => {
    if (!dateTimeString) return 'Time TBD';
    
    try {
      const date = new Date(dateTimeString);
      if (Number.isNaN(date.getTime())) return dateTimeString;
      const format = (tz) => {
        const dateStr = date.toLocaleDateString('en-US', { 
          weekday: 'short', 
          month: 'short', 
          day: 'numeric',
          ...(tz && { timeZone: tz })
        });
        const timeStr = date.toLocaleTimeString('en-US', { 
          hour: 'numeric', 
          minute: '2-digit',
          hour12: true,
          ...(tz && { timeZone: tz })
        });
        return `${dateStr} at ${timeStr}`;
      };
      try {
        return format(timeZone);
      } catch {
        return format(undefined); // unknown timezone name
      }
    } catch {
      return dateTimeString;
    }
  };

  const getInitials = (name) => {
    if (!name) return '??';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  // Function to render user avatar with profile picture fallback
  const UserAvatar = ({ user, creatorName, size = 'w-8 h-8', className = '' }) => {
    const displayName = user?.name || user?.username || creatorName;
    const profilePicture = user?.profilePicture;
    
    return (
      <div className={`${size} rounded-full border-2 border-white flex items-center justify-center overflow-hidden ${className}`}>
        {profilePicture ? (
          <img 
            src={profilePicture} 
            alt={displayName}
            className="w-full h-full object-cover"
            onError={(e) => {
              // Fallback to initials if image fails to load
              e.target.style.display = 'none';
              e.target.nextSibling.style.display = 'flex';
            }}
          />
        ) : null}
        <div 
          className={`w-full h-full bg-gradient-to-br from-purple-400 to-purple-600 flex items-center justify-center text-xs font-medium text-white ${profilePicture ? 'hidden' : 'flex'}`}
          style={{ display: profilePicture ? 'none' : 'flex' }}
        >
          {getInitials(displayName)}
        </div>
      </div>
    );
  };

  UserAvatar.propTypes = {
    user: PropTypes.shape({
      id: PropTypes.string,
      name: PropTypes.string,
      username: PropTypes.string,
      profilePicture: PropTypes.string
    }),
    creatorName: PropTypes.string,
    size: PropTypes.string,
    className: PropTypes.string
  };

  // Gradient background style
  const bgGradient = {
    background: `radial-gradient(circle at 25% 50%, #EFF1FE, #C0C7FF)`,
    minHeight: '100vh',
  };
  
  // Mock browser UI for desktop view
  const BrowserFrame = ({ children }) => (
    <div className="hidden md:block max-w-md mx-auto rounded-t-lg border border-gray-200 shadow-md bg-gray-100">
      <div className="flex items-center p-2 border-b border-gray-200">
        <div className="flex space-x-1.5 ml-2">
          <div className="w-3 h-3 rounded-full bg-red-400"></div>
          <div className="w-3 h-3 rounded-full bg-yellow-400"></div>
          <div className="w-3 h-3 rounded-full bg-green-400"></div>
        </div>
        <div className="flex-1 flex justify-center">
          <div className="px-4 py-1 rounded-full bg-white text-xs text-gray-500 flex items-center">
            <svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z" stroke="currentColor" strokeWidth="2"/>
              <path d="M15 12H12V7" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
            getspawn.com
          </div>
        </div>
        <div className="w-8"></div>
      </div>
      {children}
    </div>
  );

  BrowserFrame.propTypes = {
    children: PropTypes.node.isRequired
  };

  const LoadingContent = () => (
    <div className="max-w-md w-full bg-white rounded-3xl shadow-lg overflow-hidden mx-auto">
      <div className="p-6 text-center">
        <div className="text-spawn-purple text-3xl font-bold relative mb-8">
          spawn
          <span className="absolute text-spawn-purple text-2xl" style={{ right: "-12px", top: "-5px" }}>⭐</span>
        </div>
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded mb-4"></div>
          <div className="h-4 bg-gray-200 rounded mb-8"></div>
          <div className="h-32 bg-gray-200 rounded mb-6"></div>
          <div className="h-12 bg-gray-200 rounded"></div>
        </div>
      </div>
    </div>
  );

  const ErrorContent = () => (
    <ShareUnavailable kind="activity" notFound={notFound} onRetry={fetchActivityData} />
  );

  const InviteContent = () => {
    if (loading) return <LoadingContent />;
    if (error || !activityData) return <ErrorContent />;

    const creatorName = activityData.creatorName;
    const creatorUsername = activityData.creatorUsername;
    const creatorPicture = activityData.creatorProfilePicture;
    const hasCreator = !!(creatorName || creatorUsername);
    const hasPeople = activityData.totalAttendees > 0;
    const hostFirstName = (creatorName || '').split(' ')[0] || creatorUsername;
    const hostProfileUrl = activityData.creatorProfileShareCode
      ? `/profile/${encodeURIComponent(activityData.creatorProfileShareCode)}`
      : '';
    const inviteLine = isExpired
      ? 'This activity has ended.'
      : creatorUsername
        ? `${creatorUsername} wants you to spawn in.`
        : 'You\'re invited to spawn in.';
    
    return (
      <div className="max-w-md w-full bg-white rounded-3xl shadow-lg overflow-hidden mx-auto">
        {/* Logo section */}
        <div className="p-6 pb-2 text-center">
          <div className="text-spawn-purple text-3xl font-bold relative">
            spawn
            <span className="absolute text-spawn-purple text-2xl" style={{ right: "-12px", top: "-5px" }}>⭐</span>
          </div>
        </div>
        
        {/* Invitation header */}
        <div className="px-6 pt-2 pb-4 text-center">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">
            {isExpired ? 'This activity has ended' : 'You\u2019ve Been Invited!'}
          </h1>
          <p className="text-lg text-spawn-purple font-medium mb-4">
            {isExpired
              ? (hostFirstName ? `Add ${hostFirstName} on Spawn to catch the next one.` : 'Get Spawn to plan the next one with your friends.')
              : inviteLine}
          </p>
        </div>
        
        {/* Activity card */}
        <div className="px-6 pb-6">
          <div className="bg-spawn-purple/80 text-white rounded-2xl p-4">
            {/* Activity header with icon */}
            <div className="mb-4">
              <div className="flex items-center mb-2">
                {activityData.icon && (
                  <span className="text-2xl mr-2">{activityData.icon}</span>
                )}
                <h2 className="text-2xl font-bold flex-1">{activityData.title || 'Untitled Activity'}</h2>
              </div>
              <p className="text-sm opacity-90">{formatDateTime(activityData.startTime, activityData.clientTimezone)}</p>
              {activityData.endTime && activityData.endTime !== activityData.startTime && (
                <p className="text-xs opacity-75">Ends: {formatDateTime(activityData.endTime, activityData.clientTimezone)}</p>
              )}
            </div>
            
            {/* Location */}
            {activityData.location && (
              <div className="flex items-center bg-spawn-purple/60 rounded-full px-3 py-1 mb-4 w-fit">
                <svg className="w-4 h-4 mr-1" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 13C13.6569 13 15 11.6569 15 10C15 8.34315 13.6569 7 12 7C10.3431 7 9 8.34315 9 10C9 11.6569 10.3431 13 12 13Z" fill="white"/>
                  <path d="M12 2C7.58172 2 4 5.58172 4 10C4 11.8487 4.63901 13.551 5.73046 14.9324L12 22L18.2695 14.9324C19.361 13.551 20 11.8487 20 10C20 5.58172 16.4183 2 12 2Z" stroke="white" strokeWidth="2"/>
                </svg>
                <span className="text-sm">{activityData.location}</span>
              </div>
            )}
            
            {/* Attendees section */}
            {hasPeople && (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium opacity-90">
                    {activityData.totalAttendees === 1 ? '1 person' : `${activityData.totalAttendees} people`} {isExpired ? 'spawned in' : 'spawning in'}
                  </span>
                </div>
                
                <div className="flex items-center">
                  <div className="flex -space-x-2">
                    {/* Creator avatar - always show first */}
                    {hasCreator && (
                      <UserAvatar 
                        user={{ name: creatorName, profilePicture: creatorPicture }} 
                        creatorName={creatorName}
                        className="bg-gradient-to-br from-orange-400 to-orange-500"
                      />
                    )}
                    
                    {/* Show attendees (excluding creator) */}
                    {activityData.attendees.slice(0, 4).map((attendee, index) => (
                      <UserAvatar 
                        key={attendee.id || index}
                        user={attendee}
                        className="bg-gradient-to-br from-purple-400 to-purple-600"
                      />
                    ))}
                  </div>
                  
                  {/* Show remaining count */}
                  {activityData.totalAttendees > 5 && (
                    <div className="ml-2 bg-white/20 rounded-full px-2 py-0.5 text-xs font-medium">
                      +{activityData.totalAttendees - 5}
                    </div>
                  )}
                </div>
              </div>
            )}
            
            {/* Host section */}
            <div className={hasPeople ? 'border-t border-white/20 pt-3 mt-3' : ''}>
              {hasCreator && (
                <div className="flex items-center mb-2">
                  <UserAvatar 
                    user={{ name: creatorName, profilePicture: creatorPicture }}
                    creatorName={creatorName}
                    size="w-8 h-8"
                    className="bg-gradient-to-br from-orange-400 to-orange-500 mr-2"
                  />
                  <div className="flex-1">
                    <div className="text-sm font-medium">
                      Hosted by{' '}
                      {hostProfileUrl
                        ? <a href={hostProfileUrl} className="underline underline-offset-2">{creatorName || creatorUsername}</a>
                        : (creatorName || creatorUsername)}
                    </div>
                    {creatorName && creatorUsername && (
                      <div className="text-xs opacity-75">{creatorUsername}</div>
                    )}
                  </div>
                </div>
              )}
              
              {/* Description */}
              {activityData.description && (
                <div className="mt-2">
                  <p className="text-sm opacity-90 leading-relaxed">
                    {activityData.description}
                  </p>
                </div>
              )}
              
              {/* Activity category */}
              {activityData.category && (
                <div className="mt-2">
                  <span className="inline-block bg-white/20 rounded-full px-2 py-1 text-xs capitalize">
                    {activityData.category.toLowerCase().replace('_', ' ')}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
        
        {/* Action button */}
        <div className="px-6 pb-8 text-center">
          <Button 
            className="w-full bg-spawn-purple hover:bg-spawn-purple/90 rounded-full py-6 text-white text-lg font-medium"
            onClick={handleSpawnIn}
          >
            {primaryLabel}
          </Button>

          {isExpired && hostProfileUrl && hostFirstName && (
            <a
              href={hostProfileUrl}
              className="flex w-full items-center justify-center mt-3 rounded-full border-2 border-spawn-purple text-spawn-purple hover:bg-spawn-purple/10 py-3 text-lg font-medium"
            >
              Add {hostFirstName} on Spawn
            </a>
          )}

          {platform === PLATFORM.IOS && (
            <a
              href={buildIOSDeepLink('activity', currentActivityId)}
              className="block text-sm text-spawn-purple font-medium underline mt-4"
            >
              Already have Spawn? Open it
            </a>
          )}
          
          <p className="text-sm text-gray-600 mt-4 mb-8">
            {isExpired
              ? 'Get the app to see what your friends are up to next.'
              : 'Let them know you\u2019re coming — spawn in to continue.'}
          </p>
          
          <AppPromo />
        </div>
      </div>
    );
  };

  return (
    <div style={bgGradient} className="flex flex-col items-center justify-center min-h-screen p-4">
      {/* Mobile view */}
      <div className="block md:hidden w-full">
        <InviteContent />
      </div>
      
      {/* Desktop view with browser frame */}
      <div className="hidden md:block w-full">
        <div className="max-w-4xl mx-auto px-8 py-10 flex flex-col items-center">
          <h1 className="text-4xl font-bold text-gray-900 mb-8 text-center">Spawn Activity Invitation</h1>
          <BrowserFrame>
            <InviteContent />
          </BrowserFrame>
        </div>
      </div>
    </div>
  );
}

export default ActivityInvite; 