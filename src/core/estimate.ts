// Live "what will this produce" estimate for the Review step. Reuses the
// deterministic builder so the numbers match the Instant-draft output exactly;
// the AI path may differ slightly, hence "estimate".

import type { Inventory, KeyColors, MergeGroup } from '../shared/types'
import { buildHeuristicSystem } from './heuristic'
import { DEFAULT_NAMING, type NamingPreset } from './naming'

export interface Estimate {
  primitives: number
  semantic: number
  text: number
}

export function estimateResult(
  inventory: Inventory,
  accepted: MergeGroup[],
  semantic: boolean,
  keyColors?: KeyColors,
  naming: NamingPreset = DEFAULT_NAMING,
): Estimate {
  // Mirror the Instant-draft builder exactly (same key colors + naming preset) so
  // the "Will produce ≈ N" count matches what Generate actually emits.
  const system = buildHeuristicSystem(inventory, accepted, keyColors, naming)
  return {
    primitives: system.colorPrimitives.length,
    semantic: semantic ? system.semanticColors.length : 0,
    text: system.textTokens.length,
  }
}
