// Builds the 1200x630 link-preview card as plain satori element objects
// (no JSX in api/). Used by api/og.js and by local render scripts.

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

const PURPLE = '#8693FF'
const VIOLET = '#A855F7'
const INK = '#2B2B4A'
const MUTED = '#6B6B8D'
const TINT = '#EFF1FE'
const FONT_FAMILY = 'Poppins'

/** Tiny element builder: h('div', { style }, child, child...). */
function h(type, props = {}, ...children) {
  const { style = {}, ...rest } = props
  const kids = children.flat().filter((c) => c !== null && c !== undefined && c !== false)
  return {
    type,
    props: {
      ...rest,
      style: { display: 'flex', ...style },
      ...(kids.length === 0 ? {} : { children: kids.length === 1 ? kids[0] : kids }),
    },
  }
}

function img(src, size, style = {}) {
  return {
    type: 'img',
    props: { src, width: size, height: size, style: { width: size, height: size, ...style } },
  }
}

/* ---------- data loading ---------- */

const MAX_IMAGE_BYTES = 1_500_000

function toBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

/** Fetches a remote image as a data URL; null on any problem. */
export async function fetchImageDataUrl(url, timeoutMs = 2000) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal })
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
    const hostAvatar = data.host ? await fetchImageDataUrl(data.host.avatar) : null
    return { kind: 'activity', ...data, hostAvatarData: hostAvatar }
  } catch {
    return { kind: 'default' }
  }
}

const FONT_SOURCES = [
  [400, 'https://cdn.jsdelivr.net/fontsource/fonts/poppins@latest/latin-400-normal.woff'],
  [600, 'https://cdn.jsdelivr.net/fontsource/fonts/poppins@latest/latin-600-normal.woff'],
  [700, 'https://cdn.jsdelivr.net/fontsource/fonts/poppins@latest/latin-700-normal.woff'],
]

let fontPromise = null

/** Poppins (the web app's font) from jsdelivr; resolves to undefined on failure so the built-in font is used. */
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

function wordmark(size) {
  return h(
    'div',
    { style: { alignItems: 'center' } },
    img(ICON_DATA_URL, size, { borderRadius: Math.round(size * 0.24) }),
    h('div', {
      style: { marginLeft: Math.round(size * 0.3), fontSize: Math.round(size * 0.82), fontWeight: 700, color: PURPLE, letterSpacing: -1 },
    }, 'spawn'),
  )
}

function avatar(dataUrl, name, size) {
  if (dataUrl) {
    return img(dataUrl, size, { borderRadius: size / 2, objectFit: 'cover' })
  }
  return h(
    'div',
    {
      style: {
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: `linear-gradient(135deg, ${PURPLE}, ${VIOLET})`,
        color: 'white',
        fontSize: Math.round(size * 0.4),
        fontWeight: 600,
      },
    },
    initialsOf(name),
  )
}

function pill(text, { filled = true } = {}) {
  return h(
    'div',
    {
      style: {
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px 40px',
        borderRadius: 999,
        fontSize: 32,
        fontWeight: 600,
        ...(filled
          ? { backgroundImage: `linear-gradient(90deg, ${PURPLE}, ${VIOLET})`, color: 'white' }
          : { backgroundColor: '#F0F0F6', color: MUTED }),
      },
    },
    text,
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
        padding: 44,
        fontFamily: FONT_FAMILY,
        color: INK,
        backgroundImage: 'radial-gradient(circle at 25% 50%, #EFF1FE, #C0C7FF)',
      },
    },
    ...content,
  )
}

function whiteCard(style, ...content) {
  return h(
    'div',
    {
      style: {
        flex: 1,
        backgroundColor: 'white',
        borderRadius: 48,
        boxShadow: '0 20px 60px rgba(134, 147, 255, 0.35)',
        ...style,
      },
    },
    ...content,
  )
}

/* ---------- cards ---------- */

function defaultCard() {
  return shell(
    whiteCard(
      { flexDirection: 'column', alignItems: 'center', justifyContent: 'center' },
      img(ICON_DATA_URL, 168, { borderRadius: 40 }),
      h('div', { style: { fontSize: 96, fontWeight: 700, color: PURPLE, letterSpacing: -3, marginTop: 12 } }, 'spawn'),
      h('div', { style: { fontSize: 36, color: MUTED } }, 'Spontaneous plans with friends.'),
      h('div', { style: { marginTop: 32 } }, pill("See who's down")),
    ),
  )
}

function activityCard(data) {
  const when = formatActivityWhen(data.startTime, data.timeZone)
  const title = truncate(data.title, 80)
  const titleSize = title.length > 34 ? 52 : 60
  const hostName = data.host?.name
  const going = data.participantCount > 0 ? `${data.participantCount} going` : ''

  const details = [
    when
      ? h('div', { style: { fontSize: 36, fontWeight: 600, color: PURPLE, marginTop: 20 } }, when)
      : null,
    data.locationName
      ? h(
          'div',
          { style: { fontSize: 32, color: MUTED, marginTop: 10, maxWidth: 700 } },
          `\u{1F4CD} ${truncate(data.locationName, 50)}`,
        )
      : null,
  ]

  const hostRow = hostName
    ? h(
        'div',
        { style: { alignItems: 'center' } },
        avatar(data.hostAvatarData, hostName, 64),
        h(
          'div',
          { style: { flexDirection: 'column', marginLeft: 18 } },
          h('div', { style: { fontSize: 28, fontWeight: 600, color: INK } }, `Hosted by ${truncate(firstName(hostName) || hostName, 24)}`),
          going ? h('div', { style: { fontSize: 24, color: MUTED } }, going) : null,
        ),
      )
    : h('div', { style: { fontSize: 28, color: MUTED } }, going)

  return shell(
    h('div', { style: { alignItems: 'center', marginBottom: 24, marginLeft: 8 } }, wordmark(56)),
    whiteCard(
      { padding: 52, alignItems: 'center' },
      h(
        'div',
        {
          style: {
            width: 240,
            height: 240,
            flexShrink: 0,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 64,
            backgroundColor: TINT,
            fontSize: 140,
          },
        },
        data.icon || '✨',
      ),
      h(
        'div',
        { style: { flex: 1, flexDirection: 'column', justifyContent: 'space-between', alignSelf: 'stretch', marginLeft: 52 } },
        h(
          'div',
          { style: { flexDirection: 'column' } },
          h(
            'div',
            {
              style: {
                display: 'block', // lineClamp only works on block elements
                fontSize: titleSize,
                fontWeight: 700,
                lineHeight: 1.12,
                color: INK,
                lineClamp: 2,
              },
            },
            title,
          ),
          ...details,
        ),
        h(
          'div',
          { style: { alignItems: 'center', justifyContent: 'space-between' } },
          hostRow,
          data.isExpired ? pill('This activity has ended', { filled: false }) : pill('Spawn in'),
        ),
      ),
    ),
  )
}

function profileCard(data) {
  const name = truncate(data.name, 40)
  const first = firstName(data.name) || data.name
  return shell(
    h('div', { style: { alignItems: 'center', marginBottom: 24, marginLeft: 8 } }, wordmark(56)),
    whiteCard(
      { padding: 52, alignItems: 'center' },
      h(
        'div',
        {
          style: {
            padding: 10,
            borderRadius: 999,
            backgroundImage: `linear-gradient(135deg, ${PURPLE}, ${VIOLET})`,
          },
        },
        h('div', { style: { padding: 8, borderRadius: 999, backgroundColor: 'white' } }, avatar(data.avatarData, data.name, 244)),
      ),
      h(
        'div',
        { style: { flex: 1, flexDirection: 'column', justifyContent: 'space-between', alignSelf: 'stretch', marginLeft: 56 } },
        h(
          'div',
          { style: { flexDirection: 'column' } },
          h(
            'div',
            { style: { display: 'block', fontSize: name.length > 24 ? 48 : name.length > 14 ? 56 : 72, fontWeight: 700, lineHeight: 1.1, color: INK, lineClamp: 2 } },
            name,
          ),
          data.username
            ? h('div', { style: { fontSize: 38, fontWeight: 600, color: PURPLE, marginTop: 6 } }, `@${data.username}`)
            : null,
          data.bio
            ? h(
                'div',
                { style: { display: 'block', fontSize: 28, color: MUTED, marginTop: 20, lineHeight: 1.35, lineClamp: 2 } },
                truncate(data.bio, 200),
              )
            : null,
        ),
        h('div', { style: { alignItems: 'center' } }, pill(`Add ${truncate(first, 20)} on Spawn`)),
      ),
    ),
  )
}

/** data comes from loadCardData(); anything unexpected renders the default card. */
export function buildCardElement(data) {
  try {
    if (data?.kind === 'activity') return activityCard(data)
    if (data?.kind === 'profile') return profileCard(data)
  } catch {
    // fall through
  }
  return defaultCard()
}
