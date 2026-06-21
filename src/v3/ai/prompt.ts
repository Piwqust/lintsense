// The compact V3 prompt. Reuses the battle-tested columnar builder; V3 always
// lets the AI propose the merges itself (no pre-clustered groups), matching the
// AI-decides-everything model, then asks for a per-merge confidence the verdict
// surfaces. The confidence instruction lives here (not in the shared builder) so
// the V3 boundary owns its extra contract; the strict parser validates it.

import { buildPrompt } from '../../core/prompt'
import type { Inventory } from '../../shared/types'

const CONFIDENCE_INSTRUCTION =
  'Additionally, for EVERY suggestedMerges entry include a "confidence" field: a number from 0 to 1 (two decimals) for how sure you are the consolidation is safe and correct, e.g. {"kind":"color","from":["blue/400"],"into":"blue/500","rationale":"Both are the primary action.","tier":"optional","confidence":0.82}. Keep every other field exactly as specified above.'

export function buildSystemPrompt(inventory: Inventory): string {
  return `${buildPrompt(inventory, [])}\n\n${CONFIDENCE_INSTRUCTION}`
}
