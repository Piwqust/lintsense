// AI transport for the 2.5 UI: builds a provider request, fetches with a
// timeout, maps HTTP / network / relay errors to actionable messages, extracts
// the text per provider, and runs it through the shared parseSystem validator.
// Lifted unchanged from the retired UI — this is the AI subsystem's live path
// (paired with core/ai + the relay), not part of the visual rebuild. The
// transport boundary (Anthropic/Local direct; hosted via the relay only) and
// the session-only credential rule are preserved exactly.

import {
  buildProviderRequest,
  extractorFor,
  LOCAL_BASE_URLS,
  normalizeLocalBaseUrl,
  PROVIDER_CAPABILITIES,
  RELAY_URL,
  wrapWithRelay,
  type AIRequest,
  type LiveProvider,
} from '../../core/ai'
import { parseSystem } from '../../core/prompt'
import type { DesignSystem, PluginSettings } from '../../shared/types'

export type GenerateResult = { ok: true; system: DesignSystem } | { ok: false; error: string }
export type GenerateTextResult = { ok: true; text: string } | { ok: false; error: string }
export type SessionCredentials = Partial<Record<LiveProvider, string>>

const CLIENT_TIMEOUT_MS = 65000
const LOCAL_BASE_URL_ERROR = `Choose an approved Local server: ${LOCAL_BASE_URLS.join(' or ')}.`

interface FetchRuntime {
  fetchImpl?: typeof fetch
  setTimeoutImpl?: (handler: () => void, timeoutMs: number) => number
  clearTimeoutImpl?: (timeoutId: number) => void
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
}

export function keyFor(provider: LiveProvider, credentials: SessionCredentials): string {
  return credentials[provider]?.trim() ?? ''
}

export function modelFor(provider: LiveProvider, settings: PluginSettings): string {
  return settings.models[provider]?.trim() || PROVIDER_CAPABILITIES[provider].defaultModel
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export async function fetchJsonWithTimeout(
  request: AIRequest,
  timeoutMs = CLIENT_TIMEOUT_MS,
  runtime: FetchRuntime = {},
): Promise<{ response: Response; body: unknown }> {
  const fetchImpl = runtime.fetchImpl ?? fetch
  const setTimeoutImpl = runtime.setTimeoutImpl ?? globalThis.setTimeout
  const clearTimeoutImpl = runtime.clearTimeoutImpl ?? globalThis.clearTimeout
  const controller = new AbortController()
  const timeout = setTimeoutImpl(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: controller.signal,
    })
    const body = await readJson(response)
    return { response, body }
  } finally {
    clearTimeoutImpl(timeout)
  }
}

function relayErrorMessage(status: number, body: unknown): string | null {
  const code =
    typeof body === 'object' && body !== null && 'error' in body && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error
      : ''
  if (status === 408 || status === 504 || code === 'upstream_timeout') return 'The provider request timed out. Try again.'
  if (code === 'upstream_rejected' || code === 'redirect_rejected') return 'The local relay rejected the provider upstream contract.'
  if (code === 'response_too_large') return 'The provider response exceeded the relay size limit.'
  return null
}

function httpErrorMessage(provider: LiveProvider, status: number, body: unknown): string {
  const capability = PROVIDER_CAPABILITIES[provider]
  const relayMessage = capability.transport === 'relay' ? relayErrorMessage(status, body) : null
  if (relayMessage) return relayMessage
  if (status === 401 || status === 403) return `Authentication failed (${status}). Check your ${capability.label} credential.`
  if (status === 404 && provider === 'local') return 'Local endpoint not found (404). Check the base URL and installed model.'
  if (status === 429) return 'The provider rate limit was reached (429). Wait and try again.'
  if (status === 408 || status === 504) return 'The provider request timed out. Try again.'
  if (status >= 500) return `${capability.label} returned an error (${status}). Try again shortly.`
  return `Request failed (${status}).`
}

function networkErrorMessage(provider: LiveProvider): string {
  const transport = PROVIDER_CAPABILITIES[provider].transport
  if (transport === 'relay') return `Couldn't reach the LintSense relay at ${RELAY_URL}. Run \`node relay/index.js\` from the repository.`
  if (transport === 'local') return "Couldn't reach the Local server. Make sure it is running and allows the Figma plugin origin."
  return "Couldn't reach Anthropic. Check the connection and try again."
}

export function requestFor(provider: LiveProvider, prompt: string, settings: PluginSettings, credentials: SessionCredentials): AIRequest {
  const request = buildProviderRequest(provider, prompt, {
    credential: keyFor(provider, credentials),
    model: modelFor(provider, settings),
    baseUrl: settings.baseUrl,
  })
  return wrapWithRelay(provider, request)
}

export async function generateSystem(
  provider: LiveProvider,
  prompt: string,
  settings: PluginSettings,
  credentials: SessionCredentials,
): Promise<GenerateResult> {
  const generated = await generateText(provider, prompt, settings, credentials)
  if (!generated.ok) return generated
  const parsed = parseSystem(generated.text)
  if (!parsed.ok) return { ok: false, error: `The model reply was invalid: ${parsed.errors.slice(0, 2).join('; ')}` }
  return { ok: true, system: parsed.system }
}

export async function generateText(
  provider: LiveProvider,
  prompt: string,
  settings: PluginSettings,
  credentials: SessionCredentials,
): Promise<GenerateTextResult> {
  const capability = PROVIDER_CAPABILITIES[provider]
  const credential = keyFor(provider, credentials)
  const model = modelFor(provider, settings)
  if (capability.credential === 'required' && !credential) {
    return { ok: false, error: `Enter your ${capability.label} credential first.` }
  }
  if (capability.needsBaseUrl && !settings.baseUrl.trim()) {
    return { ok: false, error: 'Enter the Local server base URL first.' }
  }
  if (provider === 'local' && !normalizeLocalBaseUrl(settings.baseUrl)) {
    return { ok: false, error: LOCAL_BASE_URL_ERROR }
  }
  if (!model) return { ok: false, error: 'Enter the model name first.' }

  const request = requestFor(provider, prompt, settings, credentials)
  let response: Response
  let body: unknown
  try {
    ;({ response, body } = await fetchJsonWithTimeout(request))
  } catch (error) {
    if (isAbortError(error)) {
      return { ok: false, error: 'The provider request timed out. Try again.' }
    }
    return { ok: false, error: networkErrorMessage(provider) }
  }

  if (!response.ok) return { ok: false, error: httpErrorMessage(provider, response.status, body) }

  const text = extractorFor(provider)(body)
  if (!text) return { ok: false, error: 'The provider returned a malformed response with no usable text.' }
  return { ok: true, text }
}
