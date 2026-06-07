// Grouping helpers for the preview/refine UI. Reuses the same hue-family and
// lightness-step logic the heuristic generator uses, so the previews match the
// system that will actually be produced.

import type { ColorPrimitive } from '../shared/types'
import { hexToOklch } from './color'
import { colorFamily } from './heuristic'
import { NEUTRAL_FAMILIES, scaleStep, type Scale } from './naming'

/** Canonical family order (matches the heuristic vocabulary, neutral first). */
export const FAMILY_ORDER = [
  'neutral',
  'red',
  'orange',
  'amber',
  'yellow',
  'green',
  'teal',
  'blue',
  'indigo',
  'violet',
  'pink',
]

export interface RampSwatch {
  id: string
  hex: string
  step: number
}
export interface HueGroup {
  family: string
  members: RampSwatch[]
}

function familyRank(family: string): number {
  // Neutral synonyms (gray/slate/zinc/…) sort with neutral, at the front.
  if ((NEUTRAL_FAMILIES as readonly string[]).includes(family)) return -1
  const i = FAMILY_ORDER.indexOf(family)
  return i === -1 ? FAMILY_ORDER.length : i
}

/** Group raw colors by hue family and sort each family light→dark, for the
 *  Review preview ("here's what your palette looks like organised"). Steps follow
 *  the active scale so the preview matches the generated names. */
export function groupByHue(colors: { id: string; hex: string }[], scale: Scale = 'tailwind'): HueGroup[] {
  const map = new Map<string, RampSwatch[]>()
  for (const c of colors) {
    const family = colorFamily(c.hex)
    const step = Number(scaleStep(hexToOklch(c.hex).l, family === 'neutral', scale))
    const arr = map.get(family) ?? map.set(family, []).get(family)!
    arr.push({ id: c.id, hex: c.hex, step })
  }
  const groups: HueGroup[] = []
  for (const [family, members] of map) {
    members.sort((a, b) => a.step - b.step || hexToOklch(b.hex).l - hexToOklch(a.hex).l)
    groups.push({ family, members })
  }
  groups.sort((a, b) => familyRank(a.family) - familyRank(b.family) || a.family.localeCompare(b.family))
  return groups
}

export interface PrimitiveGroup {
  family: string
  items: ColorPrimitive[]
}

function stepOf(name: string): number {
  const m = name.match(/\/(\d+)/)
  return m ? Number(m[1]) : 0
}
function familyOf(name: string): string {
  const slash = name.indexOf('/')
  return slash === -1 ? name : name.slice(0, slash)
}

/** Group generated color primitives by their family prefix (blue/500 → blue),
 *  ordered for the Refine ramps. */
export function groupPrimitives(prims: ColorPrimitive[]): PrimitiveGroup[] {
  const map = new Map<string, ColorPrimitive[]>()
  for (const p of prims) {
    const family = familyOf(p.name)
    const arr = map.get(family) ?? map.set(family, []).get(family)!
    arr.push(p)
  }
  const groups: PrimitiveGroup[] = []
  for (const [family, items] of map) {
    items.sort((a, b) => stepOf(a.name) - stepOf(b.name))
    groups.push({ family, items })
  }
  groups.sort((a, b) => familyRank(a.family) - familyRank(b.family) || a.family.localeCompare(b.family))
  return groups
}
