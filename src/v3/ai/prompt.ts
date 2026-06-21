// The compact V3 prompt. Reuses the battle-tested columnar builder; V3 always
// lets the AI propose the merges itself (no pre-clustered groups), matching the
// AI-decides-everything model, then asks for a per-merge confidence the verdict
// surfaces. The confidence instruction lives here (not in the shared builder) so
// the V3 boundary owns its extra contract; the strict parser validates it.

import { buildPrompt } from '../../core/prompt'
import type { Inventory } from '../../shared/types'

const CONFIDENCE_INSTRUCTION =
  'Additionally, for EVERY suggestedMerges entry include a "confidence" field: a number from 0 to 1 (two decimals) for how sure you are the consolidation is safe and correct, e.g. {"kind":"color","from":["blue/400"],"into":"blue/500","rationale":"Both are the primary action.","tier":"optional","confidence":0.82}. Keep every other field exactly as specified above.'

// Quality guardrails for the typical rough edges of a smaller model: fractional
// sizes, an inconsistent size scale, too many near-identical tokens, and timid
// merging. (A deterministic pass also rounds sizes and re-offers missed merges,
// but instructing the model produces a cleaner first draft.)
const QUALITY_INSTRUCTION =
  'QUALITY RULES: ' +
  'Font sizes must be WHOLE pixel numbers (round to the nearest integer; never output a decimal like 10.4). ' +
  'Keep the size scale consistent and monotonic: a larger size key (xs<sm<md<lg<xl<2xl<3xl...) must always map to a larger pixel value, and reuse the SAME key for the same pixel size everywhere. ' +
  'Keep the system small: emit as FEW text styles as the content truly needs. A role like label or caption is for small UI text; do not assign large display sizes to it, and do not spread one role across many sizes. ' +
  'For colors, emit only the steps you actually need: collapse near-identical neutrals onto one step and avoid many near-duplicate opacity variants of the same color. ' +
  'Whenever two colors or two text styles are nearly identical, you MUST add a suggestedMerges entry for them rather than emitting both silently.'

export function buildSystemPrompt(inventory: Inventory): string {
  return `${buildPrompt(inventory, [])}\n\n${CONFIDENCE_INSTRUCTION}\n\n${QUALITY_INSTRUCTION}`
}
