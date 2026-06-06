// Stage 3 (copy-paste mode) — build the AI prompt from the inventory, and parse
// + validate the JSON the user pastes back into a two-collection DesignSystem.

import type { DesignSystem, Inventory, MergeGroup, TextToken } from '../shared/types'

export function buildPrompt(inventory: Inventory, groups: MergeGroup[]): string {
  const payload = {
    colors: inventory.colors.map((c) => ({ id: c.id, hex: c.hex, usage: c.usage, samples: c.samples })),
    type: inventory.type.map((t) => ({
      id: t.id,
      family: t.fontFamily,
      style: t.fontStyle,
      size: t.fontSize,
      lineHeight: t.lineHeight,
      letterSpacing: t.letterSpacing,
      usage: t.usage,
    })),
    suggestedMerges: groups.map((g) => ({ id: g.id, kind: g.kind, members: g.members, reason: g.reason })),
  }

  return `You are a design systems expert. Convert the extracted page inventory into a clean, two-tier design system.

STRUCTURE (two collections)
- "colorPrimitives": tier-1 raw colors. Names use a fixed family + Tailwind scale: family ∈ {neutral,red,orange,amber,yellow,green,teal,blue,indigo,violet,pink}; scale ∈ {50,100,200,300,400,500,600,700,800,900,950} (neutral may also use 0 = white and 1000 = black). Consolidate near-duplicates; every primitive lists "fromIds".
- "semanticColors": tier-2 aliases that point at a primitive by name. Name by ROLE, never by value: background/{canvas,subtle,muted,inverse}, surface/{default,raised,overlay}, text/{default,muted,subtle,on-brand,on-inverse,link}, border/{default,subtle,strong,focus}, icon/{default,muted}, brand/{primary,primary-hover,secondary}, feedback/{success,warning,danger,info}. Only include roles the page actually uses.

TYPOGRAPHY (axes are primitives, NEVER baked into names)
- "fontFamilies": [{ "key": "sans"|"brand"|"mono"|..., "value": "<Figma family>" }]
- "fontWeights": [{ "key": "regular"|"medium"|"semibold"|"bold"|..., "value": "<Figma style string>" }]
- "fontSizes": [{ "key": "xs"|"sm"|"md"|"lg"|"xl"|"2xl"|..., "value": <px> }]
- "textTokens": composites named "{role}/{size}" where role ∈ {display,heading,title,body,label,caption}. Keep EACH distinct weight and italic as its own token: append a weight modifier when the weight is not regular (e.g. body/md-medium, body/md-semibold, body/md-bold) and "-italic" for italic (e.g. body/md-bold-italic); regular upright stays unmodified. Each references familyKey/weightKey/sizeKey and carries lineHeight + letterSpacing.

RULES
- NEVER merge across font family, weight, or italic — those are different styles. Only collapse tokens that are identical in family+weight+italic+line-height+tracking and differ solely by a ≤1px size (use suggestedMerges as the candidates).
- Never put a raw font-family name in a token name (use the family key, e.g. "-brand", only to disambiguate collisions).
- Single mode (no light/dark). Preserve lineHeight and letterSpacing unit+value exactly.

Return ONLY valid JSON in exactly this shape:
{
  "colorPrimitives": [{ "name": "blue/500", "value": "#0088ff", "fromIds": ["c37"] }],
  "semanticColors": [{ "name": "brand/primary", "alias": "blue/500" }],
  "fontFamilies": [{ "key": "sans", "value": "SF Pro" }],
  "fontWeights": [{ "key": "semibold", "value": "Semibold" }],
  "fontSizes": [{ "key": "md", "value": 16 }],
  "textTokens": [
    { "name": "body/md", "fromIds": ["t10"], "familyKey": "sans", "weightKey": "semibold", "sizeKey": "md",
      "lineHeight": { "unit": "PIXELS", "value": 20 }, "letterSpacing": { "unit": "PIXELS", "value": -0.4 } }
  ]
}

INVENTORY
${JSON.stringify(payload, null, 2)}`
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

  const primitiveNames = new Set<string>()
  colorPrimitives.forEach((t, i) => {
    if (typeof t.name !== 'string') errors.push(`colorPrimitives[${i}].name must be a string.`)
    else primitiveNames.add(t.name)
    if (typeof t.value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(String(t.value)))
      errors.push(`colorPrimitives[${i}].value must be a #rrggbb hex.`)
  })
  semanticColors.forEach((t, i) => {
    if (typeof t.alias === 'string' && !primitiveNames.has(t.alias))
      errors.push(`semanticColors[${i}].alias "${t.alias}" is not a defined primitive.`)
  })

  const familyByKey = new Map(fontFamilies.map((f) => [String(f.key), String(f.value)]))
  const weightByKey = new Map(fontWeights.map((w) => [String(w.key), String(w.value)]))
  const sizeByKey = new Map(fontSizes.map((s) => [String(s.key), Number(s.value)]))

  textTokens.forEach((t, i) => {
    if (typeof t.name !== 'string') errors.push(`textTokens[${i}].name must be a string.`)
    if (!familyByKey.has(String(t.familyKey))) errors.push(`textTokens[${i}].familyKey "${t.familyKey}" is undefined.`)
    if (!weightByKey.has(String(t.weightKey))) errors.push(`textTokens[${i}].weightKey "${t.weightKey}" is undefined.`)
    if (!sizeByKey.has(String(t.sizeKey))) errors.push(`textTokens[${i}].sizeKey "${t.sizeKey}" is undefined.`)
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

  const system: DesignSystem = {
    colorPrimitives: colorPrimitives.map((t) => ({
      name: String(t.name),
      value: String(t.value),
      fromIds: Array.isArray(t.fromIds) ? (t.fromIds as unknown[]).map(String) : [],
    })),
    semanticColors: semanticColors.map((t) => ({ name: String(t.name), alias: String(t.alias) })),
    fontFamilies: fontFamilies.map((f) => ({ key: String(f.key), value: String(f.value) })),
    fontWeights: fontWeights.map((w) => ({ key: String(w.key), value: String(w.value) })),
    fontSizes: fontSizes.map((s) => ({ key: String(s.key), value: Number(s.value) })),
    textTokens: resolvedText,
  }
  return { ok: true, system }
}
