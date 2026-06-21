// The verdict's read-only summary helpers (src/v3/state/summary.ts): the
// consolidation headline and the placement evidence shown under each token. Pure
// derivations from the validated system + the original inventory.

import type { DesignSystem, Inventory } from '../src/shared/types'
import { colorEvidence, colorIndex, summarize, textEvidence, textIndex } from '../src/v3/state/summary'

function system(): DesignSystem {
  return {
    colorPrimitives: [
      { name: 'blue/500', value: '#2d6cdf', fromIds: ['c0', 'c1'] },
      { name: 'neutral/0', value: '#ffffff', fromIds: ['c2'] },
    ],
    semanticColors: [
      { name: 'brand/primary', alias: 'blue/500' },
      { name: 'background/canvas', alias: 'neutral/0' },
    ],
    fontFamilies: [{ key: 'inter', value: 'Inter' }],
    fontWeights: [{ key: 'regular', value: 'Regular' }],
    fontSizes: [{ key: 'md', value: 16 }],
    textTokens: [
      {
        name: 'body/md',
        fromIds: ['t0', 't1'],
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
}

const inventory: Inventory = {
  meta: { pageName: 'Demo', nodesScanned: 5, scope: 'page' },
  colors: [
    {
      id: 'c0',
      hex: '#2d6cdf',
      opacity: 1,
      usage: { fill: 5, stroke: 0, text: 0 },
      samples: [],
      roles: ['background', 'fill'],
      nearText: ['Submit'],
    },
    {
      id: 'c1',
      hex: '#2e6ce0',
      opacity: 1,
      usage: { fill: 2, stroke: 0, text: 0 },
      samples: [],
      roles: ['background'],
      nearText: ['Buy now'],
    },
    { id: 'c2', hex: '#ffffff', opacity: 1, usage: { fill: 9, stroke: 0, text: 0 }, samples: [], roles: ['background'] },
  ],
  type: [
    {
      id: 't0',
      fontFamily: 'Inter',
      fontStyle: 'Regular',
      fontSize: 16,
      lineHeight: { unit: 'AUTO' },
      letterSpacing: { unit: 'PERCENT', value: 0 },
      textCase: 'ORIGINAL',
      textDecoration: 'NONE',
      usage: 4,
      samples: [],
      roles: ['input'],
    },
    {
      id: 't1',
      fontFamily: 'Inter',
      fontStyle: 'Regular',
      fontSize: 16,
      lineHeight: { unit: 'AUTO' },
      letterSpacing: { unit: 'PERCENT', value: 0 },
      textCase: 'ORIGINAL',
      textDecoration: 'NONE',
      usage: 2,
      samples: [],
      roles: ['button'],
    },
  ],
}

export function runV3SummaryChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  const s = summarize(system())
  check('v3 summary: counts scanned colors folded into tokens', s.scannedColors === 3 && s.colorTokens === 2)
  check('v3 summary: counts scanned text folded into styles', s.scannedText === 2 && s.textTokens === 1)
  check('v3 summary: counts roles and a single default mode', s.roleTokens === 2 && s.modeCount === 1)

  const rawColors = colorIndex(inventory)
  const blue = colorEvidence(['c0', 'c1'], rawColors)
  check('v3 summary: color evidence ranks the dominant structural role first', blue.roles[0] === 'background')
  check('v3 summary: color evidence surfaces a nearby label', blue.near[0] === 'Submit')

  const rawText = textIndex(inventory)
  const body = textEvidence(['t0', 't1'], rawText)
  check('v3 summary: text evidence collects the element archetypes', body.includes('input') && body.includes('button'))

  check('v3 summary: missing inventory yields empty evidence', colorEvidence(['c0'], colorIndex(null)).roles.length === 0)
}
