// M2 — Consult AI. The copy-paste and Cerebras paths must funnel through one
// validation boundary. These cover the Cerebras relay client as pure logic: the
// loopback proxy payload, OpenAI-compatible text extraction, relay/HTTP error
// mapping, and the full generate() flow with an injected fetch. No live upstream
// call and no relay process are ever started in automation.

import {
  buildCerebrasProxyRequest,
  CEREBRAS_NETWORK_ERROR,
  CEREBRAS_PROXY_URL,
  extractCerebrasText,
  generateWithCerebras,
  mapCerebrasError,
} from '../src/v3/ai/cerebras'
import { buildSystemPrompt } from '../src/v3/ai/prompt'
import { parseSystem } from '../src/v3/ai/parse'
import { RELAY_URL } from '../src/core/ai'
import type { Inventory } from '../src/shared/types'

type Check = (name: string, cond: boolean, detail?: string) => void

// A small but real inventory so buildSystemPrompt has something to serialize.
const inventory: Inventory = {
  meta: { pageName: 'Demo', nodesScanned: 4, scope: 'page' },
  colors: [
    { id: 'c0', hex: '#2d6cdf', opacity: 1, usage: { fill: 10, stroke: 0, text: 0 }, samples: ['Button'] },
    { id: 'c1', hex: '#ffffff', opacity: 1, usage: { fill: 30, stroke: 0, text: 0 }, samples: ['Bg'] },
  ],
  type: [
    {
      id: 't0',
      fontFamily: 'Inter',
      fontStyle: 'Regular',
      fontSize: 16,
      lineHeight: { unit: 'PIXELS', value: 24 },
      letterSpacing: { unit: 'PERCENT', value: 0 },
      textCase: 'ORIGINAL',
      textDecoration: 'NONE',
      usage: 40,
      samples: ['Body'],
    },
  ],
}

// A well-formed OpenAI-compatible reply whose assistant content is a valid system.
const VALID_SYSTEM_JSON =
  '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf","fromIds":["c0"]}],"semanticColors":[{"name":"brand/primary","alias":"blue/500"}],"fontFamilies":[{"key":"inter","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","fromIds":["t0"],"familyKey":"inter","weightKey":"regular","sizeKey":"md"}]}'

function openAIReply(content: string): unknown {
  return { choices: [{ message: { role: 'assistant', content } }] }
}

// A fetch stand-in that resolves to a Response-shaped object. No network touched.
function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async () =>
    ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(body),
    }) as Response) as unknown as typeof fetch
}

type RelayEnvelope = {
  provider?: string
  url?: string
  headers?: Record<string, string>
  body?: { model?: string; messages?: { role: string; content: string }[] }
}

export async function runV3ConsultChecks(check: Check) {
  // --- proxy payload: the plugin only ever talks to the loopback relay --------
  const request = buildCerebrasProxyRequest('PROMPT', 'sk-secret', 'llama-3.3-70b')
  check('v3 consult: proxy posts to the loopback relay only', request.url === CEREBRAS_PROXY_URL && request.url === `${RELAY_URL}/proxy`)
  const envelope = request.body as RelayEnvelope
  check('v3 consult: relay envelope names the cerebras provider', envelope.provider === 'cerebras')
  check('v3 consult: relay carries the real Cerebras upstream url', envelope.url === 'https://api.cerebras.ai/v1/chat/completions')
  check(
    'v3 consult: the key rides the forwarded auth header, never the relay url',
    envelope.headers?.authorization === 'Bearer sk-secret' && !request.url.includes('sk-secret'),
  )
  check(
    'v3 consult: the chosen model and prompt reach the upstream body',
    envelope.body?.model === 'llama-3.3-70b' && (envelope.body?.messages ?? []).some((message) => message.content === 'PROMPT'),
  )

  // --- text extraction --------------------------------------------------------
  check('v3 consult: extracts assistant text from an OpenAI-compatible reply', extractCerebrasText(openAIReply('hello')) === 'hello')
  check('v3 consult: returns null when the reply has no choices', extractCerebrasText({ choices: [] }) === null)
  check('v3 consult: returns null for non-object junk', extractCerebrasText('nope') === null)

  // --- error mapping ----------------------------------------------------------
  check('v3 consult: 401 maps to an auth message', /api key/i.test(mapCerebrasError(401, {})))
  check('v3 consult: 429 maps to a rate-limit message', /rate limit/i.test(mapCerebrasError(429, {})))
  check('v3 consult: 5xx maps to a retry message', /try again/i.test(mapCerebrasError(503, {})))
  check(
    'v3 consult: a relay upstream_timeout maps to a timeout message',
    /timed out/i.test(mapCerebrasError(504, { error: 'upstream_timeout' })),
  )
  check(
    'v3 consult: an upstream_rejected code maps to the relay-contract message',
    /relay rejected/i.test(mapCerebrasError(400, { error: 'upstream_rejected' })),
  )

  // --- generate(): the full client flow with an injected fetch ----------------
  const prompt = buildSystemPrompt(inventory)
  const blankKey = await generateWithCerebras(prompt, '   ', 'llama-3.3-70b', { fetchImpl: fakeFetch(200, openAIReply(VALID_SYSTEM_JSON)) })
  check('v3 consult: a blank key is refused before any request', !blankKey.ok && /api key/i.test(blankKey.error))

  const ok = await generateWithCerebras(prompt, 'sk-secret', 'llama-3.3-70b', { fetchImpl: fakeFetch(200, openAIReply(VALID_SYSTEM_JSON)) })
  check('v3 consult: a well-formed reply yields the raw assistant text', ok.ok && ok.text === VALID_SYSTEM_JSON)

  const httpError = await generateWithCerebras(prompt, 'sk-secret', 'llama-3.3-70b', {
    fetchImpl: fakeFetch(401, { error: { message: 'bad key' } }),
  })
  check('v3 consult: an HTTP error maps to an actionable message', !httpError.ok && /api key/i.test(httpError.error))

  const malformed = await generateWithCerebras(prompt, 'sk-secret', 'llama-3.3-70b', { fetchImpl: fakeFetch(200, { choices: [] }) })
  check('v3 consult: a malformed 200 reply is reported, not parsed as empty', !malformed.ok && /malformed/i.test(malformed.error))

  const offline = (async () => {
    throw new TypeError('Failed to fetch')
  }) as unknown as typeof fetch
  const down = await generateWithCerebras(prompt, 'sk-secret', 'llama-3.3-70b', { fetchImpl: offline })
  check('v3 consult: an unreachable relay maps to the run-the-relay hint', !down.ok && down.error === CEREBRAS_NETWORK_ERROR)

  // Cancel mid-flight: aborting the caller's signal while the request is open
  // must surface as a cancellation, not a scary network/timeout error.
  const cancelController = new AbortController()
  const cancelFetch = (async () => {
    cancelController.abort()
    const error = new Error('The operation was aborted.')
    error.name = 'AbortError'
    throw error
  }) as unknown as typeof fetch
  const cancelled = await generateWithCerebras(prompt, 'sk-secret', 'llama-3.3-70b', {
    fetchImpl: cancelFetch,
    signal: cancelController.signal,
  })
  check('v3 consult: an aborted generation reports cancellation, not an error', !cancelled.ok && /cancel/i.test(cancelled.error))

  // --- the shared boundary: Cerebras text parses exactly like a pasted reply --
  check(
    'v3 consult: Cerebras output crosses the same parser as copy-paste',
    ok.ok === true && parseSystem(ok.text).ok && parseSystem(VALID_SYSTEM_JSON).ok,
  )
}
