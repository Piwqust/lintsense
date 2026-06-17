// EN/RU localization for the 2.5 UI. makeT(locale) returns a translator that
// also supports {placeholder} interpolation for strings that embed counts.
//
// The *mechanism* is lifted unchanged from the retired UI (per the foundation
// doc: keep the i18n engine, re-author the string surface). The dictionary
// grows as screens land and is consolidated/reviewed in full at M7.

export type Locale = 'en' | 'ru'

const dict = {
  appName: { en: 'LintSense', ru: 'LintSense' },
  versionBadge: { en: '2.5', ru: '2.5' },
  settings: { en: 'Settings', ru: 'Настройки' },
  done: { en: 'Done', ru: 'Готово' },
  language: { en: 'Language', ru: 'Язык' },
  settingsMore: {
    en: 'Naming, theming, policy, and AI settings arrive with later milestones.',
    ru: 'Именование, темы, политика и настройки ИИ появятся в следующих этапах.',
  },

  // scan / command bar
  scopeLabel: { en: 'Scan scope', ru: 'Область скана' },
  scopePage: { en: 'Page', ru: 'Страница' },
  scopeSelection: { en: 'Selection', ru: 'Выделение' },
  scopeFile: { en: 'File', ru: 'Файл' },
  scan: { en: 'Scan', ru: 'Сканировать' },
  rescan: { en: 'Rescan', ru: 'Пересканировать' },
  cancel: { en: 'Cancel', ru: 'Отмена' },
  scanProgress: { en: 'Scanning {done}/{total}', ru: 'Сканирование {done}/{total}' },
  scanning: { en: 'Scanning…', ru: 'Сканирование…' },
  selectionCount: { en: '{n} selected', ru: 'выбрано: {n}' },

  // draft state
  stateNone: { en: 'No system yet', ru: 'Системы пока нет' },
  stateDraft: { en: 'Draft — not applied', ru: 'Черновик — не применён' },

  // empty state
  emptyTitle: { en: 'Build a design system', ru: 'Соберите дизайн-систему' },
  emptyBody: {
    en: 'Scan a page, selection, or the whole file to extract its colors and type into a reusable system.',
    ru: 'Просканируйте страницу, выделение или весь файл, чтобы собрать цвета и типографику в систему.',
  },

  // system canvas
  building: { en: 'Building system…', ru: 'Сборка системы…' },
  canvasPrimitives: { en: 'Primitives', ru: 'Примитивы' },
  canvasSemantic: { en: 'Semantic', ru: 'Семантика' },
  canvasType: { en: 'Text styles', ru: 'Текстовые стили' },
  canvasEmpty: { en: 'Nothing here.', ru: 'Здесь пусто.' },

  // attention surface (M3)
  inboxTitle: { en: 'Needs attention', ru: 'Требует внимания' },
  noIssues: { en: 'No issues found.', ru: 'Проблем не найдено.' },
  dismissedCount: { en: '{n} dismissed', ru: 'скрыто: {n}' },
  mergesTitle: { en: 'Suggestions', ru: 'Предложения' },
  noSuggestions: { en: 'No suggestions.', ru: 'Нет предложений.' },
  healthTitle: { en: 'Health', ru: 'Состояние' },
  colorCoverage: { en: 'Color coverage', ru: 'Покрытие цветов' },
  typeCoverage: { en: 'Type coverage', ru: 'Покрытие типографики' },
  contrastFailures: { en: 'Contrast failures', ru: 'Ошибки контраста' },
  policyTitle: { en: 'Policy', ru: 'Политика' },
  policyOk: { en: 'Within budget.', ru: 'В пределах бюджета.' },
  exception: { en: 'exception', ru: 'исключение' },
  reconTitle: { en: 'Existing library', ru: 'Существующая библиотека' },
  reconConflicts: { en: '{n} conflicts', ru: 'конфликтов: {n}' },
  issuesCount: { en: '{n} issues', ru: 'проблем: {n}' },
  suggestionsCount: { en: '{n} suggestions', ru: 'предложений: {n}' },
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
