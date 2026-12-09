// Pure helpers shared by api/share.js (Node) and api/og.js (Edge): no Node-only imports here.
// The _lib folder is prefixed with an underscore so Vercel does not deploy it as a route.

export const SITE_URL = 'https://getspawn.com'
export const API_BASE =
  'https://spawn-app-back-end-production.up.railway.app/api/v1'
export const APP_STORE_ID = '6738635871'
export const APP_STORE_URL = `https://apps.apple.com/app/id${APP_STORE_ID}`
export const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.danielagapov.spawn'
// Keep in step with SPAWN_PLAY_STORE_PUBLIC in src/lib/utils.js: the Play listing is
// closed-testing only, so link the tester group until it's public.
export const PLAY_STORE_PUBLIC = false
export const ANDROID_DOWNLOAD_URL = PLAY_STORE_PUBLIC
  ? PLAY_STORE_URL
  : 'https://groups.google.com/g/danielagapov-app-testers'

export const SHARE_META_START = '<!-- share-meta:start -->'
export const SHARE_META_END = '<!-- share-meta:end -->'

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The home page's title and description (keep in step with spawn/index.html).
export const DEFAULT_TITLE = 'Spawn: Plans with Friends | Spontaneous Hangouts App'
export const DEFAULT_DESCRIPTION =
  "Spawn is a free iOS app for spontaneous plans with friends. Post a plan in seconds, see who's down on a feed and map, and join in one tap. Made in Vancouver."

export function isValidType(type) {
  return type === 'activity' || type === 'profile'
}

export function isValidId(id) {
  return typeof id === 'string' && ID_PATTERN.test(id)
}

export function isUuid(id) {
  return typeof id === 'string' && UUID_PATTERN.test(id)
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Collapses whitespace/newlines and trims; returns '' for non-strings. */
export function cleanText(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

export function truncate(text, max) {
  const chars = Array.from(text)
  if (chars.length <= max) return text
  return chars.slice(0, max - 1).join('').trimEnd() + '…'
}

export function firstName(name) {
  return cleanText(name).split(' ')[0] || ''
}

export function initialsOf(name) {
  const parts = cleanText(name).split(' ').filter(Boolean)
  if (parts.length === 0) return '?'
  const letters = parts.length === 1 ? [parts[0]] : [parts[0], parts[parts.length - 1]]
  return letters
    .map((part) => Array.from(part)[0])
    .join('')
    .toUpperCase()
}

/**
 * "Tue, Dec 8 · 7:30 PM" in the activity's own timezone. Returns '' when the
 * timezone or date is missing/invalid so we never show a wrongly-shifted time.
 */
export function formatActivityWhen(startTime, timeZone) {
  if (!startTime || !timeZone) return ''
  const date = new Date(startTime)
  if (Number.isNaN(date.getTime())) return ''
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).formatToParts(date)
    const get = (type) => parts.find((p) => p.type === type)?.value ?? ''
    const period = get('dayPeriod').toUpperCase().replace(/\./g, '')
    return `${get('weekday')}, ${get('month')} ${get('day')} · ${get('hour')}:${get('minute')} ${period}`
  } catch {
    return ''
  }
}

function normalizeUser(user) {
  if (!user || typeof user !== 'object') return null
  const name = cleanText(user.name) || cleanText(user.username)
  return {
    id: typeof user.id === 'string' ? user.id : '',
    name,
    username: cleanText(user.username),
    bio: cleanText(user.bio),
    avatar: typeof user.profilePicture === 'string' ? user.profilePicture : '',
  }
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function normalizeActivity(raw) {
  if (!raw || typeof raw !== 'object' || !cleanText(raw.title)) return null
  const host = normalizeUser(raw.creatorUser)
  const hostId = host?.id || (typeof raw.creatorUserId === 'string' ? raw.creatorUserId : '')
  // People going besides the host. Share-code responses carry full users (photos);
  // the UUID endpoint only has ids.
  const others = Array.isArray(raw.participantUsers)
    ? raw.participantUsers.map(normalizeUser).filter((u) => u && (!hostId || u.id !== hostId))
    : []
  const otherCount = Array.isArray(raw.participantUsers)
    ? others.length
    : Array.isArray(raw.participantUserIds)
      ? raw.participantUserIds.filter((id) => id !== hostId).length
      : 0
  const lat = finiteNumber(raw.location?.latitude)
  const lng = finiteNumber(raw.location?.longitude)
  const hasCoords = lat !== null && lng !== null && !(lat === 0 && lng === 0)
  return {
    type: 'activity',
    id: typeof raw.id === 'string' ? raw.id : '',
    title: cleanText(raw.title),
    icon: cleanText(raw.icon),
    startTime: raw.startTime || '',
    endTime: raw.endTime || '',
    timeZone: cleanText(raw.clientTimezone),
    locationName: cleanText(raw.location?.name),
    coords: hasCoords ? { lat, lng } : null,
    host,
    others,
    otherCount,
    isExpired: raw.isExpired === true,
  }
}

/** Interests as up to 3 short labels; some are stored comma-joined ("Board Games, Skiing"). */
export function normalizeInterests(raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const out = []
  for (const item of raw) {
    for (const part of cleanText(item).split(',')) {
      const label = cleanText(part)
      const key = label.toLowerCase()
      if (!label || seen.has(key)) continue
      seen.add(key)
      out.push(label.charAt(0).toUpperCase() + label.slice(1))
    }
  }
  return out.slice(0, 3)
}

export function normalizeProfile(raw, highlights = null) {
  const user = normalizeUser(raw)
  if (!user || !user.name) return null
  const stats = highlights?.stats && typeof highlights.stats === 'object' ? highlights.stats : null
  return { type: 'profile', ...user, stats, interests: normalizeInterests(highlights?.interests) }
}

async function fetchJson(url, { fetchImpl = fetch, timeoutMs }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Looks up the public backend data for a share link. Resolves to a normalized
 * activity/profile object, or null on any problem (bad id, 404, timeout, ...).
 */
export async function fetchShareData(type, id, options = {}) {
  const { timeoutMs = 2500, apiBase = API_BASE, fetchImpl } = options
  if (!isValidType(type) || !isValidId(id)) return null
  const encoded = encodeURIComponent(id)
  const opts = { fetchImpl, timeoutMs }

  if (type === 'activity') {
    const url = isUuid(id)
      ? `${apiBase}/activities/${encoded}?isActivityExternalInvite=true`
      : `${apiBase}/share/activity/${encoded}`
    return normalizeActivity(await fetchJson(url, opts))
  }

  // Profiles are only public through share codes; a UUID gets generic meta.
  if (isUuid(id)) return null
  // Stats and interests come from a separate public lookup; a profile still renders without them.
  const [profile, highlights] = await Promise.all([
    fetchJson(`${apiBase}/share/profile/${encoded}`, opts),
    fetchJson(`${apiBase}/share/profile/${encoded}/highlights`, opts).catch(() => null),
  ])
  return normalizeProfile(profile, highlights)
}

function listJoin(items) {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

export function canonicalUrl(type, id) {
  return `${SITE_URL}/${type}/${encodeURIComponent(id)}`
}

export function ogImageUrl(type, id) {
  return `${SITE_URL}/api/og?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`
}

export function defaultMeta() {
  return {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: `${SITE_URL}/`,
    image: `${SITE_URL}/api/og`,
    imageAlt: 'Spawn: spontaneous plans with friends',
    appArgument: '',
  }
}

/**
 * Builds the per-link meta for normalized data (or the default when data is null).
 * Per-link pages are noindex: only the home and static pages should be in search results.
 */
export function buildMeta(type, id, data) {
  if (!data || !isValidType(type) || !isValidId(id)) return defaultMeta()
  const url = canonicalUrl(type, id)
  const image = ogImageUrl(type, id)

  if (data.type === 'profile') {
    const title = `${data.name}${data.username ? ` (@${data.username})` : ''} on Spawn`
    const into = data.interests?.length ? `Into ${listJoin(data.interests)}. ` : ''
    const description = truncate(
      data.bio ||
        `${into}Add ${firstName(data.name) || data.name} on Spawn to see what they're up to and make plans.`,
      200,
    )
    return {
      title: truncate(title, 100),
      description,
      url,
      image,
      imageAlt: `${data.name} on Spawn`,
      appArgument: url,
      noindex: true,
    }
  }

  const when = formatActivityWhen(data.startTime, data.timeZone)
  const hostFirst = firstName(data.host?.name)
  const lead = data.isExpired
    ? 'This activity has ended'
    : hostFirst
      ? `${hostFirst} invited you to spawn in`
      : "You're invited to spawn in"
  const description = [lead, when, data.locationName]
    .filter(Boolean)
    .join(' · ')
  const title = [data.icon, data.title].filter(Boolean).join(' ')
  return {
    title: truncate(title, 100),
    description: truncate(description, 200),
    url,
    image,
    imageAlt: `${title} on Spawn`,
    appArgument: url,
    noindex: true,
  }
}

/** The block of head tags that varies per link, as an HTML string. */
export function renderMetaBlock(meta) {
  const e = escapeHtml
  const lines = [
    `<title>${e(meta.title)}</title>`,
    `<meta name="description" content="${e(meta.description)}" />`,
    `<link rel="canonical" href="${e(meta.url)}" />`,
    ...(meta.noindex ? [`<meta name="robots" content="noindex" />`] : []),
    `<meta property="og:site_name" content="Spawn" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${e(meta.title)}" />`,
    `<meta property="og:description" content="${e(meta.description)}" />`,
    `<meta property="og:url" content="${e(meta.url)}" />`,
    `<meta property="og:image" content="${e(meta.image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${e(meta.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${e(meta.title)}" />`,
    `<meta name="twitter:description" content="${e(meta.description)}" />`,
    `<meta name="twitter:image" content="${e(meta.image)}" />`,
    `<meta name="apple-itunes-app" content="${e(
      `app-id=${APP_STORE_ID}${meta.appArgument ? `, app-argument=${meta.appArgument}` : ''}`,
    )}" />`,
  ]
  return lines.join('\n    ')
}

/**
 * Swaps the share-meta block of a built index.html for the given meta.
 * If the markers are missing (e.g. a minifier dropped the comments), falls back
 * to removing the existing <title> and inserting the block before </head>.
 */
export function injectMeta(template, meta) {
  const block = `${SHARE_META_START}\n    ${renderMetaBlock(meta)}\n    ${SHARE_META_END}`
  // Function replacers so "$&"-style sequences in user text are never interpreted.
  const markers = new RegExp(
    `${SHARE_META_START}[\\s\\S]*?${SHARE_META_END}`,
  )
  if (markers.test(template)) return template.replace(markers, () => block)
  return template
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<\/head>/i, () => `    ${block}\n  </head>`)
}

/** Last-resort page used when index.html can't be read from disk or fetched. */
export function fallbackHtml(meta) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#8693FF" />
    <link rel="icon" type="image/svg+xml" href="/spawnstar.svg" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    ${SHARE_META_START}
    ${renderMetaBlock(meta)}
    ${SHARE_META_END}
  </head>
  <body style="margin:0;font-family:system-ui,sans-serif;background:#EFF1FE;color:#2b2b4a;text-align:center;padding:48px 24px">
    <h1>${escapeHtml(meta.title)}</h1>
    <p>${escapeHtml(meta.description)}</p>
    <p><a href="${APP_STORE_URL}">Download on the App Store</a> &middot; <a href="${ANDROID_DOWNLOAD_URL}">${PLAY_STORE_PUBLIC ? 'Get it on Google Play' : 'Join the Android beta'}</a></p>
  </body>
</html>
`
}
