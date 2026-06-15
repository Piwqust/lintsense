import type {
  DesignSystem,
  ExistingLibraryInventory,
  ExistingTextStyle,
  LegacyTypographyCleanupCandidate,
  ReconciliationAction,
  ReconciliationItem,
  ReconciliationReport,
  TextToken,
} from '../shared/types'

const LEGACY_TYPOGRAPHY_PREFIXES = ['font/family/', 'font/weight/', 'font/size/', 'font/line-height/', 'font/letter-spacing/']

function firstValue(values: Record<string, string>): string {
  return (
    Object.keys(values)
      .sort()
      .map((key) => values[key])
      .find(Boolean) ?? ''
  )
}

function sameTextStyle(style: ExistingTextStyle, token: TextToken): boolean {
  return (
    style.fontFamily === token.fontFamily &&
    style.fontStyle === token.fontStyle &&
    style.fontSize === token.fontSize &&
    JSON.stringify(style.lineHeight) === JSON.stringify(token.lineHeight) &&
    JSON.stringify(style.letterSpacing) === JSON.stringify(token.letterSpacing) &&
    style.textCase === (token.textCase ?? 'ORIGINAL') &&
    style.textDecoration === (token.textDecoration ?? 'NONE')
  )
}

function item(
  domain: ReconciliationItem['domain'],
  proposedName: string,
  action: ReconciliationAction,
  reason: string,
  existingName?: string,
): ReconciliationItem {
  return {
    id: `${domain}:${proposedName}:${action}`,
    domain,
    proposedName,
    ...(existingName ? { existingName } : {}),
    action,
    reason,
  }
}

export function buildReconciliationReport(system: DesignSystem, library?: ExistingLibraryInventory): ReconciliationReport {
  const items: ReconciliationItem[] = []
  const colorVariables = library?.colorVariables ?? []
  const textStyles = library?.textStyles ?? []

  for (const primitive of system.colorPrimitives) {
    const candidates = colorVariables.filter(
      (entry) => entry.collection === 'Primitives' && (entry.name === primitive.name || entry.canonicalName === primitive.name),
    )
    const sameName = candidates.find((entry) => entry.managed) ?? candidates[0]
    if (sameName?.managed) {
      items.push(item('primitive', primitive.name, 'reuse', 'Managed primitive will be updated in place.', sameName.name))
    } else if (sameName && firstValue(sameName.modeValues).toLowerCase() === primitive.value.toLowerCase()) {
      items.push(
        item('primitive', primitive.name, 'reuse-user-owned', 'Same-named user Variable already has the requested value.', sameName.name),
      )
    } else if (sameName) {
      items.push(item('primitive', primitive.name, 'rename-create', 'Same-named user Variable has a different value.', sameName.name))
    } else {
      items.push(item('primitive', primitive.name, 'create', 'No compatible local primitive exists.'))
    }
  }

  for (const role of system.semanticColors) {
    const candidates = colorVariables.filter(
      (entry) => entry.collection === 'Semantic' && (entry.name === role.name || entry.canonicalName === role.name),
    )
    const sameName = candidates.find((entry) => entry.managed) ?? candidates[0]
    if (sameName?.managed) {
      items.push(item('semantic', role.name, 'reuse', 'Managed semantic Variable will be updated in place.', sameName.name))
    } else if (sameName) {
      items.push(item('semantic', role.name, 'rename-create', 'Same-named user semantic Variable is preserved.', sameName.name))
    } else {
      items.push(item('semantic', role.name, 'create', 'No managed semantic Variable exists.'))
    }
  }

  for (const token of system.textTokens) {
    const candidates = textStyles.filter((entry) => (entry.name === token.name || entry.canonicalName === token.name) && !entry.remote)
    const sameName = candidates.find((entry) => entry.managed) ?? candidates[0]
    if (sameName?.managed) {
      items.push(item('text', token.name, 'reuse', 'Managed Text Style will be updated in place.', sameName.name))
    } else if (sameName && sameTextStyle(sameName, token)) {
      items.push(item('text', token.name, 'reuse-user-owned', 'Same-named user Text Style already matches.', sameName.name))
    } else if (sameName) {
      items.push(item('text', token.name, 'rename-create', 'Same-named user Text Style is preserved.', sameName.name))
    } else {
      items.push(item('text', token.name, 'create', 'No compatible local Text Style exists.'))
    }
  }

  const proposedColorNames = new Set([
    ...system.colorPrimitives.map((entry) => `Primitives:${entry.name}`),
    ...system.semanticColors.map((entry) => `Semantic:${entry.name}`),
  ])
  for (const variable of colorVariables) {
    if (
      !variable.managed ||
      proposedColorNames.has(`${variable.collection}:${variable.name}`) ||
      (variable.canonicalName && proposedColorNames.has(`${variable.collection}:${variable.canonicalName}`))
    ) {
      continue
    }
    items.push(
      item(
        variable.collection === 'Semantic' ? 'semantic' : 'primitive',
        variable.name,
        'deprecate',
        'Managed Variable is absent from the draft.',
      ),
    )
  }
  const proposedTextNames = new Set(system.textTokens.map((entry) => entry.name))
  for (const style of textStyles) {
    if (!style.managed || proposedTextNames.has(style.name) || (style.canonicalName && proposedTextNames.has(style.canonicalName))) continue
    items.push(item('text', style.name, 'deprecate', 'Managed Text Style is absent from the draft.'))
  }

  const counts: Record<ReconciliationAction, number> = {
    reuse: 0,
    'reuse-user-owned': 0,
    create: 0,
    'rename-create': 0,
    deprecate: 0,
  }
  for (const entry of items) counts[entry.action]++
  return { items, counts, conflicts: counts['rename-create'] }
}

export function legacyTypographyCleanupCandidates(library?: ExistingLibraryInventory): LegacyTypographyCleanupCandidate[] {
  return (library?.colorVariables ?? [])
    .filter(
      (entry) =>
        entry.managed &&
        entry.collection === 'Primitives' &&
        LEGACY_TYPOGRAPHY_PREFIXES.some((prefix) => entry.name.toLowerCase().startsWith(prefix)),
    )
    .map(({ id, name, collection }) => ({ id, name, collection }))
    .sort((a, b) => a.name.localeCompare(b.name))
}
