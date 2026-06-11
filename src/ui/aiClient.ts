// Runs the AI generation round-trip from the UI iframe: build a request (pure,
// from core/ai), fetch it, extract the assistant text, then hand it to the
// existing prompt.ts parser. Kept thin — all the testable logic is in core/ai
// and core/prompt; this layer is just fetch + error mapping + relay routing.

import {
  buildAnthropicRequest,
  buildCerebrasRequest,
  buildDeepSeekRequest,
  buildGeminiRequest,
  buildGrokRequest,
  buildGroqRequest,
  buildOpenAICompatRequest,
  buildOpenAIRequest,
  buildOpenRouterRequest,
  extractErrorMessage,
  extractorFor,
  PROVIDER_META,
  wrapWithRelay,
  type AIRequest,
  type LiveProvider,
} from '../core/ai'
import { parseSystem } from '../core/prompt'
import type { DesignSystem, PluginSettings } from '../shared/types'

export type GenerateResult = { ok: true; system: DesignSystem } | { ok: false; error: string }

/** Read the per-provider API key (preferred) with a fallback to the legacy
 *  single `apiKey` field. New code should write to `apiKeys[provider]`. */
export function keyFor(provider: LiveProvider, settings: PluginSettings): string {
  const k = settings.apiKeys?.[provider]
  return (k && k.trim()) || settings.apiKey || ''
}

/** Read the per-provider model selection with a fallback to legacy `model`. */
export function modelFor(provider: LiveProvider, settings: PluginSettings): string {
  const m = settings.models?.[provider]
  return (m && m.trim()) || settings.model || PROVIDER_META[provider].defaultModel
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text()
  try {
    return JSON.parse(text)
  } catch {
    return text // non-JSON body (e.g. an HTML error page) — surfaced as-is below
  }
}

function httpErrorMessage(provider: LiveProvider, status: number, body: unknown): string {
  const detail = extractErrorMessage(body) ?? (typeof body === 'string' ? body.slice(0, 200) : '')
  const label = PROVIDER_META[provider].label
  if (status === 401 || status === 403) return `Authentication failed (${status}). Check your ${label} API key.`
  if (status === 404 && provider === 'local')
    return `Endpoint not found (404). Check the base URL and that the model is installed.${detail ? ` — ${detail}` : ''}`
  if (status === 429) return `Rate limited (429). Wait a moment and try again.${detail ? ` — ${detail}` : ''}`
  if (status >= 500) return `${label} error (${status}). Try again shortly.${detail ? ` — ${detail}` : ''}`
  return `Request failed (${status})${detail ? `: ${detail}` : '.'}`
}

function networkErrorMessage(provider: LiveProvider, settings: PluginSettings): string {
  // A thrown fetch (TypeError) from a null-origin iframe is almost always CORS or
  // an unreachable host — give a provider-specific, actionable hint.
  if (settings.useRelay) {
    return `Couldn't reach the LintSense relay at ${settings.relayUrl || 'http://localhost:8787'}. Run \`npx lintsense-relay\` and try again.`
  }
  if (provider === 'local') {
    return `Couldn't reach ${settings.baseUrl || 'the local server'}. Make sure it's running and CORS is enabled (e.g. start Ollama with OLLAMA_ORIGINS="*", or enable CORS in LM Studio).`
  }
  if (provider === 'anthropic') {
    return `Couldn't reach Anthropic. Check your connection; the request may have been blocked.`
  }
  // Hosted providers (OpenAI, Cerebras, Gemini, Groq, Grok, DeepSeek, OpenRouter)
  // all block null-origin CORS — point the user at the relay.
  const label = PROVIDER_META[provider].label
  return `Couldn't reach ${label}. Hosted providers block direct browser calls — enable the local relay (Settings → Use relay) or run \`npx lintsense-relay\`.`
}

function requestFor(provider: LiveProvider, prompt: string, settings: PluginSettings): AIRequest {
  const apiKey = keyFor(provider, settings)
  const model = modelFor(provider, settings)
  switch (provider) {
    case 'anthropic':
      return buildAnthropicRequest(prompt, { apiKey, model })
    case 'openai':
      return buildOpenAIRequest(prompt, { apiKey, model })
    case 'cerebras':
      return buildCerebrasRequest(prompt, { apiKey, model })
    case 'gemini':
      return buildGeminiRequest(prompt, { apiKey, model })
    case 'groq':
      return buildGroqRequest(prompt, { apiKey, model })
    case 'grok':
      return buildGrokRequest(prompt, { apiKey, model })
    case 'deepseek':
      return buildDeepSeekRequest(prompt, { apiKey, model })
    case 'openrouter':
      return buildOpenRouterRequest(prompt, { apiKey, model })
    case 'local':
      return buildOpenAICompatRequest(prompt, { baseUrl: settings.baseUrl, apiKey: settings.apiKey, model: settings.model })
  }
}

/** Validate inputs, POST the request, extract text, and parse it into a system. */
export async function generateSystem(provider: LiveProvider, prompt: string, settings: PluginSettings): Promise<GenerateResult> {
  const meta = PROVIDER_META[provider]
  if (meta.needsKey && !keyFor(provider, settings).trim()) return { ok: false, error: `Enter your ${meta.label} API key first.` }
  if (meta.needsBaseUrl && !settings.baseUrl.trim()) return { ok: false, error: 'Enter the local server base URL first.' }
  if (provider === 'local' && !settings.model.trim()) return { ok: false, error: 'Enter the model name your server should use.' }

  let req = requestFor(provider, prompt, settings)
  // Relay path: hosted providers go through the local proxy. Local servers and
  // Anthropic already work CORS-direct, but we still let users opt in (the relay
  // pass-through is identical, so no behavior change).
  if (settings.useRelay && provider !== 'local') {
    req = wrapWithRelay(req, settings.relayUrl || 'http://localhost:8787')
  }

  let res: Response
  try {
    res = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) })
  } catch {
    return { ok: false, error: networkErrorMessage(provider, settings) }
  }

  const body = await readJson(res)
  if (!res.ok) return { ok: false, error: httpErrorMessage(provider, res.status, body) }

  const text = extractorFor(provider)(body)
  if (!text) return { ok: false, error: 'The model returned no usable text. Try again or use the Copy-paste tab.' }

  const parsed = parseSystem(text)
  if (!parsed.ok) return { ok: false, error: `The model's reply wasn't valid: ${parsed.errors.slice(0, 2).join('; ')}` }
  return { ok: true, system: parsed.system }
}
