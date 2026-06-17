// The Settings sheet: one grouped surface for generation toggles, AI provider /
// model preferences, token policy, and naming/advanced/preferences. Credentials
// are never edited here — they stay session-only in the AI-generate overlay.
// Lifted out of the ui.tsx shell so the shell only owns routing + message wiring.

import {
  ANTHROPIC_MODELS,
  DEFAULT_ANTHROPIC_MODEL,
  LOCAL_BASE_URLS,
  normalizeLocalBaseUrl,
  PROVIDER_CAPABILITIES,
  type LiveProvider,
} from '../../core/ai'
import type { PluginSettings, TokenPolicy } from '../../shared/types'
import { modelFor } from '../aiClient'
import { Field, Row, Section, Segmented, Select, Stepper, Toggle } from '../components'
import type { Locale, StringKey, Translator } from '../i18n'
import { PROVIDERS, writeProviderModel } from '../providers'

export function Settings(props: {
  t: Translator
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(k: K, v: PluginSettings[K]) => void
  onCopy: () => void
  onReset: () => void
}) {
  const { t, settings, set, onCopy, onReset } = props
  const setPolicy = <K extends keyof TokenPolicy>(key: K, value: TokenPolicy[K]) => set('policy', { ...settings.policy, [key]: value })
  const settingsProvider = settings.provider
  const settingsLiveProvider = (settingsProvider === 'copy-paste' ? 'anthropic' : settingsProvider) as LiveProvider
  const settingsProviderMeta = PROVIDER_CAPABILITIES[settingsLiveProvider]
  const settingsCurrentModel = modelFor(settingsLiveProvider, settings)
  const settingsLocalBaseUrl = normalizeLocalBaseUrl(settings.baseUrl)
  const settingsAnthropicModel = (ANTHROPIC_MODELS as readonly string[]).includes(settingsCurrentModel)
    ? settingsCurrentModel
    : DEFAULT_ANTHROPIC_MODEL
  return (
    <>
      <div className="body">
        <Section>{t('secGeneration')}</Section>
        <div className="card">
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

        <Section>{t('secAi')}</Section>
        <div className="card">
          <Row label={t('provider')}>
            <Select
              value={settingsProvider}
              onChange={(provider) => set('provider', provider)}
              options={PROVIDERS.map((provider) => ({ value: provider, label: t(`prov_${provider}` as StringKey) }))}
            />
          </Row>
          {settingsProvider === 'local' && (
            <>
              <Row label={t('baseUrl')}>
                <Select
                  options={[
                    ...(!settingsLocalBaseUrl && settings.baseUrl ? [{ value: settings.baseUrl, label: t('localServerUnsupported') }] : []),
                    { value: LOCAL_BASE_URLS[0], label: t('localServerOllama') },
                    { value: LOCAL_BASE_URLS[1], label: t('localServerLmStudio') },
                  ]}
                  value={settingsLocalBaseUrl ?? settings.baseUrl}
                  onChange={(value) => set('baseUrl', value)}
                />
              </Row>
              <Row label={t('model')}>
                <Field
                  value={settingsCurrentModel}
                  placeholder={t('localModelPlaceholder')}
                  ariaLabel={t('model')}
                  onChange={(value) => writeProviderModel(settings, set, 'local', value)}
                />
              </Row>
            </>
          )}
          {settingsProvider === 'anthropic' && (
            <Row label={t('model')}>
              <Select
                options={ANTHROPIC_MODELS.map((model) => ({ value: model, label: model }))}
                value={settingsAnthropicModel}
                onChange={(value) => writeProviderModel(settings, set, 'anthropic', value)}
              />
            </Row>
          )}
          {settingsProvider !== 'copy-paste' && settingsProvider !== 'local' && settingsProvider !== 'anthropic' && (
            <Row label={t('model')}>
              <Field
                value={settingsCurrentModel}
                placeholder={settingsProviderMeta.defaultModel}
                ariaLabel={t('model')}
                onChange={(value) => writeProviderModel(settings, set, settingsLiveProvider, value)}
              />
            </Row>
          )}
        </div>
        <p className="hint">{t('aiSettingsHint')}</p>
        {settingsProvider !== 'copy-paste' && settingsProvider !== 'local' && settingsProvider !== 'anthropic' && (
          <p className="hint">{settingsProviderMeta.models.join(' · ')}</p>
        )}

        <Section>{t('policySettingsTitle')}</Section>
        <div className="card">
          <Row label={t('policyColorBudget')}>
            <Stepper
              value={settings.policy.maxColorPrimitives}
              min={4}
              max={128}
              onChange={(value) => setPolicy('maxColorPrimitives', value)}
            />
          </Row>
          <Row label={t('policySemanticBudget')}>
            <Stepper
              value={settings.policy.maxSemanticRoles}
              min={4}
              max={128}
              onChange={(value) => setPolicy('maxSemanticRoles', value)}
            />
          </Row>
          <Row label={t('policyTextBudget')}>
            <Stepper value={settings.policy.maxTextStyles} min={4} max={96} onChange={(value) => setPolicy('maxTextStyles', value)} />
          </Row>
          <Row label={t('policyFamilyBudget')}>
            <Stepper
              value={settings.policy.maxColorStepsPerFamily}
              min={2}
              max={24}
              onChange={(value) => setPolicy('maxColorStepsPerFamily', value)}
            />
          </Row>
          <Row label={t('policyVocabulary')}>
            <Toggle
              checked={settings.policy.enforceSemanticVocabulary}
              onChange={(value) => setPolicy('enforceSemanticVocabulary', value)}
              label={t('policyVocabulary')}
            />
          </Row>
        </div>
        <Field
          value={settings.policy.semanticPrefixes.join(', ')}
          onChange={(value) =>
            setPolicy(
              'semanticPrefixes',
              value
                .split(',')
                .map((item) => item.trim().toLowerCase())
                .filter(Boolean),
            )
          }
          ariaLabel={t('policyPrefixes')}
          placeholder={t('policyPrefixesPlaceholder')}
        />
        <p className="hint">{t('policySettingsHint')}</p>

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
          <Section>{t('secNaming')}</Section>
          <div className="card">
            <Row label={t('scaleLabel')}>
              <Segmented
                value={settings.scale}
                onChange={(v) => set('scale', v)}
                options={[
                  { label: 'Tailwind', value: 'tailwind' },
                  { label: '100–900', value: 'numeric' },
                  { label: 'Radix', value: 'radix' },
                ]}
              />
            </Row>
            <Row label={t('neutralFamilyLabel')}>
              <Select
                value={settings.neutralFamily}
                onChange={(v) => set('neutralFamily', v)}
                options={[
                  { label: 'Neutral', value: 'neutral' },
                  { label: 'Gray', value: 'gray' },
                  { label: 'Slate', value: 'slate' },
                  { label: 'Zinc', value: 'zinc' },
                  { label: 'Stone', value: 'stone' },
                ]}
              />
            </Row>
          </div>
          <p className="hint">{t('scaleHint')}</p>

          <Section>{t('secNamingRules')}</Section>
          <Field
            rows={3}
            value={settings.customRules}
            onChange={(v) => set('customRules', v)}
            placeholder={t('namingRulesPlaceholder')}
            ariaLabel={t('secNamingRules')}
          />
          <p className="hint">{t('namingRulesHint')}</p>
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
