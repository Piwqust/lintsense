// Deterministic clean-up applied to a validated AI system before the verdict.
// The model (especially a smaller one) tends to leave four rough edges: it echoes
// fractional / off-scale font sizes, it mislabels a color's role (a text color
// named "background"), it emits fully-transparent cruft, and it under-proposes
// merges for near-identical colors. This layer is the EXPERT NET: it snaps sizes
// onto a real ramp and corrects the hard role contradictions deterministically,
// then ADDS reversible merge suggestions — it never folds anything itself, so the
// base stays trustworthy and every merge is still the user's to accept.

import { hexToOklch } from '../../core/color'
import { withLocalMergeSuggestions } from '../../core/heuristic'
import { normalizeSystem } from '../../core/normalize'
import { rankTags } from '../../core/placement'
import type { DesignSystem, Inventory } from '../../shared/types'
import { colorEvidence, colorIndex } from '../state/summary'

/** The Designer UI ramp: 2px steps through the body range, widening for display
 *  sizes. Scanned sizes snap onto this so the system never carries off-scale
 *  values like 15/17/19 sitting next to each other. */
const SIZE_RAMP = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64]

/** Snap a pixel size onto the ramp (nearest step, ties round up). Past the top of
 *  the ramp, round to the nearest 8px so very large display sizes stay clean too.
 *  Always returns a whole number, so it also subsumes the old decimal rounding. */
export function snapToRamp(px: number): number {
  const max = SIZE_RAMP[SIZE_RAMP.length - 1]
  if (px >= max) return Math.round(px / 8) * 8
  let best = SIZE_RAMP[0]
  let bestDist = Infinity
  for (const step of SIZE_RAMP) {
    const dist = Math.abs(step - px)
    // Strict `<` keeps the first (lower) step; the tie clause prefers the higher
    // step on an exact tie, so a half-step rounds up (15 -> 16, 30 -> 32).
    if (dist < bestDist || (dist === bestDist && step > best)) {
      best = step
      bestDist = dist
    }
  }
  return best
}

/** Whole-number pixel sizes only. Kept for the snap-off path: the AI sometimes
 *  echoes a scanned fractional size (e.g. 10.4) and the product wants integer Text
 *  Style sizes, with no decimals. */
export function roundSizes(system: DesignSystem): DesignSystem {
  return {
    ...system,
    fontSizes: system.fontSizes.map((size) => ({ ...size, value: Math.round(size.value) })),
    textTokens: system.textTokens.map((token) => ({ ...token, fontSize: Math.round(token.fontSize) })),
  }
}

/** Snap every size onto the ramp and COLLAPSE the size axis: when several keys snap
 *  to the same value, keep one canonical key per value and repoint each text token
 *  to it (dropping orphaned axis entries). This is what folds 15/16/17 into one
 *  step. Token NAMES are untouched — tokens that become identical are offered as
 *  reversible size merges by the suggestion pass, never auto-folded here. */
export function snapSizesToRamp(system: DesignSystem): DesignSystem {
  const canonByValue = new Map<number, string>() // snapped value -> canonical key
  const remap = new Map<string, string>() // old key -> canonical key
  const fontSizes: DesignSystem['fontSizes'] = []
  for (const size of system.fontSizes) {
    const snapped = snapToRamp(size.value)
    const canonical = canonByValue.get(snapped)
    if (canonical) {
      remap.set(size.key, canonical)
      continue
    }
    canonByValue.set(snapped, size.key)
    remap.set(size.key, size.key)
    fontSizes.push({ key: size.key, value: snapped })
  }
  return {
    ...system,
    fontSizes,
    textTokens: system.textTokens.map((token) => ({
      ...token,
      sizeKey: remap.get(token.sizeKey) ?? token.sizeKey,
      fontSize: snapToRamp(token.fontSize),
    })),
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

// Role suffixes that are safe to carry across a structural re-group (e.g.
// background/subtle -> text/subtle reads fine); anything else falls back to
// "default" so we never produce an odd name like text/canvas.
const GENERIC_SUFFIX = /^(default|muted|subtle|strong|inverse|on-[a-z0-9-]+)$/

function uniqueRoleName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name)
    return name
  }
  let n = 2
  while (used.has(`${name}-${n}`)) n++
  const out = `${name}-${n}`
  used.add(out)
  return out
}

/** The on-* text variant implied by the text's own lightness and the surface it
 *  sits on: a saturated surface → on-brand; a text that contrasts its surface
 *  (light text on a dark surface, or dark on light) → on-inverse; else plain
 *  default. This is why a white button label reads as text/on-brand and white card
 *  text as text/on-inverse — the variant comes from the surface, not the hue. */
function textVariant(lightness: number, surface: string[]): string {
  if (surface.includes('brand')) return 'on-brand'
  if ((lightness > 0.5 && surface.includes('dark')) || (lightness < 0.5 && surface.includes('light'))) return 'on-inverse'
  return 'default'
}

/** Conservative role correction. Fixes three hard, model-proof mistakes from where a
 *  color actually sits, leaving brand/feedback/accent/border/icon to the AI:
 *  (1) a color painted on TEXT but named background/surface → text, variant by surface;
 *  (2) a color painted on a BACKGROUND/SURFACE but named text → its structural group;
 *  (3) a near-white or near-black TEXT color named "muted"/"subtle" (those are
 *  mid-tone greys) → the right on-* variant for its surface. A no-op when there is no
 *  placement evidence, so an evidence-free system is untouched; references in
 *  suggestedMerges are remapped so a renamed role never dangles. */
export function correctRoles(system: DesignSystem, inventory: Inventory): DesignSystem {
  const rawById = colorIndex(inventory)
  const primByName = new Map(system.colorPrimitives.map((primitive) => [primitive.name, primitive]))
  const used = new Set(system.semanticColors.map((role) => role.name))
  const renames = new Map<string, string>()

  // The dominant surface tags behind a color's text usages, ranked across its ids.
  const surfaceOf = (fromIds: readonly string[]): string[] => {
    const tags: string[] = []
    for (const id of fromIds) {
      const raw = rawById.get(id)
      if (raw?.onSurface) tags.push(...raw.onSurface)
    }
    return rankTags(tags, 2)
  }

  const semanticColors = system.semanticColors.map((role) => {
    const primitive = primByName.get(role.alias)
    if (!primitive) return role
    const dominant = colorEvidence(primitive.fromIds, rawById).roles[0]
    if (!dominant) return role
    const [group, variant = 'default'] = role.name.split('/')

    let next: string | null = null
    if (dominant === 'text' && (group === 'background' || group === 'surface')) {
      next = `text/${textVariant(hexToOklch(primitive.value).l, surfaceOf(primitive.fromIds))}`
    } else if ((dominant === 'background' || dominant === 'surface') && group === 'text') {
      next = `${dominant}/${GENERIC_SUFFIX.test(variant) ? variant : 'default'}`
    } else if (group === 'text' && (variant === 'muted' || variant === 'subtle')) {
      const lightness = hexToOklch(primitive.value).l
      if (lightness > 0.82 || lightness < 0.18) next = `text/${textVariant(lightness, surfaceOf(primitive.fromIds))}`
    }
    if (!next || next === role.name) return role

    used.delete(role.name)
    const renamed = uniqueRoleName(next, used)
    renames.set(role.name, renamed)
    return { ...role, name: renamed }
  })

  if (renames.size === 0) return system
  // Keep any AI role-merge suggestion valid after a rename (size/color suggestions
  // reference primitive/text names, which this pass never changes).
  const suggestedMerges = system.suggestedMerges?.map((merge) =>
    merge.kind === 'role'
      ? { ...merge, from: merge.from.map((name) => renames.get(name) ?? name), into: renames.get(merge.into) ?? merge.into }
      : merge,
  )
  return { ...system, semanticColors, ...(suggestedMerges ? { suggestedMerges } : {}) }
}

/** Options that gate the two opinionated passes (both default on). */
export interface RefineOptions {
  /** Snap font sizes onto the ramp and collapse the size axis. */
  snapSizes?: boolean
  /** Correct hard structural role contradictions (text vs background). */
  correctRoles?: boolean
}

/** Tidy a validated AI reply into an expert-grade base: sizes on a clean ramp,
 *  roles consistent with where each color sits, no fully-transparent cruft, and
 *  merge suggestions enriched with the near-duplicates the model may have missed.
 *  Only values/roles are normalized and suggestions ADDED; nothing is folded. */
export function refineSystem(system: DesignSystem, inventory: Inventory, options?: RefineOptions): DesignSystem {
  const snap = options?.snapSizes ?? true
  const fixRoles = options?.correctRoles ?? true
  let tidied = snap ? snapSizesToRamp(system) : roundSizes(system)
  tidied = dropFullyTransparent(tidied)
  if (fixRoles) tidied = correctRoles(tidied, inventory)
  // Guarantee semantic coverage: give every primitive a role the model skipped, so
  // EVERY bound layer gets a semantic token (not a bare primitive). Additive only.
  tidied = normalizeSystem(tidied, inventory)
  return withLocalMergeSuggestions(tidied, inventory)
}
