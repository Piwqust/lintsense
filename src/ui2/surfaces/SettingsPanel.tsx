// Settings drawer (M7). General build/apply/theme preferences and the growth
// policy budgets + controlled vocabulary + exception list. All non-secret and
// persisted through load-settings / save-settings (the load-once guard lives in
// App). Provider model + credentials live in the AI panel, not here.

import { NEUTRAL_FAMILIES, type Scale } from '../../core/naming'
import type { PluginSettings, TokenPolicy } from '../../shared/types'
import type { Locale, Translator } from '../lib/i18n'
import { Badge, Button, Drawer, Field, IconButton, Section, Select, TextInput, Textarea, Toggle } from '../components'
import { CloseIcon } from '../icons'

interface SettingsPanelProps {
  t: Translator
  settings: PluginSettings
  set: <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => void
  onClose: () => void
}

function NumberField({ label, value, min, onChange }: { label: string; value: number; min: number; onChange: (n: number) => void }) {
  return (
    <Field label={label}>
      <TextInput
        type="number"
        min={min}
        value={String(value)}
        onChange={(e) => {
          const n = Number(e.target.value)
          if (Number.isFinite(n)) onChange(Math.max(min, Math.round(n)))
        }}
      />
    </Field>
  )
}

export function SettingsPanel({ t, settings, set, onClose }: SettingsPanelProps) {
  const policy = settings.policy
  const setPolicy = (patch: Partial<TokenPolicy>) => set('policy', { ...policy, ...patch })

  return (
    <Drawer
      title={t('settings')}
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          {t('done')}
        </Button>
      }
    >
      <Section title={t('setGeneral')}>
        <Field label={t('language')}>
          <Select
            value={settings.locale}
            onChange={(e) => set('locale', e.target.value as Locale)}
            options={[
              { value: 'en', label: 'English' },
              { value: 'ru', label: 'Русский' },
            ]}
          />
        </Field>
        <Field label={t('setScale')}>
          <Select
            value={settings.scale}
            onChange={(e) => set('scale', e.target.value as Scale)}
            options={[
              { value: 'tailwind', label: 'Tailwind (50–950)' },
              { value: 'numeric', label: '100–900' },
              { value: 'radix', label: 'Radix (1–12)' },
            ]}
          />
        </Field>
        <Field label={t('setNeutral')}>
          <Select
            value={settings.neutralFamily}
            onChange={(e) => set('neutralFamily', e.target.value as PluginSettings['neutralFamily'])}
            options={NEUTRAL_FAMILIES.map((f) => ({ value: f, label: f }))}
          />
        </Field>
        <NumberField label={t('setMergeDeltaE')} value={settings.mergeDeltaE} min={0} onChange={(n) => set('mergeDeltaE', n)} />
      </Section>

      <Section title={t('setBuildApply')}>
        <Toggle checked={settings.semantic} onChange={(v) => set('semantic', v)} label={t('setSemantic')} />
        <Toggle
          checked={settings.themeMode === 'light-dark'}
          onChange={(v) => set('themeMode', v ? 'light-dark' : 'single')}
          label={t('setThemeMode')}
        />
        <Toggle checked={settings.hidePrimitives} onChange={(v) => set('hidePrimitives', v)} label={t('setHidePrimitives')} />
        <Toggle checked={settings.rebindLayers} onChange={(v) => set('rebindLayers', v)} label={t('setRebindLayers')} />
        <Toggle checked={settings.createStyles} onChange={(v) => set('createStyles', v)} label={t('setCreateStyles')} />
        <Toggle checked={settings.devMode} onChange={(v) => set('devMode', v)} label={t('setDevMode')} />
        <Field label={t('setCustomRules')} hint={t('setCustomRulesHint')}>
          <Textarea rows={3} value={settings.customRules} onChange={(e) => set('customRules', e.target.value)} />
        </Field>
      </Section>

      <Section title={t('setPolicy')}>
        <NumberField
          label={t('polMaxColors')}
          value={policy.maxColorPrimitives}
          min={1}
          onChange={(n) => setPolicy({ maxColorPrimitives: n })}
        />
        <NumberField
          label={t('polMaxRoles')}
          value={policy.maxSemanticRoles}
          min={1}
          onChange={(n) => setPolicy({ maxSemanticRoles: n })}
        />
        <NumberField label={t('polMaxText')} value={policy.maxTextStyles} min={1} onChange={(n) => setPolicy({ maxTextStyles: n })} />
        <NumberField
          label={t('polMaxSteps')}
          value={policy.maxColorStepsPerFamily}
          min={1}
          onChange={(n) => setPolicy({ maxColorStepsPerFamily: n })}
        />
        <Toggle
          checked={policy.enforceSemanticVocabulary}
          onChange={(v) => setPolicy({ enforceSemanticVocabulary: v })}
          label={t('polEnforceVocab')}
        />
        <Field label={t('polPrefixes')} hint={t('polPrefixesHint')}>
          <TextInput
            value={policy.semanticPrefixes.join(', ')}
            onChange={(e) =>
              setPolicy({
                semanticPrefixes: e.target.value
                  .split(',')
                  .map((s) => s.trim().toLowerCase())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        {policy.exceptions.length > 0 ? (
          <Field label={t('polExceptions')}>
            <div className="stack" style={{ gap: 'var(--sp-1)' }}>
              {policy.exceptions.map((ex, i) => (
                <div key={`${ex.rule}-${ex.target}-${i}`} className="cluster">
                  <Badge tone="info">{ex.rule}</Badge>
                  <span className="text-sm grow">{ex.target}</span>
                  <IconButton
                    label={t('polRemoveException')}
                    onClick={() => setPolicy({ exceptions: policy.exceptions.filter((_, j) => j !== i) })}
                  >
                    <CloseIcon />
                  </IconButton>
                </div>
              ))}
            </div>
          </Field>
        ) : (
          <p className="subtle text-xs">{t('polNoExceptions')}</p>
        )}
      </Section>
    </Drawer>
  )
}
