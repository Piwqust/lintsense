// Settings — reachable from the header gear in any phase. Holds the knobs that
// shape the AI's output (color scale + neutral family + free-text rules) and the
// surface (theme, rebind-on-apply). Provider/model live in Consult (the natural
// place to choose them) and persist from there; everything here persists through
// App.updateSettings the moment it changes.

import { NEUTRAL_FAMILIES, type Scale } from '../../core/naming'
import type { V3Settings } from '../state/settings'

interface SettingsPanelProps {
  settings: V3Settings
  onChange: (patch: Partial<V3Settings>) => void
  onClose: () => void
}

const SCALE_OPTIONS: { id: Scale; label: string; hint: string }[] = [
  { id: 'tailwind', label: 'Tailwind', hint: '50–950' },
  { id: 'numeric', label: 'Numeric', hint: '100–900' },
  { id: 'radix', label: 'Radix', hint: '1–12' },
]

const THEME_OPTIONS: { id: V3Settings['theme']; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]

export function SettingsPanel({ settings, onChange, onClose }: SettingsPanelProps) {
  return (
    <section className="settings" role="dialog" aria-label="Settings">
      <header className="settings__bar">
        <h1 className="phase__title">Settings</h1>
        <button type="button" className="btn btn--small" onClick={onClose}>
          Done
        </button>
      </header>

      <div className="setting">
        <span className="setting__label">Color scale</span>
        <span className="setting__hint">How the AI numbers each color family's steps.</span>
        <div className="segmented" role="tablist" aria-label="Color scale">
          {SCALE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={settings.scale === option.id}
              className="segmented__btn"
              data-active={settings.scale === option.id}
              onClick={() => onChange({ scale: option.id })}
              title={option.hint}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <label className="setting">
        <span className="setting__label">Neutral family</span>
        <span className="setting__hint">What the gray ramp is named.</span>
        <select className="select" value={settings.neutralFamily} onChange={(event) => onChange({ neutralFamily: event.target.value })}>
          {NEUTRAL_FAMILIES.map((family) => (
            <option key={family} value={family}>
              {family}
            </option>
          ))}
        </select>
      </label>

      <label className="setting">
        <span className="setting__label">Naming rules</span>
        <span className="setting__hint">Extra instructions for the AI. Optional.</span>
        <textarea
          className="textarea textarea--rules"
          value={settings.customRules}
          onChange={(event) => onChange({ customRules: event.target.value.slice(0, 1000) })}
          placeholder="e.g. Prefer “accent” over “brand”. Keep role names short."
          spellCheck={false}
        />
      </label>

      <div className="setting">
        <span className="setting__label">Appearance</span>
        <span className="setting__hint">System follows Figma's light or dark theme.</span>
        <div className="segmented" role="tablist" aria-label="Theme">
          {THEME_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={settings.theme === option.id}
              className="segmented__btn"
              data-active={settings.theme === option.id}
              onClick={() => onChange({ theme: option.id })}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <label className="setting setting--row">
        <span className="setting__text">
          <span className="setting__label">Rebind layers on apply</span>
          <span className="setting__hint">Point matching layers at the new tokens.</span>
        </span>
        <input type="checkbox" checked={settings.rebindLayers} onChange={(event) => onChange({ rebindLayers: event.target.checked })} />
      </label>
    </section>
  )
}
