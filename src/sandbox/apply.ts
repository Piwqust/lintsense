// Stage 5 — apply. Runs in the sandbox. Builds two collections:
//   "Primitives" — raw color + typography-axis variables, hidden from publishing
//   "Semantic"   — color aliases + paint styles + text styles bound to the axes

import { deltaE2000 } from '../core/color'
import type { ApplyOptions, DesignSystem, ApplyResult, TextToken } from '../shared/types'

function hexToRgba(hex: string): RGBA {
  const clean = hex.replace('#', '')
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
    a: clean.length >= 8 ? parseInt(clean.slice(6, 8), 16) / 255 : 1,
  }
}

function rgbToHex(c: RGB): string {
  const h = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0')
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Resolve a collection's variable ids to a name->Variable map (async API). */
async function variablesByName(ids: readonly string[]): Promise<Map<string, Variable>> {
  const vars = await Promise.all(ids.map(id => figma.variables.getVariableByIdAsync(id)))
  const map = new Map<string, Variable>()
  for (const v of vars) if (v) map.set(v.name, v)
  return map
}

export async function applySystem(system: DesignSystem, options?: ApplyOptions): Promise<ApplyResult> {
  const hidePrimitives = options?.hidePrimitives ?? true
  const createStyles = options?.createStyles ?? false
  const result: ApplyResult = { collections: 0, variables: 0, paintStyles: 0, textStyles: 0, boundColors: 0, boundText: 0, boundStyles: 0, errors: [] }

  const existingCollections = await figma.variables.getLocalVariableCollectionsAsync()
  let primitives = existingCollections.find(c => c.name === 'Primitives')
  if (!primitives) {
    primitives = figma.variables.createVariableCollection('Primitives')
    result.collections++
  }
  let semantic = existingCollections.find(c => c.name === 'Semantic')
  if (!semantic) {
    semantic = figma.variables.createVariableCollection('Semantic')
    result.collections++
  }

  const pMode = primitives.modes[0].modeId
  const sMode = semantic.modes[0].modeId

  const primVarsByName = await variablesByName(primitives.variableIds)
  const semVarsByName = await variablesByName(semantic.variableIds)

  // Hoisted once — both paint and text styles are looked up by name below.
  const paintStylesByName = new Map((await figma.getLocalPaintStylesAsync()).map(s => [s.name, s]))
  const existingTextStyles = await figma.getLocalTextStylesAsync()

  // --- color primitives (hidden) ---
  const colorVars = new Map<string, Variable>()
  for (const prim of system.colorPrimitives) {
    try {
      let v = primVarsByName.get(prim.name)
      if (!v) {
        v = figma.variables.createVariable(prim.name, primitives, 'COLOR')
        result.variables++
      }
      v.setValueForMode(pMode, hexToRgba(prim.value))
      v.hiddenFromPublishing = hidePrimitives
      if (prim.pages && prim.pages.length) v.description = `Used on: ${prim.pages.join(', ')}`
      colorVars.set(prim.name, v)
    } catch (err) {
      result.errors.push(`color ${prim.name}: ${errMsg(err)}`)
    }
  }

  // --- typography axis primitives (hidden) ---
  const familyVars = new Map<string, Variable>()
  const weightVars = new Map<string, Variable>()
  const sizeVars = new Map<string, Variable>()
  const lineHeightVars = new Map<string, Variable>()
  const letterSpacingVars = new Map<string, Variable>()

  for (const f of system.fontFamilies) {
    try {
      const name = `font/family/${f.key}`
      let v = primVarsByName.get(name)
      if (!v) { v = figma.variables.createVariable(name, primitives, 'STRING'); result.variables++ }
      v.setValueForMode(pMode, f.value)
      v.hiddenFromPublishing = hidePrimitives
      familyVars.set(f.key, v)
    } catch (err) {
      result.errors.push(`family ${f.key}: ${errMsg(err)}`)
    }
  }
  for (const w of system.fontWeights) {
    try {
      const name = `font/weight/${w.key}`
      let v = primVarsByName.get(name)
      if (!v) { v = figma.variables.createVariable(name, primitives, 'STRING'); result.variables++ }
      v.setValueForMode(pMode, w.value)
      v.hiddenFromPublishing = hidePrimitives
      weightVars.set(w.key, v)
    } catch (err) {
      result.errors.push(`weight ${w.key}: ${errMsg(err)}`)
    }
  }
  for (const s of system.fontSizes) {
    try {
      const name = `font/size/${s.key}`
      let v = primVarsByName.get(name)
      if (!v) { v = figma.variables.createVariable(name, primitives, 'FLOAT'); result.variables++ }
      v.setValueForMode(pMode, s.value)
      v.hiddenFromPublishing = hidePrimitives
      sizeVars.set(s.key, v)
    } catch (err) {
      result.errors.push(`size ${s.key}: ${errMsg(err)}`)
    }
  }
  if (system.lineHeights) {
    for (const lh of system.lineHeights) {
      try {
        const name = `font/line-height/${lh.key}`
        let v = primVarsByName.get(name)
        if (!v) { v = figma.variables.createVariable(name, primitives, 'FLOAT'); result.variables++ }
        v.setValueForMode(pMode, lh.value)
        v.hiddenFromPublishing = hidePrimitives
        lineHeightVars.set(lh.key, v)
      } catch (err) {
        result.errors.push(`line-height ${lh.key}: ${errMsg(err)}`)
      }
    }
  }
  if (system.letterSpacings) {
    for (const ls of system.letterSpacings) {
      try {
        const name = `font/letter-spacing/${ls.key}`
        let v = primVarsByName.get(name)
        if (!v) { v = figma.variables.createVariable(name, primitives, 'FLOAT'); result.variables++ }
        v.setValueForMode(pMode, ls.value)
        v.hiddenFromPublishing = hidePrimitives
        letterSpacingVars.set(ls.key, v)
      } catch (err) {
        result.errors.push(`letter-spacing ${ls.key}: ${errMsg(err)}`)
      }
    }
  }

  // --- semantic color aliases + paint styles ---
  for (const sem of system.semanticColors) {
    const target = colorVars.get(sem.alias)
    if (!target) {
      result.errors.push(`semantic ${sem.name}: unknown primitive "${sem.alias}"`)
      continue
    }
    try {
      let alias = semVarsByName.get(sem.name)
      if (!alias) {
        alias = figma.variables.createVariable(sem.name, semantic, 'COLOR')
        result.variables++
      }
      alias.setValueForMode(sMode, figma.variables.createVariableAlias(target))

      // Minimize color-style creation: variables are applied directly, so a
      // paint style per token is mostly legacy clutter. Only create one when
      // the user opts in; always update an existing same-named style so it
      // keeps resolving through the variable.
      let style = paintStylesByName.get(sem.name)
      if (!style && createStyles) {
        style = figma.createPaintStyle()
        style.name = sem.name
        paintStylesByName.set(sem.name, style)
        result.paintStyles++
      }
      if (style) {
        style.paints = [
          figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', alias),
        ]
      }
    } catch (err) {
      result.errors.push(`semantic ${sem.name}: ${errMsg(err)}`)
    }
  }

  // --- text styles (literal values, then best-effort variable binding) ---
  const tokenStyles: { token: TextToken; styleId: string }[] = []
  for (const token of system.textTokens) {
    try {
      const fontName: FontName = { family: token.fontFamily, style: token.fontStyle }
      await figma.loadFontAsync(fontName)
      let style = existingTextStyles.find(s => s.name === token.name)
      if (!style) {
        style = figma.createTextStyle()
        style.name = token.name
        result.textStyles++
      }
      style.fontName = fontName
      style.fontSize = token.fontSize
      style.lineHeight = token.lineHeight
      style.letterSpacing = token.letterSpacing
      if (token.textCase) style.textCase = token.textCase as TextCase
      if (token.textDecoration) style.textDecoration = token.textDecoration as TextDecoration
      if (token.pages && token.pages.length) style.description = `Used on: ${token.pages.join(', ')}`

      // The primitive values mirror the literals, so these binds are safe.
      bindText(style, 'fontFamily', familyVars.get(token.familyKey), result)
      bindText(style, 'fontStyle', weightVars.get(token.weightKey), result)
      bindText(style, 'fontSize', sizeVars.get(token.sizeKey), result)
      if (token.lineHeightKey) bindText(style, 'lineHeight', lineHeightVars.get(token.lineHeightKey), result)
      if (token.letterSpacingKey) bindText(style, 'letterSpacing', letterSpacingVars.get(token.letterSpacingKey), result)

      tokenStyles.push({ token, styleId: style.id })
    } catch (err) {
      result.errors.push(`text ${token.name}: ${errMsg(err)}`)
    }
  }

  // --- rebind existing page layers to the new tokens ---
  if (options?.rebindLayers ?? true) {
    await rebindLayers(system, colorVars, tokenStyles, options?.mergeDeltaE ?? 2, !!options?.rebindAllPages, result)
  }

  return result
}

// --- layer rebinding --------------------------------------------------------

interface PrimEntry {
  v: Variable
  hex: string
}

function nearestPrimitive(prims: PrimEntry[], hex: string, threshold: number): PrimEntry | undefined {
  let best: PrimEntry | undefined
  let bestD = Infinity
  for (const p of prims) {
    const d = deltaE2000(hex, p.hex)
    if (d < bestD) {
      bestD = d
      best = p
    }
  }
  return best && bestD <= threshold ? best : undefined
}

function rebindPaints(paints: readonly Paint[], prims: PrimEntry[], threshold: number): { paints: Paint[]; count: number } | null {
  let count = 0
  const out = paints.map((p) => {
    if (p.type === 'SOLID' && p.visible !== false) {
      const best = nearestPrimitive(prims, rgbToHex(p.color), threshold)
      if (best) {
        count++
        return figma.variables.setBoundVariableForPaint(p, 'color', best.v)
      }
    }
    return p
  })
  return count > 0 ? { paints: out, count } : null
}

/** Pick the closest text style of the SAME family (never changes a font). */
function pickTextStyle(entries: { token: TextToken; styleId: string }[], family: string, style: string, size: number): string | undefined {
  const sameFamily = entries.filter((e) => e.token.fontFamily === family)
  if (!sameFamily.length) return undefined
  const exact = sameFamily.find((e) => e.token.fontStyle === style && Math.round(e.token.fontSize) === Math.round(size))
  if (exact) return exact.styleId
  const pool = sameFamily.filter((e) => e.token.fontStyle === style)
  const search = pool.length ? pool : sameFamily
  let best = search[0]
  let bestD = Infinity
  for (const e of search) {
    const d = Math.abs(e.token.fontSize - size)
    if (d < bestD) {
      bestD = d
      best = e
    }
  }
  return best.styleId
}

async function rebindLayers(
  system: DesignSystem,
  colorVars: Map<string, Variable>,
  tokenStyles: { token: TextToken; styleId: string }[],
  mergeDeltaE: number,
  allPages: boolean,
  result: ApplyResult,
): Promise<void> {
  const prims: PrimEntry[] = system.colorPrimitives
    .map((p) => ({ v: colorVars.get(p.name), hex: p.value }))
    .filter((e): e is PrimEntry => !!e.v)
  const threshold = Math.max(mergeDeltaE, 1) + 0.5
  const hasText = tokenStyles.length > 0

  // Styles found applied to layers — we bind the STYLE to a variable (once)
  // rather than overwriting the node's fills, which would detach the style.
  const styleIds = new Set<string>()

  const pages = allPages ? figma.root.children : [figma.currentPage]
  for (const page of pages) {
    if (allPages) await page.loadAsync()
    await rebindPage(page, prims, tokenStyles, threshold, hasText, styleIds, result)
  }
  await bindStylesToVariables(styleIds, prims, threshold, result)
}

/** A node uses a paint style when its *StyleId is a non-empty string (not the
 *  figma.mixed symbol). Such a node must keep its style — we never touch its
 *  fills, or the style detaches. */
function styleIdOf(value: string | typeof figma.mixed): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

async function rebindPage(
  page: PageNode,
  prims: PrimEntry[],
  tokenStyles: { token: TextToken; styleId: string }[],
  threshold: number,
  hasText: boolean,
  styleIds: Set<string>,
  result: ApplyResult,
): Promise<void> {
  // Single page walk handles colors (fills + strokes) and text per node.
  for (const node of page.findAll(() => true)) {
    if ('fills' in node && Array.isArray(node.fills)) {
      const sid = styleIdOf((node as GeometryMixin).fillStyleId)
      if (sid) {
        styleIds.add(sid) // keep the style; bind the style itself below
      } else {
        const r = rebindPaints(node.fills, prims, threshold)
        if (r) {
          try {
            ;(node as GeometryMixin).fills = r.paints
            result.boundColors += r.count
          } catch (err) {
            result.errors.push(`rebind fill "${node.name}": ${errMsg(err)}`)
          }
        }
      }
    }
    if ('strokes' in node && Array.isArray(node.strokes)) {
      const sid = styleIdOf((node as GeometryMixin).strokeStyleId)
      if (sid) {
        styleIds.add(sid)
      } else {
        const r = rebindPaints(node.strokes, prims, threshold)
        if (r) {
          try {
            ;(node as GeometryMixin).strokes = r.paints
            result.boundColors += r.count
          } catch (err) {
            result.errors.push(`rebind stroke "${node.name}": ${errMsg(err)}`)
          }
        }
      }
    }

    // text: per styled segment, same-family match only (never changes a font)
    if (hasText && node.type === 'TEXT') {
      try {
        for (const seg of node.getStyledTextSegments(['fontName', 'fontSize'])) {
          const styleId = pickTextStyle(tokenStyles, seg.fontName.family, seg.fontName.style, seg.fontSize)
          if (!styleId) continue
          await figma.loadFontAsync(seg.fontName)
          await node.setRangeTextStyleIdAsync(seg.start, seg.end, styleId)
          result.boundText++
        }
      } catch (err) {
        result.errors.push(`rebind text "${node.name}": ${errMsg(err)}`)
      }
    }
  }
}

/** Bind each solid paint of the given styles to its nearest color variable, so
 *  layers that use these styles keep them — and the style now resolves through a
 *  variable (also reusing existing styles instead of creating new ones). */
async function bindStylesToVariables(
  styleIds: Set<string>,
  prims: PrimEntry[],
  threshold: number,
  result: ApplyResult,
): Promise<void> {
  for (const id of styleIds) {
    try {
      const style = await figma.getStyleByIdAsync(id)
      if (!style || style.type !== 'PAINT') continue
      const ps = style as PaintStyle
      let count = 0
      const paints = ps.paints.map((p) => {
        // Only solid paints carry a single bindable color; gradients are left
        // untouched (per-stop binding isn't supported here).
        if (p.type === 'SOLID' && p.visible !== false && !p.boundVariables?.color) {
          const best = nearestPrimitive(prims, rgbToHex(p.color), threshold)
          if (best) {
            count++
            return figma.variables.setBoundVariableForPaint(p, 'color', best.v)
          }
        }
        return p
      })
      if (count > 0) {
        ps.paints = paints
        result.boundStyles++
      }
    } catch (err) {
      result.errors.push(`bind style: ${errMsg(err)}`)
    }
  }
}

function bindText(style: TextStyle, field: VariableBindableTextField, variable: Variable | undefined, result: ApplyResult) {
  if (!variable) return
  try {
    style.setBoundVariable(field, variable)
  } catch (err) {
    // Binding is a nice-to-have; the literal value is already set.
    result.errors.push(`bind ${style.name}.${field}: ${errMsg(err)}`)
  }
}
