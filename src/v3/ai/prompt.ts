// The compact V3 prompt. Reuses the battle-tested columnar builder; V3 always
// lets the AI propose the merges itself (no pre-clustered groups), matching the
// AI-decides-everything model. M3 enriches this with per-merge confidence.

import { buildPrompt } from '../../core/prompt'
import type { Inventory } from '../../shared/types'

export function buildSystemPrompt(inventory: Inventory): string {
  return buildPrompt(inventory, [])
}
