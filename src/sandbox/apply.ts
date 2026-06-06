// Stage 5 — apply. Runs in the sandbox. Builds two collections:
//   "Primitives" — raw color + typography-axis variables, hidden from publishing
//   "Semantic"   — color aliases + paint styles + text styles bound to the axes

import type { ApplyOptions, DesignSystem, ApplyResult } from '../shared/types'

function hexToRgba(hex: string): RGBA {
  const clean = hex.replace('#', '')
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
    a: clean.length >= 8 ? parseInt(clean.slice(6, 8), 16) / 255 : 1,
  }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export async function applySystem(system: DesignSystem, options?: ApplyOptions): Promise<ApplyResult> {
  const hidePrimitives = options?.hidePrimitives ?? true
  const result: ApplyResult = { collections: 0, variables: 0, paintStyles: 0, textStyles: 0, errors: [] }

  const existingCollections = figma.variables.getLocalVariableCollections()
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

  const primVarsByName = new Map(primitives.variableIds.map(id => {
    const v = figma.variables.getVariableById(id)
    return [v?.name, v]
  })) as Map<string, Variable>

  const semVarsByName = new Map(semantic.variableIds.map(id => {
    const v = figma.variables.getVariableById(id)
    return [v?.name, v]
  })) as Map<string, Variable>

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

      const existingStyles = figma.getLocalPaintStyles()
      let style = existingStyles.find(s => s.name === sem.name)
      if (!style) {
        style = figma.createPaintStyle()
        style.name = sem.name
        result.paintStyles++
      }
      style.paints = [
        figma.variables.setBoundVariableForPaint({ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', alias),
      ]
    } catch (err) {
      result.errors.push(`semantic ${sem.name}: ${errMsg(err)}`)
    }
  }

  // --- text styles (literal values, then best-effort variable binding) ---
  const existingTextStyles = figma.getLocalTextStyles()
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

      // The primitive values mirror the literals, so these binds are safe.
      bindText(style, 'fontFamily', familyVars.get(token.familyKey), result)
      bindText(style, 'fontStyle', weightVars.get(token.weightKey), result)
      bindText(style, 'fontSize', sizeVars.get(token.sizeKey), result)
      if (token.lineHeightKey) bindText(style, 'lineHeight', lineHeightVars.get(token.lineHeightKey), result)
      if (token.letterSpacingKey) bindText(style, 'letterSpacing', letterSpacingVars.get(token.letterSpacingKey), result)
    } catch (err) {
      result.errors.push(`text ${token.name}: ${errMsg(err)}`)
    }
  }

  return result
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
