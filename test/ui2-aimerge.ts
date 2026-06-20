// Pure checks for the compact AI merge curation (src/core/aiMerge.ts). These
// exercise the never-trust-blind contract the model output must pass: the plan
// only offers structurally applicable suggestions, the prompt carries no full
// document, and the parser rejects invented ids, duplicates, bad booleans,
// out-of-range confidence, and malformed reason codes. Decisions fold onto the
// reversible merge-selection set, and the fingerprint cache reuses unchanged
// decisions. Runs inside the existing sanity runner (no new framework).

import {
  applyAiMergeDecisions,
  buildAiMergePlan,
  buildAiMergePrompt,
  cacheAiMergeDecisions,
  parseAiMergeResponse,
} from '../src/core/aiMerge'
import type { DesignSystem, Inventory } from '../src/shared/types'

type Check = (name: string, cond: boolean, detail?: string) => void

function systemFixture(): DesignSystem {
  return {
    colorPrimitives: [
      { name: 'blue/500', value: '#0a7cff', fromIds: ['c1'] },
      { name: 'blue/600', value: '#0a78f5', fromIds: ['c2'] },
      { name: 'red/500', value: '#ff3b3b', fromIds: ['c3'] },
      { name: 'neutral/0', value: '#ffffff', fromIds: ['c4'] },
    ],
    semanticColors: [
      { name: 'brand/primary', alias: 'blue/500' },
      { name: 'background/canvas', alias: 'neutral/0' },
    ],
    fontFamilies: [{ key: 'sans', value: 'Inter' }],
    fontWeights: [{ key: 'regular', value: 'Regular' }],
    fontSizes: [{ key: 'md', value: 16 }],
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
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
      },
    ],
    suggestedMerges: [
      {
        id: 's0',
        kind: 'color',
        from: ['blue/600'],
        into: 'blue/500',
        rationale: 'near blue',
        tier: 'recommended',
        defaultSelected: false,
      },
      // s1 cannot fold: the destination primitive does not exist.
      { id: 's1', kind: 'color', from: ['red/500'], into: 'ghost/500', rationale: 'phantom', tier: 'optional' },
    ],
  }
}

function inventoryFixture(): Inventory {
  return {
    meta: { pageName: 'Page 1', nodesScanned: 10, scope: 'page' },
    colors: [
      { id: 'c1', hex: '#0a7cff', opacity: 1, usage: { fill: 8, stroke: 0, text: 0 }, samples: ['Button'], contexts: ['Button'] },
      { id: 'c2', hex: '#0a78f5', opacity: 1, usage: { fill: 2, stroke: 0, text: 0 }, samples: ['Link'], contexts: ['Link'] },
      { id: 'c3', hex: '#ff3b3b', opacity: 1, usage: { fill: 1, stroke: 0, text: 0 }, samples: ['Error'], contexts: ['Error'] },
      { id: 'c4', hex: '#ffffff', opacity: 1, usage: { fill: 9, stroke: 0, text: 0 }, samples: ['Bg'], contexts: ['Canvas'] },
    ],
    type: [],
  }
}

export function runAiMergeChecks(check: Check): void {
  const system = systemFixture()
  const inventory = inventoryFixture()
  const plan = buildAiMergePlan(system, inventory)

  // Only structurally applicable suggestions are AI-decidable; the phantom is blocked.
  check('aimerge: plan offers only foldable suggestions', plan.allItems.length === 1 && plan.allItems[0].id === 's0')
  check('aimerge: plan lists the un-foldable suggestion as blocked', plan.blockedIds.includes('s1'))
  check('aimerge: item carries combined usage evidence', plan.allItems[0].usage === 10)
  check('aimerge: item contexts are sampled from the involved sources', plan.allItems[0].contexts.includes('Button'))

  // The prompt never embeds the full design system (no primitive hex bodies, no
  // semantic alias table) — only the compact suggestion evidence.
  const prompt = buildAiMergePrompt(plan)
  check('aimerge: prompt omits the full system', !prompt.includes('semanticColors') && !prompt.includes('colorPrimitives'))
  check('aimerge: prompt includes the decidable id', prompt.includes('s0'))

  // Valid reply parses; decisions fold onto the selection set.
  const ok = parseAiMergeResponse('{"decisions":[{"id":"s0","apply":true,"confidence":0.9,"reasonCode":"near-duplicate"}]}', plan)
  check('aimerge: parser accepts a well-formed decision', ok.ok === true && ok.ok && ok.decisions[0].apply === true)
  if (ok.ok) {
    const selected = applyAiMergeDecisions(new Set<string>(), ok.decisions)
    check('aimerge: apply=true selects the suggestion', selected.has('s0'))
    const cleared = applyAiMergeDecisions(new Set(['s0']), [{ id: 's0', apply: false, confidence: 0.5, reasonCode: 'distinct-usage' }])
    check('aimerge: apply=false clears the suggestion', !cleared.has('s0'))
  }

  // The parser rejects every malformed shape.
  check(
    'aimerge: rejects an invented id',
    parseAiMergeResponse('{"decisions":[{"id":"s9","apply":true,"confidence":0.5,"reasonCode":"x"}]}', plan).ok === false,
  )
  check(
    'aimerge: rejects a non-boolean apply',
    parseAiMergeResponse('{"decisions":[{"id":"s0","apply":"yes","confidence":0.5,"reasonCode":"x"}]}', plan).ok === false,
  )
  check(
    'aimerge: rejects out-of-range confidence',
    parseAiMergeResponse('{"decisions":[{"id":"s0","apply":true,"confidence":2,"reasonCode":"x"}]}', plan).ok === false,
  )
  check(
    'aimerge: rejects a non-kebab reason code',
    parseAiMergeResponse('{"decisions":[{"id":"s0","apply":true,"confidence":0.5,"reasonCode":"Not Kebab"}]}', plan).ok === false,
  )
  check(
    'aimerge: rejects duplicate decisions for one id',
    parseAiMergeResponse(
      '{"decisions":[{"id":"s0","apply":true,"confidence":0.5,"reasonCode":"a"},{"id":"s0","apply":false,"confidence":0.5,"reasonCode":"b"}]}',
      plan,
    ).ok === false,
  )

  // The cache reuses an unchanged decision by evidence fingerprint, so the next
  // plan moves it out of pendingItems.
  if (ok.ok) {
    const cache = cacheAiMergeDecisions([], plan, ok.decisions)
    const cachedPlan = buildAiMergePlan(system, inventory, cache)
    check(
      'aimerge: cached decisions skip re-sending unchanged items',
      cachedPlan.pendingItems.length === 0 && cachedPlan.cachedDecisions.length === 1,
    )
    check('aimerge: cached decision preserves the apply choice', cachedPlan.cachedDecisions[0].apply === true)
  }
}
