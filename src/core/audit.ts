// Pure, figma-free health audit of a generated DesignSystem. The structured
// metrics are the UI contract; findings preserve the existing developer audit.

import type {
  AuditFinding,
  DesignSystem,
  HealthDriftMetrics,
  HealthRatio,
  HealthReport,
  Inventory,
  NamingConsistencyMetric,
} from '../shared/types'
import { contrastRatio } from './color'
import { validateSystem } from './validate'

const HEX_RE = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i
export const HEALTH_FINDING_LEVELS: AuditFinding['level'][] = ['error', 'warn', 'info']

function ratio(covered: number, total: number): HealthRatio {
  return { covered, total, pct: total === 0 ? null : (covered / total) * 100 }
}

function inventoryCoverage(knownIds: Set<string>, sourceIds: string[]): HealthRatio {
  if (knownIds.size === 0) return ratio(0, 0)
  const covered = new Set(sourceIds.filter((id) => knownIds.has(id)))
  return ratio(covered.size, knownIds.size)
}

function namingConsistency(system: DesignSystem): NamingConsistencyMetric {
  const namesByScope = {
    primitive: system.colorPrimitives.map((item) => item.name),
    semantic: system.semanticColors.map((item) => item.name),
    text: system.textTokens.map((item) => item.name),
  }
  const invalid = new Set(validateSystem(system).map((issue) => `${issue.scope}:${issue.index}`))
  const total = Object.values(namesByScope).reduce((sum, names) => sum + names.length, 0)
  const valid = total - invalid.size
  return { valid, total, pct: total === 0 ? null : (valid / total) * 100 }
}

function unusedAxisFindings(
  findings: AuditFinding[],
  values: { key: string }[] | undefined,
  used: Set<string>,
  code: string,
  label: string,
): number {
  let count = 0
  for (const value of values ?? []) {
    if (used.has(value.key)) continue
    count++
    findings.push({
      level: 'info',
      code,
      message: `${label} "${value.key}" is not referenced by any text token.`,
    })
  }
  return count
}

export function auditHealth(system: DesignSystem, inventory?: Inventory): HealthReport {
  const findings: AuditFinding[] = []
  const primitiveNames = new Set(system.colorPrimitives.map((item) => item.name))
  const semanticNames = new Set(system.semanticColors.map((item) => item.name))
  const primitiveAliases = new Set(
    system.colorPrimitives.filter((item) => typeof (item as unknown as { alias?: unknown }).alias === 'string').map((item) => item.name),
  )
  const orphanRoles = new Set<string>()
  let aliasChains = 0

  // Referential integrity ----------------------------------------------------
  const inspectAlias = (role: string, alias: string, mode: 'Light' | 'Dark') => {
    const resolvesDirectly = primitiveNames.has(alias)
    if (!resolvesDirectly) {
      orphanRoles.add(role)
      findings.push({
        level: 'error',
        code: 'dangling-alias',
        message: `Semantic "${role}" ${mode} alias references missing primitive "${alias}".`,
      })
    }
    if ((!resolvesDirectly && semanticNames.has(alias)) || primitiveAliases.has(alias)) {
      aliasChains++
      findings.push({
        level: 'error',
        code: 'alias-chain',
        message: `Semantic "${role}" ${mode} alias "${alias}" requires more than one hop.`,
      })
    }
  }
  for (const role of system.semanticColors) {
    inspectAlias(role.name, role.alias, 'Light')
    if (role.darkAlias !== undefined) inspectAlias(role.name, role.darkAlias, 'Dark')
  }

  const familyKeys = new Set(system.fontFamilies.map((item) => item.key))
  const weightKeys = new Set(system.fontWeights.map((item) => item.key))
  const sizeKeys = new Set(system.fontSizes.map((item) => item.key))
  const lineHeightKeys = new Set((system.lineHeights ?? []).map((item) => item.key))
  const letterSpacingKeys = new Set((system.letterSpacings ?? []).map((item) => item.key))
  for (const token of system.textTokens) {
    if (!familyKeys.has(token.familyKey)) {
      findings.push({
        level: 'error',
        code: 'missing-family-key',
        message: `Text "${token.name}" references missing familyKey "${token.familyKey}".`,
      })
    }
    if (!weightKeys.has(token.weightKey)) {
      findings.push({
        level: 'error',
        code: 'missing-weight-key',
        message: `Text "${token.name}" references missing weightKey "${token.weightKey}".`,
      })
    }
    if (!sizeKeys.has(token.sizeKey)) {
      findings.push({
        level: 'error',
        code: 'missing-size-key',
        message: `Text "${token.name}" references missing sizeKey "${token.sizeKey}".`,
      })
    }
    if (token.lineHeightKey && !lineHeightKeys.has(token.lineHeightKey)) {
      findings.push({
        level: 'error',
        code: 'missing-line-height-key',
        message: `Text "${token.name}" references missing lineHeightKey "${token.lineHeightKey}".`,
      })
    }
    if (token.letterSpacingKey && !letterSpacingKeys.has(token.letterSpacingKey)) {
      findings.push({
        level: 'error',
        code: 'missing-letter-spacing-key',
        message: `Text "${token.name}" references missing letterSpacingKey "${token.letterSpacingKey}".`,
      })
    }
  }

  // Naming -------------------------------------------------------------------
  for (const issue of validateSystem(system)) {
    if (issue.kind === 'duplicate') {
      findings.push({
        level: 'error',
        code: 'duplicate-name',
        message: `Duplicate ${issue.scope} name at index ${issue.index}.`,
      })
    } else {
      findings.push({
        level: 'warn',
        code: 'invalid-name',
        message: `Invalid ${issue.scope} name at index ${issue.index} (${issue.kind}).`,
      })
    }
  }
  for (const primitive of system.colorPrimitives) {
    if (!HEX_RE.test(primitive.value)) {
      findings.push({
        level: 'error',
        code: 'bad-hex',
        message: `Primitive "${primitive.name}" has invalid value "${primitive.value}".`,
      })
    }
  }

  // Inventory coverage -------------------------------------------------------
  const knownColorIds = new Set(inventory?.colors.map((item) => item.id) ?? [])
  const knownTypeIds = new Set(inventory?.type.map((item) => item.id) ?? [])
  const colorCoverage = inventoryCoverage(
    knownColorIds,
    system.colorPrimitives.flatMap((item) => item.fromIds),
  )
  const typeCoverage = inventoryCoverage(
    knownTypeIds,
    system.textTokens.flatMap((item) => item.fromIds),
  )
  if (colorCoverage.total > colorCoverage.covered) {
    findings.push({
      level: 'warn',
      code: 'uncovered-colors',
      message: `${colorCoverage.total - colorCoverage.covered} scanned color(s) are not represented by any primitive.`,
    })
  }
  if (typeCoverage.total > typeCoverage.covered) {
    findings.push({
      level: 'warn',
      code: 'uncovered-text',
      message: `${typeCoverage.total - typeCoverage.covered} scanned text style(s) are not represented by any token.`,
    })
  }

  // Structural drift ---------------------------------------------------------
  const aliasedPrimitives = new Set<string>()
  for (const role of system.semanticColors) {
    if (primitiveNames.has(role.alias)) aliasedPrimitives.add(role.alias)
    if (role.darkAlias && primitiveNames.has(role.darkAlias)) aliasedPrimitives.add(role.darkAlias)
  }
  let unaliasedPrimitives = 0
  for (const primitive of system.colorPrimitives) {
    if (aliasedPrimitives.has(primitive.name)) continue
    unaliasedPrimitives++
    findings.push({
      level: 'info',
      code: 'unaliased-primitive',
      message: `Primitive "${primitive.name}" has no semantic role.`,
    })
  }

  const usedFamilies = new Set(system.textTokens.map((item) => item.familyKey))
  const usedWeights = new Set(system.textTokens.map((item) => item.weightKey))
  const usedSizes = new Set(system.textTokens.map((item) => item.sizeKey))
  const usedLineHeights = new Set(system.textTokens.flatMap((item) => (item.lineHeightKey ? [item.lineHeightKey] : [])))
  const usedLetterSpacings = new Set(system.textTokens.flatMap((item) => (item.letterSpacingKey ? [item.letterSpacingKey] : [])))
  const drift: HealthDriftMetrics = {
    unaliasedPrimitives,
    orphanSemanticRoles: orphanRoles.size,
    unusedFontFamilies: unusedAxisFindings(findings, system.fontFamilies, usedFamilies, 'unused-font-family', 'Font family'),
    unusedFontWeights: unusedAxisFindings(findings, system.fontWeights, usedWeights, 'unused-font-weight', 'Font weight'),
    unusedFontSizes: unusedAxisFindings(findings, system.fontSizes, usedSizes, 'unused-font-size', 'Font size'),
    unusedLineHeights: unusedAxisFindings(findings, system.lineHeights, usedLineHeights, 'unused-line-height', 'Line height'),
    unusedLetterSpacings: unusedAxisFindings(
      findings,
      system.letterSpacings,
      usedLetterSpacings,
      'unused-letter-spacing',
      'Letter spacing',
    ),
    aliasChains,
  }

  // Contrast (text roles that sit on the canvas background) ------------------
  const valueOf = (name: string) => system.colorPrimitives.find((item) => item.name === name)?.value
  const background = system.semanticColors.find((item) => /background\/(canvas|default)/.test(item.name))
  const backgroundHex = (background ? valueOf(background.alias) : '#ffffff')?.slice(0, 7)
  let contrastFailureCount = 0
  if (backgroundHex) {
    for (const role of system.semanticColors) {
      if (!/^text\//.test(role.name) || /on-|inverse/.test(role.name)) continue
      const foreground = valueOf(role.alias)?.slice(0, 7)
      if (!foreground) continue
      const contrast = contrastRatio(foreground, backgroundHex)
      if (contrast >= 4.5) continue
      contrastFailureCount++
      findings.push({
        level: 'warn',
        code: 'low-contrast',
        message: `"${role.name}" on background is ${contrast.toFixed(2)}:1 (< 4.5 AA).`,
      })
    }
  }

  return {
    metrics: {
      colorCoverage,
      typeCoverage,
      namingConsistency: namingConsistency(system),
      contrastFailureCount,
      drift,
    },
    findings,
  }
}

/** Compatibility wrapper for existing developer-report callers. */
export function auditSystem(system: DesignSystem, inventory?: Inventory): AuditFinding[] {
  return auditHealth(system, inventory).findings
}
