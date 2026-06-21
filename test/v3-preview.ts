// Async-safety checks for the V3 preview nonce guard (src/v3/state/preview.ts):
// a stale or superseded preview result must never overwrite the current counts.

import type { PluginToUI } from '../src/shared/messages'
import type { PreviewResult } from '../src/shared/types'
import { beginPreview, initialPreviewState, reducePreviewMessage } from '../src/v3/state/preview'

function result(rebindColors: number): PreviewResult {
  return { rebindColors, rebindText: 0, styles: 0 }
}

function previewResult(nonce: number, rebindColors: number): PluginToUI {
  return { type: 'preview-result', nonce, result: result(rebindColors) }
}

export function runV3PreviewChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  const first = beginPreview(initialPreviewState)
  check(
    'v3 preview: begin bumps the nonce and clears the stale result',
    first.nonce === 1 && first.status === 'loading' && first.result === null,
  )

  // The result for the live nonce is accepted.
  const done = reducePreviewMessage(first, previewResult(first.nonce, 7))
  check('v3 preview: a live-nonce result is accepted', done.status === 'done' && done.result?.rebindColors === 7)

  // A second draft supersedes the first; a late result for the old nonce is dropped.
  const second = beginPreview(done)
  check('v3 preview: a new draft supersedes and clears the prior counts', second.nonce === 2 && second.result === null)
  const stale = reducePreviewMessage(second, previewResult(first.nonce, 99))
  check('v3 preview: a superseded-nonce result is ignored', stale.result === null && stale.status === 'loading')
  const live = reducePreviewMessage(second, previewResult(second.nonce, 3))
  check('v3 preview: the current-nonce result is accepted', live.status === 'done' && live.result?.rebindColors === 3)

  // Non-preview messages pass through untouched.
  check(
    'v3 preview: a non-preview message leaves state unchanged',
    reducePreviewMessage(second, { type: 'error', message: 'x' }) === second,
  )
}
