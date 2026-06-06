// UI iframe entry point. Borrows the reference's *visual language* (dark
// surface, lime-green accent, segmented controls, toggles, green section
// labels) but uses LintSense's own IA: a guided step-rail pipeline plus a
// single grouped settings sheet.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { clusterAll } from './core/cluster'
import { toDTCG } from './core/export'
import { buildHeuristicSystem } from './core/heuristic'
import { buildPrompt, parseSystem } from './core/prompt'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import type { ApplyResult, DesignSystem, Inventory, MergeGroup, PluginSettings, ScanScope } from './shared/types'
import { Field, GearIcon, LayersIcon, Row, Section, Segmented, Select, SparkIcon, StepRail, Stepper, Toggle } from './ui/components'
import { makeT, type Locale, type Translator } from './ui/i18n'

function post(message: UIToPlugin): void {
  parent.postMessage({ pluginMessage: message }, '*')
}

function fallbackCopyText(text: string): void {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    document.execCommand('copy')
  } catch {
    /* manual selection fallback */
  }
  document.body.removeChild(ta)
}

function copyText(text: string): void {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(() => fallbackCopyText(text))
  } else {
    fallbackCopyText(text)
  }
}

type Stage = 'scan' | 'extract' | 'ai' | 'system' | 'done'
const STAGE_INDEX: Record<Stage, number> = { scan: 0, extract: 1, ai: 2, system: 3, done: 4 }

const DEFAULTS: PluginSettings = {
  scale: 'tailwind',
  mergeDeltaE: 2,
  semantic: true,
  hidePrimitives: true,
  rebindLayers: true,
  customRules: '',
  provider: 'copy-paste',
  apiKey: '',
  model: '',
  temp: '0.5',
  devMode: false,
  locale: 'en',
}

/** Settings safe to put on the clipboard — never includes the API key. */
function redactSettings(s: PluginSettings): Partial<PluginSettings> {
  const copy: Partial<PluginSettings> = { ...s }
  delete copy.apiKey
  return copy
}

function App() {
  const [showSettings, setShowSettings] = useState(false)
  const [stage, setStage] = useState<Stage>('scan')
  const [scope, setScope] = useState<ScanScope>('page')
  const [settings, setSettings] = useState<PluginSettings>(DEFAULTS)
  const t = useMemo(() => makeT(settings.locale), [settings.locale])
  const loadedRef = useRef(false)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [groups, setGroups] = useState<MergeGroup[]>([])
  const [accepted, setAccepted] = useState<Record<string, boolean>>({})
  const [system, setSystem] = useState<DesignSystem | null>(null)
  const [result, setResult] = useState<ApplyResult | null>(null)

  function set<K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) {
    setSettings((s) => ({ ...s, [key]: value }))
  }

  // Load persisted settings once on mount.
  useEffect(() => {
    post({ type: 'load-settings' })
  }, [])

  // Persist settings whenever they change (after the initial load).
  useEffect(() => {
    if (!loadedRef.current) return
    post({ type: 'save-settings', settings })
  }, [settings])

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const msg = event.data.pluginMessage as PluginToUI | undefined
      if (!msg) return
      if (msg.type === 'inventory') {
        setBusy(false)
        setInventory(msg.inventory)
        setError(null)
        setStage('extract')
      } else if (msg.type === 'apply-result') {
        setBusy(false)
        setResult(msg.result)
        setStage('done')
      } else if (msg.type === 'settings') {
        if (msg.settings) setSettings({ ...DEFAULTS, ...msg.settings })
        loadedRef.current = true
      } else if (msg.type === 'error') {
        setBusy(false)
        setError(msg.message)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // Cluster whenever the inventory or the ΔE threshold changes (so adjusting
  // Merge ΔE re-runs without a rescan). Cancels stale runs.
  useEffect(() => {
    if (!inventory) return
    let cancelled = false
    clusterAll(inventory, settings.mergeDeltaE)
      .then((g) => {
        if (cancelled) return
        setGroups(g)
        setAccepted(Object.fromEntries(g.map((x) => [x.id, true])))
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [inventory, settings.mergeDeltaE])

  const acceptedGroups = useMemo(() => groups.filter((g) => accepted[g.id]), [groups, accepted])

  function scan() {
    setBusy(true)
    setError(null)
    post({ type: 'scan', scope })
  }
  function generate(useAI: boolean) {
    if (!inventory) return
    if (useAI) return setStage('ai')
    finalize(buildHeuristicSystem(inventory, acceptedGroups))
  }
  function finalize(s: DesignSystem) {
    setSystem(settings.semantic ? s : { ...s, semanticColors: [] })
    setStage('system')
  }
  function apply() {
    if (!system) return
    setBusy(true)
    post({
      type: 'apply',
      system,
      options: { hidePrimitives: settings.hidePrimitives, rebindLayers: settings.rebindLayers, mergeDeltaE: settings.mergeDeltaE },
    })
  }
  function reset() {
    setStage('scan')
    setInventory(null)
    setGroups([])
    setSystem(null)
    setResult(null)
    setError(null)
  }

  const railSteps = [t('stepScan'), t('stepReview'), t('stepGenerate'), t('stepApply')]

  return (
    <div className="app">
      <header className="header">
        <div className="wordmark">
          <span className="mark">
            <SparkIcon size={12} />
          </span>
          {showSettings ? t('settings') : 'LintSense'}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {!showSettings && stage !== 'scan' && (
            <button className="gear" title={t('rescan')} aria-label={t('rescan')} onClick={reset}>
              <RestartIcon />
            </button>
          )}
          <button
            className={`gear${showSettings ? ' active' : ''}`}
            title={t('settings')}
            aria-label={t('settings')}
            onClick={() => setShowSettings((v) => !v)}
          >
            <GearIcon />
          </button>
        </div>
      </header>

      {error && (
        <div style={{ padding: '10px 14px 0' }}>
          <div className="banner">{error}</div>
        </div>
      )}

      {showSettings ? (
        <SettingsSheet
          t={t}
          settings={settings}
          set={set}
          onCopy={() => copyText(JSON.stringify(redactSettings(settings), null, 2))}
          onReset={() => setSettings({ ...DEFAULTS, locale: settings.locale })}
        />
      ) : (
        <>
          <StepRail steps={railSteps} current={STAGE_INDEX[stage]} />
          {stage === 'scan' && <Landing t={t} busy={busy} scope={scope} setScope={setScope} onScan={scan} />}
          {stage === 'extract' && inventory && (
            <Extract
              t={t}
              inventory={inventory}
              groups={groups}
              accepted={accepted}
              onToggle={(id) => setAccepted((a) => ({ ...a, [id]: !a[id] }))}
              onGenerate={generate}
            />
          )}
          {stage === 'ai' && inventory && (
            <AIStep t={t} inventory={inventory} groups={acceptedGroups} onBack={() => setStage('extract')} onParsed={finalize} />
          )}
          {stage === 'system' && system && (
            <SystemStep t={t} system={system} onChange={setSystem} busy={busy} onBack={() => setStage('extract')} onApply={apply} />
          )}
          {stage === 'done' && result && <Done t={t} result={result} system={system} devMode={settings.devMode} onReset={reset} />}
        </>
      )}
    </div>
  )
}

function RestartIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  )
}

// --- settings (single grouped sheet, our own IA) ----------------------------

function SettingsSheet(props: {
  t: Translator
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  onCopy: () => void
  onReset: () => void
}) {
  const { t, settings, set, onCopy, onReset } = props
  return (
    <>
      <div className="body">
        <Section>{t('secGeneration')}</Section>
        <div className="card">
          <Row label={t('colorScale')}>
            <Select
              value={settings.scale}
              onChange={(v) => set('scale', v)}
              options={[
                { label: t('scaleTailwind'), value: 'tailwind' },
                { label: t('scaleRadix'), value: 'radix' },
              ]}
            />
          </Row>
          <Row label={t('mergeDeltaELabel')}>
            <Stepper value={settings.mergeDeltaE} min={0.5} max={6} step={0.5} onChange={(v) => set('mergeDeltaE', v)} />
          </Row>
          <Row label={t('semanticTokens')}>
            <Toggle checked={settings.semantic} onChange={(v) => set('semantic', v)} />
          </Row>
          <Row label={t('hidePrimitivesLabel')}>
            <Toggle checked={settings.hidePrimitives} onChange={(v) => set('hidePrimitives', v)} />
          </Row>
          <Row label={t('applyToLayers')}>
            <Toggle checked={settings.rebindLayers} onChange={(v) => set('rebindLayers', v)} />
          </Row>
        </div>
        <p className="hint">{t('applyToLayersHint')}</p>

        <Section>{t('secAiProvider')}</Section>
        <div className="card">
          <Row label={t('providerLabel')}>
            <Select
              value={settings.provider}
              onChange={(v) => set('provider', v)}
              options={[
                { label: t('provCopyPaste'), value: 'copy-paste' },
                { label: 'Anthropic', value: 'anthropic' },
                { label: 'OpenAI', value: 'openai' },
                { label: 'Cerebras', value: 'cerebras' },
                { label: t('provLocal'), value: 'local' },
              ]}
            />
          </Row>
          <Row label={t('apiKeyLabel')}>
            <Field password value={settings.apiKey} onChange={(v) => set('apiKey', v)} placeholder="••••••••" />
          </Row>
          <Row label={t('modelLabel')}>
            <Field value={settings.model} onChange={(v) => set('model', v)} placeholder="auto" />
          </Row>
          <Row label={t('temperatureLabel')}>
            <Field value={settings.temp} onChange={(v) => set('temp', v)} />
          </Row>
        </div>
        <p className="hint">{t('providerHint')}</p>

        <Section>{t('secNamingRules')}</Section>
        <Field rows={3} value={settings.customRules} onChange={(v) => set('customRules', v)} placeholder={t('namingRulesPlaceholder')} />

        <Section>{t('secPreferences')}</Section>
        <div className="card">
          <Row label={t('language')}>
            <Segmented
              value={settings.locale}
              onChange={(v: Locale) => set('locale', v)}
              options={[
                { label: 'EN', value: 'en' },
                { label: 'RU', value: 'ru' },
              ]}
            />
          </Row>
          <Row label={t('devMode')}>
            <Toggle checked={settings.devMode} onChange={(v) => set('devMode', v)} />
          </Row>
        </div>
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onReset}>
          {t('reset')}
        </button>
        <button className="btn" onClick={onCopy}>
          {t('copySettings')}
        </button>
      </div>
    </>
  )
}

// --- pipeline ---------------------------------------------------------------

function Landing({
  t,
  busy,
  scope,
  setScope,
  onScan,
}: {
  t: Translator
  busy: boolean
  scope: ScanScope
  setScope: (s: ScanScope) => void
  onScan: () => void
}) {
  return (
    <>
      <div className="body">
        <div className="empty">
          <div className="empty-icon">
            <LayersIcon size={30} />
          </div>
          <h2>{t('landingTitle')}</h2>
          <p>{t('landingBody')}</p>
          <div style={{ width: 200 }}>
            <Segmented
              value={scope}
              onChange={setScope}
              options={[
                { label: t('scopePage'), value: 'page' },
                { label: t('scopeSelection'), value: 'selection' },
              ]}
            />
          </div>
        </div>
      </div>
      <div className="footer">
        <button className="btn-primary" disabled={busy} onClick={onScan}>
          {busy ? t('scanning') : t('scan')}
        </button>
      </div>
    </>
  )
}

function Extract(props: {
  t: Translator
  inventory: Inventory
  groups: MergeGroup[]
  accepted: Record<string, boolean>
  onToggle: (id: string) => void
  onGenerate: (useAI: boolean) => void
}) {
  const { t, inventory, groups, accepted, onToggle, onGenerate } = props
  const [sub, setSub] = useState<'tokens' | 'merges'>('tokens')
  const colorById = useMemo(() => new Map(inventory.colors.map((c) => [c.id, c])), [inventory])
  const typeById = useMemo(() => new Map(inventory.type.map((tk) => [tk.id, tk])), [inventory])

  const empty = inventory.colors.length === 0 && inventory.type.length === 0
  if (empty) {
    return (
      <div className="body">
        <div className="empty">
          <div className="empty-icon">
            <LayersIcon size={30} />
          </div>
          <h2>{t('emptyTitle')}</h2>
          <p>{t('emptyBody')}</p>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="body">
        <div className="summary">
          {t('extractSummary', {
            page: inventory.meta.pageName,
            colors: inventory.colors.length,
            type: inventory.type.length,
            merges: groups.length,
          })}
        </div>
        <div style={{ margin: '8px 0 12px' }}>
          <Segmented
            value={sub}
            onChange={setSub}
            options={[
              { label: t('extracted'), value: 'tokens' },
              { label: `${t('merges')} (${groups.length})`, value: 'merges' },
            ]}
          />
        </div>

        {sub === 'tokens' && (
          <>
            <Section>{t('colors')}</Section>
            <div className="swatch-grid">
              {inventory.colors.map((c) => (
                <div key={c.id}>
                  <div className="swatch" style={{ background: c.hex }} />
                  <div className="swatch-cap">{c.hex}</div>
                </div>
              ))}
            </div>
            <Section>{t('typography')}</Section>
            {inventory.type.map((tk) => (
              <div key={tk.id} className="token-row">
                <span style={{ fontWeight: 600, width: 44 }}>{Math.round(tk.fontSize)}px</span>
                <span className="row-label">
                  {tk.fontFamily} {tk.fontStyle}
                </span>
              </div>
            ))}
          </>
        )}

        {sub === 'merges' &&
          (groups.length === 0 ? (
            <p className="hint">{t('noMerges')}</p>
          ) : (
            groups.map((g) => (
              <label key={g.id} className="merge-row">
                <input type="checkbox" checked={!!accepted[g.id]} onChange={() => onToggle(g.id)} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                    {g.kind === 'color'
                      ? g.members.map((id) => {
                          const c = colorById.get(id)
                          return c ? <span key={id} className="dot" style={{ background: c.hex }} title={c.hex} /> : null
                        })
                      : g.members.map((id) => {
                          const tk = typeById.get(id)
                          return (
                            <span key={id} className="chip">
                              {tk ? `${Math.round(tk.fontSize)}px` : id}
                            </span>
                          )
                        })}
                  </div>
                  <div className="hint">{g.reason}</div>
                </div>
              </label>
            ))
          ))}
      </div>
      <div className="footer">
        <button className="btn" onClick={() => onGenerate(false)}>
          {t('quick')}
        </button>
        <button className="btn-primary" onClick={() => onGenerate(true)}>
          {t('generateAI')}
        </button>
      </div>
    </>
  )
}

function AIStep(props: {
  t: Translator
  inventory: Inventory
  groups: MergeGroup[]
  onBack: () => void
  onParsed: (s: DesignSystem) => void
}) {
  const { t, inventory, groups, onBack, onParsed } = props
  const prompt = useMemo(() => buildPrompt(inventory, groups), [inventory, groups])
  const [response, setResponse] = useState('')
  const [errors, setErrors] = useState<string[]>([])

  return (
    <>
      <div className="body">
        <Section>{t('prompt')}</Section>
        <p className="hint" style={{ marginBottom: 8 }}>
          {t('promptHint')}
        </p>
        <button className="btn" style={{ flex: 'unset', width: '100%' }} onClick={() => copyText(prompt)}>
          {t('copyPrompt')}
        </button>
        <div style={{ height: 8 }} />
        <Field rows={5} readOnly value={prompt} />
        <Section>{t('response')}</Section>
        <Field
          rows={5}
          value={response}
          placeholder={t('pasteHere')}
          onChange={(v) => {
            setResponse(v)
            setErrors([])
          }}
        />
        {errors.length > 0 && (
          <div className="banner" style={{ marginTop: 8 }}>
            {errors.slice(0, 4).map((e, i) => (
              <div key={i}>· {e}</div>
            ))}
          </div>
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack}>
          ← {t('back')}
        </button>
        <button
          className="btn-primary"
          disabled={!response.trim()}
          onClick={() => {
            const r = parseSystem(response)
            if (r.ok) onParsed(r.system)
            else setErrors(r.errors)
          }}
        >
          {t('parse')}
        </button>
      </div>
    </>
  )
}

function SystemStep(props: {
  t: Translator
  system: DesignSystem
  onChange: (s: DesignSystem) => void
  busy: boolean
  onBack: () => void
  onApply: () => void
}) {
  const { t, system, onChange, busy, onBack, onApply } = props
  const [sub, setSub] = useState<'semantic' | 'primitives' | 'type'>('semantic')
  const valueOf = (name: string) => system.colorPrimitives.find((p) => p.name === name)?.value ?? '#000'

  const renamePrimitive = (i: number, name: string) => {
    const old = system.colorPrimitives[i].name
    onChange({
      ...system,
      colorPrimitives: system.colorPrimitives.map((tkn, k) => (k === i ? { ...tkn, name } : tkn)),
      semanticColors: system.semanticColors.map((s) => (s.alias === old ? { ...s, alias: name } : s)),
    })
  }
  const renameSemantic = (i: number, name: string) =>
    onChange({ ...system, semanticColors: system.semanticColors.map((s, k) => (k === i ? { ...s, name } : s)) })
  const renameText = (i: number, name: string) =>
    onChange({ ...system, textTokens: system.textTokens.map((tkn, k) => (k === i ? { ...tkn, name } : tkn)) })

  return (
    <>
      <div className="body">
        <div className="summary">
          {t('systemSummary', {
            prim: system.colorPrimitives.length,
            sem: system.semanticColors.length,
            text: system.textTokens.length,
          })}
        </div>
        <div style={{ margin: '8px 0 12px' }}>
          <Segmented
            value={sub}
            onChange={setSub}
            options={[
              { label: t('semantic'), value: 'semantic' },
              { label: t('primitives'), value: 'primitives' },
              { label: t('type'), value: 'type' },
            ]}
          />
        </div>

        {sub === 'semantic' &&
          system.semanticColors.map((s, i) => (
            <div key={i} className="token-row">
              <span className="dot" style={{ background: valueOf(s.alias) }} />
              <input className="name-input" value={s.name} onChange={(e) => renameSemantic(i, e.target.value)} />
              <span className="chip">{s.alias}</span>
            </div>
          ))}

        {sub === 'primitives' &&
          system.colorPrimitives.map((tkn, i) => (
            <div key={i} className="token-row">
              <span className="dot" style={{ background: tkn.value }} />
              <input className="name-input" value={tkn.name} onChange={(e) => renamePrimitive(i, e.target.value)} />
              <span className="hint">{tkn.value}</span>
            </div>
          ))}

        {sub === 'type' && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
              {system.fontFamilies.map((f) => (
                <span key={f.key} className="chip">
                  {f.key}: {f.value}
                </span>
              ))}
            </div>
            {system.textTokens.map((tkn, i) => (
              <div key={i} className="token-row">
                <input className="name-input" value={tkn.name} onChange={(e) => renameText(i, e.target.value)} />
                <span className="hint">
                  {tkn.fontFamily} {tkn.fontStyle} · {Math.round(tkn.fontSize)}px
                </span>
              </div>
            ))}
          </>
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack}>
          ←
        </button>
        <button className="btn" onClick={() => copyText(toDTCG(system))}>
          {t('copyDtcg')}
        </button>
        <button className="btn-primary" disabled={busy} onClick={onApply}>
          {busy ? t('applying') : t('apply')}
        </button>
      </div>
    </>
  )
}

function Done(props: {
  t: Translator
  result: ApplyResult
  system: DesignSystem | null
  devMode: boolean
  onReset: () => void
}) {
  const { t, result, system, devMode, onReset } = props
  return (
    <>
      <div className="body">
        <div className="center">
          <div className="big-check">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </div>
          <div>{t('doneSummary', { v: result.variables, p: result.paintStyles, t: result.textStyles })}</div>
          {(result.boundColors > 0 || result.boundText > 0) && (
            <div className="hint">{t('doneRebound', { c: result.boundColors, t: result.boundText })}</div>
          )}
          {devMode && result.errors.length > 0 && (
            <div className="banner" style={{ width: '100%', textAlign: 'left' }}>
              {result.errors.slice(0, 50).map((e, i) => (
                <div key={i}>· {e}</div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="footer">
        {system && (
          <button className="btn" onClick={() => copyText(toDTCG(system))}>
            {t('copyDtcg')}
          </button>
        )}
        <button className="btn-primary" onClick={onReset}>
          {t('done')}
        </button>
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
