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
  KeyColors,
  LetterSpacingToken,
  LineHeightToken,
  MergeGroup,
  MergeSuggestion,
  RawColor,
  RawTextToken,
  SemanticColor,
  TextToken,
} from '../shared/types'
import { groupSimilarTypography } from './cluster'
import { deltaE2000, hexToOklch } from './color'
import { DEFAULT_NAMING, scaleLadder, scaleStep, type NamingPreset } from './naming'
import { normalizeSystem } from './normalize'

// --- color naming -----------------------------------------------------------

/** Below this OKLCH chroma a color reads as neutral (gray), so it gets a
 *  neutral/gray family name and is never treated as chromatic. */
export const NEUTRAL_MAX_CHROMA = 0.04
/** A brand color should be genuinely VIVID, not a faintly-tinted near-black/white
 *  that happens to be heavily used. Brand selection (the auto fallback AND the
 *  Review pre-fill) prefers colors at/above this chroma so the two agree. */
export const BRAND_MIN_CHROMA = 0.07

export function colorFamily(hex: string): string {
  const { c, h } = hexToOklch(hex)
  if (c < NEUTRAL_MAX_CHROMA) return 'neutral'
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

/** Name a color primitive, keeping the chosen scale intact: on collision pick the
 *  nearest unused step on the scale's ladder rather than appending a `-2` suffix. */
function colorName(family: string, step: string, used: Set<string>, ladder: string[]): string {
  const direct = `${family}/${step}`
  if (!used.has(direct)) {
    used.add(direct)
    return direct
  }
  let best: string | null = null
  let bestD = Infinity
  for (const s of ladder) {
    if (used.has(`${family}/${s}`)) continue
    const d = Math.abs(Number(s) - Number(step))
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

/** Infer a text role from the container the token lives in, so purpose beats
 *  size (an 18px text inside an "Input" is body, not a heading). null = no hint,
 *  fall back to the size band. Ordered most-specific first. */
export function roleFromContext(contexts?: string[]): string | null {
  const s = (contexts ?? []).join(' ').toLowerCase()
  if (!s) return null
  if (/caption|hint|helper|footnote|tooltip|disclaimer|legal|timestamp|overline|eyebrow|meta\b/.test(s)) return 'caption'
  if (/button|btn|\bcta\b|chip|tag|badge|pill|\btab\b|nav|menu|breadcrumb/.test(s)) return 'label'
  if (/input|field|textarea|search|placeholder|select|dropdown|combobox/.test(s)) return 'body'
  // "banner"/"section" are layout CONTAINERS (often Figma's own auto-names), not
  // text-role signals — a body paragraph inside a frame named "Section" must stay
  // body, so they're intentionally excluded here.
  if (/\bh1\b|hero|display|jumbo/.test(s)) return 'display'
  if (/\bh2\b|\bh3\b|title|header|headline|heading/.test(s)) return 'heading'
  if (/\bh4\b|\bh5\b|\bh6\b|subtitle|subhead|card.?title|list.?title/.test(s)) return 'title'
  if (/body|paragraph|description|content|\btext\b|quote|message|article|prose/.test(s)) return 'body'
  if (/\blabel\b|form.?label/.test(s)) return 'label'
  return null
}

/** Infer a color's semantic-role group from its container (button → brand, error
 *  → danger, etc). null = no hint; the fallback uses a generic palette/* group.
 *  Ordered most-specific first so a "primary error" reads as danger, not brand. */
export function colorRoleFromContext(contexts?: string[]): string | null {
  const s = (contexts ?? []).join(' ').toLowerCase()
  if (!s) return null
  if (/border|stroke|outline|divider|separator|\brule\b/.test(s)) return 'border'
  if (/background|canvas|backdrop|overlay|scrim/.test(s)) return 'background'
  if (/surface|card|sheet|panel|modal|popover|dialog|sidebar|toolbar/.test(s)) return 'surface'
  if (/success|positive|confirm|\bvalid\b|complete|online/.test(s)) return 'success'
  if (/error|danger|destructive|invalid|\bfail|critical/.test(s)) return 'danger'
  if (/warning|\bwarn\b|caution|alert|pending/.test(s)) return 'warning'
  if (/\binfo\b|notice|\btip\b/.test(s)) return 'info'
  if (/\blink\b|anchor|hyperlink/.test(s)) return 'link'
  if (/\bicon\b|glyph/.test(s)) return 'icon'
  if (/button|\bcta\b|primary|brand|accent|action|interactive/.test(s)) return 'brand'
  return null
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

/** Initial brand / background / text guesses from the palette, used to pre-fill
 *  Review's Key Colors so they're suggested (and editable) rather than blank.
 *  Returns RawColor ids; mirrors the heuristic's own role detection. */
export function suggestKeyColors(inventory: Inventory): { brand?: string; background?: string; text?: string } {
  const isNeutral = (c: RawColor) => colorFamily(c.hex) === 'neutral'
  const lum = (c: RawColor) => hexToOklch(c.hex).l
  const neutrals = inventory.colors.filter(isNeutral)
  // Brand should be a VIVID color (see BRAND_MIN_CHROMA) — the auto fallback in
  // buildHeuristicSystem uses the same preference, so Review's pre-fill agrees.
  const vivid = inventory.colors.filter((c) => hexToOklch(c.hex).c >= BRAND_MIN_CHROMA)
  const brand = topBy(vivid, colorTotal)
  const background = topBy(
    neutrals.filter((c) => lum(c) > 0.9),
    (c) => c.usage.fill,
  )
  const text = topBy(
    neutrals.filter((c) => lum(c) < 0.4),
    (c) => c.usage.text,
  )
  return { brand: brand?.id, background: background?.id, text: text?.id }
}

export function buildHeuristicSystem(
  inventory: Inventory,
  acceptedGroups: MergeGroup[],
  keyColors?: KeyColors,
  naming: NamingPreset = DEFAULT_NAMING,
): DesignSystem {
  const colorById = new Map(inventory.colors.map((c) => [c.id, c]))
  const typeById = new Map(inventory.type.map((t) => [t.id, t]))
  const exactGroups = acceptedGroups.filter((group) => {
    if (group.members.length < 2) return false
    if (group.kind === 'color') {
      const items = group.members.map((id) => colorById.get(id))
      const first = items[0]
      return !!first && items.every((item) => item?.hex.toLowerCase() === first.hex.toLowerCase() && item.opacity === first.opacity)
    }
    const items = group.members.map((id) => typeById.get(id))
    const first = items[0]
    return (
      !!first &&
      items.every(
        (item) =>
          item?.fontFamily === first.fontFamily &&
          item.fontStyle === first.fontStyle &&
          item.fontSize === first.fontSize &&
          JSON.stringify(item.lineHeight) === JSON.stringify(first.lineHeight) &&
          JSON.stringify(item.letterSpacing) === JSON.stringify(first.letterSpacing) &&
          item.textCase === first.textCase &&
          item.textDecoration === first.textDecoration,
      )
    )
  })

  // 1. fold accepted color merges into representatives
  const colorRep = new Map<string, string>()
  for (const g of exactGroups.filter((x) => x.kind === 'color')) {
    const rep = g.members.reduce((best, id) => (colorTotal(colorById.get(id)!) > colorTotal(colorById.get(best)!) ? id : best))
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
  const primCtx = new Map<string, string[]>() // primitive name -> source contexts
  for (const [repId, members] of repToMembers) {
    const rep = colorById.get(repId)!
    const family = colorFamily(rep.hex)
    const isNeutral = family === 'neutral'
    // The neutral/gray family word follows the preset (neutral|gray|slate|…); the
    // step label follows the chosen scale (Tailwind 50–950 | numeric | radix).
    const fam = isNeutral ? naming.neutralFamily : family
    const step = scaleStep(hexToOklch(rep.hex).l, isNeutral, naming.scale)
    const pct = Math.round(rep.opacity * 100)
    // A non-opaque color keeps its hue/step and gains a "-a{pct}" suffix + an
    // 8-digit value, so opacity variants are distinct tokens that sit as SIBLINGS
    // of the opaque step (not nested under it, which would break DTCG export).
    const name =
      pct < 100
        ? uniqueName(`${fam}/${step}-a${pct}`, usedColorNames)
        : colorName(fam, step, usedColorNames, scaleLadder(naming.scale, isNeutral))
    const value =
      pct < 100
        ? rep.hex +
          Math.round(rep.opacity * 255)
            .toString(16)
            .padStart(2, '0')
        : rep.hex
    colorPrimitives.push({ name, value, fromIds: members })
    primitiveOfRep.set(repId, name)
    primCtx.set(name, rep.contexts ?? [])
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

  // User-designated key colors win over every heuristic guess (added first, so
  // the auto rules below skip these already-claimed role names).
  if (inventory.colors.length) {
    const nearestColor = (hex: string) => inventory.colors.reduce((b, c) => (deltaE2000(c.hex, hex) < deltaE2000(b.hex, hex) ? c : b))
    if (keyColors?.brand) addRole('brand/primary', nearestColor(keyColors.brand))
    if (keyColors?.background) addRole('background/canvas', nearestColor(keyColors.background))
    if (keyColors?.text) addRole('text/default', nearestColor(keyColors.text))
  }

  addRole(
    'background/canvas',
    topBy(
      neutrals.filter((c) => light(c) > 0.9),
      (c) => c.usage.fill,
    ),
  )
  addRole(
    'background/subtle',
    topBy(
      neutrals.filter((c) => light(c) > 0.8 && light(c) <= 0.95),
      (c) => c.usage.fill,
    ),
  )
  addRole(
    'background/inverse',
    topBy(
      neutrals.filter((c) => light(c) < 0.25),
      (c) => c.usage.fill + c.usage.text,
    ),
  )
  addRole(
    'text/default',
    topBy(
      neutrals.filter((c) => light(c) < 0.4),
      (c) => c.usage.text,
    ),
  )
  addRole(
    'text/muted',
    topBy(
      neutrals.filter((c) => light(c) >= 0.4 && light(c) < 0.7),
      (c) => c.usage.text,
    ),
  )
  addRole(
    'text/on-inverse',
    topBy(
      neutrals.filter((c) => light(c) > 0.9),
      (c) => c.usage.text || c.usage.fill,
    ),
  )
  addRole(
    'border/default',
    topBy(
      neutrals.filter((c) => light(c) >= 0.7 && light(c) < 0.9),
      (c) => c.usage.stroke,
    ),
  )
  addRole(
    'border/subtle',
    topBy(
      neutrals.filter((c) => light(c) >= 0.85),
      (c) => c.usage.stroke,
    ),
  )

  // Brand fallback (when the user didn't pick one): the most-prominent chromatic
  // color by TOTAL usage — brand accents also appear as borders/icons/links.
  // Prefer a genuinely vivid color (matching the Review pre-fill in
  // suggestKeyColors), but fall back to any chromatic so a muted palette still
  // gets a brand rather than none.
  const chromatic = inventory.colors.filter((c) => !isNeutral(c))
  const vividChromatic = chromatic.filter((c) => hexToOklch(c.hex).c >= BRAND_MIN_CHROMA)
  addRole('brand/primary', topBy(vividChromatic, colorTotal) ?? topBy(chromatic, colorTotal))
  addRole(
    'feedback/danger',
    topBy(
      chromatic.filter((c) => colorFamily(c.hex) === 'red'),
      colorTotal,
    ),
  )
  addRole(
    'feedback/success',
    topBy(
      chromatic.filter((c) => colorFamily(c.hex) === 'green'),
      colorTotal,
    ),
  )
  addRole(
    'feedback/warning',
    topBy(
      chromatic.filter((c) => ['amber', 'orange', 'yellow'].includes(colorFamily(c.hex))),
      colorTotal,
    ),
  )

  // Every primitive must be reachable via the published Semantic collection, so
  // give any still-unaliased primitive a fallback role (context group if known,
  // else palette/{name}). Primitives stay hidden; semantics are what designers use.
  const aliasedPrims = new Set(semanticColors.map((s) => s.alias))
  for (const prim of colorPrimitives) {
    if (aliasedPrims.has(prim.name)) continue
    const group = colorRoleFromContext(primCtx.get(prim.name))
    const dashed = prim.name.replace(/\//g, '-')
    semanticColors.push({ name: uniqueName(group ? `${group}/${dashed}` : `palette/${dashed}`, usedRoles), alias: prim.name })
  }

  // 4. font family primitives — one per DISTINCT family, keyed by the family's OWN
  // name (slugified). This is accurate (a sans font is never mislabeled "serif" or
  // "mono" by a name guess), deduped (one key per font — never sans+display both =
  // SF Pro), and STABLE across runs and scan order (the key depends only on the
  // family name), so re-applying reuses the same variables instead of piling up new
  // ones. The key feeds `font/family/{key}`; token NAMES never include it (a
  // collision disambiguates with a neutral numeric suffix), so the "no raw font
  // name in a token name" rule still holds.
  const familyKeyOf = new Map<string, string>()
  const fontFamilies: FontFamilyToken[] = []
  const usedFamilyKeys = new Set<string>()
  for (const t of inventory.type) {
    if (familyKeyOf.has(t.fontFamily)) continue
    const key = uniqueName(slug(t.fontFamily) || 'font', usedFamilyKeys)
    familyKeyOf.set(t.fontFamily, key)
    fontFamilies.push({ key, value: t.fontFamily })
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

  // 6. Build text tokens. Only exact duplicate inventory rows may share a
  // representative before Refine. Distinct size, leading, tracking, case,
  // decoration, family, weight, and italic values remain in the immutable base.
  const typeRep = new Map<string, string>()
  for (const g of exactGroups.filter((x) => x.kind === 'type')) {
    const rep = g.members.reduce((best, id) => (typeById.get(id)!.usage > typeById.get(best)!.usage ? id : best))
    for (const id of g.members) typeRep.set(id, rep)
  }
  const typeRepOf = (id: string) => typeRep.get(id) ?? id
  const identityOf = (t: RawTextToken) =>
    `${t.fontFamily}|${t.fontStyle}|${t.fontSize}|${JSON.stringify(t.lineHeight)}|${JSON.stringify(t.letterSpacing)}|${t.textCase}|${t.textDecoration}`

  const idGroups = new Map<string, string[]>()
  for (const t of inventory.type) {
    // Exact duplicate members inherit the representative's identity.
    const key = identityOf(typeById.get(typeRepOf(t.id))!)
    ;(idGroups.get(key) ?? idGroups.set(key, []).get(key)!).push(t.id)
  }
  const reps = [...idGroups.values()].map((members) => ({
    rep: members.map((id) => typeById.get(id)!).reduce((a, b) => (b.usage > a.usage ? b : a)),
    members,
  }))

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
      // Weight (≠ regular) and italic become name modifiers so each weight is a
      // distinct token; the raw font NAME is never used.
      const mods: string[] = []
      const wName = weightName(rep.fontStyle)
      if (wName !== 'regular') mods.push(wName)
      if (isItalic(rep.fontStyle)) mods.push('italic')
      let role = `${roleFromContext(rep.contexts) ?? roleBand(rep.fontSize)}/${sizeKey}`
      if (mods.length) role += `-${mods.join('-')}`
      // Same role/size/weight in two different families collides; disambiguate with
      // a neutral numeric suffix (uniqueName adds -2/-3) rather than the family key,
      // which is now the font's own name and must never appear in a token name.
      const base = role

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

  const suggestedMerges = heuristicSuggestions(colorPrimitives, semanticColors, textTokens, colorById, typeById, acceptedGroups)
  return normalizeSystem(
    { colorPrimitives, semanticColors, fontFamilies, fontWeights, fontSizes, lineHeights, letterSpacings, textTokens, suggestedMerges },
    inventory,
  )
}

/**
 * Defensive post-parse guard for AI output. A model may still combine distinct
 * inventory values despite the prompt; split those rows back into an immutable
 * base while retaining exact duplicates together.
 */
export function restoreDistinctInventoryValues(system: DesignSystem, inventory: Inventory): DesignSystem {
  const next: DesignSystem = {
    ...system,
    colorPrimitives: [],
    semanticColors: system.semanticColors.map((role) => ({ ...role })),
    fontFamilies: system.fontFamilies.map((axis) => ({ ...axis })),
    fontWeights: system.fontWeights.map((axis) => ({ ...axis })),
    fontSizes: system.fontSizes.map((axis) => ({ ...axis })),
    lineHeights: system.lineHeights?.map((axis) => ({ ...axis })) ?? [],
    letterSpacings: system.letterSpacings?.map((axis) => ({ ...axis })) ?? [],
    textTokens: [],
    suggestedMerges: system.suggestedMerges?.map((suggestion) => ({ ...suggestion, from: [...suggestion.from] })),
  }
  const colors = new Map(inventory.colors.map((color) => [color.id, color]))
  const types = new Map(inventory.type.map((token) => [token.id, token]))
  const usedColorNames = new Set<string>()
  const usedTextNames = new Set<string>()
  const unique = (name: string, used: Set<string>) => {
    if (!used.has(name)) {
      used.add(name)
      return name
    }
    let suffix = 2
    while (used.has(`${name}-${suffix}`)) suffix++
    const result = `${name}-${suffix}`
    used.add(result)
    return result
  }
  const groupsBy = <T>(items: T[], keyOf: (item: T) => string) => {
    const groups = new Map<string, T[]>()
    for (const item of items) {
      const key = keyOf(item)
      ;(groups.get(key) ?? groups.set(key, []).get(key)!).push(item)
    }
    return [...groups.values()]
  }

  for (const primitive of system.colorPrimitives) {
    const known = primitive.fromIds.map((id) => colors.get(id)).filter((color): color is RawColor => !!color)
    const groups = groupsBy(known, (color) => `${color.hex.toLowerCase()}|${color.opacity}`)
    if (groups.length <= 1) {
      next.colorPrimitives.push({ ...primitive, name: unique(primitive.name, usedColorNames), fromIds: [...primitive.fromIds] })
      continue
    }
    groups.forEach((group, index) => {
      const representative = group[0]
      const value =
        representative.opacity < 1
          ? representative.hex +
            Math.round(representative.opacity * 255)
              .toString(16)
              .padStart(2, '0')
          : representative.hex
      next.colorPrimitives.push({
        ...primitive,
        name: unique(index === 0 ? primitive.name : `${primitive.name}-${index + 1}`, usedColorNames),
        value,
        fromIds: group.map((color) => color.id),
      })
    })
  }

  const axisKey = <T extends { key: string; value: string | number }>(axes: T[], value: T['value'], prefix: string): string => {
    const existing = axes.find((axis) => axis.value === value)
    if (existing) return existing.key
    const used = new Set(axes.map((axis) => axis.key))
    const key = unique(`${prefix}-${axes.length + 1}`, used)
    axes.push({ key, value } as T)
    return key
  }

  for (const token of system.textTokens) {
    const known = token.fromIds.map((id) => types.get(id)).filter((item): item is RawTextToken => !!item)
    const groups = groupsBy(
      known,
      (item) =>
        `${item.fontFamily}|${item.fontStyle}|${item.fontSize}|${JSON.stringify(item.lineHeight)}|${JSON.stringify(item.letterSpacing)}|${item.textCase}|${item.textDecoration}`,
    )
    if (groups.length <= 1) {
      next.textTokens.push({ ...token, name: unique(token.name, usedTextNames), fromIds: [...token.fromIds] })
      continue
    }
    groups.forEach((group, index) => {
      const representative = group[0]
      const familyKey = axisKey(next.fontFamilies, representative.fontFamily, 'family')
      const weightKey = axisKey(next.fontWeights, representative.fontStyle, 'weight')
      const sizeKey = axisKey(next.fontSizes, representative.fontSize, 'size')
      const lineHeightKey =
        representative.lineHeight.unit === 'AUTO' ? undefined : axisKey(next.lineHeights!, representative.lineHeight.value, 'line-height')
      const letterSpacingKey =
        representative.letterSpacing.value === 0
          ? undefined
          : axisKey(next.letterSpacings!, representative.letterSpacing.value, 'letter-spacing')
      next.textTokens.push({
        ...token,
        name: unique(index === 0 ? token.name : `${token.name}-${index + 1}`, usedTextNames),
        fromIds: group.map((item) => item.id),
        familyKey,
        weightKey,
        sizeKey,
        lineHeightKey,
        letterSpacingKey,
        fontFamily: representative.fontFamily,
        fontStyle: representative.fontStyle,
        fontSize: representative.fontSize,
        lineHeight: representative.lineHeight,
        letterSpacing: representative.letterSpacing,
        textCase: representative.textCase,
        textDecoration: representative.textDecoration,
      })
    })
  }
  return next
}

// --- same-purpose merge suggestions (no-AI parity) --------------------------
// Lower-confidence cousins of the AI's analysis so Instant-draft also offers
// curation. All "color"/"size" suggestions are optional (judgment calls);
// roles aliasing the same primitive are recommended (identical values).

function heuristicSuggestions(
  colorPrimitives: ColorPrimitive[],
  semanticColors: SemanticColor[],
  textTokens: TextToken[],
  colorById: Map<string, RawColor>,
  typeById: Map<string, RawTextToken>,
  acceptedGroups?: MergeGroup[],
): MergeSuggestion[] {
  const out: MergeSuggestion[] = []
  const nextId = () => `s${out.length}`

  // colors: within a family, fold a near-duplicate step (ΔE just past the
  // auto-merge threshold, ≤6) into the family's most-used color. The ΔE gate
  // keeps a real 50–950 ramp intact (adjacent steps are much farther apart).
  const primUsage = (p: ColorPrimitive) => p.fromIds.reduce((u, id) => u + (colorById.has(id) ? colorTotal(colorById.get(id)!) : 0), 0)
  const familyOf = (name: string) => name.split('/')[0]
  const alphaPct = (value: string) => (value.length >= 9 ? Math.round((parseInt(value.slice(7, 9), 16) / 255) * 100) : 100)
  // Bucket by the NAME's family word (so a preset like `slate` reads correctly in
  // the rationale) AND by opacity — an opacity variant (slate/600-a60) must never
  // be proposed for merge into its opaque sibling (their ΔE on the opaque hex is 0,
  // so they'd otherwise always "match"), which would silently drop the alpha token.
  const byFamily = new Map<string, ColorPrimitive[]>()
  for (const p of colorPrimitives) {
    const k = `${familyOf(p.name)}|${alphaPct(p.value)}`
    ;(byFamily.get(k) ?? byFamily.set(k, []).get(k)!).push(p)
  }
  for (const prims of byFamily.values()) {
    if (prims.length < 2) continue
    const sorted = [...prims].sort((a, b) => primUsage(b) - primUsage(a))
    const into = sorted[0]
    const fam = familyOf(into.name)
    for (const p of sorted.slice(1)) {
      const d = deltaE2000(into.value, p.value)
      if (d > 0 && d <= 6) {
        out.push({
          id: nextId(),
          kind: 'color',
          from: [p.name],
          into: into.name,
          rationale: `${p.name} and ${into.name} are nearly the same ${fam} (ΔE ${d.toFixed(1)}).`,
          tier: 'optional',
          defaultSelected: false,
        })
      }
    }
  }

  // Typography: consolidate one role on one font axis when size, leading, and
  // tracking remain visually close. Complete-link groups come from cluster.ts,
  // so a 14/16/18 chain can never exceed the 2px group window.
  const tokUsage = (t: TextToken) => t.fromIds.reduce((u, id) => u + (typeById.get(id)?.usage ?? 0), 0)
  const byRoleAndStyle = new Map<string, TextToken[]>()
  for (const t of textTokens) {
    const role = t.name.split('/')[0]
    const key = `${role}|${t.fontFamily}|${t.fontStyle}|${t.textCase ?? ''}|${t.textDecoration ?? ''}`
    ;(byRoleAndStyle.get(key) ?? byRoleAndStyle.set(key, []).get(key)!).push(t)
  }
  const acceptedTypeGroups = acceptedGroups?.filter((group) => group.kind === 'type').map((group) => new Set(group.members))
  for (const tokens of byRoleAndStyle.values()) {
    for (const group of groupSimilarTypography(tokens)) {
      if (group.length < 2) continue
      const sourceIds = new Set(group.flatMap((token) => token.fromIds))
      if (acceptedTypeGroups && !acceptedTypeGroups.some((accepted) => [...sourceIds].every((id) => accepted.has(id)))) continue
      const survivor = group.reduce((best, token) => {
        const usageDelta = tokUsage(token) - tokUsage(best)
        if (usageDelta !== 0) return usageDelta > 0 ? token : best
        const tokenIsWhole = Number.isInteger(token.fontSize)
        const bestIsWhole = Number.isInteger(best.fontSize)
        if (tokenIsWhole !== bestIsWhole) return tokenIsWhole ? token : best
        return token.fontSize > best.fontSize ? token : best
      })
      const sources = group.filter((token) => token.name !== survivor.name)
      const sizes = [...new Set(group.map((token) => Math.round(token.fontSize * 100) / 100))].sort((a, b) => a - b)
      out.push({
        id: nextId(),
        kind: 'size',
        from: sources.map((token) => token.name),
        into: survivor.name,
        rationale: `${survivor.fontFamily} ${survivor.fontStyle}: ${sizes.join('/')}px share one role and compatible spacing; keep ${survivor.name}.`,
        tier: 'recommended',
        defaultSelected: true,
      })
    }
  }

  // roles: two+ roles in the SAME category aliasing the SAME primitive are
  // genuinely redundant (e.g. two background/* on one gray) — recommend folding.
  // Roles in DIFFERENT categories that happen to share a value (background/canvas
  // and text/on-inverse are both the page white) are NOT redundant — they're
  // distinct roles that coincide, and folding one into the other would delete a
  // legitimate role — so they're keyed apart and never suggested.
  const categoryOf = (name: string) => name.split('/')[0]
  const byAlias = new Map<string, SemanticColor[]>()
  for (const s of semanticColors) {
    const k = `${s.alias}|${s.darkAlias ?? s.alias}|${categoryOf(s.name)}`
    ;(byAlias.get(k) ?? byAlias.set(k, []).get(k)!).push(s)
  }
  for (const roles of byAlias.values()) {
    if (roles.length < 2) continue
    out.push({
      id: nextId(),
      kind: 'role',
      from: roles.slice(1).map((r) => r.name),
      into: roles[0].name,
      rationale: `${roles.map((r) => r.name).join(', ')} all map to ${roles[0].alias}.`,
      tier: 'recommended',
      defaultSelected: true,
    })
  }

  return out
}

/** Add deterministic local recommendations after AI parsing/restoration. Local
 * typography safety wins over model confidence; non-duplicate AI suggestions
 * remain available as optional curation. */
export function withLocalMergeSuggestions(system: DesignSystem, inventory: Inventory, acceptedGroups?: MergeGroup[]): DesignSystem {
  const colorById = new Map(inventory.colors.map((color) => [color.id, color]))
  const typeById = new Map(inventory.type.map((token) => [token.id, token]))
  const local = heuristicSuggestions(system.colorPrimitives, system.semanticColors, system.textTokens, colorById, typeById, acceptedGroups)
  const keyOf = (suggestion: MergeSuggestion) => `${suggestion.kind}|${[...suggestion.from].sort().join(',')}|${suggestion.into}`
  const localKeys = new Set(local.map(keyOf))
  const retained = (system.suggestedMerges ?? []).filter((suggestion) => suggestion.kind !== 'size' && !localKeys.has(keyOf(suggestion)))
  return {
    ...system,
    suggestedMerges: [...local, ...retained].map((suggestion, index) => ({
      ...suggestion,
      id: `s${index}`,
      from: [...suggestion.from],
    })),
  }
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
