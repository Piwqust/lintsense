// Stage 2 — deterministic clustering (runs in the UI, pure logic).
// Colors: union nearby colors by CIEDE2000 distance.
// Type: union tokens that share family/line-height/spacing/case and differ by
// at most a pixel in size. The result is the set of "merge candidate" groups.

import type { Inventory, MergeGroup } from '../shared/types'
import { deltaE2000 } from './color'

export const DEFAULT_DELTA_E = 2.0
export const DEFAULT_SIZE_TOLERANCE = 1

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
  for (const group of groupsFromUnionFind(colors.map((c, i) => ({ c, i })), uf)) {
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
  const uf = new UnionFind(tokens.length)

  const yield_ = makeYielder()
  for (let i = 0; i < tokens.length; i++) {
    for (let j = i + 1; j < tokens.length; j++) {
      const a = tokens[i]
      const b = tokens[j]
      // A "style" is family + weight/italic + case + decoration. Line-height and
      // letter-spacing are attributes OF a style, not separate styles, so they do
      // NOT block a merge (the survivor keeps the most-used member's values) — this
      // stops near-identical leading from spawning a token per line-height value.
      const sameShape =
        a.fontFamily === b.fontFamily &&
        a.fontStyle === b.fontStyle && // family + weight/italic must match
        a.textCase === b.textCase &&
        a.textDecoration === b.textDecoration // never merge uppercase/underline away
      if (sameShape && Math.abs(a.fontSize - b.fontSize) <= sizeTolerance) {
        uf.union(i, j)
      }

      await yield_()
    }
  }

  const groups: MergeGroup[] = []
  let seq = 0
  for (const group of groupsFromUnionFind(tokens.map((t, i) => ({ t, i })), uf)) {
    if (group.length < 2) continue
    const sizes = [...new Set(group.map((g) => Math.round(g.t.fontSize)))].sort((a, b) => a - b)
    // A group at a SINGLE size that only differs in leading/tracking is folded
    // silently by the generator — it isn't a meaningful "merge" to surface.
    if (sizes.length < 2) continue
    groups.push({
      id: `tg${seq++}`,
      kind: 'type',
      members: group.map((g) => g.t.id),
      reason: `${group[0].t.fontFamily}, sizes ${sizes.join('/')}px`,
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
