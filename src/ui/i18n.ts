// Minimal EN/RU localization for the main UI labels (matches the image's
// EN/RU localization control).

export type Locale = 'en' | 'ru'

const dict = {
  scan: { en: 'Scan page', ru: 'Сканировать' },
  scanning: { en: 'Scanning…', ru: 'Сканирование…' },
  rescan: { en: 'Rescan', ru: 'Пересканировать' },
  extracted: { en: 'Extracted', ru: 'Извлечено' },
  merges: { en: 'Merges', ru: 'Слияния' },
  colors: { en: 'Colors', ru: 'Цвета' },
  typography: { en: 'Typography', ru: 'Типографика' },
  generateAI: { en: 'Generate with AI', ru: 'Сгенерировать с ИИ' },
  quick: { en: 'Quick generate', ru: 'Быстрая генерация' },
  back: { en: 'Back', ru: 'Назад' },
  apply: { en: 'Apply to file', ru: 'Применить' },
  applying: { en: 'Applying…', ru: 'Применение…' },
  copyPrompt: { en: 'Copy prompt', ru: 'Копировать промпт' },
  parse: { en: 'Parse response', ru: 'Разобрать ответ' },
  copyDtcg: { en: 'Copy DTCG', ru: 'Копировать DTCG' },
  done: { en: 'Done', ru: 'Готово' },
  semantic: { en: 'Semantic', ru: 'Семантика' },
  primitives: { en: 'Primitives', ru: 'Примитивы' },
  type: { en: 'Type', ru: 'Шрифты' },
  settings: { en: 'Settings', ru: 'Настройки' },
  stepScan: { en: 'Scan', ru: 'Скан' },
  stepReview: { en: 'Review', ru: 'Обзор' },
  stepGenerate: { en: 'Generate', ru: 'Генерация' },
  stepApply: { en: 'Apply', ru: 'Применить' },
  landingTitle: { en: 'Build a design system from this page', ru: 'Дизайн-система из этой страницы' },
  landingBody: {
    en: 'LintSense scans your colors and typography, clusters near-duplicates, and generates Figma variables and styles.',
    ru: 'LintSense сканирует цвета и шрифты, объединяет дубликаты и создаёт переменные и стили Figma.',
  },
  pasteHere: { en: "Paste the AI's JSON response here…", ru: 'Вставьте JSON-ответ ИИ…' },
  noMerges: { en: 'No near-duplicate tokens found.', ru: 'Дубликатов не найдено.' },
} as const

export type StringKey = keyof typeof dict

export function makeT(locale: Locale) {
  return (key: StringKey): string => dict[key][locale]
}
