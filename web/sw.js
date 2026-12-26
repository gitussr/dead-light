// Keeps the whole game on the device, so the installed app opens without internet.
// build.sh puts a new number here whenever the game changes, and players get the new version the next time they open it
const CACHE = 'dead-light-3125665694';
const FILES = ['./', 'three.js', 'game.js', 'theme.mp3', 'caught.mp3', 'shout.mp3', 'fonts/metal-mania.woff2', 'fonts/special-elite.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
    caches.open(CACHE).then(c => Promise.all(FILES.map(f => keep(c, f)))).then(() => self.skipWaiting())
));
// A download that hangs is dropped and asked for again, otherwise the game would never be ready for offline
async function keep(cache, file, tries = 5) {
    try {
        const answer = await fetch(file, { cache: 'no-cache', signal: AbortSignal.timeout(40000) });
        if (!answer.ok) throw new Error(file + ' ' + answer.status);
        const body = await answer.blob();
        await cache.put(file, new Response(body, { headers: { 'Content-Type': answer.headers.get('Content-Type') || '' } }));
    } catch (e) {
        if (tries < 2) throw e;
        return keep(cache, file, tries - 1);
    }
}
self.addEventListener('activate', e => e.waitUntil(
    caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('dead-light-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
    if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
    const page = e.request.mode === 'navigate';
    e.respondWith(caches.open(CACHE).then(c => c.match(page ? './' : e.request, { ignoreSearch: page })).then(hit => hit || fetch(e.request)));
});
