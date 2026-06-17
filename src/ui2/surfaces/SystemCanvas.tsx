// The system canvas — the hero surface of System Studio. Renders the immutable
// base DesignSystem the offline pipeline produced: primitive color ramps,
// semantic roles (resolved to their primitive swatch), and type specimens.
// Read-only in M2; curation (rename / repoint / merge toggles) lands in M4.

import type { CSSProperties } from 'react'
import type { ColorPrimitive, DesignSystem, TextToken } from '../../shared/types'
import type { Translator } from '../lib/i18n'
import { Row, Section, Swatch } from '../components'

function familyOf(name: string): string {
  const i = name.indexOf('/')
  return i === -1 ? name : name.slice(0, i)
}

function stepOf(name: string): number {
  const m = name.match(/(\d+)\s*$/)
  return m ? Number(m[1]) : 0
}

interface Family {
  family: string
  items: ColorPrimitive[]
}

function groupPrimitives(prims: ColorPrimitive[]): Family[] {
  const map = new Map<string, ColorPrimitive[]>()
  for (const p of prims) {
    const f = familyOf(p.name)
    const list = map.get(f)
    if (list) list.push(p)
    else map.set(f, [p])
  }
  return [...map.entries()].map(([family, items]) => ({
    family,
    items: [...items].sort((a, b) => stepOf(a.name) - stepOf(b.name)),
  }))
}

function specimenStyle(token: TextToken): CSSProperties {
  const style = token.fontStyle.toLowerCase()
  let weight = 400
  if (style.includes('thin')) weight = 200
  else if (style.includes('light')) weight = 300
  else if (style.includes('medium')) weight = 500
  else if (style.includes('semibold') || style.includes('demibold')) weight = 600
  else if (style.includes('bold')) weight = 700
  else if (style.includes('black') || style.includes('heavy')) weight = 800
  const italic = style.includes('italic') || style.includes('oblique')
  return {
    fontFamily: `${token.fontFamily}, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`,
    fontSize: Math.min(Math.max(token.fontSize, 11), 40),
    fontWeight: weight,
    fontStyle: italic ? 'italic' : 'normal',
    lineHeight: 1.25,
    margin: 0,
  }
}

export function SystemCanvas({ system, t }: { system: DesignSystem; t: Translator }) {
  const primValue = new Map(system.colorPrimitives.map((p) => [p.name, p.value]))
  const families = groupPrimitives(system.colorPrimitives)
  const hasDark = (system.modes ?? []).some((m) => m.toLowerCase() === 'dark')

  return (
    <>
      <Section title={`${t('canvasPrimitives')} · ${system.colorPrimitives.length}`}>
        {families.length === 0 ? (
          <p className="subtle text-sm">{t('canvasEmpty')}</p>
        ) : (
          families.map((f) => (
            <div key={f.family} className="stack" style={{ gap: 'var(--sp-1)' }}>
              <span className="text-xs subtle">{f.family}</span>
              <div className="cluster">
                {f.items.map((p) => (
                  <span key={p.name} title={`${p.name} · ${p.value}`}>
                    <Swatch hex={p.value} size={22} />
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </Section>

      <Section title={`${t('canvasSemantic')} · ${system.semanticColors.length}`}>
        {system.semanticColors.length === 0 ? (
          <p className="subtle text-sm">{t('canvasEmpty')}</p>
        ) : (
          <div>
            {system.semanticColors.map((role) => {
              const lightHex = primValue.get(role.alias) ?? '#00000000'
              const darkHex = role.darkAlias ? primValue.get(role.darkAlias) : undefined
              return (
                <Row
                  key={role.name}
                  leading={
                    <span className="cluster" style={{ gap: 4 }}>
                      <Swatch hex={lightHex} size={20} />
                      {hasDark && darkHex ? <Swatch hex={darkHex} size={20} /> : null}
                    </span>
                  }
                  title={role.name}
                  trailing={<span className="mono subtle">{role.alias}</span>}
                />
              )
            })}
          </div>
        )}
      </Section>

      <Section title={`${t('canvasType')} · ${system.textTokens.length}`}>
        {system.textTokens.length === 0 ? (
          <p className="subtle text-sm">{t('canvasEmpty')}</p>
        ) : (
          <div className="stack">
            {system.textTokens.map((token) => (
              <div key={token.name} className="stack" style={{ gap: 'var(--sp-1)' }}>
                <p style={specimenStyle(token)}>{token.name}</p>
                <span className="text-xs subtle mono">
                  {token.fontFamily} · {token.fontStyle} · {token.fontSize}px
                </span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  )
}
