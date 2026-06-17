// The offline draft pipeline: turn a scanned Inventory into the immutable base
// DesignSystem, entirely in the UI via src/core/** (no AI, no network, no
// sandbox round-trip). Composition order mirrors the engine contract:
//   cluster → heuristic build → restore distinct values → reconcile text →
//   attach local merge suggestions → normalize (semantic) → annotate pages.
// Curation overlays (theme / alias / rename / merge replay) compose on top of
// this base and arrive in M4.

import { clusterAll } from '../../core/cluster'
import { buildHeuristicSystem, restoreDistinctInventoryValues, suggestKeyColors, withLocalMergeSuggestions } from '../../core/heuristic'
import { normalizeSystem } from '../../core/normalize'
import { annotatePages } from '../../core/pages'
import { reconcileText } from '../../core/reconcile'
import type { DesignSystem, Inventory, KeyColors, MergeGroup } from '../../shared/types'

// The exact naming-preset shape buildHeuristicSystem expects, without depending
// on the (possibly non-exported) type name.
export type Naming = NonNullable<Parameters<typeof buildHeuristicSystem>[3]>

export type KeyColorIds = { brand?: string; background?: string; text?: string }

export interface DraftBuildOptions {
  mergeDeltaE: number
  semantic: boolean
  naming: Naming
  /** Role→RawColor.id overrides for the key colors that seed role detection.
   *  When omitted, the heuristic guesses them via suggestKeyColors. */
  keyColorIds?: KeyColorIds
}

export interface DraftBuild {
  groups: MergeGroup[]
  keyColorIds: KeyColorIds
  system: DesignSystem
}

function resolveKeyHexes(ids: KeyColorIds, inventory: Inventory): KeyColors {
  const hexOf = (id?: string) => (id ? inventory.colors.find((c) => c.id === id)?.hex : undefined)
  return { brand: hexOf(ids.brand), background: hexOf(ids.background), text: hexOf(ids.text) }
}

export async function buildDraft(inventory: Inventory, options: DraftBuildOptions): Promise<DraftBuild> {
  const groups = await clusterAll(inventory, options.mergeDeltaE)
  const keyColorIds = options.keyColorIds ?? suggestKeyColors(inventory)
  const keyHexes = resolveKeyHexes(keyColorIds, inventory)

  let system = buildHeuristicSystem(inventory, groups, keyHexes, options.naming)
  system = restoreDistinctInventoryValues(system, inventory)
  system = reconcileText(system, inventory)
  system = withLocalMergeSuggestions(system, inventory, groups)
  system = options.semantic ? normalizeSystem(system, inventory) : { ...system, semanticColors: [] }
  system = annotatePages(system, inventory)

  return { groups, keyColorIds, system }
}
