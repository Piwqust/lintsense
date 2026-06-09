// Final, deterministic cleanup for generated design systems.
//
// Used after generation and before apply/export to:
//   1) guarantee every color primitive has at least one semantic alias, and
//   2) repoint readable foreground roles such as `text/link` to an AA-safe
//      primitive when a better same-family option exists.

import { contrastRatio, deltaE2000, hexToOklch } from './color'
import type { ColorPrimitive, DesignSystem, Inventory, SemanticColor } from '../shared/types'

function uniqueName(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  let n = 2
  while (used.has(`${base}-${n}`)) n++
  const name = `${base}-${n}`
  used.add(name)
  return name
}

function stripAlpha(hex: string): string {
  const clean = hex.trim()
  return clean.length >= 9 ? clean.slice(0, 7) : clean
}

function primitiveFamily(name: string): string {
  return name.split('/')[0]
}

function colorRoleFromContext(contexts?: string[]): string | null {
  const s = (contexts ?? []).join(' ').toLowerCase()
  if (!s) return null
  if (/button|cta|primary|brand/.test(s)) return 'brand'
  if (/border|stroke|outline|divider/.test(s)) return 'border'
  if (/background|canvas|backdrop/.test(s)) return 'background'
  if (/surface|card|sheet|panel|modal/.test(s)) return 'surface'
  if (/icon/.test(s)) return 'icon'
  return null
}

function primitiveLightness(hex: string): number {
  return hexToOklch(stripAlpha(hex)).l
}

function fallbackSemanticName(prim: ColorPrimitive, contexts: string[] | undefined, used: Set<string>): string {
  const role = colorRoleFromContext(contexts)
  if (role === 'background') {
    const l = primitiveLightness(prim.value)
    const base = l > 0.85 ? 'background/canvas' : l < 0.25 ? 'background/inverse' : 'background/subtle'
    return uniqueName(base, used)
  }
  if (role === 'surface') return uniqueName('surface/default', used)
  if (role === 'border') return uniqueName('border/default', used)
  if (role === 'icon') return uniqueName('icon/default', used)
  if (role === 'brand') return uniqueName('brand/primary', used)
  return uniqueName(`palette/${prim.name.replace(/\//g, '-')}`, used)
}

function collectContexts(prim: ColorPrimitive, inventory?: Inventory): string[] | undefined {
  if (!inventory) return undefined
  const byId = new Map(inventory.colors.map((c) => [c.id, c.contexts ?? []]))
  const set = new Set<string>()
  for (const id of prim.fromIds) for (const ctx of byId.get(id) ?? []) set.add(ctx)
  return set.size ? [...set] : undefined
}

function aliasByName(system: DesignSystem, name: string): SemanticColor | undefined {
  return system.semanticColors.find((s) => s.name === name)
}

function primitiveByName(system: DesignSystem, name: string): ColorPrimitive | undefined {
  return system.colorPrimitives.find((p) => p.name === name)
}

function semanticValue(system: DesignSystem, name: string): string | undefined {
  const sem = aliasByName(system, name)
  if (!sem) return undefined
  return primitiveByName(system, sem.alias)?.value
}

function backgroundForContrast(system: DesignSystem): string {
  const preferred = [
    'background/canvas',
    'background/default',
    'surface/default',
    'background/subtle',
    'surface/raised',
  ]
  for (const name of preferred) {
    const value = semanticValue(system, name)
    if (value) return stripAlpha(value)
  }

  let lightest: ColorPrimitive | undefined
  let bestL = -Infinity
  for (const prim of system.colorPrimitives) {
    const l = primitiveLightness(prim.value)
    if (l > bestL) {
      bestL = l
      lightest = prim
    }
  }
  return lightest ? stripAlpha(lightest.value) : '#ffffff'
}

function chooseAccessiblePrimitive(
  current: ColorPrimitive,
  prims: ColorPrimitive[],
  background: string,
): ColorPrimitive | undefined {
  const sameFamily = primitiveFamily(current.name)
  const currentValue = stripAlpha(current.value)

  const bestOf = (pool: ColorPrimitive[]): ColorPrimitive | undefined => {
    let best: ColorPrimitive | undefined
    let bestD = Infinity
    for (const candidate of pool) {
      const value = stripAlpha(candidate.value)
      if (contrastRatio(value, background) < 4.5) continue
      const d = deltaE2000(currentValue, value)
      if (d < bestD) {
        bestD = d
        best = candidate
      }
    }
    return best
  }

  return bestOf(prims.filter((p) => primitiveFamily(p.name) === sameFamily)) ?? bestOf(prims)
}

/** Returns a copy of the system with semantic coverage repaired and any
 *  low-contrast `text/link` alias repointed to a more accessible primitive. */
export function normalizeSystem(system: DesignSystem, inventory?: Inventory): DesignSystem {
  let semanticColors = system.semanticColors.map((s) => ({ ...s }))

  const link = semanticColors.find((s) => s.name === 'text/link')
  if (link) {
    const current = primitiveByName(system, link.alias)
    const background = backgroundForContrast({ ...system, semanticColors })
    if (current && contrastRatio(stripAlpha(current.value), background) < 4.5) {
      const best = chooseAccessiblePrimitive(current, system.colorPrimitives, background)
      if (best && best.name !== link.alias) {
        semanticColors = semanticColors.map((s) => (s.name === 'text/link' ? { ...s, alias: best.name } : s))
      }
    }
  }

  const usedNames = new Set(semanticColors.map((s) => s.name))
  const aliasedPrims = new Set<string>()
  for (const sem of semanticColors) {
    aliasedPrims.add(sem.alias)
    if (sem.darkAlias) aliasedPrims.add(sem.darkAlias)
  }

  for (const prim of system.colorPrimitives) {
    if (aliasedPrims.has(prim.name)) continue
    const fallback = fallbackSemanticName(prim, collectContexts(prim, inventory), usedNames)
    semanticColors.push({ name: fallback, alias: prim.name })
    aliasedPrims.add(prim.name)
  }

  return { ...system, semanticColors }
}
