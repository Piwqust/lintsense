// V3 Cerebras client. Cerebras is the required live provider. The plugin never
// contacts api.cerebras.ai directly — only the bundled loopback relay does — and
// the API key lives only in the in-memory session field, never persisted. The
// client returns raw assistant text; the caller runs it through the shared
// parser, so the copy-paste and Cerebras paths share one validation boundary.

import { buildCerebrasRequest, extractErrorMessage, extractOpenAIText, RELAY_URL, wrapWithRelay, type AIRequest } from '../../core/ai'

export { CEREBRAS_MODELS, DEFAULT_CEREBRAS_MODEL } from '../../core/ai'

export const CEREBRAS_PROXY_URL = `${RELAY_URL}/proxy`
export const CEREBRAS_NETWORK_ERROR = `Couldn't reach the LintSense relay at ${RELAY_URL}. Run \`node relay/index.js\` from the repository.`

const TIMEOUT_MS = 65000

export type CerebrasResult = { ok: true; text: string } | { ok: false; error: string }

/** Relay-wrapped request: POST to the loopback proxy, which forwards to Cerebras. */
export function buildCerebrasProxyRequest(prompt: string, apiKey: string, model: string): AIRequest {
  return wrapWithRelay('cerebras', buildCerebrasRequest(prompt, { apiKey, model }))
}

/** Assistant text from an OpenAI-compatible Cerebras reply (or null if malformed). */
export function extractCerebrasText(json: unknown): string | null {
  return extractOpenAIText(json)
}

function errorCode(body: unknown): string {
  return typeof body === 'object' && body !== null && 'error' in body && typeof (body as { error?: unknown }).error === 'string'
    ? (body as { error: string }).error
    : ''
}

/** Map a relay/HTTP failure to an actionable message. */
export function mapCerebrasError(status: number, body: unknown): string {
  const code = errorCode(body)
  if (status === 408 || status === 504 || code === 'upstream_timeout') return 'Cerebras timed out. Try again.'
  if (code === 'upstream_rejected' || code === 'redirect_rejected') return 'The local relay rejected the Cerebras upstream contract.'
  if (code === 'response_too_large') return 'The Cerebras response exceeded the relay size limit.'
  if (status === 401 || status === 403) return 'Authentication failed. Check your Cerebras API key.'
  if (status === 429) return 'Cerebras rate limit reached. Wait and try again.'
  if (status >= 500) return `Cerebras returned an error (${status}). Try again shortly.`
  const message = extractErrorMessage(body)
  return message ? `Cerebras request failed: ${message}` : `Cerebras request failed (${status}).`
}

interface CerebrasRuntime {
  fetchImpl?: typeof fetch
  signal?: AbortSignal
  timeoutMs?: number
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && (error as { name?: unknown }).name === 'AbortError'
}

/** Run a Cerebras generation through the relay and return the raw assistant text.
 *  Never makes a direct upstream call. Cancellable via `runtime.signal`. */
export async function generateWithCerebras(
  prompt: string,
  apiKey: string,
  model: string,
  runtime: CerebrasRuntime = {},
): Promise<CerebrasResult> {
  if (!apiKey.trim()) return { ok: false, error: 'Enter your Cerebras API key first.' }
  const fetchImpl = runtime.fetchImpl ?? fetch
  const request = buildCerebrasProxyRequest(prompt, apiKey.trim(), model)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), runtime.timeoutMs ?? TIMEOUT_MS)
  const onAbort = () => controller.abort()
  runtime.signal?.addEventListener('abort', onAbort)
  let response: Response
  let body: unknown
  try {
    response = await fetchImpl(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: controller.signal,
    })
    body = await readJson(response)
  } catch (error) {
    if (runtime.signal?.aborted) return { ok: false, error: 'Generation cancelled.' }
    if (isAbortError(error)) return { ok: false, error: 'Cerebras timed out. Try again.' }
    return { ok: false, error: CEREBRAS_NETWORK_ERROR }
  } finally {
    clearTimeout(timeout)
    runtime.signal?.removeEventListener('abort', onAbort)
  }
  if (!response.ok) return { ok: false, error: mapCerebrasError(response.status, body) }
  const text = extractCerebrasText(body)
  if (!text) return { ok: false, error: 'Cerebras returned a malformed response with no usable text.' }
  return { ok: true, text }
}
