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
// Cerebras / Gemini / Groq / Grok / DeepSeek / OpenRouter block null-origin
// calls — they are reachable either via the user's own CORS-enabled base URL OR
// via the optional Node relay shipped in `relay/` (listens on :8787).

/** Providers that LintSense can call directly from the plugin iframe. */
export type LiveProvider =
  | 'anthropic'
  | 'openai'
  | 'cerebras'
  | 'gemini'
  | 'groq'
  | 'grok'
  | 'deepseek'
  | 'openrouter'
  | 'local'

export interface AIRequest {
  url: string
  headers: Record<string, string>
  body: unknown
}

/** Anthropic model ids offered in the UI (cheapest→most capable for this task). */
export const ANTHROPIC_MODELS = ['claude-haiku-4-5', 'claude-sonnet-4-6', 'claude-opus-4-8'] as const
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-4-8'

/** Curated model lists per hosted provider (frozen at ship; users can override
 *  via the free-text "model" field if they need a newer one). */
export const OPENAI_MODELS = ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'o4-mini'] as const
export const DEFAULT_OPENAI_MODEL = 'gpt-4o'

export const CEREBRAS_MODELS = ['llama-3.3-70b', 'llama3.1-8b', 'llama-4-scout-17b-16e-instruct', 'qwen-3-32b'] as const
export const DEFAULT_CEREBRAS_MODEL = 'llama-3.3-70b'

export const GEMINI_MODELS = ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-pro'] as const
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-pro'

export const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768', 'gemma2-9b-it'] as const
export const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile'

export const GROK_MODELS = ['grok-4', 'grok-3', 'grok-3-mini', 'grok-2-1212'] as const
export const DEFAULT_GROK_MODEL = 'grok-4'

export const DEEPSEEK_MODELS = ['deepseek-chat', 'deepseek-reasoner'] as const
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat'

export const OPENROUTER_MODELS = [
  'anthropic/claude-sonnet-4',
  'openai/gpt-4o',
  'google/gemini-2.5-pro',
  'meta-llama/llama-3.3-70b-instruct',
  'deepseek/deepseek-chat',
  'x-ai/grok-4',
] as const
export const DEFAULT_OPENROUTER_MODEL = 'openai/gpt-4o'

/** Display label + default model for each live provider — consumed by the UI. */
export const PROVIDER_META: Record<LiveProvider, { label: string; models: readonly string[]; defaultModel: string; needsKey: boolean; needsBaseUrl: boolean }> = {
  anthropic: { label: 'Anthropic', models: ANTHROPIC_MODELS, defaultModel: DEFAULT_ANTHROPIC_MODEL, needsKey: true, needsBaseUrl: false },
  openai: { label: 'OpenAI', models: OPENAI_MODELS, defaultModel: DEFAULT_OPENAI_MODEL, needsKey: true, needsBaseUrl: false },
  cerebras: { label: 'Cerebras', models: CEREBRAS_MODELS, defaultModel: DEFAULT_CEREBRAS_MODEL, needsKey: true, needsBaseUrl: false },
  gemini: { label: 'Google Gemini', models: GEMINI_MODELS, defaultModel: DEFAULT_GEMINI_MODEL, needsKey: true, needsBaseUrl: false },
  groq: { label: 'Groq', models: GROQ_MODELS, defaultModel: DEFAULT_GROQ_MODEL, needsKey: true, needsBaseUrl: false },
  grok: { label: 'xAI Grok', models: GROK_MODELS, defaultModel: DEFAULT_GROK_MODEL, needsKey: true, needsBaseUrl: false },
  deepseek: { label: 'DeepSeek', models: DEEPSEEK_MODELS, defaultModel: DEFAULT_DEEPSEEK_MODEL, needsKey: true, needsBaseUrl: false },
  openrouter: { label: 'OpenRouter', models: OPENROUTER_MODELS, defaultModel: DEFAULT_OPENROUTER_MODEL, needsKey: true, needsBaseUrl: false },
  local: { label: 'Local (OpenAI-compatible)', models: [], defaultModel: '', needsKey: false, needsBaseUrl: true },
}

// A generous cap so a large design-system JSON never truncates. max_tokens is a
// ceiling, not a charge — you pay for tokens actually produced — and 16k stays
// within the safe non-streaming range (we use a one-shot, non-streamed request).
const MAX_TOKENS = 16000

export const JSON_ONLY_SYSTEM = 'You are a precise design-systems assistant. Output only the requested minified JSON — no prose, no markdown fences.'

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

/** Build a generic OpenAI-compatible chat-completions body. Shared across local,
 *  OpenAI, Cerebras, Groq, Grok, DeepSeek, OpenRouter — they all speak this. */
function openAICompatBody(prompt: string, model: string): unknown {
  return {
    model,
    messages: [
      { role: 'system', content: JSON_ONLY_SYSTEM },
      { role: 'user', content: prompt },
    ],
    stream: false,
    temperature: 0.2,
  }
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
    body: openAICompatBody(prompt, opts.model),
  }
}

/** Hosted OpenAI (api.openai.com). Bearer-auth + chat-completions. */
export function buildOpenAIRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return {
    url: 'https://api.openai.com/v1/chat/completions',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
    body: openAICompatBody(prompt, opts.model || DEFAULT_OPENAI_MODEL),
  }
}

/** Cerebras Cloud (api.cerebras.ai) — fast inference, OpenAI-compatible. */
export function buildCerebrasRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return {
    url: 'https://api.cerebras.ai/v1/chat/completions',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
    body: openAICompatBody(prompt, opts.model || DEFAULT_CEREBRAS_MODEL),
  }
}

/** Groq (api.groq.com) — OpenAI-compatible inference. */
export function buildGroqRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
    body: openAICompatBody(prompt, opts.model || DEFAULT_GROQ_MODEL),
  }
}

/** xAI Grok (api.x.ai) — OpenAI-compatible. */
export function buildGrokRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return {
    url: 'https://api.x.ai/v1/chat/completions',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
    body: openAICompatBody(prompt, opts.model || DEFAULT_GROK_MODEL),
  }
}

/** DeepSeek (api.deepseek.com) — OpenAI-compatible. */
export function buildDeepSeekRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return {
    url: 'https://api.deepseek.com/v1/chat/completions',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
    body: openAICompatBody(prompt, opts.model || DEFAULT_DEEPSEEK_MODEL),
  }
}

/** OpenRouter (openrouter.ai) — OpenAI-compatible aggregator. Adds optional
 *  `HTTP-Referer` and `X-Title` for attribution; we set them to LintSense. */
export function buildOpenRouterRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${opts.apiKey}`,
      'HTTP-Referer': 'https://github.com/anthropics/lintsense',
      'X-Title': 'LintSense',
    },
    body: openAICompatBody(prompt, opts.model || DEFAULT_OPENROUTER_MODEL),
  }
}

/** Google Gemini (generativelanguage.googleapis.com) — uses a different REST
 *  shape: `contents`/`parts`, model id in path, key as `?key=` query param,
 *  system prompt as `system_instruction`. */
export function buildGeminiRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  const model = opts.model || DEFAULT_GEMINI_MODEL
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(opts.apiKey)}`,
    headers: { 'content-type': 'application/json' },
    body: {
      system_instruction: { parts: [{ text: JSON_ONLY_SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: MAX_TOKENS, responseMimeType: 'application/json' },
    },
  }
}

/** Wrap any provider request so it goes through the local CORS relay instead.
 *  The relay forwards verbatim — same headers, same body — and returns the
 *  upstream response. Status codes pass through, so existing error handling in
 *  aiClient still works. */
export function wrapWithRelay(req: AIRequest, relayUrl: string): AIRequest {
  const base = (relayUrl || 'http://localhost:8787').trim().replace(/\/+$/, '')
  return {
    url: `${base}/proxy`,
    headers: { 'content-type': 'application/json' },
    body: { url: req.url, headers: req.headers, body: req.body },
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

/** Pull the assistant text out of a Gemini generateContent response. */
export function extractGeminiText(json: unknown): string | null {
  const obj = asRecord(json)
  const candidates = obj && Array.isArray(obj.candidates) ? obj.candidates : null
  const first = candidates && candidates.length ? asRecord(candidates[0]) : null
  const content = first ? asRecord(first.content) : null
  const parts = content && Array.isArray(content.parts) ? content.parts : null
  if (!parts) return null
  const text = parts.map((p) => (asRecord(p)?.text as string) ?? '').join('')
  return text || null
}

/** A human-readable error message from an error response body, if present.
 *  Covers Anthropic (`error.message`), OpenAI-style (`error.message`),
 *  Gemini (`error.message`), and the relay's `{ ok:false, error }` shape. */
export function extractErrorMessage(json: unknown): string | null {
  const obj = asRecord(json)
  if (!obj) return null
  const nested = asRecord(obj.error)
  if (nested && typeof nested.message === 'string') return nested.message
  if (typeof obj.error === 'string') return obj.error
  if (typeof obj.message === 'string') return obj.message
  return null
}

/** Pick the right extractor for a provider. */
export function extractorFor(provider: LiveProvider): (json: unknown) => string | null {
  if (provider === 'anthropic') return extractAnthropicText
  if (provider === 'gemini') return extractGeminiText
  return extractOpenAIText
}
