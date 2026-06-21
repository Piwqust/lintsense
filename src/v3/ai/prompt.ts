// The V3 prompt. The opinionated, consolidating system instructions live in the
// shared builder (core/prompt). V3's job here is to feed it ΔE clustering hints —
// so the model gets an explicit "these scanned ids are perceptually close — fold
// each cluster into one token" signal — plus the user's naming choices (scale +
// neutral family), free-text rules, and any authoritative key colors from Settings.

import { buildPrompt } from '../../core/prompt'
import { DEFAULT_NAMING, type NamingPreset } from '../../core/naming'
import type { Inventory, KeyColors, MergeGroup } from '../../shared/types'

export interface SystemPromptOptions {
  /** Authoritative role colors that override the AI's guesses. */
  keyColors?: KeyColors
  /** Free-text naming rules from Settings. */
  customRules?: string
  /** Scale + neutral-family preset from Settings. */
  naming?: NamingPreset
}

export function buildSystemPrompt(inventory: Inventory, clusters: MergeGroup[] = [], opts: SystemPromptOptions = {}): string {
  return buildPrompt(inventory, clusters, opts.keyColors, opts.customRules, opts.naming ?? DEFAULT_NAMING)
}
