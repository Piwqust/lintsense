// Pure-logic sanity checks runnable in Node (no figma APIs touched).
import {
  buildAnthropicRequest,
  buildCerebrasRequest,
  buildDeepSeekRequest,
  buildGeminiRequest,
  buildGrokRequest,
  buildGroqRequest,
  buildOpenAICompatRequest,
  buildOpenAIRequest,
  buildOpenRouterRequest,
  extractAnthropicText,
  extractGeminiText,
  extractOpenAIText,
  extractorFor,
  openAICompatUrl,
  PROVIDER_META,
  wrapWithRelay,
} from '../src/core/ai'
import { contrastRatio, deltaE2000, hexAlpha, hexToOklch, hexToRgba, nearestColorIndex } from '../src/core/color'
import { clusterAll } from '../src/core/cluster'
import { estimateResult } from '../src/core/estimate'
import { buildHeuristicSystem, colorRoleFromContext, roleFromContext, suggestKeyColors } from '../src/core/heuristic'
import { applyMergeSuggestions } from '../src/core/merge'
import { deriveDarkMode } from '../src/core/modes'
import { applyAliases, applyRenames } from '../src/core/overlay'
import { primitiveNameCandidates, scaleLadder, scaleStep, semanticRoleCandidates, textNameCandidates } from '../src/core/naming'
import { normalizeSystem } from '../src/core/normalize'
import { annotatePages } from '../src/core/pages'
import { buildPrompt, parseSystem } from '../src/core/prompt'
import { reconcileText } from '../src/core/reconcile'
import { groupByHue, groupPrimitives } from '../src/core/ramp'
import { validateSystem, validateTokenName } from '../src/core/validate'
import { toDTCG } from '../src/core/export'
import { auditSystem } from '../src/core/audit'
import type { DesignSystem, Inventory } from '../src/shared/types'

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
  check('heuristic keys a font family by its slugified name (not a fake role)', system.fontFamilies.length >= 1 && system.fontFamilies[0].key === 'inter')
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

  // case + decoration: underline/strikethrough and case variants must stay distinct
  const invDec: Inventory = {
    meta: { pageName: 'Decoration', nodesScanned: 3, scope: 'page' },
    colors: [],
    type: [
      { id: 'p', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: lh, letterSpacing: ls, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 20, samples: [] },
      { id: 'u', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: lh, letterSpacing: ls, textCase: 'ORIGINAL', textDecoration: 'UNDERLINE', usage: 6, samples: [] },
      { id: 'c', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: lh, letterSpacing: ls, textCase: 'UPPER', textDecoration: 'NONE', usage: 4, samples: [] },
    ],
  }
  const gDec = await clusterAll(invDec)
  check('clusterType keeps decoration/case variants distinct', !gDec.some((g) => g.kind === 'type'))
  const sysDec = buildHeuristicSystem(invDec, gDec)
  check('decoration/case variants yield separate tokens', sysDec.textTokens.length === 3)

  // line-height / letter-spacing are attributes of a style, not separate styles:
  // two tokens differing only in leading/tracking collapse to ONE (no merge card).
  const invLeading: Inventory = {
    meta: { pageName: 'Leading', nodesScanned: 2, scope: 'page' },
    colors: [],
    type: [
      { id: 'p', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: { unit: 'PIXELS', value: 24 }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 30, samples: [] },
      { id: 'q', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: { unit: 'PIXELS', value: 20 }, letterSpacing: { unit: 'PERCENT', value: 2 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 5, samples: [] },
    ],
  }
  const gLead = await clusterAll(invLeading)
  check('no merge card for a pure leading/tracking difference', !gLead.some((g) => g.kind === 'type'))
  const sysLead = buildHeuristicSystem(invLeading, gLead)
  check('leading-only variants collapse to one text token', sysLead.textTokens.length === 1)
  check('collapsed token keeps the most-used leading (24)', sysLead.textTokens[0].lineHeight.unit === 'PIXELS' && (sysLead.textTokens[0].lineHeight as { value: number }).value === 24)

  // near same-weight sizes merge even when their leading differs
  const invNear: Inventory = {
    meta: { pageName: 'Near', nodesScanned: 2, scope: 'page' },
    colors: [],
    type: [
      { id: 'a', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: { unit: 'PIXELS', value: 24 }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 40, samples: [] },
      { id: 'b', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 17, lineHeight: { unit: 'PIXELS', value: 20 }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 4, samples: [] },
    ],
  }
  const gNear = await clusterAll(invNear)
  check('near same-weight sizes merge despite different leading', gNear.some((g) => g.kind === 'type'))
  check('near sizes collapse to one text token', buildHeuristicSystem(invNear, gNear).textTokens.length === 1)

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
  // parser-hardening: missing/invalid names + DTCG-unsafe keys must be rejected
  const noSemName = parseSystem('{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf"}],"semanticColors":[{"alias":"blue/500"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}')
  check('rejects semantic color with no name', !noSemName.ok)
  const noAlias = parseSystem('{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf"}],"semanticColors":[{"name":"brand/primary"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}')
  check('rejects semantic color with no alias', !noAlias.ok)
  const badName = parseSystem('{"colorPrimitives":[{"name":"My Color","value":"#2d6cdf"}],"semanticColors":[],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}')
  check('rejects primitive name with spaces/uppercase', !badName.ok)
  const badFontKey = parseSystem('{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[{"key":"Sans Serif","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","familyKey":"Sans Serif","weightKey":"regular","sizeKey":"md"}]}')
  check('rejects DTCG-unsafe font key', !badFontKey.ok)
  const missingFonts = parseSystem('{"colorPrimitives":[],"semanticColors":[],"textTokens":[{"name":"body/md","familyKey":"sans","weightKey":"regular","sizeKey":"md"}]}')
  check('rejects text tokens with no font arrays', !missingFonts.ok)

  // --- DTCG export ---
  const dtcg = toDTCG(system)
  const dtcgObj = JSON.parse(dtcg)
  check('DTCG has primitive + semantic groups', !!dtcgObj.primitive && !!dtcgObj.semantic)
  check('DTCG semantic colors use aliases', JSON.stringify(dtcgObj.semantic).includes('{primitive.color.'))
  // prefix collision (a name is a path-prefix of another) must not drop a token
  const collide = JSON.stringify(
    JSON.parse(
      toDTCG({ colorPrimitives: [{ name: 'blue', value: '#0000ff', fromIds: [] }, { name: 'blue/500', value: '#2d6cdf', fromIds: [] }], semanticColors: [], fontFamilies: [], fontWeights: [], fontSizes: [], textTokens: [] }),
    ),
  )
  check('DTCG keeps both tokens on a prefix collision', collide.includes('#0000ff') && collide.includes('#2d6cdf'))

  // --- WCAG contrast (new) ---
  check('contrast black/white = 21', approx(contrastRatio('#000000', '#ffffff'), 21, 0.1))
  check('contrast identical = 1', approx(contrastRatio('#777777', '#777777'), 1, 0.001))
  check('contrast is symmetric', approx(contrastRatio('#2d6cdf', '#ffffff'), contrastRatio('#ffffff', '#2d6cdf')))
  check('dark text on white passes AA', contrastRatio('#1f2430', '#ffffff') >= 4.5)

  // --- final system normalization --------------------------------------------
  const needsCleanup = normalizeSystem({
    colorPrimitives: [
      { name: 'neutral/0', value: '#ffffff', fromIds: ['bg'] },
      { name: 'neutral/1000', value: '#010101', fromIds: ['ink'] },
      { name: 'blue/500', value: '#2688f9', fromIds: ['link'] },
      { name: 'blue/600', value: '#005fcc', fromIds: ['link-aa'] },
    ],
    semanticColors: [
      { name: 'background/canvas', alias: 'neutral/0' },
      { name: 'text/link', alias: 'blue/500' },
    ],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  })
  const cleanupAliases = new Set(needsCleanup.semanticColors.map((s) => s.alias))
  const normalizedLink = needsCleanup.semanticColors.find((s) => s.name === 'text/link')!
  const normalizedLinkValue = needsCleanup.colorPrimitives.find((p) => p.name === normalizedLink.alias)!.value
  check('normalize gives every primitive a semantic alias', needsCleanup.colorPrimitives.every((p) => cleanupAliases.has(p.name)))
  check(
    'normalize repoints low-contrast text/link to AA same-family color',
    normalizedLink.alias.startsWith('blue/') && normalizedLink.alias !== 'blue/500' && contrastRatio(normalizedLinkValue, '#ffffff') >= 4.5,
  )
  const darkCovered = normalizeSystem({
    colorPrimitives: [
      { name: 'neutral/0', value: '#ffffff', fromIds: [] },
      { name: 'neutral/1000', value: '#000000', fromIds: [] },
    ],
    semanticColors: [{ name: 'background/canvas', alias: 'neutral/0', darkAlias: 'neutral/1000' }],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
    modes: ['Light', 'Dark'],
  })
  check('normalize treats darkAlias as primitive coverage', darkCovered.semanticColors.length === 1)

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

  // --- reconcileText: AI omits line-height/letter-spacing; the plugin must
  // restore them from the token's source nodes (else the AI path loses them) ---
  const aiNoDetails = parseSystem(
    '{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[{"key":"sans","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","fromIds":["t1"],"familyKey":"sans","weightKey":"regular","sizeKey":"md"}]}',
  )
  check('AI reply without lh/ls defaults to AUTO', aiNoDetails.ok && aiNoDetails.system.textTokens[0].lineHeight.unit === 'AUTO')
  if (aiNoDetails.ok) {
    const recon = reconcileText(aiNoDetails.system, inv)
    const tok = recon.textTokens[0]
    check('reconcile restores line-height from source node', tok.lineHeight.unit === 'PIXELS' && (tok.lineHeight as { value: number }).value === 24)
    check('reconcile leaves resolved literals intact', tok.fontFamily === 'Inter' && tok.fontSize === 16)
  }

  // --- merge suggestions: parse + deterministic apply --------------------------
  const mergeReply = parseSystem(
    '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf","fromIds":["c0"]},{"name":"blue/600","value":"#2a63c8","fromIds":["c1"]}],"semanticColors":[{"name":"brand/primary","alias":"blue/500"},{"name":"brand/secondary","alias":"blue/600"}],"fontFamilies":[{"key":"sans","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"sm","value":14},{"key":"md","value":16}],"textTokens":[{"name":"body/sm","fromIds":["t2"],"familyKey":"sans","weightKey":"regular","sizeKey":"sm"},{"name":"body/md","fromIds":["t1"],"familyKey":"sans","weightKey":"regular","sizeKey":"md"}],"suggestedMerges":[{"kind":"color","from":["blue/600"],"into":"blue/500","rationale":"both primary","tier":"recommended"},{"kind":"size","from":["body/sm"],"into":"body/md","rationale":"both body","tier":"optional"},{"kind":"role","from":["brand/secondary"],"into":"brand/primary","rationale":"redundant","tier":"optional"},{"kind":"color","from":["ghost/999"],"into":"blue/500","rationale":"unresolved","tier":"optional"}]}',
  )
  check('parses suggestedMerges, drops unresolved refs', mergeReply.ok && (mergeReply.system.suggestedMerges ?? []).length === 3)
  check('suggestions get positional ids', mergeReply.ok && mergeReply.system.suggestedMerges![0].id === 's0')

  // font safety: a size merge across different families must be dropped at parse
  const crossFont = parseSystem(
    '{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[{"key":"sans","value":"Inter"},{"key":"brand","value":"Poppins"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"sm","value":12}],"textTokens":[{"name":"caption/sm","fromIds":["t1"],"familyKey":"sans","weightKey":"regular","sizeKey":"sm"},{"name":"caption/sm-brand","fromIds":["t2"],"familyKey":"brand","weightKey":"regular","sizeKey":"sm"}],"suggestedMerges":[{"kind":"size","from":["caption/sm-brand"],"into":"caption/sm","rationale":"unify caption fonts","tier":"optional"}]}',
  )
  check('drops cross-font size merge (font safety)', crossFont.ok && (crossFont.system.suggestedMerges ?? []).length === 0)

  if (mergeReply.ok) {
    const base = mergeReply.system

    const c = applyMergeSuggestions(base, new Set(['s0'])) // color fold
    const blue500 = c.colorPrimitives.find((p) => p.name === 'blue/500')
    check('color fold removes the folded primitive', c.colorPrimitives.length === 1)
    check('color fold combines fromIds', !!blue500 && blue500.fromIds.includes('c0') && blue500.fromIds.includes('c1'))
    check('color fold repoints the alias', c.semanticColors.find((s) => s.name === 'brand/secondary')!.alias === 'blue/500')

    const z = applyMergeSuggestions(base, new Set(['s1'])) // size fold
    const bodymd = z.textTokens.find((t) => t.name === 'body/md')
    check('size fold removes the folded token', z.textTokens.length === 1)
    check('size fold combines fromIds', !!bodymd && bodymd.fromIds.includes('t1') && bodymd.fromIds.includes('t2'))
    check('size fold drops the orphaned font size', z.fontSizes.length === 1 && z.fontSizes[0].key === 'md')

    const r = applyMergeSuggestions(base, new Set(['s2'])) // role fold
    check('role fold removes the redundant role', r.semanticColors.length === 1 && r.semanticColors[0].name === 'brand/primary')

    const none = applyMergeSuggestions(base, new Set())
    check('empty accepted set == base (reversible)', none.colorPrimitives.length === 2 && none.textTokens.length === 2 && none.semanticColors.length === 2)
    check('apply does not mutate the base', base.colorPrimitives.length === 2 && base.textTokens.length === 2)
  }

  check('heuristic attaches a suggestedMerges array', Array.isArray(system.suggestedMerges))

  // merge.ts foldTextTokens must refuse to fold across case/decoration even when a
  // suggestion names them (defense-in-depth, like the cross-font guard).
  const decMergeBase = {
    colorPrimitives: [],
    semanticColors: [],
    fontFamilies: [{ key: 'sans', value: 'Inter' }],
    fontWeights: [{ key: 'regular', value: 'Regular' }],
    fontSizes: [{ key: 'sm', value: 15 }, { key: 'md', value: 16 }],
    textTokens: [
      { name: 'body/md', fromIds: ['t1'], familyKey: 'sans', weightKey: 'regular', sizeKey: 'md', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 16, lineHeight: { unit: 'AUTO' as const }, letterSpacing: { unit: 'PERCENT' as const, value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE' },
      { name: 'body/sm-underline', fromIds: ['t2'], familyKey: 'sans', weightKey: 'regular', sizeKey: 'sm', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 15, lineHeight: { unit: 'AUTO' as const }, letterSpacing: { unit: 'PERCENT' as const, value: 0 }, textCase: 'ORIGINAL', textDecoration: 'UNDERLINE' },
    ],
    suggestedMerges: [{ id: 's0', kind: 'size' as const, from: ['body/sm-underline'], into: 'body/md', rationale: 'x', tier: 'optional' as const }],
  }
  const decMerged = applyMergeSuggestions(decMergeBase, new Set(['s0']))
  check('foldTextTokens refuses cross-decoration fold', decMerged.textTokens.length === 2)

  // --- A. context-based naming --------------------------------------------------
  check('roleFromContext: input/field → body', roleFromContext(['TextField']) === 'body')
  check('roleFromContext: button → label', roleFromContext(['Primary Button']) === 'label')
  check('roleFromContext: no hint → null', roleFromContext(['Random Frame']) === null)
  check('colorRoleFromContext: button → brand', colorRoleFromContext(['CTA Button']) === 'brand')
  // broadened context vocabulary (deeper context-aware naming)
  check('roleFromContext: hero → display', roleFromContext(['Hero']) === 'display')
  check('roleFromContext: nav chip → label', roleFromContext(['Nav Item']) === 'label')
  check('roleFromContext: caption-ish → caption', roleFromContext(['Footnote']) === 'caption')
  check('roleFromContext: paragraph → body', roleFromContext(['Article Paragraph']) === 'body')
  check('colorRoleFromContext: error → danger', colorRoleFromContext(['Error Banner']) === 'danger')
  check('colorRoleFromContext: success → success', colorRoleFromContext(['Success Toast']) === 'success')
  check('colorRoleFromContext: warning → warning', colorRoleFromContext(['Warning Alert']) === 'warning')
  check('colorRoleFromContext: link → link', colorRoleFromContext(['Footer Link']) === 'link')
  check('colorRoleFromContext: divider → border', colorRoleFromContext(['Divider']) === 'border')
  // node OWN name reaches the matcher (e.g. a text layer named "Section Heading")
  check("roleFromContext: own-name 'Section Heading' → heading", roleFromContext(['Section Heading']) === 'heading')
  const invCtx: Inventory = {
    meta: { pageName: 'Ctx', nodesScanned: 1, scope: 'page' },
    colors: [],
    type: [
      { id: 'x', fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 26, lineHeight: { unit: 'AUTO' }, letterSpacing: { unit: 'PERCENT', value: 0 }, textCase: 'ORIGINAL', textDecoration: 'NONE', usage: 5, samples: [], contexts: ['Input field'] },
    ],
  }
  const sysCtx = buildHeuristicSystem(invCtx, await clusterAll(invCtx))
  check('context overrides size: 26px input text → body, not heading', sysCtx.textTokens.every((t) => t.name.startsWith('body/')))

  // --- B. opacity variants as distinct tokens ----------------------------------
  const invOp: Inventory = {
    meta: { pageName: 'Op', nodesScanned: 2, scope: 'page' },
    colors: [
      { id: 'o0', hex: '#060606', opacity: 1, usage: { fill: 5, stroke: 0, text: 0 }, samples: [] },
      { id: 'o1', hex: '#060606', opacity: 0.6, usage: { fill: 3, stroke: 0, text: 0 }, samples: [] },
    ],
    type: [],
  }
  const gOp = await clusterAll(invOp)
  check('opacity variants are not merged', !gOp.some((g) => g.kind === 'color'))
  const sysOp = buildHeuristicSystem(invOp, gOp)
  check('opacity variants yield two primitives', sysOp.colorPrimitives.length === 2)
  check('alpha primitive gets -a{pct} sibling name + 8-digit value', sysOp.colorPrimitives.some((p) => /-a60$/.test(p.name) && /^#[0-9a-f]{8}$/i.test(p.value)))
  check('opaque primitive keeps 6-digit value', sysOp.colorPrimitives.some((p) => p.value === '#060606'))
  const alpha8 = parseSystem('{"colorPrimitives":[{"name":"neutral/1000/a60","value":"#06060699","fromIds":["c0"]}],"semanticColors":[],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}')
  check('parser accepts #rrggbbaa value', alpha8.ok)

  // --- C. a semantic role for every color --------------------------------------
  const aliasedOp = new Set(sysOp.semanticColors.map((s) => s.alias))
  check('every primitive has a semantic alias (full coverage)', sysOp.colorPrimitives.every((p) => aliasedOp.has(p.name)))

  // --- user-specified brand color overrides auto-detection ---------------------
  const invBrand: Inventory = {
    meta: { pageName: 'Brand', nodesScanned: 2, scope: 'page' },
    colors: [
      { id: 'b0', hex: '#2d6cdf', opacity: 1, usage: { fill: 20, stroke: 0, text: 0 }, samples: [] }, // most-used → auto brand
      { id: 'b1', hex: '#ffaa00', opacity: 1, usage: { fill: 3, stroke: 0, text: 0 }, samples: [] }, // the real brand
      { id: 'b2', hex: '#ffffff', opacity: 1, usage: { fill: 30, stroke: 0, text: 0 }, samples: [] }, // background
    ],
    type: [],
  }
  const gB = await clusterAll(invBrand)
  const autoBrand = buildHeuristicSystem(invBrand, gB).semanticColors.find((s) => s.name === 'brand/primary')
  const picked = buildHeuristicSystem(invBrand, gB, { brand: '#ffaa00' })
  const pickedBrand = picked.semanticColors.find((s) => s.name === 'brand/primary')
  const amberPrim = picked.colorPrimitives.find((p) => p.value === '#ffaa00')
  check('brand pick sets brand/primary to the chosen color', !!pickedBrand && !!amberPrim && pickedBrand.alias === amberPrim.name)
  check('brand pick overrides the auto guess', !!autoBrand && !!pickedBrand && autoBrand.alias !== pickedBrand.alias)
  // background + text key colors also override
  const keyed = buildHeuristicSystem(invBrand, gB, { background: '#ffffff', text: '#2d6cdf' })
  check('background key color sets background/canvas', !!keyed.semanticColors.find((s) => s.name === 'background/canvas'))
  check('text key color sets text/default to the chosen color', (() => {
    const td = keyed.semanticColors.find((s) => s.name === 'text/default')
    const prim = keyed.colorPrimitives.find((p) => p.value === '#2d6cdf')
    return !!td && !!prim && td.alias === prim.name
  })())

  // --- review-pass bug fixes ---------------------------------------------------
  const badSize = parseSystem('{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[{"key":"sans","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":"big"}],"textTokens":[{"name":"body/md","familyKey":"sans","weightKey":"regular","sizeKey":"md"}]}')
  check('rejects non-numeric font size', !badSize.ok)
  const dupIssues = validateSystem({ colorPrimitives: [{ name: 'x/1', value: '#000000', fromIds: [] }, { name: 'x/1', value: '#111111', fromIds: [] }], semanticColors: [], fontFamilies: [], fontWeights: [], fontSizes: [], textTokens: [] })
  const dupIdx = dupIssues.filter((i) => i.kind === 'duplicate' && i.scope === 'primitive').map((i) => i.index).sort()
  check('duplicate name flags BOTH rows', dupIdx.length === 2 && dupIdx[0] === 0 && dupIdx[1] === 1)

  // --- live AI backends: pure request builders + response extractors ----------
  const antReq = buildAnthropicRequest('PROMPT TEXT', { apiKey: 'sk-ant-test', model: 'claude-opus-4-8' })
  check('anthropic request hits the messages endpoint', antReq.url === 'https://api.anthropic.com/v1/messages')
  check('anthropic request sets the browser-access header', antReq.headers['anthropic-dangerous-direct-browser-access'] === 'true')
  check('anthropic request sets x-api-key + version', antReq.headers['x-api-key'] === 'sk-ant-test' && antReq.headers['anthropic-version'] === '2023-06-01')
  check('anthropic body carries model + prompt as the user turn', (() => {
    const b = antReq.body as { model: string; messages: { role: string; content: string }[] }
    return b.model === 'claude-opus-4-8' && b.messages[0].role === 'user' && b.messages[0].content === 'PROMPT TEXT'
  })())
  check('anthropic body sends no sampling params (removed on Opus 4.8)', (() => {
    const b = antReq.body as Record<string, unknown>
    return !('temperature' in b) && !('top_p' in b) && !('thinking' in b)
  })())
  check('anthropic model falls back to default when blank', (() => {
    const b = buildAnthropicRequest('p', { apiKey: 'k' }).body as { model: string }
    return b.model === 'claude-opus-4-8'
  })())

  check('openai-compat url appends /v1/chat/completions', openAICompatUrl('http://localhost:11434') === 'http://localhost:11434/v1/chat/completions')
  check('openai-compat url tolerates a trailing /v1', openAICompatUrl('http://localhost:1234/v1/') === 'http://localhost:1234/v1/chat/completions')
  const ocReq = buildOpenAICompatRequest('PROMPT', { baseUrl: 'http://localhost:11434', model: 'llama3.1' })
  check('openai-compat targets the chat endpoint', ocReq.url === 'http://localhost:11434/v1/chat/completions')
  check('openai-compat omits Authorization when no key', ocReq.headers['Authorization'] === undefined)
  check('openai-compat adds Bearer when a key is given', (buildOpenAICompatRequest('p', { baseUrl: 'http://x', apiKey: 'k', model: 'm' }).headers['Authorization']) === 'Bearer k')
  check('openai-compat body has system + user messages, no stream', (() => {
    const b = ocReq.body as { model: string; stream: boolean; messages: { role: string }[] }
    return b.model === 'llama3.1' && b.stream === false && b.messages[0].role === 'system' && b.messages[1].role === 'user'
  })())

  check('extractAnthropicText pulls the first text block', extractAnthropicText({ content: [{ type: 'text', text: '{"x":1}' }] }) === '{"x":1}')
  check('extractAnthropicText returns null on an error body', extractAnthropicText({ type: 'error', error: { message: 'nope' } }) === null)
  check('extractOpenAIText pulls choices[0].message.content', extractOpenAIText({ choices: [{ message: { content: '{"y":2}' } }] }) === '{"y":2}')
  check('extractOpenAIText returns null on an empty/odd body', extractOpenAIText({ choices: [] }) === null)
  // round-trip: a model reply (as the extractor would yield it) parses to a valid system
  const aiText = extractOpenAIText({ choices: [{ message: { content: '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf","fromIds":[]}],"semanticColors":[{"name":"brand/primary","alias":"blue/500"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}' } }] })
  check('extracted AI text round-trips through parseSystem', !!aiText && parseSystem(aiText).ok)

  // --- expanded provider matrix: OpenAI / Cerebras / Gemini / Groq / Grok / DeepSeek / OpenRouter + relay ---
  const openai = buildOpenAIRequest('p', { apiKey: 'sk-test', model: 'gpt-4o' })
  check('openai targets api.openai.com chat-completions', openai.url === 'https://api.openai.com/v1/chat/completions')
  check('openai uses Bearer auth', openai.headers['Authorization'] === 'Bearer sk-test')
  const cerebras = buildCerebrasRequest('p', { apiKey: 'cs', model: 'llama-3.3-70b' })
  check('cerebras targets api.cerebras.ai', cerebras.url === 'https://api.cerebras.ai/v1/chat/completions')
  const groq = buildGroqRequest('p', { apiKey: 'gk' })
  check('groq targets api.groq.com/openai/v1', groq.url === 'https://api.groq.com/openai/v1/chat/completions')
  const grok = buildGrokRequest('p', { apiKey: 'xk' })
  check('grok targets api.x.ai', grok.url === 'https://api.x.ai/v1/chat/completions')
  const ds = buildDeepSeekRequest('p', { apiKey: 'dk' })
  check('deepseek targets api.deepseek.com', ds.url === 'https://api.deepseek.com/v1/chat/completions')
  const orR = buildOpenRouterRequest('p', { apiKey: 'or' })
  check('openrouter targets openrouter.ai/api/v1', orR.url === 'https://openrouter.ai/api/v1/chat/completions')
  check('openrouter sets HTTP-Referer attribution', orR.headers['HTTP-Referer'] === 'https://github.com/anthropics/lintsense')
  const gem = buildGeminiRequest('p', { apiKey: 'AIza-key', model: 'gemini-2.5-pro' })
  check('gemini puts the model + key in the URL', gem.url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=AIza-key'))
  check('gemini body uses contents/parts shape', (() => { const b = gem.body as { contents: { parts: { text: string }[] }[] }; return b.contents[0].parts[0].text === 'p' })())
  check('extractGeminiText reads candidates[0].content.parts[*].text', extractGeminiText({ candidates: [{ content: { parts: [{ text: '{"z":3}' }] } }] }) === '{"z":3}')
  check('extractGeminiText returns null on a garbage body', extractGeminiText({ ok: false }) === null)
  check('extractorFor("anthropic") routes to extractAnthropicText', extractorFor('anthropic') === extractAnthropicText)
  check('extractorFor("gemini") routes to extractGeminiText', extractorFor('gemini') === extractGeminiText)
  check('extractorFor("openai") routes to extractOpenAIText', extractorFor('openai') === extractOpenAIText)
  // PROVIDER_META covers every LiveProvider used by the UI
  for (const p of ['anthropic', 'openai', 'cerebras', 'gemini', 'groq', 'grok', 'deepseek', 'openrouter', 'local'] as const) {
    check(`PROVIDER_META has an entry for ${p}`, !!PROVIDER_META[p] && typeof PROVIDER_META[p].label === 'string')
  }
  // relay wrap: forwards verbatim through a single POST /proxy
  const wrapped = wrapWithRelay(openai, 'http://localhost:8787')
  check('wrapWithRelay rewrites the URL to /proxy', wrapped.url === 'http://localhost:8787/proxy')
  check('wrapWithRelay carries the upstream url/headers/body in the body', (() => {
    const b = wrapped.body as { url: string; headers: Record<string, string>; body: unknown }
    return b.url === openai.url && b.headers['Authorization'] === 'Bearer sk-test' && !!b.body
  })())
  check('wrapWithRelay strips upstream auth from the outer request', wrapped.headers['Authorization'] === undefined)
  check('wrapWithRelay trims a trailing slash on the relay URL', wrapWithRelay(openai, 'http://localhost:8787/').url === 'http://localhost:8787/proxy')

  // --- light/dark mode derivation ---------------------------------------------
  // inv has white (#ffffff → neutral/0), near-black text, and a blue brand.
  const dark = deriveDarkMode(buildHeuristicSystem(inv, groups))
  check('deriveDarkMode sets Light + Dark modes', JSON.stringify(dark.modes) === JSON.stringify(['Light', 'Dark']))
  check('every semantic role gains a darkAlias', dark.semanticColors.length > 0 && dark.semanticColors.every((s) => !!s.darkAlias))
  const lightnessOfRole = (system: typeof dark, name: string, useDark: boolean) => {
    const role = system.semanticColors.find((s) => s.name === name)
    if (!role) return null
    const prim = system.colorPrimitives.find((p) => p.name === (useDark ? role.darkAlias : role.alias))
    return prim ? hexToOklch(prim.value).l : null
  }
  const canvasLight = lightnessOfRole(dark, 'background/canvas', false)
  const canvasDark = lightnessOfRole(dark, 'background/canvas', true)
  check('background/canvas inverts: light canvas → darker in Dark mode', canvasLight != null && canvasDark != null && canvasDark < canvasLight, `L ${canvasLight?.toFixed(2)}→${canvasDark?.toFixed(2)}`)
  const brand = dark.semanticColors.find((s) => s.name === 'brand/primary')
  check('chromatic brand keeps its alias in Dark mode', !!brand && brand.darkAlias === brand.alias)

  // synthesis: a single white neutral with a background role and no dark twin.
  const minimalLight = {
    colorPrimitives: [{ name: 'neutral/0', value: '#ffffff', fromIds: [] }],
    semanticColors: [{ name: 'background/canvas', alias: 'neutral/0' }],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  }
  const synth = deriveDarkMode(minimalLight)
  check('missing dark twin is synthesized into colorPrimitives', synth.colorPrimitives.length > minimalLight.colorPrimitives.length)
  const synthDark = lightnessOfRole(synth, 'background/canvas', true)
  check('synthesized dark canvas is actually dark', synthDark != null && synthDark < 0.3, `L=${synthDark?.toFixed(2)}`)

  // empty / neutral-only systems must not throw and stay reversible-ish
  const emptyDark = deriveDarkMode({ colorPrimitives: [], semanticColors: [], fontFamilies: [], fontWeights: [], fontSizes: [], textTokens: [] })
  check('deriveDarkMode on an empty system is safe', emptyDark.semanticColors.length === 0 && JSON.stringify(emptyDark.modes) === JSON.stringify(['Light', 'Dark']))

  // --- suggested key colors (pre-filled, editable, in Review) ------------------
  const sk = suggestKeyColors(inv)
  check('suggestKeyColors: brand = most-used chromatic', sk.brand === 'c0')
  check('suggestKeyColors: background = light neutral by fill', sk.background === 'c3')
  check('suggestKeyColors: text = dark neutral by text usage', sk.text === 'c2')
  check('suggestKeyColors: empty inventory yields no guesses', (() => { const e = suggestKeyColors({ meta: { pageName: '', nodesScanned: 0, scope: 'page' }, colors: [], type: [] }); return !e.brand && !e.background && !e.text })())

  // --- naming presets: scales --------------------------------------------------
  check('scaleStep tailwind: white neutral → 0', scaleStep(0.995, true, 'tailwind') === '0')
  check('scaleStep tailwind: black neutral → 1000', scaleStep(0.02, true, 'tailwind') === '1000')
  check('scaleStep tailwind: mid → 600', scaleStep(0.5, false, 'tailwind') === '600')
  check('scaleStep numeric: light → 100, dark → 900', scaleStep(0.95, false, 'numeric') === '100' && scaleStep(0.05, false, 'numeric') === '900')
  check('scaleStep radix: light → 1, dark → 12', scaleStep(0.98, false, 'radix') === '1' && scaleStep(0.05, false, 'radix') === '12')
  check('scaleLadder tailwind neutral has 0..1000 ends', (() => { const l = scaleLadder('tailwind', true); return l[0] === '0' && l[l.length - 1] === '1000' })())
  check('scaleLadder numeric is 100..900', JSON.stringify(scaleLadder('numeric', false)) === JSON.stringify(['100', '200', '300', '400', '500', '600', '700', '800', '900']))

  // heuristic honors a non-default preset (numeric scale + slate neutral family)
  const sysNum = buildHeuristicSystem(inv, groups, undefined, { scale: 'numeric', neutralFamily: 'slate' })
  check('preset: neutrals named with the chosen family word', sysNum.colorPrimitives.some((p) => p.name.startsWith('slate/')))
  check('preset: numeric scale drops tailwind-only 0/1000', sysNum.colorPrimitives.every((p) => !/\/(0|1000)\b/.test(p.name)))

  // --- per-token name candidates -----------------------------------------------
  const neutralCands = primitiveNameCandidates('neutral/600', '#6b7280')
  check('primitive candidates: current first', neutralCands[0] === 'neutral/600')
  check('primitive candidates: neutral synonyms offered', neutralCands.includes('slate/600') && neutralCands.includes('gray/600'))
  const blueCands = primitiveNameCandidates('blue/500', '#2563eb')
  check('primitive candidates: keep the step, offer ≥1 alt family', blueCands[0] === 'blue/500' && blueCands.length >= 2 && blueCands.every((n) => /\/500$/.test(n)))
  const roleCands = semanticRoleCandidates('brand/primary', ['CTA Button'])
  check('semantic candidates: current first + synonyms', roleCands[0] === 'brand/primary' && roleCands.includes('action/primary'))
  check('semantic candidates: context error → feedback/danger', semanticRoleCandidates('palette/red-600', ['Error Toast']).includes('feedback/danger'))
  const textCands = textNameCandidates('body/md', [])
  check('text candidates: current first + synonyms', textCands[0] === 'body/md' && textCands.includes('text/md') && textCands.includes('paragraph/md'))

  // dark-mode derivation under a non-tailwind preset stays correct + scale-named
  const synthNum = deriveDarkMode(
    { colorPrimitives: [{ name: 'gray/100', value: '#ffffff', fromIds: [] }], semanticColors: [{ name: 'background/canvas', alias: 'gray/100' }], fontFamilies: [], fontWeights: [], fontSizes: [], textTokens: [] },
    { scale: 'numeric', neutralFamily: 'gray' },
  )
  check('dark-mode synthesizes a gray/* dark primitive under numeric', synthNum.colorPrimitives.some((p) => /^gray\//.test(p.name) && hexToOklch(p.value).l < 0.3))

  // === REVIEW-PASS FIXES (2026-06-08) ===========================================

  // --- overlay: a primitive rename cascades into BOTH alias and darkAlias --------
  {
    const base: DesignSystem = {
      colorPrimitives: [
        { name: 'neutral/0', value: '#ffffff', fromIds: [] },
        { name: 'neutral/1000', value: '#000000', fromIds: [] },
      ],
      semanticColors: [{ name: 'background/canvas', alias: 'neutral/0', darkAlias: 'neutral/1000' }],
      fontFamilies: [],
      fontWeights: [],
      fontSizes: [],
      textTokens: [],
    }
    const renamed = applyRenames(base, { prim: { 'neutral/1000': 'gray/1000' }, sem: {}, text: {} })
    const role = renamed.semanticColors[0]
    check('overlay: primitive rename cascades into darkAlias', role.darkAlias === 'gray/1000')
    check('overlay: light alias still correct after rename', role.alias === 'neutral/0')
    check('overlay: the primitive itself is renamed', renamed.colorPrimitives.some((p) => p.name === 'gray/1000'))
    // a dark repoint followed by renaming the repointed primitive also cascades
    const aliased = applyAliases(base, { light: {}, dark: { 'background/canvas': 'neutral/0' } })
    const r2 = applyRenames(aliased, { prim: { 'neutral/0': 'white' }, sem: {}, text: {} })
    check('overlay: a dark repoint survives a later primitive rename', r2.semanticColors[0].darkAlias === 'white')
    // a single-mode role (no darkAlias) stays undefined — not coerced to a value
    const noDark = applyRenames({ ...base, semanticColors: [{ name: 'x', alias: 'neutral/0' }] }, { prim: { 'neutral/0': 'white' }, sem: {}, text: {} })
    check('overlay: a missing darkAlias stays undefined', noDark.semanticColors[0].darkAlias === undefined)
  }

  // --- parser rejects duplicate axis keys / names --------------------------------
  {
    const dupKey = JSON.stringify({
      colorPrimitives: [{ name: 'blue/500', value: '#2563eb', fromIds: [] }],
      semanticColors: [{ name: 'brand/primary', alias: 'blue/500' }],
      fontFamilies: [{ key: 'sans', value: 'Inter' }],
      fontWeights: [{ key: 'regular', value: 'Regular' }],
      fontSizes: [{ key: 'md', value: 16 }, { key: 'md', value: 18 }],
      textTokens: [{ name: 'body/md', familyKey: 'sans', weightKey: 'regular', sizeKey: 'md' }],
    })
    const r = parseSystem(dupKey)
    check('parser rejects a duplicate fontSizes key', !r.ok && r.errors.some((e) => /Duplicate fontSizes key "md"/.test(e)))
    // Duplicate primitive NAMES are recovered, not rejected — rich palettes bin
    // several distinct shades on one step. First-wins keeps the name (so aliases
    // resolve); distinct clashes are renamed; an exact name+value dup collapses.
    const dupName = JSON.stringify({
      colorPrimitives: [
        { name: 'blue/400', value: '#5b94ff', fromIds: ['c1'] },
        { name: 'blue/400', value: '#4296de', fromIds: ['c2'] },
        { name: 'blue/400', value: '#5b94ff', fromIds: ['c3'] },
      ],
      semanticColors: [{ name: 'brand/primary', alias: 'blue/400' }],
      fontFamilies: [],
      fontWeights: [],
      fontSizes: [],
      textTokens: [],
    })
    const rn = parseSystem(dupName)
    check('parser recovers from duplicate primitive names', rn.ok)
    if (rn.ok) {
      const ns = rn.system.colorPrimitives.map((p) => p.name)
      check('duplicate primitive names are disambiguated', new Set(ns).size === ns.length)
      check('distinct same-name shade is renamed not dropped', rn.system.colorPrimitives.length === 2 && ns.includes('blue/400-2'))
      const first = rn.system.colorPrimitives.find((p) => p.name === 'blue/400')!
      check('exact name+value duplicate collapses (fromIds merged)', first.fromIds.includes('c1') && first.fromIds.includes('c3'))
      check('alias still resolves to the first occurrence', rn.system.semanticColors[0].alias === 'blue/400')
    }
  }

  // --- estimate threads key colors + naming preset (matches the real build) ------
  {
    const naming = { scale: 'numeric' as const, neutralFamily: 'slate' as const }
    const keyc = { brand: inv.colors.find((c) => c.id === 'c0')!.hex }
    const e = estimateResult(inv, [], true, keyc, naming)
    const real = buildHeuristicSystem(inv, [], keyc, naming)
    check('estimate primitives match the built system', e.primitives === real.colorPrimitives.length)
    check('estimate semantic matches (key colors + preset applied)', e.semantic === real.semanticColors.length)
    check('estimate text matches', e.text === real.textTokens.length)
  }

  // --- color-merge suggestions never cross opacity -------------------------------
  {
    const u = (fill: number) => ({ fill, stroke: 0, text: 0 })
    const invOp: Inventory = {
      meta: { pageName: 'Opacity', nodesScanned: 3, scope: 'page' },
      colors: [
        { id: 'b1', hex: '#3b82f6', opacity: 1, usage: u(20), samples: [] },
        { id: 'b2', hex: '#5a93f0', opacity: 1, usage: u(5), samples: [] }, // ΔE ≈5.4 from b1 (in the 2–6 window)
        { id: 'b3', hex: '#5a93f0', opacity: 0.6, usage: u(8), samples: [] }, // same hue at 60% → an -a60 token
      ],
      type: [],
    }
    check('precondition: b1/b2 ΔE is inside the (2,6] suggestion window', (() => { const d = deltaE2000('#3b82f6', '#5a93f0'); return d > 2 && d <= 6 })())
    const sysOp = buildHeuristicSystem(invOp, [])
    check('opacity variant becomes its own -a60 primitive', sysOp.colorPrimitives.some((p) => /-a60$/.test(p.name)))
    const colorSug = (sysOp.suggestedMerges ?? []).filter((m) => m.kind === 'color')
    const isVar = (n: string) => /-a\d+$/.test(n)
    check('an opaque→opaque color suggestion is still produced', colorSug.some((m) => !isVar(m.into) && m.from.every((f) => !isVar(f))))
    check('no color suggestion folds across opacity', colorSug.every((m) => m.from.every((f) => isVar(f) === isVar(m.into))))
  }

  // --- role-merge suggestions stay within a category -----------------------------
  {
    // One near-white used as fill+stroke+text is aliased by THREE categories
    // (background/text/border) — coincidence, not redundancy: must NOT be merged.
    const white: Inventory = {
      meta: { pageName: 'White', nodesScanned: 1, scope: 'page' },
      colors: [{ id: 'w', hex: '#ffffff', opacity: 1, usage: { fill: 30, stroke: 10, text: 12 }, samples: [] }],
      type: [],
    }
    const sysW = buildHeuristicSystem(white, [])
    const aliasW = sysW.semanticColors.filter((s) => s.alias === sysW.semanticColors[0].alias)
    check('precondition: ≥2 roles alias the one near-white', aliasW.length >= 2)
    check('cross-category coincidence is NOT suggested for merge', (sysW.suggestedMerges ?? []).filter((m) => m.kind === 'role').length === 0)
    // A light gray that qualifies for both background/canvas AND background/subtle
    // (same category) SHOULD be a recommended fold.
    const gray: Inventory = {
      meta: { pageName: 'Gray', nodesScanned: 1, scope: 'page' },
      colors: [{ id: 'g', hex: '#e8e8e8', opacity: 1, usage: { fill: 30, stroke: 0, text: 0 }, samples: [] }],
      type: [],
    }
    const roleSug = (buildHeuristicSystem(gray, []).suggestedMerges ?? []).filter((m) => m.kind === 'role')
    check('same-category redundant roles ARE recommended', roleSug.length === 1 && roleSug[0].into.startsWith('background/') && roleSug[0].from.every((n) => n.startsWith('background/')) && roleSug[0].tier === 'recommended')
  }

  // --- brand threshold: auto fallback prefers vivid, agrees with the Review pre-fill
  {
    const u = (fill: number) => ({ fill, stroke: 0, text: 0 })
    const invBrand: Inventory = {
      meta: { pageName: 'Brand', nodesScanned: 2, scope: 'page' },
      colors: [
        { id: 'muted', hex: '#6b8299', opacity: 1, usage: u(40), samples: [] }, // chromatic but muted (c≈0.044), heavily used
        { id: 'vivid', hex: '#2563eb', opacity: 1, usage: u(8), samples: [] }, // vivid (c≈0.21), less used
      ],
      type: [],
    }
    const sysB = buildHeuristicSystem(invBrand, [])
    const brandRole = sysB.semanticColors.find((s) => s.name === 'brand/primary')
    const vividPrim = sysB.colorPrimitives.find((p) => p.fromIds.includes('vivid'))
    check('auto brand prefers the vivid color over a more-used muted tint', !!brandRole && !!vividPrim && brandRole!.alias === vividPrim!.name)
    check('suggestKeyColors brand agrees with the auto brand (both vivid)', suggestKeyColors(invBrand).brand === 'vivid')
  }

  // --- size-merge suggestion respects case/decoration (parity with foldTextTokens) -
  {
    const mk = (extra: object) => JSON.stringify({
      colorPrimitives: [{ name: 'blue/500', value: '#2563eb', fromIds: [] }],
      semanticColors: [{ name: 'brand/primary', alias: 'blue/500' }],
      fontFamilies: [{ key: 'sans', value: 'Inter' }],
      fontWeights: [{ key: 'regular', value: 'Regular' }],
      fontSizes: [{ key: 'sm', value: 14 }, { key: 'md', value: 15 }],
      ...extra,
    })
    const crossCase = mk({
      textTokens: [
        { name: 'label/sm', familyKey: 'sans', weightKey: 'regular', sizeKey: 'sm', textCase: 'UPPER' },
        { name: 'body/md', familyKey: 'sans', weightKey: 'regular', sizeKey: 'md', textCase: 'ORIGINAL' },
      ],
      suggestedMerges: [{ kind: 'size', from: ['label/sm'], into: 'body/md', rationale: 'close', tier: 'optional' }],
    })
    const rc = parseSystem(crossCase)
    check('size merge across textCase is dropped by the parser', rc.ok && (rc.system.suggestedMerges ?? []).every((m) => m.kind !== 'size'))
    const sameCase = mk({
      textTokens: [
        { name: 'body/sm', familyKey: 'sans', weightKey: 'regular', sizeKey: 'sm', textCase: 'ORIGINAL' },
        { name: 'body/md', familyKey: 'sans', weightKey: 'regular', sizeKey: 'md', textCase: 'ORIGINAL' },
      ],
      suggestedMerges: [{ kind: 'size', from: ['body/sm'], into: 'body/md', rationale: 'close', tier: 'optional' }],
    })
    const rs = parseSystem(sameCase)
    check('size merge with matching case/decoration is kept', rs.ok && (rs.system.suggestedMerges ?? []).some((m) => m.kind === 'size'))
  }

  // --- context naming: container names no longer hijack the text role ------------
  check('context "Section" no longer forces a heading', roleFromContext(['Section']) !== 'heading')
  check('context "Banner" no longer forces a display', roleFromContext(['Banner']) !== 'display')
  check('explicit heading words still map to heading', roleFromContext(['Card Title']) === 'heading' && roleFromContext(['Page Header']) === 'heading')
  check('input context still maps to body', roleFromContext(['Input Field']) === 'body')

  // --- gradient stop colors are processed as tokens but never skew brand ---------
  // (extract.collectGradient books gradient stops under the `gradient` usage bucket,
  // which is excluded from colorTotal — so they become primitives + palette roles
  // yet can't win a usage-scored role and re-introduce the old brand-skew bug.)
  {
    const invGrad: Inventory = {
      meta: { pageName: 'Gradients', nodesScanned: 2, scope: 'page' },
      colors: [
        { id: 'solid', hex: '#2563eb', opacity: 1, usage: { fill: 25, stroke: 0, text: 0 }, samples: [] }, // real brand
        { id: 'gstop', hex: '#ec4899', opacity: 1, usage: { fill: 0, stroke: 0, text: 0, gradient: 9 }, samples: [] }, // gradient-only
      ],
      type: [],
    }
    const sysG = buildHeuristicSystem(invGrad, [])
    const gstopPrim = sysG.colorPrimitives.find((p) => p.fromIds.includes('gstop'))
    const solidPrim = sysG.colorPrimitives.find((p) => p.fromIds.includes('solid'))
    check('gradient-only color is still captured as a primitive', !!gstopPrim)
    check('gradient-only color gets a semantic role (reachable, not orphaned)', !!gstopPrim && sysG.semanticColors.some((s) => s.alias === gstopPrim!.name))
    const brand = sysG.semanticColors.find((s) => s.name === 'brand/primary')
    check('brand is the solid color, not the gradient stop (no usage skew)', !!brand && !!solidPrim && brand!.alias === solidPrim!.name)
    check('suggestKeyColors ignores gradient-only colors for brand', suggestKeyColors(invGrad).brand === 'solid')
  }

  // --- font family keys: slugified font name, deduped, stable, never misclassified
  {
    const mkT = (id: string, fam: string, style: string, size: number, usage: number) => ({
      id, fontFamily: fam, fontStyle: style, fontSize: size,
      lineHeight: { unit: 'AUTO' } as const, letterSpacing: { unit: 'PERCENT', value: 0 } as const,
      textCase: 'ORIGINAL', textDecoration: 'NONE', usage, samples: [] as string[],
    })
    const invFonts: Inventory = {
      meta: { pageName: 'Fonts', nodesScanned: 5, scope: 'page' },
      colors: [],
      type: [
        mkT('a', 'SF Pro', 'Regular', 16, 30), // body
        mkT('b', 'SF Pro', 'Bold', 32, 5), // large heading, SAME family → must not become a 2nd key
        mkT('c', 'PoetsenOne', 'Regular', 40, 4),
        mkT('d', 'SF Compact', 'Regular', 14, 8), // must NOT be labeled "mono"
        mkT('e', 'SF Compact Rounded', 'Regular', 12, 6), // must NOT be labeled "serif"
      ],
    }
    const sysF = buildHeuristicSystem(invFonts, [])
    const keys = sysF.fontFamilies.map((f) => f.key)
    const valOf = new Map(sysF.fontFamilies.map((f) => [f.key, f.value]))
    check('font family key is the slugified font name', valOf.get('sf-pro') === 'SF Pro' && valOf.get('sf-compact-rounded') === 'SF Compact Rounded')
    check('a sans font is never mislabeled serif/mono/display', !keys.some((k) => ['serif', 'mono', 'display', 'sans-alt'].includes(k)))
    check('one key per distinct family (4 fonts → 4 keys, SF Pro once)', sysF.fontFamilies.length === 4 && new Set(keys).size === 4 && sysF.fontFamilies.filter((f) => f.value === 'SF Pro').length === 1)
    // STABLE across scan order — the same font yields the same key regardless of order.
    const reversed: Inventory = { ...invFonts, type: [...invFonts.type].reverse() }
    const keyForSFPro = (s: typeof sysF) => s.fontFamilies.find((f) => f.value === 'SF Pro')!.key
    check('family key is stable across scan order (no re-run proliferation)', keyForSFPro(sysF) === 'sf-pro' && keyForSFPro(buildHeuristicSystem(reversed, [])) === 'sf-pro')
    // Cross-family token-name collision disambiguates with a number, never the font name.
    const invCollide: Inventory = {
      meta: { pageName: 'Collide', nodesScanned: 2, scope: 'page' },
      colors: [],
      type: [mkT('x', 'SF Pro', 'Regular', 16, 20), mkT('y', 'SF Compact', 'Regular', 16, 5)],
    }
    const colNames = buildHeuristicSystem(invCollide, []).textTokens.map((t) => t.name)
    check('cross-family token collision uses a numeric suffix, not the font name', colNames.length === 2 && colNames.every((n) => !/sf-pro|sf-compact/.test(n)) && colNames.some((n) => /-2$/.test(n)))
  }

  // parser rejects two keys mapping to the SAME family (the sans+display=SF Pro bloat)
  {
    const dupVal = JSON.stringify({
      colorPrimitives: [],
      semanticColors: [],
      fontFamilies: [{ key: 'sans', value: 'SF Pro' }, { key: 'display', value: 'SF Pro' }],
      fontWeights: [{ key: 'regular', value: 'Regular' }],
      fontSizes: [{ key: 'md', value: 16 }],
      textTokens: [{ name: 'body/md', familyKey: 'sans', weightKey: 'regular', sizeKey: 'md' }],
    })
    const rdv = parseSystem(dupVal)
    check('parser rejects two font keys mapping to the same family', !rdv.ok && rdv.errors.some((e) => /same family under two keys/i.test(e)))
  }

  // === TRANSPARENCY / OPACITY (end-to-end) ======================================

  // hexToRgba / hexAlpha decode the 8-digit value a COLOR variable stores. The
  // padStart in the heuristic means single-digit alpha bytes survive.
  check('hexToRgba decodes 60% alpha', approx(hexToRgba('#06060699').a, 0.6, 0.01))
  check('hexToRgba: 6-digit value is opaque', hexToRgba('#ffffff').a === 1)
  check('hexAlpha: ~2% alpha (byte 05)', approx(hexAlpha('#00000005'), 0.0196, 0.005))
  check('hexAlpha: full alpha byte ff = 1', hexAlpha('#ffffffff') === 1)
  check('hexToRgba keeps the RGB triplet', (() => { const c = hexToRgba('#3b82f699'); return approx(c.r, 0x3b / 255) && approx(c.g, 0x82 / 255) && approx(c.b, 0xf6 / 255) })())

  // nearestColorIndex: opacity gate + ΔE-tie alpha tie-break (the mis-bind bug).
  check('nearest match: never binds across opacity buckets', nearestColorIndex([{ hex: '#ffffff', alpha: 1 }], '#ffffff', 0.5, 2) === -1)
  check('nearest match: binds same hue at matching alpha', nearestColorIndex([{ hex: '#3b82f6', alpha: 0.6 }], '#3b82f6', 0.6, 2) === 0)
  check('nearest match: ΔE tie → closer alpha wins', nearestColorIndex([{ hex: '#3b82f6', alpha: 0.6 }, { hex: '#3b82f6', alpha: 0.63 }], '#3b82f6', 0.61, 2) === 0)
  check('nearest match: respects the ΔE threshold', nearestColorIndex([{ hex: '#ff0000', alpha: 1 }], '#00ff00', 1, 2) === -1)

  // AI prompt MUST carry opacity, or the model can't see (and so drops) transparency.
  {
    const invT: Inventory = {
      meta: { pageName: 'T', nodesScanned: 2, scope: 'page' },
      colors: [
        { id: 'c0', hex: '#060606', opacity: 1, usage: { fill: 5, stroke: 0, text: 0 }, samples: [] },
        { id: 'c1', hex: '#060606', opacity: 0.6, usage: { fill: 3, stroke: 0, text: 0 }, samples: [] },
      ],
      type: [],
    }
    const prompt = buildPrompt(invT, [])
    check('prompt legend declares the opacityPct column', /opacityPct/.test(prompt))
    check('prompt row carries the 100% opacity', /c0 #060606 100 /.test(prompt))
    check('prompt row carries the 60% opacity (AI can now see it)', /c1 #060606 60 /.test(prompt))
  }

  // Heuristic → variable-value round-trip: a 60% color becomes an -a60 primitive
  // whose 8-digit value decodes back to alpha 0.6 (what apply writes to the var).
  {
    const invH: Inventory = {
      meta: { pageName: 'H', nodesScanned: 1, scope: 'page' },
      colors: [{ id: 'c0', hex: '#060606', opacity: 0.6, usage: { fill: 4, stroke: 0, text: 0 }, samples: [] }],
      type: [],
    }
    const prim = buildHeuristicSystem(invH, []).colorPrimitives.find((p) => /-a60$/.test(p.name))
    check('heuristic emits an -a60 primitive for a 60% color', !!prim)
    check('its value is 8-digit and decodes to alpha 0.6', !!prim && /^#[0-9a-f]{8}$/i.test(prim.value) && approx(hexToRgba(prim.value).a, 0.6, 0.01))
  }

  // Dark mode must NOT invert or drop a transparent primitive — a scrim keeps its
  // alpha/hue across themes (modes.isOpaque excludes 8-digit values).
  {
    const themed = deriveDarkMode({
      colorPrimitives: [
        { name: 'neutral/0', value: '#ffffff', fromIds: [] },
        { name: 'neutral/1000-a60', value: '#00000099', fromIds: [] },
      ],
      semanticColors: [
        { name: 'background/canvas', alias: 'neutral/0' },
        { name: 'overlay/scrim', alias: 'neutral/1000-a60' },
      ],
      fontFamilies: [], fontWeights: [], fontSizes: [], textTokens: [],
    })
    const scrim = themed.semanticColors.find((s) => s.name === 'overlay/scrim')!
    check('dark mode keeps the transparent scrim on its alpha primitive', (scrim.darkAlias ?? scrim.alias) === 'neutral/1000-a60')
    check('dark mode did not synthesize a duplicate of the alpha primitive', themed.colorPrimitives.filter((p) => p.value.toLowerCase() === '#00000099').length === 1)
  }

  // --- developer-mode audit (new) ---
  check('audit: a clean heuristic system has no errors', auditSystem(system, inv).every((f) => f.level !== 'error'))
  const dangling: DesignSystem = { ...system, semanticColors: [...system.semanticColors, { name: 'brand/ghost', alias: 'does/not-exist' }] }
  check('audit: flags a dangling semantic alias', auditSystem(dangling).some((f) => f.code === 'dangling-alias'))
  const danglingDark: DesignSystem = { ...system, semanticColors: [{ name: 'background/canvas', alias: system.colorPrimitives[0].name, darkAlias: 'does/not-exist' }] }
  check('audit: flags a dangling dark semantic alias', auditSystem(danglingDark).some((f) => f.code === 'dangling-alias'))
  const darkOnly: DesignSystem = {
    colorPrimitives: [
      { name: 'neutral/0', value: '#ffffff', fromIds: [] },
      { name: 'neutral/1000', value: '#000000', fromIds: [] },
    ],
    semanticColors: [{ name: 'background/canvas', alias: 'neutral/0', darkAlias: 'neutral/1000' }],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
    modes: ['Light', 'Dark'],
  }
  check('audit treats darkAlias as semantic coverage', !auditSystem(darkOnly).some((f) => f.code === 'unaliased-primitive'))
  const badHex: DesignSystem = { ...system, colorPrimitives: system.colorPrimitives.map((p, i) => (i === 0 ? { ...p, value: 'nope' } : p)) }
  check('audit: flags an invalid hex value', auditSystem(badHex).some((f) => f.code === 'bad-hex'))
  const badAxis: DesignSystem = { ...system, textTokens: system.textTokens.map((t, i) => (i === 0 ? { ...t, sizeKey: 'zzz' } : t)) }
  check('audit: flags a missing axis key', auditSystem(badAxis).some((f) => f.code === 'missing-size-key'))
  const orphanInv: Inventory = { ...inv, colors: [...inv.colors, { id: 'cX', hex: '#abcabc', opacity: 1, usage: { fill: 1, stroke: 0, text: 0 }, samples: [], pages: [] }] }
  check('audit: flags uncovered scanned colors', auditSystem(system, orphanInv).some((f) => f.code === 'uncovered-colors'))

  console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
  process.exit(failed === 0 ? 0 : 1)
})()
