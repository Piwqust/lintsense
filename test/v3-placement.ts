// Placement reasoning (src/core/placement.ts) — the pure logic behind the
// context-aware extraction. It turns structural facts into ranked role hints so the
// AI can name a value by WHERE it sits, not just its hue/size. The figma-walking
// part lives in the sandbox (human-tested); these checks pin the decisions.

import { archetypeFromNames, rankTags, structuralColorRole, surfaceTags, type ColorPlacementFacts } from '../src/core/placement'

const facts = (over: Partial<ColorPlacementFacts>): ColorPlacementFacts => ({
  paintRole: 'fill',
  nodeType: 'RECTANGLE',
  topLevel: false,
  container: false,
  bigArea: false,
  ...over,
})

export function runV3PlacementChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  // --- structuralColorRole: a paint's job from geometry --------------------
  check('v3 placement: a stroke is a border', structuralColorRole(facts({ paintRole: 'stroke' })) === 'border')
  check('v3 placement: a text fill is text', structuralColorRole(facts({ paintRole: 'text' })) === 'text')
  check('v3 placement: a small vector fill is an icon', structuralColorRole(facts({ nodeType: 'VECTOR' })) === 'icon')
  check(
    'v3 placement: a page-level frame fill is a background',
    structuralColorRole(facts({ nodeType: 'FRAME', topLevel: true, container: true })) === 'background',
  )
  check(
    'v3 placement: a large rectangle fill is a background',
    structuralColorRole(facts({ nodeType: 'RECTANGLE', bigArea: true })) === 'background',
  )
  check(
    'v3 placement: a nested container fill is a surface',
    structuralColorRole(facts({ nodeType: 'FRAME', container: true })) === 'surface',
  )
  check('v3 placement: a plain leaf fill is a generic fill', structuralColorRole(facts({})) === 'fill')

  // --- archetypeFromNames: the element kind from the ancestor chain --------
  check('v3 placement: a Submit button reads as a button', archetypeFromNames(['Submit', 'Primary Button']) === 'button')
  check('v3 placement: a search field reads as an input', archetypeFromNames(['Search field']) === 'input')
  check('v3 placement: a card reads as a card', archetypeFromNames(['Product Card']) === 'card')
  check('v3 placement: most-specific wins (button before card)', archetypeFromNames(['Button', 'Card']) === 'button')
  check('v3 placement: a generic name matches no archetype', archetypeFromNames(['Rectangle 5']) === undefined)
  check('v3 placement: an empty chain matches no archetype', archetypeFromNames([]) === undefined)

  // --- rankTags: fold many observations into the dominant few --------------
  check(
    'v3 placement: rankTags orders by frequency',
    JSON.stringify(rankTags(['fill', 'border', 'fill', 'fill'])) === JSON.stringify(['fill', 'border']),
  )
  check(
    'v3 placement: rankTags breaks ties by first appearance',
    JSON.stringify(rankTags(['a', 'b', 'a', 'b', 'c'], 2)) === JSON.stringify(['a', 'b']),
  )
  check('v3 placement: rankTags ignores empty strings', JSON.stringify(rankTags(['', 'x', ''])) === JSON.stringify(['x']))
  check('v3 placement: rankTags honors the keep limit', JSON.stringify(rankTags(['a', 'b', 'c'], 1)) === JSON.stringify(['a']))

  // --- surfaceTags: what a text sits on, for naming on-* text roles ---------
  check('v3 placement: a near-black surface is dark', JSON.stringify(surfaceTags('#111111')) === JSON.stringify(['dark']))
  check('v3 placement: a white surface is light', JSON.stringify(surfaceTags('#ffffff')) === JSON.stringify(['light']))
  check('v3 placement: a saturated surface is tagged brand', surfaceTags('#2d6cdf').includes('brand'))
  check('v3 placement: a mid grey surface is not brand', !surfaceTags('#808080').includes('brand'))
  check(
    'v3 placement: a dark saturated surface is both dark and brand',
    surfaceTags('#0a1a4f').includes('dark') && surfaceTags('#0a1a4f').includes('brand'),
  )
}
