// Auto-derive a Dark mode from a single-mode DesignSystem. Pure logic (no figma
// APIs) — runs in the UI, unit-tested, and fully reversible (re-run on the base
// system, or drop `modes`/`darkAlias` to go back to single mode).
//
// Model: modes live on the SEMANTIC collection only (primitives are mode-agnostic
// raw values — Tailwind/Radix/Figma best practice). Each role keeps its Light
// alias and gains a `darkAlias`:
//   - Neutral roles (surfaces, text, borders) INVERT their lightness (a light
//     canvas becomes a dark canvas, dark text becomes light text). The inverted
//     primitive is reused if a near-match already exists, otherwise synthesized
//     (a gray at the target lightness) and added to colorPrimitives — named on the
//     active scale + neutral family, so it works for Tailwind/numeric/radix alike.
//   - Chromatic roles (brand, feedback, accent) keep their alias — the brand hue
//     should stay constant across themes. Everything stays editable in Refine.

import type { ColorPrimitive, DesignSystem } from '../shared/types'
import { hexToOklch } from './color'
import { colorFamily } from './heuristic'
import { DEFAULT_NAMING, scaleStep, type NamingPreset } from './naming'

export const LIGHT = 'Light'
export const DARK = 'Dark'

// Reuse an existing neutral primitive as the dark twin when its lightness is
// within this of the inverted target — otherwise synthesize a fresh gray.
const REUSE_TOLERANCE = 0.06

function isOpaque(value: string): boolean {
  return value.length < 8 // '#rrggbb' (7) is opaque; '#rrggbbaa' (9) carries alpha
}

function isNeutral(hex: string): boolean {
  return colorFamily(hex) === 'neutral'
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/** A gray '#gggggg' whose OKLCH lightness is closest to targetL (binary search —
 *  L increases monotonically with the channel value). */
function grayForLightness(targetL: number): string {
  let lo = 0
  let hi = 255
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const g = mid.toString(16).padStart(2, '0')
    if (hexToOklch(`#${g}${g}${g}`).l < targetL) lo = mid + 1
    else hi = mid
  }
  const g = lo.toString(16).padStart(2, '0')
  return `#${g}${g}${g}`
}

/**
 * Returns a copy of `system` with a Dark mode derived onto every SemanticColor
 * (`modes = ['Light','Dark']`). New dark-side primitives may be appended to
 * `colorPrimitives`. Scale/neutral-family aware; safe on a single-mode system.
 */
export function deriveDarkMode(system: DesignSystem, naming: NamingPreset = DEFAULT_NAMING): DesignSystem {
  const primitives: ColorPrimitive[] = system.colorPrimitives.map((p) => ({ ...p, fromIds: [...p.fromIds] }))
  const byName = new Map(primitives.map((p) => [p.name, p]))
  const usedNames = new Set(primitives.map((p) => p.name))

  // Opaque neutral primitives with their lightness, so we can reuse the palette's
  // own dark/light grays as the inverted twins (e.g. the dark text color becomes
  // the dark canvas) before synthesizing anything.
  const neutrals = primitives
    .filter((p) => isOpaque(p.value) && isNeutral(p.value))
    .map((p) => ({ name: p.name, l: hexToOklch(p.value).l }))

  function darkNeutralName(targetL: number): string {
    let best: { name: string; l: number } | null = null
    let bestD = Infinity
    for (const n of neutrals) {
      const d = Math.abs(n.l - targetL)
      if (d < bestD) {
        bestD = d
        best = n
      }
    }
    if (best && bestD <= REUSE_TOLERANCE) return best.name
    const name = uniqueNeutralName(scaleStep(targetL, true, naming.scale), naming.neutralFamily, usedNames)
    const prim: ColorPrimitive = { name, value: grayForLightness(targetL), fromIds: [] }
    primitives.push(prim)
    byName.set(name, prim)
    usedNames.add(name)
    neutrals.push({ name, l: targetL })
    return name
  }

  const semanticColors = system.semanticColors.map((sem) => {
    const prim = byName.get(sem.alias)
    // Unknown alias or a chromatic/alpha primitive → keep the Light alias in Dark.
    if (!prim || !isOpaque(prim.value) || !isNeutral(prim.value)) {
      return { ...sem, darkAlias: sem.alias }
    }
    const targetL = clamp01(1 - hexToOklch(prim.value).l)
    return { ...sem, darkAlias: darkNeutralName(targetL) }
  })

  return { ...system, colorPrimitives: primitives, semanticColors, modes: [LIGHT, DARK] }
}

function uniqueNeutralName(step: string, family: string, used: Set<string>): string {
  const base = `${family}/${step}`
  if (!used.has(base)) return base
  let n = 2
  while (used.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}
