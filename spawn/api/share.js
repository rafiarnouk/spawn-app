import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  buildMeta,
  defaultMeta,
  fallbackHtml,
  fetchShareData,
  injectMeta,
  isValidId,
  isValidType,
} from './_lib/share.js'

// Serves the SPA's index.html with per-link Open Graph tags so link previews
// (iMessage, WhatsApp, Slack, ...) show the activity or profile being shared.
// Reached through the /activity/:id, /a/:id, /profile/:id and /p/:id rewrites.

const here = path.dirname(fileURLToPath(import.meta.url))
const TEMPLATE_PATHS = [
  path.join(process.cwd(), 'dist/index.html'),
  path.join(here, '../dist/index.html'),
  path.join(here, '../../dist/index.html'),
]

let cachedTemplate = null

async function loadTemplate(req) {
  if (cachedTemplate) return cachedTemplate

  for (const file of TEMPLATE_PATHS) {
    try {
      const html = await readFile(file, 'utf8')
      if (html.includes('<div id="root">')) {
        cachedTemplate = html
        return html
      }
    } catch {
      // try the next location
    }
  }

  const host = req.headers['x-forwarded-host'] || req.headers.host
  if (host && /^[A-Za-z0-9.-]+(:\d+)?$/.test(String(host))) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2000)
    try {
      const res = await fetch(`https://${host}/index.html`, {
        signal: controller.signal,
      })
      if (res.ok) {
        const html = await res.text()
        if (html.includes('<div id="root">')) {
          cachedTemplate = html
          return html
        }
      }
    } catch {
      // fall through to the hardcoded page
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

function readQuery(req) {
  const query = req.query ?? {}
  if (query.type && query.id) {
    return { type: String(query.type), id: String(query.id) }
  }
  try {
    const url = new URL(req.url, 'https://getspawn.com')
    return {
      type: url.searchParams.get('type') ?? '',
      id: url.searchParams.get('id') ?? '',
    }
  } catch {
    return { type: '', id: '' }
  }
}

export default async function handler(req, res) {
  const { type, id } = readQuery(req)

  let meta = defaultMeta()
  try {
    if (isValidType(type) && isValidId(id)) {
      const data = await fetchShareData(type, id, { timeoutMs: 2500 })
      meta = buildMeta(type, id, data)
    }
  } catch (error) {
    console.error('share meta error:', error)
  }

  // Every page served here is a share link (activity or profile): keep them out of search results.
  meta = { ...meta, noindex: true }

  let html
  try {
    const template = await loadTemplate(req)
    html = template ? injectMeta(template, meta) : fallbackHtml(meta)
  } catch (error) {
    console.error('share template error:', error)
    html = fallbackHtml(meta)
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader(
    'Cache-Control',
    'public, max-age=0, s-maxage=300, stale-while-revalidate=3600',
  )
  return res.status(200).send(html)
}
