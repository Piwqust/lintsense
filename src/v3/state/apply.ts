// Pure apply state + guards. Apply is the one document WRITE, so its responses
// carry both a requestId and the sealed draft fingerprint; a progress or result
// for any other request, or for a different draft fingerprint, is stale and
// dropped. A clean result is `done`; a result whose `errors` are non-empty is a
// `partial` (some writes landed, some did not); a hard sandbox exception is an
// `error`. Kept pure (no React, no figma) so the guards are unit-testable.

import type { PluginToUI } from '../../shared/messages'
import type { ApplyProgress, ApplyResult } from '../../shared/types'

export interface ApplyState {
  status: 'idle' | 'applying' | 'done' | 'partial' | 'error'
  requestId: number
  /** Fingerprint of the system sent to Apply; sealed for the duration. */
  fingerprint: string | null
  progress: ApplyProgress | null
  result: ApplyResult | null
  error: string | null
}

export const initialApplyState: ApplyState = {
  status: 'idle',
  requestId: 0,
  fingerprint: null,
  progress: null,
  result: null,
  error: null,
}

/** Begin an apply for the given sealed system fingerprint: bump the requestId so
 *  any in-flight response for a prior request is ignored, and clear prior output. */
export function beginApply(state: ApplyState, fingerprint: string): ApplyState {
  return { status: 'applying', requestId: state.requestId + 1, fingerprint, progress: null, result: null, error: null }
}

/** Fold a sandbox message into apply state under the requestId + fingerprint
 *  guards. Non-apply or stale messages return the state unchanged. */
export function reduceApplyMessage(state: ApplyState, message: PluginToUI): ApplyState {
  switch (message.type) {
    case 'apply-progress':
      if (state.status !== 'applying' || (message.requestId ?? 0) !== state.requestId) return state
      return { ...state, progress: message.progress }
    case 'apply-result': {
      if (state.status !== 'applying' || (message.requestId ?? 0) !== state.requestId) return state
      // A result whose echoed fingerprint differs from the sealed one is for a
      // different draft and must not land.
      if (state.fingerprint !== null && message.draftFingerprint !== undefined && message.draftFingerprint !== state.fingerprint)
        return state
      const errors = message.result.errors
      return { ...state, status: errors.length ? 'partial' : 'done', progress: null, result: message.result, error: null }
    }
    case 'error':
      if (state.status !== 'applying') return state
      return { ...state, status: 'error', progress: null, error: message.message }
    default:
      return state
  }
}
