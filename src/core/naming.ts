// The naming brain — global scale/vocabulary presets + per-token name candidates.
// Pure logic (no figma APIs), unit-tested. Used by the heuristic generator, the
// ramps, the dark-mode derivation, the AI prompt, and the Refine name picker.
//
// Imports colorFamily / context matchers from heuristic.ts; heuristic.ts imports
// scaleStep/scaleLadder from here. The cycle is value-safe — every binding is used
// at call time, never at module-evaluation time.

import { hexToOklch } from './color'
import { colorRoleFromContext, roleFromContext } from './heuristic'

// --- global presets ---------------------------------------------------------

export type Scale = 'tailwind' | 'numeric' | 'radix'
export interface NamingPreset {
  scale: Scale
  neutralFamily: string // 'neutral' | 'gray' | 'slate' | 'zinc' | 'stone'
}
export const DEFAULT_NAMING: NamingPreset = { scale: 'tailwind', neutralFamily: 'neutral' }
export const NEUTRAL_FAMILIES = ['neutral', 'gray', 'slate', 'zinc', 'stone'] as const

// Each scale maps an OKLCH lightness to a step LABEL. Stops are [minLightness,
// label] descending; `darkest` is the floor; tailwind also has white/black
// neutral ends. Labels are always digits, so existing `/(\d+)/` parsing and the
// opacity-suffix logic keep working across scales.
const STOPS: Record<Scale, { stops: [number, string][]; darkest: string; whiteNeutral?: string; blackNeutral?: string }> = {
  tailwind: {
    stops: [
      [0.95, '50'],
      [0.9, '100'],
      [0.82, '200'],
      [0.74, '300'],
      [0.66, '400'],
      [0.58, '500'],
      [0.5, '600'],
      [0.42, '700'],
      [0.33, '800'],
      [0.22, '900'],
    ],
    darkest: '950',
    whiteNeutral: '0',
    blackNeutral: '1000',
  },
  numeric: {
    stops: [
      [0.92, '100'],
      [0.84, '200'],
      [0.74, '300'],
      [0.64, '400'],
      [0.54, '500'],
      [0.44, '600'],
      [0.34, '700'],
      [0.22, '800'],
    ],
    darkest: '900',
  },
  radix: {
    stops: [
      [0.97, '1'],
      [0.94, '2'],
      [0.9, '3'],
      [0.85, '4'],
      [0.79, '5'],
      [0.72, '6'],
      [0.64, '7'],
      [0.55, '8'],
      [0.45, '9'],
      [0.35, '10'],
      [0.24, '11'],
    ],
    darkest: '12',
  },
}

/** Map an OKLCH lightness (0..1) to a step label on the chosen scale. With
 *  scale='tailwind' this reproduces the original lightnessStep exactly. */
export function scaleStep(l: number, neutral: boolean, scale: Scale = 'tailwind'): string {
  const def = STOPS[scale]
  if (neutral) {
    if (def.whiteNeutral && l >= 0.99) return def.whiteNeutral
    if (def.blackNeutral && l <= 0.05) return def.blackNeutral
  }
  for (const [min, label] of def.stops) if (l >= min) return label
  return def.darkest
}

/** Ordered list of every step label on a scale (lightest→darkest), for the
 *  collision-nudge that keeps a name on the scale instead of suffixing "-2". */
export function scaleLadder(scale: Scale, neutral: boolean): string[] {
  const def = STOPS[scale]
  const out: string[] = []
  if (neutral && def.whiteNeutral) out.push(def.whiteNeutral)
  for (const [, label] of def.stops) out.push(label)
  out.push(def.darkest)
  if (neutral && def.blackNeutral) out.push(def.blackNeutral)
  return out
}

// --- per-token name candidates ----------------------------------------------
// Each generator returns the CURRENT name first, then deduped alternatives, so
// picking the first entry is a no-op and the rest are genuine choices.

const dedupe = (xs: string[]) => [...new Set(xs.filter(Boolean))]

/** Hue → chromatic family, mirroring colorFamily's thresholds (hue only). */
function hueFamily(h: number): string {
  if (h < 20 || h >= 335) return 'pink'
  if (h < 45) return 'red'
  if (h < 65) return 'orange'
  if (h < 90) return 'amber'
  if (h < 110) return 'yellow'
  if (h < 165) return 'green'
  if (h < 205) return 'teal'
  if (h < 255) return 'blue'
  if (h < 285) return 'indigo'
  return 'violet'
}

/** Plausible family names for a color: the neutral synonyms for a gray, or the
 *  primary hue plus a neighbor when the hue sits near a band edge (so a blue that
 *  is almost indigo offers both). */
export function familyCandidates(hex: string): string[] {
  const { c, h } = hexToOklch(hex)
  if (c < 0.04) return [...NEUTRAL_FAMILIES]
  const primary = hueFamily(h)
  return dedupe([primary, hueFamily((h + 348) % 360), hueFamily((h + 12) % 360)])
}

/** Alternative names for a color PRIMITIVE, varying the family but keeping the
 *  step (and any -a{pct} opacity suffix). */
export function primitiveNameCandidates(name: string, hex: string): string[] {
  const slash = name.indexOf('/')
  const family = slash === -1 ? name : name.slice(0, slash)
  const rest = slash === -1 ? '' : name.slice(slash + 1)
  const fams = familyCandidates(hex)
  const ordered = [family, ...fams.filter((f) => f !== family)]
  return dedupe([name, ...ordered.map((f) => (rest ? `${f}/${rest}` : f))])
}

const SEM_SYNONYMS: Record<string, string[]> = {
  brand: ['brand', 'action', 'accent', 'interactive'],
  background: ['background', 'surface', 'bg'],
  surface: ['surface', 'background', 'layer'],
  text: ['text', 'content', 'foreground'],
  border: ['border', 'outline', 'divider'],
  icon: ['icon', 'glyph'],
  feedback: ['feedback', 'status'],
  link: ['text', 'interactive'],
  accent: ['accent', 'brand', 'decorative'],
  palette: ['palette', 'accent', 'decorative'],
}

/** A context-derived semantic name (e.g. an "Error" layer → feedback/danger). */
function contextSemantic(contexts: string[] | undefined, variant: string): string | null {
  const g = colorRoleFromContext(contexts)
  if (!g) return null
  if (g === 'success' || g === 'danger' || g === 'warning' || g === 'info') return `feedback/${g}`
  if (g === 'link') return 'text/link'
  return `${g}/${variant}`
}

/** Alternative names for a SEMANTIC color role: category synonyms + a
 *  context-derived suggestion, keeping the variant (e.g. brand/primary →
 *  action/primary, accent/primary). */
export function semanticRoleCandidates(name: string, contexts?: string[]): string[] {
  const slash = name.indexOf('/')
  const cat = slash === -1 ? name : name.slice(0, slash)
  const variant = slash === -1 ? 'default' : name.slice(slash + 1)
  const syns = SEM_SYNONYMS[cat] ?? [cat]
  const ctx = contextSemantic(contexts, variant)
  return dedupe([name, ...(ctx ? [ctx] : []), ...syns.map((s) => `${s}/${variant}`)])
}

const TEXT_SYNONYMS: Record<string, string[]> = {
  body: ['body', 'text', 'paragraph', 'content'],
  heading: ['heading', 'title', 'display'],
  title: ['title', 'heading', 'subtitle'],
  display: ['display', 'heading', 'hero'],
  label: ['label', 'caption', 'overline'],
  caption: ['caption', 'label', 'footnote'],
}

/** Alternative names for a TEXT token: role synonyms + a context-derived role,
 *  keeping the size/weight suffix (e.g. body/md → text/md, paragraph/md). */
export function textNameCandidates(name: string, contexts?: string[]): string[] {
  const slash = name.indexOf('/')
  const role = slash === -1 ? name : name.slice(0, slash)
  const rest = slash === -1 ? '' : name.slice(slash + 1)
  const syns = TEXT_SYNONYMS[role] ?? [role]
  const ctxRole = roleFromContext(contexts)
  const ctx = ctxRole && rest ? [`${ctxRole}/${rest}`] : []
  return dedupe([name, ...ctx, ...syns.map((s) => (rest ? `${s}/${rest}` : s))])
}
