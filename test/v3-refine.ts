// Deterministic refinement of a validated AI system (src/v3/ai/refine.ts):
// integer font sizes, no fully-transparent cruft, and merge suggestions enriched
// with near-duplicate colors the model missed. None of this folds anything — it
// tidies values and ADDS reversible suggestions.

import type { DesignSystem, Inventory } from '../src/shared/types'
import { correctRoles, dropFullyTransparent, refineSystem, roundSizes, snapSizesToRamp, snapToRamp } from '../src/v3/ai/refine'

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

  // --- size snapping onto the Designer UI ramp -------------------------------
  check('v3 refine: 15 snaps to 16', snapToRamp(15) === 16)
  check('v3 refine: 17 snaps to 18', snapToRamp(17) === 18)
  check('v3 refine: 19 snaps to 20', snapToRamp(19) === 20)
  check('v3 refine: 21 snaps to 20', snapToRamp(21) === 20)
  check('v3 refine: 30 snaps to 32', snapToRamp(30) === 32)
  check('v3 refine: a fractional size snaps to a whole step', snapToRamp(10.4) === 10)
  check('v3 refine: a very large size rounds to the nearest 8', snapToRamp(70) === 72)

  // The size axis collapses when several keys snap to the same value, and tokens
  // repoint to the surviving key (names untouched).
  const base = system()
  const snapped = snapSizesToRamp({
    ...base,
    fontSizes: [
      { key: 'a', value: 15 },
      { key: 'b', value: 16 },
      { key: 'c', value: 30 },
    ],
    textTokens: [
      { ...base.textTokens[0], name: 'body/a', sizeKey: 'a', fontSize: 15 },
      { ...base.textTokens[0], name: 'body/b', sizeKey: 'b', fontSize: 16 },
      { ...base.textTokens[0], name: 'heading/c', sizeKey: 'c', fontSize: 30 },
    ],
  })
  check('v3 refine: keys that snap together collapse the size axis', snapped.fontSizes.length === 2)
  check('v3 refine: a collapsed token repoints to the surviving key', snapped.textTokens.find((t) => t.name === 'body/b')?.sizeKey === 'a')
  check(
    'v3 refine: snapped tokens carry the ramp size',
    snapped.textTokens.find((t) => t.name === 'body/a')?.fontSize === 16 &&
      snapped.textTokens.find((t) => t.name === 'heading/c')?.fontSize === 32,
  )

  // --- conservative role correction (text <-> background) --------------------
  const roleSystem: DesignSystem = {
    colorPrimitives: [
      { name: 'neutral/900', value: '#1a1a1a', fromIds: ['tx1', 'tx2'] },
      { name: 'blue/500', value: '#2d6cdf', fromIds: ['bz1'] },
    ],
    semanticColors: [
      { name: 'background/canvas', alias: 'neutral/900' }, // wrong: painted on text
      { name: 'brand/primary', alias: 'blue/500' }, // a brand color used on a button bg
    ],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  }
  const roleInventory: Inventory = {
    meta: { pageName: 'Demo', nodesScanned: 3, scope: 'page' },
    colors: [
      { id: 'tx1', hex: '#1a1a1a', opacity: 1, usage: { fill: 0, stroke: 0, text: 9 }, samples: [], roles: ['text'] },
      { id: 'tx2', hex: '#1a1a1a', opacity: 1, usage: { fill: 0, stroke: 0, text: 7 }, samples: [], roles: ['text'] },
      { id: 'bz1', hex: '#2d6cdf', opacity: 1, usage: { fill: 5, stroke: 0, text: 0 }, samples: [], roles: ['background'] },
    ],
    type: [],
  }
  const corrected = correctRoles(roleSystem, roleInventory)
  check(
    'v3 refine: a text color named background is re-grouped to text',
    corrected.semanticColors.some((s) => s.name.startsWith('text/')) &&
      !corrected.semanticColors.some((s) => s.name === 'background/canvas'),
  )
  check(
    'v3 refine: a brand role on a background-used color is left untouched',
    corrected.semanticColors.some((s) => s.name === 'brand/primary'),
  )
  check(
    'v3 refine: role correction is a no-op without placement evidence',
    correctRoles(system(), inventory).semanticColors.some((s) => s.name === 'surface/subtle'),
  )

  // --- text variant from the surface (the white-text-named-muted bug) --------
  const whiteText: DesignSystem = {
    colorPrimitives: [{ name: 'neutral/0', value: '#ffffff', fromIds: ['w1', 'w2'] }],
    semanticColors: [{ name: 'text/muted', alias: 'neutral/0' }],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  }
  const onDark: Inventory = {
    meta: { pageName: 'Demo', nodesScanned: 2, scope: 'page' },
    colors: [
      { id: 'w1', hex: '#ffffff', opacity: 1, usage: { fill: 0, stroke: 0, text: 6 }, samples: [], roles: ['text'], onSurface: ['dark'] },
      { id: 'w2', hex: '#ffffff', opacity: 1, usage: { fill: 0, stroke: 0, text: 4 }, samples: [], roles: ['text'], onSurface: ['dark'] },
    ],
    type: [],
  }
  check(
    'v3 refine: white text mislabeled muted becomes on-inverse on a dark surface',
    correctRoles(whiteText, onDark).semanticColors[0].name === 'text/on-inverse',
  )
  const onBrand: Inventory = { ...onDark, colors: onDark.colors.map((c) => ({ ...c, onSurface: ['dark', 'brand'] })) }
  check(
    'v3 refine: white text on a brand surface becomes on-brand',
    correctRoles(whiteText, onBrand).semanticColors[0].name === 'text/on-brand',
  )

  // A genuine mid-tone muted grey text is NOT extreme lightness, so it is kept.
  const greyText: DesignSystem = {
    colorPrimitives: [{ name: 'neutral/500', value: '#808080', fromIds: ['g1'] }],
    semanticColors: [{ name: 'text/muted', alias: 'neutral/500' }],
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  }
  const greyInv: Inventory = {
    meta: { pageName: 'Demo', nodesScanned: 1, scope: 'page' },
    colors: [
      { id: 'g1', hex: '#808080', opacity: 1, usage: { fill: 0, stroke: 0, text: 5 }, samples: [], roles: ['text'], onSurface: ['light'] },
    ],
    type: [],
  }
  check(
    'v3 refine: a genuine mid-tone muted grey text is left untouched',
    correctRoles(greyText, greyInv).semanticColors[0].name === 'text/muted',
  )

  // --- flags gate both passes ------------------------------------------------
  const offRamp = (): DesignSystem => ({
    ...base,
    fontSizes: [{ key: 'md', value: 15 }],
    textTokens: [{ ...base.textTokens[0], sizeKey: 'md', fontSize: 15 }],
  })
  check(
    'v3 refine: snapSizes:false keeps off-ramp sizes',
    refineSystem(offRamp(), inventory, { snapSizes: false, correctRoles: false }).textTokens[0].fontSize === 15,
  )
  check(
    'v3 refine: snapSizes:true snaps them onto the ramp',
    refineSystem(offRamp(), inventory, { snapSizes: true, correctRoles: false }).textTokens[0].fontSize === 16,
  )

  // Semantic coverage: a primitive the model gave NO role gets one after refine, so
  // every bound layer can reach a semantic token (not a bare primitive).
  const uncovered: DesignSystem = {
    colorPrimitives: [
      { name: 'neutral/0', value: '#ffffff', fromIds: [] },
      { name: 'blue/500', value: '#2d6cdf', fromIds: [] },
    ],
    semanticColors: [{ name: 'brand/primary', alias: 'blue/500' }], // neutral/0 has no role
    fontFamilies: [],
    fontWeights: [],
    fontSizes: [],
    textTokens: [],
  }
  const fullyCovered = refineSystem(uncovered, inventory)
  check(
    'v3 refine: every primitive has a semantic role after refine',
    fullyCovered.colorPrimitives.every((p) => fullyCovered.semanticColors.some((s) => s.alias === p.name)),
  )
}
