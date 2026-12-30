// Keeps the whole game on the device, so the installed app opens without internet.
// build.sh puts a new number here whenever the game changes, and players get the new version the next time they open it
const CACHE = 'dead-light-2432904100';
const FILES = ['./', 'version.html', 'three.js', 'game.js', 'fonts/metal-mania.woff2', 'fonts/special-elite.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const SOUNDS = ['shout.mp3', 'caught.mp3', location.search === '?small' ? 'theme-small.mp3' : 'theme.mp3']; // nice to have: a slow line that loses one must not cost the rest

self.addEventListener('install', e => e.waitUntil(
    caches.open(CACHE).then(async c => {
        await Promise.all(FILES.map(f => keep(c, f)));
        for (const f of SOUNDS) await keep(c, f, 2).catch(() => {});
    }).then(() => self.skipWaiting())
));
// A download that hangs is dropped and asked for again, otherwise the game would never be ready for offline
async function keep(cache, file, tries = 5) {
    try {
        const answer = await fetch(file, { cache: 'no-cache', signal: AbortSignal.timeout(120000) });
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
    // The floor loader shares CACHE. It times the gaps between chunks and stores only complete packs.
    if (new URL(e.request.url).pathname.endsWith('.pack')) return;
    if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
    const page = e.request.mode === 'navigate' && !new URL(e.request.url).pathname.endsWith('/version.html'); // that one is a page of its own
    e.respondWith(caches.open(CACHE).then(c => c.match(page ? './' : e.request, { ignoreSearch: page })).then(hit => hit || fetch(e.request).then(answer => {
        const name = SOUNDS.find(f => new URL(f, self.registration.scope).href === e.request.url);
        if (name && answer.status === 200) { const copy = answer.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(name, copy)).catch(() => {})); } // missed at install, kept now
        return answer;
    })));
});
