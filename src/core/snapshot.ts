import type {
  DesignSystem,
  DesignSystemSnapshot,
  Inventory,
  SnapshotAliasChange,
  SnapshotChangeRef,
  SnapshotDiff,
  SnapshotDomain,
  SnapshotHistory,
  SnapshotInventoryState,
  SnapshotRenameChange,
  SnapshotStorageErrorCode,
  SnapshotValueChange,
} from '../shared/types'
import { buildSnapshotInventoryState } from './continuous'

export const SNAPSHOT_STORAGE_KEY = 'lintsense.snapshots'
export const SNAPSHOT_SCHEMA_VERSION = 1
export const SNAPSHOT_RETENTION_CAP = 10

export interface SnapshotStorage {
  getAsync(key: string): Promise<unknown>
  setAsync(key: string, value: unknown): Promise<void>
}

export type SnapshotStorageResult = { ok: true; history: SnapshotHistory } | { ok: false; code: SnapshotStorageErrorCode }

const DOMAIN_ORDER: readonly SnapshotDomain[] = [
  'colorPrimitive',
  'semanticColor',
  'fontFamily',
  'fontWeight',
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'textToken',
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isLineHeight(value: unknown): boolean {
  return (
    isRecord(value) && (value.unit === 'AUTO' || ((value.unit === 'PIXELS' || value.unit === 'PERCENT') && isFiniteNumber(value.value)))
  )
}

function isLetterSpacing(value: unknown): boolean {
  return isRecord(value) && (value.unit === 'PIXELS' || value.unit === 'PERCENT') && isFiniteNumber(value.value)
}

function hasOptionalString(value: Record<string, unknown>, key: string): boolean {
  return value[key] === undefined || typeof value[key] === 'string'
}

function hasOptionalStringArray(value: Record<string, unknown>, key: string): boolean {
  return value[key] === undefined || isStringArray(value[key])
}

function isDesignSystem(value: unknown): value is DesignSystem {
  if (!isRecord(value)) return false
  if (
    !Array.isArray(value.colorPrimitives) ||
    !Array.isArray(value.semanticColors) ||
    !Array.isArray(value.fontFamilies) ||
    !Array.isArray(value.fontWeights) ||
    !Array.isArray(value.fontSizes) ||
    !Array.isArray(value.textTokens)
  ) {
    return false
  }
  if (value.lineHeights !== undefined && !Array.isArray(value.lineHeights)) return false
  if (value.letterSpacings !== undefined && !Array.isArray(value.letterSpacings)) return false
  if (value.modes !== undefined && !isStringArray(value.modes)) return false
  if (value.suggestedMerges !== undefined && !Array.isArray(value.suggestedMerges)) return false

  const colorsValid = value.colorPrimitives.every(
    (item) =>
      isRecord(item) &&
      typeof item.name === 'string' &&
      typeof item.value === 'string' &&
      isStringArray(item.fromIds) &&
      hasOptionalStringArray(item, 'pages'),
  )
  const semanticsValid = value.semanticColors.every(
    (item) => isRecord(item) && typeof item.name === 'string' && typeof item.alias === 'string' && hasOptionalString(item, 'darkAlias'),
  )
  const stringAxesValid = [...value.fontFamilies, ...value.fontWeights].every(
    (item) => isRecord(item) && typeof item.key === 'string' && typeof item.value === 'string',
  )
  const numberAxesValid = [...value.fontSizes, ...(value.lineHeights ?? []), ...(value.letterSpacings ?? [])].every(
    (item) => isRecord(item) && typeof item.key === 'string' && isFiniteNumber(item.value),
  )
  const textValid = value.textTokens.every(
    (item) =>
      isRecord(item) &&
      typeof item.name === 'string' &&
      isStringArray(item.fromIds) &&
      typeof item.familyKey === 'string' &&
      typeof item.weightKey === 'string' &&
      typeof item.sizeKey === 'string' &&
      hasOptionalString(item, 'lineHeightKey') &&
      hasOptionalString(item, 'letterSpacingKey') &&
      typeof item.fontFamily === 'string' &&
      typeof item.fontStyle === 'string' &&
      isFiniteNumber(item.fontSize) &&
      isLineHeight(item.lineHeight) &&
      isLetterSpacing(item.letterSpacing) &&
      hasOptionalString(item, 'textCase') &&
      hasOptionalString(item, 'textDecoration') &&
      hasOptionalStringArray(item, 'pages'),
  )
  const suggestionsValid =
    value.suggestedMerges === undefined ||
    value.suggestedMerges.every(
      (item) =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        (item.kind === 'color' || item.kind === 'size' || item.kind === 'role') &&
        isStringArray(item.from) &&
        typeof item.into === 'string' &&
        typeof item.rationale === 'string' &&
        (item.tier === 'recommended' || item.tier === 'optional') &&
        (item.defaultSelected === undefined || typeof item.defaultSelected === 'boolean'),
    )

  return colorsValid && semanticsValid && stringAxesValid && numberAxesValid && textValid && suggestionsValid
}

function isSnapshotInventoryState(value: unknown): value is SnapshotInventoryState {
  return (
    isRecord(value) &&
    typeof value.fingerprint === 'string' &&
    isStringArray(value.colorFingerprints) &&
    isStringArray(value.textFingerprints) &&
    isFiniteNumber(value.colorCount) &&
    isFiniteNumber(value.textCount) &&
    isFiniteNumber(value.policyExceptionCount)
  )
}

/** Copies only documented DesignSystem fields so unrelated data cannot enter snapshot UI state. */
export function copySnapshotSystem(system: DesignSystem): DesignSystem {
  const copy: DesignSystem = {
    colorPrimitives: system.colorPrimitives.map((item) => ({
      name: item.name,
      value: item.value,
      fromIds: [...item.fromIds],
      ...(item.pages ? { pages: [...item.pages] } : {}),
    })),
    semanticColors: system.semanticColors.map((item) => ({
      name: item.name,
      alias: item.alias,
      ...(item.darkAlias !== undefined ? { darkAlias: item.darkAlias } : {}),
    })),
    fontFamilies: system.fontFamilies.map((item) => ({ key: item.key, value: item.value })),
    fontWeights: system.fontWeights.map((item) => ({ key: item.key, value: item.value })),
    fontSizes: system.fontSizes.map((item) => ({ key: item.key, value: item.value })),
    textTokens: system.textTokens.map((item) => ({
      name: item.name,
      fromIds: [...item.fromIds],
      familyKey: item.familyKey,
      weightKey: item.weightKey,
      sizeKey: item.sizeKey,
      ...(item.lineHeightKey !== undefined ? { lineHeightKey: item.lineHeightKey } : {}),
      ...(item.letterSpacingKey !== undefined ? { letterSpacingKey: item.letterSpacingKey } : {}),
      fontFamily: item.fontFamily,
      fontStyle: item.fontStyle,
      fontSize: item.fontSize,
      lineHeight: item.lineHeight.unit === 'AUTO' ? { unit: 'AUTO' } : { unit: item.lineHeight.unit, value: item.lineHeight.value },
      letterSpacing: { unit: item.letterSpacing.unit, value: item.letterSpacing.value },
      ...(item.textCase !== undefined ? { textCase: item.textCase } : {}),
      ...(item.textDecoration !== undefined ? { textDecoration: item.textDecoration } : {}),
      ...(item.pages ? { pages: [...item.pages] } : {}),
    })),
  }
  if (system.lineHeights) copy.lineHeights = system.lineHeights.map((item) => ({ key: item.key, value: item.value }))
  if (system.letterSpacings) {
    copy.letterSpacings = system.letterSpacings.map((item) => ({ key: item.key, value: item.value }))
  }
  if (system.modes) copy.modes = [...system.modes]
  if (system.suggestedMerges) {
    copy.suggestedMerges = system.suggestedMerges.map((item) => ({
      id: item.id,
      kind: item.kind,
      from: [...item.from],
      into: item.into,
      rationale: item.rationale,
      tier: item.tier,
      ...(item.defaultSelected !== undefined ? { defaultSelected: item.defaultSelected } : {}),
    }))
  }
  return copy
}

function isUtcIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.endsWith('Z') && Number.isFinite(Date.parse(value))
}

function parseSnapshot(value: unknown): DesignSystemSnapshot | null {
  if (
    !isRecord(value) ||
    value.schemaVersion !== SNAPSHOT_SCHEMA_VERSION ||
    typeof value.id !== 'string' ||
    value.id.trim() === '' ||
    !isUtcIsoTimestamp(value.createdAt) ||
    !isDesignSystem(value.system)
  ) {
    return null
  }
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    id: value.id,
    createdAt: value.createdAt,
    system: copySnapshotSystem(value.system),
    ...(isSnapshotInventoryState(value.inventoryState)
      ? {
          inventoryState: {
            fingerprint: value.inventoryState.fingerprint,
            colorFingerprints: [...value.inventoryState.colorFingerprints],
            textFingerprints: [...value.inventoryState.textFingerprints],
            colorCount: value.inventoryState.colorCount,
            textCount: value.inventoryState.textCount,
            policyExceptionCount: value.inventoryState.policyExceptionCount,
          },
        }
      : {}),
  }
}

function compareSnapshots(a: DesignSystemSnapshot, b: DesignSystemSnapshot): number {
  const byTime = Date.parse(a.createdAt) - Date.parse(b.createdAt)
  return byTime || a.id.localeCompare(b.id)
}

function newestFirst(snapshots: readonly DesignSystemSnapshot[]): DesignSystemSnapshot[] {
  return [...snapshots].sort(compareSnapshots).reverse()
}

export function parseSnapshotHistory(value: unknown): SnapshotHistory {
  if (value === undefined) return { snapshots: [], skipped: 0 }
  if (!Array.isArray(value)) return { snapshots: [], skipped: 0, warning: 'corrupt-root' }

  const valid: DesignSystemSnapshot[] = []
  const ids = new Set<string>()
  let skipped = 0
  for (const candidate of value) {
    const snapshot = parseSnapshot(candidate)
    if (!snapshot || ids.has(snapshot.id)) {
      skipped++
      continue
    }
    ids.add(snapshot.id)
    valid.push(snapshot)
  }
  return {
    snapshots: newestFirst(valid),
    skipped,
    ...(skipped > 0 ? { warning: 'skipped-entries' as const } : {}),
  }
}

function nextSnapshotId(createdAt: string, snapshots: readonly DesignSystemSnapshot[]): string {
  const base = `snapshot-${createdAt.replace(/\D/g, '')}`
  const ids = new Set(snapshots.map((snapshot) => snapshot.id))
  if (!ids.has(base)) return base
  let suffix = 2
  while (ids.has(`${base}-${suffix}`)) suffix++
  return `${base}-${suffix}`
}

export function createSnapshot(
  system: DesignSystem,
  existing: readonly DesignSystemSnapshot[] = [],
  now: Date = new Date(),
  inventory?: Inventory,
  policyExceptionCount = 0,
): DesignSystemSnapshot {
  const createdAt = now.toISOString()
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    id: nextSnapshotId(createdAt, existing),
    createdAt,
    system: copySnapshotSystem(system),
    ...(inventory ? { inventoryState: buildSnapshotInventoryState(inventory, policyExceptionCount) } : {}),
  }
}

export function retainNewestSnapshots(snapshots: readonly DesignSystemSnapshot[]): DesignSystemSnapshot[] {
  return [...snapshots].sort(compareSnapshots).slice(-SNAPSHOT_RETENTION_CAP)
}

export async function loadSnapshots(storage: SnapshotStorage): Promise<SnapshotStorageResult> {
  try {
    return { ok: true, history: parseSnapshotHistory(await storage.getAsync(SNAPSHOT_STORAGE_KEY)) }
  } catch {
    return { ok: false, code: 'read-failed' }
  }
}

export async function saveSnapshot(
  storage: SnapshotStorage,
  system: DesignSystem,
  now: Date = new Date(),
  inventory?: Inventory,
  policyExceptionCount = 0,
): Promise<SnapshotStorageResult> {
  let history: SnapshotHistory
  try {
    history = parseSnapshotHistory(await storage.getAsync(SNAPSHOT_STORAGE_KEY))
  } catch {
    return { ok: false, code: 'read-failed' }
  }
  const snapshot = createSnapshot(system, history.snapshots, now, inventory, policyExceptionCount)
  const retained = retainNewestSnapshots([...history.snapshots, snapshot])
  try {
    await storage.setAsync(SNAPSHOT_STORAGE_KEY, retained)
  } catch {
    return { ok: false, code: 'save-failed' }
  }
  return {
    ok: true,
    history: {
      snapshots: newestFirst(retained),
      skipped: 0,
    },
  }
}

export async function deleteSnapshot(storage: SnapshotStorage, id: string): Promise<SnapshotStorageResult> {
  let history: SnapshotHistory
  try {
    history = parseSnapshotHistory(await storage.getAsync(SNAPSHOT_STORAGE_KEY))
  } catch {
    return { ok: false, code: 'read-failed' }
  }
  const remaining = history.snapshots.filter((snapshot) => snapshot.id !== id)
  if (remaining.length === history.snapshots.length) return { ok: true, history }
  const stored = [...remaining].sort(compareSnapshots)
  try {
    await storage.setAsync(SNAPSHOT_STORAGE_KEY, stored)
  } catch {
    return { ok: false, code: 'delete-failed' }
  }
  return {
    ok: true,
    history: {
      snapshots: newestFirst(stored),
      skipped: 0,
    },
  }
}

interface DiffRecord {
  domain: SnapshotDomain
  name: string
  value: string
  fromIds: readonly string[]
  lightAlias?: string
  darkAlias?: string
}

function stableValue(value: unknown): string {
  if (value === undefined) return ''
  if (value === null || typeof value !== 'object') return String(value)
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`
  return `{${Object.keys(value as Record<string, unknown>)
    .sort()
    .map((key) => `${key}:${stableValue((value as Record<string, unknown>)[key])}`)
    .join(',')}}`
}

function systemRecords(system: DesignSystem): DiffRecord[] {
  return [
    ...system.colorPrimitives.map((item) => ({
      domain: 'colorPrimitive' as const,
      name: item.name,
      value: item.value,
      fromIds: item.fromIds,
    })),
    ...system.semanticColors.map((item) => ({
      domain: 'semanticColor' as const,
      name: item.name,
      value: '',
      fromIds: [],
      lightAlias: item.alias,
      darkAlias: item.darkAlias ?? item.alias,
    })),
    ...system.fontFamilies.map((item) => ({
      domain: 'fontFamily' as const,
      name: item.key,
      value: item.value,
      fromIds: [],
    })),
    ...system.fontWeights.map((item) => ({
      domain: 'fontWeight' as const,
      name: item.key,
      value: item.value,
      fromIds: [],
    })),
    ...system.fontSizes.map((item) => ({
      domain: 'fontSize' as const,
      name: item.key,
      value: String(item.value),
      fromIds: [],
    })),
    ...(system.lineHeights ?? []).map((item) => ({
      domain: 'lineHeight' as const,
      name: item.key,
      value: String(item.value),
      fromIds: [],
    })),
    ...(system.letterSpacings ?? []).map((item) => ({
      domain: 'letterSpacing' as const,
      name: item.key,
      value: String(item.value),
      fromIds: [],
    })),
    ...system.textTokens.map((item) => ({
      domain: 'textToken' as const,
      name: item.name,
      value: stableValue({
        familyKey: item.familyKey,
        fontFamily: item.fontFamily,
        fontSize: item.fontSize,
        fontStyle: item.fontStyle,
        letterSpacing: item.letterSpacing,
        letterSpacingKey: item.letterSpacingKey,
        lineHeight: item.lineHeight,
        lineHeightKey: item.lineHeightKey,
        sizeKey: item.sizeKey,
        textCase: item.textCase,
        textDecoration: item.textDecoration,
        weightKey: item.weightKey,
      }),
      fromIds: item.fromIds,
    })),
  ]
}

function domainRank(domain: SnapshotDomain): number {
  return DOMAIN_ORDER.indexOf(domain)
}

function compareRefs(a: SnapshotChangeRef, b: SnapshotChangeRef): number {
  return domainRank(a.domain) - domainRank(b.domain) || a.name.localeCompare(b.name)
}

function hasOverlap(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return false
  const values = new Set(a)
  return b.some((value) => values.has(value))
}

export function diffSnapshots(before: DesignSystemSnapshot, after: DesignSystemSnapshot): SnapshotDiff {
  const beforeRecords = systemRecords(before.system)
  const afterRecords = systemRecords(after.system)
  const beforeMatched = new Set<number>()
  const afterMatched = new Set<number>()
  const pairs: { before: DiffRecord; after: DiffRecord; renamed: boolean }[] = []

  for (const domain of DOMAIN_ORDER) {
    const beforeByName = new Map<string, number[]>()
    const afterByName = new Map<string, number[]>()
    beforeRecords.forEach((record, index) => {
      if (record.domain !== domain) return
      beforeByName.set(record.name, [...(beforeByName.get(record.name) ?? []), index])
    })
    afterRecords.forEach((record, index) => {
      if (record.domain !== domain) return
      afterByName.set(record.name, [...(afterByName.get(record.name) ?? []), index])
    })
    for (const [name, beforeIndexes] of beforeByName) {
      const afterIndexes = afterByName.get(name) ?? []
      if (beforeIndexes.length !== 1 || afterIndexes.length !== 1) continue
      const beforeIndex = beforeIndexes[0]
      const afterIndex = afterIndexes[0]
      beforeMatched.add(beforeIndex)
      afterMatched.add(afterIndex)
      pairs.push({ before: beforeRecords[beforeIndex], after: afterRecords[afterIndex], renamed: false })
    }
  }

  for (const domain of ['colorPrimitive', 'textToken'] as const) {
    const oldIndexes = beforeRecords
      .map((record, index) => ({ record, index }))
      .filter(({ record, index }) => record.domain === domain && !beforeMatched.has(index))
    const newIndexes = afterRecords
      .map((record, index) => ({ record, index }))
      .filter(({ record, index }) => record.domain === domain && !afterMatched.has(index))
    const oldCandidates = new Map<number, number[]>()
    const newCandidates = new Map<number, number[]>()
    for (const oldItem of oldIndexes) {
      for (const newItem of newIndexes) {
        if (!hasOverlap(oldItem.record.fromIds, newItem.record.fromIds)) continue
        oldCandidates.set(oldItem.index, [...(oldCandidates.get(oldItem.index) ?? []), newItem.index])
        newCandidates.set(newItem.index, [...(newCandidates.get(newItem.index) ?? []), oldItem.index])
      }
    }
    for (const oldItem of oldIndexes) {
      const candidates = oldCandidates.get(oldItem.index) ?? []
      if (candidates.length !== 1) continue
      const newIndex = candidates[0]
      if ((newCandidates.get(newIndex) ?? []).length !== 1) continue
      beforeMatched.add(oldItem.index)
      afterMatched.add(newIndex)
      pairs.push({ before: oldItem.record, after: afterRecords[newIndex], renamed: true })
    }
  }

  const renamed: SnapshotRenameChange[] = []
  const valueChanged: SnapshotValueChange[] = []
  const aliasChanged: SnapshotAliasChange[] = []
  for (const pair of pairs) {
    if (pair.renamed) {
      renamed.push({
        domain: pair.before.domain as 'colorPrimitive' | 'textToken',
        beforeName: pair.before.name,
        afterName: pair.after.name,
      })
    }
    if (pair.before.domain === 'semanticColor') {
      if (pair.before.lightAlias !== pair.after.lightAlias || pair.before.darkAlias !== pair.after.darkAlias) {
        aliasChanged.push({
          domain: 'semanticColor',
          name: pair.after.name,
          lightBefore: pair.before.lightAlias ?? '',
          lightAfter: pair.after.lightAlias ?? '',
          darkBefore: pair.before.darkAlias ?? '',
          darkAfter: pair.after.darkAlias ?? '',
        })
      }
    } else if (pair.before.value !== pair.after.value) {
      valueChanged.push({
        domain: pair.before.domain,
        beforeName: pair.before.name,
        afterName: pair.after.name,
        before: pair.before.value,
        after: pair.after.value,
      })
    }
  }

  const removed = beforeRecords
    .filter((_, index) => !beforeMatched.has(index))
    .map(({ domain, name }) => ({ domain, name }))
    .sort(compareRefs)
  const added = afterRecords
    .filter((_, index) => !afterMatched.has(index))
    .map(({ domain, name }) => ({ domain, name }))
    .sort(compareRefs)
  renamed.sort(
    (a, b) =>
      domainRank(a.domain) - domainRank(b.domain) || a.beforeName.localeCompare(b.beforeName) || a.afterName.localeCompare(b.afterName),
  )
  valueChanged.sort(
    (a, b) =>
      domainRank(a.domain) - domainRank(b.domain) || a.beforeName.localeCompare(b.beforeName) || a.afterName.localeCompare(b.afterName),
  )
  aliasChanged.sort((a, b) => a.name.localeCompare(b.name))
  return { added, removed, renamed, valueChanged, aliasChanged }
}
