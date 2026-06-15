import { hexAlpha, nearestColorIndex } from './color'
import type {
  DesignSystem,
  Deviation,
  DeviationAction,
  DeviationInbox,
  DeviationResolution,
  Inventory,
  PolicyReport,
  RawColor,
  RawTextToken,
  TextToken,
} from '../shared/types'

function hashString(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function stableStrings(values: readonly string[] | undefined): string[] {
  return [...new Set(values ?? [])].sort()
}

function deviation(
  id: string,
  kind: Deviation['kind'],
  target: Deviation['target'],
  level: Deviation['level'],
  title: string,
  detail: string,
  impact: string,
  actions: DeviationAction[],
  evidence: unknown,
  extra: Partial<Pick<Deviation, 'sourceId' | 'relatedNames' | 'policyFindingId'>> = {},
): Deviation {
  return {
    id,
    fingerprint: `deviation-v1-${hashString(JSON.stringify(evidence))}`,
    kind,
    target,
    level,
    title,
    detail,
    impact,
    actions,
    ...extra,
  }
}

function colorUsage(color: RawColor): number {
  return color.usage.fill + color.usage.stroke + color.usage.text + (color.usage.gradient ?? 0)
}

function colorDeviation(color: RawColor): Deviation {
  const opacity = Math.round(color.opacity * 100)
  const contexts = stableStrings(color.contexts).slice(0, 3)
  const usage = colorUsage(color)
  return deviation(
    `new-color:${color.hex.toLowerCase()}:${opacity}`,
    'new-color',
    'colors',
    'warn',
    `Uncovered color ${color.hex.toLowerCase()} at ${opacity}%`,
    contexts.length ? `Seen in ${contexts.join(', ')}.` : 'No semantic context was found.',
    `${usage} paint occurrence(s) can be mapped or accepted as a new primitive.`,
    ['map', 'accept', 'review', 'ignore'],
    { value: color.hex.toLowerCase(), opacity, usage: color.usage, contexts },
    { sourceId: color.id },
  )
}

function textSignature(token: RawTextToken): string {
  return [
    token.fontFamily,
    token.fontStyle,
    token.fontSize,
    JSON.stringify(token.lineHeight),
    JSON.stringify(token.letterSpacing),
    token.textCase,
    token.textDecoration,
  ].join('|')
}

function textDeviation(token: RawTextToken): Deviation {
  const contexts = stableStrings(token.contexts).slice(0, 3)
  const signature = textSignature(token)
  return deviation(
    `new-text-style:${hashString(signature)}`,
    'new-text-style',
    'type',
    'warn',
    `Uncovered text style ${token.fontFamily} ${token.fontStyle} ${token.fontSize}px`,
    contexts.length ? `Seen in ${contexts.join(', ')}.` : 'No semantic context was found.',
    `${token.usage} text segment(s) can be mapped or accepted as a literal Text Style.`,
    ['map', 'accept', 'review', 'ignore'],
    { signature, usage: token.usage, contexts },
    { sourceId: token.id },
  )
}

function duplicateRoleDeviations(system: DesignSystem): Deviation[] {
  const byTarget = new Map<string, string[]>()
  for (const role of system.semanticColors) {
    const target = `${role.alias}|${role.darkAlias ?? role.alias}`
    const roles = byTarget.get(target) ?? []
    roles.push(role.name)
    byTarget.set(target, roles)
  }
  const out: Deviation[] = []
  for (const [target, names] of byTarget) {
    if (names.length < 2) continue
    const sortedNames = [...names].sort()
    const [light, dark] = target.split('|')
    out.push(
      deviation(
        `duplicate-semantic-role:${sortedNames.join(',')}`,
        'duplicate-semantic-role',
        'semantic',
        'info',
        `${sortedNames.length} semantic roles resolve to the same values`,
        `${sortedNames.join(', ')} -> Light ${light}, Dark ${dark}.`,
        `Merging removes ${sortedNames.length - 1} redundant role(s); aliases and primitives stay unchanged.`,
        ['merge', 'review', 'ignore'],
        { names: sortedNames, light, dark },
        { relatedNames: sortedNames },
      ),
    )
  }
  return out
}

function policyDeviations(report: PolicyReport | undefined): Deviation[] {
  if (!report) return []
  return report.findings
    .filter((finding) => !finding.excepted)
    .map((finding) =>
      deviation(
        `policy:${finding.id}`,
        finding.rule === 'semantic-vocabulary' ? 'unsupported-semantic-role' : 'policy-limit',
        finding.rule === 'semantic-vocabulary' ? 'semantic' : 'policy',
        'warn',
        finding.rule === 'semantic-vocabulary' ? 'Semantic role is outside the controlled vocabulary' : 'Growth policy limit exceeded',
        finding.message,
        'Approving an exception records a reason and changes no document data.',
        ['approve-exception', 'review', 'ignore'],
        { finding: finding.id, fingerprint: report.fingerprint },
        { policyFindingId: finding.id, relatedNames: [finding.target] },
      ),
    )
}

function bindingDeviations(inventory: Inventory): Deviation[] {
  const bindings = inventory.meta.bindings
  if (!bindings) return []
  const out: Deviation[] = []
  if (bindings.unboundColorPaints > 0) {
    out.push(
      deviation(
        'unbound-color-paints',
        'unbound-color',
        'colors',
        'warn',
        `${bindings.unboundColorPaints} color paint(s) are not bound`,
        bindings.unboundColorSamples?.length
          ? `Examples: ${bindings.unboundColorSamples.join(', ')}.`
          : `${bindings.boundColorPaints} paint(s) are already bound to Variables.`,
        `Apply can bind up to ${bindings.unboundColorPaints} raw solid paint(s) that match the draft.`,
        ['review', 'ignore'],
        { bound: bindings.boundColorPaints, unbound: bindings.unboundColorPaints, samples: bindings.unboundColorSamples },
      ),
    )
  }
  if (bindings.unboundTextSegments > 0) {
    out.push(
      deviation(
        'unbound-text-segments',
        'unbound-text',
        'type',
        'warn',
        `${bindings.unboundTextSegments} text segment(s) have no Text Style`,
        bindings.unboundTextSamples?.length
          ? `Examples: ${bindings.unboundTextSamples.join(', ')}.`
          : `${bindings.boundTextSegments} segment(s) already use a Text Style.`,
        `Apply can bind matching segments without changing font family.`,
        ['review', 'ignore'],
        { bound: bindings.boundTextSegments, unbound: bindings.unboundTextSegments, samples: bindings.unboundTextSamples },
      ),
    )
  }
  return out
}

function unusedManagedDeviations(inventory: Inventory): Deviation[] {
  const color = (inventory.library?.colorVariables ?? []).filter((item) => item.managed && item.used === 0)
  const text = (inventory.library?.textStyles ?? []).filter((item) => item.managed && item.used === 0)
  return [
    ...color.map((item) => ({ id: item.id, name: item.name, domain: item.collection })),
    ...text.map((item) => ({ id: item.id, name: item.name, domain: 'Text Style' })),
  ].map((item) =>
    deviation(
      `unused-managed:${item.id}`,
      'unused-managed-item',
      'library',
      'info',
      `Unused managed item: ${item.name}`,
      `${item.domain} has no usage in the scanned scope.`,
      'Apply may mark absent managed items deprecated; deletion is available only through explicit cleanup.',
      ['review', 'ignore'],
      item,
      { relatedNames: [item.name] },
    ),
  )
}

function themeGapDeviations(system: DesignSystem): Deviation[] {
  if ((system.modes?.length ?? 1) < 2) return []
  return system.semanticColors
    .filter((role) => !role.darkAlias)
    .map((role) =>
      deviation(
        `theme-gap:${role.name}`,
        'theme-gap',
        'semantic',
        'warn',
        `Dark mode value is missing for ${role.name}`,
        `Dark currently falls back to ${role.alias}.`,
        'Reviewing the role can assign a dedicated Dark primitive; Apply remains safe with the fallback.',
        ['review', 'ignore'],
        role,
        { relatedNames: [role.name] },
      ),
    )
}

export function buildDeviationInbox(
  system: DesignSystem,
  inventory: Inventory,
  resolutions: readonly DeviationResolution[] = [],
  policyReport?: PolicyReport,
): DeviationInbox {
  const coveredColors = new Set(system.colorPrimitives.flatMap((item) => item.fromIds))
  const coveredText = new Set(system.textTokens.flatMap((item) => item.fromIds))
  const all = [
    ...inventory.colors.filter((item) => !coveredColors.has(item.id)).map(colorDeviation),
    ...inventory.type.filter((item) => !coveredText.has(item.id)).map(textDeviation),
    ...duplicateRoleDeviations(system),
    ...policyDeviations(policyReport),
    ...bindingDeviations(inventory),
    ...unusedManagedDeviations(inventory),
    ...themeGapDeviations(system),
  ].sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id))
  const resolutionKeys = new Set(resolutions.map((item) => `${item.id}|${item.fingerprint}|${item.action}`))
  const visible = all.filter((item) => !resolutionKeys.has(`${item.id}|${item.fingerprint}|dismissed`))
  return { all, visible, dismissed: all.length - visible.length }
}

export function dismissDeviation(resolutions: readonly DeviationResolution[], item: Deviation): DeviationResolution[] {
  return [
    ...resolutions.filter((resolution) => resolution.id !== item.id),
    { id: item.id, fingerprint: item.fingerprint, action: 'dismissed' as const },
  ].slice(-250)
}

export function restoreDeviation(resolutions: readonly DeviationResolution[], id: string): DeviationResolution[] {
  return resolutions.filter((item) => item.id !== id)
}

function withAlpha(hex: string, opacity: number): string {
  if (opacity >= 0.995) return hex.toLowerCase()
  return `${hex.toLowerCase()}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0')}`
}

function uniqueName(base: string, names: Set<string>): string {
  if (!names.has(base)) return base
  let index = 2
  while (names.has(`${base}-${index}`)) index++
  return `${base}-${index}`
}

function mapColor(system: DesignSystem, color: RawColor): DesignSystem {
  if (system.colorPrimitives.length === 0) return acceptColor(system, color)
  const targets = system.colorPrimitives.map((item) => ({ hex: item.value, alpha: hexAlpha(item.value) }))
  const index = nearestColorIndex(targets, color.hex, color.opacity, Number.POSITIVE_INFINITY)
  if (index < 0) return acceptColor(system, color)
  return {
    ...system,
    colorPrimitives: system.colorPrimitives.map((item, itemIndex) =>
      itemIndex === index ? { ...item, fromIds: [...new Set([...item.fromIds, color.id])] } : item,
    ),
  }
}

function acceptColor(system: DesignSystem, color: RawColor): DesignSystem {
  const suffix = hashString(`${color.hex}:${Math.round(color.opacity * 100)}`).slice(0, 5)
  const names = new Set(system.colorPrimitives.map((item) => item.name))
  const name = uniqueName(`palette/custom-${suffix}`, names)
  const semanticNames = new Set(system.semanticColors.map((item) => item.name))
  const roleName = uniqueName(`palette/custom-${suffix}`, semanticNames)
  return {
    ...system,
    colorPrimitives: [
      ...system.colorPrimitives,
      { name, value: withAlpha(color.hex, color.opacity), fromIds: [color.id], pages: color.pages },
    ],
    semanticColors: [...system.semanticColors, { name: roleName, alias: name }],
  }
}

function textTokenFromRaw(system: DesignSystem, token: RawTextToken): TextToken {
  const suffix = hashString(textSignature(token)).slice(0, 5)
  const familyKey =
    system.fontFamilies.find((item) => item.value === token.fontFamily)?.key ??
    uniqueName(token.fontFamily.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'font', new Set(system.fontFamilies.map((item) => item.key)))
  const weightKey =
    system.fontWeights.find((item) => item.value === token.fontStyle)?.key ??
    uniqueName(token.fontStyle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'regular', new Set(system.fontWeights.map((item) => item.key)))
  const sizeKey =
    system.fontSizes.find((item) => item.value === token.fontSize)?.key ??
    uniqueName(`custom-${Math.round(token.fontSize * 100)}`, new Set(system.fontSizes.map((item) => item.key)))
  return {
    name: uniqueName(`body/custom-${suffix}`, new Set(system.textTokens.map((item) => item.name))),
    fromIds: [token.id],
    familyKey,
    weightKey,
    sizeKey,
    fontFamily: token.fontFamily,
    fontStyle: token.fontStyle,
    fontSize: token.fontSize,
    lineHeight: token.lineHeight,
    letterSpacing: token.letterSpacing,
    textCase: token.textCase,
    textDecoration: token.textDecoration,
    pages: token.pages,
  }
}

function acceptText(system: DesignSystem, raw: RawTextToken): DesignSystem {
  const token = textTokenFromRaw(system, raw)
  return {
    ...system,
    fontFamilies: system.fontFamilies.some((item) => item.value === raw.fontFamily)
      ? system.fontFamilies
      : [...system.fontFamilies, { key: token.familyKey, value: raw.fontFamily }],
    fontWeights: system.fontWeights.some((item) => item.value === raw.fontStyle)
      ? system.fontWeights
      : [...system.fontWeights, { key: token.weightKey, value: raw.fontStyle }],
    fontSizes: system.fontSizes.some((item) => item.value === raw.fontSize)
      ? system.fontSizes
      : [...system.fontSizes, { key: token.sizeKey, value: raw.fontSize }],
    textTokens: [...system.textTokens, token],
  }
}

function mapText(system: DesignSystem, raw: RawTextToken): DesignSystem {
  const candidates = system.textTokens.filter((item) => item.fontFamily === raw.fontFamily && item.fontStyle === raw.fontStyle)
  if (candidates.length === 0) return acceptText(system, raw)
  const target = [...candidates].sort((a, b) => Math.abs(a.fontSize - raw.fontSize) - Math.abs(b.fontSize - raw.fontSize))[0]
  return {
    ...system,
    textTokens: system.textTokens.map((item) =>
      item.name === target.name ? { ...item, fromIds: [...new Set([...item.fromIds, raw.id])] } : item,
    ),
  }
}

export function resolveDeviation(
  system: DesignSystem,
  inventory: Inventory,
  item: Deviation,
  action: Extract<DeviationAction, 'accept' | 'map' | 'merge'>,
): DesignSystem {
  if (item.kind === 'new-color' && item.sourceId) {
    const color = inventory.colors.find((entry) => entry.id === item.sourceId)
    return color ? (action === 'accept' ? acceptColor(system, color) : mapColor(system, color)) : system
  }
  if (item.kind === 'new-text-style' && item.sourceId) {
    const token = inventory.type.find((entry) => entry.id === item.sourceId)
    return token ? (action === 'accept' ? acceptText(system, token) : mapText(system, token)) : system
  }
  if (item.kind === 'duplicate-semantic-role' && action === 'merge' && item.relatedNames && item.relatedNames.length > 1) {
    const remove = new Set(item.relatedNames.slice(1))
    return { ...system, semanticColors: system.semanticColors.filter((role) => !remove.has(role.name)) }
  }
  return system
}
