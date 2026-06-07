// Auto-derive a Dark mode from a single-mode DesignSystem. Pure logic (no figma
// APIs) — runs in the UI, unit-tested, and fully reversible (re-run on the base
// system, or drop `modes`/`darkAlias` to go back to single mode).
//
// Model: modes live on the SEMANTIC collection only (primitives are mode-agnostic
// raw values — Tailwind/Radix/Figma best practice). Each role keeps its Light
// alias and gains a `darkAlias`:
//   - Neutral roles (surfaces, text, borders) MIRROR their lightness step
//     (0↔1000, 50↔950, …) so a light canvas becomes a dark canvas, dark text
//     becomes light text, etc. The mirrored primitive is reused if it already
//     exists in the palette, otherwise synthesized (a gray at the target
//     lightness) and added to colorPrimitives.
//   - Chromatic roles (brand, feedback, accent) keep their alias — the brand hue
//     should stay constant across themes. Everything stays editable in Refine.

import type { ColorPrimitive, DesignSystem } from '../shared/types'
import { hexToOklch } from './color'
import { colorFamily, lightnessStep } from './heuristic'

export const LIGHT = 'Light'
export const DARK = 'Dark'

// Tailwind step ↔ its mirror across the lightness axis.
const MIRROR: Record<number, number> = {
  0: 1000, 50: 950, 100: 900, 200: 800, 300: 700, 400: 600, 500: 500,
  600: 400, 700: 300, 800: 200, 900: 100, 950: 50, 1000: 0,
}

// Representative OKLCH lightness per neutral step (upper edge of each band in
// lightnessStep), used when synthesizing a gray that doesn't exist yet.
const STEP_L: Record<number, number> = {
  0: 0.995, 50: 0.95, 100: 0.9, 200: 0.82, 300: 0.74, 400: 0.66, 500: 0.58,
  600: 0.5, 700: 0.42, 800: 0.33, 900: 0.22, 950: 0.13, 1000: 0.02,
}

function isOpaque(value: string): boolean {
  return value.length < 8 // '#rrggbb' (7) is opaque; '#rrggbbaa' (9) carries alpha
}

function isNeutral(hex: string): boolean {
  return colorFamily(hex) === 'neutral'
}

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
 * `colorPrimitives`. Idempotent-ish: safe to call on a single-mode system.
 */
export function deriveDarkMode(system: DesignSystem): DesignSystem {
  const primitives: ColorPrimitive[] = system.colorPrimitives.map((p) => ({ ...p, fromIds: [...p.fromIds] }))
  const byName = new Map(primitives.map((p) => [p.name, p]))
  const usedNames = new Set(primitives.map((p) => p.name))

  // Index opaque neutral primitives by their lightness step so we can reuse an
  // existing mirror (e.g. the palette's dark text color becomes the dark canvas).
  const neutralByStep = new Map<number, string>()
  for (const p of primitives) {
    if (isOpaque(p.value) && isNeutral(p.value)) {
      const step = lightnessStep(p.value, true)
      if (!neutralByStep.has(step)) neutralByStep.set(step, p.name)
    }
  }

  function darkNeutralName(step: number): string {
    const existing = neutralByStep.get(step)
    if (existing) return existing
    const name = uniqueNeutralName(step, usedNames)
    const value = grayForLightness(STEP_L[step] ?? 0.5)
    const prim: ColorPrimitive = { name, value, fromIds: [] }
    primitives.push(prim)
    byName.set(name, prim)
    usedNames.add(name)
    neutralByStep.set(step, name)
    return name
  }

  const semanticColors = system.semanticColors.map((sem) => {
    const prim = byName.get(sem.alias)
    // Unknown alias or an alpha primitive → keep the Light alias in Dark too.
    if (!prim || !isOpaque(prim.value) || !isNeutral(prim.value)) {
      return { ...sem, darkAlias: sem.alias }
    }
    const srcStep = lightnessStep(prim.value, true)
    const darkStep = MIRROR[srcStep] ?? srcStep
    return { ...sem, darkAlias: darkNeutralName(darkStep) }
  })

  return { ...system, colorPrimitives: primitives, semanticColors, modes: [LIGHT, DARK] }
}

function uniqueNeutralName(step: number, used: Set<string>): string {
  const base = `neutral/${step}`
  if (!used.has(base)) return base
  let n = 2
  while (used.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}
