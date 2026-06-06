// Live "what will this produce" estimate for the Review step. Reuses the
// deterministic builder so the numbers match the Instant-draft output exactly;
// the AI path may differ slightly, hence "estimate".

import type { Inventory, MergeGroup } from '../shared/types'
import { buildHeuristicSystem } from './heuristic'

export interface Estimate {
  primitives: number
  semantic: number
  text: number
}

export function estimateResult(inventory: Inventory, accepted: MergeGroup[], semantic: boolean): Estimate {
  const system = buildHeuristicSystem(inventory, accepted)
  return {
    primitives: system.colorPrimitives.length,
    semantic: semantic ? system.semanticColors.length : 0,
    text: system.textTokens.length,
  }
}
