// Placement reasoning — pure logic, no figma APIs (so it is unit-tested and runs
// in both the sandbox extractor and the prompt builder). It turns structural facts
// gathered while walking the canvas into compact, ranked hints about WHERE a value
// actually sits: what kind of element it is on (button, card, input…) and what
// structural job a paint does (background, border, icon…). These hints let the AI
// name a value by purpose even when the layer name is generic ("Rectangle 5"), and
// let it explain why one role fits the placement better than another.

import { hexToOklch } from './color'

/** The structural job a single paint does, inferred from the node's geometry. */
export type StructuralRole = 'background' | 'surface' | 'border' | 'text' | 'icon' | 'fill'

/** A recognizable UI element kind, inferred from a node's name and its ancestors. */
export type Archetype =
  | 'button'
  | 'input'
  | 'card'
  | 'nav'
  | 'tab'
  | 'chip'
  | 'badge'
  | 'modal'
  | 'list'
  | 'link'
  | 'banner'
  | 'avatar'
  | 'icon'

/** Geometric facts about the node a paint is on (gathered in the sandbox). */
export interface ColorPlacementFacts {
  /** Which paint channel this is. */
  paintRole: 'fill' | 'stroke' | 'text' | 'gradient'
  /** Figma node type, e.g. 'FRAME', 'RECTANGLE', 'VECTOR'. */
  nodeType: string
  /** The node's parent is the PAGE (a page-level frame/section). */
  topLevel: boolean
  /** The node has children (it is a frame / group / component, not a leaf). */
  container: boolean
  /** The node covers a large area — background-sized rather than control-sized. */
  bigArea: boolean
}

const ICON_TYPES = /^(VECTOR|STAR|POLYGON|LINE|BOOLEAN_OPERATION)$/
const SURFACE_TYPES = /^(FRAME|COMPONENT|COMPONENT_SET|INSTANCE|GROUP|SECTION)$/
const FILLABLE_SURFACE = /^(FRAME|COMPONENT|COMPONENT_SET|INSTANCE|GROUP|SECTION|RECTANGLE)$/

/**
 * The structural role a single paint plays, from the geometry of its node:
 * strokes are borders, text fills are text, small vector fills are icons; a fill on
 * a page-level or large surface reads as a background, a fill on a smaller
 * container as a surface, and anything else as a generic fill.
 */
export function structuralColorRole(f: ColorPlacementFacts): StructuralRole {
  if (f.paintRole === 'stroke') return 'border'
  if (f.paintRole === 'text') return 'text'
  // A gradient fill falls through to the geometry checks on purpose: a gradient
  // hero IS a background and a gradient icon IS an icon, so it is role-tagged by
  // where it sits (unlike brand/usage scoring, which excludes gradient stops).
  if (ICON_TYPES.test(f.nodeType) && !f.container) return 'icon'
  if ((f.topLevel || f.bigArea) && FILLABLE_SURFACE.test(f.nodeType)) return 'background'
  if (f.container && SURFACE_TYPES.test(f.nodeType)) return 'surface'
  return 'fill'
}

// Most-specific rule first: a "Primary Button" must read as a button, not a banner,
// and a "Search input" as an input. Matched against a node's own name joined with
// every meaningful ancestor name.
const ARCHETYPE_RULES: [RegExp, Archetype][] = [
  [/button|\bbtn\b|\bcta\b/, 'button'],
  [/input|field|textarea|\bsearch\b|select|dropdown|combobox|picker/, 'input'],
  [/\btab\b|segment(ed)?/, 'tab'],
  [/chip|pill/, 'chip'],
  [/badge|\btag\b|status.?dot/, 'badge'],
  [/avatar|profile.?pic/, 'avatar'],
  [/modal|dialog|\bsheet\b|popover|drawer|tooltip/, 'modal'],
  [/\bnav\b|navbar|menu|sidebar|toolbar|breadcrumb|tabbar/, 'nav'],
  [/\bcard\b|tile\b/, 'card'],
  [/\blist\b|table|\brow\b|\bcell\b|listitem/, 'list'],
  [/link|hyperlink|anchor/, 'link'],
  [/banner|hero|jumbotron/, 'banner'],
  [/\bicon\b|glyph/, 'icon'],
]

/** The element archetype implied by any of the given names (a node's own name plus
 *  its ancestors). undefined when nothing recognizable matches. */
export function archetypeFromNames(names: readonly string[]): Archetype | undefined {
  const s = names.join(' ').toLowerCase()
  if (!s.trim()) return undefined
  for (const [re, archetype] of ARCHETYPE_RULES) if (re.test(s)) return archetype
  return undefined
}

/** Rank repeated tags by frequency (desc), breaking ties by first appearance, and
 *  return the top `keep`. Empty strings are ignored. Used to fold many per-usage
 *  observations into the couple of dominant hints worth sending to the model. */
export function rankTags(tags: readonly string[], keep = 2): string[] {
  const counts = new Map<string, number>()
  const firstSeen = new Map<string, number>()
  tags.forEach((t, i) => {
    if (!t) return
    counts.set(t, (counts.get(t) ?? 0) + 1)
    if (!firstSeen.has(t)) firstSeen.set(t, i)
  })
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || firstSeen.get(a)! - firstSeen.get(b)!).slice(0, keep)
}

/**
 * Classify the SURFACE a text sits on, so the model (and the deterministic net) can
 * name on-* text roles by what is behind the text rather than by the text's own hue.
 * Returns the surface tone ('dark' | 'light') plus 'brand' when the surface is a
 * saturated, non-neutral color — so white text on a dark blue button reads as
 * on:dark/brand → text/on-brand, while white text on a near-black card reads as
 * on:dark → text/on-inverse. The 0.04 chroma cut matches the neutral threshold used
 * elsewhere (heuristic/naming), and 0.5 OKLCH lightness splits dark from light.
 */
export function surfaceTags(bgHex: string): string[] {
  const { l, c } = hexToOklch(bgHex)
  const tags = [l < 0.5 ? 'dark' : 'light']
  if (c >= 0.04) tags.push('brand')
  return tags
}
