// M4 — apply state guards (src/v3/state/apply.ts). Apply is the one document
// WRITE, so its responses must be guarded by both requestId and the sealed draft
// fingerprint: a stale progress/result, or a result for a different draft, can
// never land. A clean result is `done`; a result with errors is `partial`; a hard
// sandbox exception while applying is `error`.

import type { PluginToUI } from '../src/shared/messages'
import type { ApplyResult } from '../src/shared/types'
import { beginApply, initialApplyState, reduceApplyMessage } from '../src/v3/state/apply'
import { chooseBind, primitiveRgba, uniqueManagedName } from '../src/sandbox/apply'

function applyResult(errors: string[] = []): ApplyResult {
  return {
    collections: 2,
    variables: 12,
    paintStyles: 0,
    textStyles: 3,
    modes: 2,
    boundColors: 40,
    boundText: 18,
    boundStyles: 0,
    skippedRemoteStyles: 0,
    reusedManaged: 0,
    reusedUserOwned: 1,
    renamedConflicts: 0,
    deprecatedManaged: 0,
    errors,
  }
}

function progress(requestId: number, fingerprint: string, done: number): PluginToUI {
  return { type: 'apply-progress', progress: { phase: 'tokens', done, total: 10 }, requestId, draftFingerprint: fingerprint }
}

function resultMessage(requestId: number, fingerprint: string, errors: string[] = []): PluginToUI {
  return { type: 'apply-result', result: applyResult(errors), requestId, draftFingerprint: fingerprint }
}

export function runV3ApplyChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  const applying = beginApply(initialApplyState, 'fp1')
  check(
    'v3 apply: begin seals the fingerprint and bumps the requestId',
    applying.status === 'applying' && applying.requestId === 1 && applying.fingerprint === 'fp1',
  )

  // Progress for the live request is recorded; a stale requestId is ignored.
  const progressed = reduceApplyMessage(applying, progress(1, 'fp1', 4))
  check('v3 apply: live-request progress is recorded', progressed.progress?.done === 4)
  check('v3 apply: stale-request progress is ignored', reduceApplyMessage(applying, progress(99, 'fp1', 9)).progress === null)

  // A clean result is done; a result carrying errors is a partial.
  const done = reduceApplyMessage(applying, resultMessage(1, 'fp1'))
  check('v3 apply: a clean result is done', done.status === 'done' && done.result?.variables === 12 && done.error === null)
  const partial = reduceApplyMessage(applying, resultMessage(1, 'fp1', ['blue/500 could not bind']))
  check('v3 apply: a result with errors is partial', partial.status === 'partial' && (partial.result?.errors.length ?? 0) === 1)

  // A result for a superseded request, or a different sealed draft, is dropped.
  check('v3 apply: a stale-request result is ignored', reduceApplyMessage(applying, resultMessage(2, 'fp1')).status === 'applying')
  check(
    'v3 apply: a result for a different draft fingerprint is ignored',
    reduceApplyMessage(applying, resultMessage(1, 'fp-other')).status === 'applying',
  )

  // A hard failure while applying surfaces; the same error after it finished is ignored.
  const failed = reduceApplyMessage(applying, { type: 'error', message: 'figma write failed' })
  check('v3 apply: a hard failure while applying surfaces', failed.status === 'error' && failed.error === 'figma write failed')
  check(
    'v3 apply: an error after a terminal result is ignored',
    reduceApplyMessage(done, { type: 'error', message: 'late' }).status === 'done',
  )

  // Once terminal, a late progress for the old request cannot reopen it.
  check('v3 apply: progress after done is ignored', reduceApplyMessage(done, progress(1, 'fp1', 10)).status === 'done')

  // A fresh apply supersedes: the requestId advances so prior responses go stale.
  const second = beginApply(done, 'fp2')
  check('v3 apply: a new apply advances the requestId', second.requestId === 2 && second.fingerprint === 'fp2')
  check('v3 apply: the first request result is now stale', reduceApplyMessage(second, resultMessage(1, 'fp1')).status === 'applying')

  // Opacity is WRITTEN at whole-percent precision so the name (`-a64`) and the
  // Figma value agree. The 8-bit alpha byte 0xA3 is 63.92%, which Figma would
  // otherwise render and truncate to "63.… %"; primitiveRgba snaps it to 64%.
  const a64 = primitiveRgba('#FFFFFFA3')
  const rawByteAlpha = 0xa3 / 255 // 0.639215…, the long fraction that truncated
  check('v3 apply: alpha byte 0xA3 snaps to whole-percent 0.64 (matches the -a64 name)', Math.abs(a64.a - 0.64) < 1e-9)
  check('v3 apply: the snapped alpha is no longer the long byte fraction', Math.abs(a64.a - rawByteAlpha) > 1e-6)
  check('v3 apply: a fully-opaque primitive keeps full alpha', primitiveRgba('#1A1A1A').a === 1)
  check('v3 apply: primitiveRgba preserves the rgb triplet', a64.r === 1 && a64.g === 1 && a64.b === 1)

  // chooseBind: every solid gets a token, appearance-preserving, with no decimals.
  const prims = [
    { hex: '#ffffff', alpha: 1 },
    { hex: '#ffffff', alpha: 0.4 },
    { hex: '#000000', alpha: 1 },
  ]
  // A transparent layer whose alpha matches a transparent token binds to it and the
  // layer opacity is neutralized (the token carries the transparency).
  const onScale = chooseBind(prims, '#ffffff', 0.4, 3)
  check('v3 apply: a matching transparent token neutralizes the layer opacity', !!onScale && onScale.index === 1 && onScale.opacity === 1)
  // An off-scale transparent layer (30.2%) has no alpha-matched token, so it falls
  // back to the OPAQUE token of the same hue and keeps its opacity, rounded whole.
  const offScale = chooseBind(prims, '#ffffff', 0.302, 3)
  check('v3 apply: an off-scale opacity binds to the opaque token', !!offScale && offScale.index === 0)
  check('v3 apply: the kept layer opacity is rounded to a whole percent', !!offScale && offScale.opacity === 0.3)
  // An opaque layer binds to the opaque token with its opacity untouched.
  const opaque = chooseBind(prims, '#ffffff', 1, 3)
  check('v3 apply: an opaque layer binds without touching its opacity', !!opaque && opaque.index === 0 && opaque.opacity === 1)
  // No hue close enough → no bind (rather than a wrong color).
  check('v3 apply: a hue with no near token is not bound', chooseBind([{ hex: '#ff0000', alpha: 1 }], '#00ff00', 1, 3) === null)

  // uniqueManagedName disambiguates with a plain numeric suffix — never the project
  // name — so a collision with a user-owned variable cannot pollute the token name.
  const taken = new Set(['text/inner'])
  const firstName = uniqueManagedName('text/inner', taken)
  const secondName = uniqueManagedName('text/inner', taken)
  check('v3 apply: a name collision disambiguates numerically', firstName === 'text/inner-2' && secondName === 'text/inner-3')
  check('v3 apply: a disambiguated name carries no project name', !/lintsense/i.test(firstName))
}
