import type {
  ContinuousManagerReport,
  DesignSystem,
  DesignSystemSnapshot,
  Inventory,
  SnapshotInventoryState,
  TokenPolicy,
} from '../shared/types'

function hashString(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function stable(values: readonly string[] | undefined): string[] {
  return [...new Set(values ?? [])].sort()
}

export function rawColorFingerprint(color: Inventory['colors'][number]): string {
  return `color-${hashString(
    JSON.stringify({
      hex: color.hex.toLowerCase(),
      opacity: Math.round(color.opacity * 100),
      usage: color.usage,
      contexts: stable(color.contexts).slice(0, 3),
    }),
  )}`
}

export function rawTextFingerprint(token: Inventory['type'][number]): string {
  return `text-${hashString(
    JSON.stringify({
      fontFamily: token.fontFamily,
      fontStyle: token.fontStyle,
      fontSize: token.fontSize,
      lineHeight: token.lineHeight,
      letterSpacing: token.letterSpacing,
      textCase: token.textCase,
      textDecoration: token.textDecoration,
      usage: token.usage,
      contexts: stable(token.contexts).slice(0, 3),
    }),
  )}`
}

export function buildSnapshotInventoryState(inventory: Inventory, policyExceptionCount = 0): SnapshotInventoryState {
  const colorFingerprints = inventory.colors.map(rawColorFingerprint).sort()
  const textFingerprints = inventory.type.map(rawTextFingerprint).sort()
  return {
    fingerprint: `inventory-v1-${hashString(JSON.stringify({ colorFingerprints, textFingerprints }))}`,
    colorFingerprints,
    textFingerprints,
    colorCount: inventory.colors.length,
    textCount: inventory.type.length,
    policyExceptionCount,
  }
}

export function buildContinuousManagerReport(
  system: DesignSystem,
  inventory: Inventory,
  snapshot: DesignSystemSnapshot | undefined,
  policy: TokenPolicy,
): ContinuousManagerReport {
  const current = buildSnapshotInventoryState(inventory, policy.exceptions.length)
  const previous = snapshot?.inventoryState
  const previousColors = new Set(previous?.colorFingerprints ?? [])
  const previousText = new Set(previous?.textFingerprints ?? [])
  return {
    baseline: previous ? 'snapshot' : snapshot ? 'legacy-snapshot' : 'none',
    unchanged: previous?.fingerprint === current.fingerprint,
    currentFingerprint: current.fingerprint,
    newColorFingerprints: previous ? current.colorFingerprints.filter((value) => !previousColors.has(value)) : [],
    newTextFingerprints: previous ? current.textFingerprints.filter((value) => !previousText.has(value)) : [],
    tokenTrend: {
      colorPrimitives: system.colorPrimitives.length - (snapshot?.system.colorPrimitives.length ?? system.colorPrimitives.length),
      semanticRoles: system.semanticColors.length - (snapshot?.system.semanticColors.length ?? system.semanticColors.length),
      textStyles: system.textTokens.length - (snapshot?.system.textTokens.length ?? system.textTokens.length),
      policyExceptions: policy.exceptions.length - (previous?.policyExceptionCount ?? policy.exceptions.length),
    },
  }
}
