// Pure-logic sanity checks runnable in Node (no figma APIs touched).
//
// V3 is the product, so the V3 phase runners (parse, scan, consult, draft,
// preview, apply) are the authoritative suite. This file adds a compact smoke
// pass over the core modules V3 and the sandbox still depend on (color math,
// clustering, the heuristic generator reached via naming, normalization, name
// validation, the prompt, and merge replay). The exhaustive manager-era tests
// were removed with the manager surface in M5.

import { contrastRatio, deltaE2000, hexToOklch } from '../src/core/color'
import { clusterAll } from '../src/core/cluster'
import { buildHeuristicSystem } from '../src/core/heuristic'
import { normalizeSystem } from '../src/core/normalize'
import { validateTokenName } from '../src/core/validate'
import { buildPrompt, parseSystem } from '../src/core/prompt'
import { fingerprintSystem, replayMergeSuggestions } from '../src/core/merge'
import { runV3ApplyChecks } from './v3-apply'
import { runV3ClipboardChecks } from './v3-clipboard'
import { runV3ConsultChecks } from './v3-consult'
import { runV3DraftChecks } from './v3-draft'
import { runV3ParseChecks } from './v3-parse'
import { runV3PlacementChecks } from './v3-placement'
import { runV3PreviewChecks } from './v3-preview'
import { runV3RefineChecks } from './v3-refine'
import { runV3ScanChecks } from './v3-scan'
import { runV3SettingsChecks } from './v3-settings'
import { runV3SummaryChecks } from './v3-summary'
import type { Inventory } from '../src/shared/types'

let failed = 0
function check(name: string, cond: boolean, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
  if (!cond) failed++
}

function approx(a: number, b: number, eps = 0.01) {
  return Math.abs(a - b) <= eps
}

// --- V3 product tests (the authoritative suite) -----------------------------
runV3ParseChecks(check)
runV3ScanChecks(check)
runV3DraftChecks(check)
runV3PreviewChecks(check)
runV3RefineChecks(check)
runV3PlacementChecks(check)
runV3SettingsChecks(check)
runV3SummaryChecks(check)

// A small fixture for the kept-core smoke checks below.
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
  ],
}

const VALID_REPLY =
  '{"colorPrimitives":[{"name":"blue/500","value":"#2d6cdf","fromIds":["c0"]}],"semanticColors":[{"name":"brand/primary","alias":"blue/500"}],"fontFamilies":[{"key":"inter","value":"Inter"}],"fontWeights":[{"key":"regular","value":"Regular"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","fromIds":["t1"],"familyKey":"inter","weightKey":"regular","sizeKey":"md"}]}'

;(async () => {
  // Async V3 runners.
  await runV3ConsultChecks(check)
  await runV3ApplyChecks(check)
  await runV3ClipboardChecks(check)

  // --- kept-core smoke --------------------------------------------------------
  check('color: ΔE identical = 0', approx(deltaE2000('#2d6cdf', '#2d6cdf'), 0))
  check('color: contrast black/white = 21', approx(contrastRatio('#000000', '#ffffff'), 21, 0.1))
  check('color: OKLCH white L ~1', approx(hexToOklch('#ffffff').l, 1, 0.02))

  const groups = await clusterAll(inv)
  check(
    'cluster: groups the two near blues',
    groups.some((group) => group.kind === 'color' && group.members.includes('c0') && group.members.includes('c1')),
  )

  const system = buildHeuristicSystem(inv, groups)
  check(
    'heuristic: emits a brand/primary semantic role',
    system.semanticColors.some((role) => role.name === 'brand/primary'),
  )
  check(
    'merge: a no-op replay reproduces the base fingerprint',
    fingerprintSystem(replayMergeSuggestions(system, new Set()).system) === fingerprintSystem(system),
  )

  check('validate: a clean token name passes', validateTokenName('body/md-semibold') === null)
  check('validate: spaces in a name are flagged', validateTokenName('brand primary') === 'spaces')

  check('prompt: parseSystem accepts a complete valid reply', parseSystem(VALID_REPLY).ok)
  check('prompt: buildPrompt produces a non-trivial prompt', buildPrompt(inv, []).length > 100)
  // Guard the V3 philosophy: the prompt must instruct consolidation, not the
  // manager-era "preserve every distinct value" that caused token sprawl.
  check(
    'prompt: instructs consolidation, not preservation',
    /CONSOLIDATE/.test(buildPrompt(inv, [])) && !/Preserve every distinct/.test(buildPrompt(inv, [])),
  )
  check(
    'prompt: instructs a small shared opacity scale, not one token per opacity',
    /opacity scale/i.test(buildPrompt(inv, [])) && !/emit BOTH as separate primitives/.test(buildPrompt(inv, [])),
  )
  // Placement-aware naming: the static rules teach the as:/near: hints, and a row
  // carrying placement evidence renders it into the inventory column.
  check(
    'prompt: teaches placement-aware naming (as:/near:)',
    /as:background/.test(buildPrompt(inv, [])) && /near:/.test(buildPrompt(inv, [])),
  )
  const placedPrompt = buildPrompt(
    {
      ...inv,
      colors: [
        {
          id: 'c0',
          hex: '#2d6cdf',
          opacity: 1,
          usage: { fill: 5, stroke: 0, text: 0 },
          samples: [],
          roles: ['background'],
          nearText: ['Submit'],
        },
      ],
    },
    [],
  )
  check(
    'prompt: renders structural placement hints in a color row',
    /as:background/.test(placedPrompt) && /near:"Submit"/.test(placedPrompt),
  )
  // The deterministic refine net snaps sizes and fixes text/background roles; the
  // prompt now names the same ramp and the absolute role rule so the model aligns.
  check('prompt: names the size ramp the system snaps onto', /12,14,16,18,20,24,28,32,40,48/.test(buildPrompt(inv, [])))
  check(
    'prompt: forbids naming a text color as background',
    /a text\/\* role/.test(buildPrompt(inv, [])) && /NEVER background or surface/.test(buildPrompt(inv, [])),
  )
  // Surface context: a text color's row carries on:<surface>, and the rule teaches
  // naming the on-* text variant from it (the white-text-on-dark fix).
  const surfacePrompt = buildPrompt(
    {
      ...inv,
      colors: [
        {
          id: 'c0',
          hex: '#ffffff',
          opacity: 1,
          usage: { fill: 0, stroke: 0, text: 9 },
          samples: [],
          roles: ['text'],
          onSurface: ['dark', 'brand'],
        },
      ],
    },
    [],
  )
  check('prompt: renders the surface a text sits on', /on:dark\/brand/.test(surfacePrompt))
  check(
    'prompt: teaches on-* text role naming from the surface',
    /text\/on-inverse/.test(buildPrompt(inv, [])) && /text\/on-brand/.test(buildPrompt(inv, [])),
  )

  const normalized = normalizeSystem({
    colorPrimitives: [
      { name: 'neutral/0', value: '#ffffff', fromIds: ['bg'] },
      { name: 'blue/500', value: '#2d6cdf', fromIds: ['link'] },
    ],
    semanticColors: [{ name: 'background/canvas', alias: 'neutral/0' }],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  })
  const aliases = new Set(normalized.semanticColors.map((role) => role.alias))
  check(
    'normalize: gives every primitive a semantic alias',
    normalized.colorPrimitives.every((primitive) => aliases.has(primitive.name)),
  )

  console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`)
  process.exit(failed === 0 ? 0 : 1)
})()
