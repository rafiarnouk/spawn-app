// Builds the 1200x630 link-preview card as plain satori element objects
// (no JSX in api/). Used by api/og.js and by local render scripts.
//
// The look follows the app's activity cards (ActivityCardView.swift): a full-bleed
// activity-color gradient with white Onest text, a location pill, the people going,
// and (when the activity has coordinates) a small map with the activity's pin.

import { APP_STORE_BADGE, GOOGLE_PLAY_BADGE } from './badges.js'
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
const MIN_ANONYMOUS_GOING = 3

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

// Tiles are loaded for a MAP_AREA square around the pin; each layout crops its own window from it.
const MAP_AREA = 200
const MAP_ZOOM = 15
const TILE = 256
// OpenStreetMap's tile policy asks for an identifying User-Agent and visible attribution.
const TILE_HEADERS = { 'User-Agent': 'SpawnLinkPreview/1.0 (+https://getspawn.com)' }

/** The OSM tiles that cover a size x size square centred on lat/lng, with their offsets. */
export function mapTilesFor({ lat, lng }, size = MAP_AREA, zoom = MAP_ZOOM) {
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

const SOFT_TEXT = 'rgba(255, 255, 255, 0.88)'
const TEXT_SHADOW = '0 2px 10px rgba(0, 0, 0, 0.18)'

// Previews show at roughly a quarter of their size in a phone's messages, so everything
// here is sized to stay readable at ~300pt wide: big logo, big title, huge buttons.

function wordmark(size = 84) {
  return h(
    'div',
    { style: { alignItems: 'center' } },
    img(ICON_DATA_URL, size, size, { borderRadius: Math.round(size * 0.24), boxShadow: '0 6px 18px rgba(0,0,0,0.2)' }),
    h('div', {
      style: {
        marginLeft: Math.round(size * 0.24),
        fontSize: Math.round(size * 0.92),
        fontWeight: 700,
        color: 'white',
        letterSpacing: -2,
        lineHeight: 1,
        textShadow: TEXT_SHADOW,
      },
    }, 'Spawn'),
  )
}

/** App Store + Google Play badges, so the preview reads as an app at a glance. */
function storeBadges(height = 66) {
  return h(
    'div',
    { style: { alignItems: 'center' } },
    img(APP_STORE_BADGE.src, Math.round(height * APP_STORE_BADGE.ratio), height, { borderRadius: Math.round(height * 0.16) }),
    img(GOOGLE_PLAY_BADGE.src, Math.round(height * GOOGLE_PLAY_BADGE.ratio), height, { marginLeft: 14, borderRadius: Math.round(height * 0.16) }),
  )
}

/** Logo on the left, store badges on the right. */
function topBar() {
  return h('div', { style: { alignItems: 'center', justifyContent: 'space-between' } }, wordmark(84), storeBadges())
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

// How the card asks for a tap: 'button' (big white button), 'tap' (a lighter "Tap to see"
// hint) or 'none' (the whole preview is the link anyway).
const CTA_MODES = ['button', 'tap', 'none']
let CTA = 'tap'

/** The call to action in the current CTA mode; null for 'none'. */
function bigButton(label, { width, height = 128, fontSize = 60, muted = false, grow = false } = {}) {
  if (CTA === 'none') return null
  if (CTA === 'tap') {
    return h(
      'div',
      { style: { alignItems: 'center', justifyContent: 'center', alignSelf: grow || !width ? 'stretch' : 'center', height: Math.round(height * 0.72) } },
      h(
        'div',
        {
          style: {
            alignItems: 'center',
            padding: '14px 40px',
            borderRadius: 999,
            border: '4px solid rgba(255, 255, 255, 0.7)',
            fontSize: Math.round(fontSize * 0.72),
            fontWeight: 700,
            color: 'white',
            textShadow: TEXT_SHADOW,
          },
        },
        muted ? label : 'Tap to see ›',
      ),
    )
  }
  return h(
    'div',
    {
      style: {
        ...(width ? { width } : {}),
        ...(grow ? { flex: 1 } : {}),
        height,
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 48px',
        borderRadius: 999,
        fontSize,
        fontWeight: 700,
        letterSpacing: -1,
        backgroundColor: muted ? 'rgba(255, 255, 255, 0.25)' : 'white',
        color: muted ? 'white' : T.accent,
        boxShadow: muted ? 'none' : `0 12px 32px ${T.shadow}`,
      },
    },
    label,
  )
}

function shell(style, ...content) {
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
        ...style,
      },
    },
    ...content,
  )
}

function text(value, style) {
  return h('div', { style: { textShadow: TEXT_SHADOW, ...style } }, value)
}

function clampText(value, style) {
  // lineClamp only works on block elements
  return h('div', { style: { display: 'block', lineClamp: 2, textShadow: TEXT_SHADOW, ...style } }, value)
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

/** Overlapping photos of the people going (null when nobody besides the host is in). */
function facePile(data, size = 72, max = MAX_FACES) {
  const count = data.otherCount || 0
  const faces = (data.faces || []).slice(0, max)
  if (count <= 0 || faces.length === 0) return null
  const overlap = Math.round(size * 0.28)
  const extra = count - faces.length
  return h(
    'div',
    { style: { alignItems: 'center' } },
    ...faces.map((face, i) =>
      h('div', { style: { marginLeft: i === 0 ? 0 : -overlap } }, avatar(face.data, face.name, size, 4)),
    ),
    extra > 0
      ? h(
          'div',
          {
            style: {
              marginLeft: -overlap,
              width: size + 8,
              height: size + 8,
              borderRadius: 999,
              backgroundColor: 'white',
              color: T.accent,
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: Math.round(size * 0.4),
              fontWeight: 700,
            },
          },
          `+${extra}`,
        )
      : null,
  )
}

/** Face pile plus "Ethan and 5 others / are going"; null when only the host is in. */
function goingBlock(data, { size = 72, fontSize = 40, stacked = true, max = MAX_FACES } = {}) {
  const count = data.otherCount || 0
  const names = (data.faces || []).map((face) => firstName(face.name)).filter(Boolean)
  // Named people sell it; a bare "1 friend is going" doesn't, so a count alone needs 3+.
  if (count <= 0 || (names.length === 0 && count < MIN_ANONYMOUS_GOING)) return null
  const [who, verb] = goingLabel(names, count, data.isExpired)
  const pile = facePile(data, size, max)
  const label = stacked
    ? h(
        'div',
        { style: { flexDirection: 'column' } },
        text(truncate(who, 22), { fontSize, fontWeight: 700, lineHeight: 1.1 }),
        text(verb, { fontSize: Math.round(fontSize * 0.8), color: SOFT_TEXT, lineHeight: 1.15 }),
      )
    : text(`${truncate(who, 22)} ${verb}`, { fontSize, fontWeight: 700 })
  return h(
    'div',
    { style: { alignItems: 'center' } },
    pile ? h('div', { style: { marginRight: 20 } }, pile) : null,
    label,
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
        borderRadius: Math.round(size * 0.26),
        backgroundColor: 'rgba(255, 255, 255, 0.22)',
        border: '3px solid rgba(255, 255, 255, 0.35)',
        fontSize: Math.round(size * 0.56),
      },
    },
    icon || '✨',
  )
}

/** A window onto the loaded map tiles, centred on the pin. */
function mapBox(tiles, icon, { width, height, radius = 32, border = 5, pin = 76, attribution = true }) {
  const innerW = width - 2 * border
  const innerH = height - 2 * border
  const dx = Math.round((MAP_AREA - innerW) / 2)
  const dy = Math.round((MAP_AREA - innerH) / 2)
  return h(
    'div',
    {
      style: {
        width,
        height,
        flexShrink: 0,
        padding: border,
        borderRadius: radius,
        backgroundColor: border ? 'rgba(255, 255, 255, 0.9)' : 'transparent',
        boxShadow: border ? `0 14px 36px ${T.shadow}` : 'none',
      },
    },
    h(
      'div',
      {
        style: {
          position: 'relative',
          width: innerW,
          height: innerH,
          borderRadius: Math.max(0, radius - border),
          overflow: 'hidden',
          backgroundColor: '#E8E6E1',
        },
      },
      ...tiles.map((tile) => img(tile.data, TILE, TILE, { position: 'absolute', left: tile.x - dx, top: tile.y - dy })),
      h(
        'div',
        {
          style: {
            position: 'absolute',
            left: innerW / 2 - pin / 2,
            top: innerH / 2 - pin / 2,
            width: pin,
            height: pin,
            borderRadius: 999,
            backgroundColor: 'white',
            border: `${Math.round(pin * 0.07)}px solid ${T.accent}`,
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: Math.round(pin * 0.48),
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.3)',
          },
        },
        icon || '\u{1F4CD}',
      ),
      attribution
        ? h(
            'div',
            {
              style: {
                position: 'absolute',
                right: 0,
                bottom: 0,
                padding: '3px 10px',
                borderTopLeftRadius: 10,
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                color: '#444',
                fontSize: 13,
              },
            },
            '© OpenStreetMap',
          )
        : null,
    ),
  )
}

/** Map when the activity has one, else the emoji tile, at the same size. */
function placeVisual(data, size, opts = {}) {
  const hasMap = Array.isArray(data.mapTiles) && data.mapTiles.length > 0
  return hasMap
    ? mapBox(data.mapTiles, data.icon, { width: size, height: size, ...opts })
    : emojiTile(data.icon, size)
}

function activityFacts(data) {
  return {
    title: truncate(data.title, 60),
    when: formatActivityWhen(data.startTime, data.timeZone),
    place: data.locationName ? truncate(data.locationName, 30) : '',
    buttonText: data.isExpired ? 'Activity ended' : 'Spawn in',
    muted: data.isExpired,
  }
}

/* ---------- activity ---------- */

/** Logo, then a small map (or the emoji) beside a big title, then who's going and the call to action. */
function activityCard(data) {
  const f = activityFacts(data)
  const going = goingBlock(data, { size: 66, fontSize: 34, max: 3 })
  return shell(
    { padding: 48 },
    topBar(),
    h(
      'div',
      { style: { flex: 1, alignItems: 'center', marginTop: 12, marginBottom: 20 } },
      placeVisual(data, 190, { pin: 64, attribution: false }),
      h(
        'div',
        { style: { flex: 1, flexDirection: 'column', marginLeft: 36 } },
        clampText(f.title, { fontSize: f.title.length > 26 ? 66 : 80, fontWeight: 700, lineHeight: 1.04, letterSpacing: -2 }),
        text([f.when, f.place && `\u{1F4CD} ${f.place}`].filter(Boolean).join('   '), { fontSize: 34, fontWeight: 600, color: SOFT_TEXT, marginTop: 10 }),
      ),
    ),
    h(
      'div',
      { style: { alignItems: 'center', justifyContent: going ? 'space-between' : 'center' } },
      going,
      bigButton(f.buttonText, { muted: f.muted, height: 132, fontSize: 64, ...(going ? { width: 520 } : { grow: true }) }),
    ),
  )
}


/* ---------- profile ---------- */

// [key, label, minimum worth showing]. A low number reads as "nobody uses
// this", so anything under its minimum is left off the card.
const STAT_LABELS = [
  ['spawnsMade', 'Spawns', 3],
  ['spawnsJoined', 'Joined', 3],
  ['peopleMet', 'People met', 5],
]

/** Stats worth showing as [number, label]; low numbers are left out entirely. */
export function profileStats(stats) {
  if (!stats || typeof stats !== 'object') return []
  return STAT_LABELS.map(([key, label, min]) => {
    const n = Number(stats[key])
    return Number.isFinite(n) && n >= min ? [n, label] : null
  }).filter(Boolean)
}

function statBlock([n, label]) {
  return h(
    'div',
    { style: { flexDirection: 'column', marginRight: 40 } },
    text(String(n), { fontSize: 50, fontWeight: 700, lineHeight: 1 }),
    text(label, { fontSize: 26, color: SOFT_TEXT, marginTop: 4 }),
  )
}

function interestPill(label) {
  return h(
    'div',
    {
      style: {
        alignItems: 'center',
        padding: '10px 26px',
        marginRight: 14,
        borderRadius: 999,
        backgroundColor: 'rgba(255, 255, 255, 0.22)',
        border: '2px solid rgba(255, 255, 255, 0.35)',
        fontSize: 32,
        fontWeight: 600,
        color: 'white',
      },
    },
    truncate(label, 18),
  )
}

function profileCard(data) {
  const name = truncate(data.name, 30)
  const first = firstName(data.name) || data.name
  const stats = profileStats(data.stats)
  const interests = (data.interests || []).slice(0, 3)
  const cta = bigButton(`Add ${truncate(first, 14)} on Spawn`, {
    height: 132,
    fontSize: 60,
    ...(interests.length ? { width: 520 } : { grow: true }),
  })
  return shell(
    { padding: 48 },
    topBar(),
    h(
      'div',
      { style: { flex: 1, alignItems: 'center', marginTop: 12, marginBottom: 16 } },
      avatar(data.avatarData, data.name, 196, 7),
      h(
        'div',
        { style: { flex: 1, flexDirection: 'column', marginLeft: 40 } },
        clampText(name, { fontSize: name.length > 18 ? 64 : 80, fontWeight: 700, lineHeight: 1.04, letterSpacing: -2 }),
        data.username ? text(`@${data.username}`, { fontSize: 36, fontWeight: 600, color: SOFT_TEXT, marginTop: 4 }) : null,
        stats.length
          ? h('div', { style: { marginTop: 18 } }, ...stats.map(statBlock))
          : data.bio
            ? clampText(truncate(data.bio, 90), { fontSize: 30, color: SOFT_TEXT, marginTop: 14, lineHeight: 1.3 })
            : null,
      ),
    ),
    interests.length || cta
      ? h(
          'div',
          { style: { alignItems: 'center', justifyContent: interests.length ? 'space-between' : 'center' } },
          interests.length ? h('div', { style: { alignItems: 'center' } }, ...interests.map(interestPill)) : null,
          cta,
        )
      : null,
  )
}

function defaultCard() {
  return shell(
    { alignItems: 'center', justifyContent: CTA === 'none' ? 'center' : 'space-between', padding: 52 },
    CTA === 'none' ? null : h('div', { style: { height: 8 } }),
    h(
      'div',
      { style: { flexDirection: 'column', alignItems: 'center' } },
      wordmark(150),
      text('Spontaneous plans with friends.', { fontSize: 44, color: SOFT_TEXT, marginTop: 18 }),
      h('div', { style: { marginTop: 30 } }, storeBadges(80)),
    ),
    bigButton("See who's down", { width: 760, height: 132, fontSize: 62 }),
  )
}

/**
 * data comes from loadCardData(); anything unexpected renders the default card.
 * themeName ('green' | 'red') overrides the automatic color; cta is 'tap' (default),
 * 'button' or 'none'.
 */
export function buildCardElement(data, themeName, cta = 'tap') {
  CTA = CTA_MODES.includes(cta) ? cta : 'tap'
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
