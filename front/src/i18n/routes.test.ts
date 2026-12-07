import { describe, expect, it } from 'vitest'
import { alternates, buildPath, localizeHref, matchRoute, switchPath } from './routes'
import { langs, t } from './ui'

describe('rutas del catálogo por idioma', () => {
  it('el español va sin prefijo y el inglés con /en', () => {
    expect(buildPath('es', 'home')).toBe('/')
    expect(buildPath('es', 'product', '3')).toBe('/producto/3')
    expect(buildPath('en', 'home')).toBe('/en')
    expect(buildPath('en', 'product', '3')).toBe('/en/product/3')
  })

  it('matchRoute lee la URL y rechaza las que no son del catálogo', () => {
    expect(matchRoute('/en/product/3')).toEqual({ lang: 'en', page: 'product', id: '3' })
    expect(matchRoute('/categoria/1')).toEqual({ lang: 'es', page: 'category', id: '1' })
    expect(matchRoute('/producto')).toBeNull() // falta el id
    expect(matchRoute('/carrito/1')).toBeNull() // el carrito no lleva id
    expect(matchRoute('/dashboard')).toBeNull()
  })

  it('el selector de idioma conserva la página o vuelve al inicio', () => {
    expect(switchPath('/producto/3', 'en')).toBe('/en/product/3')
    expect(switchPath('/en/cart', 'es')).toBe('/carrito')
    expect(switchPath('/citas', 'en')).toBe('/en') // citas solo existe en español
  })

  it('localizeHref respeta query y hash', () => {
    expect(localizeHref('/carrito?x=1#top', 'en')).toBe('/en/cart?x=1#top')
    expect(localizeHref('https://externo.com', 'en')).toBe('https://externo.com')
  })

  it('alternates genera una URL por idioma para hreflang', () => {
    expect(alternates('/producto/3')).toHaveLength(langs.length)
    expect(alternates('/login')).toEqual([])
  })
})

describe('traducciones', () => {
  it('todos los idiomas tienen las mismas claves que el español', async () => {
    const translations = (await import('./translations.json')).default as Record<string, { ui: object; routes: object }>
    const base = Object.keys(translations.es.ui).sort()
    for (const lang of langs) {
      expect(Object.keys(translations[lang].routes).sort()).toEqual(Object.keys(translations.es.routes).sort())
      const missing = base.filter((k) => !(k in translations[lang].ui))
      expect(missing, `faltan claves en ${lang}`).toEqual([])
    }
  })

  it('t reemplaza variables', () => {
    const key = 'navHello' as Parameters<typeof t>[1]
    const text = t('es', key, { name: 'Ana' })
    expect(text).toContain('Ana')
  })
})
