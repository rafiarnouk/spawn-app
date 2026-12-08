import { ImageResponse } from '@vercel/og'

import {
  buildCardElement,
  CARD_HEIGHT,
  CARD_WIDTH,
  loadCardData,
  loadFonts,
} from './_lib/card.js'
import { SITE_URL } from './_lib/share.js'

// Dynamic 1200x630 link-preview image: /api/og?type=activity|profile&id=<share code or uuid>
// (optional &theme=green|red to force a color, &cta=tap|button|none for the call to action).
// Any problem renders the default Spawn brand card instead of an error.

// Node runtime: the Edge runtime refuses to compile @vercel/og's WebAssembly for plain api/ functions.

const CACHE_CONTROL =
  'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400'

async function render(element, fonts) {
  const response = new ImageResponse(element, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    emoji: 'twemoji',
    ...(fonts ? { fonts } : {}),
    headers: { 'Cache-Control': CACHE_CONTROL },
  })
  // ImageResponse renders lazily; reading the body here surfaces render errors
  // so we can fall back instead of streaming a broken response.
  const body = await response.arrayBuffer()
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': CACHE_CONTROL,
    },
  })
}

export async function GET(request) {
  // Fonts and backend data are independent, so fetch them together.
  const fontsPromise = loadFonts().catch(() => undefined)

  const attempts = []
  let fonts
  let theme
  let cta
  try {
    const { searchParams } = new URL(request.url)
    theme = searchParams.get('theme') ?? undefined
    cta = searchParams.get('cta') ?? undefined
    const [data, loadedFonts] = await Promise.all([
      loadCardData(searchParams.get('type') ?? '', searchParams.get('id') ?? ''),
      fontsPromise,
    ])
    fonts = loadedFonts
    attempts.push([buildCardElement(data, theme, cta), fonts])
  } catch (error) {
    console.error('og data error:', error)
    fonts = await fontsPromise
  }
  const fallback = buildCardElement({ kind: 'default' }, theme, cta)
  attempts.push([fallback, fonts], [fallback, undefined])

  for (const [element, attemptFonts] of attempts) {
    try {
      return await render(element, attemptFonts)
    } catch (error) {
      console.error('og render error:', error)
    }
  }

  // Last resort: never a 500, just point at the static app icon.
  return Response.redirect(`${SITE_URL}/spawn-icon-512.png`, 302)
}
