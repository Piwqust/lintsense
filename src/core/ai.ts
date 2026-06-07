// Live AI backends — pure request builders + response extractors.
//
// These are deliberately side-effect-free (no `fetch`, no DOM) so they can be
// unit-tested in Node. The actual network round-trip lives in src/ui/aiClient.ts,
// which calls a builder, fetches, runs an extractor, then hands the text to the
// existing prompt.ts `parseSystem`.
//
// Platform note: a Figma plugin UI iframe has a `null` origin and Figma does NOT
// proxy requests, so an endpoint must allow null-origin CORS. Anthropic does when
// the `anthropic-dangerous-direct-browser-access` header is set; local servers
// (Ollama / LM Studio) do when the user enables permissive CORS. Hosted OpenAI /
// Cerebras block null-origin calls, so they're only reachable via a CORS-enabled
// OpenAI-compatible base URL the user supplies.

/** Providers that LintSense can call directly from the plugin iframe. */
export type LiveProvider = 'anthropic' | 'local'

export interface AIRequest {
  url: string
  headers: Record<string, string>
  body: unknown
}

/** Anthropic model ids offered in the UI (cheapest→most capable for this task). */
export const ANTHROPIC_MODELS = ['claude-haiku-4-5', 'claude-sonnet-4-6', 'claude-opus-4-8'] as const
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-4-8'

// A generous cap so a large design-system JSON never truncates. max_tokens is a
// ceiling, not a charge — you pay for tokens actually produced — and 16k stays
// within the safe non-streaming range (we use a one-shot, non-streamed request).
const MAX_TOKENS = 16000

const JSON_ONLY_SYSTEM = 'You are a precise design-systems assistant. Output only the requested minified JSON — no prose, no markdown fences.'

/** Anthropic Messages API request. The whole prompt goes in the user turn (same
 *  content the copy-paste path puts in a chat). No temperature/thinking — both are
 *  removed on Opus 4.8 and unnecessary for a structured extraction. */
export function buildAnthropicRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return {
    url: 'https://api.anthropic.com/v1/messages',
    headers: {
      'content-type': 'application/json',
      'x-api-key': opts.apiKey,
      'anthropic-version': '2023-06-01',
      // Required for browser/null-origin CORS; without it Anthropic 401s the request.
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: {
      model: opts.model || DEFAULT_ANTHROPIC_MODEL,
      max_tokens: MAX_TOKENS,
      messages: [{ role: 'user', content: prompt }],
    },
  }
}

/** Join a base URL with the OpenAI chat-completions path, tolerating a base that
 *  already ends in `/v1` (e.g. someone pastes `http://localhost:11434/v1`). */
export function openAICompatUrl(baseUrl: string): string {
  const base = (baseUrl || '').trim().replace(/\/+$/, '')
  return /\/v1$/.test(base) ? `${base}/chat/completions` : `${base}/v1/chat/completions`
}

/** OpenAI-compatible chat-completions request (Ollama, LM Studio, or any
 *  CORS-enabled OpenAI-compatible server). API key is optional (local servers
 *  usually need none). */
export function buildOpenAICompatRequest(prompt: string, opts: { baseUrl: string; apiKey?: string; model: string }): AIRequest {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (opts.apiKey) headers['Authorization'] = `Bearer ${opts.apiKey}`
  return {
    url: openAICompatUrl(opts.baseUrl),
    headers,
    body: {
      model: opts.model,
      messages: [
        { role: 'system', content: JSON_ONLY_SYSTEM },
        { role: 'user', content: prompt },
      ],
      stream: false,
      temperature: 0.2,
    },
  }
}

// --- response extraction ----------------------------------------------------

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null
}

/** Pull the assistant text out of an Anthropic Messages response. Returns null if
 *  the shape is unexpected (the caller already has the HTTP status for errors). */
export function extractAnthropicText(json: unknown): string | null {
  const obj = asRecord(json)
  if (!obj || !Array.isArray(obj.content)) return null
  for (const block of obj.content) {
    const b = asRecord(block)
    if (b && b.type === 'text' && typeof b.text === 'string') return b.text
  }
  return null
}

/** Pull the assistant text out of an OpenAI-compatible chat-completions response. */
export function extractOpenAIText(json: unknown): string | null {
  const obj = asRecord(json)
  const choices = obj && Array.isArray(obj.choices) ? obj.choices : null
  const first = choices && choices.length ? asRecord(choices[0]) : null
  const message = first ? asRecord(first.message) : null
  const content = message?.content
  // Most servers return a string; some stream-style payloads use an array of parts.
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const text = content
      .map((p) => (typeof p === 'string' ? p : (asRecord(p)?.text as string) ?? ''))
      .join('')
    return text || null
  }
  return null
}

/** A human-readable error message from an error response body, if present. */
export function extractErrorMessage(json: unknown): string | null {
  const obj = asRecord(json)
  if (!obj) return null
  const anthropic = asRecord(obj.error)
  if (anthropic && typeof anthropic.message === 'string') return anthropic.message
  if (typeof obj.error === 'string') return obj.error
  if (typeof obj.message === 'string') return obj.message
  return null
}
