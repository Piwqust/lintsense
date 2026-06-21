// Pure preview state + nonce guard. Each preview request carries a nonce; a
// `preview-result` for any nonce other than the latest is a stale response and is
// dropped. This is the document-read analogue of the scan generation guard, so a
// preview computed for an earlier draft can never overwrite the current counts.
// Kept pure (no React, no figma) so the guard is directly unit-testable.

import type { PluginToUI } from '../../shared/messages'
import type { PreviewResult } from '../../shared/types'

export interface PreviewState {
  status: 'idle' | 'loading' | 'done'
  nonce: number
  result: PreviewResult | null
}

export const initialPreviewState: PreviewState = { status: 'idle', nonce: 0, result: null }

/** Start a preview for a new draft: bump the nonce (so any in-flight result for a
 *  prior nonce is ignored) and clear the stale counts. */
export function beginPreview(state: PreviewState): PreviewState {
  return { status: 'loading', nonce: state.nonce + 1, result: null }
}

/** Fold a sandbox message into preview state under the nonce guard. A non-preview
 *  message, or a result for a superseded nonce, returns the state unchanged. */
export function reducePreviewMessage(state: PreviewState, message: PluginToUI): PreviewState {
  if (message.type !== 'preview-result') return state
  if ((message.nonce ?? 0) !== state.nonce) return state
  return { status: 'done', nonce: state.nonce, result: message.result }
}
