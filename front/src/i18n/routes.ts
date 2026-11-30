// Rutas del catálogo en cada idioma. Nada está escrito a mano por idioma: el prefijo es el
// código del idioma (/en, /fr...) y el nombre de cada segmento sale de "routes" en translations.json.
//   es (sin prefijo): /   /categoria/1   /producto/1   /carrito
//   en:               /en /en/category/1 /en/product/1 /en/cart
// Solo imports relativos: el Service Worker (src/sw.js) también usa este archivo.
import { defaultLang, dictionary, isLang, langs, type Lang } from './ui'

/** Páginas del catálogo que existen en todos los idiomas */
export type Page = 'home' | 'category' | 'product' | 'cart'
type NamedPage = Exclude<Page, 'home'>

/** Páginas que llevan un id en la URL (/producto/3) */
const WITH_ID: NamedPage[] = ['category', 'product']

export interface Route {
   lang: Lang
   page: Page
   id?: string
}

const segment = (lang: Lang, page: NamedPage): string => dictionary(lang).routes[page]

/** Arma la URL de una página en un idioma: ('en', 'product', '3') → /en/product/3 */
export function buildPath(lang: Lang, page: Page, id?: string): string {
   const prefix = lang === defaultLang ? '' : `/${lang}`
   if (page === 'home') return prefix || '/'
   return `${prefix}/${segment(lang, page)}${id ? `/${id}` : ''}`
}

/** Lee una URL del catálogo: /en/product/3 → { lang: 'en', page: 'product', id: '3' }. null si no es del catálogo */
export function matchRoute(pathname: string): Route | null {
   const parts = pathname.split('/').filter(Boolean)

   // El idioma por defecto va sin prefijo; los demás con /<código>
   const lang: Lang = isLang(parts[0]) && parts[0] !== defaultLang ? (parts.shift() as Lang) : defaultLang
   const [name, id, ...extra] = parts

   if (!name) return { lang, page: 'home' }
   if (extra.length) return null

   const pages = Object.keys(dictionary(lang).routes) as NamedPage[]
   const page = pages.find((p) => segment(lang, p) === name)
   if (!page || WITH_ID.includes(page) !== Boolean(id)) return null

   return id ? { lang, page, id } : { lang, page }
}

/** Quita el prefijo de idioma: /en/citas → /citas */
function withoutLangPrefix(pathname: string): string {
   const [first, ...rest] = pathname.split('/').filter(Boolean)
   return isLang(first) && first !== defaultLang ? `/${rest.join('/')}` : pathname
}

/** Ruta equivalente en otro idioma; null si esa página no existe en ese idioma */
export function pathFor(pathname: string, lang: Lang): string | null {
   const route = matchRoute(pathname)
   if (route) return buildPath(lang, route.page, route.id)
   // Fuera del catálogo (citas, login, panel...) las páginas solo existen en el idioma por defecto
   return lang === defaultLang ? withoutLangPrefix(pathname) : null
}

/** Enlace interno según el idioma actual: localizeHref('/carrito', 'en') → /en/cart */
export function localizeHref(href: string, lang: Lang): string {
   if (lang === defaultLang || !href.startsWith('/')) return href
   const [, path, suffix] = href.match(/^([^?#]*)(.*)$/) as RegExpMatchArray
   return (pathFor(path, lang) ?? path) + suffix
}

/** Versiones de la página en cada idioma, para hreflang (vacío si no es del catálogo) */
export function alternates(pathname: string): { lang: Lang; path: string }[] {
   const route = matchRoute(pathname)
   if (!route) return []
   return langs.map((lang) => ({ lang, path: buildPath(lang, route.page, route.id) }))
}

/** A dónde lleva el selector de idioma desde la página actual */
export function switchPath(pathname: string, target: Lang): string {
   return pathFor(pathname, target) ?? buildPath(target, 'home')
}
