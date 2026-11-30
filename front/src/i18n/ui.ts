// Todos los textos de la interfaz y los nombres de las rutas de cada idioma viven en
// translations.json. Este archivo solo extrae el idioma pedido.
// Para agregar un idioma basta con añadir su bloque al JSON (con las mismas claves que "es").
import translations from './translations.json'

export type Lang = keyof typeof translations
export type UiKey = keyof (typeof translations)['es']['ui']

/** Idioma por defecto: va sin prefijo en la URL (debe coincidir con defaultLocale en astro.config.mjs) */
export const defaultLang: Lang = 'es'

/** Códigos de idioma en el orden del JSON: ['es', 'en', ...] */
export const langs = Object.keys(translations) as Lang[]

/** Nombre visible de cada idioma: { es: 'Español', en: 'English' } */
export const languages = Object.fromEntries(langs.map((code) => [code, translations[code].name])) as Record<Lang, string>

export const isLang = (code: string | null | undefined): code is Lang => !!code && Object.hasOwn(translations, code)

/** Astro.currentLocale → idioma válido (si no existe en el JSON, el idioma por defecto) */
export const getLang = (locale?: string | null): Lang => (isLang(locale) ? locale : defaultLang)

/** Bloque completo de un idioma: name, ogLocale, routes y ui */
export const dictionary = (lang: Lang) => translations[lang]

/** t('en', 'navHello', { name: 'Ana' }) → "Hi, Ana". Si falta la clave en ese idioma, usa el español. */
export function t(lang: Lang, key: UiKey, vars: Record<string, string | number> = {}): string {
   const ui = translations[lang].ui as Partial<Record<UiKey, string>>
   let text = ui[key] ?? translations[defaultLang].ui[key]
   for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, () => String(value))
   }
   return text
}
