/* eslint-disable @typescript-eslint/no-require-imports */
'use strict'

const assert = require('assert/strict')
const { REQUEST_LIMIT, RESPONSE_LIMIT, handleRequest, validateEnvelope } = require('./index')

const MATRIX = {
  openai: {
    url: 'https://api.openai.com/v1/chat/completions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer sentinel-secret' },
  },
  cerebras: {
    url: 'https://api.cerebras.ai/v1/chat/completions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer sentinel-secret' },
  },
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': 'sentinel-secret' },
  },
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer sentinel-secret' },
  },
  grok: {
    url: 'https://api.x.ai/v1/chat/completions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer sentinel-secret' },
  },
  deepseek: {
    url: 'https://api.deepseek.com/v1/chat/completions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer sentinel-secret' },
  },
  openrouter: {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer sentinel-secret',
      'http-referer': 'https://github.com/Piwqust/lintsense',
      'x-title': 'LintSense',
    },
  },
}

function envelope(provider = 'openai', overrides = {}) {
  const contract = MATRIX[provider] || MATRIX.openai
  return Buffer.from(
    JSON.stringify({
      provider,
      url: contract.url,
      headers: contract.headers,
      body: { model: 'test-model', messages: [{ role: 'user', content: 'sentinel-prompt' }] },
      ...overrides,
    }),
  )
}

async function request(overrides = {}, fetchImpl = async () => new Response('{"ok":true}', { status: 200 }), dependencies = {}) {
  return handleRequest(
    {
      method: 'POST',
      path: '/proxy',
      origin: 'null',
      body: envelope(),
      ...overrides,
    },
    { fetchImpl, log: () => {}, ...dependencies },
  )
}

async function run() {
  assert.throws(() => validateEnvelope(envelope('anthropic')), /unknown_provider/)
  assert.throws(() => validateEnvelope(envelope('openai', { url: 'http://api.openai.com/v1/chat/completions' })), /upstream_rejected/)
  assert.throws(() => validateEnvelope(envelope('openai', { url: 'https://evil.example/v1/chat/completions' })), /upstream_rejected/)
  assert.throws(() => validateEnvelope(envelope('openai', { url: 'https://api.openai.com/v1/models' })), /upstream_rejected/)
  assert.throws(
    () => validateEnvelope(envelope('openai', { url: 'https://api.openai.com/v1/chat/completions?key=secret' })),
    /upstream_rejected/,
  )

  for (const [provider, contract] of Object.entries(MATRIX)) {
    const accepted = validateEnvelope(envelope(provider))
    assert.equal(accepted.provider, provider)
    assert.equal(accepted.target, contract.url)

    for (const [otherProvider, otherContract] of Object.entries(MATRIX)) {
      if (provider === otherProvider) continue
      assert.throws(
        () => validateEnvelope(envelope(provider, { url: otherContract.url })),
        /upstream_rejected/,
        `${provider} must reject ${otherProvider}'s URL`,
      )
    }

    assert.throws(
      () => validateEnvelope(envelope(provider, { headers: { ...contract.headers, cookie: 'bad' } })),
      /headers_rejected/,
      `${provider} must reject extra headers`,
    )
    const wrongHeaders =
      provider === 'gemini'
        ? { 'content-type': 'application/json', authorization: 'Bearer wrong-shape' }
        : { 'content-type': 'application/json', 'x-goog-api-key': 'wrong-shape' }
    assert.throws(
      () => validateEnvelope(envelope(provider, { headers: wrongHeaders })),
      /headers_rejected/,
      `${provider} must require provider-specific auth headers`,
    )
  }

  assert.equal((await request({ origin: 'https://unrelated.example' })).status, 403)
  assert.equal((await request({ origin: undefined })).status, 200)
  assert.equal((await request({ body: Buffer.alloc(REQUEST_LIMIT + 1) })).status, 413)

  let fetchOptions
  let clearedSuccessTimer = false
  await request(
    {},
    async (_url, options) => {
      fetchOptions = options
      return new Response('{"ok":true}', { status: 200 })
    },
    {
      setTimeoutImpl: () => 17,
      clearTimeoutImpl: (id) => {
        assert.equal(id, 17)
        clearedSuccessTimer = true
      },
    },
  )
  assert.equal(fetchOptions.redirect, 'manual')
  assert.equal(fetchOptions.headers.authorization, 'Bearer sentinel-secret')
  assert.equal(clearedSuccessTimer, true)

  const upstreamError = await request({}, async () => new Response('sentinel-prompt sentinel-secret', { status: 401 }))
  assert.equal(upstreamError.status, 401)
  assert.doesNotMatch(upstreamError.body.toString(), /sentinel/)

  const redirect = await request({}, async () => new Response('', { status: 302, headers: { location: 'https://evil.example' } }))
  assert.equal(redirect.status, 502)
  assert.match(redirect.body.toString(), /redirect_rejected/)
  assert.doesNotMatch(redirect.body.toString(), /evil|sentinel/)

  const large = await request(
    {},
    async () => new Response(Buffer.alloc(RESPONSE_LIMIT + 1), { status: 200, headers: { 'content-length': String(RESPONSE_LIMIT + 1) } }),
  )
  assert.equal(large.status, 502)
  assert.match(large.body.toString(), /response_too_large/)

  const timeoutBeforeHeaders = await request(
    {},
    async (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(Object.assign(new Error('secret timeout detail'), { name: 'AbortError' })))
      }),
    { timeoutMs: 1 },
  )
  assert.equal(timeoutBeforeHeaders.status, 504)
  assert.doesNotMatch(timeoutBeforeHeaders.body.toString(), /secret|prompt|authorization/i)

  let clearedBodyTimer = false
  const timeoutAfterHeaders = await request(
    {},
    async (_url, options) => {
      const stream = new ReadableStream({
        start(controller) {
          options.signal.addEventListener('abort', () => {
            controller.error(Object.assign(new Error('sentinel stalled body'), { name: 'AbortError' }))
          })
        },
      })
      return new Response(stream, { status: 200 })
    },
    {
      timeoutMs: 1,
      clearTimeoutImpl: (id) => {
        clearTimeout(id)
        clearedBodyTimer = true
      },
    },
  )
  assert.equal(timeoutAfterHeaders.status, 504)
  assert.equal(clearedBodyTimer, true)
  assert.doesNotMatch(timeoutAfterHeaders.body.toString(), /sentinel|stalled|prompt|authorization/i)

  const logs = []
  await handleRequest(
    { method: 'POST', path: '/proxy', origin: 'null', body: envelope() },
    {
      fetchImpl: async () => new Response('{"ok":true}', { status: 200 }),
      log: (entry) => logs.push(entry),
    },
  )
  assert.doesNotMatch(JSON.stringify(logs), /sentinel|authorization|prompt|api\.openai/i)

  console.log('relay tests: all pass')
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
