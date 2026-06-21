// Settings — reachable from the header gear in any phase. Holds the knobs that
// shape the AI's output (color scale + neutral family + free-text rules) and the
// surface (theme, rebind-on-apply). Provider/model live in Consult (the natural
// place to choose them) and persist from there; everything here persists through
// App.updateSettings the moment it changes.

import { NEUTRAL_FAMILIES, type Scale } from '../../core/naming'
import type { KeyColors } from '../../shared/types'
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

const KEY_COLOR_FIELDS: { id: keyof KeyColors; label: string }[] = [
  { id: 'brand', label: 'Brand' },
  { id: 'background', label: 'Background' },
  { id: 'text', label: 'Text' },
]

export function SettingsPanel({ settings, onChange, onClose }: SettingsPanelProps) {
  return (
    <section className="phase" role="dialog" aria-label="Settings">
      <div className="phase__scroll">
        <h1 className="phase__title">Settings</h1>
        <div className="settings">
          <div className="settingGroup">
            <h2 className="settingGroup__title">Naming</h2>

            <div className="setting">
              <span className="setting__label">Color scale</span>
              <span className="setting__hint">How the AI numbers each color family's steps.</span>
              <div className="segmented segmented--full" role="tablist" aria-label="Color scale">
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
              <select
                className="select"
                value={settings.neutralFamily}
                onChange={(event) => onChange({ neutralFamily: event.target.value })}
              >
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
          </div>

          <div className="settingGroup">
            <h2 className="settingGroup__title">Colors</h2>
            <div className="setting">
              <span className="setting__label">Key colors</span>
              <span className="setting__hint">Force these roles onto the nearest scanned color before the AI names them. Optional.</span>
              <div className="keycolors">
                {KEY_COLOR_FIELDS.map((field) => {
                  const value = settings.keyColors[field.id]
                  return (
                    <div key={field.id} className="keycolor">
                      <input
                        type="color"
                        className="keycolor__swatch"
                        data-unset={value === undefined}
                        value={value ?? '#888888'}
                        aria-label={`${field.label} key color`}
                        onChange={(event) => onChange({ keyColors: { ...settings.keyColors, [field.id]: event.target.value } })}
                      />
                      <span className="keycolor__label">{field.label}</span>
                      {value ? (
                        <button
                          type="button"
                          className="link"
                          onClick={() => {
                            const next = { ...settings.keyColors }
                            delete next[field.id]
                            onChange({ keyColors: next })
                          }}
                        >
                          Clear
                        </button>
                      ) : (
                        <span className="keycolor__hint">not set</span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="settingGroup">
            <h2 className="settingGroup__title">Cleanup</h2>

            <label className="setting setting--row">
              <span className="setting__text">
                <span className="setting__label">Snap font sizes to a scale</span>
                <span className="setting__hint">
                  Round sizes onto a clean ramp (16, 18, 20…) so the system never carries off-scale values like 15/17/19.
                </span>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  checked={settings.snapSizes}
                  aria-label="Snap font sizes to a scale"
                  onChange={(event) => onChange({ snapSizes: event.target.checked })}
                />
                <span className="switch__track" />
              </span>
            </label>

            <label className="setting setting--row">
              <span className="setting__text">
                <span className="setting__label">Fix color roles from placement</span>
                <span className="setting__hint">
                  Correct a color named for the wrong job — a text color labelled “background”, and the reverse.
                </span>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  checked={settings.correctRoles}
                  aria-label="Fix color roles from placement"
                  onChange={(event) => onChange({ correctRoles: event.target.checked })}
                />
                <span className="switch__track" />
              </span>
            </label>
          </div>

          <div className="settingGroup">
            <h2 className="settingGroup__title">Appearance</h2>

            <div className="setting">
              <span className="setting__label">Theme</span>
              <span className="setting__hint">System follows Figma's light or dark theme.</span>
              <div className="segmented segmented--full" role="tablist" aria-label="Theme">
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
              <span className="switch">
                <input
                  type="checkbox"
                  checked={settings.rebindLayers}
                  aria-label="Rebind layers on apply"
                  onChange={(event) => onChange({ rebindLayers: event.target.checked })}
                />
                <span className="switch__track" />
              </span>
            </label>
          </div>
        </div>
      </div>

      <footer className="actionbar">
        <div className="actionbar__actions">
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </footer>
    </section>
  )
}
