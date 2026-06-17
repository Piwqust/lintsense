// AI surfaces (M6). Two flows in one drawer:
//   Generate — turn the scanned inventory into a full DesignSystem via an LLM,
//     either copy-paste (build prompt → paste reply → parseSystem validates) or
//     a live call (generateSystem through the lifted aiClient + relay).
//   Review  — classify ambiguous semantic roles against the controlled
//     vocabulary (buildAiReviewPlan/Prompt → parseAiReviewResponse), cached by
//     fingerprint so unchanged roles are never re-sent.
// Credentials are session-only (held by the parent, never persisted). The
// transport boundary is surfaced: hosted providers need the local relay;
// Anthropic and Local are direct.

import { useMemo, useState } from 'react'
import { PROVIDER_CAPABILITIES, normalizeLocalBaseUrl, type LiveProvider } from '../../core/ai'
import { buildPrompt, parseSystem } from '../../core/prompt'
import {
  buildAiReviewPlan,
  buildAiReviewPrompt,
  parseAiReviewResponse,
  type AiReviewDecision,
  type AiReviewPlan,
} from '../../core/aiReview'
import type { DesignSystem, Inventory, KeyColors, MergeGroup, PluginSettings, Provider } from '../../shared/types'
import { generateSystem, generateText, keyFor, modelFor, type SessionCredentials } from '../lib/aiClient'
import { PROVIDERS, writeProviderModel } from '../lib/providers'
import { copyText } from '../lib/clipboard'
import type { Translator } from '../lib/i18n'
import { Badge, Banner, Button, Drawer, Field, Section, Segmented, Select, Spinner, Textarea, TextInput } from '../components'

interface AiPanelProps {
  t: Translator
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => void
  credentials: SessionCredentials
  setCredential: (provider: LiveProvider, value: string) => void
  inventory: Inventory
  groups: MergeGroup[]
  keyHexes: KeyColors
  final: DesignSystem
  onUseSystem: (system: DesignSystem) => void
  onReviewResolved: (plan: AiReviewPlan, decisions: AiReviewDecision[]) => void
  onClose: () => void
}

type Tab = 'generate' | 'review'

function transportNote(t: Translator, provider: Provider): string {
  const transport = PROVIDER_CAPABILITIES[provider as LiveProvider]?.transport
  if (transport === 'relay') return t('aiRelayNote')
  if (transport === 'local') return t('aiLocalNote')
  return t('aiDirectNote')
}

export function AiPanel(props: AiPanelProps) {
  const { t, settings, set, credentials, setCredential, inventory, groups, keyHexes, final, onUseSystem, onReviewResolved, onClose } = props
  const [tab, setTab] = useState<Tab>('generate')

  return (
    <Drawer title={t('aiTitle')} onClose={onClose} footer={<Button onClick={onClose}>{t('done')}</Button>}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'generate', label: t('aiGenerate') },
          { value: 'review', label: t('aiReview') },
        ]}
        ariaLabel={t('aiTitle')}
      />
      {tab === 'generate' ? (
        <Generate
          t={t}
          settings={settings}
          set={set}
          credentials={credentials}
          setCredential={setCredential}
          inventory={inventory}
          groups={groups}
          keyHexes={keyHexes}
          onUseSystem={onUseSystem}
        />
      ) : (
        <Review
          t={t}
          settings={settings}
          credentials={credentials}
          final={final}
          inventory={inventory}
          onReviewResolved={onReviewResolved}
        />
      )}
    </Drawer>
  )
}

function ProviderPicker({ t, value, onChange }: { t: Translator; value: Provider; onChange: (p: Provider) => void }) {
  return (
    <Field label={t('provider')}>
      <Select
        value={value}
        onChange={(e) => onChange(e.target.value as Provider)}
        options={PROVIDERS.map((p) => ({ value: p, label: PROVIDER_CAPABILITIES[p].label }))}
      />
    </Field>
  )
}

function LiveControls({
  t,
  settings,
  set,
  credentials,
  setCredential,
  provider,
}: {
  t: Translator
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => void
  credentials: SessionCredentials
  setCredential: (provider: LiveProvider, value: string) => void
  provider: LiveProvider
}) {
  const cap = PROVIDER_CAPABILITIES[provider]
  const localBad = provider === 'local' && settings.baseUrl.trim() !== '' && !normalizeLocalBaseUrl(settings.baseUrl)
  return (
    <>
      <p className="subtle text-xs">{transportNote(t, provider)}</p>
      {cap.credential !== 'none' ? (
        <Field label={t('aiCredential')} hint={t('aiCredentialHint')}>
          <TextInput
            type="password"
            value={keyFor(provider, credentials)}
            placeholder={cap.credential === 'required' ? t('aiCredentialRequired') : t('aiCredentialOptional')}
            onChange={(e) => setCredential(provider, e.target.value)}
          />
        </Field>
      ) : null}
      <Field label={t('aiModel')}>
        <TextInput
          value={settings.models[provider] ?? ''}
          placeholder={modelFor(provider, settings)}
          onChange={(e) => writeProviderModel(settings, set, provider, e.target.value)}
        />
      </Field>
      {cap.needsBaseUrl ? (
        <Field label={t('aiBaseUrl')}>
          <TextInput value={settings.baseUrl} onChange={(e) => set('baseUrl', e.target.value)} />
        </Field>
      ) : null}
      {localBad ? (
        <Banner tone="warning" role="alert">
          {t('aiLocalBad')}
        </Banner>
      ) : null}
    </>
  )
}

function Generate({
  t,
  settings,
  set,
  credentials,
  setCredential,
  inventory,
  groups,
  keyHexes,
  onUseSystem,
}: {
  t: Translator
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => void
  credentials: SessionCredentials
  setCredential: (provider: LiveProvider, value: string) => void
  inventory: Inventory
  groups: MergeGroup[]
  keyHexes: KeyColors
  onUseSystem: (system: DesignSystem) => void
}) {
  const provider = settings.provider
  const isPaste = provider === 'copy-paste'
  const liveProvider = (isPaste ? 'anthropic' : provider) as LiveProvider

  const prompt = useMemo(
    () => buildPrompt(inventory, groups, keyHexes, settings.customRules, { scale: settings.scale, neutralFamily: settings.neutralFamily }),
    [inventory, groups, keyHexes, settings.customRules, settings.scale, settings.neutralFamily],
  )
  const [response, setResponse] = useState('')
  const [showPrompt, setShowPrompt] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = useMemo(() => (response.trim() ? parseSystem(response) : null), [response])

  async function runGenerate() {
    setBusy(true)
    setError(null)
    const result = await generateSystem(liveProvider, prompt, settings, credentials)
    setBusy(false)
    if (result.ok) onUseSystem(result.system)
    else setError(result.error)
  }

  return (
    <Section title={t('aiGenerate')}>
      <p className="subtle text-sm">{t('aiGenerateHint')}</p>
      <ProviderPicker t={t} value={provider} onChange={(p) => set('provider', p)} />

      {isPaste ? (
        <div className="stack">
          <div className="cluster">
            <Button
              onClick={() => {
                copyText(prompt)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1400)
              }}
            >
              {copied ? t('copied') : t('copyPrompt')}
            </Button>
            <Button variant="ghost" onClick={() => setShowPrompt((v) => !v)}>
              {showPrompt ? t('hidePrompt') : t('viewPrompt')}
            </Button>
          </div>
          {showPrompt ? <Textarea readOnly rows={6} value={prompt} aria-label={t('aiPrompt')} /> : null}
          <Field label={t('aiResponse')}>
            <Textarea rows={6} value={response} placeholder={t('aiPasteHere')} onChange={(e) => setResponse(e.target.value)} />
          </Field>
          {parsed && parsed.ok ? (
            <>
              <Banner tone="info">{t('aiValidateOk')}</Banner>
              <Button variant="primary" onClick={() => onUseSystem(parsed.system)}>
                {t('aiUseSystem')}
              </Button>
            </>
          ) : parsed && !parsed.ok ? (
            <Banner tone="danger" role="alert">
              {t('aiValidateErr', { n: parsed.errors.length })}
              <ul className="issue-list">
                {parsed.errors.slice(0, 4).map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </Banner>
          ) : null}
        </div>
      ) : (
        <div className="stack">
          <LiveControls
            t={t}
            settings={settings}
            set={set}
            credentials={credentials}
            setCredential={setCredential}
            provider={liveProvider}
          />
          {error ? (
            <Banner tone="danger" role="alert">
              {error}
            </Banner>
          ) : null}
          <Button variant="primary" onClick={runGenerate} disabled={busy}>
            {busy ? (
              <>
                <Spinner /> {t('aiGenerating')}
              </>
            ) : (
              t('aiGenerateRun')
            )}
          </Button>
        </div>
      )}
    </Section>
  )
}

function Review({
  t,
  settings,
  credentials,
  final,
  inventory,
  onReviewResolved,
}: {
  t: Translator
  settings: PluginSettings
  credentials: SessionCredentials
  final: DesignSystem
  inventory: Inventory
  onReviewResolved: (plan: AiReviewPlan, decisions: AiReviewDecision[]) => void
}) {
  const plan = useMemo(
    () => buildAiReviewPlan(final, inventory, settings.policy, settings.aiReviewCache),
    [final, inventory, settings.policy, settings.aiReviewCache],
  )
  const prompt = useMemo(() => buildAiReviewPrompt(plan), [plan])
  const isPaste = settings.provider === 'copy-paste'
  const liveProvider = (isPaste ? 'anthropic' : settings.provider) as LiveProvider

  const [response, setResponse] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = useMemo(() => (response.trim() ? parseAiReviewResponse(response, plan) : null), [response, plan])

  async function runReview() {
    setBusy(true)
    setError(null)
    const gen = await generateText(liveProvider, prompt, settings, credentials)
    if (!gen.ok) {
      setBusy(false)
      setError(gen.error)
      return
    }
    const result = parseAiReviewResponse(gen.text, plan)
    setBusy(false)
    if (result.ok) onReviewResolved(plan, result.decisions)
    else setError(result.errors.slice(0, 2).join('; '))
  }

  return (
    <Section title={t('aiReview')}>
      <p className="subtle text-sm">{t('aiReviewHint')}</p>
      <div className="cluster">
        <Badge tone={plan.pendingItems.length ? 'warning' : 'success'}>{t('aiReviewPending', { n: plan.pendingItems.length })}</Badge>
        {plan.cachedDecisions.length ? <Badge tone="info">{t('aiReviewCached', { n: plan.cachedDecisions.length })}</Badge> : null}
      </div>

      {plan.pendingItems.length === 0 ? (
        <p className="subtle text-sm">{t('aiReviewNone')}</p>
      ) : isPaste ? (
        <div className="stack">
          <Button
            onClick={() => {
              copyText(prompt)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1400)
            }}
          >
            {copied ? t('copied') : t('aiReviewCopy')}
          </Button>
          <Field label={t('aiResponse')}>
            <Textarea rows={5} value={response} placeholder={t('aiPasteHere')} onChange={(e) => setResponse(e.target.value)} />
          </Field>
          {parsed && parsed.ok ? (
            <Button variant="primary" onClick={() => onReviewResolved(plan, parsed.decisions)}>
              {t('aiReviewApply', { n: parsed.decisions.length })}
            </Button>
          ) : parsed && !parsed.ok ? (
            <Banner tone="danger" role="alert">
              {parsed.errors.slice(0, 3).join('; ')}
            </Banner>
          ) : null}
        </div>
      ) : (
        <div className="stack">
          {error ? (
            <Banner tone="danger" role="alert">
              {error}
            </Banner>
          ) : null}
          <Button variant="primary" onClick={runReview} disabled={busy}>
            {busy ? (
              <>
                <Spinner /> {t('aiGenerating')}
              </>
            ) : (
              t('aiReviewRun')
            )}
          </Button>
        </div>
      )}
    </Section>
  )
}
