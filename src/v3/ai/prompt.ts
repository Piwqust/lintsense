// The V3 prompt. The opinionated, consolidating system instructions live in the
// shared builder (core/prompt). V3's job here is to feed it ΔE clustering hints
// so the model gets an explicit "these scanned ids are perceptually close — fold
// each cluster into one token" signal, which a model otherwise tends to ignore.

import { buildPrompt } from '../../core/prompt'
import type { Inventory, MergeGroup } from '../../shared/types'

export function buildSystemPrompt(inventory: Inventory, clusters: MergeGroup[] = []): string {
  return buildPrompt(inventory, clusters)
}
