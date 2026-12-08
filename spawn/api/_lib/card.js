// Builds the 1200x630 link-preview card as plain satori element objects
// (no JSX in api/). Used by api/og.js and by local render scripts.
//
// The look follows the app's activity cards (ActivityCardView.swift): a full-bleed
// activity-color gradient with white Onest text, a location pill, the people going,
// and (when the activity has coordinates) a small map with the activity's pin.

import { ICON_DATA_URL } from './icon.js'
import {
  fetchShareData,
  firstName,
  formatActivityWhen,
  initialsOf,
  isValidId,
  isValidType,
  truncate,
} from './share.js'

export const CARD_WIDTH = 1200
export const CARD_HEIGHT = 630

const FONT_FAMILY = 'Onest'
const PAD = 56

/**
 * The app's activity gradients (ActivityGradient.swift). The light end sits top right,
 * behind the map, so the white text on the left stays on the deeper shades.
 */
export const THEMES = {
  green: {
    backdrop:
      'radial-gradient(circle at 88% 8%, #7DF883 0%, #63DA75 22%, #49BC66 45%, #2E9E57 70%, #148049 100%)',
    accent: '#148049',
    shadow: 'rgba(4, 60, 30, 0.35)',
  },
  red: {
    backdrop:
      'radial-gradient(circle at 88% 8%, #FB6C6A 0%, #CA4161 45%, #B12B5C 72%, #981657 100%)',
    accent: '#B12B5C',
    shadow: 'rgba(70, 8, 40, 0.35)',
  },
}
const ACTIVITY_THEMES = ['green', 'red']

let T = THEMES.green

function themeFor(data, override) {
  if (override && THEMES[override]) return THEMES[override]
  if (data?.kind !== 'activity') return THEMES.green
  // Each activity keeps one color, like in the app.
  const key = data.id || data.title || ''
  let hash = 0
  for (const ch of key) hash = (hash * 31 + ch.codePointAt(0)) >>> 0
  return THEMES[ACTIVITY_THEMES[hash % ACTIVITY_THEMES.length]]
}

/** Tiny element builder: h('div', { style }, child, child...). */
function h(type, props = {}, ...children) {
  const { style = {}, ...rest } = props
  const kids = children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== '')
  return {
    type,
    props: {
      ...rest,
      style: { display: 'flex', ...style },
      ...(kids.length === 0 ? {} : { children: kids.length === 1 ? kids[0] : kids }),
    },
  }
}

function img(src, width, height = width, style = {}) {
  return {
    type: 'img',
    props: { src, width, height, style: { width, height, ...style } },
  }
}

/* ---------- data loading ---------- */

const MAX_IMAGE_BYTES = 1_500_000
const MAX_FACES = 4

function toBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

/** Fetches a remote image as a data URL; null on any problem. */
export async function fetchImageDataUrl(url, timeoutMs = 2000, headers = undefined) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal, headers })
    if (!res.ok) return null
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/gif'].includes(type)) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null
    return `data:${type};base64,${toBase64(bytes)}`
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/* ---------- map ---------- */

const MAP_SIZE = 430
const MAP_BORDER = 6
const MAP_ZOOM = 15
const TILE = 256
// OpenStreetMap's tile policy asks for an identifying User-Agent and visible attribution.
const TILE_HEADERS = { 'User-Agent': 'SpawnLinkPreview/1.0 (+https://getspawn.com)' }

/** The OSM tiles that cover a size x size square centred on lat/lng, with their offsets. */
export function mapTilesFor({ lat, lng }, size = MAP_SIZE - 2 * MAP_BORDER, zoom = MAP_ZOOM) {
  const scale = TILE * 2 ** zoom
  const clampedLat = Math.max(-85, Math.min(85, lat))
  const rad = (clampedLat * Math.PI) / 180
  const px = ((lng + 180) / 360) * scale
  const py = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale
  const left = px - size / 2
  const top = py - size / 2
  const count = 2 ** zoom
  const tiles = []
  for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size - 1) / TILE); ty++) {
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size - 1) / TILE); tx++) {
      if (ty < 0 || ty >= count) continue
      const wrappedX = ((tx % count) + count) % count
      tiles.push({
        url: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`,
        x: Math.round(tx * TILE - left),
        y: Math.round(ty * TILE - top),
      })
    }
  }
  return tiles
}

async function loadMapTiles(coords) {
  if (!coords) return null
  const tiles = mapTilesFor(coords)
  const loaded = await Promise.all(
    tiles.map(async (tile) => ({ ...tile, data: await fetchImageDataUrl(tile.url, 2500, TILE_HEADERS) })),
  )
  // A map with holes looks broken: show it only when every tile arrived.
  return loaded.every((tile) => tile.data) ? loaded : null
}

/**
 * Loads what a card needs for ?type=&id=. Always resolves: {kind:'default'} when
 * the params are invalid or the backend has nothing.
 */
export async function loadCardData(type, id, options = {}) {
  try {
    if (!isValidType(type) || !isValidId(id)) return { kind: 'default' }
    const data = await fetchShareData(type, id, { timeoutMs: 3000, ...options })
    if (!data) return { kind: 'default' }
    if (data.type === 'profile') {
      return { kind: 'profile', ...data, avatarData: await fetchImageDataUrl(data.avatar) }
    }
    const faces = data.others.slice(0, MAX_FACES)
    const [hostAvatarData, faceData, mapTiles] = await Promise.all([
      data.host ? fetchImageDataUrl(data.host.avatar) : null,
      Promise.all(faces.map((user) => fetchImageDataUrl(user.avatar))),
      loadMapTiles(data.coords),
    ])
    return {
      kind: 'activity',
      ...data,
      hostAvatarData,
      faces: faces.map((user, i) => ({ name: user.name, data: faceData[i] })),
      mapTiles,
    }
  } catch {
    return { kind: 'default' }
  }
}

const FONT_SOURCES = [
  [400, 'https://cdn.jsdelivr.net/fontsource/fonts/onest@latest/latin-400-normal.woff'],
  [600, 'https://cdn.jsdelivr.net/fontsource/fonts/onest@latest/latin-600-normal.woff'],
  [700, 'https://cdn.jsdelivr.net/fontsource/fonts/onest@latest/latin-700-normal.woff'],
]

let fontPromise = null

/** Onest (the app's font) from jsdelivr; resolves to undefined on failure so the built-in font is used. */
export function loadFonts() {
  if (!fontPromise) {
    fontPromise = (async () => {
      try {
        const fonts = await Promise.all(
          FONT_SOURCES.map(async ([weight, url]) => {
            const controller = new AbortController()
            const timer = setTimeout(() => controller.abort(), 2500)
            try {
              const res = await fetch(url, { signal: controller.signal })
              if (!res.ok) throw new Error(`font ${res.status}`)
              return { name: FONT_FAMILY, data: await res.arrayBuffer(), weight, style: 'normal' }
            } finally {
              clearTimeout(timer)
            }
          }),
        )
        return fonts
      } catch {
        fontPromise = null // retry on the next request
        return undefined
      }
    })()
  }
  return fontPromise
}

/* ---------- pieces ---------- */

const SOFT_TEXT = 'rgba(255, 255, 255, 0.86)'
const TEXT_SHADOW = '0 2px 10px rgba(0, 0, 0, 0.18)'

function wordmark() {
  return h(
    'div',
    { style: { alignItems: 'center' } },
    img(ICON_DATA_URL, 52, 52, { borderRadius: 13, boxShadow: '0 4px 14px rgba(0,0,0,0.18)' }),
    h('div', {
      style: { marginLeft: 16, fontSize: 42, fontWeight: 700, color: 'white', letterSpacing: -1, textShadow: TEXT_SHADOW },
    }, 'spawn'),
  )
}

function avatar(dataUrl, name, size, ring = 0) {
  const inner = dataUrl
    ? img(dataUrl, size, size, { borderRadius: size / 2, objectFit: 'cover' })
    : h(
        'div',
        {
          style: {
            width: size,
            height: size,
            borderRadius: size / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: T.accent,
            color: 'white',
            fontSize: Math.round(size * 0.4),
            fontWeight: 600,
          },
        },
        initialsOf(name),
      )
  if (!ring) return inner
  return h('div', { style: { padding: ring, borderRadius: 999, backgroundColor: 'white' } }, inner)
}

/** White pill with the theme color as text, like the app's primary buttons on a gradient. */
function cta(text, { muted = false } = {}) {
  return h(
    'div',
    {
      style: {
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px 34px',
        borderRadius: 999,
        fontSize: 30,
        fontWeight: 700,
        backgroundColor: muted ? 'rgba(255, 255, 255, 0.25)' : 'white',
        color: muted ? 'white' : T.accent,
        boxShadow: muted ? 'none' : `0 8px 24px ${T.shadow}`,
      },
    },
    text,
  )
}

function locationPill(name) {
  return h(
    'div',
    {
      style: {
        alignItems: 'center',
        padding: '12px 24px',
        borderRadius: 999,
        backgroundColor: 'rgba(0, 0, 0, 0.18)',
        color: 'white',
        fontSize: 28,
        fontWeight: 600,
      },
    },
    `\u{1F4CD} ${truncate(name, 32)}`,
  )
}

function shell(...content) {
  return h(
    'div',
    {
      style: {
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        flexDirection: 'column',
        padding: PAD,
        fontFamily: FONT_FAMILY,
        color: 'white',
        backgroundImage: T.backdrop,
      },
    },
    ...content,
  )
}

function header(right) {
  return h(
    'div',
    { style: { alignItems: 'center', justifyContent: 'space-between', marginBottom: 30 } },
    wordmark(),
    right,
  )
}

/**
 * The people going besides the host, as [who, verb]: ["Ethan and 5 others", "are going"].
 * Empty when nobody else is in, so the card never says "0 going".
 */
export function goingLabel(names, count, isExpired) {
  if (count <= 0) return ['', '']
  const verb = isExpired ? 'went' : count === 1 ? 'is going' : 'are going'
  if (names.length === 0) return [`${count} ${count === 1 ? 'friend' : 'friends'}`, verb]
  if (count === 1) return [names[0], verb]
  if (count === 2 && names.length >= 2) return [`${names[0]} and ${names[1]}`, verb]
  const rest = count - 1
  return [`${names[0]} and ${rest} other${rest === 1 ? '' : 's'}`, verb]
}

/** Overlapping photos of the people going plus the label; nothing when only the host is in. */
function goingRow(data) {
  const count = data.otherCount || 0
  if (count <= 0) return null
  const faces = data.faces || []
  const size = 56
  const extra = count - faces.length
  const pile = [
    ...faces.map((face, i) =>
      h('div', { style: { marginLeft: i === 0 ? 0 : -16 } }, avatar(face.data, face.name, size, 4)),
    ),
    extra > 0 && faces.length > 0
      ? h(
          'div',
          {
            style: {
              marginLeft: -16,
              width: size + 8,
              height: size + 8,
              borderRadius: 999,
              backgroundColor: 'white',
              color: T.accent,
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 22,
              fontWeight: 700,
            },
          },
          `+${extra}`,
        )
      : null,
  ]
  const names = faces.map((face) => firstName(face.name)).filter(Boolean)
  const [who, verb] = goingLabel(names, count, data.isExpired)
  return h(
    'div',
    { style: { alignItems: 'center', marginTop: 20 } },
    faces.length > 0 ? h('div', { style: { alignItems: 'center', marginRight: 18 } }, ...pile) : null,
    h(
      'div',
      { style: { flexDirection: 'column', textShadow: TEXT_SHADOW } },
      h('div', { style: { fontSize: 28, fontWeight: 700, lineHeight: 1.15 } }, truncate(who, 22)),
      h('div', { style: { fontSize: 24, color: SOFT_TEXT, lineHeight: 1.2 } }, verb),
    ),
  )
}

function emojiTile(icon, size) {
  return h(
    'div',
    {
      style: {
        width: size,
        height: size,
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Math.round(size * 0.24),
        backgroundColor: 'rgba(255, 255, 255, 0.22)',
        border: '4px solid rgba(255, 255, 255, 0.35)',
        fontSize: Math.round(size * 0.5),
      },
    },
    icon || '✨',
  )
}

function mapPreview(tiles, icon) {
  const pin = 92
  const inner = MAP_SIZE - 2 * MAP_BORDER
  return h(
    'div',
    {
      style: {
        width: MAP_SIZE,
        height: MAP_SIZE,
        flexShrink: 0,
        padding: MAP_BORDER,
        borderRadius: 40,
        backgroundColor: 'rgba(255, 255, 255, 0.9)',
        boxShadow: `0 16px 40px ${T.shadow}`,
      },
    },
    h(
      'div',
      {
        style: {
          position: 'relative',
          width: inner,
          height: inner,
          borderRadius: 34,
          overflow: 'hidden',
          backgroundColor: '#E8E6E1',
        },
      },
      ...tiles.map((tile) => img(tile.data, TILE, TILE, { position: 'absolute', left: tile.x, top: tile.y })),
      // Pin: the activity's emoji in a white bubble with a theme-colored ring.
      h(
        'div',
        {
          style: {
            position: 'absolute',
            left: inner / 2 - pin / 2,
            top: inner / 2 - pin / 2,
            width: pin,
            height: pin,
            borderRadius: 999,
            backgroundColor: 'white',
            border: `6px solid ${T.accent}`,
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 44,
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.3)',
          },
        },
        icon || '\u{1F4CD}',
      ),
      h(
        'div',
        {
          style: {
            position: 'absolute',
            right: 0,
            bottom: 0,
            padding: '4px 12px',
            borderTopLeftRadius: 12,
            backgroundColor: 'rgba(255, 255, 255, 0.85)',
            color: '#444',
            fontSize: 14,
          },
        },
        '© OpenStreetMap',
      ),
    ),
  )
}

/* ---------- cards ---------- */

function defaultCard() {
  return shell(
    h(
      'div',
      { style: { flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center' } },
      img(ICON_DATA_URL, 150, 150, { borderRadius: 36, boxShadow: '0 12px 36px rgba(0,0,0,0.22)' }),
      h('div', { style: { fontSize: 110, fontWeight: 700, letterSpacing: -4, marginTop: 10, textShadow: TEXT_SHADOW } }, 'spawn'),
      h('div', { style: { fontSize: 36, color: SOFT_TEXT, marginTop: -4 } }, 'Spontaneous plans with friends.'),
      h('div', { style: { marginTop: 34 } }, cta("See who's down")),
    ),
  )
}

function activityCard(data) {
  const when = formatActivityWhen(data.startTime, data.timeZone)
  const title = truncate(data.title, 70)
  const hasMap = Array.isArray(data.mapTiles) && data.mapTiles.length > 0
  const titleSize = title.length > 40 ? 54 : title.length > 20 ? 60 : 76
  const hostName = data.host?.name

  const hostRow = hostName
    ? h(
        'div',
        { style: { alignItems: 'center', marginTop: 18 } },
        avatar(data.hostAvatarData, hostName, 44, 3),
        h('div', { style: { fontSize: 28, color: SOFT_TEXT, marginLeft: 14 } }, 'By'),
        h('div', { style: { fontSize: 28, fontWeight: 700, marginLeft: 8 } }, truncate(hostName, 26)),
      )
    : null

  const left = h(
    'div',
    { style: { flex: 1, flexDirection: 'column', justifyContent: 'space-between', marginRight: 44 } },
    h(
      'div',
      { style: { flexDirection: 'column', alignItems: 'flex-start' } },
      h(
        'div',
        {
          style: {
            display: 'block', // lineClamp only works on block elements
            fontSize: titleSize,
            fontWeight: 700,
            lineHeight: 1.08,
            letterSpacing: -1,
            lineClamp: 2,
            textShadow: TEXT_SHADOW,
          },
        },
        title,
      ),
      hostRow,
      when ? h('div', { style: { fontSize: 32, fontWeight: 600, marginTop: 14, textShadow: TEXT_SHADOW } }, when) : null,
      data.locationName ? h('div', { style: { marginTop: 22 } }, locationPill(data.locationName)) : null,
    ),
    goingRow(data),
  )

  return shell(
    header(data.isExpired ? cta('This activity has ended', { muted: true }) : cta('Spawn in')),
    h(
      'div',
      { style: { flex: 1 } },
      left,
      hasMap
        ? h('div', { style: { alignItems: 'flex-end' } }, mapPreview(data.mapTiles, data.icon))
        : h('div', { style: { alignItems: 'center' } }, emojiTile(data.icon, 300)),
    ),
  )
}

function profileCard(data) {
  const name = truncate(data.name, 40)
  const first = firstName(data.name) || data.name
  return shell(
    header(null),
    h(
      'div',
      { style: { flex: 1, alignItems: 'center' } },
      h('div', { style: { boxShadow: `0 16px 40px ${T.shadow}`, borderRadius: 999 } }, avatar(data.avatarData, data.name, 280, 10)),
      h(
        'div',
        { style: { flex: 1, flexDirection: 'column', alignItems: 'flex-start', marginLeft: 60 } },
        h(
          'div',
          {
            style: {
              display: 'block',
              fontSize: name.length > 24 ? 54 : name.length > 14 ? 64 : 80,
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: -1,
              lineClamp: 2,
              textShadow: TEXT_SHADOW,
            },
          },
          name,
        ),
        data.username
          ? h('div', { style: { fontSize: 38, fontWeight: 600, color: SOFT_TEXT, marginTop: 8 } }, `@${data.username}`)
          : null,
        data.bio
          ? h(
              'div',
              { style: { display: 'block', fontSize: 28, color: SOFT_TEXT, marginTop: 18, lineHeight: 1.35, lineClamp: 2 } },
              truncate(data.bio, 160),
            )
          : null,
        h('div', { style: { marginTop: 34 } }, cta(`Add ${truncate(first, 18)} on Spawn`)),
      ),
    ),
  )
}

/**
 * data comes from loadCardData(); anything unexpected renders the default card.
 * themeName ('green' | 'red') overrides the automatic color.
 */
export function buildCardElement(data, themeName) {
  T = themeFor(data, themeName)
  try {
    if (data?.kind === 'activity') return activityCard(data)
    if (data?.kind === 'profile') return profileCard(data)
  } catch {
    // fall through
  }
  T = themeFor(null, themeName)
  return defaultCard()
}
