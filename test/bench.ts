// Micro-benchmarks for the pure hot paths (no figma APIs touched). Run: npm run bench.
// Goal: see whether the O(n^2) clustering / ΔE math is fast enough on large
// palettes, and separate raw compute cost from the cooperative-yield overhead
// that clusterAll adds (it awaits setTimeout(0) every N ΔE ops to stay responsive).

import { contrastRatio, deltaE2000, hexToOklch } from '../src/core/color'
import { clusterAll } from '../src/core/cluster'
import { buildHeuristicSystem } from '../src/core/heuristic'
import type { Inventory, RawColor, RawTextToken } from '../src/shared/types'

// Deterministic PRNG (mulberry32) so every run uses the same synthetic palette
// and timings are comparable across machines/sessions.
function mulberry32(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randHex(rng: () => number): string {
  const ch = () =>
    Math.floor(rng() * 256)
      .toString(16)
      .padStart(2, '0')
  return `#${ch()}${ch()}${ch()}`
}

function makeInventory(nColors: number, nType: number, seed = 1): Inventory {
  const rng = mulberry32(seed)
  const colors: RawColor[] = Array.from({ length: nColors }, (_, i) => ({
    id: `c${i}`,
    hex: randHex(rng),
    opacity: 1,
    usage: { fill: Math.floor(rng() * 50), stroke: Math.floor(rng() * 10), text: Math.floor(rng() * 30) },
    samples: [],
  }))
  const families = ['Inter', 'Roboto', 'SF Pro']
  const styles = ['Regular', 'Medium', 'Bold']
  const type: RawTextToken[] = Array.from({ length: nType }, (_, i) => ({
    id: `t${i}`,
    fontFamily: families[i % families.length],
    fontStyle: styles[i % styles.length],
    fontSize: 10 + Math.floor(rng() * 40),
    lineHeight: { unit: 'AUTO' },
    letterSpacing: { unit: 'PERCENT', value: 0 },
    textCase: 'ORIGINAL',
    textDecoration: 'NONE',
    usage: Math.floor(rng() * 20) + 1,
    samples: [],
  }))
  return { meta: { pageName: 'Bench', nodesScanned: nColors + nType, scope: 'page' }, colors, type }
}

function micro(name: string, fn: () => void, iters: number) {
  for (let i = 0; i < Math.min(1000, iters); i++) fn() // warmup
  const t0 = performance.now()
  for (let i = 0; i < iters; i++) fn()
  const dt = performance.now() - t0
  const opsPerMs = iters / dt
  console.log(
    `  ${name.padEnd(16)} ${iters.toLocaleString().padStart(11)} iters  ${dt.toFixed(1).padStart(8)} ms  ${((dt * 1e6) / iters).toFixed(1).padStart(7)} ns/op  ${Math.round(opsPerMs).toLocaleString().padStart(9)} ops/ms`,
  )
}

async function main() {
  const SIZES = [50, 200, 500, 1000]

  console.log('\n=== micro: color math ===')
  const a = '#2d6cdf'
  const b = '#3a71e0'
  micro('deltaE2000', () => void deltaE2000(a, b), 1_000_000)
  micro('hexToOklch', () => void hexToOklch(a), 2_000_000)
  micro('contrastRatio', () => void contrastRatio(a, b), 2_000_000)

  console.log('\n=== pairwise ΔE, no yield (pure n^2 compute) ===')
  for (const n of SIZES) {
    const inv = makeInventory(n, 0)
    const hexes = inv.colors.map((c) => c.hex)
    const t0 = performance.now()
    let acc = 0
    for (let i = 0; i < hexes.length; i++) for (let j = i + 1; j < hexes.length; j++) acc += deltaE2000(hexes[i], hexes[j])
    const dt = performance.now() - t0
    const pairs = (n * (n - 1)) / 2
    console.log(
      `  colors=${String(n).padStart(5)}  pairs=${pairs.toLocaleString().padStart(9)}  ${dt.toFixed(1).padStart(8)} ms   (acc=${acc.toFixed(0)})`,
    )
  }

  console.log('\n=== clusterAll, real wall-clock (includes setTimeout(0) yields) ===')
  for (const n of SIZES) {
    const inv = makeInventory(n, Math.floor(n / 4))
    const t0 = performance.now()
    const groups = await clusterAll(inv)
    const dt = performance.now() - t0
    console.log(
      `  colors=${String(n).padStart(5)}  type=${String(Math.floor(n / 4)).padStart(4)}  ${dt.toFixed(1).padStart(8)} ms   groups=${groups.length}`,
    )
  }

  console.log('\n=== buildHeuristicSystem, per call ===')
  for (const n of SIZES) {
    const inv = makeInventory(n, Math.floor(n / 4))
    const groups = await clusterAll(inv)
    const iters = 20
    for (let i = 0; i < 3; i++) buildHeuristicSystem(inv, groups) // warmup
    const t0 = performance.now()
    for (let i = 0; i < iters; i++) buildHeuristicSystem(inv, groups)
    const dt = (performance.now() - t0) / iters
    const sys = buildHeuristicSystem(inv, groups)
    console.log(
      `  colors=${String(n).padStart(5)}  ${dt.toFixed(2).padStart(8)} ms/op   prims=${String(sys.colorPrimitives.length).padStart(4)} sem=${String(sys.semanticColors.length).padStart(4)} text=${sys.textTokens.length}`,
    )
  }

  console.log('\nbench complete')
}

main()
