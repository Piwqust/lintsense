// Pure checks for the 2.5 UI curation overlay model (src/ui2/state/curation.ts).
// These exercise the reversibility + determinism guarantees M4 must hold:
// composing empty overlays equals the base, every edit is reversible, the
// fingerprint is stable across equivalent states, and merge replay drops to the
// base when toggled off. Mirrors the pure-module pattern of ui-model.ts; runs
// inside the existing sanity runner (no new framework).

import {
  composeSystem,
  emptyOverlays,
  mergeImpactPair,
  resolvedAlias,
  seedOverlays,
  setAlias,
  setRename,
  swapAliases,
  toggleMerge,
  type ComposeOptions,
} from '../src/ui2/state/curation'
import { fingerprintSystem } from '../src/core/merge'
import type { DesignSystem } from '../src/shared/types'

type Check = (name: string, cond: boolean, detail?: string) => void

const OPTIONS: ComposeOptions = {
  themeMode: 'single',
  semantic: false, // keep the re-normalize pass out so assertions are exact
  naming: { scale: 'tailwind', neutralFamily: 'neutral' },
}

function baseFixture(): DesignSystem {
  return {
    colorPrimitives: [
      { name: 'blue/500', value: '#0a7cff', fromIds: ['c1'] },
      { name: 'blue/600', value: '#0a78f5', fromIds: ['c2'] },
      { name: 'neutral/0', value: '#ffffff', fromIds: ['c3'] },
    ],
    semanticColors: [
      { name: 'brand/primary', alias: 'blue/500' },
      { name: 'background/canvas', alias: 'neutral/0' },
    ],
    fontFamilies: [{ key: 'sans', value: 'Inter' }],
    fontWeights: [{ key: 'regular', value: 'Regular' }],
    fontSizes: [{ key: 'md', value: 16 }],
    textTokens: [
      {
        name: 'body/md',
        fromIds: ['t1'],
        familyKey: 'sans',
        weightKey: 'regular',
        sizeKey: 'md',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
      },
    ],
    suggestedMerges: [
      {
        id: 's0',
        kind: 'color',
        from: ['blue/600'],
        into: 'blue/500',
        rationale: 'near blue',
        tier: 'recommended',
        defaultSelected: false,
      },
    ],
  }
}

export function runUi2CurationChecks(check: Check): void {
  const base = baseFixture()
  const baseFp = fingerprintSystem(base)

  // Baseline: empty overlays are a no-op on the base.
  const empty = composeSystem(base, emptyOverlays(), OPTIONS)
  check('curation: empty overlays compose to the base fingerprint', empty.fingerprint === baseFp)
  check('curation: no merge is applied with empty overlays', empty.appliedMergeIds.length === 0)

  // Determinism: composing the same inputs twice is byte-identical.
  const again = composeSystem(base, emptyOverlays(), OPTIONS)
  check('curation: compose is deterministic for equal inputs', again.fingerprint === empty.fingerprint)

  // seedOverlays preselects only defaultSelected suggestions (none here).
  check('curation: seedOverlays preselects only safe defaults', seedOverlays(base).mergeIds.size === 0)

  // Merge toggle folds, and toggling off returns exactly to the base.
  const on = toggleMerge(emptyOverlays(), 's0')
  const merged = composeSystem(base, on, OPTIONS)
  check('curation: toggling a merge folds the source primitive', merged.display.colorPrimitives.length === base.colorPrimitives.length - 1)
  check('curation: a folded merge is reported as applied', merged.appliedMergeIds.includes('s0'))
  check(
    'curation: the surviving primitive absorbs the folded ids',
    merged.display.colorPrimitives.find((p) => p.name === 'blue/500')?.fromIds.includes('c2') === true,
  )
  const off = composeSystem(base, toggleMerge(on, 's0'), OPTIONS)
  check('curation: toggling the merge back off restores the base fingerprint', off.fingerprint === baseFp)

  // Rename: cascades into aliases, is reversible, and remaps suggestion refs.
  const renamed = setRename(emptyOverlays(), 'prim', 'blue/500', 'brand/500')
  const rComposed = composeSystem(base, renamed, OPTIONS)
  check(
    'curation: a primitive rename takes effect',
    rComposed.display.colorPrimitives.some((p) => p.name === 'brand/500'),
  )
  check(
    'curation: a primitive rename cascades into the role alias',
    rComposed.display.semanticColors.find((s) => s.name === 'brand/primary')?.alias === 'brand/500',
  )
  check(
    'curation: rename remaps the suggestion destination',
    rComposed.curatedBase.suggestedMerges?.find((m) => m.id === 's0')?.into === 'brand/500',
  )
  // The renamed primitive can still be merged into under its new name.
  const renamedAndMerged = composeSystem(base, toggleMerge(renamed, 's0'), OPTIONS)
  check('curation: a renamed survivor still folds its merge', renamedAndMerged.appliedMergeIds.includes('s0'))
  // Clearing the rename (empty value) restores the base.
  const cleared = composeSystem(base, setRename(renamed, 'prim', 'blue/500', ''), OPTIONS)
  check('curation: clearing a rename restores the base fingerprint', cleared.fingerprint === baseFp)
  // A rename to the same name is treated as a clear (no dangling key).
  check(
    'curation: renaming to the same name is a no-op',
    Object.keys(setRename(emptyOverlays(), 'prim', 'blue/500', 'blue/500').renames.prim).length === 0,
  )

  // Repoint: overrides the alias in a mode; reversible by repointing back.
  const repointed = composeSystem(base, setAlias(emptyOverlays(), 'light', 'brand/primary', 'neutral/0'), OPTIONS)
  check(
    'curation: repointing a role changes its light alias',
    repointed.display.semanticColors.find((s) => s.name === 'brand/primary')?.alias === 'neutral/0',
  )
  const repointBack = composeSystem(base, setAlias(emptyOverlays(), 'light', 'brand/primary', 'blue/500'), OPTIONS)
  check('curation: repointing back to the original restores the base fingerprint', repointBack.fingerprint === baseFp)

  // Swap: exchanges two roles' resolved primitives in one mode.
  const themed = composeSystem(base, emptyOverlays(), OPTIONS).themed
  const swapped = swapAliases(themed, emptyOverlays(), 'light', 'brand/primary', 'background/canvas')
  const sComposed = composeSystem(base, swapped, OPTIONS)
  check(
    'curation: swap exchanges the two roles aliases',
    sComposed.display.semanticColors.find((s) => s.name === 'brand/primary')?.alias === 'neutral/0' &&
      sComposed.display.semanticColors.find((s) => s.name === 'background/canvas')?.alias === 'blue/500',
  )
  // Swapping the same pair twice is an identity (reversible).
  const doubleSwap = swapAliases(themed, swapped, 'light', 'brand/primary', 'background/canvas')
  check('curation: a double swap restores the base fingerprint', composeSystem(base, doubleSwap, OPTIONS).fingerprint === baseFp)

  // resolvedAlias reads the override, else the themed base value.
  check(
    'curation: resolvedAlias falls back to the themed alias',
    resolvedAlias(themed, emptyOverlays(), 'light', 'brand/primary') === 'blue/500',
  )
  check(
    'curation: resolvedAlias prefers an override',
    resolvedAlias(themed, setAlias(emptyOverlays(), 'light', 'brand/primary', 'neutral/0'), 'light', 'brand/primary') === 'neutral/0',
  )

  // mergeImpactPair builds the before(without)/after(with) systems for one id.
  const pair = mergeImpactPair(empty.curatedBase, new Set<string>(), 's0')
  check(
    'curation: mergeImpactPair before/after differ by exactly the folded primitive',
    pair.before.colorPrimitives.length === pair.after.colorPrimitives.length + 1,
  )
}
