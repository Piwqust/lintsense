// M3 — the verdict's reversible-adjustment state (src/v3/state/draft.ts). The
// load-bearing guarantee: any toggle or rename is an overlay over an immutable
// base, so the base is never mutated and every adjustment reverses cleanly.

import { fingerprintSystem } from '../src/core/merge'
import type { DesignSystem } from '../src/shared/types'
import { effectiveSystem, initDraft, renameRole, toggleMerge } from '../src/v3/state/draft'

const base: DesignSystem = {
  colorPrimitives: [
    { name: 'blue/500', value: '#2563eb', fromIds: ['c0'] },
    { name: 'blue/600', value: '#1d4ed8', fromIds: ['c1'] },
  ],
  semanticColors: [
    { name: 'brand/primary', alias: 'blue/500' },
    { name: 'brand/duplicate', alias: 'blue/500' },
  ],
  fontFamilies: [],
  fontWeights: [],
  fontSizes: [],
  textTokens: [],
  suggestedMerges: [
    { id: 's0', kind: 'color', from: ['blue/600'], into: 'blue/500', rationale: 'Same brand blue.', tier: 'optional', confidence: 0.7 },
    {
      id: 's1',
      kind: 'role',
      from: ['brand/duplicate'],
      into: 'brand/primary',
      rationale: 'Exact redundant role.',
      tier: 'recommended',
      defaultSelected: true,
      confidence: 0.95,
    },
  ],
}

export function runV3DraftChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  const baseFingerprint = fingerprintSystem(base)

  // Default selection: only the defaultSelected (recommended) merge starts active.
  const draft = initDraft(base)
  check(
    'v3 draft: default selection activates only defaultSelected merges',
    draft.selectedMerges.has('s1') && !draft.selectedMerges.has('s0'),
  )
  const defaultEffective = effectiveSystem(draft)
  check(
    'v3 draft: the default verdict folds the recommended redundant role',
    defaultEffective.semanticColors.length === 1 && defaultEffective.semanticColors[0].name === 'brand/primary',
  )
  check('v3 draft: the default verdict keeps both color primitives (color merge off)', defaultEffective.colorPrimitives.length === 2)

  // Turning on the optional color merge folds blue/600 into blue/500.
  const withColor = toggleMerge(draft, 's0')
  check('v3 draft: toggling the color merge on folds the primitive', effectiveSystem(withColor).colorPrimitives.length === 1)

  // Reversibility: toggling it back off returns to the exact default effective system.
  const backOff = toggleMerge(withColor, 's0')
  check(
    'v3 draft: toggling the merge back off restores the default effective system',
    fingerprintSystem(effectiveSystem(backOff)) === fingerprintSystem(defaultEffective),
  )

  // Role rename overlays a new name; clearing it restores the original.
  const renamed = renameRole(draft, 'brand/primary', 'brand/main')
  check('v3 draft: a valid role rename is accepted', renamed.error === null)
  check(
    'v3 draft: the rename shows in the effective system',
    effectiveSystem(renamed.state).semanticColors.some((role) => role.name === 'brand/main'),
  )
  const cleared = renameRole(renamed.state, 'brand/primary', '')
  check(
    'v3 draft: clearing the rename restores the AI name',
    effectiveSystem(cleared.state).semanticColors.some((role) => role.name === 'brand/primary') &&
      Object.keys(cleared.state.roleRenames).length === 0,
  )

  // Re-renaming the same role (keyed by its immutable base name) replaces the
  // prior rename rather than stacking a second stale overlay entry.
  const reRenamed = renameRole(renamed.state, 'brand/primary', 'brand/core')
  check(
    'v3 draft: re-renaming a role replaces rather than stacks',
    reRenamed.error === null &&
      Object.keys(reRenamed.state.roleRenames).length === 1 &&
      effectiveSystem(reRenamed.state).semanticColors.some((role) => role.name === 'brand/core'),
  )

  // Rename guards: malformed name and collision with another role are refused.
  check('v3 draft: a malformed role name is refused', renameRole(draft, 'brand/primary', 'Brand Main').error === 'invalid')
  check('v3 draft: a colliding role name is refused', renameRole(draft, 'brand/primary', 'brand/duplicate').error === 'duplicate')

  // The base is never mutated by any of the above.
  check('v3 draft: every adjustment leaves the immutable base untouched', fingerprintSystem(base) === baseFingerprint)
}
