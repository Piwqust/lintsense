// Stage 2 — deterministic clustering (runs in the UI, pure logic).
// Colors: union nearby colors by CIEDE2000 distance.
// Type: group tokens that share font identity and stay within a bounded
// size/leading/tracking window. The result is the set of safe merge candidates.

import type { ColorFamilyCluster, Inventory, LetterSpacing, LineHeight, MergeGroup, TypeWeightCluster } from '../shared/types'
import { deltaE2000, hexToOklch } from './color'

export const DEFAULT_DELTA_E = 2.0
export const DEFAULT_SIZE_TOLERANCE = 2
export const DEFAULT_LINE_HEIGHT_TOLERANCE = 2.5
export const DEFAULT_LETTER_SPACING_TOLERANCE = 0.25

interface ComparableTypography {
  fontFamily: string
  fontStyle: string
  fontSize: number
  lineHeight: LineHeight
  letterSpacing: LetterSpacing
  textCase?: string
  textDecoration?: string
}

function lineHeightPixels(token: ComparableTypography): number | null {
  if (token.lineHeight.unit === 'AUTO') return null
  return token.lineHeight.unit === 'PIXELS' ? token.lineHeight.value : token.fontSize * (token.lineHeight.value / 100)
}

function letterSpacingPixels(token: ComparableTypography): number {
  return token.letterSpacing.unit === 'PIXELS' ? token.letterSpacing.value : token.fontSize * (token.letterSpacing.value / 100)
}

function typographyShape(token: ComparableTypography): string {
  return [
    token.fontFamily,
    token.fontStyle,
    /italic|oblique/i.test(token.fontStyle) ? 'italic' : 'upright',
    token.textCase ?? '',
    token.textDecoration ?? '',
  ].join('|')
}

export function areTypographyTokensCompatible(
  a: ComparableTypography,
  b: ComparableTypography,
  sizeTolerance = DEFAULT_SIZE_TOLERANCE,
): boolean {
  if (typographyShape(a) !== typographyShape(b) || Math.abs(a.fontSize - b.fontSize) > sizeTolerance) return false
  const aLeading = lineHeightPixels(a)
  const bLeading = lineHeightPixels(b)
  if (aLeading === null || bLeading === null) {
    if (aLeading !== bLeading) return false
  } else if (Math.abs(aLeading - bLeading) > DEFAULT_LINE_HEIGHT_TOLERANCE) {
    return false
  }
  return Math.abs(letterSpacingPixels(a) - letterSpacingPixels(b)) <= DEFAULT_LETTER_SPACING_TOLERANCE
}

/**
 * Complete-link grouping prevents transitive over-merging: 14/16 and 16/18 may
 * each be close, but 14/16/18 cannot become one cluster because 14 and 18 are
 * outside the 2 px window.
 */
export function groupSimilarTypography<T extends ComparableTypography>(
  tokens: readonly T[],
  sizeTolerance = DEFAULT_SIZE_TOLERANCE,
): T[][] {
  const byShape = new Map<string, T[]>()
  for (const token of tokens) {
    const key = typographyShape(token)
    ;(byShape.get(key) ?? byShape.set(key, []).get(key)!).push(token)
  }

  const result: T[][] = []
  for (const members of byShape.values()) {
    const clusters: T[][] = []
    const sorted = [...members].sort(
      (a, b) =>
        a.fontSize - b.fontSize ||
        (lineHeightPixels(a) ?? -1) - (lineHeightPixels(b) ?? -1) ||
        letterSpacingPixels(a) - letterSpacingPixels(b),
    )
    for (const token of sorted) {
      const cluster = clusters.find((candidate) => candidate.every((member) => areTypographyTokensCompatible(member, token, sizeTolerance)))
      if (cluster) cluster.push(token)
      else clusters.push([token])
    }
    result.push(...clusters)
  }
  return result
}

function analysisColorFamily(hex: string): string {
  const { c, h } = hexToOklch(hex)
  if (c < 0.04) return 'neutral'
  if (h < 20 || h >= 335) return 'pink'
  if (h < 45) return 'red'
  if (h < 65) return 'orange'
  if (h < 90) return 'amber'
  if (h < 110) return 'yellow'
  if (h < 165) return 'green'
  if (h < 205) return 'teal'
  if (h < 255) return 'blue'
  if (h < 285) return 'indigo'
  return 'violet'
}

/**
 * Groups a palette for analysis only. Unlike `clusterColors`, this keeps every
 * shade and merely orders each hue/opacity family from light to dark.
 */
export function clusterColorFamilies(inventory: Inventory): ColorFamilyCluster[] {
  const groups = new Map<string, ColorFamilyCluster>()
  for (const color of inventory.colors) {
    const family = analysisColorFamily(color.hex)
    const opacityBucket = Math.round(color.opacity * 100)
    const key = `${family}|${opacityBucket}`
    const group =
      groups.get(key) ??
      ({
        family,
        opacityBucket,
        members: [],
      } satisfies ColorFamilyCluster)
    group.members.push({ id: color.id, lightness: hexToOklch(color.hex).l })
    groups.set(key, group)
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      members: [...group.members].sort((a, b) => b.lightness - a.lightness || a.id.localeCompare(b.id)),
    }))
    .sort((a, b) => a.family.localeCompare(b.family) || b.opacityBucket - a.opacityBucket)
}

/**
 * Groups compatible text styles on one weight/style axis. It never unions or
 * recommends weights; consumers use it only to inspect the existing scale.
 */
export function clusterTypeByWeight(inventory: Inventory): TypeWeightCluster[] {
  const groups = new Map<string, TypeWeightCluster>()
  for (const token of inventory.type) {
    const italic = /italic|oblique/i.test(token.fontStyle)
    const key = [token.fontFamily, token.fontStyle, italic ? 'italic' : 'upright', token.textCase, token.textDecoration].join('|')
    const group =
      groups.get(key) ??
      ({
        fontFamily: token.fontFamily,
        fontStyle: token.fontStyle,
        italic,
        textCase: token.textCase,
        textDecoration: token.textDecoration,
        members: [],
      } satisfies TypeWeightCluster)
    group.members.push({ id: token.id, fontSize: token.fontSize })
    groups.set(key, group)
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      members: [...group.members].sort((a, b) => a.fontSize - b.fontSize || a.id.localeCompare(b.id)),
    }))
    .sort(
      (a, b) => a.fontFamily.localeCompare(b.fontFamily) || a.fontStyle.localeCompare(b.fontStyle) || Number(a.italic) - Number(b.italic),
    )
}

class UnionFind {
  private parent: number[]
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i)
  }
  find(i: number): number {
    while (this.parent[i] !== i) {
      this.parent[i] = this.parent[this.parent[i]]
      i = this.parent[i]
    }
    return i
  }
  union(a: number, b: number): void {
    this.parent[this.find(a)] = this.find(b)
  }
}

function groupsFromUnionFind<T>(items: T[], uf: UnionFind): T[][] {
  const buckets = new Map<number, T[]>()
  items.forEach((item, i) => {
    const root = uf.find(i)
    const bucket = buckets.get(root)
    if (bucket) bucket.push(item)
    else buckets.set(root, [item])
  })
  return [...buckets.values()]
}

// Keep the UI responsive on large palettes WITHOUT drowning in timer overhead.
// setTimeout(0) is clamped to ~4ms in browsers and ~15ms by the Windows system
// timer, so yielding every fixed N ops made a 1000-color scan spend ~24x longer
// in timer waits than in actual ΔE compute (≈7.6s vs ≈0.3s). Yielding on ELAPSED
// TIME instead caps both the freeze length (≤ ~12ms between yields) and the total
// number of yields (≈ compute_ms / 12), so overhead stays negligible. The clock is
// only sampled every CHECK_EVERY ops so Date.now() isn't called per pair.
const YIELD_AFTER_MS = 12
const CHECK_EVERY = 2000
function makeYielder() {
  let ops = 0
  let last = Date.now()
  return async (): Promise<void> => {
    if (++ops < CHECK_EVERY) return
    ops = 0
    if (Date.now() - last > YIELD_AFTER_MS) {
      await new Promise((r) => setTimeout(r, 0))
      last = Date.now()
    }
  }
}

export async function clusterColors(inventory: Inventory, threshold = DEFAULT_DELTA_E): Promise<MergeGroup[]> {
  const colors = inventory.colors
  const uf = new UnionFind(colors.length)
  const distance: number[][] = colors.map(() => [])

  const yield_ = makeYielder()
  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      const d = deltaE2000(colors[i].hex, colors[j].hex)
      distance[i][j] = d
      // Only merge colors at the same opacity bucket, so opacity variants of one
      // hue stay distinct tokens (their ΔE on the opaque hex is 0).
      const sameAlpha = Math.round(colors[i].opacity * 100) === Math.round(colors[j].opacity * 100)
      if (d < threshold && sameAlpha) uf.union(i, j)

      await yield_()
    }
  }

  const groups: MergeGroup[] = []
  let seq = 0
  for (const group of groupsFromUnionFind(
    colors.map((c, i) => ({ c, i })),
    uf,
  )) {
    if (group.length < 2) continue
    let maxD = 0
    for (let x = 0; x < group.length; x++) {
      for (let y = x + 1; y < group.length; y++) {
        const a = Math.min(group[x].i, group[y].i)
        const b = Math.max(group[x].i, group[y].i)
        maxD = Math.max(maxD, distance[a][b])
      }
    }
    groups.push({
      id: `g${seq++}`,
      kind: 'color',
      members: group.map((g) => g.c.id),
      reason: `ΔE ≤ ${maxD.toFixed(1)} (near-identical)`,
      metric: Number(maxD.toFixed(2)),
    })
  }
  return groups
}

export async function clusterType(inventory: Inventory, sizeTolerance = DEFAULT_SIZE_TOLERANCE): Promise<MergeGroup[]> {
  const tokens = inventory.type

  const groups: MergeGroup[] = []
  let seq = 0
  for (const group of groupSimilarTypography(tokens, sizeTolerance)) {
    if (group.length < 2) continue
    const sizes = [...new Set(group.map((token) => Math.round(token.fontSize * 100) / 100))].sort((a, b) => a - b)
    groups.push({
      id: `tg${seq++}`,
      kind: 'type',
      members: group.map((token) => token.id),
      reason: `${group[0].fontFamily} ${group[0].fontStyle}, ${sizes.join('/')}px`,
      metric: sizes[sizes.length - 1] - sizes[0],
    })
  }
  return groups
}

export async function clusterAll(inventory: Inventory, deltaE = DEFAULT_DELTA_E): Promise<MergeGroup[]> {
  const colors = await clusterColors(inventory, deltaE)
  const types = await clusterType(inventory)
  return [...colors, ...types]
}
