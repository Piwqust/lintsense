// Developer-mode verification: after applySystem writes to the document, re-read
// it independently and report what is actually there. This is deliberately NOT
// derived from ApplyResult — it re-measures from the live document so the report
// can catch write bugs (wrong value, missed rebind, mis-hidden variable).

import { deltaE2000 } from '../core/color'
import type { ApplyOptions, ApplyResult, DesignSystem, VerifySnapshot } from '../shared/types'

function ch(x: number): string {
  return Math.round(x * 255).toString(16).padStart(2, '0')
}
function rgbaToHex(c: RGBA): string {
  const base = `#${ch(c.r)}${ch(c.g)}${ch(c.b)}`
  return c.a < 0.999 ? base + ch(c.a) : base
}
function rgbToHex6(c: RGB): string {
  return `#${ch(c.r)}${ch(c.g)}${ch(c.b)}`
}

export async function buildVerifySnapshot(
  system: DesignSystem,
  options: ApplyOptions | undefined,
  result: ApplyResult,
): Promise<VerifySnapshot> {
  const wanted = new Set(['Primitives', 'Semantic'])
  const cols = await figma.variables.getLocalVariableCollectionsAsync()
  const collections: VerifySnapshot['collections'] = []
  const variables: VerifySnapshot['variables'] = []
  const valueMismatches: VerifySnapshot['valueMismatches'] = []
  const expected = new Map(system.colorPrimitives.map((p) => [p.name, p.value.toLowerCase()]))

  for (const c of cols) {
    if (!wanted.has(c.name)) continue
    collections.push({ name: c.name, modeCount: c.modes.length, variableCount: c.variableIds.length })
    const mode = c.modes[0].modeId
    for (const id of c.variableIds) {
      const v = await figma.variables.getVariableByIdAsync(id)
      if (!v) continue
      const raw = v.valuesByMode[mode]
      let value: string | undefined
      if (v.resolvedType === 'COLOR' && raw && typeof raw === 'object' && 'r' in raw) value = rgbaToHex(raw as RGBA)
      else if (raw != null && typeof raw !== 'object') value = String(raw)
      variables.push({ name: v.name, type: v.resolvedType, collection: c.name, hidden: v.hiddenFromPublishing === true, value })
      const exp = expected.get(v.name)
      if (exp && value && value.toLowerCase() !== exp) valueMismatches.push({ name: v.name, expected: exp, actual: value })
    }
  }

  const rebind = await auditRebind(system, options)
  return { collections, variables, valueMismatches, rebind, remoteStylesSkipped: result.skippedRemoteStyles }
}

/** Re-walk the same scope apply used and independently count: paints already
 *  bound to a variable vs. unbound paints that DO match a primitive (a match the
 *  rebind should have caught — a non-zero count flags a gap to investigate). */
async function auditRebind(system: DesignSystem, options: ApplyOptions | undefined): Promise<VerifySnapshot['rebind']> {
  const prims = system.colorPrimitives.map((p) => p.value.slice(0, 7)).filter((h) => /^#[0-9a-fA-F]{6}$/.test(h))
  const threshold = Math.max(options?.mergeDeltaE ?? 2, 1) + 0.5
  const pages = options?.rebindAllPages ? figma.root.children : [figma.currentPage]
  let scannedNodes = 0
  let boundColorPaints = 0
  let unboundMatchable = 0

  for (const page of pages) {
    if (options?.rebindAllPages) await page.loadAsync()
    for (const node of page.findAll(() => true)) {
      scannedNodes++
      if (!('fills' in node) || !Array.isArray(node.fills)) continue
      for (const paint of node.fills as readonly Paint[]) {
        if (paint.type !== 'SOLID' || paint.visible === false) continue
        if ((paint as SolidPaint).boundVariables?.color) {
          boundColorPaints++
          continue
        }
        const hex = rgbToHex6(paint.color)
        let best = Infinity
        for (const ph of prims) {
          const d = deltaE2000(hex, ph)
          if (d < best) best = d
        }
        if (best <= threshold) unboundMatchable++
      }
    }
  }
  return { scannedNodes, boundColorPaints, unboundMatchable }
}
