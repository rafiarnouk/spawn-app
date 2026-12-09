// Production web server for getspawn.com (Railway). Replaces the Vercel setup:
// serves the Vite build from dist/ with the same routing as vercel.json and runs
// the api/ handlers in-process. (server.js is the separate local-dev auth server.)
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import compression from 'compression'
import express from 'express'

import authHandler from './api/auth.js'
import { GET as ogGet } from './api/og.js'
import shareHandler from './api/share.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(here, 'dist')
const PORT = Number(process.env.PORT) || 3000

const REVALIDATE = 'public, max-age=0, must-revalidate'
const IMMUTABLE = 'public, max-age=31536000, immutable'

/* ---------- small helpers ---------- */

// Tiny TTL + size-bounded cache; stands in for the CDN caching Vercel did in front of the functions.
function createCache(max, ttlMs) {
  const map = new Map()
  return {
    get(key) {
      const hit = map.get(key)
      if (!hit) return undefined
      if (hit.expires < Date.now()) {
        map.delete(key)
        return undefined
      }
      return hit.value
    },
    set(key, value) {
      map.delete(key)
      map.set(key, { value, expires: Date.now() + ttlMs })
      if (map.size > max) map.delete(map.keys().next().value)
    },
  }
}

// At most `limit` jobs at once (OG rendering is CPU- and memory-heavy).
function createLimiter(limit) {
  let active = 0
  const queue = []
  const next = () => {
    if (active >= limit || queue.length === 0) return
    active++
    const { fn, resolve, reject } = queue.shift()
    fn().then(resolve, reject).finally(() => {
      active--
      next()
    })
  }
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject })
      next()
    })
}

// Collects what a Vercel-style (req, res) handler writes so it can be cached and replayed.
function captureResponse() {
  const out = { status: 200, headers: {}, body: '' }
  const res = {
    setHeader(name, value) {
      out.headers[name] = value
      return res
    },
    status(code) {
      out.status = code
      return res
    },
    send(body) {
      out.body = body
      return res
    },
    json(value) {
      out.headers['Content-Type'] = 'application/json; charset=utf-8'
      out.body = JSON.stringify(value)
      return res
    },
  }
  return { res, out }
}

function replay(out, res) {
  for (const [name, value] of Object.entries(out.headers)) res.setHeader(name, value)
  res.status(out.status).send(out.body)
}

const isReadMethod = (req) => req.method === 'GET' || req.method === 'HEAD'
const methodNotAllowed = (res) => res.status(405).type('text/plain').send('Method Not Allowed')

/* ---------- app ---------- */

const app = express()
app.disable('x-powered-by')
app.enable('strict routing') // /child-safety/ is the SPA, as on Vercel
app.use(compression())

// Universal links (iOS) and app links (Android): exact files, fixed content types, no redirects.
const wellKnown = (file, contentType) => (req, res) => {
  if (!isReadMethod(req)) return methodNotAllowed(res)
  // setHeader, not res.set: Express would append "; charset=utf-8" to a Content-Type set with set().
  res.setHeader('Content-Type', contentType)
  res.set({
    'Cache-Control': 'public, max-age=3600',
    'Access-Control-Allow-Origin': '*',
  })
  return res.sendFile(path.join(DIST, '.well-known', file), { dotfiles: 'allow' })
}
app.all('/.well-known/apple-app-site-association', wellKnown('apple-app-site-association', 'application/json'))
app.all('/.well-known/assetlinks.json', wellKnown('assetlinks.json', 'application/json; charset=utf-8'))

// Static files from the build win over every rewrite, as on Vercel.
app.use(
  express.static(DIST, {
    index: false,
    redirect: false,
    cacheControl: false,
    setHeaders(res, file) {
      res.setHeader('Access-Control-Allow-Origin', '*')
      const inAssets = file.startsWith(path.join(DIST, 'assets') + path.sep)
      res.setHeader('Cache-Control', inAssets ? IMMUTABLE : REVALIDATE)
    },
  }),
)

// /api/*: only these functions exist; any other /api path falls through to the SPA like on Vercel.
const jsonBody = express.json({ limit: '100kb' })
app.all('/api/auth', (req, res, next) => {
  jsonBody(req, res, (err) => {
    if (err) return res.status(400).json({ error: 'Invalid JSON body' })
    const { res: captured, out } = captureResponse()
    return Promise.resolve(authHandler(req, captured))
      .then(() => replay(out, res))
      .catch(next)
  })
})

const shareCache = createCache(300, 5 * 60 * 1000)
async function serveShare(req, res, type, id) {
  // Same key as the handler's own input, so every spelling of one link shares an entry.
  const key = `${type}\n${id}`
  let out = shareCache.get(key)
  if (!out) {
    const captured = captureResponse()
    await shareHandler({ method: req.method, headers: req.headers, url: req.url, query: { type, id } }, captured.res)
    out = captured.out
    if (out.status === 200) shareCache.set(key, out)
  }
  // Vercel's CDN strips s-maxage before the response reaches clients; do the same.
  res.set('Cache-Control', 'public, max-age=0')
  res.set('Content-Type', out.headers['Content-Type'] ?? 'text/html; charset=utf-8')
  res.status(out.status).send(out.body)
}

app.all('/api/share', (req, res, next) => {
  const type = typeof req.query.type === 'string' ? req.query.type : ''
  const id = typeof req.query.id === 'string' ? req.query.id : ''
  serveShare(req, res, type, id).catch(next)
})

const ogCache = createCache(100, 10 * 60 * 1000)
const ogLimit = createLimiter(2)
app.all('/api/og', (req, res, next) => {
  if (!isReadMethod(req)) return methodNotAllowed(res)
  const key = req.originalUrl
  const send = (hit) => {
    res.set({ 'Content-Type': hit.type, 'Cache-Control': 'public, max-age=600' })
    if (hit.location) return res.redirect(hit.status, hit.location)
    return res.status(hit.status).send(hit.body)
  }
  const cached = ogCache.get(key)
  if (cached) return send(cached)
  return ogLimit(async () => {
    const response = await ogGet(new Request(`https://${req.headers.host ?? 'getspawn.com'}${req.originalUrl}`))
    const location = response.headers.get('location')
    if (location) return { status: response.status, location, type: 'text/plain', body: Buffer.alloc(0) }
    return {
      status: response.status,
      type: response.headers.get('content-type') ?? 'image/png',
      body: Buffer.from(await response.arrayBuffer()),
    }
  })
    .then((hit) => {
      if (hit.status === 200) ogCache.set(key, hit)
      send(hit)
    })
    .catch(next)
})

// Pretty URLs for the static pages (vercel.json rewrites).
const page = (file) => (req, res) => {
  if (!isReadMethod(req)) return methodNotAllowed(res)
  res.set({ 'Cache-Control': REVALIDATE, 'Access-Control-Allow-Origin': '*' })
  return res.sendFile(path.join(DIST, file))
}
app.all('/child-safety', page('child-safety.html'))
app.all('/plan-with-friends', page('plan-with-friends.html'))
app.all('/group-chat-alternative', page('group-chat-alternative.html'))

// Share links created by the apps. One path segment only: a trailing slash falls through to the SPA.
app.all(/^\/(activity|a|profile|p)\/([^/]+)$/, (req, res, next) => {
  const type = req.params[0] === 'activity' || req.params[0] === 'a' ? 'activity' : 'profile'
  // Raw (still percent-encoded) segment, like Vercel's :id.
  const rawId = req.path.split('/')[2]
  serveShare(req, res, type, rawId).catch(next)
})

// Everything else is the single-page app.
app.all('*', (req, res) => {
  if (!isReadMethod(req)) return methodNotAllowed(res)
  res.set({ 'Cache-Control': REVALIDATE, 'Access-Control-Allow-Origin': '*' })
  return res.sendFile(path.join(DIST, 'index.html'))
})

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('request error:', err)
  if (res.headersSent) return res.end()
  return res.status(500).type('text/plain').send('Internal Server Error')
})

const server = app.listen(PORT, () => console.log(`getspawn web listening on ${PORT}`))
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)))
}
