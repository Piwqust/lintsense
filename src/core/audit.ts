// Pure, figma-free audit of a generated DesignSystem (optionally against the
// inventory it came from). Surfaces likely bugs and quality issues for the
// developer report: broken references, duplicates, coverage gaps, contrast.

import type { AuditFinding, DesignSystem, Inventory } from '../shared/types'
import { contrastRatio } from './color'
import { validateSystem } from './validate'

const HEX_RE = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i

export function auditSystem(system: DesignSystem, inventory?: Inventory): AuditFinding[] {
  const f: AuditFinding[] = []
  const primNames = new Set(system.colorPrimitives.map((p) => p.name))

  // Referential integrity ----------------------------------------------------
  for (const s of system.semanticColors) {
    if (!primNames.has(s.alias)) {
      f.push({ level: 'error', code: 'dangling-alias', message: `Semantic "${s.name}" aliases missing primitive "${s.alias}".` })
    }
    if (s.darkAlias && !primNames.has(s.darkAlias)) {
      f.push({ level: 'error', code: 'dangling-alias', message: `Semantic "${s.name}" darkAlias references missing primitive "${s.darkAlias}".` })
    }
  }
  const fam = new Set(system.fontFamilies.map((x) => x.key))
  const wt = new Set(system.fontWeights.map((x) => x.key))
  const sz = new Set(system.fontSizes.map((x) => x.key))
  for (const t of system.textTokens) {
    if (!fam.has(t.familyKey)) f.push({ level: 'error', code: 'missing-family-key', message: `Text "${t.name}" references missing familyKey "${t.familyKey}".` })
    if (!wt.has(t.weightKey)) f.push({ level: 'error', code: 'missing-weight-key', message: `Text "${t.name}" references missing weightKey "${t.weightKey}".` })
    if (!sz.has(t.sizeKey)) f.push({ level: 'error', code: 'missing-size-key', message: `Text "${t.name}" references missing sizeKey "${t.sizeKey}".` })
  }

  // Naming -------------------------------------------------------------------
  for (const issue of validateSystem(system)) {
    if (issue.kind === 'duplicate') f.push({ level: 'error', code: 'duplicate-name', message: `Duplicate ${issue.scope} name at index ${issue.index}.` })
    else f.push({ level: 'warn', code: 'invalid-name', message: `Invalid ${issue.scope} name at index ${issue.index} (${issue.kind}).` })
  }
  for (const p of system.colorPrimitives) {
    if (!HEX_RE.test(p.value)) f.push({ level: 'error', code: 'bad-hex', message: `Primitive "${p.name}" has invalid value "${p.value}".` })
  }

  // Coverage -----------------------------------------------------------------
  const aliased = new Set<string>()
  for (const s of system.semanticColors) {
    aliased.add(s.alias)
    if (s.darkAlias) aliased.add(s.darkAlias)
  }
  for (const p of system.colorPrimitives) {
    if (!aliased.has(p.name)) f.push({ level: 'info', code: 'unaliased-primitive', message: `Primitive "${p.name}" has no semantic role.` })
  }
  if (inventory) {
    const covered = new Set(system.colorPrimitives.flatMap((p) => p.fromIds))
    const orphans = inventory.colors.filter((c) => !covered.has(c.id))
    if (orphans.length) f.push({ level: 'warn', code: 'uncovered-colors', message: `${orphans.length} scanned color(s) are not represented by any primitive.` })
    const coveredT = new Set(system.textTokens.flatMap((t) => t.fromIds))
    const orphanT = inventory.type.filter((t) => !coveredT.has(t.id))
    if (orphanT.length) f.push({ level: 'warn', code: 'uncovered-text', message: `${orphanT.length} scanned text style(s) are not represented by any token.` })
  }

  // Contrast (text roles that sit on the canvas background) -------------------
  const valueOf = (name: string) => system.colorPrimitives.find((p) => p.name === name)?.value
  const bg = system.semanticColors.find((s) => /background\/(canvas|default)/.test(s.name))
  const bgHex = (bg ? valueOf(bg.alias) : '#ffffff')?.slice(0, 7)
  if (bgHex) {
    for (const s of system.semanticColors) {
      if (!/^text\//.test(s.name) || /on-|inverse/.test(s.name)) continue
      const fg = valueOf(s.alias)?.slice(0, 7)
      if (!fg) continue
      const r = contrastRatio(fg, bgHex)
      if (r < 4.5) f.push({ level: 'warn', code: 'low-contrast', message: `"${s.name}" on background is ${r.toFixed(2)}:1 (< 4.5 AA).` })
    }
  }

  return f
}
