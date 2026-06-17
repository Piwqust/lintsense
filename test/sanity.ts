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
  LOCAL_BASE_URLS,
  normalizeLocalBaseUrl,
  openAICompatUrl,
  PROVIDER_CAPABILITIES,
  RELAY_URL,
  wrapWithRelay,
} from '../src/core/ai'
import { buildAiReviewPlan, buildAiReviewPrompt, cacheAiReviewDecisions, parseAiReviewResponse } from '../src/core/aiReview'
import { buildContinuousManagerReport, buildSnapshotInventoryState } from '../src/core/continuous'
import { fetchJsonWithTimeout, generateSystem, keyFor, modelFor, requestFor } from '../src/ui/aiClient'
import { contrastRatio, deltaE2000, hexAlpha, hexToOklch, hexToRgba, nearestColorIndex } from '../src/core/color'
import { buildDeviationInbox, dismissDeviation, resolveDeviation, restoreDeviation } from '../src/core/deviations'
import { clusterAll, clusterColorFamilies, clusterTypeByWeight } from '../src/core/cluster'
import { estimateResult } from '../src/core/estimate'
import {
  buildHeuristicSystem,
  colorRoleFromContext,
  restoreDistinctInventoryValues,
  roleFromContext,
  suggestKeyColors,
} from '../src/core/heuristic'
import { applyMerge, applyMergeSuggestions, dryRunMerge, fingerprintSystem, replayMergeSuggestions, revertMerge } from '../src/core/merge'
import { deriveDarkMode } from '../src/core/modes'
import { buildReconciliationReport, legacyTypographyCleanupCandidates } from '../src/core/library'
import { applyAliases, applyRenames } from '../src/core/overlay'
import { primitiveNameCandidates, scaleLadder, scaleStep, semanticRoleCandidates, textNameCandidates } from '../src/core/naming'
import {
  addPolicyException,
  DEFAULT_TOKEN_POLICY,
  evaluateTokenPolicy,
  fingerprintTokenPolicy,
  removePolicyException,
} from '../src/core/policy'
import { normalizeSystem } from '../src/core/normalize'
import { annotatePages } from '../src/core/pages'
import { buildPrompt, parseSystem } from '../src/core/prompt'
import { reconcileText } from '../src/core/reconcile'
import { groupByHue, groupPrimitives } from '../src/core/ramp'
import { validateSystem, validateTokenName } from '../src/core/validate'
import { toDTCG } from '../src/core/export'
import { auditHealth, auditSystem, HEALTH_FINDING_LEVELS } from '../src/core/audit'
import {
  createSnapshot,
  deleteSnapshot,
  diffSnapshots,
  loadSnapshots,
  parseSnapshotHistory,
  retainNewestSnapshots,
  saveSnapshot,
  SNAPSHOT_RETENTION_CAP,
  SNAPSHOT_SCHEMA_VERSION,
  SNAPSHOT_STORAGE_KEY,
  type SnapshotStorage,
} from '../src/core/snapshot'
import { makeT } from '../src/ui/i18n'
import { runUiModelChecks } from './ui-model'
import { runUi2CurationChecks } from './ui2-curation'
import { estimateDocumentBindingImpact } from '../src/sandbox/apply'
import type { PluginToUI, UIToPlugin } from '../src/shared/messages'
import {
  sanitizePersistedSettings,
  type DesignSystem,
  type DesignSystemSnapshot,
  type Inventory,
  type MergeConflictCode,
  type MergeSuggestion,
  type PluginSettings,
} from '../src/shared/types'

let failed = 0
function check(name: string, cond: boolean, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
  if (!cond) failed++
}

function approx(a: number, b: number, eps = 0.01) {
  return Math.abs(a - b) <= eps
}

runUiModelChecks(check)
runUi2CurationChecks(check)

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
check(
  'OKLCH blue hue in blue range',
  (() => {
    const h = hexToOklch('#2d6cdf').h
    return h > 230 && h < 280
  })(),
)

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
    {
      id: 't0',
      fontFamily: 'Inter',
      fontStyle: 'Bold',
      fontSize: 32,
      lineHeight: { unit: 'AUTO' },
      letterSpacing: { unit: 'PERCENT', value: 0 },
      textCase: 'ORIGINAL',
      textDecoration: 'NONE',
      usage: 3,
      samples: ['H1'],
    },
    {
      id: 't1',
      fontFamily: 'Inter',
      fontStyle: 'Regular',
      fontSize: 16,
      lineHeight: { unit: 'PIXELS', value: 24 },
      letterSpacing: { unit: 'PERCENT', value: 0 },
      textCase: 'ORIGINAL',
      textDecoration: 'NONE',
      usage: 40,
      samples: ['Body'],
    },
    {
      id: 't2',
      fontFamily: 'Inter',
      fontStyle: 'Regular',
      fontSize: 15,
      lineHeight: { unit: 'PIXELS', value: 24 },
      letterSpacing: { unit: 'PERCENT', value: 0 },
      textCase: 'ORIGINAL',
      textDecoration: 'NONE',
      usage: 5,
      samples: ['Body2'],
    },
  ],
}

// --- clustering ---
;(async () => {
  const groups = await clusterAll(inv)
  const colorGroup = groups.find((g) => g.kind === 'color')
  const typeGroup = groups.find((g) => g.kind === 'type')
  check('clusters the two near blues', !!colorGroup && colorGroup.members.includes('c0') && colorGroup.members.includes('c1'))
  check('clusters 16/15px body type', !!typeGroup && typeGroup.members.includes('t1') && typeGroup.members.includes('t2'))
  const colorFamilies = clusterColorFamilies(inv)
  const blueFamily = colorFamilies.find(
    (family) =>
      family.opacityBucket === 100 &&
      family.members.some((member) => member.id === 'c0') &&
      family.members.some((member) => member.id === 'c1'),
  )
  check(
    'color-family analysis preserves and orders every shade',
    !!blueFamily && blueFamily.members.length === 2 && blueFamily.members[0].lightness >= blueFamily.members[1].lightness,
  )
  const alphaAnalysis = clusterColorFamilies({
    ...inv,
    colors: [inv.colors[0], { ...inv.colors[0], id: 'c-alpha', opacity: 0.6 }],
  })
  check(
    'color-family analysis separates opacity buckets',
    alphaAnalysis.some((family) => family.opacityBucket === 100) && alphaAnalysis.some((family) => family.opacityBucket === 60),
  )
  const weightFamilies = clusterTypeByWeight(inv)
  check(
    'type-weight analysis keeps Regular and Bold on separate axes',
    weightFamilies.some((family) => family.fontStyle === 'Regular' && family.members.length === 2) &&
      weightFamilies.some((family) => family.fontStyle === 'Bold' && family.members.length === 1),
  )

  // --- heuristic generator ---
  const system = buildHeuristicSystem(inv, groups)
  check(
    'heuristic base retains distinct near-color values',
    system.colorPrimitives.filter((token) => token.fromIds.includes('c0') || token.fromIds.includes('c1')).length === 2,
  )
  check(
    'heuristic offers near colors as an explicit optional merge',
    (system.suggestedMerges ?? []).some(
      (suggestion) => suggestion.kind === 'color' && suggestion.tier === 'optional' && suggestion.defaultSelected !== true,
    ),
  )
  check(
    'heuristic consolidates neutrals',
    system.colorPrimitives.some((t) => t.name.startsWith('neutral/')),
  )
  check(
    'heuristic maps white to neutral/0',
    system.colorPrimitives.some((t) => t.name === 'neutral/0'),
  )
  check(
    'heuristic emits a brand/primary semantic',
    system.semanticColors.some((s) => s.name === 'brand/primary'),
  )
  check(
    'heuristic keys a font family by its slugified name (not a fake role)',
    system.fontFamilies.length >= 1 && system.fontFamilies[0].key === 'inter',
  )
  check(
    'heuristic text tokens use role/size names',
    system.textTokens.every((t) => /^(display|heading|title|body|label|caption)\//.test(t.name)),
  )
  check(
    'heuristic text tokens carry resolved literals',
    system.textTokens.every((t) => !!t.fontFamily && t.fontSize > 0),
  )
  check(
    'text token name has no raw font-family words',
    system.textTokens.every((t) => !/inter|sf-?pro|roboto|arial|helvetica|poetsen/i.test(t.name)),
  )

  // --- font safety: merges/collapse must never combine different fonts ---
  const inv2: Inventory = {
    meta: { pageName: 'Fonts', nodesScanned: 2, scope: 'page' },
    colors: [],
    type: [
      {
        id: 'a',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 10,
        samples: [],
      },
      {
        id: 'b',
        fontFamily: 'Roboto',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 5,
        samples: [],
      },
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
      {
        id: 'r',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: lh,
        letterSpacing: ls,
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 30,
        samples: [],
      },
      {
        id: 'b',
        fontFamily: 'Inter',
        fontStyle: 'Bold',
        fontSize: 16,
        lineHeight: lh,
        letterSpacing: ls,
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 8,
        samples: [],
      },
      {
        id: 'i',
        fontFamily: 'Inter',
        fontStyle: 'Italic',
        fontSize: 16,
        lineHeight: lh,
        letterSpacing: ls,
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 4,
        samples: [],
      },
    ],
  }
  const g3 = await clusterAll(inv3)
  check('merge never unions different weights', !g3.some((g) => g.kind === 'type'))
  const sys3 = buildHeuristicSystem(inv3, g3)
  check('one token per distinct weight/italic', sys3.textTokens.length === 3)
  check(
    'weight + italic surface as name modifiers',
    sys3.textTokens.some((t) => /-bold$/.test(t.name)) && sys3.textTokens.some((t) => /italic/.test(t.name)),
  )
  check(
    'regular upright stays unmodified',
    sys3.textTokens.some((t) => !/-(bold|italic|medium|semibold|black)/.test(t.name)),
  )

  // case + decoration: underline/strikethrough and case variants must stay distinct
  const invDec: Inventory = {
    meta: { pageName: 'Decoration', nodesScanned: 3, scope: 'page' },
    colors: [],
    type: [
      {
        id: 'p',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: lh,
        letterSpacing: ls,
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 20,
        samples: [],
      },
      {
        id: 'u',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: lh,
        letterSpacing: ls,
        textCase: 'ORIGINAL',
        textDecoration: 'UNDERLINE',
        usage: 6,
        samples: [],
      },
      {
        id: 'c',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: lh,
        letterSpacing: ls,
        textCase: 'UPPER',
        textDecoration: 'NONE',
        usage: 4,
        samples: [],
      },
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
      {
        id: 'p',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 24 },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 30,
        samples: [],
      },
      {
        id: 'q',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 20 },
        letterSpacing: { unit: 'PERCENT', value: 2 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 5,
        samples: [],
      },
    ],
  }
  const gLead = await clusterAll(invLeading)
  check('no merge card for a pure leading/tracking difference', !gLead.some((g) => g.kind === 'type'))
  const sysLead = buildHeuristicSystem(invLeading, gLead)
  check('leading-only variants remain distinct in the immutable base', sysLead.textTokens.length === 2)
  check(
    'leading-only variants preserve both source values',
    sysLead.textTokens.some((token) => token.lineHeight.unit === 'PIXELS' && (token.lineHeight as { value: number }).value === 24) &&
      sysLead.textTokens.some((token) => token.lineHeight.unit === 'PIXELS' && (token.lineHeight as { value: number }).value === 20),
  )

  // Near sizes with materially different leading stay separate.
  const invNear: Inventory = {
    meta: { pageName: 'Near', nodesScanned: 2, scope: 'page' },
    colors: [],
    type: [
      {
        id: 'a',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 24 },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 40,
        samples: [],
      },
      {
        id: 'b',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 17,
        lineHeight: { unit: 'PIXELS', value: 20 },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 4,
        samples: [],
      },
    ],
  }
  const gNear = await clusterAll(invNear)
  check('near sizes with materially different leading stay separate', !gNear.some((g) => g.kind === 'type'))
  const nearBase = buildHeuristicSystem(invNear, gNear)
  check('near sizes remain distinct in the immutable base', nearBase.textTokens.length === 2)
  check(
    'unsafe near sizes do not receive a merge suggestion',
    !(nearBase.suggestedMerges ?? []).some((suggestion) => suggestion.kind === 'size'),
  )

  const invCompatible: Inventory = {
    ...invNear,
    type: [
      { ...invNear.type[0], id: 'c14', fontSize: 14, lineHeight: { unit: 'PIXELS', value: 20 }, usage: 8, contexts: ['Button'] },
      { ...invNear.type[0], id: 'c16', fontSize: 16, lineHeight: { unit: 'PIXELS', value: 22 }, usage: 30, contexts: ['Button'] },
      { ...invNear.type[0], id: 'c18', fontSize: 18, lineHeight: { unit: 'PIXELS', value: 24 }, usage: 4, contexts: ['Button'] },
    ],
  }
  const compatibleGroups = await clusterAll(invCompatible)
  const compatibleTypeGroups = compatibleGroups.filter((group) => group.kind === 'type')
  check(
    'compatible 1-2px typography receives a bounded merge group',
    compatibleTypeGroups.some((group) => group.members.includes('c14') && group.members.includes('c16') && !group.members.includes('c18')),
  )
  check(
    '14/16/18 cannot become one transitive typography cluster',
    !compatibleTypeGroups.some((group) => ['c14', 'c16', 'c18'].every((id) => group.members.includes(id))),
  )
  const compatibleBase = buildHeuristicSystem(invCompatible, compatibleGroups)
  const nearSizeSuggestion = (compatibleBase.suggestedMerges ?? []).find(
    (suggestion) =>
      suggestion.kind === 'size' &&
      suggestion.from.some((name) => compatibleBase.textTokens.find((token) => token.name === name)?.fromIds.includes('c14')),
  )
  check(
    'safe near-size typography is recommended and selected by default',
    nearSizeSuggestion?.tier === 'recommended' && nearSizeSuggestion.defaultSelected === true,
  )
  const nearSizeApplied = nearSizeSuggestion ? replayMergeSuggestions(compatibleBase, new Set([nearSizeSuggestion.id])) : null
  check(
    'recommended near-size Apply folds only the compatible cluster',
    !!nearSizeApplied && nearSizeApplied.appliedSuggestionIds.length === 1 && nearSizeApplied.system.textTokens.length === 2,
  )
  check(
    'near-size Undo replays the immutable base',
    fingerprintSystem(replayMergeSuggestions(compatibleBase, new Set()).system) === fingerprintSystem(compatibleBase),
  )

  const exactInventory: Inventory = {
    meta: { pageName: 'Exact', nodesScanned: 4, scope: 'page' },
    colors: [
      { id: 'ec0', hex: '#2563eb', opacity: 1, usage: { fill: 2, stroke: 0, text: 0 }, samples: [] },
      { id: 'ec1', hex: '#2563eb', opacity: 1, usage: { fill: 1, stroke: 0, text: 0 }, samples: [] },
    ],
    type: [
      {
        id: 'et0',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 24 },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 2,
        samples: [],
      },
      {
        id: 'et1',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 24 },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 1,
        samples: [],
      },
    ],
  }
  const exactSystem = buildHeuristicSystem(exactInventory, await clusterAll(exactInventory))
  check(
    'truly identical inventory rows may consolidate safely',
    exactSystem.colorPrimitives.length === 1 &&
      exactSystem.colorPrimitives[0].fromIds.length === 2 &&
      exactSystem.textTokens.length === 1 &&
      exactSystem.textTokens[0].fromIds.length === 2,
  )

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
  check(
    'collision names stay on the scale (no "-2" suffix)',
    sysC.colorPrimitives.every((p) => /^[a-z]+\/\d+$/.test(p.name)),
  )
  check('collision names are unique', new Set(sysC.colorPrimitives.map((p) => p.name)).size === 2)

  // --- AI parser ---
  const aiReply =
    '```json\n{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf","fromIds":["c0","c1"]}],"semanticColors":[{"name":"brand/primary","alias":"blue/500"}],"fontFamilies":[{"key":"sans","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","fromIds":["t1"],"familyKey":"sans","weightKey":"regular","sizeKey":"md","lineHeight":{"unit":"PIXELS","value":24},"letterSpacing":{"unit":"PERCENT","value":0}}]}\n```'
  const parsed = parseSystem(aiReply)
  check('parses fenced AI JSON', parsed.ok)
  check(
    'parser resolves text literals from axes',
    parsed.ok && parsed.system.textTokens[0].fontFamily === 'Inter' && parsed.system.textTokens[0].fontSize === 16,
  )
  const badAlias = parseSystem(
    '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf"}],"semanticColors":[{"name":"x","alias":"red/500"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}',
  )
  check('rejects alias to undefined primitive', !badAlias.ok)
  const badKey = parseSystem(
    '{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[{"name":"body/md","familyKey":"sans","weightKey":"regular","sizeKey":"md"}]}',
  )
  check('rejects text token with undefined axis keys', !badKey.ok)
  // parser-hardening: missing/invalid names + DTCG-unsafe keys must be rejected
  const noSemName = parseSystem(
    '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf"}],"semanticColors":[{"alias":"blue/500"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}',
  )
  check('rejects semantic color with no name', !noSemName.ok)
  const noAlias = parseSystem(
    '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf"}],"semanticColors":[{"name":"brand/primary"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}',
  )
  check('rejects semantic color with no alias', !noAlias.ok)
  const badName = parseSystem(
    '{"colorPrimitives":[{"name":"My Color","value":"#2d6cdf"}],"semanticColors":[],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}',
  )
  check('rejects primitive name with spaces/uppercase', !badName.ok)
  const badFontKey = parseSystem(
    '{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[{"key":"Sans Serif","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","familyKey":"Sans Serif","weightKey":"regular","sizeKey":"md"}]}',
  )
  check('rejects DTCG-unsafe font key', !badFontKey.ok)
  const missingFonts = parseSystem(
    '{"colorPrimitives":[],"semanticColors":[],"textTokens":[{"name":"body/md","familyKey":"sans","weightKey":"regular","sizeKey":"md"}]}',
  )
  check('rejects text tokens with no font arrays', !missingFonts.ok)

  // --- DTCG export ---
  const dtcg = toDTCG(system)
  const dtcgObj = JSON.parse(dtcg)
  check('DTCG has primitive + semantic groups', !!dtcgObj.primitive && !!dtcgObj.semantic)
  check('DTCG semantic colors use aliases', JSON.stringify(dtcgObj.semantic).includes('{primitive.color.'))
  check('DTCG does not publish typography axis primitives', dtcgObj.primitive.font === undefined)
  const exportedTypography = JSON.stringify(dtcgObj.semantic)
  const firstExportedText = system.textTokens[0]
  check(
    'DTCG typography uses literal style values',
    !!firstExportedText &&
      exportedTypography.includes(`"fontFamily":"${firstExportedText.fontFamily}"`) &&
      exportedTypography.includes(`"fontWeight":"${firstExportedText.fontStyle}"`) &&
      exportedTypography.includes(`"fontSize":"${firstExportedText.fontSize}px"`) &&
      !exportedTypography.includes('{primitive.font.'),
  )
  // prefix collision (a name is a path-prefix of another) must not drop a token
  const collide = JSON.stringify(
    JSON.parse(
      toDTCG({
        colorPrimitives: [
          { name: 'blue', value: '#0000ff', fromIds: [] },
          { name: 'blue/500', value: '#2d6cdf', fromIds: [] },
        ],
        semanticColors: [],
        fontFamilies: [],
        fontWeights: [],
        fontSizes: [],
        textTokens: [],
      }),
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
  check(
    'normalize gives every primitive a semantic alias',
    needsCleanup.colorPrimitives.every((p) => cleanupAliases.has(p.name)),
  )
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
  check(
    'groupByHue sorts a ramp light→dark',
    (() => {
      const n = hue.find((g) => g.family === 'neutral')!
      return n.members.every((m, i) => i === 0 || m.step >= n.members[i - 1].step)
    })(),
  )
  const pg = groupPrimitives(system.colorPrimitives)
  check(
    'groupPrimitives groups by family prefix',
    pg.every((g) => g.items.every((p) => p.name.startsWith(g.family))),
  )
  check(
    'groupPrimitives sorts steps ascending',
    pg.every((g) =>
      g.items.every((p, i) => {
        if (i === 0) return true
        const s = (x: string) => Number((x.match(/\/(\d+)/) ?? [])[1] ?? 0)
        return s(p.name) >= s(g.items[i - 1].name)
      }),
    ),
  )

  // --- name validation (new) ---
  check('valid token name passes', validateTokenName('body/md-semibold') === null)
  check('empty name flagged', validateTokenName('   ') === 'empty')
  check('spaces flagged', validateTokenName('brand primary') === 'spaces')
  check('uppercase/bad chars flagged', validateTokenName('Brand_Primary') === 'chars')
  check('clean system has no issues', validateSystem(system).length === 0)
  const dupSystem = { ...system, colorPrimitives: system.colorPrimitives.map((p, i) => (i < 2 ? { ...p, name: 'dup/1' } : p)) }
  check(
    'duplicate primitive names flagged',
    validateSystem(dupSystem).some((x) => x.kind === 'duplicate'),
  )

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
      {
        id: 'tp0',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 10,
        samples: [],
        pages: ['Checkout'],
      },
    ],
  }
  const gP = await clusterAll(invPages)
  const sysP = annotatePages(buildHeuristicSystem(invPages, gP), invPages)
  const whitePrim = sysP.colorPrimitives.find((p) => p.value === '#ffffff')
  check('shared color tagged with both pages', !!whitePrim && whitePrim.pages!.includes('Home') && whitePrim.pages!.includes('Checkout'))
  const bluePrim = sysP.colorPrimitives.find((p) => p.value === '#2d6cdf')
  check('page-specific color tagged with its page only', !!bluePrim && bluePrim.pages!.length === 1 && bluePrim.pages![0] === 'Home')
  check(
    'text token carries its page',
    sysP.textTokens.some((t) => (t.pages ?? []).includes('Checkout')),
  )

  // --- reconcileText: AI omits line-height/letter-spacing; the plugin must
  // restore them from the token's source nodes (else the AI path loses them) ---
  const aiNoDetails = parseSystem(
    '{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[{"key":"sans","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","fromIds":["t1"],"familyKey":"sans","weightKey":"regular","sizeKey":"md"}]}',
  )
  check('AI reply without lh/ls defaults to AUTO', aiNoDetails.ok && aiNoDetails.system.textTokens[0].lineHeight.unit === 'AUTO')
  if (aiNoDetails.ok) {
    const recon = reconcileText(aiNoDetails.system, inv)
    const tok = recon.textTokens[0]
    check(
      'reconcile restores line-height from source node',
      tok.lineHeight.unit === 'PIXELS' && (tok.lineHeight as { value: number }).value === 24,
    )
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

  const defensiveAiBase: DesignSystem = {
    colorPrimitives: [{ name: 'mixed/color', value: '#2d6cdf', fromIds: ['c0', 'c2'] }],
    semanticColors: [{ name: 'palette/mixed', alias: 'mixed/color' }],
    fontFamilies: [{ key: 'inter', value: 'Inter' }],
    fontWeights: [{ key: 'regular', value: 'Regular' }],
    fontSizes: [{ key: 'md', value: 16 }],
    textTokens: [
      {
        name: 'body/md',
        fromIds: ['t1', 't2'],
        familyKey: 'inter',
        weightKey: 'regular',
        sizeKey: 'md',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
      },
    ],
  }
  const restoredAiBase = restoreDistinctInventoryValues(defensiveAiBase, inv)
  check(
    'post-parse guard restores distinct AI-folded inventory values',
    restoredAiBase.colorPrimitives.length === 2 &&
      restoredAiBase.textTokens.length === 2 &&
      restoredAiBase.colorPrimitives.every((primitive) => primitive.fromIds.length === 1) &&
      restoredAiBase.textTokens.every((token) => token.fromIds.length === 1),
  )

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

    const r = applyMergeSuggestions(base, new Set(['s2'])) // role targets differ
    check('role fold with different targets is blocked', r.semanticColors.length === 2)

    const none = applyMergeSuggestions(base, new Set())
    check(
      'empty accepted set == base (reversible)',
      none.colorPrimitives.length === 2 && none.textTokens.length === 2 && none.semanticColors.length === 2,
    )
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
    fontSizes: [
      { key: 'sm', value: 15 },
      { key: 'md', value: 16 },
    ],
    textTokens: [
      {
        name: 'body/md',
        fromIds: ['t1'],
        familyKey: 'sans',
        weightKey: 'regular',
        sizeKey: 'md',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' as const },
        letterSpacing: { unit: 'PERCENT' as const, value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
      },
      {
        name: 'body/sm-underline',
        fromIds: ['t2'],
        familyKey: 'sans',
        weightKey: 'regular',
        sizeKey: 'sm',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 15,
        lineHeight: { unit: 'AUTO' as const },
        letterSpacing: { unit: 'PERCENT' as const, value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'UNDERLINE',
      },
    ],
    suggestedMerges: [
      { id: 's0', kind: 'size' as const, from: ['body/sm-underline'], into: 'body/md', rationale: 'x', tier: 'optional' as const },
    ],
  }
  const decMerged = applyMergeSuggestions(decMergeBase, new Set(['s0']))
  check('foldTextTokens refuses cross-decoration fold', decMerged.textTokens.length === 2)

  // --- reversible merge intelligence ------------------------------------------
  const mergeBase: DesignSystem = {
    colorPrimitives: [
      { name: 'blue/500', value: '#2563eb', fromIds: ['c-blue-500'] },
      { name: 'blue/600', value: '#1d4ed8', fromIds: ['c-blue-600'] },
      { name: 'overlay/scrim', value: '#00000099', fromIds: ['c-scrim'] },
    ],
    semanticColors: [
      { name: 'brand/primary', alias: 'blue/500', darkAlias: 'blue/600' },
      { name: 'brand/duplicate', alias: 'blue/500', darkAlias: 'blue/600' },
      { name: 'brand/mismatch', alias: 'blue/500', darkAlias: 'overlay/scrim' },
    ],
    fontFamilies: [
      { key: 'sans', value: 'Inter' },
      { key: 'display', value: 'Poppins' },
    ],
    fontWeights: [
      { key: 'regular', value: 'Regular' },
      { key: 'bold', value: 'Bold' },
    ],
    fontSizes: [
      { key: 'sm', value: 15 },
      { key: 'md', value: 16 },
      { key: 'lg', value: 32 },
    ],
    lineHeights: [
      { key: 'tight', value: 20 },
      { key: 'roomy', value: 24 },
    ],
    letterSpacings: [
      { key: 'normal', value: 0 },
      { key: 'wide', value: 1 },
    ],
    textTokens: [
      {
        name: 'body/sm',
        fromIds: ['t-sm'],
        familyKey: 'sans',
        weightKey: 'regular',
        sizeKey: 'sm',
        lineHeightKey: 'tight',
        letterSpacingKey: 'normal',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 15,
        lineHeight: { unit: 'PIXELS', value: 20 },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
      },
      {
        name: 'body/md',
        fromIds: ['t-md'],
        familyKey: 'sans',
        weightKey: 'regular',
        sizeKey: 'md',
        lineHeightKey: 'roomy',
        letterSpacingKey: 'wide',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 24 },
        letterSpacing: { unit: 'PERCENT', value: 1 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
      },
      {
        name: 'display/lg',
        fromIds: ['t-display'],
        familyKey: 'display',
        weightKey: 'bold',
        sizeKey: 'lg',
        fontFamily: 'Poppins',
        fontStyle: 'Bold',
        fontSize: 32,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
      },
    ],
    modes: ['Light', 'Dark'],
    suggestedMerges: [
      {
        id: 'm-color',
        kind: 'color',
        from: ['blue/600'],
        into: 'blue/500',
        rationale: 'Both blues serve the same brand purpose.',
        tier: 'optional',
      },
      {
        id: 'm-size',
        kind: 'size',
        from: ['body/sm'],
        into: 'body/md',
        rationale: 'Both body sizes serve the same reading role.',
        tier: 'optional',
      },
      {
        id: 'm-role',
        kind: 'role',
        from: ['brand/duplicate'],
        into: 'brand/primary',
        rationale: 'Both roles resolve identically in every mode.',
        tier: 'recommended',
        defaultSelected: true,
      },
    ],
  }
  const mergeBaseFingerprint = fingerprintSystem(mergeBase)
  const colorSuggestion = mergeBase.suggestedMerges![0]
  const colorDryRun = dryRunMerge(mergeBase, colorSuggestion)
  check(
    'color dry-run reports exact structural impact',
    colorDryRun.canApply &&
      colorDryRun.wouldFold.join(',') === 'blue/600' &&
      colorDryRun.sourceIdsMoved.join(',') === 'c-blue-600' &&
      colorDryRun.after.colorPrimitives === colorDryRun.before.colorPrimitives - 1 &&
      colorDryRun.aliasesRepointed.filter((change) => change.mode === 'dark').length === 2,
  )
  check('dry-run does not mutate the base or suggestion', fingerprintSystem(mergeBase) === mergeBaseFingerprint)

  const sizeSuggestion = mergeBase.suggestedMerges![1]
  const sizeDryRun = dryRunMerge(mergeBase, sizeSuggestion)
  check(
    'size dry-run reports moved IDs and every orphaned axis',
    sizeDryRun.canApply &&
      sizeDryRun.sourceIdsMoved.join(',') === 't-sm' &&
      ['fontSizes:sm', 'lineHeights:tight', 'letterSpacings:normal'].every((key) =>
        sizeDryRun.removedAxisKeys.some((axis) => `${axis.axis}:${axis.key}` === key),
      ),
  )

  const roleDryRun = dryRunMerge(mergeBase, mergeBase.suggestedMerges![2])
  check('exact redundant role is safe and preselected', roleDryRun.canApply && mergeBase.suggestedMerges![2].defaultSelected === true)

  const conflictCodes = (dryRun: ReturnType<typeof dryRunMerge>) => new Set(dryRun.conflicts.map((conflict) => conflict.code))
  const expectConflict = (code: MergeConflictCode, suggestion: MergeSuggestion, base = mergeBase) =>
    conflictCodes(dryRunMerge(base, suggestion)).has(code)

  check(
    'dry-run detects dest-missing',
    expectConflict('dest-missing', {
      id: 'missing-dest',
      kind: 'color',
      from: ['blue/600'],
      into: 'missing',
      rationale: 'Fixture.',
      tier: 'optional',
    }),
  )
  check(
    'dry-run detects source-missing',
    expectConflict('source-missing', {
      id: 'missing-source',
      kind: 'color',
      from: ['missing'],
      into: 'blue/500',
      rationale: 'Fixture.',
      tier: 'optional',
    }),
  )
  check(
    'dry-run detects opacity-mismatch',
    expectConflict('opacity-mismatch', {
      id: 'alpha',
      kind: 'color',
      from: ['overlay/scrim'],
      into: 'blue/500',
      rationale: 'Fixture.',
      tier: 'optional',
    }),
  )
  check(
    'dry-run detects font/weight/italic/case/decoration mismatch',
    expectConflict('font-mismatch', {
      id: 'font',
      kind: 'size',
      from: ['display/lg'],
      into: 'body/md',
      rationale: 'Fixture.',
      tier: 'optional',
    }),
  )
  check(
    'dry-run detects Light/Dark mode mismatch',
    expectConflict('mode-mismatch', {
      id: 'mode',
      kind: 'role',
      from: ['brand/mismatch'],
      into: 'brand/primary',
      rationale: 'Fixture.',
      tier: 'optional',
    }),
  )
  const cycleBase: DesignSystem = {
    ...mergeBase,
    colorPrimitives: [
      { ...mergeBase.colorPrimitives[0], alias: 'blue/600' },
      { ...mergeBase.colorPrimitives[1], alias: 'blue/500' },
      mergeBase.colorPrimitives[2],
    ],
  } as DesignSystem
  check('dry-run detects defensive primitive alias cycles', expectConflict('alias-cycle', mergeBase.suggestedMerges![0], cycleBase))
  const semanticNameAliasBase: DesignSystem = {
    ...mergeBase,
    semanticColors: [
      { name: 'cycle/a', alias: 'cycle/b' },
      { name: 'cycle/b', alias: 'cycle/a' },
    ],
  }
  check(
    'semantic names are not interpreted as alias graph edges',
    !expectConflict(
      'alias-cycle',
      {
        id: 'semantic-names',
        kind: 'role',
        from: ['cycle/b'],
        into: 'cycle/a',
        rationale: 'Fixture.',
        tier: 'optional',
      },
      semanticNameAliasBase,
    ),
  )
  const duplicateBase: DesignSystem = {
    ...mergeBase,
    colorPrimitives: [...mergeBase.colorPrimitives, { ...mergeBase.colorPrimitives[0], fromIds: ['duplicate'] }],
  }
  check(
    'pre-existing unrelated duplicates do not block a merge',
    !expectConflict('duplicate-after-merge', mergeBase.suggestedMerges![2], duplicateBase),
  )
  check(
    'dry-run blocks an ambiguous duplicated merge destination',
    expectConflict('duplicate-after-merge', mergeBase.suggestedMerges![0], duplicateBase),
  )

  const blocked = applyMerge(mergeBase, {
    id: 'blocked',
    kind: 'color',
    from: ['overlay/scrim'],
    into: 'blue/500',
    rationale: 'Fixture.',
    tier: 'optional',
  })
  check(
    'blocked apply returns an unchanged immutable system',
    blocked.journal === null && fingerprintSystem(blocked.system) === mergeBaseFingerprint,
  )

  const appliedColor = applyMerge(mergeBase, colorSuggestion)
  check(
    'apply records fingerprints, removed values, survivor state, and alias changes',
    !!appliedColor.journal &&
      appliedColor.journal.beforeFingerprint === mergeBaseFingerprint &&
      appliedColor.journal.afterFingerprint === fingerprintSystem(appliedColor.system) &&
      appliedColor.journal.removedValues.length === 1 &&
      appliedColor.journal.survivorState.before !== undefined &&
      appliedColor.journal.aliasChanges.length === colorDryRun.aliasesRepointed.length,
  )
  const revertedColor = appliedColor.journal ? revertMerge(appliedColor.system, appliedColor.journal) : null
  check(
    'journal revert restores the exact original system',
    !!revertedColor && revertedColor.ok && fingerprintSystem(revertedColor.system) === mergeBaseFingerprint,
  )
  const staleSystem = { ...appliedColor.system, modes: ['Light', 'Dark', 'Contrast'] }
  const staleRevert = appliedColor.journal ? revertMerge(staleSystem, appliedColor.journal) : null
  check(
    'stale journal is rejected without mutation',
    !!staleRevert &&
      staleRevert.ok === false &&
      staleRevert.reason === 'stale-journal' &&
      fingerprintSystem(staleRevert.system) === fingerprintSystem(staleSystem),
  )

  const allReplay = replayMergeSuggestions(mergeBase, new Set(['m-color', 'm-size', 'm-role']))
  check('three active suggestions produce three journal entries', allReplay.journal.length === 3)
  const nonLifoReplay = replayMergeSuggestions(mergeBase, new Set(['m-color', 'm-role']))
  const colorThenRole = applyMerge(applyMerge(mergeBase, mergeBase.suggestedMerges![0]).system, mergeBase.suggestedMerges![2]).system
  check(
    'non-LIFO Undo equals deterministic replay of remaining active suggestions',
    fingerprintSystem(nonLifoReplay.system) === fingerprintSystem(colorThenRole) &&
      nonLifoReplay.system.textTokens.length === mergeBase.textTokens.length,
  )
  const emptyReplay = replayMergeSuggestions(mergeBase, new Set())
  check('Undo all restores the immutable base exactly', fingerprintSystem(emptyReplay.system) === mergeBaseFingerprint)

  const impactBase: DesignSystem = {
    ...mergeBase,
    colorPrimitives: mergeBase.colorPrimitives.map((primitive) =>
      primitive.name === 'blue/600' ? { ...primitive, value: '#2564eb' } : { ...primitive },
    ),
    semanticColors: [
      { name: 'brand/primary', alias: 'blue/500' },
      { name: 'brand/secondary', alias: 'blue/600' },
    ],
  }
  const impactAfterColor = applyMerge(impactBase, impactBase.suggestedMerges![0]).system
  const impactAfterBoth = applyMerge(impactAfterColor, impactBase.suggestedMerges![1]).system
  const impactFingerprint = fingerprintSystem(impactBase)
  const documentImpact = estimateDocumentBindingImpact(
    impactBase,
    impactAfterBoth,
    {
      paints: [{ hex: '#2564eb', alpha: 1 }],
      styles: [{ id: 'style-1', paints: [{ hex: '#2564eb', alpha: 1 }] }],
      text: [{ fontFamily: 'Inter', fontStyle: 'Regular', fontSize: 15 }],
    },
    3,
  )
  check(
    'per-suggestion document impact reports concrete before/after binding totals',
    documentImpact.before.rebindColors === 1 &&
      documentImpact.after.rebindColors === 1 &&
      documentImpact.before.rebindText === 1 &&
      documentImpact.after.rebindText === 1 &&
      documentImpact.before.styles === 1 &&
      documentImpact.after.styles === 1,
  )
  check(
    'per-suggestion document impact counts changed binding targets',
    documentImpact.changed.rebindColors === 1 && documentImpact.changed.rebindText === 1 && documentImpact.changed.styles === 1,
  )
  check('document-impact estimation does not mutate either system', fingerprintSystem(impactBase) === impactFingerprint)

  const repointedRoles = applyAliases(mergeBase, {
    light: {},
    dark: { 'brand/duplicate': 'overlay/scrim' },
  })
  check(
    'role dry-run uses current Dark alias overrides',
    dryRunMerge(repointedRoles, mergeBase.suggestedMerges![2]).conflicts.some((conflict) => conflict.code === 'mode-mismatch'),
  )

  const colorOverrideBase = applyAliases(mergeBase, {
    light: { 'brand/primary': 'blue/600' },
    dark: { 'brand/duplicate': 'blue/600' },
  })
  const overriddenFingerprint = fingerprintSystem(colorOverrideBase)
  const colorOverrideApplied = applyMerge(colorOverrideBase, colorSuggestion)
  check(
    'color Apply deterministically remaps current alias overrides',
    colorOverrideApplied.journal !== null &&
      colorOverrideApplied.system.semanticColors.every((role) => role.alias !== 'blue/600' && role.darkAlias !== 'blue/600'),
  )
  const colorOverrideUndone = colorOverrideApplied.journal ? revertMerge(colorOverrideApplied.system, colorOverrideApplied.journal) : null
  check(
    'color Undo restores alias curation exactly',
    !!colorOverrideUndone && colorOverrideUndone.ok && fingerprintSystem(colorOverrideUndone.system) === overriddenFingerprint,
  )

  const renamedMergeBase = applyRenames(mergeBase, {
    prim: { 'blue/500': 'brand/500', 'blue/600': 'brand/600' },
    sem: {},
    text: {},
  })
  renamedMergeBase.suggestedMerges = [
    {
      ...colorSuggestion,
      from: ['brand/600'],
      into: 'brand/500',
    },
  ]
  const renamedReplay = replayMergeSuggestions(renamedMergeBase, new Set(['m-color']))
  check(
    'replay applies suggestions against current renamed token names',
    renamedReplay.appliedSuggestionIds.join(',') === 'm-color' &&
      renamedReplay.system.colorPrimitives.some((primitive) => primitive.name === 'brand/500') &&
      !renamedReplay.system.colorPrimitives.some((primitive) => primitive.name === 'brand/600'),
  )

  const overlappingBase: DesignSystem = {
    ...mergeBase,
    suggestedMerges: [
      colorSuggestion,
      {
        id: 'm-overlap',
        kind: 'color',
        from: ['blue/500'],
        into: 'blue/600',
        rationale: 'Depends on the color removed by the first suggestion.',
        tier: 'optional',
      },
    ],
  }
  const overlappingReplay = replayMergeSuggestions(overlappingBase, new Set(['m-color', 'm-overlap']))
  check(
    'stable replay exposes only suggestions that actually applied',
    overlappingReplay.appliedSuggestionIds.join(',') === 'm-color' &&
      overlappingReplay.journal.map((entry) => entry.suggestionId).join(',') === 'm-color',
  )
  check(
    'overlapping skipped suggestion exposes its blocking dry-run',
    overlappingReplay.dryRuns['m-overlap']?.canApply === false &&
      overlappingReplay.dryRuns['m-overlap'].conflicts.some(
        (conflict) => conflict.code === 'dest-missing' || conflict.code === 'source-missing',
      ),
  )

  const conservativeParsed = parseSystem(
    '{"colorPrimitives":[{"name":"blue/500","value":"#2563eb","fromIds":[]},{"name":"blue/600","value":"#1d4ed8","fromIds":[]}],"semanticColors":[{"name":"surface/raised","alias":"blue/500"},{"name":"surface/elevated","alias":"blue/500"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[],"suggestedMerges":[{"kind":"color","from":["blue/600"],"into":"blue/500","rationale":"","tier":"recommended"},{"kind":"role","from":["surface/elevated"],"into":"surface/raised","rationale":"","tier":"recommended"}]}',
  )
  check(
    'parser supplies non-empty rationales and conservative defaults',
    conservativeParsed.ok &&
      conservativeParsed.system.suggestedMerges!.every((suggestion) => suggestion.rationale.length > 0) &&
      conservativeParsed.system.suggestedMerges![0].tier === 'optional' &&
      conservativeParsed.system.suggestedMerges![0].defaultSelected !== true &&
      conservativeParsed.system.suggestedMerges![1].defaultSelected === true,
  )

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
      {
        id: 'x',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 26,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 5,
        samples: [],
        contexts: ['Input field'],
      },
    ],
  }
  const sysCtx = buildHeuristicSystem(invCtx, await clusterAll(invCtx))
  check(
    'context overrides size: 26px input text → body, not heading',
    sysCtx.textTokens.every((t) => t.name.startsWith('body/')),
  )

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
  check(
    'alpha primitive gets -a{pct} sibling name + 8-digit value',
    sysOp.colorPrimitives.some((p) => /-a60$/.test(p.name) && /^#[0-9a-f]{8}$/i.test(p.value)),
  )
  check(
    'opaque primitive keeps 6-digit value',
    sysOp.colorPrimitives.some((p) => p.value === '#060606'),
  )
  const alpha8 = parseSystem(
    '{"colorPrimitives":[{"name":"neutral/1000/a60","value":"#06060699","fromIds":["c0"]}],"semanticColors":[],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}',
  )
  check('parser accepts #rrggbbaa value', alpha8.ok)

  // --- C. a semantic role for every color --------------------------------------
  const aliasedOp = new Set(sysOp.semanticColors.map((s) => s.alias))
  check(
    'every primitive has a semantic alias (full coverage)',
    sysOp.colorPrimitives.every((p) => aliasedOp.has(p.name)),
  )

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
  check(
    'text key color sets text/default to the chosen color',
    (() => {
      const td = keyed.semanticColors.find((s) => s.name === 'text/default')
      const prim = keyed.colorPrimitives.find((p) => p.value === '#2d6cdf')
      return !!td && !!prim && td.alias === prim.name
    })(),
  )

  // --- review-pass bug fixes ---------------------------------------------------
  const badSize = parseSystem(
    '{"colorPrimitives":[],"semanticColors":[],"fontFamilies":[{"key":"sans","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":"big"}],"textTokens":[{"name":"body/md","familyKey":"sans","weightKey":"regular","sizeKey":"md"}]}',
  )
  check('rejects non-numeric font size', !badSize.ok)
  const dupIssues = validateSystem({
    colorPrimitives: [
      { name: 'x/1', value: '#000000', fromIds: [] },
      { name: 'x/1', value: '#111111', fromIds: [] },
    ],
    semanticColors: [],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  })
  const dupIdx = dupIssues
    .filter((i) => i.kind === 'duplicate' && i.scope === 'primitive')
    .map((i) => i.index)
    .sort()
  check('duplicate name flags BOTH rows', dupIdx.length === 2 && dupIdx[0] === 0 && dupIdx[1] === 1)

  // --- live AI backends: pure request builders + response extractors ----------
  const antReq = buildAnthropicRequest('PROMPT TEXT', { apiKey: 'sk-ant-test', model: 'claude-opus-4-8' })
  check('anthropic request hits the messages endpoint', antReq.url === 'https://api.anthropic.com/v1/messages')
  check('anthropic request sets the browser-access header', antReq.headers['anthropic-dangerous-direct-browser-access'] === 'true')
  check(
    'anthropic request sets x-api-key + version',
    antReq.headers['x-api-key'] === 'sk-ant-test' && antReq.headers['anthropic-version'] === '2023-06-01',
  )
  check(
    'anthropic body carries model + prompt as the user turn',
    (() => {
      const b = antReq.body as { model: string; messages: { role: string; content: string }[] }
      return b.model === 'claude-opus-4-8' && b.messages[0].role === 'user' && b.messages[0].content === 'PROMPT TEXT'
    })(),
  )
  check(
    'anthropic body sends no sampling params (removed on Opus 4.8)',
    (() => {
      const b = antReq.body as Record<string, unknown>
      return !('temperature' in b) && !('top_p' in b) && !('thinking' in b)
    })(),
  )
  check(
    'anthropic model falls back to default when blank',
    (() => {
      const b = buildAnthropicRequest('p', { apiKey: 'k' }).body as { model: string }
      return b.model === 'claude-opus-4-8'
    })(),
  )

  check(
    'openai-compat url appends /v1/chat/completions',
    openAICompatUrl('http://localhost:11434') === 'http://localhost:11434/v1/chat/completions',
  )
  check('Local base URL normalizes an approved trailing slash', normalizeLocalBaseUrl('http://localhost:1234/') === LOCAL_BASE_URLS[1])
  check('Local base URL rejects an unsupported port', normalizeLocalBaseUrl('http://localhost:9999') === null)
  check('Local base URL rejects a remote origin', normalizeLocalBaseUrl('https://example.com') === null)
  check(
    'openai-compat rejects paths beyond an approved origin',
    (() => {
      try {
        openAICompatUrl('http://localhost:1234/v1')
        return false
      } catch {
        return true
      }
    })(),
  )
  const ocReq = buildOpenAICompatRequest('PROMPT', { baseUrl: 'http://localhost:11434', model: 'llama3.1' })
  check('openai-compat targets the chat endpoint', ocReq.url === 'http://localhost:11434/v1/chat/completions')
  check('openai-compat omits Authorization when no key', ocReq.headers['Authorization'] === undefined)
  check(
    'openai-compat adds Bearer when a key is given',
    buildOpenAICompatRequest('p', { baseUrl: 'http://localhost:1234', apiKey: 'k', model: 'm' }).headers.authorization === 'Bearer k',
  )
  check(
    'openai-compat body has system + user messages, no stream',
    (() => {
      const b = ocReq.body as { model: string; stream: boolean; messages: { role: string }[] }
      return b.model === 'llama3.1' && b.stream === false && b.messages[0].role === 'system' && b.messages[1].role === 'user'
    })(),
  )

  check(
    'extractAnthropicText pulls the first text block',
    extractAnthropicText({ content: [{ type: 'text', text: '{"x":1}' }] }) === '{"x":1}',
  )
  check('extractAnthropicText returns null on an error body', extractAnthropicText({ type: 'error', error: { message: 'nope' } }) === null)
  check(
    'extractOpenAIText pulls choices[0].message.content',
    extractOpenAIText({ choices: [{ message: { content: '{"y":2}' } }] }) === '{"y":2}',
  )
  check('extractOpenAIText returns null on an empty/odd body', extractOpenAIText({ choices: [] }) === null)
  // round-trip: a model reply (as the extractor would yield it) parses to a valid system
  const aiText = extractOpenAIText({
    choices: [
      {
        message: {
          content:
            '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf","fromIds":[]}],"semanticColors":[{"name":"brand/primary","alias":"blue/500"}],"fontFamilies":[],"fontWeights":[],"fontSizes":[],"textTokens":[]}',
        },
      },
    ],
  })
  check('extracted AI text round-trips through parseSystem', !!aiText && parseSystem(aiText).ok)

  // --- expanded provider matrix: OpenAI / Cerebras / Gemini / Groq / Grok / DeepSeek / OpenRouter + relay ---
  const openai = buildOpenAIRequest('p', { apiKey: 'sk-test', model: 'gpt-4o' })
  check('openai targets api.openai.com chat-completions', openai.url === 'https://api.openai.com/v1/chat/completions')
  check('openai uses Bearer auth', openai.headers.authorization === 'Bearer sk-test')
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
  check('openrouter sets HTTP-Referer attribution', orR.headers['http-referer'] === 'https://github.com/Piwqust/lintsense')
  const gem = buildGeminiRequest('p', { apiKey: 'AIza-key', model: 'gemini-2.5-pro' })
  check(
    'gemini puts the model in the URL without a credential query',
    gem.url === 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent',
  )
  check('gemini sends its credential in the provider header', gem.headers['x-goog-api-key'] === 'AIza-key')
  check(
    'gemini body uses contents/parts shape',
    (() => {
      const b = gem.body as { contents: { parts: { text: string }[] }[] }
      return b.contents[0].parts[0].text === 'p'
    })(),
  )
  check(
    'extractGeminiText reads candidates[0].content.parts[*].text',
    extractGeminiText({ candidates: [{ content: { parts: [{ text: '{"z":3}' }] } }] }) === '{"z":3}',
  )
  check('extractGeminiText returns null on a garbage body', extractGeminiText({ ok: false }) === null)
  check('extractorFor("anthropic") routes to extractAnthropicText', extractorFor('anthropic') === extractAnthropicText)
  check('extractorFor("gemini") routes to extractGeminiText', extractorFor('gemini') === extractGeminiText)
  check('extractorFor("openai") routes to extractOpenAIText', extractorFor('openai') === extractOpenAIText)
  const expectedTransports = {
    'copy-paste': 'none',
    anthropic: 'direct',
    openai: 'relay',
    cerebras: 'relay',
    gemini: 'relay',
    groq: 'relay',
    grok: 'relay',
    deepseek: 'relay',
    openrouter: 'relay',
    local: 'local',
  } as const
  // The canonical capability map covers every advertised provider.
  for (const p of ['copy-paste', 'anthropic', 'openai', 'cerebras', 'gemini', 'groq', 'grok', 'deepseek', 'openrouter', 'local'] as const) {
    const capability = PROVIDER_CAPABILITIES[p]
    check(`provider capability exists for ${p}`, !!capability && typeof capability.label === 'string')
    check(`provider capability defines the correct transport for ${p}`, capability.transport === expectedTransports[p])
    if (p === 'copy-paste') {
      check('copy-paste has no live builder or extractor', capability.buildRequest === null && capability.extractText === null)
    } else {
      check(`live provider ${p} has a request builder`, typeof capability.buildRequest === 'function')
      check(`live provider ${p} has a response extractor`, typeof capability.extractText === 'function')
      const built = capability.buildRequest?.('p', {
        credential: 'session-key',
        model: capability.defaultModel || 'local-model',
        baseUrl: LOCAL_BASE_URLS[0],
      })
      check(`live provider ${p} builder returns a request`, !!built?.url && !!built.headers && built.body !== undefined)
    }
  }
  // relay wrap: fixed loopback target and provider-aware envelope
  const wrapped = wrapWithRelay('openai', openai)
  check('wrapWithRelay rewrites the URL to fixed /proxy', wrapped.url === `${RELAY_URL}/proxy`)
  check(
    'wrapWithRelay carries the upstream url/headers/body in the body',
    (() => {
      const b = wrapped.body as { provider: string; url: string; headers: Record<string, string>; body: unknown }
      return b.provider === 'openai' && b.url === openai.url && b.headers.authorization === 'Bearer sk-test' && !!b.body
    })(),
  )
  check('wrapWithRelay strips upstream auth from the outer request', wrapped.headers.authorization === undefined)
  check('wrapWithRelay leaves direct Anthropic requests untouched', wrapWithRelay('anthropic', antReq) === antReq)

  const providerSettings: PluginSettings = {
    scale: 'tailwind',
    neutralFamily: 'neutral',
    mergeDeltaE: 2,
    semantic: true,
    hidePrimitives: true,
    rebindLayers: true,
    createStyles: false,
    themeMode: 'single',
    customRules: '',
    provider: 'local',
    models: { local: 'active-local-model', openai: 'custom-hosted-model' },
    baseUrl: 'http://localhost:11434',
    temp: '0.5',
    devMode: false,
    locale: 'en',
    lastColors: 0,
    lastType: 0,
    policy: DEFAULT_TOKEN_POLICY,
    deviationResolutions: [],
    aiReviewCache: [],
  }
  const sessionCredentials = { local: 'local-session-key', openai: 'openai-session-key', anthropic: 'anthropic-session-key' }
  check(
    'provider credentials are isolated in session state',
    keyFor('openai', sessionCredentials) === 'openai-session-key' && keyFor('local', sessionCredentials) === 'local-session-key',
  )
  check('provider model preference supports free-text override', modelFor('openai', providerSettings) === 'custom-hosted-model')
  const localActive = requestFor('local', 'p', providerSettings, sessionCredentials)
  check(
    'Local uses its active model and optional credential',
    (() => {
      const body = localActive.body as { model: string }
      return body.model === 'active-local-model' && localActive.headers.authorization === 'Bearer local-session-key'
    })(),
  )
  check('Local always uses direct transport', localActive.url === 'http://localhost:11434/v1/chat/completions')
  check(
    'Anthropic always uses direct transport',
    requestFor('anthropic', 'p', providerSettings, sessionCredentials).url === 'https://api.anthropic.com/v1/messages',
  )
  check(
    'hosted providers always use the fixed relay',
    requestFor('openai', 'p', providerSettings, sessionCredentials).url === `${RELAY_URL}/proxy`,
  )
  for (const hosted of ['openai', 'cerebras', 'gemini', 'groq', 'grok', 'deepseek', 'openrouter'] as const) {
    check(
      `${hosted} uses the fixed relay`,
      requestFor(hosted, 'p', providerSettings, { [hosted]: 'session-key' }).url === `${RELAY_URL}/proxy`,
    )
  }
  const unsupportedLocalSettings = { ...providerSettings, baseUrl: 'http://localhost:9999' }
  const unsupportedLocal = await generateSystem('local', 'p', unsupportedLocalSettings, sessionCredentials)
  check(
    'unsupported Local origin is rejected before fetch',
    !unsupportedLocal.ok && /11434/.test(unsupportedLocal.error) && /1234/.test(unsupportedLocal.error),
  )

  let bodyTimeoutCleared = false
  let bodyTimer: ReturnType<typeof setTimeout> | undefined
  let bodyTimeoutError: unknown
  try {
    await fetchJsonWithTimeout({ url: 'http://localhost:8787/proxy', headers: { 'content-type': 'application/json' }, body: {} }, 1, {
      fetchImpl: async (_input, init) => {
        const stream = new ReadableStream({
          start(controller) {
            init?.signal?.addEventListener('abort', () => {
              controller.error(Object.assign(new Error('sentinel stalled UI body'), { name: 'AbortError' }))
            })
          },
        })
        return new Response(stream, { status: 200 })
      },
      setTimeoutImpl: (handler, timeoutMs) => {
        bodyTimer = setTimeout(handler, timeoutMs)
        return 31
      },
      clearTimeoutImpl: (timeoutId) => {
        check('UI timeout cleanup receives the active timer id', timeoutId === 31)
        if (bodyTimer) clearTimeout(bodyTimer)
        bodyTimeoutCleared = true
      },
    })
  } catch (error) {
    bodyTimeoutError = error
  }
  check(
    'UI timeout remains active while reading a stalled response body',
    typeof bodyTimeoutError === 'object' &&
      bodyTimeoutError !== null &&
      'name' in bodyTimeoutError &&
      bodyTimeoutError.name === 'AbortError',
  )
  check('UI timeout is cleaned after a stalled response body', bodyTimeoutCleared)

  const migrated = sanitizePersistedSettings({
    ...providerSettings,
    provider: 'openai',
    apiKey: 'legacy-sentinel',
    apiKeys: { openai: 'legacy-map-sentinel' },
    model: 'legacy-openai-model',
    models: {},
    useRelay: true,
    relayUrl: 'https://unsupported.example',
  })
  const migratedJson = JSON.stringify(migrated)
  check('settings migration removes legacy credential fields and values', !/apiKey|legacy-sentinel|legacy-map-sentinel/.test(migratedJson))
  check('settings migration removes stale relay customization', !/useRelay|relayUrl|unsupported/.test(migratedJson))
  check('settings migration preserves the legacy active model preference', migrated?.models?.openai === 'legacy-openai-model')
  check('settings migration preserves a valid token policy', migrated?.policy?.version === 1)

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
  check(
    'background/canvas inverts: light canvas → darker in Dark mode',
    canvasLight != null && canvasDark != null && canvasDark < canvasLight,
    `L ${canvasLight?.toFixed(2)}→${canvasDark?.toFixed(2)}`,
  )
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
  const emptyDark = deriveDarkMode({
    colorPrimitives: [],
    semanticColors: [],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  })
  check(
    'deriveDarkMode on an empty system is safe',
    emptyDark.semanticColors.length === 0 && JSON.stringify(emptyDark.modes) === JSON.stringify(['Light', 'Dark']),
  )

  // --- suggested key colors (pre-filled, editable, in Review) ------------------
  const sk = suggestKeyColors(inv)
  check('suggestKeyColors: brand = most-used chromatic', sk.brand === 'c0')
  check('suggestKeyColors: background = light neutral by fill', sk.background === 'c3')
  check('suggestKeyColors: text = dark neutral by text usage', sk.text === 'c2')
  check(
    'suggestKeyColors: empty inventory yields no guesses',
    (() => {
      const e = suggestKeyColors({ meta: { pageName: '', nodesScanned: 0, scope: 'page' }, colors: [], type: [] })
      return !e.brand && !e.background && !e.text
    })(),
  )

  // --- naming presets: scales --------------------------------------------------
  check('scaleStep tailwind: white neutral → 0', scaleStep(0.995, true, 'tailwind') === '0')
  check('scaleStep tailwind: black neutral → 1000', scaleStep(0.02, true, 'tailwind') === '1000')
  check('scaleStep tailwind: mid → 600', scaleStep(0.5, false, 'tailwind') === '600')
  check(
    'scaleStep numeric: light → 100, dark → 900',
    scaleStep(0.95, false, 'numeric') === '100' && scaleStep(0.05, false, 'numeric') === '900',
  )
  check('scaleStep radix: light → 1, dark → 12', scaleStep(0.98, false, 'radix') === '1' && scaleStep(0.05, false, 'radix') === '12')
  check(
    'scaleLadder tailwind neutral has 0..1000 ends',
    (() => {
      const l = scaleLadder('tailwind', true)
      return l[0] === '0' && l[l.length - 1] === '1000'
    })(),
  )
  check(
    'scaleLadder numeric is 100..900',
    JSON.stringify(scaleLadder('numeric', false)) === JSON.stringify(['100', '200', '300', '400', '500', '600', '700', '800', '900']),
  )

  // heuristic honors a non-default preset (numeric scale + slate neutral family)
  const sysNum = buildHeuristicSystem(inv, groups, undefined, { scale: 'numeric', neutralFamily: 'slate' })
  check(
    'preset: neutrals named with the chosen family word',
    sysNum.colorPrimitives.some((p) => p.name.startsWith('slate/')),
  )
  check(
    'preset: numeric scale drops tailwind-only 0/1000',
    sysNum.colorPrimitives.every((p) => !/\/(0|1000)\b/.test(p.name)),
  )

  // --- per-token name candidates -----------------------------------------------
  const neutralCands = primitiveNameCandidates('neutral/600', '#6b7280')
  check('primitive candidates: current first', neutralCands[0] === 'neutral/600')
  check('primitive candidates: neutral synonyms offered', neutralCands.includes('slate/600') && neutralCands.includes('gray/600'))
  const blueCands = primitiveNameCandidates('blue/500', '#2563eb')
  check(
    'primitive candidates: keep the step, offer ≥1 alt family',
    blueCands[0] === 'blue/500' && blueCands.length >= 2 && blueCands.every((n) => /\/500$/.test(n)),
  )
  const roleCands = semanticRoleCandidates('brand/primary', ['CTA Button'])
  check('semantic candidates: current first + synonyms', roleCands[0] === 'brand/primary' && roleCands.includes('action/primary'))
  check(
    'semantic candidates: context error → feedback/danger',
    semanticRoleCandidates('palette/red-600', ['Error Toast']).includes('feedback/danger'),
  )
  const textCands = textNameCandidates('body/md', [])
  check(
    'text candidates: current first + synonyms',
    textCands[0] === 'body/md' && textCands.includes('text/md') && textCands.includes('paragraph/md'),
  )

  // dark-mode derivation under a non-tailwind preset stays correct + scale-named
  const synthNum = deriveDarkMode(
    {
      colorPrimitives: [{ name: 'gray/100', value: '#ffffff', fromIds: [] }],
      semanticColors: [{ name: 'background/canvas', alias: 'gray/100' }],
      fontFamilies: [],
      fontWeights: [],
      fontSizes: [],
      textTokens: [],
    },
    { scale: 'numeric', neutralFamily: 'gray' },
  )
  check(
    'dark-mode synthesizes a gray/* dark primitive under numeric',
    synthNum.colorPrimitives.some((p) => /^gray\//.test(p.name) && hexToOklch(p.value).l < 0.3),
  )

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
    check(
      'overlay: the primitive itself is renamed',
      renamed.colorPrimitives.some((p) => p.name === 'gray/1000'),
    )
    // a dark repoint followed by renaming the repointed primitive also cascades
    const aliased = applyAliases(base, { light: {}, dark: { 'background/canvas': 'neutral/0' } })
    const r2 = applyRenames(aliased, { prim: { 'neutral/0': 'white' }, sem: {}, text: {} })
    check('overlay: a dark repoint survives a later primitive rename', r2.semanticColors[0].darkAlias === 'white')
    // a single-mode role (no darkAlias) stays undefined — not coerced to a value
    const noDark = applyRenames(
      { ...base, semanticColors: [{ name: 'x', alias: 'neutral/0' }] },
      { prim: { 'neutral/0': 'white' }, sem: {}, text: {} },
    )
    check('overlay: a missing darkAlias stays undefined', noDark.semanticColors[0].darkAlias === undefined)
  }

  // --- parser rejects duplicate axis keys / names --------------------------------
  {
    const dupKey = JSON.stringify({
      colorPrimitives: [{ name: 'blue/500', value: '#2563eb', fromIds: [] }],
      semanticColors: [{ name: 'brand/primary', alias: 'blue/500' }],
      fontFamilies: [{ key: 'sans', value: 'Inter' }],
      fontWeights: [{ key: 'regular', value: 'Regular' }],
      fontSizes: [
        { key: 'md', value: 16 },
        { key: 'md', value: 18 },
      ],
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
    check(
      'precondition: b1/b2 ΔE is inside the (2,6] suggestion window',
      (() => {
        const d = deltaE2000('#3b82f6', '#5a93f0')
        return d > 2 && d <= 6
      })(),
    )
    const sysOp = buildHeuristicSystem(invOp, [])
    check(
      'opacity variant becomes its own -a60 primitive',
      sysOp.colorPrimitives.some((p) => /-a60$/.test(p.name)),
    )
    const colorSug = (sysOp.suggestedMerges ?? []).filter((m) => m.kind === 'color')
    const isVar = (n: string) => /-a\d+$/.test(n)
    check(
      'an opaque→opaque color suggestion is still produced',
      colorSug.some((m) => !isVar(m.into) && m.from.every((f) => !isVar(f))),
    )
    check(
      'no color suggestion folds across opacity',
      colorSug.every((m) => m.from.every((f) => isVar(f) === isVar(m.into))),
    )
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
    check(
      'cross-category coincidence is NOT suggested for merge',
      (sysW.suggestedMerges ?? []).filter((m) => m.kind === 'role').length === 0,
    )
    // A light gray that qualifies for both background/canvas AND background/subtle
    // (same category) SHOULD be a recommended fold.
    const gray: Inventory = {
      meta: { pageName: 'Gray', nodesScanned: 1, scope: 'page' },
      colors: [{ id: 'g', hex: '#e8e8e8', opacity: 1, usage: { fill: 30, stroke: 0, text: 0 }, samples: [] }],
      type: [],
    }
    const roleSug = (buildHeuristicSystem(gray, []).suggestedMerges ?? []).filter((m) => m.kind === 'role')
    check(
      'same-category redundant roles ARE recommended',
      roleSug.length === 1 &&
        roleSug[0].into.startsWith('background/') &&
        roleSug[0].from.every((n) => n.startsWith('background/')) &&
        roleSug[0].tier === 'recommended',
    )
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
    check(
      'auto brand prefers the vivid color over a more-used muted tint',
      !!brandRole && !!vividPrim && brandRole!.alias === vividPrim!.name,
    )
    check('suggestKeyColors brand agrees with the auto brand (both vivid)', suggestKeyColors(invBrand).brand === 'vivid')
  }

  // --- size-merge suggestion respects case/decoration (parity with foldTextTokens) -
  {
    const mk = (extra: object) =>
      JSON.stringify({
        colorPrimitives: [{ name: 'blue/500', value: '#2563eb', fromIds: [] }],
        semanticColors: [{ name: 'brand/primary', alias: 'blue/500' }],
        fontFamilies: [{ key: 'sans', value: 'Inter' }],
        fontWeights: [{ key: 'regular', value: 'Regular' }],
        fontSizes: [
          { key: 'sm', value: 14 },
          { key: 'md', value: 15 },
        ],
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
  check(
    'explicit heading words still map to heading',
    roleFromContext(['Card Title']) === 'heading' && roleFromContext(['Page Header']) === 'heading',
  )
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
    check(
      'gradient-only color gets a semantic role (reachable, not orphaned)',
      !!gstopPrim && sysG.semanticColors.some((s) => s.alias === gstopPrim!.name),
    )
    const brand = sysG.semanticColors.find((s) => s.name === 'brand/primary')
    check('brand is the solid color, not the gradient stop (no usage skew)', !!brand && !!solidPrim && brand!.alias === solidPrim!.name)
    check('suggestKeyColors ignores gradient-only colors for brand', suggestKeyColors(invGrad).brand === 'solid')
  }

  // --- font family keys: slugified font name, deduped, stable, never misclassified
  {
    const mkT = (id: string, fam: string, style: string, size: number, usage: number) => ({
      id,
      fontFamily: fam,
      fontStyle: style,
      fontSize: size,
      lineHeight: { unit: 'AUTO' } as const,
      letterSpacing: { unit: 'PERCENT', value: 0 } as const,
      textCase: 'ORIGINAL',
      textDecoration: 'NONE',
      usage,
      samples: [] as string[],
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
    check(
      'font family key is the slugified font name',
      valOf.get('sf-pro') === 'SF Pro' && valOf.get('sf-compact-rounded') === 'SF Compact Rounded',
    )
    check('a sans font is never mislabeled serif/mono/display', !keys.some((k) => ['serif', 'mono', 'display', 'sans-alt'].includes(k)))
    check(
      'one key per distinct family (4 fonts → 4 keys, SF Pro once)',
      sysF.fontFamilies.length === 4 && new Set(keys).size === 4 && sysF.fontFamilies.filter((f) => f.value === 'SF Pro').length === 1,
    )
    // STABLE across scan order — the same font yields the same key regardless of order.
    const reversed: Inventory = { ...invFonts, type: [...invFonts.type].reverse() }
    const keyForSFPro = (s: typeof sysF) => s.fontFamilies.find((f) => f.value === 'SF Pro')!.key
    check(
      'family key is stable across scan order (no re-run proliferation)',
      keyForSFPro(sysF) === 'sf-pro' && keyForSFPro(buildHeuristicSystem(reversed, [])) === 'sf-pro',
    )
    // Cross-family token-name collision disambiguates with a number, never the font name.
    const invCollide: Inventory = {
      meta: { pageName: 'Collide', nodesScanned: 2, scope: 'page' },
      colors: [],
      type: [mkT('x', 'SF Pro', 'Regular', 16, 20), mkT('y', 'SF Compact', 'Regular', 16, 5)],
    }
    const colNames = buildHeuristicSystem(invCollide, []).textTokens.map((t) => t.name)
    check(
      'cross-family token collision uses a numeric suffix, not the font name',
      colNames.length === 2 && colNames.every((n) => !/sf-pro|sf-compact/.test(n)) && colNames.some((n) => /-2$/.test(n)),
    )
  }

  // parser rejects two keys mapping to the SAME family (the sans+display=SF Pro bloat)
  {
    const dupVal = JSON.stringify({
      colorPrimitives: [],
      semanticColors: [],
      fontFamilies: [
        { key: 'sans', value: 'SF Pro' },
        { key: 'display', value: 'SF Pro' },
      ],
      fontWeights: [{ key: 'regular', value: 'Regular' }],
      fontSizes: [{ key: 'md', value: 16 }],
      textTokens: [{ name: 'body/md', familyKey: 'sans', weightKey: 'regular', sizeKey: 'md' }],
    })
    const rdv = parseSystem(dupVal)
    check(
      'parser rejects two font keys mapping to the same family',
      !rdv.ok && rdv.errors.some((e) => /same family under two keys/i.test(e)),
    )
  }

  // === TRANSPARENCY / OPACITY (end-to-end) ======================================

  // hexToRgba / hexAlpha decode the 8-digit value a COLOR variable stores. The
  // padStart in the heuristic means single-digit alpha bytes survive.
  check('hexToRgba decodes 60% alpha', approx(hexToRgba('#06060699').a, 0.6, 0.01))
  check('hexToRgba: 6-digit value is opaque', hexToRgba('#ffffff').a === 1)
  check('hexAlpha: ~2% alpha (byte 05)', approx(hexAlpha('#00000005'), 0.0196, 0.005))
  check('hexAlpha: full alpha byte ff = 1', hexAlpha('#ffffffff') === 1)
  check(
    'hexToRgba keeps the RGB triplet',
    (() => {
      const c = hexToRgba('#3b82f699')
      return approx(c.r, 0x3b / 255) && approx(c.g, 0x82 / 255) && approx(c.b, 0xf6 / 255)
    })(),
  )

  // nearestColorIndex: opacity gate + ΔE-tie alpha tie-break (the mis-bind bug).
  check('nearest match: never binds across opacity buckets', nearestColorIndex([{ hex: '#ffffff', alpha: 1 }], '#ffffff', 0.5, 2) === -1)
  check('nearest match: binds same hue at matching alpha', nearestColorIndex([{ hex: '#3b82f6', alpha: 0.6 }], '#3b82f6', 0.6, 2) === 0)
  check(
    'nearest match: ΔE tie → closer alpha wins',
    nearestColorIndex(
      [
        { hex: '#3b82f6', alpha: 0.6 },
        { hex: '#3b82f6', alpha: 0.63 },
      ],
      '#3b82f6',
      0.61,
      2,
    ) === 0,
  )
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
    check(
      'its value is 8-digit and decodes to alpha 0.6',
      !!prim && /^#[0-9a-f]{8}$/i.test(prim.value) && approx(hexToRgba(prim.value).a, 0.6, 0.01),
    )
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
      fontFamilies: [],
      fontWeights: [],
      fontSizes: [],
      textTokens: [],
    })
    const scrim = themed.semanticColors.find((s) => s.name === 'overlay/scrim')!
    check('dark mode keeps the transparent scrim on its alpha primitive', (scrim.darkAlias ?? scrim.alias) === 'neutral/1000-a60')
    check(
      'dark mode did not synthesize a duplicate of the alpha primitive',
      themed.colorPrimitives.filter((p) => p.value.toLowerCase() === '#00000099').length === 1,
    )
  }

  // --- local snapshots and deterministic change log ---------------------------
  const snapshotSystem: DesignSystem = {
    colorPrimitives: [
      { name: 'blue/500', value: '#2563eb', fromIds: ['c-blue'] },
      { name: 'neutral/0', value: '#ffffff', fromIds: ['c-white'] },
    ],
    semanticColors: [
      { name: 'brand/primary', alias: 'blue/500' },
      { name: 'background/canvas', alias: 'neutral/0' },
    ],
    fontFamilies: [{ key: 'sans', value: 'Inter' }],
    fontWeights: [{ key: 'regular', value: 'Regular' }],
    fontSizes: [{ key: 'md', value: 16 }],
    lineHeights: [{ key: 'normal', value: 24 }],
    letterSpacings: [{ key: 'normal', value: 0 }],
    textTokens: [
      {
        name: 'body/md',
        fromIds: ['t-body'],
        familyKey: 'sans',
        weightKey: 'regular',
        sizeKey: 'md',
        lineHeightKey: 'normal',
        letterSpacingKey: 'normal',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 24 },
        letterSpacing: { unit: 'PERCENT', value: 0 },
      },
    ],
    modes: ['Light', 'Dark'],
  }
  const firstSnapshot = createSnapshot(snapshotSystem, [], new Date('2026-01-01T00:00:00.000Z'))
  const sourceBeforeSnapshot = JSON.stringify(snapshotSystem)
  snapshotSystem.colorPrimitives[0].value = '#000000'
  check(
    'snapshot schema is versioned and copies the design system immutably',
    firstSnapshot.schemaVersion === SNAPSHOT_SCHEMA_VERSION &&
      firstSnapshot.createdAt === '2026-01-01T00:00:00.000Z' &&
      firstSnapshot.system.colorPrimitives[0].value === '#2563eb' &&
      JSON.stringify(firstSnapshot).includes('"schemaVersion":1'),
  )
  snapshotSystem.colorPrimitives[0].value = '#2563eb'
  check('snapshot creation does not mutate its source system', JSON.stringify(snapshotSystem) === sourceBeforeSnapshot)

  const parsedMixed = parseSnapshotHistory([
    firstSnapshot,
    { ...firstSnapshot, id: 'unsupported', schemaVersion: 2 },
    { schemaVersion: 1, id: 'broken', createdAt: 'not-a-date', system: snapshotSystem },
  ])
  check(
    'snapshot parser preserves valid entries and skips malformed or unsupported entries',
    parsedMixed.snapshots.length === 1 && parsedMixed.skipped === 2 && parsedMixed.warning === 'skipped-entries',
  )
  const corruptHistory = parseSnapshotHistory({ snapshot: firstSnapshot })
  check(
    'snapshot parser distinguishes a corrupt root from valid empty history',
    corruptHistory.snapshots.length === 0 &&
      corruptHistory.warning === 'corrupt-root' &&
      parseSnapshotHistory(undefined).warning === undefined,
  )

  const tiedSnapshots: DesignSystemSnapshot[] = Array.from({ length: 11 }, (_, index) => ({
    schemaVersion: 1,
    id: `tie-${String(index).padStart(2, '0')}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    system: firstSnapshot.system,
  }))
  const retainedTies = retainNewestSnapshots(tiedSnapshots)
  check(
    'retention keeps ten newest snapshots with ID tie-breaking',
    SNAPSHOT_RETENTION_CAP === 10 && retainedTies.length === 10 && retainedTies[0].id === 'tie-01' && retainedTies[9].id === 'tie-10',
  )

  const beforeDiff: DesignSystemSnapshot = {
    ...firstSnapshot,
    id: 'before-diff',
    system: {
      ...firstSnapshot.system,
      colorPrimitives: [
        { name: 'blue/500', value: '#2563eb', fromIds: ['shared-color'] },
        { name: 'removed/color', value: '#111111', fromIds: [] },
      ],
      semanticColors: [{ name: 'brand/primary', alias: 'blue/500', darkAlias: 'blue/500' }],
      fontFamilies: [{ key: 'sans', value: 'Inter' }],
      fontWeights: [{ key: 'regular', value: 'Regular' }],
      fontSizes: [{ key: 'md', value: 16 }],
      lineHeights: [{ key: 'normal', value: 24 }],
      letterSpacings: [{ key: 'normal', value: 0 }],
      textTokens: [
        {
          ...firstSnapshot.system.textTokens[0],
          name: 'body/md',
          fromIds: ['shared-text'],
        },
      ],
    },
  }
  const afterDiff: DesignSystemSnapshot = {
    ...beforeDiff,
    id: 'after-diff',
    createdAt: '2026-01-02T00:00:00.000Z',
    system: {
      ...beforeDiff.system,
      colorPrimitives: [
        { name: 'brand/500', value: '#1d4ed8', fromIds: ['shared-color'] },
        { name: 'added/color', value: '#222222', fromIds: [] },
      ],
      semanticColors: [{ name: 'brand/primary', alias: 'brand/500', darkAlias: 'added/color' }],
      fontFamilies: [{ key: 'sans', value: 'Roboto' }],
      fontWeights: [{ key: 'regular', value: 'Medium' }],
      fontSizes: [{ key: 'md', value: 18 }],
      lineHeights: [{ key: 'normal', value: 28 }],
      letterSpacings: [{ key: 'normal', value: 1 }],
      textTokens: [
        {
          ...beforeDiff.system.textTokens[0],
          name: 'body/lg',
          fromIds: ['shared-text'],
          sizeKey: 'lg',
          fontSize: 18,
        },
      ],
    },
  }
  const beforeDiffJson = JSON.stringify(beforeDiff)
  const afterDiffJson = JSON.stringify(afterDiff)
  const completeDiff = diffSnapshots(beforeDiff, afterDiff)
  check(
    'diff reports added and removed records only when unmatched',
    completeDiff.added.some((change) => change.domain === 'colorPrimitive' && change.name === 'added/color') &&
      completeDiff.removed.some((change) => change.domain === 'colorPrimitive' && change.name === 'removed/color'),
  )
  check(
    'unique source overlap detects color and text renames within their domains',
    completeDiff.renamed.some(
      (change) => change.domain === 'colorPrimitive' && change.beforeName === 'blue/500' && change.afterName === 'brand/500',
    ) &&
      completeDiff.renamed.some(
        (change) => change.domain === 'textToken' && change.beforeName === 'body/md' && change.afterName === 'body/lg',
      ),
  )
  check(
    'renamed records can also report value changes',
    completeDiff.valueChanged.some(
      (change) => change.domain === 'colorPrimitive' && change.beforeName === 'blue/500' && change.afterName === 'brand/500',
    ) &&
      completeDiff.valueChanged.some(
        (change) => change.domain === 'textToken' && change.beforeName === 'body/md' && change.afterName === 'body/lg',
      ),
  )
  check(
    'diff covers every typography axis value domain',
    ['fontFamily', 'fontWeight', 'fontSize', 'lineHeight', 'letterSpacing'].every((domain) =>
      completeDiff.valueChanged.some((change) => change.domain === domain),
    ),
  )
  check(
    'semantic diff reports Light and effective Dark alias changes',
    completeDiff.aliasChanged.length === 1 &&
      completeDiff.aliasChanged[0].lightBefore === 'blue/500' &&
      completeDiff.aliasChanged[0].lightAfter === 'brand/500' &&
      completeDiff.aliasChanged[0].darkBefore === 'blue/500' &&
      completeDiff.aliasChanged[0].darkAfter === 'added/color',
  )
  check(
    'snapshot diff is pure and deterministic',
    JSON.stringify(beforeDiff) === beforeDiffJson &&
      JSON.stringify(afterDiff) === afterDiffJson &&
      JSON.stringify(diffSnapshots(beforeDiff, afterDiff)) === JSON.stringify(completeDiff),
  )

  const ambiguousAfter: DesignSystemSnapshot = {
    ...afterDiff,
    id: 'ambiguous-after',
    system: {
      ...beforeDiff.system,
      colorPrimitives: [
        { name: 'candidate/a', value: '#2563eb', fromIds: ['shared-color'] },
        { name: 'candidate/b', value: '#2563eb', fromIds: ['shared-color'] },
      ],
    },
  }
  const ambiguousDiff = diffSnapshots(beforeDiff, ambiguousAfter)
  check(
    'ambiguous source overlap stays added and removed instead of renamed',
    !ambiguousDiff.renamed.some((change) => change.domain === 'colorPrimitive') &&
      ambiguousDiff.removed.some((change) => change.name === 'blue/500') &&
      ambiguousDiff.added.filter((change) => change.domain === 'colorPrimitive').length === 2,
  )
  const emptyIdsAfter: DesignSystemSnapshot = {
    ...afterDiff,
    id: 'empty-ids-after',
    system: {
      ...beforeDiff.system,
      colorPrimitives: [{ name: 'renamed/without-source', value: '#2563eb', fromIds: [] }],
    },
  }
  check(
    'empty source IDs do not infer a rename',
    !diffSnapshots(
      { ...beforeDiff, system: { ...beforeDiff.system, colorPrimitives: [{ name: 'old', value: '#2563eb', fromIds: [] }] } },
      emptyIdsAfter,
    ).renamed.some((change) => change.domain === 'colorPrimitive'),
  )
  const crossDomainAfter: DesignSystemSnapshot = {
    ...afterDiff,
    id: 'cross-domain-after',
    system: {
      ...beforeDiff.system,
      colorPrimitives: [],
      textTokens: [{ ...beforeDiff.system.textTokens[0], name: 'shared-id-text', fromIds: ['shared-color'] }],
    },
  }
  check(
    'source overlap never creates cross-domain renames',
    diffSnapshots(beforeDiff, crossDomainAfter).renamed.every((change) => change.domain !== 'colorPrimitive'),
  )

  class FakeSnapshotStorage implements SnapshotStorage {
    value: unknown
    writes = 0
    failRead = false
    failWrite = false

    constructor(value?: unknown) {
      this.value = value
    }

    async getAsync(key: string): Promise<unknown> {
      if (key !== SNAPSHOT_STORAGE_KEY) throw new Error('wrong storage key')
      if (this.failRead) throw new Error('read secret must not escape')
      return this.value
    }

    async setAsync(key: string, value: unknown): Promise<void> {
      if (key !== SNAPSHOT_STORAGE_KEY) throw new Error('wrong storage key')
      this.writes++
      if (this.failWrite) throw new Error('write secret must not escape')
      this.value = value
    }
  }

  const missingStorage = new FakeSnapshotStorage()
  const missingLoad = await loadSnapshots(missingStorage)
  check('missing storage loads as a valid empty history', missingLoad.ok && missingLoad.history.snapshots.length === 0)
  const corruptStorage = new FakeSnapshotStorage({ invalid: true })
  const corruptLoad = await loadSnapshots(corruptStorage)
  check(
    'loading a corrupt root warns without overwriting it',
    corruptLoad.ok && corruptLoad.history.warning === 'corrupt-root' && corruptStorage.writes === 0,
  )
  const recoveredCorrupt = await saveSnapshot(corruptStorage, snapshotSystem, new Date('2026-01-03T00:00:00.000Z'))
  check(
    'an explicit successful save recovers corrupt storage and clears its warning',
    recoveredCorrupt.ok &&
      recoveredCorrupt.history.warning === undefined &&
      recoveredCorrupt.history.skipped === 0 &&
      corruptStorage.writes === 1,
  )
  const mixedStorage = new FakeSnapshotStorage([firstSnapshot, { schemaVersion: 99 }])
  const mixedLoad = await loadSnapshots(mixedStorage)
  check(
    'mixed storage keeps valid snapshots and reports skipped count',
    mixedLoad.ok && mixedLoad.history.snapshots.length === 1 && mixedLoad.history.skipped === 1,
  )
  const readFailureStorage = new FakeSnapshotStorage()
  readFailureStorage.failRead = true
  const readFailure = await loadSnapshots(readFailureStorage)
  check('storage read failure is explicit and non-secret', !readFailure.ok && readFailure.code === 'read-failed')

  const writeFailureStorage = new FakeSnapshotStorage([firstSnapshot])
  const writeFailureBefore = JSON.stringify(writeFailureStorage.value)
  writeFailureStorage.failWrite = true
  const writeFailure = await saveSnapshot(writeFailureStorage, snapshotSystem, new Date('2026-01-02T00:00:00.000Z'))
  check(
    'failed save leaves stored and visible history unchanged',
    !writeFailure.ok && writeFailure.code === 'save-failed' && JSON.stringify(writeFailureStorage.value) === writeFailureBefore,
  )
  const saveStorage = new FakeSnapshotStorage()
  for (let index = 0; index < 11; index++) {
    await saveSnapshot(saveStorage, snapshotSystem, new Date(Date.UTC(2026, 0, index + 1)))
  }
  const retainedLoad = await loadSnapshots(saveStorage)
  check(
    'successful saves persist only the newest ten in newest-first order',
    retainedLoad.ok &&
      retainedLoad.history.snapshots.length === 10 &&
      retainedLoad.history.snapshots[0].createdAt === '2026-01-11T00:00:00.000Z' &&
      retainedLoad.history.snapshots[9].createdAt === '2026-01-02T00:00:00.000Z',
  )

  const deleteFailureStorage = new FakeSnapshotStorage([firstSnapshot])
  deleteFailureStorage.failWrite = true
  const deleteFailure = await deleteSnapshot(deleteFailureStorage, firstSnapshot.id)
  check(
    'failed delete leaves the snapshot present',
    !deleteFailure.ok &&
      deleteFailure.code === 'delete-failed' &&
      Array.isArray(deleteFailureStorage.value) &&
      deleteFailureStorage.value.length === 1,
  )
  const deleteStorage = new FakeSnapshotStorage([firstSnapshot])
  const deleted = await deleteSnapshot(deleteStorage, firstSnapshot.id)
  check(
    'existing delete persists the remaining valid history',
    deleted.ok && deleted.history.snapshots.length === 0 && Array.isArray(deleteStorage.value) && deleteStorage.value.length === 0,
  )
  const missingDeleteStorage = new FakeSnapshotStorage([firstSnapshot])
  const missingDelete = await deleteSnapshot(missingDeleteStorage, 'missing-id')
  check(
    'missing snapshot delete is idempotent and performs no write',
    missingDelete.ok && missingDelete.history.snapshots.length === 1 && missingDeleteStorage.writes === 0,
  )

  const snapshotRequests: UIToPlugin[] = [
    { type: 'load-snapshots' },
    { type: 'save-snapshot', system: snapshotSystem },
    { type: 'delete-snapshot', id: firstSnapshot.id },
  ]
  const snapshotResponses: PluginToUI[] = [
    { type: 'snapshots-result', operation: 'load', history: { snapshots: [], skipped: 0 } },
    { type: 'snapshots-error', operation: 'save', code: 'save-failed' },
    { type: 'snapshots-error', operation: 'delete', code: 'delete-failed' },
  ]
  check(
    'snapshot request and response message contracts cover load, save, delete, success, and errors',
    snapshotRequests.map((message) => message.type).join(',') === 'load-snapshots,save-snapshot,delete-snapshot' &&
      snapshotResponses.length === 3,
  )

  // --- token health dashboard --------------------------------------------------
  const healthInventory: Inventory = {
    meta: { pageName: 'Health', nodesScanned: 4, scope: 'page' },
    colors: [
      { id: 'hc1', hex: '#ffffff', opacity: 1, usage: { fill: 1, stroke: 0, text: 0 }, samples: [] },
      { id: 'hc1', hex: '#ffffff', opacity: 1, usage: { fill: 1, stroke: 0, text: 0 }, samples: [] },
      { id: 'hc2', hex: '#777777', opacity: 1, usage: { fill: 0, stroke: 0, text: 1 }, samples: [] },
    ],
    type: [
      {
        id: 'ht1',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 1,
        samples: [],
      },
      {
        id: 'ht1',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 1,
        samples: [],
      },
      {
        id: 'ht2',
        fontFamily: 'Inter',
        fontStyle: 'Bold',
        fontSize: 18,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
        textCase: 'ORIGINAL',
        textDecoration: 'NONE',
        usage: 1,
        samples: [],
      },
    ],
  }
  const healthSystem: DesignSystem = {
    colorPrimitives: [
      { name: 'neutral/0', value: '#ffffff', fromIds: ['hc1', 'hc1', 'unknown-color'] },
      { name: 'neutral/500', value: '#777777', fromIds: [] },
    ],
    semanticColors: [
      { name: 'background/canvas', alias: 'neutral/0' },
      { name: 'text/default', alias: 'neutral/500' },
    ],
    fontFamilies: [{ key: 'inter', value: 'Inter' }],
    fontWeights: [{ key: 'regular', value: 'Regular' }],
    fontSizes: [{ key: 'md', value: 16 }],
    textTokens: [
      {
        name: 'body/md',
        fromIds: ['ht1', 'ht1', 'unknown-text'],
        familyKey: 'inter',
        weightKey: 'regular',
        sizeKey: 'md',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
      },
    ],
  }
  const partialHealth = auditHealth(healthSystem, healthInventory)
  check(
    'health coverage uses distinct known inventory IDs',
    partialHealth.metrics.colorCoverage.covered === 1 &&
      partialHealth.metrics.colorCoverage.total === 2 &&
      partialHealth.metrics.colorCoverage.pct === 50 &&
      partialHealth.metrics.typeCoverage.covered === 1 &&
      partialHealth.metrics.typeCoverage.total === 2 &&
      partialHealth.metrics.typeCoverage.pct === 50,
  )
  check(
    'duplicate and unknown fromIds cannot inflate coverage',
    partialHealth.metrics.colorCoverage.covered <= partialHealth.metrics.colorCoverage.total &&
      partialHealth.metrics.typeCoverage.covered <= partialHealth.metrics.typeCoverage.total,
  )
  check(
    'health counts the existing AA text-role contrast failures',
    partialHealth.metrics.contrastFailureCount === 1 &&
      partialHealth.findings.filter((finding) => finding.code === 'low-contrast').length === 1,
  )
  check(
    'partial coverage keeps stable warning codes',
    partialHealth.findings.some((finding) => finding.level === 'warn' && finding.code === 'uncovered-colors') &&
      partialHealth.findings.some((finding) => finding.level === 'warn' && finding.code === 'uncovered-text'),
  )

  const namingHealth = auditHealth({
    colorPrimitives: [
      { name: 'blue/500', value: '#2563eb', fromIds: [] },
      { name: 'Blue/500', value: '#1d4ed8', fromIds: [] },
    ],
    semanticColors: [{ name: 'bad name', alias: 'blue/500' }],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [
      {
        name: 'body/md',
        fromIds: [],
        familyKey: 'missing',
        weightKey: 'missing',
        sizeKey: 'missing',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
      },
    ],
  })
  check(
    'naming consistency invalidates both case-insensitive duplicates',
    namingHealth.metrics.namingConsistency.valid === 1 &&
      namingHealth.metrics.namingConsistency.total === 4 &&
      namingHealth.metrics.namingConsistency.pct === 25,
  )

  const driftSystem: DesignSystem = {
    colorPrimitives: [
      { name: 'neutral/0', value: '#ffffff', fromIds: [], alias: 'neutral/100' },
      { name: 'neutral/100', value: '#f5f5f5', fromIds: [] },
    ] as DesignSystem['colorPrimitives'],
    semanticColors: [
      { name: 'background/canvas', alias: 'neutral/0' },
      { name: 'text/default', alias: 'missing/light', darkAlias: 'background/canvas' },
    ],
    fontFamilies: [
      { key: 'used-family', value: 'Inter' },
      { key: 'unused-family', value: 'Poppins' },
    ],
    fontWeights: [
      { key: 'used-weight', value: 'Regular' },
      { key: 'unused-weight', value: 'Bold' },
    ],
    fontSizes: [
      { key: 'used-size', value: 16 },
      { key: 'unused-size', value: 18 },
    ],
    lineHeights: [
      { key: 'used-line-height', value: 24 },
      { key: 'unused-line-height', value: 28 },
    ],
    letterSpacings: [
      { key: 'used-letter-spacing', value: 0 },
      { key: 'unused-letter-spacing', value: 1 },
    ],
    textTokens: [
      {
        name: 'body/md',
        fromIds: [],
        familyKey: 'used-family',
        weightKey: 'used-weight',
        sizeKey: 'used-size',
        lineHeightKey: 'used-line-height',
        letterSpacingKey: 'used-letter-spacing',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 16,
        lineHeight: { unit: 'PIXELS', value: 24 },
        letterSpacing: { unit: 'PERCENT', value: 0 },
      },
    ],
  }
  const driftHealth = auditHealth(driftSystem)
  check(
    'health exposes every structural drift count',
    driftHealth.metrics.drift.unaliasedPrimitives === 1 &&
      driftHealth.metrics.drift.orphanSemanticRoles === 1 &&
      driftHealth.metrics.drift.unusedFontFamilies === 1 &&
      driftHealth.metrics.drift.unusedFontWeights === 1 &&
      driftHealth.metrics.drift.unusedFontSizes === 1 &&
      driftHealth.metrics.drift.unusedLineHeights === 1 &&
      driftHealth.metrics.drift.unusedLetterSpacings === 1 &&
      driftHealth.metrics.drift.aliasChains === 2,
  )
  check(
    'drift findings retain stable codes and severity',
    [
      'unaliased-primitive',
      'unused-font-family',
      'unused-font-weight',
      'unused-font-size',
      'unused-line-height',
      'unused-letter-spacing',
    ].every((code) => driftHealth.findings.some((finding) => finding.level === 'info' && finding.code === code)) &&
      driftHealth.findings.filter((finding) => finding.code === 'alias-chain').every((finding) => finding.level === 'error') &&
      driftHealth.findings.some((finding) => finding.code === 'dangling-alias'),
  )

  const emptyHealth = auditHealth({
    colorPrimitives: [],
    semanticColors: [],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  })
  const zeroInventoryHealth = auditHealth(healthSystem, {
    meta: { pageName: 'Empty', nodesScanned: 0, scope: 'page' },
    colors: [],
    type: [],
  })
  check(
    'absent inventory and empty system produce unavailable percentages',
    emptyHealth.metrics.colorCoverage.pct === null &&
      emptyHealth.metrics.typeCoverage.pct === null &&
      emptyHealth.metrics.namingConsistency.pct === null &&
      emptyHealth.findings.length === 0,
  )
  check(
    'zero-item inventory does not display a false perfect or zero percentage',
    zeroInventoryHealth.metrics.colorCoverage.pct === null && zeroInventoryHealth.metrics.typeCoverage.pct === null,
  )
  const missingOptionalAxes = auditHealth({
    ...healthSystem,
    lineHeights: undefined,
    letterSpacings: undefined,
    textTokens: healthSystem.textTokens.map((token) => ({
      ...token,
      lineHeightKey: 'missing-line-height',
      letterSpacingKey: 'missing-letter-spacing',
    })),
  })
  check(
    'missing optional axes produce findings without throwing',
    missingOptionalAxes.findings.some((finding) => finding.code === 'missing-line-height-key') &&
      missingOptionalAxes.findings.some((finding) => finding.code === 'missing-letter-spacing-key') &&
      missingOptionalAxes.metrics.namingConsistency.pct === 100,
  )
  check('health metrics have no composite score', !Object.keys(partialHealth.metrics).some((key) => /score|grade|overall/i.test(key)))
  check('health finding groups use deterministic error/warn/info order', HEALTH_FINDING_LEVELS.join(',') === 'error,warn,info')
  check(
    'health unavailable copy includes the denominator and a deliberate label',
    makeT('en')('healthRatioUnavailable', { covered: 0, total: 0 }) === '0/0 · Not available',
  )
  check(
    'auditSystem compatibility wrapper preserves the report findings',
    JSON.stringify(auditSystem(healthSystem, healthInventory)) === JSON.stringify(partialHealth.findings),
  )
  check(
    'the same system and inventory produce the same health report',
    JSON.stringify(auditHealth(healthSystem, healthInventory)) === JSON.stringify(partialHealth),
  )

  // --- token growth policy ----------------------------------------------------
  const strictPolicy = {
    ...DEFAULT_TOKEN_POLICY,
    maxColorPrimitives: 1,
    maxSemanticRoles: 1,
    maxTextStyles: 1,
    maxColorStepsPerFamily: 1,
    semanticPrefixes: ['background'],
  }
  const policySystem: DesignSystem = {
    ...healthSystem,
    textTokens: [
      ...healthSystem.textTokens,
      {
        ...healthSystem.textTokens[0],
        name: 'body/lg',
        fromIds: [],
        fontSize: 18,
      },
    ],
  }
  const policyReport = evaluateTokenPolicy(policySystem, strictPolicy)
  check(
    'policy reports every configured growth boundary without mutating the system',
    policyReport.findings.some((finding) => finding.rule === 'color-budget') &&
      policyReport.findings.some((finding) => finding.rule === 'semantic-budget') &&
      policyReport.findings.some((finding) => finding.rule === 'text-style-budget') &&
      policyReport.findings.some((finding) => finding.rule === 'color-family-budget') &&
      policyReport.findings.some((finding) => finding.rule === 'semantic-vocabulary'),
  )
  check(
    'policy metrics expose counts and limits without a composite score',
    policyReport.metrics.colorPrimitives.limit === 1 &&
      policyReport.metrics.textStyles.count === policySystem.textTokens.length &&
      !Object.keys(policyReport.metrics).some((key) => /score|grade|overall/i.test(key)),
  )
  const firstPolicyFinding = policyReport.findings[0]
  const policyWithException = addPolicyException(
    strictPolicy,
    firstPolicyFinding.rule,
    firstPolicyFinding.target,
    'Legacy system approved during migration.',
  )
  const exceptedReport = evaluateTokenPolicy(policySystem, policyWithException)
  check(
    'policy exceptions require a reason and downgrade only the addressed finding',
    exceptedReport.findings.find((finding) => finding.id === firstPolicyFinding.id)?.excepted === true &&
      exceptedReport.metrics.activeExceptions === 1 &&
      exceptedReport.findings.filter((finding) => finding.excepted).length === 1,
  )
  check(
    'removing an exception restores the warning',
    evaluateTokenPolicy(policySystem, removePolicyException(policyWithException, firstPolicyFinding.id)).findings.find(
      (finding) => finding.id === firstPolicyFinding.id,
    )?.excepted === false,
  )
  check(
    'policy fingerprint is deterministic across prefix and exception ordering',
    fingerprintTokenPolicy({
      ...policyWithException,
      semanticPrefixes: [...policyWithException.semanticPrefixes].reverse(),
      exceptions: [...policyWithException.exceptions].reverse(),
    }) === fingerprintTokenPolicy(policyWithException),
  )

  // --- deviation inbox -------------------------------------------------------
  const deviationInbox = buildDeviationInbox(healthSystem, healthInventory)
  check(
    'deviation inbox surfaces uncovered colors and text styles',
    deviationInbox.visible.some((item) => item.kind === 'new-color') &&
      deviationInbox.visible.some((item) => item.kind === 'new-text-style'),
  )
  const dismissedDeviation = deviationInbox.visible[0]
  const dismissedResolutions = dismissDeviation([], dismissedDeviation)
  const hiddenDeviationInbox = buildDeviationInbox(healthSystem, healthInventory, dismissedResolutions)
  check(
    'dismissed deviation stays hidden while its fingerprint is unchanged',
    !hiddenDeviationInbox.visible.some((item) => item.id === dismissedDeviation.id) && hiddenDeviationInbox.dismissed === 1,
  )
  const changedInventory: Inventory = {
    ...healthInventory,
    colors: healthInventory.colors.map((item) =>
      dismissedDeviation.kind === 'new-color' && dismissedDeviation.id.includes(item.hex.toLowerCase())
        ? { ...item, usage: { ...item.usage, fill: item.usage.fill + 1 } }
        : item,
    ),
    type: healthInventory.type.map((item) =>
      dismissedDeviation.kind === 'new-text-style' && dismissedDeviation.title.includes(item.fontFamily)
        ? { ...item, usage: item.usage + 1 }
        : item,
    ),
  }
  check(
    'dismissed deviation returns when its evidence changes',
    buildDeviationInbox(healthSystem, changedInventory, dismissedResolutions).visible.some((item) => item.id === dismissedDeviation.id),
  )
  check('restoring a deviation removes its saved resolution', restoreDeviation(dismissedResolutions, dismissedDeviation.id).length === 0)
  const duplicateRoleInbox = buildDeviationInbox(
    {
      ...healthSystem,
      semanticColors: [...healthSystem.semanticColors, { name: 'surface/duplicate', alias: healthSystem.semanticColors[0].alias }],
    },
    healthInventory,
  )
  check(
    'deviation inbox detects semantic roles with identical effective targets',
    duplicateRoleInbox.visible.some((item) => item.kind === 'duplicate-semantic-role'),
  )
  const operationalInventory: Inventory = {
    ...healthInventory,
    meta: {
      ...healthInventory.meta,
      bindings: { boundColorPaints: 2, unboundColorPaints: 3, boundTextSegments: 1, unboundTextSegments: 2 },
    },
    library: {
      colorVariables: [
        {
          id: 'managed-unused-color',
          name: 'legacy/unused',
          collection: 'Primitives',
          managed: true,
          hidden: true,
          modeValues: { Mode: '#123456' },
          used: 0,
        },
      ],
      textStyles: [
        {
          id: 'managed-unused-text',
          name: 'legacy/text',
          managed: true,
          remote: false,
          fontFamily: 'Inter',
          fontStyle: 'Regular',
          fontSize: 12,
          lineHeight: { unit: 'AUTO' },
          letterSpacing: { unit: 'PERCENT', value: 0 },
          textCase: 'ORIGINAL',
          textDecoration: 'NONE',
          used: 0,
        },
      ],
    },
  }
  const operationalInbox = buildDeviationInbox(policySystem, operationalInventory, [], policyReport)
  check(
    'deviation inbox unifies bindings, policy, and unused managed items',
    operationalInbox.visible.some((item) => item.kind === 'unbound-color') &&
      operationalInbox.visible.some((item) => item.kind === 'unbound-text') &&
      operationalInbox.visible.some((item) => item.kind === 'policy-limit') &&
      operationalInbox.visible.some((item) => item.kind === 'unused-managed-item'),
  )
  const uncoveredColor = deviationInbox.visible.find((item) => item.kind === 'new-color')
  const mappedColorSystem = uncoveredColor ? resolveDeviation(healthSystem, healthInventory, uncoveredColor, 'map') : healthSystem
  check(
    'mapping a color deviation attaches its source to an existing primitive',
    mappedColorSystem.colorPrimitives.some((item) => uncoveredColor?.sourceId && item.fromIds.includes(uncoveredColor.sourceId)),
  )
  const uncoveredText = deviationInbox.visible.find((item) => item.kind === 'new-text-style')
  const acceptedTextSystem = uncoveredText ? resolveDeviation(healthSystem, healthInventory, uncoveredText, 'accept') : healthSystem
  check(
    'accepting a text deviation creates a literal compatible Text Style token',
    acceptedTextSystem.textTokens.some((item) => uncoveredText?.sourceId && item.fromIds.includes(uncoveredText.sourceId)) &&
      validateSystem(acceptedTextSystem).length === 0,
  )
  const duplicateDeviation = duplicateRoleInbox.visible.find((item) => item.kind === 'duplicate-semantic-role')
  const mergedRoleSystem = duplicateDeviation
    ? resolveDeviation(
        {
          ...healthSystem,
          semanticColors: [...healthSystem.semanticColors, { name: 'surface/duplicate', alias: healthSystem.semanticColors[0].alias }],
        },
        healthInventory,
        duplicateDeviation,
        'merge',
      )
    : healthSystem
  check(
    'merging a duplicate-role deviation removes only redundant roles',
    mergedRoleSystem.semanticColors.length === healthSystem.semanticColors.length,
  )

  // --- existing-system reconciliation ---------------------------------------
  const reconciliationLibrary = {
    colorVariables: [
      {
        id: 'user-primitive-conflict',
        name: 'neutral/0',
        collection: 'Primitives',
        managed: false,
        hidden: false,
        modeValues: { Mode: '#ffffff' },
        used: 1,
      },
      {
        id: 'managed-primitive',
        name: 'neutral/0/lintsense',
        canonicalName: 'neutral/0',
        collection: 'Primitives',
        managed: true,
        hidden: true,
        modeValues: { Mode: '#ffffff' },
        used: 2,
      },
      {
        id: 'user-semantic-conflict',
        name: 'text/default',
        collection: 'Semantic',
        managed: false,
        hidden: false,
        modeValues: { Light: 'alias:user' },
        used: 1,
      },
      {
        id: 'managed-old',
        name: 'old/managed',
        collection: 'Primitives',
        managed: true,
        hidden: true,
        modeValues: { Mode: '#000000' },
        used: 0,
      },
      {
        id: 'legacy-font-size',
        name: 'font/size/md',
        collection: 'Primitives',
        managed: true,
        hidden: true,
        modeValues: { Mode: '16' },
        used: 0,
      },
      {
        id: 'user-legacy-font-size',
        name: 'font/size/user',
        collection: 'Primitives',
        managed: false,
        hidden: true,
        modeValues: { Mode: '18' },
        used: 0,
      },
    ],
    textStyles: [],
  }
  const reconciliationReport = buildReconciliationReport(healthSystem, reconciliationLibrary)
  check(
    'reconciliation reuses canonical managed items and preserves user name conflicts',
    reconciliationReport.items.some((item) => item.proposedName === 'neutral/0' && item.action === 'reuse') &&
      reconciliationReport.items.some((item) => item.proposedName === 'text/default' && item.action === 'rename-create') &&
      reconciliationReport.counts.deprecate >= 1,
  )
  const cleanupCandidates = legacyTypographyCleanupCandidates(reconciliationLibrary)
  check(
    'legacy cleanup includes only marked typography Variables',
    cleanupCandidates.length === 1 && cleanupCandidates[0].id === 'legacy-font-size',
  )

  // --- continuous manager ---------------------------------------------------
  const inventoryState = buildSnapshotInventoryState(healthInventory, 1)
  const baselineSnapshot = createSnapshot(healthSystem, [], new Date('2026-06-15T00:00:00.000Z'), healthInventory, 1)
  const unchangedContinuous = buildContinuousManagerReport(healthSystem, healthInventory, baselineSnapshot, {
    ...DEFAULT_TOKEN_POLICY,
    exceptions: [{ id: 'x', rule: 'color-budget', target: 'colors', reason: 'approved' }],
  })
  check(
    'continuous manager recognizes an unchanged approved inventory',
    baselineSnapshot.inventoryState?.fingerprint === inventoryState.fingerprint &&
      unchangedContinuous.unchanged &&
      unchangedContinuous.newColorFingerprints.length === 0,
  )
  const changedContinuous = buildContinuousManagerReport(
    healthSystem,
    {
      ...healthInventory,
      colors: healthInventory.colors.map((item, index) => (index === 0 ? { ...item, contexts: ['New component'] } : item)),
    },
    baselineSnapshot,
    DEFAULT_TOKEN_POLICY,
  )
  check(
    'continuous manager reports only new raw fingerprints and token trends',
    !changedContinuous.unchanged && changedContinuous.newColorFingerprints.length >= 1 && changedContinuous.tokenTrend.textStyles === 0,
  )
  const managerMessages: UIToPlugin[] = [
    { type: 'cancel-scan' },
    { type: 'preview-legacy-typography-cleanup' },
    { type: 'apply-legacy-typography-cleanup', ids: ['legacy-font-size'] },
  ]
  check(
    'manager message contract covers cancellation and previewed cleanup',
    managerMessages.map((message) => message.type).join(',') ===
      'cancel-scan,preview-legacy-typography-cleanup,apply-legacy-typography-cleanup',
  )

  // --- compact AI semantic review -------------------------------------------
  const aiReviewSystem: DesignSystem = {
    ...healthSystem,
    colorPrimitives: healthSystem.colorPrimitives.map((item, index) =>
      index === 1 ? { ...item, fromIds: [healthInventory.colors[0].id] } : { ...item },
    ),
    semanticColors: [{ name: 'palette/blue', alias: 'neutral/500' }],
  }
  const aiReviewInventory: Inventory = {
    ...healthInventory,
    colors: healthInventory.colors.map((item, index) => (index === 0 ? { ...item, contexts: ['Primary Button', 'CTA'] } : item)),
  }
  const aiPlan = buildAiReviewPlan(aiReviewSystem, aiReviewInventory, DEFAULT_TOKEN_POLICY)
  const allowedAiTarget = aiPlan.pendingItems[0]?.allowedRoles[0] ?? ''
  check(
    'compact AI plan sends only ambiguous roles with an allowlist',
    aiPlan.pendingItems.length === 1 && aiPlan.pendingItems[0].currentRole === 'palette/blue' && allowedAiTarget.length > 0,
  )
  const compactPrompt = buildAiReviewPrompt(aiPlan)
  check(
    'compact AI prompt omits the full design system and constrains role choices',
    compactPrompt.includes('"allowedRoles"') && !compactPrompt.includes('"colorPrimitives"') && !compactPrompt.includes('"textTokens"'),
  )
  const validAiDecision = parseAiReviewResponse(
    JSON.stringify({
      decisions: [
        {
          id: aiPlan.pendingItems[0].id,
          action: 'assign',
          target: allowedAiTarget,
          confidence: 0.93,
          reasonCode: 'primary-action-context',
        },
      ],
    }),
    aiPlan,
  )
  check('compact AI parser accepts an allowlisted decision', validAiDecision.ok)
  check(
    'compact AI parser rejects invented semantic roles',
    !parseAiReviewResponse(
      JSON.stringify({
        decisions: [
          {
            id: aiPlan.pendingItems[0].id,
            action: 'assign',
            target: 'invented/random',
            confidence: 0.9,
            reasonCode: 'invented-role',
          },
        ],
      }),
      aiPlan,
    ).ok,
  )
  const cachedAiReview = validAiDecision.ok ? cacheAiReviewDecisions([], aiPlan, validAiDecision.decisions) : []
  const cachedPlan = buildAiReviewPlan(aiReviewSystem, aiReviewInventory, DEFAULT_TOKEN_POLICY, cachedAiReview)
  check(
    'unchanged AI decisions are reused from the fingerprint cache',
    cachedPlan.pendingItems.length === 0 && cachedPlan.cachedDecisions.length === 1,
  )
  check(
    'unrelated policy budgets do not invalidate semantic AI decisions',
    buildAiReviewPlan(
      aiReviewSystem,
      aiReviewInventory,
      { ...DEFAULT_TOKEN_POLICY, maxTextStyles: DEFAULT_TOKEN_POLICY.maxTextStyles + 1 },
      cachedAiReview,
    ).cachedDecisions.length === 1,
  )
  check(
    'semantic vocabulary changes invalidate semantic AI decisions',
    buildAiReviewPlan(
      aiReviewSystem,
      aiReviewInventory,
      { ...DEFAULT_TOKEN_POLICY, semanticPrefixes: DEFAULT_TOKEN_POLICY.semanticPrefixes.filter((item) => item !== 'brand') },
      cachedAiReview,
    ).pendingItems.length === 1,
  )
  const changedAiReviewInventory: Inventory = {
    ...aiReviewInventory,
    colors: aiReviewInventory.colors.map((item, index) =>
      index === 0 ? { ...item, contexts: ['Secondary Link', 'Navigation Link'] } : item,
    ),
  }
  check(
    'changed AI evidence invalidates only the affected cache entry',
    buildAiReviewPlan(aiReviewSystem, changedAiReviewInventory, DEFAULT_TOKEN_POLICY, cachedAiReview).pendingItems.length === 1,
  )

  // --- developer-mode audit compatibility ------------------------------------
  check(
    'audit: a clean heuristic system has no errors',
    auditSystem(system, inv).every((f) => f.level !== 'error'),
  )
  const dangling: DesignSystem = { ...system, semanticColors: [...system.semanticColors, { name: 'brand/ghost', alias: 'does/not-exist' }] }
  check(
    'audit: flags a dangling semantic alias',
    auditSystem(dangling).some((f) => f.code === 'dangling-alias'),
  )
  const danglingDark: DesignSystem = {
    ...system,
    semanticColors: [{ name: 'background/canvas', alias: system.colorPrimitives[0].name, darkAlias: 'does/not-exist' }],
  }
  check(
    'audit: flags a dangling dark semantic alias',
    auditSystem(danglingDark).some((f) => f.code === 'dangling-alias'),
  )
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
  check(
    'audit: flags an invalid hex value',
    auditSystem(badHex).some((f) => f.code === 'bad-hex'),
  )
  const badAxis: DesignSystem = { ...system, textTokens: system.textTokens.map((t, i) => (i === 0 ? { ...t, sizeKey: 'zzz' } : t)) }
  check(
    'audit: flags a missing axis key',
    auditSystem(badAxis).some((f) => f.code === 'missing-size-key'),
  )
  const orphanInv: Inventory = {
    ...inv,
    colors: [...inv.colors, { id: 'cX', hex: '#abcabc', opacity: 1, usage: { fill: 1, stroke: 0, text: 0 }, samples: [], pages: [] }],
  }
  check(
    'audit: flags uncovered scanned colors',
    auditSystem(system, orphanInv).some((f) => f.code === 'uncovered-colors'),
  )

  console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
  process.exit(failed === 0 ? 0 : 1)
})()
