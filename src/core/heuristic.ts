// No-AI fallback generator (runs in the UI). Produces a two-collection
// DesignSystem with consolidated color families (Tailwind 50-950), role-based
// semantic colors, typography-axis primitives, and role/size text tokens.

import type {
  ColorPrimitive,
  DesignSystem,
  FontFamilyToken,
  FontSizeToken,
  FontWeightToken,
  Inventory,
  LetterSpacingToken,
  LineHeightToken,
  MergeGroup,
  RawColor,
  SemanticColor,
  TextToken,
} from '../shared/types'
import { hexToOklch } from './color'

// --- color naming -----------------------------------------------------------

export function colorFamily(hex: string): string {
  const { c, h } = hexToOklch(hex)
  if (c < 0.04) return 'neutral'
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

export function lightnessStep(hex: string, neutral: boolean): number {
  const { l } = hexToOklch(hex)
  if (neutral) {
    if (l >= 0.99) return 0
    if (l <= 0.05) return 1000
  }
  const stops: [number, number][] = [
    [0.95, 50],
    [0.9, 100],
    [0.82, 200],
    [0.74, 300],
    [0.66, 400],
    [0.58, 500],
    [0.5, 600],
    [0.42, 700],
    [0.33, 800],
    [0.22, 900],
  ]
  for (const [min, step] of stops) if (l >= min) return step
  return 950
}

const NEUTRAL_LADDER = [0, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950, 1000]
const COLOR_LADDER = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]

/** Name a color primitive, keeping the Tailwind scale intact: on collision pick
 *  the nearest unused step rather than appending a `-2` suffix. */
function colorName(family: string, step: number, used: Set<string>): string {
  const direct = `${family}/${step}`
  if (!used.has(direct)) {
    used.add(direct)
    return direct
  }
  const ladder = family === 'neutral' ? NEUTRAL_LADDER : COLOR_LADDER
  let best: number | null = null
  let bestD = Infinity
  for (const s of ladder) {
    if (used.has(`${family}/${s}`)) continue
    const d = Math.abs(s - step)
    if (d < bestD) {
      bestD = d
      best = s
    }
  }
  if (best !== null) {
    const name = `${family}/${best}`
    used.add(name)
    return name
  }
  return uniqueName(direct, used) // ladder exhausted — fall back to suffix
}

function uniqueName(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base)
    return base
  }
  let n = 2
  while (used.has(`${base}-${n}`)) n++
  const name = `${base}-${n}`
  used.add(name)
  return name
}

function colorTotal(c: RawColor): number {
  return c.usage.fill + c.usage.stroke + c.usage.text
}

// --- typography helpers -----------------------------------------------------

const MONO_RE = /mono|code|consol|menlo|courier/i

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function roleBand(size: number): string {
  if (size >= 40) return 'display'
  if (size >= 24) return 'heading'
  if (size >= 20) return 'title'
  if (size >= 16) return 'body'
  if (size >= 13) return 'label'
  return 'caption'
}

const SIZE_LADDER = ['3xs', '2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl']

function weightValue(style: string): number {
  const s = style.toLowerCase()
  if (/(thin|hairline)/.test(s)) return 100
  if (/extralight|ultralight/.test(s)) return 200
  if (/light/.test(s)) return 300
  if (/medium/.test(s)) return 500
  if (/(semibold|semi bold|demibold)/.test(s)) return 600
  if (/(extrabold|ultrabold)/.test(s)) return 800
  if (/(black|heavy)/.test(s)) return 900
  if (/bold/.test(s)) return 700
  return 400
}

/** Canonical weight name used as a token-name modifier (400 = unmarked). */
function weightName(style: string): string {
  const w = weightValue(style)
  if (w <= 100) return 'thin'
  if (w <= 200) return 'extralight'
  if (w <= 300) return 'light'
  if (w < 500) return 'regular'
  if (w < 600) return 'medium'
  if (w < 700) return 'semibold'
  if (w < 800) return 'bold'
  if (w < 900) return 'extrabold'
  return 'black'
}

function isItalic(style: string): boolean {
  return /italic|oblique/i.test(style)
}

// --- main -------------------------------------------------------------------

export function buildHeuristicSystem(inventory: Inventory, acceptedGroups: MergeGroup[]): DesignSystem {
  const colorById = new Map(inventory.colors.map((c) => [c.id, c]))

  // 1. fold accepted color merges into representatives
  const colorRep = new Map<string, string>()
  for (const g of acceptedGroups.filter((x) => x.kind === 'color')) {
    const rep = g.members.reduce((best, id) =>
      colorTotal(colorById.get(id)!) > colorTotal(colorById.get(best)!) ? id : best,
    )
    for (const id of g.members) colorRep.set(id, rep)
  }
  const colorRepOf = (id: string) => colorRep.get(id) ?? id

  // 2. color primitives
  const repToMembers = new Map<string, string[]>()
  for (const c of inventory.colors) {
    const rep = colorRepOf(c.id)
    ;(repToMembers.get(rep) ?? repToMembers.set(rep, []).get(rep)!).push(c.id)
  }
  const usedColorNames = new Set<string>()
  const colorPrimitives: ColorPrimitive[] = []
  const primitiveOfRep = new Map<string, string>() // repId -> primitive name
  for (const [repId, members] of repToMembers) {
    const rep = colorById.get(repId)!
    const family = colorFamily(rep.hex)
    const name = colorName(family, lightnessStep(rep.hex, family === 'neutral'), usedColorNames)
    colorPrimitives.push({ name, value: rep.hex, fromIds: members })
    primitiveOfRep.set(repId, name)
  }
  const primitiveOf = (colorId: string) => primitiveOfRep.get(colorRepOf(colorId))

  // 3. semantic colors from usage roles
  const semanticColors: SemanticColor[] = []
  const usedRoles = new Set<string>()
  const addRole = (name: string, color: RawColor | undefined) => {
    if (!color) return
    const prim = primitiveOf(color.id)
    if (prim && !usedRoles.has(name)) {
      semanticColors.push({ name, alias: prim })
      usedRoles.add(name)
    }
  }
  const isNeutral = (c: RawColor) => colorFamily(c.hex) === 'neutral'
  const light = (c: RawColor) => hexToOklch(c.hex).l
  const neutrals = inventory.colors.filter(isNeutral)

  addRole('background/canvas', topBy(neutrals.filter((c) => light(c) > 0.9), (c) => c.usage.fill))
  addRole('background/subtle', topBy(neutrals.filter((c) => light(c) > 0.8 && light(c) <= 0.95), (c) => c.usage.fill))
  addRole('background/inverse', topBy(neutrals.filter((c) => light(c) < 0.25), (c) => c.usage.fill + c.usage.text))
  addRole('text/default', topBy(neutrals.filter((c) => light(c) < 0.4), (c) => c.usage.text))
  addRole('text/muted', topBy(neutrals.filter((c) => light(c) >= 0.4 && light(c) < 0.7), (c) => c.usage.text))
  addRole('text/on-inverse', topBy(neutrals.filter((c) => light(c) > 0.9), (c) => c.usage.text || c.usage.fill))
  addRole('border/default', topBy(neutrals.filter((c) => light(c) >= 0.7 && light(c) < 0.9), (c) => c.usage.stroke))
  addRole('border/subtle', topBy(neutrals.filter((c) => light(c) >= 0.85), (c) => c.usage.stroke))

  const chromatic = inventory.colors.filter((c) => !isNeutral(c))
  addRole('brand/primary', topBy(chromatic, (c) => c.usage.fill))
  addRole('feedback/danger', topBy(chromatic.filter((c) => colorFamily(c.hex) === 'red'), colorTotal))
  addRole('feedback/success', topBy(chromatic.filter((c) => colorFamily(c.hex) === 'green'), colorTotal))
  addRole('feedback/warning', topBy(chromatic.filter((c) => ['amber', 'orange', 'yellow'].includes(colorFamily(c.hex))), colorTotal))

  // 4. font family primitives (one key per distinct family)
  const familyStats = new Map<string, { usage: number; maxSize: number }>()
  for (const t of inventory.type) {
    const s = familyStats.get(t.fontFamily) ?? { usage: 0, maxSize: 0 }
    s.usage += t.usage
    s.maxSize = Math.max(s.maxSize, t.fontSize)
    familyStats.set(t.fontFamily, s)
  }
  const familiesByUsage = [...familyStats.entries()].sort((a, b) => b[1].usage - a[1].usage)
  const familyKeyOf = new Map<string, string>()
  const fontFamilies: FontFamilyToken[] = []
  const usedFamilyKeys = new Set<string>()
  let sansAssigned = false
  let brandAssigned = false
  for (const [family, stats] of familiesByUsage) {
    let key: string
    if (MONO_RE.test(family)) key = 'mono'
    else if (!sansAssigned) {
      key = 'sans'
      sansAssigned = true
    } else if (!brandAssigned && stats.maxSize >= 28) {
      key = 'brand'
      brandAssigned = true
    } else key = 'sans-alt'
    key = uniqueName(key, usedFamilyKeys)
    familyKeyOf.set(family, key)
    fontFamilies.push({ key, value: family })
  }

  // 5. font weight primitives (one per distinct Figma style string)
  const weightKeyOf = new Map<string, string>()
  const fontWeights: FontWeightToken[] = []
  const usedWeightKeys = new Set<string>()
  for (const style of new Set(inventory.type.map((t) => t.fontStyle))) {
    const key = uniqueName(slug(style) || 'regular', usedWeightKeys)
    weightKeyOf.set(style, key)
    fontWeights.push({ key, value: style })
  }

  // 6. fold ACCEPTED text merges into representatives; otherwise keep every
  // distinct style. Weight, italic, line-height and letter-spacing are all
  // preserved — nothing is bucketed away. (Merge suggestions already require an
  // identical family + style, so a fold only ever collapses near-size twins.)
  const typeById = new Map(inventory.type.map((t) => [t.id, t]))
  const typeRep = new Map<string, string>()
  for (const g of acceptedGroups.filter((x) => x.kind === 'type')) {
    const rep = g.members.reduce((best, id) => (typeById.get(id)!.usage > typeById.get(best)!.usage ? id : best))
    for (const id of g.members) typeRep.set(id, rep)
  }
  const typeRepOf = (id: string) => typeRep.get(id) ?? id

  const typeMembers = new Map<string, string[]>()
  for (const t of inventory.type) {
    const rep = typeRepOf(t.id)
    ;(typeMembers.get(rep) ?? typeMembers.set(rep, []).get(rep)!).push(t.id)
  }
  const reps = [...typeMembers.entries()].map(([repId, members]) => ({ rep: typeById.get(repId)!, members }))

  // size scale from representative sizes
  const sizes = [...new Set(reps.map((r) => Math.round(r.rep.fontSize * 100) / 100))].sort((a, b) => a - b)
  const sizeKeyOf = new Map<number, string>()
  const fontSizes: FontSizeToken[] = []
  const usedSizeKeys = new Set<string>()
  sizes.forEach((size, i) => {
    const base = SIZE_LADDER[i] ?? `${SIZE_LADDER[SIZE_LADDER.length - 1]}-${i}`
    const key = uniqueName(base, usedSizeKeys)
    sizeKeyOf.set(size, key)
    fontSizes.push({ key, value: size })
  })

  // line heights and letter spacings
  const lineHeights: LineHeightToken[] = []
  const letterSpacings: LetterSpacingToken[] = []
  const lhKeyOf = new Map<string, string>()
  const lsKeyOf = new Map<string, string>()

  const usedTokenNames = new Set<string>()
  const textTokens: TextToken[] = reps
    .sort((a, b) => b.rep.fontSize - a.rep.fontSize || b.rep.usage - a.rep.usage)
    .map(({ rep, members }) => {
      const sizeKey = sizeKeyOf.get(Math.round(rep.fontSize * 100) / 100)!
      const famKey = familyKeyOf.get(rep.fontFamily)!
      // Weight (≠ regular) and italic become name modifiers so each weight is a
      // distinct token; the raw font NAME is never used (only the family key).
      const mods: string[] = []
      const wName = weightName(rep.fontStyle)
      if (wName !== 'regular') mods.push(wName)
      if (isItalic(rep.fontStyle)) mods.push('italic')
      let role = `${roleBand(rep.fontSize)}/${sizeKey}`
      if (mods.length) role += `-${mods.join('-')}`
      // On collision (same role/size/weight across families) qualify with the
      // family KEY (e.g. body/md-brand) — never the raw font name.
      const base = usedTokenNames.has(role) ? `${role}-${famKey}` : role

      let lineHeightKey: string | undefined
      if (rep.lineHeight.unit !== 'AUTO') {
        const lhVal = Math.round(rep.lineHeight.value * 100) / 100
        const k = `lh-${lhVal}`
        if (!lhKeyOf.has(k)) {
          const key = uniqueName(`lh-${lineHeights.length + 1}`, new Set())
          lhKeyOf.set(k, key)
          lineHeights.push({ key, value: lhVal })
        }
        lineHeightKey = lhKeyOf.get(k)
      }

      let letterSpacingKey: string | undefined
      if (rep.letterSpacing.value !== 0) {
        const lsVal = Math.round(rep.letterSpacing.value * 100) / 100
        const k = `ls-${lsVal}`
        if (!lsKeyOf.has(k)) {
          const key = uniqueName(`ls-${letterSpacings.length + 1}`, new Set())
          lsKeyOf.set(k, key)
          letterSpacings.push({ key, value: lsVal })
        }
        letterSpacingKey = lsKeyOf.get(k)
      }

      return {
        name: uniqueName(base, usedTokenNames),
        fromIds: members,
        familyKey: familyKeyOf.get(rep.fontFamily)!,
        weightKey: weightKeyOf.get(rep.fontStyle)!,
        sizeKey,
        lineHeightKey,
        letterSpacingKey,
        fontFamily: rep.fontFamily,
        fontStyle: rep.fontStyle,
        fontSize: rep.fontSize,
        lineHeight: rep.lineHeight,
        letterSpacing: rep.letterSpacing,
        textCase: rep.textCase,
        textDecoration: rep.textDecoration,
      }
    })

  return { colorPrimitives, semanticColors, fontFamilies, fontWeights, fontSizes, lineHeights, letterSpacings, textTokens }
}

function topBy<T>(items: T[], score: (x: T) => number): T | undefined {
  let best: T | undefined
  let bestScore = -Infinity
  for (const it of items) {
    const s = score(it)
    if (s > bestScore && s > 0) {
      bestScore = s
      best = it
    }
  }
  return best
}
