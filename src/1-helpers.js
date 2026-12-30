const $ = id => document.getElementById(id);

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
// Large words appear letter by letter, out of a blur
function haunt(el, text, step = 0.07) {
    const whole = document.createElement('span'), shown = document.createElement('span');
    let i = 0;
    whole.className = 'spoken'; whole.textContent = text;
    shown.ariaHidden = 'true'; shown.style.setProperty('--step', step + 's');
    text.split(' ').forEach((word, n) => {
        const w = document.createElement('span');
        w.className = 'word';
        for (const c of word) { const l = document.createElement('span'); l.className = 'letter'; l.dataset.c = l.textContent = c; l.style.setProperty('--i', i++); w.append(l); }
        shown.append(n ? ' ' : '', w);
    });
    delete el.dataset.text; // setKeys() must not think its old text is still there
    el.replaceChildren(whole, shown);
}
const store = { // localStorage can be blocked; the game must still run
    get(k, d) { try { return localStorage.getItem('deadlight_' + k) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('deadlight_' + k, String(v)); } catch { /* not saved */ } }
};
let calm = store.get('calm', matchMedia('(prefers-reduced-motion: reduce)').matches ? '1' : '0') === '1';
const SMALL = matchMedia('(pointer: coarse)').matches; // a phone or tablet: less memory, and a slower chip
