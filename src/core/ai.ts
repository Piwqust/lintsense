import type { LiveProvider, Provider } from '../shared/types'

export type { LiveProvider, Provider } from '../shared/types'

export const RELAY_URL = 'http://localhost:8787'
export const LOCAL_BASE_URLS = ['http://localhost:11434', 'http://localhost:1234'] as const
export type LocalBaseUrl = (typeof LOCAL_BASE_URLS)[number]

export interface AIRequest {
  url: string
  headers: Record<string, string>
  body: unknown
}

export type ProviderTransport = 'none' | 'direct' | 'local' | 'relay'
export type CredentialRequirement = 'none' | 'optional' | 'required'

export interface ProviderRequestOptions {
  credential: string
  model: string
  baseUrl: string
}

export interface ProviderCapability {
  label: string
  transport: ProviderTransport
  models: readonly string[]
  defaultModel: string
  credential: CredentialRequirement
  needsBaseUrl: boolean
  buildRequest: ((prompt: string, options: ProviderRequestOptions) => AIRequest) | null
  extractText: ((json: unknown) => string | null) | null
}

export const ANTHROPIC_MODELS = ['claude-haiku-4-5', 'claude-sonnet-4-6', 'claude-opus-4-8'] as const
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-4-8'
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

const MAX_TOKENS = 16000
export const JSON_ONLY_SYSTEM =
  'You are a precise design-systems assistant. Output only the requested minified JSON - no prose, no markdown fences.'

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

export function buildAnthropicRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return {
    url: 'https://api.anthropic.com/v1/messages',
    headers: {
      'content-type': 'application/json',
      'x-api-key': opts.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: {
      model: opts.model || DEFAULT_ANTHROPIC_MODEL,
      max_tokens: MAX_TOKENS,
      messages: [{ role: 'user', content: prompt }],
    },
  }
}

export function openAICompatUrl(baseUrl: string): string {
  const base = normalizeLocalBaseUrl(baseUrl)
  if (!base) throw new Error('unsupported_local_base_url')
  return `${base}/v1/chat/completions`
}

export function normalizeLocalBaseUrl(baseUrl: string): LocalBaseUrl | null {
  const normalized = (baseUrl || '').trim().replace(/\/+$/, '')
  return LOCAL_BASE_URLS.includes(normalized as LocalBaseUrl) ? (normalized as LocalBaseUrl) : null
}

export function buildOpenAICompatRequest(prompt: string, opts: { baseUrl: string; apiKey?: string; model: string }): AIRequest {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (opts.apiKey) headers.authorization = `Bearer ${opts.apiKey}`
  return { url: openAICompatUrl(opts.baseUrl), headers, body: openAICompatBody(prompt, opts.model) }
}

function buildHostedCompatRequest(
  url: string,
  prompt: string,
  apiKey: string,
  model: string,
  extraHeaders: Record<string, string> = {},
): AIRequest {
  return {
    url,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}`, ...extraHeaders },
    body: openAICompatBody(prompt, model),
  }
}

export function buildOpenAIRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return buildHostedCompatRequest('https://api.openai.com/v1/chat/completions', prompt, opts.apiKey, opts.model || DEFAULT_OPENAI_MODEL)
}

export function buildCerebrasRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return buildHostedCompatRequest('https://api.cerebras.ai/v1/chat/completions', prompt, opts.apiKey, opts.model || DEFAULT_CEREBRAS_MODEL)
}

export function buildGroqRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return buildHostedCompatRequest('https://api.groq.com/openai/v1/chat/completions', prompt, opts.apiKey, opts.model || DEFAULT_GROQ_MODEL)
}

export function buildGrokRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return buildHostedCompatRequest('https://api.x.ai/v1/chat/completions', prompt, opts.apiKey, opts.model || DEFAULT_GROK_MODEL)
}

export function buildDeepSeekRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return buildHostedCompatRequest('https://api.deepseek.com/v1/chat/completions', prompt, opts.apiKey, opts.model || DEFAULT_DEEPSEEK_MODEL)
}

export function buildOpenRouterRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  return buildHostedCompatRequest(
    'https://openrouter.ai/api/v1/chat/completions',
    prompt,
    opts.apiKey,
    opts.model || DEFAULT_OPENROUTER_MODEL,
    { 'http-referer': 'https://github.com/Piwqust/lintsense', 'x-title': 'LintSense' },
  )
}

export function buildGeminiRequest(prompt: string, opts: { apiKey: string; model?: string }): AIRequest {
  const model = opts.model || DEFAULT_GEMINI_MODEL
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
    body: {
      system_instruction: { parts: [{ text: JSON_ONLY_SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: MAX_TOKENS, responseMimeType: 'application/json' },
    },
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

export function extractAnthropicText(json: unknown): string | null {
  const obj = asRecord(json)
  if (!obj || !Array.isArray(obj.content)) return null
  for (const block of obj.content) {
    const record = asRecord(block)
    if (record?.type === 'text' && typeof record.text === 'string') return record.text
  }
  return null
}

export function extractOpenAIText(json: unknown): string | null {
  const obj = asRecord(json)
  const choices = obj && Array.isArray(obj.choices) ? obj.choices : null
  const first = choices?.length ? asRecord(choices[0]) : null
  const message = first ? asRecord(first.message) : null
  const content = message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return null
  const text = content.map((part) => (typeof part === 'string' ? part : String(asRecord(part)?.text ?? ''))).join('')
  return text || null
}

export function extractGeminiText(json: unknown): string | null {
  const obj = asRecord(json)
  const candidates = obj && Array.isArray(obj.candidates) ? obj.candidates : null
  const first = candidates?.length ? asRecord(candidates[0]) : null
  const content = first ? asRecord(first.content) : null
  const parts = content && Array.isArray(content.parts) ? content.parts : null
  if (!parts) return null
  const text = parts.map((part) => String(asRecord(part)?.text ?? '')).join('')
  return text || null
}

export function extractErrorMessage(json: unknown): string | null {
  const obj = asRecord(json)
  if (!obj) return null
  const nested = asRecord(obj.error)
  if (nested && typeof nested.message === 'string') return nested.message
  if (typeof obj.error === 'string') return obj.error
  if (typeof obj.message === 'string') return obj.message
  return null
}

const compatExtractor = extractOpenAIText

export const PROVIDER_CAPABILITIES: Record<Provider, ProviderCapability> = {
  'copy-paste': {
    label: 'Copy-paste',
    transport: 'none',
    models: [],
    defaultModel: '',
    credential: 'none',
    needsBaseUrl: false,
    buildRequest: null,
    extractText: null,
  },
  anthropic: {
    label: 'Anthropic',
    transport: 'direct',
    models: ANTHROPIC_MODELS,
    defaultModel: DEFAULT_ANTHROPIC_MODEL,
    credential: 'required',
    needsBaseUrl: false,
    buildRequest: (prompt, options) => buildAnthropicRequest(prompt, { apiKey: options.credential, model: options.model }),
    extractText: extractAnthropicText,
  },
  openai: {
    label: 'OpenAI',
    transport: 'relay',
    models: OPENAI_MODELS,
    defaultModel: DEFAULT_OPENAI_MODEL,
    credential: 'required',
    needsBaseUrl: false,
    buildRequest: (prompt, options) => buildOpenAIRequest(prompt, { apiKey: options.credential, model: options.model }),
    extractText: compatExtractor,
  },
  cerebras: {
    label: 'Cerebras',
    transport: 'relay',
    models: CEREBRAS_MODELS,
    defaultModel: DEFAULT_CEREBRAS_MODEL,
    credential: 'required',
    needsBaseUrl: false,
    buildRequest: (prompt, options) => buildCerebrasRequest(prompt, { apiKey: options.credential, model: options.model }),
    extractText: compatExtractor,
  },
  gemini: {
    label: 'Google Gemini',
    transport: 'relay',
    models: GEMINI_MODELS,
    defaultModel: DEFAULT_GEMINI_MODEL,
    credential: 'required',
    needsBaseUrl: false,
    buildRequest: (prompt, options) => buildGeminiRequest(prompt, { apiKey: options.credential, model: options.model }),
    extractText: extractGeminiText,
  },
  groq: {
    label: 'Groq',
    transport: 'relay',
    models: GROQ_MODELS,
    defaultModel: DEFAULT_GROQ_MODEL,
    credential: 'required',
    needsBaseUrl: false,
    buildRequest: (prompt, options) => buildGroqRequest(prompt, { apiKey: options.credential, model: options.model }),
    extractText: compatExtractor,
  },
  grok: {
    label: 'xAI Grok',
    transport: 'relay',
    models: GROK_MODELS,
    defaultModel: DEFAULT_GROK_MODEL,
    credential: 'required',
    needsBaseUrl: false,
    buildRequest: (prompt, options) => buildGrokRequest(prompt, { apiKey: options.credential, model: options.model }),
    extractText: compatExtractor,
  },
  deepseek: {
    label: 'DeepSeek',
    transport: 'relay',
    models: DEEPSEEK_MODELS,
    defaultModel: DEFAULT_DEEPSEEK_MODEL,
    credential: 'required',
    needsBaseUrl: false,
    buildRequest: (prompt, options) => buildDeepSeekRequest(prompt, { apiKey: options.credential, model: options.model }),
    extractText: compatExtractor,
  },
  openrouter: {
    label: 'OpenRouter',
    transport: 'relay',
    models: OPENROUTER_MODELS,
    defaultModel: DEFAULT_OPENROUTER_MODEL,
    credential: 'required',
    needsBaseUrl: false,
    buildRequest: (prompt, options) => buildOpenRouterRequest(prompt, { apiKey: options.credential, model: options.model }),
    extractText: compatExtractor,
  },
  local: {
    label: 'Local (OpenAI-compatible)',
    transport: 'local',
    models: [],
    defaultModel: '',
    credential: 'optional',
    needsBaseUrl: true,
    buildRequest: (prompt, options) =>
      buildOpenAICompatRequest(prompt, {
        baseUrl: options.baseUrl,
        apiKey: options.credential || undefined,
        model: options.model,
      }),
    extractText: compatExtractor,
  },
}

export function buildProviderRequest(provider: LiveProvider, prompt: string, options: ProviderRequestOptions): AIRequest {
  const builder = PROVIDER_CAPABILITIES[provider].buildRequest
  if (!builder) throw new Error(`Provider ${provider} does not support live requests`)
  return builder(prompt, options)
}

export function extractorFor(provider: LiveProvider): (json: unknown) => string | null {
  const extractor = PROVIDER_CAPABILITIES[provider].extractText
  if (!extractor) throw new Error(`Provider ${provider} has no response extractor`)
  return extractor
}

export function wrapWithRelay(provider: LiveProvider, request: AIRequest): AIRequest {
  if (PROVIDER_CAPABILITIES[provider].transport !== 'relay') return request
  return {
    url: `${RELAY_URL}/proxy`,
    headers: { 'content-type': 'application/json' },
    body: { provider, url: request.url, headers: request.headers, body: request.body },
  }
}
