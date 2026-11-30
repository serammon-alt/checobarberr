import type { APIRoute } from 'astro'
import { getCategories, listProducts } from '@/infrastructure/container'
import { alternates, buildPath, type Page } from '@/i18n/routes'
import { defaultLang } from '@/i18n/ui'

export const GET: APIRoute = async ({ site, url }) => {
   const base = site ?? new URL(url.origin)
   const abs = (path: string) => new URL(path, base).href

   // Páginas del catálogo (existen en todos los idiomas de translations.json)
   const pages: { page: Page; id?: string }[] = [{ page: 'home' }]
   try {
      const [categories, products] = await Promise.all([getCategories.execute(), listProducts.execute()])
      for (const c of categories) pages.push({ page: 'category', id: String(c.id) })
      for (const p of products) pages.push({ page: 'product', id: String(p.id) })
   } catch (err) {
      console.error('[sitemap] No se pudo leer el catálogo', err)
   }

   const entry = (loc: string, links = '') => `  <url>
    <loc>${abs(loc)}</loc>${links}
  </url>`

   const urls = pages.flatMap(({ page, id }) => {
      const versions = alternates(buildPath(defaultLang, page, id))
      const links = [
         ...versions.map((v) => `\n    <xhtml:link rel="alternate" hreflang="${v.lang}" href="${abs(v.path)}"/>`),
         `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${abs(buildPath(defaultLang, page, id))}"/>`,
      ].join('')
      return versions.map((v) => entry(v.path, links))
   })

   // Fuera del catálogo: solo en el idioma por defecto
   urls.push(entry('/citas'))

   const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`

   return new Response(xml, {
      headers: {
         'Content-Type': 'application/xml; charset=utf-8',
         'Cache-Control': 'public, s-maxage=3600',
      },
   })
}
