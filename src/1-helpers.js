const $ = id => document.getElementById(id);
if (!window.THREE) {
    $('title-text').textContent = 'Could not load Three.js. Check your internet connection and reload the page.';
    $('title-buttons').style.display = 'none';
    throw new Error('Three.js failed to load');
}

// ---------- Small helpers ----------
const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
const store = { // localStorage can be blocked; the game must still run
    get(k, d) { try { return localStorage.getItem('deadlight_' + k) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('deadlight_' + k, String(v)); } catch { /* not saved */ } }
};
let calm = store.get('calm', matchMedia('(prefers-reduced-motion: reduce)').matches ? '1' : '0') === '1';

