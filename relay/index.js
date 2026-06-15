#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */
'use strict'

const http = require('http')

const HOST = '127.0.0.1'
const PORT = 8787
const REQUEST_LIMIT = 2 * 1024 * 1024
const RESPONSE_LIMIT = 8 * 1024 * 1024
const UPSTREAM_TIMEOUT_MS = 60000

const PROVIDERS = Object.freeze({
  openai: {
    host: 'api.openai.com',
    path: (path) => path === '/v1/chat/completions',
    headers: new Set(['content-type', 'authorization']),
    requiredHeaders: new Set(['content-type', 'authorization']),
  },
  cerebras: {
    host: 'api.cerebras.ai',
    path: (path) => path === '/v1/chat/completions',
    headers: new Set(['content-type', 'authorization']),
    requiredHeaders: new Set(['content-type', 'authorization']),
  },
  gemini: {
    host: 'generativelanguage.googleapis.com',
    path: (path) => /^\/v1beta\/models\/[A-Za-z0-9._%~-]+:generateContent$/.test(path),
    headers: new Set(['content-type', 'x-goog-api-key']),
    requiredHeaders: new Set(['content-type', 'x-goog-api-key']),
  },
  groq: {
    host: 'api.groq.com',
    path: (path) => path === '/openai/v1/chat/completions',
    headers: new Set(['content-type', 'authorization']),
    requiredHeaders: new Set(['content-type', 'authorization']),
  },
  grok: {
    host: 'api.x.ai',
    path: (path) => path === '/v1/chat/completions',
    headers: new Set(['content-type', 'authorization']),
    requiredHeaders: new Set(['content-type', 'authorization']),
  },
  deepseek: {
    host: 'api.deepseek.com',
    path: (path) => path === '/v1/chat/completions',
    headers: new Set(['content-type', 'authorization']),
    requiredHeaders: new Set(['content-type', 'authorization']),
  },
  openrouter: {
    host: 'openrouter.ai',
    path: (path) => path === '/api/v1/chat/completions',
    headers: new Set(['content-type', 'authorization', 'http-referer', 'x-title']),
    requiredHeaders: new Set(['content-type', 'authorization']),
  },
})

function corsHeaders(origin) {
  return origin === 'null'
    ? {
        'access-control-allow-origin': 'null',
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
        'access-control-max-age': '600',
        vary: 'Origin',
      }
    : {}
}

function response(status, body, origin, headers = {}) {
  return {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...corsHeaders(origin),
      ...headers,
    },
    body: Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body)),
  }
}

function errorResponse(status, code, origin) {
  return response(status, { ok: false, error: code }, origin)
}

function validateOrigin(origin) {
  return origin === undefined || origin === 'null'
}

function normalizeHeaders(raw, provider) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('headers_rejected')
  const headers = {}
  for (const [name, value] of Object.entries(raw)) {
    const lower = name.toLowerCase()
    if (typeof value !== 'string' || value.length > 8192) throw new Error('headers_rejected')
    if (!provider.headers.has(lower) || Object.prototype.hasOwnProperty.call(headers, lower)) {
      throw new Error('headers_rejected')
    }
    headers[lower] = value
  }
  if (headers['content-type'] !== 'application/json') throw new Error('headers_rejected')
  for (const required of provider.requiredHeaders) {
    if (!headers[required]) throw new Error('headers_rejected')
  }
  if (headers.authorization && !headers.authorization.startsWith('Bearer ')) throw new Error('headers_rejected')
  return headers
}

function validateEnvelope(rawBody) {
  if (rawBody.length > REQUEST_LIMIT) throw Object.assign(new Error('request_too_large'), { status: 413 })
  let envelope
  try {
    envelope = JSON.parse(rawBody.toString('utf8'))
  } catch {
    throw Object.assign(new Error('invalid_envelope'), { status: 400 })
  }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw Object.assign(new Error('invalid_envelope'), { status: 400 })
  }
  const keys = Object.keys(envelope).sort()
  if (keys.join(',') !== 'body,headers,provider,url') {
    throw Object.assign(new Error('invalid_envelope'), { status: 400 })
  }
  const provider = PROVIDERS[envelope.provider]
  if (!provider) throw Object.assign(new Error('unknown_provider'), { status: 400 })
  if (typeof envelope.url !== 'string') throw Object.assign(new Error('upstream_rejected'), { status: 400 })

  let target
  try {
    target = new URL(envelope.url)
  } catch {
    throw Object.assign(new Error('upstream_rejected'), { status: 400 })
  }
  if (
    target.protocol !== 'https:' ||
    target.port ||
    target.username ||
    target.password ||
    target.hash ||
    target.search ||
    target.hostname !== provider.host ||
    !provider.path(target.pathname)
  ) {
    throw Object.assign(new Error('upstream_rejected'), { status: 400 })
  }

  let headers
  try {
    headers = normalizeHeaders(envelope.headers, provider)
  } catch {
    throw Object.assign(new Error('headers_rejected'), { status: 400 })
  }
  return {
    provider: envelope.provider,
    target: target.toString(),
    headers,
    body: JSON.stringify(envelope.body ?? {}),
  }
}

async function readLimitedResponse(upstream) {
  const declared = Number(upstream.headers.get('content-length') || 0)
  if (Number.isFinite(declared) && declared > RESPONSE_LIMIT) throw new Error('response_too_large')
  if (!upstream.body || typeof upstream.body.getReader !== 'function') {
    const buffer = Buffer.from(await upstream.arrayBuffer())
    if (buffer.length > RESPONSE_LIMIT) throw new Error('response_too_large')
    return buffer
  }
  const reader = upstream.body.getReader()
  const chunks = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > RESPONSE_LIMIT) {
      await reader.cancel()
      throw new Error('response_too_large')
    }
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks)
}

async function handleRequest(input, dependencies = {}) {
  const fetchImpl = dependencies.fetchImpl || fetch
  const log = dependencies.log || (() => {})
  const timeoutMs = dependencies.timeoutMs || UPSTREAM_TIMEOUT_MS
  const setTimeoutImpl = dependencies.setTimeoutImpl || setTimeout
  const clearTimeoutImpl = dependencies.clearTimeoutImpl || clearTimeout
  const origin = input.origin
  if (!validateOrigin(origin)) return errorResponse(403, 'origin_rejected', undefined)

  if (input.method === 'OPTIONS' && input.path === '/proxy') {
    return response(204, Buffer.alloc(0), origin)
  }
  if (input.method === 'GET' && (input.path === '/' || input.path === '/health')) {
    return response(200, { ok: true, service: 'lintsense-relay' }, origin)
  }
  if (input.method !== 'POST' || input.path !== '/proxy') {
    return errorResponse(404, 'route_not_found', origin)
  }

  let request
  try {
    request = validateEnvelope(input.body || Buffer.alloc(0))
  } catch (error) {
    const code = error instanceof Error ? error.message : 'invalid_envelope'
    return errorResponse(error.status || 400, code, origin)
  }

  const controller = new AbortController()
  const timeout = setTimeoutImpl(() => controller.abort(), timeoutMs)
  try {
    const upstream = await fetchImpl(request.target, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      redirect: 'manual',
      signal: controller.signal,
    })

    if (upstream.status >= 300 && upstream.status < 400) {
      log({ event: 'redirect_rejected', provider: request.provider, status: upstream.status })
      return errorResponse(502, 'redirect_rejected', origin)
    }
    if (!upstream.ok) {
      log({ event: 'provider_error', provider: request.provider, status: upstream.status })
      return errorResponse(upstream.status, 'provider_error', origin)
    }

    const body = await readLimitedResponse(upstream)
    log({ event: 'upstream_response', provider: request.provider, status: upstream.status })
    return response(upstream.status, body, origin, {
      'content-type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
    })
  } catch (error) {
    if (controller.signal.aborted || (error && error.name === 'AbortError')) {
      log({ event: 'upstream_timeout', provider: request.provider })
      return errorResponse(504, 'upstream_timeout', origin)
    }
    if (error && error.message === 'response_too_large') {
      log({ event: 'response_too_large', provider: request.provider })
      return errorResponse(502, 'response_too_large', origin)
    }
    log({ event: 'upstream_unavailable', provider: request.provider })
    return errorResponse(502, 'upstream_unavailable', origin)
  } finally {
    clearTimeoutImpl(timeout)
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > REQUEST_LIMIT) {
        reject(Object.assign(new Error('request_too_large'), { status: 413 }))
        req.removeAllListeners('data')
        req.resume()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function createServer(dependencies = {}) {
  return http.createServer(async (req, res) => {
    let body = Buffer.alloc(0)
    try {
      if (req.method === 'POST') body = await readBody(req)
    } catch (error) {
      const result = errorResponse(error.status || 400, 'request_too_large', req.headers.origin)
      res.writeHead(result.status, result.headers)
      res.end(result.body)
      return
    }
    const result = await handleRequest(
      {
        method: req.method,
        path: req.url,
        origin: req.headers.origin,
        body,
      },
      dependencies,
    )
    res.writeHead(result.status, result.headers)
    res.end(result.body)
  })
}

if (require.main === module) {
  const server = createServer({
    log: (entry) => console.log(new Date().toISOString(), JSON.stringify(entry)),
  })
  server.listen(PORT, HOST, () => {
    console.log(`lintsense-relay listening on http://${HOST}:${PORT}`)
  })
}

module.exports = {
  HOST,
  PORT,
  PROVIDERS,
  REQUEST_LIMIT,
  RESPONSE_LIMIT,
  UPSTREAM_TIMEOUT_MS,
  createServer,
  handleRequest,
  validateEnvelope,
}
