/**
 * JavaScript types that correspond to the ActivityInviteDTO from the backend
 */

/**
 * Base user information for activity attendees
 * @typedef {Object} BaseUser
 * @property {string} id - User ID (UUID)
 * @property {string} name - User's full name
 * @property {string} email - User's email
 * @property {string} username - User's username
 * @property {string} bio - User's bio
 * @property {string} profilePicture - URL to user's profile picture
 */

/**
 * Activity invite data structure
 * @typedef {Object} ActivityInvite
 * @property {string} id - Activity ID (UUID)
 * @property {string} title - Activity title
 * @property {string} startTime - ISO datetime string for activity start (from AbstractActivityDTO.startTime)
 * @property {string} endTime - ISO datetime string for activity end (optional)
 * @property {string} note - Activity description/note
 * @property {string} icon - Activity icon (emoji)
 * @property {string} category - Activity category enum
 * @property {string} createdAt - ISO datetime string for when activity was created
 * @property {string} location - Location name (empty when unknown)
 * @property {string} creatorName - Creator's full name (empty when unknown)
 * @property {string} creatorUsername - Creator's username with @ prefix (empty when unknown)
 * @property {string|null} creatorProfilePicture - Creator's profile picture URL
 * @property {boolean} isExpired - Whether the activity has already ended
 * @property {string} creatorProfileShareCode - Host's profile share code ('' when unknown)
 * @property {string} clientTimezone - IANA timezone the activity was created in
 * @property {string} description - Activity description (same as note, for clarity)
 * @property {BaseUser[]} attendees - List of attendees (BaseUserDTO objects)
 * @property {number} totalAttendees - Total number of people spawning in, creator included (0 when unknown)
 */

/**
 * Create a default/empty ActivityInvite object
 * @returns {ActivityInvite}
 */
export const createEmptyActivityInvite = () => ({
  id: '',
  title: '',
  startTime: '',
  endTime: '',
  note: '',
  icon: '',
  category: '',
  createdAt: '',
  location: '',
  creatorName: '',
  creatorUsername: '',
  creatorProfilePicture: null,
  isExpired: false,
  creatorProfileShareCode: '',
  clientTimezone: '',
  description: '',
  attendees: [],
  totalAttendees: 0
});

/**
 * Validate the MAPPED ActivityInvite: all the page needs is an id and a title.
 * @param {any} obj - Object to validate
 * @returns {boolean}
 */
export const isValidActivityInvite = (obj) =>
  !!obj && typeof obj === 'object' &&
  typeof obj.id === 'string' && obj.id !== '' &&
  typeof obj.title === 'string' && obj.title !== '';

const mapUser = (user) => ({
  id: user?.id || '',
  name: user?.name || '',
  email: user?.email || '',
  username: user?.username || '',
  bio: user?.bio || '',
  profilePicture: user?.profilePicture || null
});

const withAt = (username) => (username ? (username.startsWith('@') ? username : `@${username}`) : '');

/**
 * Map backend activity JSON to the frontend ActivityInvite object. Handles the share-code shape
 * (location / creatorUser / participantUsers objects), the UUID shape (ids only, so people and
 * place are left empty) and the older creatorName / attendees / totalAttendees fields.
 * @param {Object} backendData - Data from backend API
 * @returns {ActivityInvite}
 */
export const mapBackendToActivityInvite = (backendData) => {
  const data = backendData || {};
  const creator = data.creatorUser || null;
  const creatorId = creator?.id || data.creatorUserId || '';

  const rawAttendees = Array.isArray(data.participantUsers)
    ? data.participantUsers
    : (Array.isArray(data.attendees) ? data.attendees : []);
  // The host is shown separately; drop them from the list in case the backend includes them.
  const attendees = rawAttendees
    .filter((user) => user && (!creatorId || user.id !== creatorId))
    .map(mapUser);

  let totalAttendees = 0;
  if (Array.isArray(data.participantUsers) || Array.isArray(data.attendees)) {
    totalAttendees = attendees.length + (creator ? 1 : 0);
    if (!creator && typeof data.totalAttendees === 'number') totalAttendees = data.totalAttendees;
  } else if (typeof data.totalAttendees === 'number') {
    totalAttendees = data.totalAttendees;
  }

  const location = typeof data.location === 'string' ? data.location : (data.location?.name || '');

  return {
    id: data.id || '',
    title: data.title || '',
    startTime: data.startTime || '',
    endTime: data.endTime || '',
    note: data.note || '',
    icon: data.icon || '',
    category: data.category || '',
    createdAt: data.createdAt || '',
    location,
    creatorName: creator?.name || creator?.username || data.creatorName || '',
    creatorUsername: withAt(creator?.username || data.creatorUsername || ''),
    creatorProfilePicture: creator?.profilePicture || data.creatorProfilePicture || null,
    isExpired: data.isExpired === true,
    creatorProfileShareCode: data.creatorProfileShareCode || '',
    clientTimezone: data.clientTimezone || '',
    description: data.description || data.note || '',
    attendees,
    totalAttendees
  };
};
