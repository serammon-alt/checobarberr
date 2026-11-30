import { drainOutbox, SYNC_TAG } from './pwa/outbox'
import { buildPath, matchRoute } from './i18n/routes'
import { langs } from './i18n/ui'

// ---------- Configuración ----------

const RAW_MANIFEST = self.__WB_MANIFEST
const MANIFEST = Array.isArray(RAW_MANIFEST) ? RAW_MANIFEST : []

function hash(text) {
   let h = 0
   for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
   return (h >>> 0).toString(36)
}

// El nombre del precaché cambia en cada build; las demás cachés conservan su nombre
const BUILD = hash(MANIFEST.map((e) => e.url + (e.revision ?? '')).join('|'))
const PRECACHE = `precache-${BUILD}`
const ASSETS = 'estaticos-v1'
const PAGES = 'paginas-catalogo-v1'
const IMAGES = 'imagenes-productos-v1'
const META = 'meta-v1'
const KEEP = [PRECACHE, ASSETS, PAGES, IMAGES, META]

// Precarga del catálogo completo: cada cuánto se vuelve a descargar y cuántas fotos se guardan
const WARM_KEY = '/__ultima-precarga'
const WARM_EVERY_MS = 30 * 60 * 1000
const MAX_IMAGES = 300

const OFFLINE_URL = '/offline.html'
const ICON = '/icons/icon-192.webp'

// Páginas públicas que sí se guardan para verlas sin conexión: todo el catálogo en cualquier
// idioma de translations.json (lo reconoce matchRoute) más las de fuera del catálogo listadas aquí
const EXTRA_PUBLIC_PAGES = ['/citas']

// HTML del shell: inicio y carrito de cada idioma. Se guarda al instalar para que la tienda
// abra aunque sea la primera vez sin red
const SHELL_PAGES = [...langs.flatMap((lang) => [buildPath(lang, 'home'), buildPath(lang, 'cart')]), ...EXTRA_PUBLIC_PAGES]

// Nunca se cachean: sesión, pagos, pedidos, panel y peticiones al backend
const NEVER_CACHE = [
   '/api/', '/webhooks', '/pago', '/checkout', '/dashboard', '/mis-compras',
   '/pedido/', '/login', '/registro', '/datos-fiscales', '/sw.js',
]

const isPublicPage = (path) => matchRoute(path) !== null || EXTRA_PUBLIC_PAGES.includes(path)

// Cubre navegaciones reales y las que hace ClientRouter de Astro con fetch
const isPage = (request) =>
   request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')

const isStaticAsset = (path) =>
   path.startsWith('/_astro/') ||
   path.startsWith('/icons/') ||
   /^\/(logo[\w-]*\.(png|webp)|favicon\.(svg|ico))$/.test(path)

// ---------- Ciclo de vida ----------

self.addEventListener('install', (event) => {
   event.waitUntil(
      (async () => {
         const base = self.registration.scope

         // CSS, JS e iconos (los inyecta el plugin en __WB_MANIFEST) + página offline
         const cache = await caches.open(PRECACHE)
         await cache.add(OFFLINE_URL)
         await Promise.allSettled(MANIFEST.map((e) => cache.add(new URL(e.url, base).href)))

         // HTML de las páginas públicas del shell
         const pages = await caches.open(PAGES)
         await Promise.allSettled(SHELL_PAGES.map((p) => pages.add(p)))

         await self.skipWaiting() // el SW nuevo no espera a que se cierren las pestañas
      })()
   )
})

self.addEventListener('activate', (event) => {
   event.waitUntil(
      (async () => {
         const keys = await caches.keys()
         await Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)))
         // Versión nueva: las páginas guardadas apuntan a JS/CSS viejos que se acaban de borrar,
         // así que la siguiente precarga se hace completa aunque no hayan pasado 30 minutos
         await (await caches.open(META)).delete(WARM_KEY)
         console.info('[SW] activado. Caché de esta versión:', PRECACHE)
         await self.clients.claim() // toma el control de las pestañas ya abiertas
      })()
   )
})

// ---------- Estrategias de caché ----------

async function offlinePage() {
   return (
      (await caches.match(OFFLINE_URL)) ||
      new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
   )
}

// Cache-first: estáticos que casi no cambian
async function cacheFirst(request) {
   const cached = await caches.match(request)
   if (cached) return cached
   const res = await fetch(request)
   if (res.ok) await (await caches.open(ASSETS)).put(request, res.clone())
   return res
}

// Network-first: páginas con datos que cambian (stock, precio). Sin red, la última copia.
async function networkFirst(request, cacheName, timeoutMs) {
   const cache = await caches.open(cacheName)
   const network = fetch(request).then((res) => {
      if (res.ok && !res.redirected) cache.put(request, res.clone())
      return res
   })
   const cached = await cache.match(request, { ignoreVary: true })

   if (!cached) return network.catch(offlinePage)

   // Si la red tarda demasiado, se muestra la copia mientras la red termina
   return Promise.race([
      network,
      new Promise((resolve) => setTimeout(() => resolve(cached), timeoutMs)),
   ]).catch(() => cached)
}

// Stale-while-revalidate: se ve al instante lo guardado y se actualiza en silencio
async function staleWhileRevalidate(event, cacheName, maxEntries) {
   const url = event.request.url
   const cache = await caches.open(cacheName)
   const cached = await cache.match(url)

   // Petición CORS propia para guardar la respuesta con su tamaño real (no "opaca")
   const update = fetch(url, { mode: 'cors', credentials: 'omit' }).then(async (res) => {
      if (res.ok) {
         await cache.put(url, res.clone())
         const keys = await cache.keys()
         await Promise.all(keys.slice(0, Math.max(0, keys.length - maxEntries)).map((k) => cache.delete(k)))
      }
      return res
   })

   if (cached) {
      event.waitUntil(update.catch(() => {}))
      return cached
   }
   return update.catch(() => fetch(event.request))
}

self.addEventListener('fetch', (event) => {
   const { request } = event
   if (request.method !== 'GET') return

   const url = new URL(request.url)

   // Fotos de producto
   if (url.hostname === 'res.cloudinary.com') {
      event.respondWith(staleWhileRevalidate(event, IMAGES, MAX_IMAGES))
      return
   }

   // Mercado Pago, PayPal, backend, etc.: no se tocan
   if (url.origin !== self.location.origin) return

   const path = url.pathname
   const page = isPage(request)

   if (NEVER_CACHE.some((p) => path.startsWith(p))) {
      if (page) event.respondWith(fetch(request).catch(offlinePage))
      return
   }

   if (page) {
      event.respondWith(
         isPublicPage(path) ? networkFirst(request, PAGES, 3000) : fetch(request).catch(offlinePage)
      )
      return
   }

   if (isStaticAsset(path)) event.respondWith(cacheFirst(request))
})

// ---------- Precarga del catálogo completo ----------

// Ejecuta `task` sobre cada elemento, con un máximo de `limit` a la vez
async function runLimited(items, limit, task) {
   const queue = [...items]
   const workers = Array.from({ length: Math.min(limit, queue.length) }, async () => {
      while (queue.length) await task(queue.shift()).catch(() => {})
   })
   await Promise.all(workers)
}

// Fotos de Cloudinary que aparecen en el HTML de una página
const CLOUDINARY_RE = /https:\/\/res\.cloudinary\.com\/[^"'\s<>)]+/g
const imagesIn = (html) => [...html.matchAll(CLOUDINARY_RE)].map((m) => m[0].replaceAll('&amp;', '&'))

let warming = null

/**
   Descarga en segundo plano TODAS las páginas públicas del catálogo (las que lista sitemap.xml,
   en español e inglés) y sus fotos, para navegar la tienda completa sin conexión aunque
   nunca se hayan visitado. Se repite como máximo cada 30 minutos para tener precios y stock al día.
*/
function warmCatalog(force = false) {
   warming ??= runWarm(force).finally(() => {
      warming = null
   })
   return warming
}

async function runWarm(force) {
   const meta = await caches.open(META)
   if (!force) {
      const last = await meta.match(WARM_KEY)
      if (last && Date.now() - Number(await last.text()) < WARM_EVERY_MS) return
   }

   const res = await fetch('/sitemap.xml', { cache: 'no-store' })
   if (!res.ok) return
   const xml = await res.text()

   // Solo la ruta: el sitemap usa el dominio de producción y aquí puede ser otro (preview, local)
   const fromSitemap = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => new URL(m[1]).pathname)
   const paths = [...new Set([...SHELL_PAGES, ...fromSitemap])].filter(isPublicPage)

   const pages = await caches.open(PAGES)
   const images = new Set()

   await runLimited(paths, 4, async (path) => {
      const page = await fetch(path, { headers: { Accept: 'text/html' }, credentials: 'same-origin' })
      if (!page.ok || page.redirected) return
      for (const src of imagesIn(await page.clone().text())) images.add(src)
      await pages.put(path, page)
   })

   const imageCache = await caches.open(IMAGES)
   await runLimited([...images].slice(0, MAX_IMAGES), 4, async (src) => {
      if (await imageCache.match(src)) return
      const img = await fetch(src, { mode: 'cors', credentials: 'omit' })
      if (img.ok) await imageCache.put(src, img)
   })

   await meta.put(WARM_KEY, new Response(String(Date.now())))
   console.info(`[SW] catálogo precargado: ${paths.length} páginas y ${images.size} fotos`)
}

// ---------- Notificaciones ----------

// Para cuando el backend envíe Web Push: { title, body, url, tag }
self.addEventListener('push', (event) => {
   let data = {}
   try {
      data = event.data ? event.data.json() : {}
   } catch {
      data = { body: event.data ? event.data.text() : '' }
   }
   event.waitUntil(
      self.registration.showNotification(data.title || 'ChecoBarber', {
         body: data.body || '',
         icon: ICON,
         badge: ICON,
         tag: data.tag,
         data: { url: data.url || '/' },
      })
   )
})

self.addEventListener('notificationclick', (event) => {
   event.notification.close()
   const target = new URL(event.notification.data?.url || '/', self.location.origin).href

   event.waitUntil(
      (async () => {
         const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
         const open = windows.find((w) => w.url === target)
         if (open) return open.focus()
         return self.clients.openWindow(target)
      })()
   )
})

// ---------- Sincronización en segundo plano ----------

let flushing = null

// Evita que el evento sync y el mensaje de la página manden dos veces lo mismo
function flushOutbox() {
   flushing ??= runFlush().finally(() => {
      flushing = null
   })
   return flushing
}

async function runFlush() {
   const { sent, rejected, retry } = await drainOutbox()

   if (sent > 0 || rejected > 0) {
      try {
         await self.registration.showNotification(
            sent > 0 ? 'Datos sincronizados' : 'No se pudo sincronizar',
            {
               body:
                  sent > 0
                     ? 'Lo que guardaste sin conexión ya llegó al servidor.'
                     : 'Revisa tus datos e inténtalo de nuevo.',
               icon: ICON,
               tag: 'sync-outbox',
               data: { url: '/' },
            }
         )
      } catch {
         // sin permiso de notificaciones: se ignora
      }
   }

   // Lanzar error le dice al navegador que vuelva a intentarlo más tarde
   if (retry) throw new Error('Reintentar la sincronización más tarde')
}

self.addEventListener('sync', (event) => {
   if (event.tag === SYNC_TAG) event.waitUntil(flushOutbox())
})

self.addEventListener('message', (event) => {
   if (event.data?.type === 'FLUSH_OUTBOX') event.waitUntil(flushOutbox().catch(() => {}))
   if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
   if (event.data?.type === 'WARM_CATALOG') event.waitUntil(warmCatalog(Boolean(event.data.force)).catch(() => {}))
})