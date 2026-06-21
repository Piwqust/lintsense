// Deterministic refinement of a validated AI system (src/v3/ai/refine.ts):
// integer font sizes, no fully-transparent cruft, and merge suggestions enriched
// with near-duplicate colors the model missed. None of this folds anything — it
// tidies values and ADDS reversible suggestions.

import type { DesignSystem, Inventory } from '../src/shared/types'
import { dropFullyTransparent, refineSystem, roundSizes } from '../src/v3/ai/refine'

function system(): DesignSystem {
  return {
    colorPrimitives: [
      { name: 'neutral/200', value: '#dddddd', fromIds: ['n200'] },
      { name: 'neutral/150', value: '#d9d9d9', fromIds: ['n150'] },
      { name: 'neutral/0-a0', value: '#ffffff00', fromIds: ['nt'] },
      { name: 'overlay/scrim', value: '#00000099', fromIds: ['sc'] },
    ],
    semanticColors: [
      { name: 'surface/subtle', alias: 'neutral/200' },
      { name: 'ghost/transparent', alias: 'neutral/0-a0' },
      { name: 'overlay/default', alias: 'overlay/scrim' },
    ],
    fontFamilies: [{ key: 'inter', value: 'Inter' }],
    fontWeights: [{ key: 'regular', value: 'Regular' }],
    fontSizes: [
      { key: 'xs', value: 10.4 },
      { key: 'md', value: 16 },
    ],
    textTokens: [
      {
        name: 'caption/xs',
        fromIds: ['tt0'],
        familyKey: 'inter',
        weightKey: 'regular',
        sizeKey: 'xs',
        fontFamily: 'Inter',
        fontStyle: 'Regular',
        fontSize: 10.4,
        lineHeight: { unit: 'AUTO' },
        letterSpacing: { unit: 'PERCENT', value: 0 },
      },
    ],
  }
}

const inventory: Inventory = {
  meta: { pageName: 'Demo', nodesScanned: 4, scope: 'page' },
  colors: [
    { id: 'n200', hex: '#dddddd', opacity: 1, usage: { fill: 30, stroke: 0, text: 0 }, samples: [] },
    { id: 'n150', hex: '#d9d9d9', opacity: 1, usage: { fill: 4, stroke: 0, text: 0 }, samples: [] },
    { id: 'nt', hex: '#ffffff', opacity: 0, usage: { fill: 1, stroke: 0, text: 0 }, samples: [] },
    { id: 'sc', hex: '#000000', opacity: 0.6, usage: { fill: 2, stroke: 0, text: 0 }, samples: [] },
  ],
  type: [
    {
      id: 'tt0',
      fontFamily: 'Inter',
      fontStyle: 'Regular',
      fontSize: 10.4,
      lineHeight: { unit: 'AUTO' },
      letterSpacing: { unit: 'PERCENT', value: 0 },
      textCase: 'ORIGINAL',
      textDecoration: 'NONE',
      usage: 5,
      samples: [],
    },
  ],
}

export function runV3RefineChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  // Sizes round to whole pixels (no decimals) in both the axis and the token.
  const rounded = roundSizes(system())
  check('v3 refine: font-size axis rounds to a whole number', rounded.fontSizes.find((s) => s.key === 'xs')?.value === 10)
  check('v3 refine: text-token literal size rounds to a whole number', rounded.textTokens[0].fontSize === 10)

  // Fully-transparent primitives (and their roles) are dropped; partial alpha stays.
  const cleaned = dropFullyTransparent(system())
  check('v3 refine: a fully-transparent primitive is dropped', !cleaned.colorPrimitives.some((p) => p.name === 'neutral/0-a0'))
  check('v3 refine: the role aliasing it is dropped', !cleaned.semanticColors.some((s) => s.name === 'ghost/transparent'))
  check(
    'v3 refine: a partially-transparent overlay is kept',
    cleaned.colorPrimitives.some((p) => p.name === 'overlay/scrim'),
  )

  // Enrichment offers to merge the two near-identical neutrals the model emitted
  // as separate steps (into the more-used one), reversibly.
  const refined = refineSystem(system(), inventory)
  const nearColor = (refined.suggestedMerges ?? []).find(
    (merge) => merge.kind === 'color' && merge.into === 'neutral/200' && merge.from.includes('neutral/150'),
  )
  check('v3 refine: near-identical neutrals get a reversible merge suggestion', !!nearColor)
  check(
    'v3 refine: refine still drops transparent and rounds sizes',
    !refined.colorPrimitives.some((p) => p.name === 'neutral/0-a0') && refined.textTokens[0].fontSize === 10,
  )
  check(
    'v3 refine: nothing is folded — both near neutrals remain in the base',
    refined.colorPrimitives.some((p) => p.name === 'neutral/200') && refined.colorPrimitives.some((p) => p.name === 'neutral/150'),
  )
}
