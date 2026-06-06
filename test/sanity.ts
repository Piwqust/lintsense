// Pure-logic sanity checks runnable in Node (no figma APIs touched).
import { contrastRatio, deltaE2000, hexToOklch } from '../src/core/color'
import { clusterAll } from '../src/core/cluster'
import { estimateResult } from '../src/core/estimate'
import { buildHeuristicSystem } from '../src/core/heuristic'
import { annotatePages } from '../src/core/pages'
import { parseSystem } from '../src/core/prompt'
import { groupByHue, groupPrimitives } from '../src/core/ramp'
import { validateSystem, validateTokenName } from '../src/core/validate'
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
  check('text token name has no raw font-family words', system.textTokens.every((t) => !/inter|sf-?pro|roboto|arial|helvetica|poetsen/i.test(t.name)))

  // --- font safety: merges/collapse must never combine different fonts ---
  const inv2: Inventory = {
    meta: { pageName: 'Fonts', nodesScanned: 2, scope: 'page' },
    colors: [],
    type: [
      { id: 'a', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: { unit: 'AUTO' }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 10, samples: [] },
      { id: 'b', fontFamily: 'Roboto', fontStyle: 'Regular', fontSize: 16, lineHeight: { unit: 'AUTO' }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 5, samples: [] },
    ],
  }
  const g2 = await clusterAll(inv2)
  check('merge never groups different families', !g2.some((g) => g.kind === 'type'))
  const sys2 = buildHeuristicSystem(inv2, g2)
  check('collapse keeps two families as separate tokens', sys2.textTokens.length === 2)
  check('both fonts preserved (no silent font change)', new Set(sys2.textTokens.map((t) => t.fontFamily)).size === 2)

  // weight + italic: distinct weights/italics must stay separate tokens
  const lh = { unit: 'PIXELS', value: 20 } as const
  const ls = { unit: 'PERCENT', value: 0 } as const
  const inv3: Inventory = {
    meta: { pageName: 'Weights', nodesScanned: 3, scope: 'page' },
    colors: [],
    type: [
      { id: 'r', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: lh, letterSpacing: ls, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 30, samples: [] },
      { id: 'b', fontFamily: 'Inter', fontStyle: 'Bold', fontSize: 16, lineHeight: lh, letterSpacing: ls, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 8, samples: [] },
      { id: 'i', fontFamily: 'Inter', fontStyle: 'Italic', fontSize: 16, lineHeight: lh, letterSpacing: ls, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 4, samples: [] },
    ],
  }
  const g3 = await clusterAll(inv3)
  check('merge never unions different weights', !g3.some((g) => g.kind === 'type'))
  const sys3 = buildHeuristicSystem(inv3, g3)
  check('one token per distinct weight/italic', sys3.textTokens.length === 3)
  check('weight + italic surface as name modifiers', sys3.textTokens.some((t) => /-bold$/.test(t.name)) && sys3.textTokens.some((t) => /italic/.test(t.name)))
  check('regular upright stays unmodified', sys3.textTokens.some((t) => !/-(bold|italic|medium|semibold|black)/.test(t.name)))

  // --- color name collisions: nudge to an adjacent scale step, never "-2" ---
  const invCollide: Inventory = {
    meta: { pageName: 'Collide', nodesScanned: 2, scope: 'page' },
    colors: [
      { id: 'c0', hex: '#3b82f6', opacity: 1, usage: { fill: 10, stroke: 0, text: 0 }, samples: [] },
      { id: 'c1', hex: '#4a7fd6', opacity: 1, usage: { fill: 3, stroke: 0, text: 0 }, samples: [] }, // same family+step, ΔE>2
    ],
    type: [],
  }
  const gC = await clusterAll(invCollide)
  check('collision colors are not merged', !gC.some((g) => g.kind === 'color'))
  const sysC = buildHeuristicSystem(invCollide, gC)
  check('collision yields two distinct primitives', sysC.colorPrimitives.length === 2)
  check('collision names stay on the scale (no "-2" suffix)', sysC.colorPrimitives.every((p) => /^[a-z]+\/\d+$/.test(p.name)))
  check('collision names are unique', new Set(sysC.colorPrimitives.map((p) => p.name)).size === 2)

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

  // --- WCAG contrast (new) ---
  check('contrast black/white = 21', approx(contrastRatio('#000000', '#ffffff'), 21, 0.1))
  check('contrast identical = 1', approx(contrastRatio('#777777', '#777777'), 1, 0.001))
  check('contrast is symmetric', approx(contrastRatio('#2d6cdf', '#ffffff'), contrastRatio('#ffffff', '#2d6cdf')))
  check('dark text on white passes AA', contrastRatio('#1f2430', '#ffffff') >= 4.5)

  // --- hue grouping (new) ---
  const hue = groupByHue(inv.colors)
  check('groupByHue orders neutral before chromatic', hue[0].family === 'neutral')
  check('groupByHue sorts a ramp light→dark', (() => {
    const n = hue.find((g) => g.family === 'neutral')!
    return n.members.every((m, i) => i === 0 || m.step >= n.members[i - 1].step)
  })())
  const pg = groupPrimitives(system.colorPrimitives)
  check('groupPrimitives groups by family prefix', pg.every((g) => g.items.every((p) => p.name.startsWith(g.family))))
  check('groupPrimitives sorts steps ascending', pg.every((g) => g.items.every((p, i) => {
    if (i === 0) return true
    const s = (x: string) => Number((x.match(/\/(\d+)/) ?? [])[1] ?? 0)
    return s(p.name) >= s(g.items[i - 1].name)
  })))

  // --- name validation (new) ---
  check('valid token name passes', validateTokenName('body/md-semibold') === null)
  check('empty name flagged', validateTokenName('   ') === 'empty')
  check('spaces flagged', validateTokenName('brand primary') === 'spaces')
  check('uppercase/bad chars flagged', validateTokenName('Brand_Primary') === 'chars')
  check('clean system has no issues', validateSystem(system).length === 0)
  const dupSystem = { ...system, colorPrimitives: system.colorPrimitives.map((p, i) => (i < 2 ? { ...p, name: 'dup/1' } : p)) }
  check('duplicate primitive names flagged', validateSystem(dupSystem).some((x) => x.kind === 'duplicate'))

  // --- estimate (new) ---
  const est = estimateResult(inv, groups, true)
  check('estimate matches built system counts', est.primitives === system.colorPrimitives.length && est.text === system.textTokens.length)
  const estNoSem = estimateResult(inv, groups, false)
  check('estimate honors semantic=off', estNoSem.semantic === 0)

  // --- page provenance annotation (new) ---
  const invPages: Inventory = {
    meta: { pageName: 'Home', nodesScanned: 4, scope: 'file', pages: ['Home', 'Checkout'] },
    colors: [
      { id: 'p0', hex: '#2d6cdf', opacity: 1, usage: { fill: 5, stroke: 0, text: 0 }, samples: [], pages: ['Home'] },
      { id: 'p1', hex: '#ffffff', opacity: 1, usage: { fill: 9, stroke: 0, text: 0 }, samples: [], pages: ['Home', 'Checkout'] },
    ],
    type: [
      { id: 'tp0', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: { unit: 'AUTO' }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 10, samples: [], pages: ['Checkout'] },
    ],
  }
  const gP = await clusterAll(invPages)
  const sysP = annotatePages(buildHeuristicSystem(invPages, gP), invPages)
  const whitePrim = sysP.colorPrimitives.find((p) => p.value === '#ffffff')
  check('shared color tagged with both pages', !!whitePrim && whitePrim.pages!.includes('Home') && whitePrim.pages!.includes('Checkout'))
  const bluePrim = sysP.colorPrimitives.find((p) => p.value === '#2d6cdf')
  check('page-specific color tagged with its page only', !!bluePrim && bluePrim.pages!.length === 1 && bluePrim.pages![0] === 'Home')
  check('text token carries its page', sysP.textTokens.some((t) => (t.pages ?? []).includes('Checkout')))

  console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
  process.exit(failed === 0 ? 0 : 1)
})()
