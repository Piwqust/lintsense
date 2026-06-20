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
  stateApplied: { en: 'Applied — monitoring', ru: 'Применено — мониторинг' },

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

  // curation — command bar + key colors (M4)
  darkPreview: { en: 'Dark mode', ru: 'Тёмная тема' },
  keyColors: { en: 'Key colors', ru: 'Ключевые цвета' },
  keyColorsHint: {
    en: 'Pick the source colors that anchor role detection. Leave on Auto to keep the heuristic guess.',
    ru: 'Выберите исходные цвета для определения ролей. Оставьте «Авто», чтобы сохранить догадку.',
  },
  keyColorAuto: { en: 'Auto', ru: 'Авто' },
  keyBrand: { en: 'Brand', ru: 'Бренд' },
  keyBackground: { en: 'Background', ru: 'Фон' },
  keyText: { en: 'Text', ru: 'Текст' },

  // curation — inspector (M4)
  renameLabel: { en: 'Name', ru: 'Имя' },
  nameIdeas: { en: 'Name ideas', ru: 'Варианты имён' },
  evidenceSources: { en: 'from {n} source(s)', ru: 'из источников: {n}' },
  inspectSpecimen: { en: 'Specimen', ru: 'Образец' },
  inspectGone: { en: 'This token is no longer in the system.', ru: 'Этого токена больше нет в системе.' },
  repoint: { en: 'Resolves to', ru: 'Указывает на' },
  repointMode: { en: 'Resolves to ({mode})', ru: 'Указывает на ({mode})' },
  swapWith: { en: 'Swap colors with', ru: 'Поменять цвета с' },
  swapPick: { en: 'Choose a role…', ru: 'Выберите роль…' },
  modeLabel: { en: 'Mode', ru: 'Режим' },
  modeLight: { en: 'Light', ru: 'Светлый' },
  modeDark: { en: 'Dark', ru: 'Тёмный' },
  contrastRatio: { en: '{r}:1', ru: '{r}:1' },

  // curation — attention actions (M4)
  dismiss: { en: 'Dismiss', ru: 'Скрыть' },
  restore: { en: 'Restore', ru: 'Вернуть' },
  deviation_accept: { en: 'Accept', ru: 'Принять' },
  deviation_map: { en: 'Map', ru: 'Сопоставить' },
  deviation_merge: { en: 'Merge', ru: 'Объединить' },
  mergeApplied: { en: 'applied', ru: 'применено' },
  mergeBlocked: { en: 'blocked', ru: 'заблокировано' },
  impactCheck: { en: 'Check impact', ru: 'Оценить влияние' },
  impactLoading: { en: 'Checking…', ru: 'Оценка…' },
  impactSummary: { en: '{colors} paints · {text} text', ru: '{colors} заливок · {text} текста' },

  // preview + apply (M5)
  previewAndApply: { en: 'Preview & apply', ru: 'Просмотр и применение' },
  previewTitle: { en: 'Preview & apply', ru: 'Просмотр и применение' },
  previewImpact: { en: 'Document impact', ru: 'Влияние на документ' },
  previewLoading: { en: 'Estimating impact…', ru: 'Оценка влияния…' },
  previewColors: { en: 'Paints to rebind', ru: 'Заливок для перепривязки' },
  previewText: { en: 'Text to restyle', ru: 'Текста для перестилизации' },
  previewStyles: { en: 'Styles to bind', ru: 'Стилей для привязки' },
  previewEmpty: { en: 'No document changes estimated.', ru: 'Изменений в документе не ожидается.' },
  apply: { en: 'Apply', ru: 'Применить' },
  applying: { en: 'Applying…', ru: 'Применение…' },
  applied: { en: 'Applied ✓', ru: 'Применено ✓' },
  applyBlocked: { en: '{n} naming issue(s) must be fixed before Apply.', ru: 'Перед применением нужно исправить проблемы с именами: {n}.' },
  applyTokens: { en: 'Writing tokens {done}/{total}', ru: 'Запись токенов {done}/{total}' },
  applyRebind: { en: 'Rebinding layers {done}/{total}', ru: 'Перепривязка слоёв {done}/{total}' },
  applyResult: { en: 'Applied', ru: 'Применено' },
  resultVariables: { en: 'Variables written', ru: 'Записано переменных' },
  resultTextStyles: { en: 'Text styles written', ru: 'Записано текстовых стилей' },
  resultModes: { en: 'Modes', ru: 'Режимов' },
  resultBoundColors: { en: 'Paints bound', ru: 'Привязано заливок' },
  resultBoundText: { en: 'Text bound', ru: 'Привязано текста' },
  resultDeprecated: { en: 'Deprecated', ru: 'Помечено устаревшими' },
  verifySummary: {
    en: 'Verify: {collections} collections, {variables} variables, {mismatches} mismatches.',
    ru: 'Проверка: коллекций {collections}, переменных {variables}, несоответствий {mismatches}.',
  },
  verifyMismatch: { en: 'value mismatch', ru: 'несоответствие значений' },
  sealedHint: {
    en: 'This draft is applied. Edit the system to apply again.',
    ru: 'Этот черновик применён. Измените систему, чтобы применить снова.',
  },

  // AI surfaces (M6)
  aiTitle: { en: 'AI assist', ru: 'ИИ-помощник' },
  aiGenerate: { en: 'Generate', ru: 'Генерация' },
  aiReview: { en: 'Review', ru: 'Проверка' },
  aiGenerateHint: {
    en: 'Draft the whole system with a model — paste a reply or call a provider directly.',
    ru: 'Соберите систему моделью — вставьте ответ или вызовите провайдера напрямую.',
  },
  provider: { en: 'Provider', ru: 'Провайдер' },
  copyPrompt: { en: 'Copy prompt', ru: 'Скопировать промпт' },
  copied: { en: 'Copied ✓', ru: 'Скопировано ✓' },
  viewPrompt: { en: 'View prompt', ru: 'Показать промпт' },
  hidePrompt: { en: 'Hide prompt', ru: 'Скрыть промпт' },
  aiPrompt: { en: 'Prompt', ru: 'Промпт' },
  aiResponse: { en: 'Model reply', ru: 'Ответ модели' },
  aiPasteHere: { en: 'Paste the model JSON here…', ru: 'Вставьте JSON модели сюда…' },
  aiValidateOk: { en: 'Valid system — ready to use.', ru: 'Система корректна — можно использовать.' },
  aiValidateErr: { en: '{n} problem(s) in the reply:', ru: 'проблем в ответе: {n}' },
  aiUseSystem: { en: 'Use this system', ru: 'Использовать систему' },
  aiCredential: { en: 'API key', ru: 'API-ключ' },
  aiCredentialHint: { en: 'Kept in this session only — never saved.', ru: 'Хранится только в этой сессии — не сохраняется.' },
  aiCredentialRequired: { en: 'Required', ru: 'Обязательно' },
  aiCredentialOptional: { en: 'Optional', ru: 'Необязательно' },
  aiModel: { en: 'Model', ru: 'Модель' },
  aiBaseUrl: { en: 'Local server URL', ru: 'URL локального сервера' },
  aiLocalBad: { en: 'Choose an approved local server URL.', ru: 'Выберите разрешённый URL локального сервера.' },
  aiDirectNote: { en: 'Anthropic is called directly from the plugin.', ru: 'Anthropic вызывается из плагина напрямую.' },
  aiLocalNote: {
    en: 'The local server is called directly; it must allow the plugin origin.',
    ru: 'Локальный сервер вызывается напрямую; он должен разрешать источник плагина.',
  },
  aiRelayNote: {
    en: 'Hosted providers go through the local relay — run `node relay/index.js`.',
    ru: 'Облачные провайдеры идут через локальное реле — запустите `node relay/index.js`.',
  },
  aiGenerating: { en: 'Generating…', ru: 'Генерация…' },
  aiGenerateRun: { en: 'Generate system', ru: 'Сгенерировать систему' },
  aiReviewHint: {
    en: 'Let a model classify ambiguous semantic roles against your vocabulary.',
    ru: 'Позвольте модели классифицировать неоднозначные семантические роли по вашему словарю.',
  },
  aiReviewPending: { en: '{n} to review', ru: 'на проверку: {n}' },
  aiReviewCached: { en: '{n} cached', ru: 'в кеше: {n}' },
  aiReviewNone: { en: 'No ambiguous roles to review.', ru: 'Неоднозначных ролей нет.' },
  aiReviewCopy: { en: 'Copy review prompt', ru: 'Скопировать промпт проверки' },
  aiReviewApply: { en: 'Apply {n} suggestion(s)', ru: 'Применить предложений: {n}' },
  aiReviewRun: { en: 'Review roles', ru: 'Проверить роли' },

  // settings (M7)
  setGeneral: { en: 'General', ru: 'Основные' },
  setScale: { en: 'Naming scale', ru: 'Шкала именования' },
  setNeutral: { en: 'Neutral family', ru: 'Семейство нейтральных' },
  setMergeDeltaE: { en: 'Merge ΔE tolerance', ru: 'Допуск слияния ΔE' },
  setBuildApply: { en: 'Build & apply', ru: 'Сборка и применение' },
  setSemantic: { en: 'Generate semantic roles', ru: 'Генерировать семантические роли' },
  setThemeMode: { en: 'Light + Dark modes', ru: 'Светлый + тёмный режимы' },
  setHidePrimitives: { en: 'Hide primitives on apply', ru: 'Скрывать примитивы при применении' },
  setRebindLayers: { en: 'Rebind layers on apply', ru: 'Перепривязывать слои при применении' },
  setCreateStyles: { en: 'Also create paint styles', ru: 'Также создавать стили заливки' },
  setDevMode: { en: 'Developer verification', ru: 'Проверка для разработчиков' },
  setCustomRules: { en: 'Custom naming rules', ru: 'Свои правила именования' },
  setCustomRulesHint: { en: 'Free-text hints passed to the AI prompt.', ru: 'Текстовые подсказки для ИИ-промпта.' },
  setPolicy: { en: 'Growth policy', ru: 'Политика роста' },
  polMaxColors: { en: 'Max color primitives', ru: 'Макс. цветовых примитивов' },
  polMaxRoles: { en: 'Max semantic roles', ru: 'Макс. семантических ролей' },
  polMaxText: { en: 'Max text styles', ru: 'Макс. текстовых стилей' },
  polMaxSteps: { en: 'Max steps per family', ru: 'Макс. шагов на семейство' },
  polEnforceVocab: { en: 'Enforce semantic vocabulary', ru: 'Требовать семантический словарь' },
  polPrefixes: { en: 'Allowed role prefixes', ru: 'Разрешённые префиксы ролей' },
  polPrefixesHint: { en: 'Comma-separated, lowercase.', ru: 'Через запятую, строчными.' },
  polExceptions: { en: 'Exceptions', ru: 'Исключения' },
  polRemoveException: { en: 'Remove exception', ru: 'Удалить исключение' },
  polNoExceptions: { en: 'No policy exceptions.', ru: 'Исключений политики нет.' },

  // maintenance (M7)
  maintTitle: { en: 'History & maintenance', ru: 'История и обслуживание' },
  loading: { en: 'Loading…', ru: 'Загрузка…' },
  snapTitle: { en: 'Snapshots', ru: 'Снимки' },
  snapSave: { en: 'Save snapshot', ru: 'Сохранить снимок' },
  snapEmpty: { en: 'No snapshots yet.', ru: 'Снимков пока нет.' },
  snapCounts: { en: '{c} colors · {r} roles · {x} text', ru: '{c} цветов · {r} ролей · {x} текста' },
  snapDelete: { en: 'Delete', ru: 'Удалить' },
  driftTitle: { en: 'Drift since baseline', ru: 'Изменения от базовой версии' },
  driftNoBaseline: { en: 'Save a snapshot to track drift.', ru: 'Сохраните снимок, чтобы отслеживать изменения.' },
  driftUnchanged: { en: 'No change since the latest snapshot', ru: 'Без изменений с последнего снимка' },
  driftNewColors: { en: '{n} new colors', ru: 'новых цветов: {n}' },
  driftNewText: { en: '{n} new text styles', ru: 'новых текстовых стилей: {n}' },
  driftTrend: { en: 'Δ colors {c} · roles {r} · text {x}', ru: 'Δ цвета {c} · роли {r} · текст {x}' },
  cleanupTitle: { en: 'Legacy typography cleanup', ru: 'Очистка устаревшей типографики' },
  cleanupHint: {
    en: 'Remove only LintSense-managed typography Variables left over from older versions.',
    ru: 'Удаляет только управляемые LintSense переменные типографики из старых версий.',
  },
  cleanupPreview: { en: 'Find candidates', ru: 'Найти кандидатов' },
  cleanupNone: { en: 'Nothing to clean up.', ru: 'Очищать нечего.' },
  cleanupRun: { en: 'Delete {n} variable(s)', ru: 'Удалить переменных: {n}' },
  cleanupDone: { en: 'Removed {removed}, skipped {skipped}.', ru: 'Удалено {removed}, пропущено {skipped}.' },
  exportTitle: { en: 'Export', ru: 'Экспорт' },
  exportHint: { en: 'Copy the system as W3C DTCG design tokens.', ru: 'Скопировать систему как токены W3C DTCG.' },
  exportDtcg: { en: 'Copy DTCG JSON', ru: 'Скопировать DTCG JSON' },

  // resize (M7)
  resize: { en: 'Resize window', ru: 'Изменить размер окна' },

  // AI merge review — dedicated page (M9)
  aiBuildHint: {
    en: 'The AI curates this draft for you: it picks the safe consolidations, resolves ambiguous roles, and pre-checks the boxes below. Adjust anything, then apply.',
    ru: 'ИИ обрабатывает черновик за вас: выбирает безопасные объединения, разрешает неоднозначные роли и заранее отмечает пункты ниже. Измените что угодно и примените.',
  },
  mergeReviewTitle: { en: 'Merge review', ru: 'Проверка объединений' },
  mergeReviewOpen: { en: 'Review merges', ru: 'Проверить объединения' },
  mergeBack: { en: 'Back to system', ru: 'Назад к системе' },
  mergeApplySelection: { en: 'Apply selection', ru: 'Применить выбор' },
  mergeSummary: { en: 'AI curated {applied} of {total}', ru: 'ИИ выбрал {applied} из {total}' },
  mergeSelectedCount: { en: '{n} selected', ru: 'выбрано: {n}' },
  mergeSectionMerges: { en: 'Consolidations', ru: 'Объединения' },
  mergeSectionRoles: { en: 'Ambiguous roles', ru: 'Неоднозначные роли' },
  mergeBlockedTitle: { en: "Can't be merged ({n})", ru: 'Нельзя объединить ({n})' },
  mergeNoneApplicable: {
    en: 'No consolidations to review — the system is already compact.',
    ru: 'Объединять нечего — система уже компактна.',
  },
  mergeRunAi: { en: 'Let AI decide', ru: 'Доверить ИИ' },
  mergeRunningAi: { en: 'Curating…', ru: 'Обработка…' },
  mergeCopyPrompt: { en: 'Copy AI merge prompt', ru: 'Скопировать промпт объединений' },
  mergeAiApplied: { en: 'AI decided {n}', ru: 'ИИ решил: {n}' },
  mergeConfidence: { en: '{pct}% confident', ru: 'уверенность {pct}%' },
  mergeAiKeep: { en: 'AI: keep apart', ru: 'ИИ: оставить раздельно' },
  mergeAiFold: { en: 'AI: consolidate', ru: 'ИИ: объединить' },
  mergeSelectAll: { en: 'Select all', ru: 'Выбрать все' },
  mergeReset: { en: 'Reset to default', ru: 'Сбросить' },
  mergeRecommended: { en: 'recommended', ru: 'рекомендуется' },
  mergeOptional: { en: 'optional', ru: 'опционально' },
  mergeAutoNote: {
    en: 'AI ran automatically with your provider key. Adjust any box, then apply.',
    ru: 'ИИ запустился автоматически с вашим ключом. Измените любой пункт и примените.',
  },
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
