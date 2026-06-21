// Deterministic clean-up applied to a validated AI system before the verdict.
// The model (especially a smaller one) tends to leave three rough edges: it
// echoes fractional scanned font sizes, it emits fully-transparent cruft, and it
// under-proposes merges for near-identical colors. This layer fixes all three
// WITHOUT ever folding anything itself: it tidies literal values and ADDS
// reversible merge suggestions, so the base stays trustworthy and every change is
// still the user's to accept in the verdict.

import { withLocalMergeSuggestions } from '../../core/heuristic'
import type { DesignSystem, Inventory } from '../../shared/types'

/** Whole-number pixel sizes. The AI sometimes echoes a scanned fractional size
 *  (e.g. 10.4); the product wants integer Text Style sizes, with no decimals. */
export function roundSizes(system: DesignSystem): DesignSystem {
  return {
    ...system,
    fontSizes: system.fontSizes.map((size) => ({ ...size, value: Math.round(size.value) })),
    textTokens: system.textTokens.map((token) => ({ ...token, fontSize: Math.round(token.fontSize) })),
  }
}

/** A fully transparent color (alpha 00, e.g. `0-a0`) carries no design
 *  information, so it should never become a managed variable. Drop it and any
 *  semantic role that aliased it in either mode. */
export function dropFullyTransparent(system: DesignSystem): DesignSystem {
  const isTransparent = (value: string) => /^#[0-9a-fA-F]{6}00$/.test(value)
  const dropped = new Set(system.colorPrimitives.filter((primitive) => isTransparent(primitive.value)).map((primitive) => primitive.name))
  if (dropped.size === 0) return system
  return {
    ...system,
    colorPrimitives: system.colorPrimitives.filter((primitive) => !dropped.has(primitive.name)),
    semanticColors: system.semanticColors.filter(
      (role) => !dropped.has(role.alias) && !(role.darkAlias != null && dropped.has(role.darkAlias)),
    ),
    suggestedMerges: (system.suggestedMerges ?? []).filter(
      (merge) => !dropped.has(merge.into) && !merge.from.some((name) => dropped.has(name)),
    ),
  }
}

/** Tidy a validated AI reply: integer sizes, no fully-transparent cruft, and
 *  merge suggestions enriched with the near-duplicate colors / sizes / roles the
 *  model may have missed (so the verdict can always offer to combine them). Only
 *  values are normalized and suggestions ADDED; nothing is folded here. */
export function refineSystem(system: DesignSystem, inventory: Inventory): DesignSystem {
  const tidied = dropFullyTransparent(roundSizes(system))
  return withLocalMergeSuggestions(tidied, inventory)
}
