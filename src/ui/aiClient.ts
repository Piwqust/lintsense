// Runs the AI generation round-trip from the UI iframe: build a request (pure,
// from core/ai), fetch it, extract the assistant text, then hand it to the
// existing prompt.ts parser. Kept thin — all the testable logic is in core/ai
// and core/prompt; this layer is just fetch + error mapping.

import {
  buildAnthropicRequest,
  buildOpenAICompatRequest,
  extractAnthropicText,
  extractErrorMessage,
  extractOpenAIText,
  type AIRequest,
  type LiveProvider,
} from '../core/ai'
import { parseSystem } from '../core/prompt'
import type { DesignSystem, PluginSettings } from '../shared/types'

export type GenerateResult = { ok: true; system: DesignSystem } | { ok: false; error: string }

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
  if (status === 401 || status === 403)
    return provider === 'anthropic'
      ? `Authentication failed (${status}). Check your Anthropic API key.`
      : `Authentication failed (${status}). Check your API key.`
  if (status === 404 && provider === 'local')
    return `Endpoint not found (404). Check the base URL and that the model is installed.${detail ? ` — ${detail}` : ''}`
  if (status === 429) return `Rate limited (429). Wait a moment and try again.${detail ? ` — ${detail}` : ''}`
  if (status >= 500) return `Provider error (${status}). Try again shortly.${detail ? ` — ${detail}` : ''}`
  return `Request failed (${status})${detail ? `: ${detail}` : '.'}`
}

function networkErrorMessage(provider: LiveProvider, settings: PluginSettings): string {
  // A thrown fetch (TypeError) from a null-origin iframe is almost always CORS or
  // an unreachable host — give a provider-specific, actionable hint.
  return provider === 'local'
    ? `Couldn't reach ${settings.baseUrl || 'the local server'}. Make sure it's running and CORS is enabled (e.g. start Ollama with OLLAMA_ORIGINS="*", or enable CORS in LM Studio).`
    : `Couldn't reach Anthropic. Check your connection; the request may have been blocked.`
}

function requestFor(provider: LiveProvider, prompt: string, settings: PluginSettings): AIRequest {
  return provider === 'anthropic'
    ? buildAnthropicRequest(prompt, { apiKey: settings.apiKey, model: settings.model })
    : buildOpenAICompatRequest(prompt, { baseUrl: settings.baseUrl, apiKey: settings.apiKey, model: settings.model })
}

/** Validate inputs, POST the request, extract text, and parse it into a system. */
export async function generateSystem(provider: LiveProvider, prompt: string, settings: PluginSettings): Promise<GenerateResult> {
  if (provider === 'anthropic' && !settings.apiKey.trim()) return { ok: false, error: 'Enter your Anthropic API key first.' }
  if (provider === 'local' && !settings.baseUrl.trim()) return { ok: false, error: 'Enter the local server base URL first.' }
  if (provider === 'local' && !settings.model.trim()) return { ok: false, error: 'Enter the model name your server should use.' }

  const req = requestFor(provider, prompt, settings)
  let res: Response
  try {
    res = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) })
  } catch {
    return { ok: false, error: networkErrorMessage(provider, settings) }
  }

  const body = await readJson(res)
  if (!res.ok) return { ok: false, error: httpErrorMessage(provider, res.status, body) }

  const text = provider === 'anthropic' ? extractAnthropicText(body) : extractOpenAIText(body)
  if (!text) return { ok: false, error: 'The model returned no usable text. Try again or use the Copy-paste tab.' }

  const parsed = parseSystem(text)
  if (!parsed.ok) return { ok: false, error: `The model's reply wasn't valid: ${parsed.errors.slice(0, 2).join('; ')}` }
  return { ok: true, system: parsed.system }
}
