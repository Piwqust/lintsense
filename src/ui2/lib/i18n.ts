// EN/RU localization for the 2.5 UI. makeT(locale) returns a translator that
// also supports {placeholder} interpolation for strings that embed counts.
//
// The *mechanism* is lifted unchanged from the retired UI (per the foundation
// doc: keep the i18n engine, re-author the string surface). The dictionary is
// intentionally minimal at M0 and grows as screens land; it is re-authored in
// full at M7.

export type Locale = 'en' | 'ru'

const dict = {
  appName: { en: 'LintSense', ru: 'LintSense' },
  previewBadge: { en: '2.5 preview', ru: '2.5 превью' },
  studioTitle: { en: 'System Studio', ru: 'System Studio' },
  studioBody: {
    en: 'The 2.5 interface is being rebuilt here against the existing engine. Screens arrive milestone by milestone.',
    ru: 'Интерфейс 2.5 пересобирается здесь поверх существующего движка. Экраны появляются помилестонно.',
  },
  selectionCount: { en: 'Selection: {n} layer(s)', ru: 'Выделение: {n} слоёв' },
} as const

export type StringKey = keyof typeof dict

export type Translator = (key: StringKey, params?: Record<string, string | number>) => string

export function makeT(locale: Locale): Translator {
  return (key, params) => {
    let s: string = dict[key][locale]
    if (params) {
      for (const k of Object.keys(params)) s = s.replace(`{${k}}`, String(params[k]))
    }
    return s
  }
}
