// Pure-logic sanity checks runnable in Node (no figma APIs touched).
import { deltaE2000, hexToOklch } from '../src/core/color'
import { clusterAll } from '../src/core/cluster'
import { buildHeuristicSystem } from '../src/core/heuristic'
import { parseSystem } from '../src/core/prompt'
import { toDTCG } from '../src/core/export'
import type { Inventory } from '../src/shared/types'

let failed = 0
function check(name: string, cond: boolean, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
  if (!cond) failed++
}

function approx(a: number, b: number, eps = 0.01) {
  return Math.abs(a - b) <= eps
}

// --- color math ---
check('ΔE identical = 0', approx(deltaE2000('#2d6cdf', '#2d6cdf'), 0))
const dNear = deltaE2000('#2d6cdf', '#2e6ce0')
check('ΔE near-identical blues < 2', dNear < 2, `ΔE=${dNear.toFixed(2)}`)
const dFar = deltaE2000('#ffffff', '#000000')
check('ΔE white/black large', dFar > 90, `ΔE=${dFar.toFixed(1)}`)
const wl = hexToOklch('#ffffff').l
const bl = hexToOklch('#000000').l
check('OKLCH white L ~1', approx(wl, 1, 0.02), `L=${wl.toFixed(3)}`)
check('OKLCH black L ~0', approx(bl, 0, 0.02), `L=${bl.toFixed(3)}`)
check('OKLCH blue hue in blue range', (() => { const h = hexToOklch('#2d6cdf').h; return h > 230 && h < 280 })())

// --- inventory fixture ---
const inv: Inventory = {
  meta: { pageName: 'Demo', nodesScanned: 10, scope: 'page' },
  colors: [
    { id: 'c0', hex: '#2d6cdf', opacity: 1, usage: { fill: 10, stroke: 0, text: 0 }, samples: ['Button'] },
    { id: 'c1', hex: '#2e6ce0', opacity: 1, usage: { fill: 2, stroke: 0, text: 0 }, samples: ['Link'] },
    { id: 'c2', hex: '#111111', opacity: 1, usage: { fill: 0, stroke: 0, text: 20 }, samples: ['Body'] },
    { id: 'c3', hex: '#ffffff', opacity: 1, usage: { fill: 30, stroke: 0, text: 0 }, samples: ['Bg'] },
  ],
  type: [
    { id: 't0', fontFamily: 'Inter', fontStyle: 'Bold', fontSize: 32, lineHeight: { unit: 'AUTO' }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 3, samples: ['H1'] },
    { id: 't1', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: { unit: 'PIXELS', value: 24 }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 40, samples: ['Body'] },
    { id: 't2', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 15, lineHeight: { unit: 'PIXELS', value: 24 }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 5, samples: ['Body2'] },
  ],
}

// --- clustering ---
;(async () => {
  const groups = await clusterAll(inv)
  const colorGroup = groups.find((g) => g.kind === 'color')
  const typeGroup = groups.find((g) => g.kind === 'type')
  check('clusters the two near blues', !!colorGroup && colorGroup.members.includes('c0') && colorGroup.members.includes('c1'))
  check('clusters 16/15px body type', !!typeGroup && typeGroup.members.includes('t1') && typeGroup.members.includes('t2'))

  // --- heuristic generator ---
  const system = buildHeuristicSystem(inv, groups)
  check('heuristic folds blues into one primitive', system.colorPrimitives.some((t) => t.fromIds.includes('c0') && t.fromIds.includes('c1')))
  check('heuristic consolidates neutrals', system.colorPrimitives.some((t) => t.name.startsWith('neutral/')))
  check('heuristic maps white to neutral/0', system.colorPrimitives.some((t) => t.name === 'neutral/0'))
  check('heuristic emits a brand/primary semantic', system.semanticColors.some((s) => s.name === 'brand/primary'))
  check('heuristic emits font family primitives', system.fontFamilies.length >= 1 && system.fontFamilies[0].key === 'sans')
  check('heuristic text tokens use role/size names', system.textTokens.every((t) => /^(display|heading|title|body|label|caption)\//.test(t.name)))
  check('heuristic text tokens carry resolved literals', system.textTokens.every((t) => !!t.fontFamily && t.fontSize > 0))
  check('text token name has no family/weight words', system.textTokens.every((t) => !/inter|sf-?pro|semibold|regular|roboto/i.test(t.name)))

  // --- AI parser ---
  const aiReply = '```json\n{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf","fromIds":["c0","c1"]}],"semanticColors":[{"name":"brand/primary","alias":"blue/500"}],"fontFamilies":[{"key":"sans","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","fromIds":["t1"],"familyKey":"sans","weightKey":"regular","sizeKey":"md","lineHeight":{"unit":"PIXELS","value":24},"letterSpacing":{"unit":"PERCENT","value":0}}]}\n```'
  const parsed = parseSystem(aiReply)
  check('parses fenced AI JSON', parsed.ok)
  check('parser resolves text literals from axes', parsed.ok && parsed.system.textTokens[0].fontFamily === 'Inter' && parsed.system.textTokens[0].fontSize === 16)
  const badAlias = parseSystem('{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf"}],"semanticColors":[{"name":"x","alias":"red/500"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}')
  check('rejects alias to undefined primitive', !badAlias.ok)
  const badKey = parseSystem('{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[{"name":"body/md","familyKey":"sans","weightKey":"regular","sizeKey":"md"}]}')
  check('rejects text token with undefined axis keys', !badKey.ok)

  // --- DTCG export ---
  const dtcg = toDTCG(system)
  const dtcgObj = JSON.parse(dtcg)
  check('DTCG has primitive + semantic groups', !!dtcgObj.primitive && !!dtcgObj.semantic)
  check('DTCG semantic colors use aliases', JSON.stringify(dtcgObj.semantic).includes('{primitive.color.'))

  console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
  process.exit(failed === 0 ? 0 : 1)
})()
