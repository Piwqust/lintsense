// UI iframe entry point. Borrows the reference's *visual language* (dark
// surface, lime-green accent, segmented controls, toggles) but uses LintSense's
// own IA: a guided step-rail pipeline (Scan → Review → Generate → Refine → ✓),
// preview-driven token review, and a single grouped settings sheet.

import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { clusterAll } from './core/cluster'
import { contrastRatio } from './core/color'
import { estimateResult } from './core/estimate'
import { toDTCG } from './core/export'
import { buildHeuristicSystem } from './core/heuristic'
import { annotatePages } from './core/pages'
import { buildPrompt, parseSystem } from './core/prompt'
import { groupByHue, groupPrimitives } from './core/ramp'
import { validateSystem } from './core/validate'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import type { ApplyResult, DesignSystem, Inventory, MergeGroup, PluginSettings, ScanScope } from './shared/types'
import {
  CheckIcon,
  ContrastBadge,
  CopyIcon,
  Field,
  GearIcon,
  LayersIcon,
  ProgressBar,
  Ramp,
  RestartIcon,
  Row,
  Section,
  Segmented,
  Select,
  Specimen,
  SparkIcon,
  Stepper,
  StepRail,
  Toggle,
} from './ui/components'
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

const SAMPLE = 'The quick brown fox'

type Stage = 'scan' | 'review' | 'generate' | 'refine' | 'done'
// Four honest rail nodes; `done` maps past the last node so every step reads as
// complete. The Instant-draft path lands on `refine`, leaving Generate showing
// as done (the system *was* generated) — so the rail never lies.
const STAGE_INDEX: Record<Stage, number> = { scan: 0, review: 1, generate: 2, refine: 3, done: 4 }

const DEFAULTS: PluginSettings = {
  scale: 'tailwind',
  mergeDeltaE: 2,
  semantic: true,
  hidePrimitives: true,
  rebindLayers: true,
  createStyles: false,
  customRules: '',
  provider: 'copy-paste',
  apiKey: '',
  model: '',
  temp: '0.5',
  devMode: false,
  locale: 'en',
  lastColors: 0,
  lastType: 0,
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
  const [selCount, setSelCount] = useState(0)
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

  // Load persisted settings + ask for the current selection size once on mount.
  useEffect(() => {
    post({ type: 'load-settings' })
    post({ type: 'get-selection-count' })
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
        setStage('review')
        // remember last-run counts for the landing
        set('lastColors', msg.inventory.colors.length)
        set('lastType', msg.inventory.type.length)
      } else if (msg.type === 'apply-result') {
        setBusy(false)
        setResult(msg.result)
        setStage('done')
      } else if (msg.type === 'settings') {
        if (msg.settings) setSettings({ ...DEFAULTS, ...msg.settings })
        loadedRef.current = true
      } else if (msg.type === 'selection-count') {
        setSelCount(msg.count)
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
    if (useAI) return setStage('generate')
    finalize(buildHeuristicSystem(inventory, acceptedGroups))
  }
  function finalize(s: DesignSystem) {
    const scoped = settings.semantic ? s : { ...s, semanticColors: [] }
    // Tag each token with the pages it came from (written to variable/style
    // descriptions on apply) so the system carries a page-by-page breakdown.
    setSystem(inventory ? annotatePages(scoped, inventory) : scoped)
    setStage('refine')
  }
  function apply() {
    if (!system) return
    setBusy(true)
    post({
      type: 'apply',
      system,
      options: {
        hidePrimitives: settings.hidePrimitives,
        rebindLayers: settings.rebindLayers,
        mergeDeltaE: settings.mergeDeltaE,
        rebindAllPages: inventory?.meta.scope === 'file',
        createStyles: settings.createStyles,
      },
    })
  }
  function reset() {
    setStage('scan')
    setInventory(null)
    setGroups([])
    setSystem(null)
    setResult(null)
    setError(null)
    post({ type: 'get-selection-count' })
  }

  const railSteps = [t('stepScan'), t('stepReview'), t('stepGenerate'), t('stepRefine')]

  return (
    <div className="app">
      <header className="header">
        <div className="wordmark">
          <span className="mark">
            <SparkIcon size={13} />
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
        <div style={{ padding: '10px 16px 0' }}>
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
          <div className="stage-enter" key={stage} style={{ display: 'contents' }}>
            {stage === 'scan' && (
              <Scan t={t} busy={busy} scope={scope} selCount={selCount} settings={settings} setScope={setScope} onScan={scan} />
            )}
            {stage === 'review' && inventory && (
              <Review
                t={t}
                inventory={inventory}
                groups={groups}
                accepted={accepted}
                semantic={settings.semantic}
                onToggle={(id) => setAccepted((a) => ({ ...a, [id]: !a[id] }))}
                onAcceptAll={(v) => setAccepted(Object.fromEntries(groups.map((g) => [g.id, v])))}
                acceptedGroups={acceptedGroups}
                onGenerate={generate}
              />
            )}
            {stage === 'generate' && inventory && (
              <Generate
                t={t}
                inventory={inventory}
                groups={acceptedGroups}
                provider={settings.provider}
                setProvider={(p) => set('provider', p)}
                onBack={() => setStage('review')}
                onParsed={finalize}
              />
            )}
            {stage === 'refine' && system && (
              <Refine t={t} system={system} settings={settings} set={set} onChange={setSystem} busy={busy} onBack={() => setStage('review')} onApply={apply} />
            )}
            {stage === 'done' && result && <Done t={t} result={result} system={system} devMode={settings.devMode} onReset={reset} />}
          </div>
        </>
      )}
      <ResizeGrip />
    </div>
  )
}

/** Bottom-right drag handle → figma.ui.resize via the sandbox. */
function ResizeGrip() {
  function onDown(e: React.MouseEvent) {
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const startW = window.innerWidth
    const startH = window.innerHeight
    function move(ev: MouseEvent) {
      post({ type: 'resize', width: startW + (ev.clientX - startX), height: startH + (ev.clientY - startY) })
    }
    function up() {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  return (
    <svg className="grip" viewBox="0 0 16 16" onMouseDown={onDown} aria-hidden="true">
      <path d="M6 16L16 6M11 16L16 11" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </svg>
  )
}

// --- settings (single grouped sheet, advanced collapsed) --------------------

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
          <Row label={t('semanticTokens')}>
            <Toggle checked={settings.semantic} onChange={(v) => set('semantic', v)} label={t('semanticTokens')} />
          </Row>
          <Row label={t('applyToLayers')}>
            <Toggle checked={settings.rebindLayers} onChange={(v) => set('rebindLayers', v)} label={t('applyToLayers')} />
          </Row>
          <Row label={t('createStyles')}>
            <Toggle checked={settings.createStyles} onChange={(v) => set('createStyles', v)} label={t('createStyles')} />
          </Row>
        </div>
        <p className="hint">{t('applyToLayersHint')}</p>
        <p className="hint">{t('createStylesHint')}</p>

        <details className="advanced">
          <summary>{t('advanced')}</summary>
          <div className="card">
            <Row label={t('mergeDeltaELabel')}>
              <Stepper value={settings.mergeDeltaE} min={0.5} max={6} step={0.5} onChange={(v) => set('mergeDeltaE', v)} />
            </Row>
            <Row label={t('hidePrimitivesLabel')}>
              <Toggle checked={settings.hidePrimitives} onChange={(v) => set('hidePrimitives', v)} label={t('hidePrimitivesLabel')} />
            </Row>
          </div>
          <Section>{t('secNamingRules')}</Section>
          <Field rows={3} value={settings.customRules} onChange={(v) => set('customRules', v)} placeholder={t('namingRulesPlaceholder')} ariaLabel={t('secNamingRules')} />
        </details>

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
            <Toggle checked={settings.devMode} onChange={(v) => set('devMode', v)} label={t('devMode')} />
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

// --- 1. Scan ----------------------------------------------------------------

function Scan({
  t,
  busy,
  scope,
  selCount,
  settings,
  setScope,
  onScan,
}: {
  t: Translator
  busy: boolean
  scope: ScanScope
  selCount: number
  settings: PluginSettings
  setScope: (s: ScanScope) => void
  onScan: () => void
}) {
  const selectionEmpty = scope === 'selection' && selCount === 0
  const hasLastRun = settings.lastColors > 0 || settings.lastType > 0
  return (
    <>
      <div className="body">
        <div className="hero">
          <div className="hero-icon">
            <LayersIcon size={30} />
          </div>
          <h2>{t('landingTitle')}</h2>
          <p>{t('landingBody')}</p>
          <div className="source">
            <Segmented
              value={scope}
              onChange={setScope}
              options={[
                { label: t('scopePage'), value: 'page' },
                { label: t('scopeSelection'), value: 'selection' },
                { label: t('scopeFile'), value: 'file' },
              ]}
            />
            <div className={`count-badge${selectionEmpty ? ' warn' : ''}`}>
              {scope === 'selection'
                ? selectionEmpty
                  ? t('selectionEmpty')
                  : t('selectionCount', { n: selCount })
                : scope === 'file'
                  ? t('fileHint')
                  : t('wholePageHint')}
            </div>
          </div>
          {hasLastRun && <div className="last-run">{t('lastRun', { c: settings.lastColors, t: settings.lastType })}</div>}
        </div>
        {busy && (
          <div style={{ marginTop: 4 }}>
            <ProgressBar />
            <div className="hint" style={{ textAlign: 'center', marginTop: 8 }}>
              {t('scanning')}
            </div>
          </div>
        )}
      </div>
      <div className="footer">
        <button className="btn-primary" disabled={busy || selectionEmpty} onClick={onScan}>
          {busy ? t('scanning') : t('scan')}
        </button>
      </div>
    </>
  )
}

// --- 2. Review --------------------------------------------------------------

function Review(props: {
  t: Translator
  inventory: Inventory
  groups: MergeGroup[]
  accepted: Record<string, boolean>
  semantic: boolean
  acceptedGroups: MergeGroup[]
  onToggle: (id: string) => void
  onAcceptAll: (v: boolean) => void
  onGenerate: (useAI: boolean) => void
}) {
  const { t, inventory, groups, accepted, semantic, acceptedGroups, onToggle, onAcceptAll, onGenerate } = props
  const colorById = useMemo(() => new Map(inventory.colors.map((c) => [c.id, c])), [inventory])
  const typeById = useMemo(() => new Map(inventory.type.map((tk) => [tk.id, tk])), [inventory])
  const hueGroups = useMemo(() => groupByHue(inventory.colors), [inventory])
  const est = useMemo(() => estimateResult(inventory, acceptedGroups, semantic), [inventory, acceptedGroups, semantic])
  const pageStats = useMemo(() => {
    const pages = inventory.meta.pages ?? []
    if (pages.length <= 1) return []
    return pages.map((p) => ({
      name: p,
      colors: inventory.colors.filter((c) => (c.pages ?? []).includes(p)).length,
      type: inventory.type.filter((tk) => (tk.pages ?? []).includes(p)).length,
    }))
  }, [inventory])

  const empty = inventory.colors.length === 0 && inventory.type.length === 0
  if (empty) {
    return (
      <div className="body">
        <div className="empty">
          <div className="hero-icon">
            <LayersIcon size={30} />
          </div>
          <h2>{t('emptyTitle')}</h2>
          <p style={{ color: 'var(--muted)', maxWidth: 250, margin: 0 }}>{t('emptyBody')}</p>
        </div>
      </div>
    )
  }

  const acceptedCount = groups.filter((g) => accepted[g.id]).length

  return (
    <>
      <div className="body">
        <div className="summary">
          <b>{inventory.meta.pageName}</b> · {t('reviewCounts', { colors: inventory.colors.length, type: inventory.type.length })}
        </div>
        <div className="preflight" style={{ marginBottom: pageStats.length ? 8 : 14 }}>
          <div className="stat" style={{ borderBottom: 'none', padding: '4px 0' }}>
            <span className="k">{t('willProduce')}</span>
            <span className="v">{t('estimate', { p: est.primitives, s: est.semantic, t: est.text })}</span>
          </div>
        </div>

        {pageStats.length > 0 && (
          <div className="preflight" style={{ marginBottom: 14 }}>
            <div className="section" style={{ margin: '2px 0 2px' }}>
              {t('byPage')} · {pageStats.length}
            </div>
            {pageStats.map((p) => (
              <div key={p.name} className="stat">
                <span className="k" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                <span className="v" style={{ fontWeight: 500, flex: '0 0 auto', marginLeft: 8 }}>
                  {t('pageRow', { c: p.colors, t: p.type })}
                </span>
              </div>
            ))}
          </div>
        )}

        {inventory.colors.length > 0 && (
          <>
            <Section>
              {t('colors')} · {inventory.colors.length}
            </Section>
            {hueGroups.map((g) => (
              <Ramp key={g.family} family={g.family} members={g.members} />
            ))}
          </>
        )}

        {inventory.type.length > 0 && (
          <>
            <Section>
              {t('typography')} · {inventory.type.length}
            </Section>
            {inventory.type.map((tk) => (
              <Specimen
                key={tk.id}
                sample={SAMPLE}
                fontFamily={tk.fontFamily}
                fontStyle={tk.fontStyle}
                fontSize={tk.fontSize}
                meta={
                  <>
                    <span>{Math.round(tk.fontSize)}px</span>
                    <span>
                      {tk.fontFamily} {tk.fontStyle}
                    </span>
                  </>
                }
              />
            ))}
          </>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <Section>
            {t('merges')} · {acceptedCount}/{groups.length}
          </Section>
          {groups.length > 0 && (
            <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
              <button className="btn-ghost" style={{ padding: '2px 6px', fontSize: 11 }} onClick={() => onAcceptAll(true)}>
                {t('acceptAll')}
              </button>
              <button className="btn-ghost" style={{ padding: '2px 6px', fontSize: 11 }} onClick={() => onAcceptAll(false)}>
                {t('acceptNone')}
              </button>
            </div>
          )}
        </div>
        {groups.length === 0 ? (
          <p className="hint">{t('noMerges')}</p>
        ) : (
          groups.map((g) => (
            <MergeCard
              key={g.id}
              group={g}
              on={!!accepted[g.id]}
              colorById={colorById}
              typeById={typeById}
              onToggle={() => onToggle(g.id)}
            />
          ))
        )}
      </div>
      <div className="footer">
        <button className="btn" onClick={() => onGenerate(false)}>
          {t('instantDraft')}
        </button>
        <button className="btn-primary" onClick={() => onGenerate(true)}>
          <SparkIcon size={12} />
          {t('generateAI')}
        </button>
      </div>
    </>
  )
}

function MergeCard({
  group,
  on,
  colorById,
  typeById,
  onToggle,
}: {
  group: MergeGroup
  on: boolean
  colorById: Map<string, Inventory['colors'][number]>
  typeById: Map<string, Inventory['type'][number]>
  onToggle: () => void
}) {
  return (
    <div className={`merge-card ${on ? 'on' : 'off'}`}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="merge-vis">
          <span className="merge-before">
            {group.kind === 'color'
              ? group.members.map((id) => {
                  const c = colorById.get(id)
                  return c ? <span key={id} className="dot" style={{ background: c.hex }} title={c.hex} /> : null
                })
              : group.members.map((id) => {
                  const tk = typeById.get(id)
                  return (
                    <span key={id} className="chip">
                      {tk ? `${Math.round(tk.fontSize)}px` : id}
                    </span>
                  )
                })}
          </span>
          <span className="merge-arrow">→</span>
          {group.kind === 'color' ? (
            <span className="dot" style={{ background: colorById.get(group.members[0])?.hex }} />
          ) : (
            <span className="chip">{typeById.get(group.members[0]) ? `${Math.round(typeById.get(group.members[0])!.fontSize)}px` : '1'}</span>
          )}
        </div>
        <div className="merge-reason">{group.reason}</div>
      </div>
      <span className="merge-toggle">
        <Toggle checked={on} onChange={onToggle} label="merge" />
      </span>
    </div>
  )
}

// --- 3. Generate (AI) -------------------------------------------------------

const PROVIDERS: { value: PluginSettings['provider']; live: boolean }[] = [
  { value: 'copy-paste', live: true },
  { value: 'anthropic', live: false },
  { value: 'openai', live: false },
  { value: 'cerebras', live: false },
  { value: 'local', live: false },
]

function Generate(props: {
  t: Translator
  inventory: Inventory
  groups: MergeGroup[]
  provider: PluginSettings['provider']
  setProvider: (p: PluginSettings['provider']) => void
  onBack: () => void
  onParsed: (s: DesignSystem) => void
}) {
  const { t, inventory, groups, provider, setProvider, onBack, onParsed } = props
  const prompt = useMemo(() => buildPrompt(inventory, groups), [inventory, groups])
  const [response, setResponse] = useState('')
  const [showPrompt, setShowPrompt] = useState(false)
  const [copied, setCopied] = useState(false)

  // Live validation: parse on every keystroke so the user sees green/red before
  // committing, instead of a post-hoc error dump.
  const parsed = useMemo(() => (response.trim() ? parseSystem(response) : null), [response])
  const isLive = provider === 'copy-paste'

  return (
    <>
      <div className="body">
        <Section>{t('provider')}</Section>
        <div className="provider-grid">
          {PROVIDERS.map((p) => (
            <button
              key={p.value}
              className={`provider-card${provider === p.value ? ' active' : ''}`}
              onClick={() => p.live && setProvider(p.value)}
              disabled={!p.live}
              style={!p.live ? { cursor: 'default', opacity: 0.7 } : undefined}
            >
              <span className={p.live ? 'badge-live' : 'badge-soon'}>{p.live ? t('live') : t('soon')}</span>
              <div className="pname">{t(`prov_${p.value}` as never)}</div>
              <div className="pdesc">{t(`provd_${p.value}` as never)}</div>
            </button>
          ))}
        </div>

        {isLive ? (
          <>
            <Section>{t('prompt')}</Section>
            <p className="hint" style={{ marginBottom: 8 }}>
              {t('promptHint')}
            </p>
            <button
              className="btn"
              style={{ width: '100%' }}
              onClick={() => {
                copyText(prompt)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1400)
              }}
            >
              {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />} {copied ? t('copied') : t('copyPrompt')}
            </button>
            <button className="btn-ghost" style={{ width: '100%', marginTop: 6 }} onClick={() => setShowPrompt((v) => !v)}>
              {showPrompt ? t('hidePrompt') : t('viewPrompt')}
            </button>
            {showPrompt && <Field rows={5} readOnly value={prompt} ariaLabel={t('prompt')} />}

            <Section>{t('response')}</Section>
            <Field
              rows={6}
              value={response}
              placeholder={t('pasteHere')}
              ariaLabel={t('response')}
              onChange={(v) => setResponse(v)}
            />
            {parsed &&
              (parsed.ok ? (
                <div className="validate ok">
                  <CheckIcon size={13} /> {t('validateOk')}
                </div>
              ) : (
                <div className="validate err">
                  <span>✕ {t('validateErr', { n: parsed.errors.length })}</span>
                </div>
              ))}
            {parsed && !parsed.ok && (
              <div className="banner" style={{ marginTop: 8 }}>
                {parsed.errors.slice(0, 4).map((e, i) => (
                  <div key={i}>· {e}</div>
                ))}
                {parsed.errors.length > 4 && <div className="hint">+{parsed.errors.length - 4} more</div>}
              </div>
            )}
          </>
        ) : (
          <div className="empty" style={{ marginTop: 16 }}>
            <div className="hero-icon">
              <SparkIcon size={24} />
            </div>
            <h2 style={{ fontSize: 14 }}>{t('soonTitle')}</h2>
            <p style={{ color: 'var(--muted)', maxWidth: 250, margin: 0 }}>{t('soonBody')}</p>
          </div>
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack}>
          ← {t('back')}
        </button>
        <button
          className="btn-primary"
          disabled={!isLive || !parsed || !parsed.ok}
          onClick={() => {
            if (parsed && parsed.ok) onParsed(parsed.system)
          }}
        >
          {t('useSystem')}
        </button>
      </div>
    </>
  )
}

// --- 4. Refine --------------------------------------------------------------

type RefineTab = 'semantic' | 'colors' | 'type'

function Refine(props: {
  t: Translator
  system: DesignSystem
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  onChange: (s: DesignSystem) => void
  busy: boolean
  onBack: () => void
  onApply: () => void
}) {
  const { t, system, settings, set, onChange, busy, onBack, onApply } = props
  const [tab, setTab] = useState<RefineTab>(system.semanticColors.length ? 'semantic' : 'colors')
  const valueOf = (name: string) => system.colorPrimitives.find((p) => p.name === name)?.value ?? '#000000'
  const primGroups = useMemo(() => groupPrimitives(system.colorPrimitives), [system.colorPrimitives])
  const issues = useMemo(() => validateSystem(system), [system])
  const issueFor = (scope: 'primitive' | 'semantic' | 'text', index: number) => issues.some((i) => i.scope === scope && i.index === index)

  const renamePrimitive = (name0: string, name: string) => {
    onChange({
      ...system,
      colorPrimitives: system.colorPrimitives.map((tkn) => (tkn.name === name0 ? { ...tkn, name } : tkn)),
      semanticColors: system.semanticColors.map((s) => (s.alias === name0 ? { ...s, alias: name } : s)),
    })
  }
  const renameSemantic = (i: number, name: string) =>
    onChange({ ...system, semanticColors: system.semanticColors.map((s, k) => (k === i ? { ...s, name } : s)) })
  const renameText = (i: number, name: string) =>
    onChange({ ...system, textTokens: system.textTokens.map((tkn, k) => (k === i ? { ...tkn, name } : tkn)) })

  // Background for contrast checks: prefer a canvas/background semantic, else white.
  const bg = useMemo(() => {
    const canvas = system.semanticColors.find((s) => /background\/(canvas|default)/.test(s.name))
    return canvas ? valueOf(canvas.alias) : '#ffffff'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system])

  // group semantic colors by category (text/background/border/…)
  const semByCat = useMemo(() => {
    const map = new Map<string, { s: DesignSystem['semanticColors'][number]; i: number }[]>()
    system.semanticColors.forEach((s, i) => {
      const cat = s.name.split('/')[0]
      ;(map.get(cat) ?? map.set(cat, []).get(cat)!).push({ s, i })
    })
    return [...map.entries()]
  }, [system.semanticColors])

  return (
    <>
      <div className="body">
        <div className="collections">
          <div className="coll">
            <div className="k">
              <span className="dot" style={{ width: 8, height: 8, background: 'var(--faint)', border: 'none' }} /> {t('collPrimitives')}
            </div>
            <div className="v">{system.colorPrimitives.length}</div>
            <div className="sub">{settings.hidePrimitives ? t('hidden') : t('visible')}</div>
          </div>
          <div className="coll">
            <div className="k">
              <span className="dot" style={{ width: 8, height: 8, background: 'var(--accent)', border: 'none' }} /> {t('collSemantic')}
            </div>
            <div className="v">{system.semanticColors.length + system.textTokens.length}</div>
            <div className="sub">{t('collSemanticSub', { c: system.semanticColors.length, t: system.textTokens.length })}</div>
          </div>
        </div>
        <div className="row" style={{ marginBottom: 2 }}>
          <span className="row-label">{t('hidePrimitivesLabel')}</span>
          <Toggle checked={settings.hidePrimitives} onChange={(v) => set('hidePrimitives', v)} label={t('hidePrimitivesLabel')} />
        </div>
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="row-label">{t('applyToLayers')}</span>
          <Toggle checked={settings.rebindLayers} onChange={(v) => set('rebindLayers', v)} label={t('applyToLayers')} />
        </div>
        {busy && (
          <div style={{ marginBottom: 10 }}>
            <ProgressBar />
          </div>
        )}

        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { label: t('semantic'), value: 'semantic' },
            { label: t('primitives'), value: 'colors' },
            { label: t('type'), value: 'type' },
          ]}
        />
        <div style={{ height: 12 }} />

        {tab === 'semantic' &&
          (system.semanticColors.length === 0 ? (
            <p className="hint">{t('noSemantic')}</p>
          ) : (
            semByCat.map(([cat, items]) => (
              <div key={cat}>
                <div className="role-cat">{cat}</div>
                {items.map(({ s, i }) => {
                  // Only check roles that actually sit on the canvas background;
                  // "on-*" / inverse roles pair with other surfaces, so a check
                  // against the canvas would be misleading.
                  const isText = /^(text|icon)\//.test(s.name) && !/\/on-|inverse/.test(s.name)
                  const ratio = contrastRatio(valueOf(s.alias), bg)
                  return (
                    <div key={i} className="token-row">
                      <span className="dot" style={{ background: valueOf(s.alias) }} />
                      <input
                        className={`name-input${issueFor('semantic', i) ? ' bad' : ''}`}
                        value={s.name}
                        aria-label={t('semantic')}
                        onChange={(e) => renameSemantic(i, e.target.value)}
                      />
                      {isText && <ContrastBadge ratio={ratio} />}
                      <span className="chip alias">{s.alias}</span>
                    </div>
                  )
                })}
              </div>
            ))
          ))}

        {tab === 'colors' && (
          <>
            <p className="hint" style={{ marginBottom: 10 }}>
              {t('primitivesHint')}
            </p>
            {primGroups.map((g) => (
              <div key={g.family} className="ramp">
                <div className="ramp-head">
                  <span className="ramp-fam">{g.family}</span>
                  <span className="ramp-count">{g.items.length}</span>
                </div>
                {g.items.map((p) => (
                  <div key={p.name} className="token-row">
                    <span className="dot" style={{ background: p.value }} />
                    <input
                      className={`name-input${issueFor('primitive', system.colorPrimitives.indexOf(p)) ? ' bad' : ''}`}
                      value={p.name}
                      aria-label={t('primitives')}
                      onChange={(e) => renamePrimitive(p.name, e.target.value)}
                    />
                    <span className="hint" style={{ margin: 0 }}>
                      {p.value}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </>
        )}

        {tab === 'type' && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
              {system.fontFamilies.map((f) => (
                <span key={f.key} className="chip">
                  {f.key}: {f.value}
                </span>
              ))}
            </div>
            {system.textTokens.map((tkn, i) => (
              <div key={i} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>
                <Specimen
                  sample={SAMPLE}
                  fontFamily={tkn.fontFamily}
                  fontStyle={tkn.fontStyle}
                  fontSize={tkn.fontSize}
                  meta={<span>{Math.round(tkn.fontSize)}px</span>}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 6 }}>
                  <input
                    className={`name-input${issueFor('text', i) ? ' bad' : ''}`}
                    value={tkn.name}
                    aria-label={t('type')}
                    onChange={(e) => renameText(i, e.target.value)}
                  />
                  <span className="badge">{tkn.fontStyle}</span>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
      <div className="footer">
        <button className="btn-ghost" onClick={onBack} aria-label={t('back')}>
          ←
        </button>
        <button className="btn" onClick={() => copyText(toDTCG(system))}>
          {t('exportDtcg')}
        </button>
        <button className="btn-primary" disabled={busy || issues.length > 0} onClick={onApply} title={issues.length > 0 ? t('fixIssues', { n: issues.length }) : undefined}>
          {busy ? t('applying') : t('apply')}
        </button>
      </div>
    </>
  )
}

// --- 5. Done ----------------------------------------------------------------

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
            <CheckIcon size={26} />
          </div>
          <div className="done-title">{t('doneTitle')}</div>
        </div>

        <div className="preflight">
          <div className="stat">
            <span className="k">{t('statCollections')}</span>
            <span className="v">{result.collections}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statVariables')}</span>
            <span className="v">{result.variables}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statColorStyles')}</span>
            <span className="v">{result.paintStyles}</span>
          </div>
          <div className="stat">
            <span className="k">{t('statTextStyles')}</span>
            <span className="v">{result.textStyles}</span>
          </div>
          {result.boundStyles > 0 && (
            <div className="stat">
              <span className="k">{t('statStylesLinked')}</span>
              <span className="v">{result.boundStyles}</span>
            </div>
          )}
          {(result.boundColors > 0 || result.boundText > 0) && (
            <div className="stat">
              <span className="k">{t('statRebound')}</span>
              <span className="v">
                {result.boundColors} · {result.boundText}
              </span>
            </div>
          )}
        </div>

        <div className="next-actions">
          <button className="link-row" onClick={() => post({ type: 'reveal', target: 'primitives' })}>
            <span>{t('revealVariables')}</span>
            <span className="hint" style={{ margin: 0 }}>
              →
            </span>
          </button>
          {system && (
            <button className="link-row" onClick={() => copyText(toDTCG(system))}>
              <span>{t('exportDtcg')}</span>
              <CopyIcon size={14} />
            </button>
          )}
        </div>

        <p className="undo-note" style={{ textAlign: 'center', marginTop: 12 }}>
          {t('undoNote')}
        </p>

        {devMode && result.errors.length > 0 && (
          <details className="advanced" style={{ marginTop: 8 }}>
            <summary>{t('errorLog', { n: result.errors.length })}</summary>
            <div className="banner" style={{ textAlign: 'left' }}>
              {result.errors.slice(0, 50).map((e, i) => (
                <div key={i}>· {e}</div>
              ))}
            </div>
          </details>
        )}
      </div>
      <div className="footer">
        <button className="btn-primary" onClick={onReset}>
          {t('runAgain')}
        </button>
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
