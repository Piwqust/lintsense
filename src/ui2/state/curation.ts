// Reversible curation overlays composed deterministically on top of the
// immutable base system. Pure (no React) so it can be unit-tested like the
// retired ui-model. Compose order matches the engine contract:
//   theme (dark) → alias repoint → rename → merge replay → normalize.
// annotatePages already ran on the base in the pipeline, so it is not repeated.

import { fingerprintSystem, replayMergeSuggestions } from '../../core/merge'
import { deriveDarkMode } from '../../core/modes'
import { normalizeSystem } from '../../core/normalize'
import { applyAliases, applyRenames, type AliasOverrides, type ModeKey, type RenameMaps } from '../../core/overlay'
import type { DesignSystem, Inventory, MergeDryRun, MergeSuggestion } from '../../shared/types'
import type { Naming } from '../lib/pipeline'

export interface Overlays {
  renames: RenameMaps
  aliasOverrides: AliasOverrides
  mergeIds: Set<string>
}

export type RenameScope = keyof RenameMaps // 'prim' | 'sem' | 'text'

export interface ComposeOptions {
  themeMode: 'single' | 'light-dark'
  semantic: boolean
  naming: Naming
  inventory?: Inventory
}

export interface Composed {
  /** Base after the optional dark-mode derivation, BEFORE alias/rename overlays.
   *  The canonical name space the inspector's repoint/swap/rename edits key on. */
  themed: DesignSystem
  /** Post theme/alias/rename, suggestion refs remapped, BEFORE merge replay —
   *  the exact base replayMergeSuggestions runs against. */
  curatedBase: DesignSystem
  /** After merge replay, before the semantic re-normalize pass. */
  display: DesignSystem
  /** After the optional semantic re-normalize — what Preview/Apply consume. */
  final: DesignSystem
  /** Suggestion ids that actually folded (a desired merge that conflicts is
   *  silently dropped from this list but keeps its dry-run below). */
  appliedMergeIds: string[]
  /** Per-desired-suggestion structural impact, including blocked ones. */
  dryRuns: Record<string, MergeDryRun>
  fingerprint: string
}

export function emptyOverlays(): Overlays {
  return { renames: { prim: {}, sem: {}, text: {} }, aliasOverrides: { light: {}, dark: {} }, mergeIds: new Set() }
}

export function defaultMergeSelection(base: DesignSystem): Record<string, boolean> {
  return Object.fromEntries((base.suggestedMerges ?? []).map((m) => [m.id, m.defaultSelected === true]))
}

export function selectedMergeIds(selection: Record<string, boolean>): Set<string> {
  return new Set(Object.keys(selection).filter((id) => selection[id]))
}

/** Fresh overlays for a newly (re)built base, with the safe default merges
 *  pre-selected — used on every structural rebuild and after a re-base. */
export function seedOverlays(base: DesignSystem): Overlays {
  return { ...emptyOverlays(), mergeIds: selectedMergeIds(defaultMergeSelection(base)) }
}

/** Renames change canonical names, so suggestion refs must be remapped or replay
 *  would target names that no longer exist. */
function remapSuggestionRefs(suggestions: MergeSuggestion[], renames: RenameMaps): MergeSuggestion[] {
  const mapName = (s: MergeSuggestion, name: string) =>
    s.kind === 'color' ? (renames.prim[name] ?? name) : s.kind === 'role' ? (renames.sem[name] ?? name) : (renames.text[name] ?? name)
  return suggestions.map((s) => ({ ...s, from: s.from.map((n) => mapName(s, n)), into: mapName(s, s.into) }))
}

export function composeSystem(base: DesignSystem, overlays: Overlays, options: ComposeOptions): Composed {
  const themed = options.themeMode === 'light-dark' && base.semanticColors.length ? deriveDarkMode(base, options.naming) : base
  const aliased = applyAliases(themed, overlays.aliasOverrides)
  const renamed = applyRenames(aliased, overlays.renames)
  const curatedBase: DesignSystem = { ...renamed, suggestedMerges: remapSuggestionRefs(base.suggestedMerges ?? [], overlays.renames) }

  const replay = replayMergeSuggestions(curatedBase, overlays.mergeIds)
  const display = replay.system
  const final = options.semantic ? normalizeSystem(display, options.inventory) : display
  return {
    themed,
    curatedBase,
    display,
    final,
    appliedMergeIds: replay.appliedSuggestionIds,
    dryRuns: replay.dryRuns,
    fingerprint: fingerprintSystem(final),
  }
}

/** before/after pair for one suggestion's document-impact request: the current
 *  applied set without vs. with the suggestion, replayed from the curated base
 *  so the impact reflects every other active merge. */
export function mergeImpactPair(
  curatedBase: DesignSystem,
  appliedIds: ReadonlySet<string>,
  suggestionId: string,
): { before: DesignSystem; after: DesignSystem } {
  const without = new Set([...appliedIds].filter((id) => id !== suggestionId))
  const withId = new Set([...without, suggestionId])
  return { before: replayMergeSuggestions(curatedBase, without).system, after: replayMergeSuggestions(curatedBase, withId).system }
}

/* ---------- pure, immutable overlay edits ---------- */

/** Set or clear one rename. An empty/whitespace target clears the override. */
export function setRename(overlays: Overlays, scope: RenameScope, name: string, next: string): Overlays {
  const map = { ...overlays.renames[scope] }
  const trimmed = next.trim()
  if (!trimmed || trimmed === name) delete map[name]
  else map[name] = trimmed
  return { ...overlays, renames: { ...overlays.renames, [scope]: map } }
}

/** Repoint one role to a primitive in the given mode. */
export function setAlias(overlays: Overlays, mode: ModeKey, role: string, primitive: string): Overlays {
  return { ...overlays, aliasOverrides: { ...overlays.aliasOverrides, [mode]: { ...overlays.aliasOverrides[mode], [role]: primitive } } }
}

/** The primitive a role currently resolves to in `mode`: an override if present,
 *  else the role's value on the themed (pre-overlay) system. */
export function resolvedAlias(themed: DesignSystem, overlays: Overlays, mode: ModeKey, role: string): string {
  const override = overlays.aliasOverrides[mode][role]
  if (override !== undefined) return override
  const sc = themed.semanticColors.find((s) => s.name === role)
  return (mode === 'dark' ? (sc?.darkAlias ?? sc?.alias) : sc?.alias) ?? ''
}

/** Swap two roles' resolved primitives in one mode. */
export function swapAliases(themed: DesignSystem, overlays: Overlays, mode: ModeKey, roleA: string, roleB: string): Overlays {
  const a = resolvedAlias(themed, overlays, mode, roleA)
  const b = resolvedAlias(themed, overlays, mode, roleB)
  return setAlias(setAlias(overlays, mode, roleA, b), mode, roleB, a)
}

/** Add/remove a suggestion from the desired merge set. */
export function toggleMerge(overlays: Overlays, id: string): Overlays {
  const mergeIds = new Set(overlays.mergeIds)
  if (mergeIds.has(id)) mergeIds.delete(id)
  else mergeIds.add(id)
  return { ...overlays, mergeIds }
}
