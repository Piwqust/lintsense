// Read-only helpers for the verdict's compact "what the AI proposes" view: the
// consolidation headline (how many scanned values folded into how many tokens) and
// the placement evidence behind each token (the structural roles / nearby labels
// the scan recorded for the raw values it was built from). All pure — they derive
// from the validated system + the original inventory, never mutate either.

import type { DesignSystem, Inventory, RawColor, RawTextToken } from '../../shared/types'
import { rankTags } from '../../core/placement'

export interface SystemSummary {
  /** Distinct scanned color values that were folded into the color tokens. */
  scannedColors: number
  /** Distinct scanned text values folded into the text styles. */
  scannedText: number
  colorTokens: number
  roleTokens: number
  textTokens: number
  modeCount: number
}

/** The consolidation headline: scanned-value counts vs the resulting token counts. */
export function summarize(system: DesignSystem): SystemSummary {
  return {
    scannedColors: system.colorPrimitives.reduce((total, primitive) => total + primitive.fromIds.length, 0),
    scannedText: system.textTokens.reduce((total, token) => total + token.fromIds.length, 0),
    colorTokens: system.colorPrimitives.length,
    roleTokens: system.semanticColors.length,
    textTokens: system.textTokens.length,
    modeCount: system.modes?.length ?? 1,
  }
}

/** Where a color actually sits, gathered from the raw values it was built from. */
export interface ColorEvidence {
  roles: string[] // ranked structural jobs: background, surface, border, …
  near: string[] // a representative nearby label
}

export function colorEvidence(fromIds: readonly string[], rawById: Map<string, RawColor>): ColorEvidence {
  const roles: string[] = []
  const near: string[] = []
  for (const id of fromIds) {
    const raw = rawById.get(id)
    if (!raw) continue
    if (raw.roles) roles.push(...raw.roles)
    if (raw.nearText) near.push(...raw.nearText)
  }
  return { roles: rankTags(roles, 2), near: rankTags(near, 1) }
}

/** Ranked element archetypes (button, input, card…) behind a text token. */
export function textEvidence(fromIds: readonly string[], rawById: Map<string, RawTextToken>): string[] {
  const roles: string[] = []
  for (const id of fromIds) {
    const raw = rawById.get(id)
    if (raw?.roles) roles.push(...raw.roles)
  }
  return rankTags(roles, 2)
}

export function colorIndex(inventory: Inventory | null): Map<string, RawColor> {
  return new Map((inventory?.colors ?? []).map((color) => [color.id, color]))
}

export function textIndex(inventory: Inventory | null): Map<string, RawTextToken> {
  return new Map((inventory?.type ?? []).map((token) => [token.id, token]))
}
