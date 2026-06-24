// Stage 3 (copy-paste mode) — build the AI prompt from the inventory, and parse
// + validate the JSON the user pastes back into a two-collection DesignSystem.

import type { DesignSystem, Inventory, KeyColors, MergeGroup, MergeSuggestion, TextToken } from '../shared/types'
import { DEFAULT_NAMING, type NamingPreset } from './naming'
import { validateTokenName } from './validate'

// Axis keys become DTCG path segments ({primitive.font.family.<key>}) and Figma
// variable names, so they must be lowercase-alphanumeric with hyphens only.
const KEY_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function buildPrompt(
  inventory: Inventory,
  groups: MergeGroup[],
  keyColors?: KeyColors,
  customRules?: string,
  naming: NamingPreset = DEFAULT_NAMING,
): string {
  // Compact, columnar inventory: declaring columns once and using one row per
  // item (instead of repeating JSON keys per object) cuts input tokens ~30-60%
  // on these uniform arrays. We also drop fields the model doesn't need:
  // node-name samples, and lineHeight/letterSpacing — the plugin reconstructs
  // those deterministically from fromIds, so the model never has to echo them.
  // placement = WHERE a value sits on the canvas, the key signal for naming by
  // PURPOSE. Three free-text parts, last column so embedded spaces are harmless:
  //   names         the component/frame/layer it lives in ("Input" text is body)
  //   as:<role>     the structural job from geometry ("as:background", "as:border")
  //   near:"<text>" a label on/next to it ("near:\"Submit\"" → an action surface)
  // The as:/near: hints come from the canvas itself, so they stay reliable even
  // when the layer name is a generic "Rectangle 5".
  const placementCtx = (names?: string[], roles?: string[], near?: string[], onSurface?: string[]) => {
    const parts: string[] = []
    if (names && names.length)
      parts.push(
        names
          .slice(0, 2)
          .map((x) => x.slice(0, 24))
          .join(' / '),
      )
    if (roles && roles.length) parts.push(`as:${roles.join('/')}`)
    // on:<surface> is the surface a TEXT color sits on — the decisive signal for
    // naming on-* text roles (white text on:dark → text/on-inverse).
    if (onSurface && onSurface.length) parts.push(`on:${onSurface.join('/')}`)
    if (near && near.length) parts.push(`near:"${near[0]}"`)
    return parts.length ? ` | ${parts.join(' · ')}` : ''
  }
  // opacityPct is included EXPLICITLY: the model must see which colors are
  // transparent (and at what %), or it can't emit the 8-digit/-a{pct} variants and
  // silently drops transparency. Two rows with the same hex but different
  // opacityPct are DISTINCT colors.
  const colors = inventory.colors
    .map(
      (c) =>
        `${c.id} ${c.hex} ${Math.round(c.opacity * 100)} ${c.usage.fill} ${c.usage.stroke} ${c.usage.text}${placementCtx(c.contexts, c.roles, c.nearText, c.onSurface)}`,
    )
    .join('\n')
  const type = inventory.type
    .map(
      (t) =>
        `${t.id} | ${t.fontFamily} | ${t.fontStyle} | ${Math.round(t.fontSize * 100) / 100} | ${t.usage}${placementCtx(t.contexts, t.roles)}`,
    )
    .join('\n')
  const merges = groups.length ? groups.map((g) => `${g.id} ${g.kind} ${g.members.join(',')}`).join('\n') : '(none)'
  // The user can designate key colors in Review; when set they are authoritative
  // (override the model's own guesses) so the core roles are always intentional.
  const keyLines: string[] = []
  if (keyColors?.brand) keyLines.push(`brand/primary = the primitive closest to ${keyColors.brand}`)
  if (keyColors?.background) keyLines.push(`background/canvas = the primitive closest to ${keyColors.background}`)
  if (keyColors?.text) keyLines.push(`text/default = the primitive closest to ${keyColors.text}`)
  const brandLine = keyLines.length ? `\n\nKEY COLORS (authoritative — you MUST honor these):\n- ${keyLines.join('\n- ')}` : ''
  // Free-text naming rules from Settings, folded into the RULES list (capped so a
  // pathological paste can't dominate the prompt).
  const trimmedRules = (customRules ?? '').trim().replace(/\s+/g, ' ').slice(0, 500)
  const rulesLine = trimmedRules ? `\n- ADDITIONAL USER RULES (follow when they don't conflict with the above): ${trimmedRules}` : ''
  // The chosen naming preset: which step scale to use and what to call the neutral
  // family. The heuristic obeys this directly; the AI is instructed to match it.
  const nf = naming.neutralFamily
  const scaleDesc =
    naming.scale === 'numeric'
      ? 'numeric steps {100,200,300,400,500,600,700,800,900}'
      : naming.scale === 'radix'
        ? 'Radix steps {1..12} where 1 is lightest and 12 darkest'
        : 'Tailwind steps {50,100,200,300,400,500,600,700,800,900,950} (the neutral family may also use 0=white and 1000=black)'
  // Representative step labels for the active scale, so the example + guidance speak
  // the right vocabulary (blue/500 on Tailwind, blue/9 on Radix) instead of anchoring
  // the model on Tailwind when another scale is selected.
  const ex = naming.scale === 'radix' ? { mid: '9', alt: '8', dark: '11' } : { mid: '500', alt: '400', dark: '700' }

  return `You are a senior design-systems engineer. Turn this messy scanned inventory into ONE clean, opinionated, production-grade design system — what a specialist would hand off, not a dump of every value on the page. CONSOLIDATE: collapse near-identical colors and ad-hoc font sizes into a tight, coherent set. Fewer, better tokens — coverage should grow faster than token count, and the result must be small enough to hold in your head. Output ONLY minified JSON — no markdown fences, no comments, no trailing commas.

STRUCTURE (two collections)
- colorPrimitives: tier-1 raw colors. Name = family + step. Chromatic family in {red,orange,amber,yellow,green,teal,blue,indigo,violet,pink}; name the neutral/gray ramp "${nf}" (use exactly one neutral family name across the whole ramp). Use ${scaleDesc}. Lighter shades take lower steps and darker shades higher; the main brand/action shade sits near the middle (~${ex.mid}). CONSOLIDATE AGGRESSIVELY: within a family emit only the steps the design actually needs (usually 4-8). Snap perceptually near-identical colors onto ONE step and list ALL their source ids together in that step's fromIds — never emit two steps a person cannot tell apart (e.g. #1A1A1A and #1C1B1F are one step; #D9D9D9 and #DDDDDD are one step). Every name MUST be UNIQUE: if two GENUINELY distinct shades collide on a step, move one to a neighbouring step (e.g. blue/400 and blue/500) — never output the same family/step twice and never use a "-2" suffix. OPACITY (use the opacityPct column): DEFINE ONE SMALL, SHARED opacity scale and map every transparent usage onto it — AT MOST ~3-4 alpha levels total across the WHOLE system (e.g. ~8%, ~16%, ~40%, ~64%), reused across colors. SNAP each scanned opacityPct to the nearest level on your scale (so 34.9%, 35% and 40% all become ONE level; 60%, 65% and 70% all become ONE level) and fold every such source id into that single token's fromIds. Do NOT emit a token per distinct opacityPct — a handful of black/white alpha steps is a red flag. Encode a transparent token as an 8-digit #rrggbbaa value (alpha byte: 64%→a3, 40%→66, 16%→29, 8%→14) with a "-a{pct}" suffix on the step (a SIBLING of the opaque step, e.g. neutral/1000-a40). The ONLY absolute opacity rule: never fold a transparent color into its OPAQUE sibling (that loses the transparency) — but you SHOULD consolidate near-identical transparent LEVELS of the same color. Never emit a fully-transparent 0% token; opacityPct 100 stays a 6-digit value.
- semanticColors: tier-2 aliases pointing at a primitive by name. Name by ROLE: background/{canvas,subtle,inverse}, surface/{default,raised}, text/{default,muted,on-brand,on-inverse}, border/{default,subtle}, brand/{primary,...}, feedback/{success,warning,danger,info}, icon/{default,muted}. Give EVERY colorPrimitive at least one semantic alias so the published layer is complete — when a color has no standard role, use a descriptive group (accent/*, decorative/*, palette/*).

- Never append numeric collision suffixes like "-2" to color primitives. If a step is already occupied, move to the nearest unused Tailwind step in that family.
- Readable foreground roles such as text/link must meet WCAG AA 4.5:1 against background/canvas; when the first-picked primitive fails, choose a darker same-family primitive.

TYPOGRAPHY (lookup axes are internal, never published as Variables or baked into names)
- fontFamilies: [{key, value:"<family>"}]. The key is the family's OWN name, lowercased with non-alphanumerics turned to hyphens: "SF Pro" → "sf-pro", "Inter" → "inter", "PoetsenOne" → "poetsenone". EXACTLY one entry per distinct family — never two keys for the same family, and never invent classification labels like "serif"/"mono"/"display" (they guess the typeface category and are usually wrong).
- fontWeights: [{key:"regular"|"medium"|"semibold"|"bold"|..., value:"<style>"}]
- fontSizes: [{key:"xs"|"sm"|"md"|"lg"|"xl"|"2xl"|"3xl", value:<wholePx>}] — an anchored, monotonic scale: "md" is the dominant body size, every larger key is a larger size, sizes are WHOLE numbers (round, never 10.4), and the same key always means the same px.
- textTokens: named "{role}/{size}" (role in {display,heading,title,body,label,caption}); append "-{weight}" when weight is not regular (e.g. body/md-semibold) and "-italic" for italics; regular upright stays unmodified. Each references familyKey/weightKey/sizeKey and lists fromIds. Do NOT output lineHeight or letterSpacing — the plugin fills those.

RULES
- Use the PLACEMENT column (the last column: the component / layer / frame a token lives in, plus an "as:<job>" structural hint and a "near:<text>" nearby label) to name by PURPOSE, not by value or size. Text: Input/Field/TextArea/Search/Select → body (NOT a heading just because it is large); Button/Tab/Chip/Nav → label; Title/Header/Headline/H2/H3 → heading or title; H1/Hero → display; Caption/Hint/Helper/Footnote/Overline → caption. Color: Button/CTA/Primary/Action → brand; Border/Stroke/Divider → border; Background/Canvas/Overlay → background; Surface/Card/Sheet/Modal → surface; Success/Positive → feedback/success; Error/Danger/Destructive → feedback/danger; Warning/Caution → feedback/warning; Info/Notice → feedback/info; Link → text/link; Disabled/Muted → text/muted; Icon → icon.
- PREFER the structural hints when the layer name is generic (e.g. "Rectangle 5"). "as:background" → a background/* role; "as:surface" → surface/*; "as:border" → border/*; "as:icon" → icon/*; "as:text" → a text/* role. The "near:" label sharpens intent: near:"Submit"/"Buy now"/"Continue" → an action color (brand/*); near:"Error"/"Failed" → feedback/danger; near:"Online"/"Success" → feedback/success. The same hue can take DIFFERENT roles by placement — a blue used "as:background" is background/*, the same blue "as:icon" next to a label is icon or brand. Decide each by where it actually sits. ABSOLUTE: a color the inventory marks "as:text" is a text/* role — NEVER background or surface; a color "as:background" (or covering a large area) is background/* or surface/* — NEVER text/*. Name the text VARIANT from the "on:<surface>" hint (what the text sits on), not from the text's own hue: light text on:dark → text/on-inverse; on:brand → text/on-brand; dark text on:light → text/default. A near-white or near-black text is NEVER text/muted or text/subtle (those are mid-tone, low-emphasis greys) — the SAME white text used across surfaces is ONE token (e.g. text/on-inverse), not a different name each place.
- Design a SMALL, coherent type scale and map the page ONTO it. Anchor it so the most-used body size is md, build a handful of steps around md, and SNAP each scanned size to the nearest step on the ramp {12,14,16,18,20,24,28,32,40,48} (e.g. 15/16/17 → md=16; 30/31 → 32), listing every source id in that token's fromIds. Aim for ~4-7 sizes total across the whole system; do NOT preserve 1px differences and never emit off-ramp sizes like 15/17/19. PAIR roles to sane sizes: display/heading take the large steps, body sits around md, label/caption take the small steps — never give a label or caption a display size. Never merge across family, weight, italic, case, or decoration (those stay distinct tokens even at the same size).
- Never put a font-family name in a token NAME. Token names MUST be unique WITHOUT numeric suffixes: if two would collide (same role/size/weight), disambiguate by role or weight (e.g. body/md vs label/md, or body/md vs body/md-semibold) — never "body/md-2".
- When the placement and the raw value disagree, prefer the placement. In EVERY suggestedMerges.rationale, justify the choice from placement evidence (the as:/near:/name signals), not just the hex or px — say WHY this role/merge fits where the value lives.${rulesLine}

THEMING (output ONE set of values — the plugin auto-derives a Dark theme from them; do NOT output dark values yourself)
- Dark mode is generated by INVERTING the lightness of NEUTRAL semantic roles, so: name the whole neutral ramp across its full light→dark range; give neutrals clear roles (background/*, surface/*, text/*, border/*); and keep brand, accent and feedback colors as real chromatic hues — never fold a brand or status color into the neutral ramp, or it would invert along with the surfaces.

OPTIONAL FURTHER MERGES (you ALREADY consolidated the base above — list here ONLY the few borderline pairs you deliberately KEPT separate but a user might still want to merge; most systems need 0-3). Each entry: {kind, from:[names], into:name, rationale, tier, confidence}.
- kind "color": two+ colorPrimitive NAMES that play the same role/accent despite a small value difference (e.g. two near blues both used as the primary action; a 90%-black ≈ pure black). into = the primitive to keep.
- kind "size": two+ textToken NAMES that share the SAME font family AND the SAME weight and serve the same role at nearby sizes (e.g. body at 14px, 15px and 16px → one). into = the token to keep. A size merge MUST NEVER change a font — only group tokens whose family and weight are identical.
- kind "role": two+ semanticColor NAMES that are redundant (e.g. surface/raised and surface/elevated). Recommend only roles whose Light and Dark targets are identical. into = the role to keep.
- rationale: one short, non-empty sentence saying WHY. tier: "recommended" for exact redundant roles or safe 1-2px same-role typography, otherwise "optional". confidence: a number 0..1 (two decimals) for how sure you are the merge is safe.
- Reference ONLY names you defined above. NEVER propose merging across opacity, font family, weight, italic, text case, or decoration — those are distinct styles, not duplicates.${brandLine}

INVENTORY
COLORS (columns: id hex opacityPct fillCount strokeCount textCount | placement: names · as:<structural job> · on:<surface behind a text> · near:"<label>")
${colors}

TYPE (columns: id | family | style | sizePx | usage | placement: names · as:<element>)
${type}

CLUSTERS (the plugin already found these ids perceptually close — FOLD each cluster into ONE token via fromIds; columns: id kind memberIds)
${merges}

Return JSON exactly like (minified, one line — note how fromIds CONSOLIDATE many scanned ids into one token, and the family/step names follow the scale + neutral family above):
{"colorPrimitives":[{"name":"blue/${ex.mid}","value":"#2d6cdf","fromIds":["c7","c8","c9"]},{"name":"${nf}/${ex.dark}","value":"#1f2937","fromIds":["c1","c2"]}],"semanticColors":[{"name":"brand/primary","alias":"blue/${ex.mid}"},{"name":"text/default","alias":"${nf}/${ex.dark}"}],"fontFamilies":[{"key":"inter","value":"Inter"}],"fontWeights":[{"key":"semibold","value":"Semibold"}],"fontSizes":[{"key":"md","value":16}],"textTokens":[{"name":"body/md","fromIds":["t3","t4","t5"],"familyKey":"inter","weightKey":"semibold","sizeKey":"md"}],"suggestedMerges":[{"kind":"role","from":["surface/raised"],"into":"surface/default","rationale":"Both resolve to the same value in every mode.","tier":"recommended","confidence":0.95}]}`
}

export type ParseResult = { ok: true; system: DesignSystem } | { ok: false; errors: string[] }

export function parseSystem(text: string): ParseResult {
  const json = extractJson(text)
  if (!json) return { ok: false, errors: ['No JSON object found in the pasted text.'] }
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch (err) {
    return { ok: false, errors: [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`] }
  }
  return validate(data)
}

function extractJson(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end === -1 || end < start) return null
  return body.slice(start, end + 1)
}

function asArray(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? (v as Record<string, unknown>[]) : []
}

function validate(data: unknown): ParseResult {
  if (typeof data !== 'object' || data === null) return { ok: false, errors: ['Top-level value must be an object.'] }
  const obj = data as Record<string, unknown>
  const errors: string[] = []

  const colorPrimitives = asArray(obj.colorPrimitives)
  const semanticColors = asArray(obj.semanticColors)
  const fontFamilies = asArray(obj.fontFamilies)
  const fontWeights = asArray(obj.fontWeights)
  const fontSizes = asArray(obj.fontSizes)
  const textTokens = asArray(obj.textTokens)

  if (!Array.isArray(obj.colorPrimitives)) errors.push('Missing "colorPrimitives" array.')
  if (!Array.isArray(obj.textTokens)) errors.push('Missing "textTokens" array.')
  // Font axes are only required when there are text tokens to reference them — a
  // colors-only system legitimately has none. A clearer message than the per-token
  // "undefined key" errors that would otherwise cascade.
  if (textTokens.length) {
    if (!Array.isArray(obj.fontFamilies)) errors.push('Missing "fontFamilies" array (required for text tokens).')
    if (!Array.isArray(obj.fontWeights)) errors.push('Missing "fontWeights" array (required for text tokens).')
    if (!Array.isArray(obj.fontSizes)) errors.push('Missing "fontSizes" array (required for text tokens).')
  }

  const primitiveNames = new Set<string>()
  colorPrimitives.forEach((t, i) => {
    if (typeof t.name !== 'string') errors.push(`colorPrimitives[${i}].name must be a string.`)
    else {
      primitiveNames.add(t.name)
      const p = validateTokenName(t.name)
      if (p) errors.push(`colorPrimitives[${i}].name "${t.name}" is not a valid token name (${p}).`)
      const m = t.name.match(/-a(\d+)$/)
      if (m && Number(m[1]) > 100) errors.push(`colorPrimitives[${i}].name "${t.name}" has an invalid opacity suffix (>100%).`)
    }
    if (typeof t.value !== 'string' || !/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(String(t.value)))
      errors.push(`colorPrimitives[${i}].value must be a #rrggbb or #rrggbbaa hex.`)
  })
  semanticColors.forEach((t, i) => {
    if (typeof t.name !== 'string') errors.push(`semanticColors[${i}].name must be a string.`)
    else {
      const p = validateTokenName(t.name)
      if (p) errors.push(`semanticColors[${i}].name "${t.name}" is not a valid token name (${p}).`)
    }
    if (typeof t.alias !== 'string') errors.push(`semanticColors[${i}].alias must be a string.`)
    else if (!primitiveNames.has(t.alias)) errors.push(`semanticColors[${i}].alias "${t.alias}" is not a defined primitive.`)
  })

  // Axis keys must be DTCG-path safe (they're interpolated into token references).
  const checkKeys = (rows: Record<string, unknown>[], field: string) =>
    rows.forEach((r, i) => {
      if (typeof r.key !== 'string' || !KEY_RE.test(r.key))
        errors.push(`${field}[${i}].key "${r.key}" must be lowercase alphanumeric/hyphen.`)
    })
  checkKeys(fontFamilies, 'fontFamilies')
  checkKeys(fontWeights, 'fontWeights')
  checkKeys(fontSizes, 'fontSizes')

  // Reject duplicates. A duplicate axis KEY silently mis-resolves token literals
  // (the *ByKey Maps below keep only the last), with no downstream guard — unlike
  // duplicate NAMES, which validateSystem also catches; flagging both here gives a
  // clearer, earlier error.
  const reportDupes = (rows: Record<string, unknown>[], prop: 'key' | 'name' | 'value', label: string) => {
    const seen = new Set<string>()
    for (const r of rows) {
      const v = r[prop]
      if (typeof v !== 'string') continue // a missing/non-string key|name is already flagged
      if (seen.has(v)) errors.push(`Duplicate ${label} ${prop} "${v}".`)
      else seen.add(v)
    }
  }
  // Axis KEY duplicates are fatal — the *ByKey Maps below keep only the last, so
  // a dup silently mis-resolves a token's literals. NAME duplicates, by contrast,
  // are recovered (auto-disambiguated) when the system is built below: rich
  // palettes routinely land several distinct shades on one Tailwind step, and
  // rejecting the whole response over that is far too brittle.
  reportDupes(fontFamilies, 'key', 'fontFamilies')
  reportDupes(fontWeights, 'key', 'fontWeights')
  reportDupes(fontSizes, 'key', 'fontSizes')
  // Two keys pointing at the SAME font family (e.g. sans + display both "SF Pro")
  // is redundant even in the internal lookup table — keep one key per family.
  reportDupes(fontFamilies, 'value', 'fontFamilies (same family under two keys)')

  const familyByKey = new Map(fontFamilies.map((f) => [String(f.key), String(f.value)]))
  const weightByKey = new Map(fontWeights.map((w) => [String(w.key), String(w.value)]))
  const sizeByKey = new Map(fontSizes.map((s) => [String(s.key), Number(s.value)]))
  fontSizes.forEach((s, i) => {
    if (!Number.isFinite(Number(s.value))) errors.push(`fontSizes[${i}].value must be a number.`)
  })

  textTokens.forEach((t, i) => {
    if (typeof t.name !== 'string') errors.push(`textTokens[${i}].name must be a string.`)
    else {
      const p = validateTokenName(t.name)
      if (p) errors.push(`textTokens[${i}].name "${t.name}" is not a valid token name (${p}).`)
    }
    if (!familyByKey.has(String(t.familyKey))) errors.push(`textTokens[${i}].familyKey "${t.familyKey}" is undefined.`)
    if (!weightByKey.has(String(t.weightKey))) errors.push(`textTokens[${i}].weightKey "${t.weightKey}" is undefined.`)
    if (!sizeByKey.has(String(t.sizeKey))) errors.push(`textTokens[${i}].sizeKey "${t.sizeKey}" is undefined.`)
  })

  // A suggestedMerges entry may carry a confidence in [0, 1] (the V3 prompt asks
  // for one). It is optional, but a present-but-malformed value is a red flag in
  // the model's output, so reject it rather than silently dropping it. Replies
  // that omit confidence entirely are unaffected (the manager prompt never asks).
  asArray(obj.suggestedMerges).forEach((m, i) => {
    if (
      m.confidence !== undefined &&
      (typeof m.confidence !== 'number' || !Number.isFinite(m.confidence) || m.confidence < 0 || m.confidence > 1)
    )
      errors.push(`suggestedMerges[${i}].confidence must be a number in [0, 1].`)
  })

  if (errors.length) return { ok: false, errors }

  const resolvedText: TextToken[] = textTokens.map((t) => ({
    name: String(t.name),
    fromIds: Array.isArray(t.fromIds) ? (t.fromIds as unknown[]).map(String) : [],
    familyKey: String(t.familyKey),
    weightKey: String(t.weightKey),
    sizeKey: String(t.sizeKey),
    fontFamily: familyByKey.get(String(t.familyKey))!,
    fontStyle: weightByKey.get(String(t.weightKey))!,
    fontSize: sizeByKey.get(String(t.sizeKey))!,
    lineHeight: (t.lineHeight as TextToken['lineHeight']) ?? { unit: 'AUTO' },
    letterSpacing: (t.letterSpacing as TextToken['letterSpacing']) ?? { unit: 'PERCENT', value: 0 },
    textCase: typeof t.textCase === 'string' ? t.textCase : undefined,
    textDecoration: typeof t.textDecoration === 'string' ? t.textDecoration : undefined,
  }))

  // Recover from duplicate names: the FIRST item under a name keeps it (so every
  // alias, which references a primitive by its original name, still resolves to a
  // real primitive); later clashes are renamed (blue/400 -> blue/400-2). Exact
  // name+value color duplicates collapse instead, merging their fromIds.
  const dedupedText = dedupeNames(resolvedText)
  const system: DesignSystem = {
    colorPrimitives: dedupeColorPrimitives(colorPrimitives),
    semanticColors: dedupeNames(semanticColors.map((t) => ({ name: String(t.name), alias: String(t.alias) }))),
    fontFamilies: fontFamilies.map((f) => ({ key: String(f.key), value: String(f.value) })),
    fontWeights: fontWeights.map((w) => ({ key: String(w.key), value: String(w.value) })),
    fontSizes: fontSizes.map((s) => ({ key: String(s.key), value: Number(s.value) })),
    textTokens: dedupedText,
  }
  const suggested = parseSuggestions(obj.suggestedMerges, system)
  if (suggested.length) system.suggestedMerges = suggested
  return { ok: true, system }
}

/** Parse the advisory "suggestedMerges" array, dropping any entry whose names
 *  don't resolve to an item of the right kind in the built system. Ids are
 *  assigned positionally so they're always unique (the model needn't supply
 *  them). */
function parseSuggestions(raw: unknown, system: DesignSystem): MergeSuggestion[] {
  if (!Array.isArray(raw)) return []
  const pools: Record<MergeSuggestion['kind'], Set<string>> = {
    color: new Set(system.colorPrimitives.map((p) => p.name)),
    size: new Set(system.textTokens.map((t) => t.name)),
    role: new Set(system.semanticColors.map((s) => s.name)),
  }
  const out: MergeSuggestion[] = []
  for (const entry of raw as Record<string, unknown>[]) {
    const kind = entry.kind
    if (kind !== 'color' && kind !== 'size' && kind !== 'role') continue
    const pool = pools[kind]
    const into = String(entry.into ?? '')
    const from = (Array.isArray(entry.from) ? (entry.from as unknown[]).map(String) : []).filter((n) => n !== into && pool.has(n))
    if (!pool.has(into) || !from.length) continue // unresolved survivor or no valid members
    // Font-safety lock: a size merge may only group tokens of the identical
    // family + weight + case + decoration — never silently change a font or fold
    // an uppercase/underlined variant into a plain one. This must match
    // foldTextTokens' guard exactly, or the UI would show a suggestion that
    // silently no-ops when toggled on.
    if (kind === 'size') {
      const tok = new Map(system.textTokens.map((t) => [t.name, t]))
      const keep = tok.get(into)!
      const sameStyle = (n: string) => {
        const t = tok.get(n)!
        return (
          t.fontFamily === keep.fontFamily &&
          t.fontStyle === keep.fontStyle &&
          t.textCase === keep.textCase &&
          t.textDecoration === keep.textDecoration
        )
      }
      if (!from.every(sameStyle)) continue
    }
    const exactRedundantRole =
      kind === 'role' &&
      from.every((name) => {
        const source = system.semanticColors.find((role) => role.name === name)!
        const destination = system.semanticColors.find((role) => role.name === into)!
        return source.alias === destination.alias && (source.darkAlias ?? source.alias) === (destination.darkAlias ?? destination.alias)
      })
    // Confidence is validated upstream (any malformed value already rejected the
    // whole reply); here we only carry a valid one through to the verdict.
    const confidence =
      typeof entry.confidence === 'number' && Number.isFinite(entry.confidence) && entry.confidence >= 0 && entry.confidence <= 1
        ? entry.confidence
        : undefined
    out.push({
      id: `s${out.length}`,
      kind,
      from,
      into,
      rationale:
        typeof entry.rationale === 'string' && entry.rationale.trim()
          ? entry.rationale.trim()
          : `Consolidate ${from.join(', ')} into ${into}.`,
      tier: exactRedundantRole && entry.tier === 'recommended' ? 'recommended' : 'optional',
      defaultSelected: exactRedundantRole && entry.tier === 'recommended',
      ...(confidence !== undefined ? { confidence } : {}),
    })
  }
  return out
}

// --- duplicate-name recovery ------------------------------------------------

/** Return a name unique within `used`, bumping a `-N` suffix on collision
 *  (blue/400 -> blue/400-2 -> blue/400-3). `-a90`-style opacity suffixes are
 *  treated as part of the base (they aren't `-<number>`). Records the result. */
function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name)
    return name
  }
  const m = name.match(/^(.*)-(\d+)$/)
  const base = m ? m[1] : name
  let n = m ? Number(m[2]) + 1 : 2
  while (used.has(`${base}-${n}`)) n++
  const out = `${base}-${n}`
  used.add(out)
  return out
}

/** Disambiguate duplicate `name`s in a list, preserving order and first-wins. */
function dedupeNames<T extends { name: string }>(items: T[]): T[] {
  const used = new Set<string>()
  return items.map((it) => {
    const name = uniqueName(it.name, used)
    return name === it.name ? it : { ...it, name }
  })
}

/** Build color primitives from raw rows: collapse exact (name+value) duplicates
 *  by merging fromIds, and rename any remaining same-name clashes. */
function dedupeColorPrimitives(rows: Record<string, unknown>[]): DesignSystem['colorPrimitives'] {
  const used = new Set<string>()
  const byExact = new Map<string, { name: string; value: string; fromIds: string[] }>()
  const out: { name: string; value: string; fromIds: string[] }[] = []
  for (const r of rows) {
    const name0 = String(r.name)
    const value = String(r.value)
    const fromIds = Array.isArray(r.fromIds) ? (r.fromIds as unknown[]).map(String) : []
    const exactKey = `${name0.toLowerCase()}|${value.toLowerCase()}`
    const exact = byExact.get(exactKey)
    if (exact) {
      for (const id of fromIds) if (!exact.fromIds.includes(id)) exact.fromIds.push(id)
      continue
    }
    const kept = { name: uniqueName(name0, used), value, fromIds }
    out.push(kept)
    byExact.set(exactKey, kept)
  }
  return out
}
