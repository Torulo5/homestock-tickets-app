// Service worker de la app instalable: guarda la pagina (HTML, JS, CSS, iconos) para abrirla sin conexion.
// Es una plantilla: al compilar, el plugin pwaServiceWorker de vite.config.js la copia a dist/sw.js
// con la version y la lista de ficheros de esa compilacion en VERSION y PRECACHE.
//
// El motor WASM y los modelos del OCR (41 MB) no estan aqui: los guarda ocrAssets.js en su propia cache,
// que la app rellena nada mas abrirse (src/pwa/offline.js). Guardarlos tambien aqui ocuparia el doble.
//
// Todo lo de la lista se sirve de la cache, tambien el HTML: la app abre al instante y sin red. Al publicar
// una version nueva cambia este fichero, el navegador la instala y la activa, y se usa a partir de la
// siguiente vez que se abra la app.
const VERSION = "3d4304de6306"
const PRECACHE = ["assets/index-CvbF6x2o.css","assets/index-D7krKS_1.js","assets/ticketOcr.worker-1Vit9vW4.js","icon.svg","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","index.html","manifest.webmanifest"]
const CACHE_PREFIX = 'homestock-app-'
const CACHE = `${CACHE_PREFIX}${VERSION}`

// Pagina aislada (crossOriginIsolated): solo asi el OCR puede usar varios hilos de WASM. GitHub Pages no deja poner
// cabeceras, asi que las pone aqui el service worker: a la pagina y a los scripts de sus workers (un worker de una
// pagina aislada tambien las necesita). Funciona desde la segunda vez que se abre la app: la primera, la pagina
// llega antes de que este service worker exista.
const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}
const isolate = (response) => {
  if (!response || response.type === 'opaque' || response.type === 'opaqueredirect') return response
  const headers = new Headers(response.headers)
  Object.entries(ISOLATION_HEADERS).forEach(([name, value]) => headers.set(name, value))
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

const scope = self.registration.scope
const precached = new Set(PRECACHE.map((path) => new URL(path, scope).href))
const indexUrl = new URL('index.html', scope).href

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll([...precached]))
    .then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.search = ''
  url.hash = ''
  const inScope = url.href.startsWith(scope)
  // cualquier pagina dentro de la app es la app (solo hay una)
  const key = request.mode === 'navigate' && inScope ? indexUrl : url.href
  const needsIsolation = inScope && (request.mode === 'navigate' || request.destination === 'worker')
  const finish = (response) => (needsIsolation ? isolate(response) : response)
  if (precached.has(key)) {
    event.respondWith(caches.open(CACHE)
      .then((cache) => cache.match(key))
      .then((cached) => cached ?? fetch(request))
      .then(finish))
    return
  }
  // lo demas (modelos del OCR, otras webs) va a la red como siempre
  if (needsIsolation) event.respondWith(fetch(request).then(finish))
})
