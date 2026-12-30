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
// ---------- Sound (almost no sound files: nearly every noise is built from maths) ----------
// Building them all takes seconds of hard work on a phone. Done where the game runs, that froze the picture and tore the sound,
// so everything inside synth() is also sent, as text, to workers that do the building beside the game. It may use nothing from
// outside except rand, pick and clamp
function synth(SR) {
    const PI2 = Math.PI * 2;
    const lerp = (a, b, t) => a + (b - a) * t;
    // Reads a list of [time 0..1, value] points
    function curve(points, t) {
        if (typeof points === 'number') return points;
        for (let i = 1; i < points.length; i++) if (t <= points[i][0]) { const [a, x] = points[i - 1], [b, y] = points[i]; return lerp(x, y, (t - a) / (b - a || 1)); }
        return points[points.length - 1][1];
    }
    class Reson { // one resonance: a throat, a pipe, a bone
        constructor(f, bw) { this.y1 = 0; this.y2 = 0; this.set(f, bw); }
        set(f, bw) {
            const r = Math.exp(-Math.PI * bw / SR), c = Math.cos(PI2 * Math.min(f, SR * 0.45) / SR);
            this.a1 = 2 * r * c; this.a2 = -r * r; this.g = (1 - r) * Math.sqrt(1 - 2 * r * (2 * c * c - 1) + r * r);
        }
        run(x) { const y = this.g * x + this.a1 * this.y1 + this.a2 * this.y2; this.y2 = this.y1; this.y1 = y; return y; }
    }
    const noise = () => Math.random() * 2 - 1;
    const track = secs => new Float32Array(Math.floor(secs * SR));
    function level(a, peak = 0.9) { let m = 1e-9; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i] *= peak / m; return a; }
    function mixIn(to, from, at = 0, gain = 1, rate = 1) { // lay one sound into another, optionally pitched
        const start = Math.floor(at * SR);
        for (let i = Math.max(0, -start); i + start < to.length; i++) { const p = i * rate, k = Math.floor(p); if (k + 1 >= from.length) break; to[i + start] += lerp(from[k], from[k + 1], p - k) * gain; }
        return to;
    }
    const reversed = a => Float32Array.from(a).reverse();
    function loopable(a, secs = 0.4) { // fold the tail over the start so it repeats without a click
        const n = Math.floor(secs * SR), out = a.slice(0, a.length - n);
        for (let i = 0; i < n; i++) { const t = i / n; out[i] = a[i] * Math.sqrt(t) + a[a.length - n + i] * Math.sqrt(1 - t); }
        return out;
    }
    function filtered(a, f, bw) { const r = new Reson(curve(f, 0), bw); for (let i = 0; i < a.length; i++) { if (i % 64 === 0) r.set(curve(f, i / a.length), bw); a[i] = r.run(a[i]); } return a; }
    function lowpassed(a, f) { let y = 0; for (let i = 0; i < a.length; i++) { const k = 1 - Math.exp(-PI2 * curve(f, i / a.length) / SR); y += k * (a[i] - y); a[i] = y; } return a; }

    // A throat. f0 is the pitch, forms are the shapes of the mouth over time. "rough" beats the voice
    // 30-150 times a second, which is what makes a real scream unbearable
    function throat(secs, { f0, forms, amp = 1, rough = 0, roughHz = 70, breath = 0.1, sub = 0, jitter = 0.01, drive = 1, bw = 90 }) {
        const out = track(secs), rs = [0, 1, 2, 3].map(() => new Reson(500, bw)), gains = [1, 0.8, 0.55, 0.35];
        let ph = 0, cycle = 0, rp = 0, wob = 0, f = 0, a = 0, rg = 0;
        for (let i = 0; i < out.length; i++) {
            if (i % 32 === 0) {
                const t = i / out.length;
                wob += (noise() - wob) * 0.12;
                f = curve(f0, t) * (1 + wob * jitter * 6); a = curve(amp, t); rg = curve(rough, t);
                const p = forms.length === 1 ? 0 : t * (forms.length - 1), k = Math.min(forms.length - 2, Math.floor(p));
                rs.forEach((r, n) => r.set(forms.length === 1 ? forms[0][n] : lerp(forms[k][n], forms[k + 1][n], p - k), bw * (1 + n * 0.6)));
            }
            ph += f / SR; if (ph >= 1) { ph -= 1; cycle++; }
            rp += roughHz * (1 + wob) / SR;
            let x = (1 - 2 * ph) * (1 - sub * (cycle & 1)) * (1 - rg * (0.5 + 0.5 * Math.sin(PI2 * rp)));
            x = x * (1 - breath) + noise() * breath * (0.5 + 0.5 * (1 - ph));
            let y = 0;
            for (let n = 0; n < 4; n++) y += rs[n].run(x) * gains[n];
            out[i] = Math.tanh(y * 9 * drive) * a;
        }
        return level(out);
    }
    // Struck metal, bone, glass: a handful of ringing modes
    function struck(secs, modes, hit = 0.003, grit = 0.3) {
        const out = track(secs);
        for (const [f, decay, g] of modes) { const p = Math.random() * 6; for (let i = 0; i < out.length; i++) { const t = i / SR; out[i] += Math.sin(PI2 * f * t + p) * Math.exp(-t / decay) * g; } }
        for (let i = 0; i < out.length; i++) { const t = i / SR; out[i] = out[i] * Math.min(1, t / 0.0006) + noise() * Math.exp(-t / hit) * grit; }
        return level(out);
    }
    // Something dry dragged against something else: it sticks, then slips
    function creak(secs, rate, bodies, sharp = 90) {
        const out = track(secs), rs = bodies.map(f => new Reson(f, sharp));
        let next = 0;
        for (let i = 0; i < out.length; i++) {
            let x = 0;
            if (i >= next) { x = rand(0.4, 1); next = i + SR / (curve(rate, i / out.length) * rand(0.75, 1.3)); }
            for (const r of rs) out[i] += r.run(x * 30);
            out[i] *= Math.min(1, i / 900, (out.length - i) / 3000);
        }
        return level(out);
    }
    function air(secs, f, bw, env) { const a = track(secs); for (let i = 0; i < a.length; i++) a[i] = noise() * curve(env, i / a.length); return level(filtered(a, f, bw)); }
    function boom(secs, from, to) { // felt more than heard, with some edge so small speakers carry it too
        const a = track(secs); let ph = 0;
        for (let i = 0; i < a.length; i++) { const t = i / a.length; ph += (to + (from - to) * Math.exp(-t * 9)) / SR; a[i] = Math.tanh(Math.sin(PI2 * ph) * 2.2) * Math.pow(1 - t, 2) * Math.min(1, i / 60); }
        return a;
    }
    function crackle(secs, count, low, high, tight = 0.004) { // joints and bones
        const a = track(secs);
        for (let n = 0; n < count; n++) mixIn(a, struck(0.05, [[rand(low, high), tight, 1], [rand(low, high) * 2.3, tight * 0.6, 0.6]], 0.0012, 0.9), Math.pow(Math.random(), 1.4) * (secs - 0.06), rand(0.3, 1));
        return level(a);
    }
    function bubbles(secs, count, low = 240, high = 900) {
        const a = track(secs);
        for (let n = 0; n < count; n++) { const at = Math.floor(rand(0, secs - 0.12) * SR), f = rand(low, high), len = rand(0.02, 0.09) * SR, g = rand(0.2, 1); let ph = 0; for (let i = 0; i < len; i++) { ph += f * (1 + i / len * 0.7) / SR; a[at + i] += Math.sin(PI2 * ph) * Math.exp(-4 * i / len) * g; } }
        return level(a);
    }

    // ----- Speech: just enough of a mouth to say a few things you do not want to hear -----
    const SOUNDS = { // formants, voice, hiss [centre, amount], burst
        a: [[750, 1300, 2500], 1], A: [[700, 1750, 2500], 1], U: [[620, 1200, 2500], 1], i: [[290, 2300, 3000], 0.85], I: [[400, 1950, 2600], 0.9], u: [[320, 950, 2300], 0.85], o: [[480, 900, 2400], 1], E: [[550, 1850, 2550], 1], R: [[450, 1300, 1650], 0.9],
        m: [[260, 1000, 2200], 0.4], n: [[260, 1650, 2500], 0.4], l: [[360, 1100, 2700], 0.55], r: [[330, 1100, 1550], 0.6], y: [[280, 2250, 3000], 0.6], w: [[300, 700, 2200], 0.6],
        h: [[550, 1500, 2500], 0, [1500, 0.5]], s: [[300, 1700, 2600], 0, [6500, 1]], S: [[300, 1700, 2400], 0, [3000, 0.9]], z: [[300, 1700, 2600], 0.3, [6000, 0.6]],
        b: [[300, 900, 2200], 0.1, 0, 700], d: [[300, 1700, 2600], 0.1, 0, 3200], g: [[300, 1900, 2400], 0.1, 0, 1700], p: [[400, 1000, 2300], 0, 0, 800], t: [[350, 1750, 2600], 0, 0, 4200], k: [[350, 1800, 2400], 0, 0, 1900], '_': [[500, 1500, 2500], 0]
    };
    const LONG = 'aAUiIuoER';
    function speak(text, { f0 = 200, whisper = 1, slow = 1, rough = 0 } = {}) {
        const list = [...text].map(c => [SOUNDS[c], (LONG.includes(c) ? 0.15 : c === '_' ? 0.12 : 'sSh'.includes(c) ? 0.13 : 0.075) * slow]);
        const out = track(list.reduce((s, p) => s + p[1], 0) + 0.25), rs = [0, 1, 2].map(() => new Reson(500, 110)), hiss = new Reson(3000, 1500), pop = new Reson(2000, 900);
        const now = [500, 1500, 2500]; let voice = 0, fr = 0, i = 0, ph = 0, at = 0;
        for (let q = 0; q <= list.length; q++) {
            const [p, len] = list[q] || [SOUNDS._, 0.25], [forms, v, h, burst] = p, n = Math.floor(len * SR);
            if (h) hiss.set(h[0], h[0] * 0.35);
            if (burst) pop.set(burst, burst * 0.4);
            for (let k = 0; k < n && i < out.length; k++, i++) {
                if (k % 32 === 0) { const s = 1 - Math.exp(-32 / SR / 0.028); forms.forEach((f, j) => { now[j] += (f - now[j]) * s; rs[j].set(now[j], 80 + j * 45); }); voice += (v - voice) * s * 1.5; fr += ((h ? h[1] : 0) - fr) * s * 1.5; at = i / out.length; }
                ph += curve(f0, at) * (1 + noise() * 0.004) / SR; if (ph > 1) ph -= 1;
                const src = ((1 - 2 * ph) * (1 - rough * (0.5 + 0.5 * Math.sin(i / SR * PI2 * 62)))) * (1 - whisper) + noise() * (whisper * 0.9 + 0.04);
                let y = (rs[0].run(src) * (whisper > 0.5 ? 0.45 : 1) + rs[1].run(src) * 0.9 + rs[2].run(src) * 0.7) * voice * 6 + hiss.run(noise()) * fr * 2.4;
                if (burst) y += pop.run(k > n * 0.6 && k < n * 0.6 + SR * 0.012 ? noise() : 0) * 7;
                out[i] = y;
            }
        }
        return level(out);
    }

    const OPEN = [900, 1450, 2700, 3700], AH = [780, 1250, 2550, 3500], OH = [480, 850, 2400, 3300], EE = [320, 2300, 3100, 3800], GROWL = [420, 1050, 2100, 3000];
    const layer = (secs, ...parts) => { const a = track(secs); for (const [b, at = 0, g = 1, r = 1] of parts) mixIn(a, b, at, g, r); return level(a); };

    // Every creature has its own scream...
    const SCREAMS = {
        stalker: () => layer(1.9, [throat(1.8, { f0: [[0, 170], [0.12, 430], [0.6, 390], [1, 120]], forms: [GROWL, OPEN, OPEN, OH], amp: [[0, 0], [0.05, 1], [0.7, 0.9], [1, 0]], rough: 0.85, roughHz: 58, sub: 0.6, breath: 0.25, jitter: 0.04, drive: 2.4 })], [throat(1.7, { f0: [[0, 90], [0.2, 205], [1, 66]], forms: [GROWL, AH, GROWL], amp: [[0, 0], [0.1, 1], [1, 0]], rough: 0.6, roughHz: 37, sub: 0.7, breath: 0.2, drive: 2 }), 0.03, 0.8], [boom(0.9, 120, 38), 0, 0.5]),
        listener: () => layer(1.7, [throat(1.5, { f0: [[0, 620], [0.1, 1500], [0.35, 1150], [0.5, 1720], [1, 420]], forms: [EE, OPEN, EE], amp: [[0, 0], [0.03, 1], [0.8, 0.9], [1, 0]], rough: 1, roughHz: 96, sub: 0.5, breath: 0.2, jitter: 0.06, drive: 2.6 })], [throat(1.6, { f0: [[0, 60], [1, 38]], forms: [GROWL, OH], rough: 0.5, sub: 0.8, breath: 0.15, jitter: 0.12, drive: 2 }), 0.05, 0.6], [crackle(1.2, 26, 900, 3400), 0.2, 0.5]),
        still: () => layer(1.9, [creak(1.4, [[0, 30], [0.5, 90], [1, 260]], [430, 760, 1310, 2240]), 0, 0.8], [throat(1.4, { f0: [[0, 300], [0.4, 980], [1, 1240]], forms: [OH, OPEN, EE], amp: [[0, 0], [0.75, 1], [0.95, 1], [1, 0]], rough: 0.5, roughHz: 120, breath: 0.35, jitter: 0.02, drive: 1.8 }), 0.35, 1], [crackle(0.7, 18, 1400, 4200), 0, 0.7]),
        drowned: () => { const a = throat(1.9, { f0: [[0, 240], [0.2, 610], [0.6, 520], [1, 180]], forms: [OH, OPEN, OH], amp: [[0, 0], [0.12, 1], [0.7, 0.8], [1, 0]], rough: 0.7, roughHz: 44, breath: 0.3, sub: 0.3, jitter: 0.05, drive: 2 }); lowpassed(a, [[0, 500], [0.25, 3800], [0.6, 2600], [1, 500]]); return layer(2.1, [a], [bubbles(1.9, 90), 0.05, 0.55], [air(1.2, [[0, 900], [1, 300]], 700, [[0, 0], [0.1, 1], [1, 0]]), 0, 0.35]); },
        silbon: () => layer(2.3, [throat(2.2, { f0: [[0, 58], [0.3, 104], [0.7, 88], [1, 44]], forms: [OH, AH, OH], amp: [[0, 0], [0.15, 1], [0.75, 1], [1, 0]], rough: 0.7, roughHz: 31, sub: 0.6, breath: 0.2, jitter: 0.03, drive: 2.6 })], [throat(2, { f0: [[0, 180], [0.3, 312], [1, 130]], forms: [OH, OPEN, OH], amp: [[0, 0], [0.2, 1], [1, 0]], rough: 0.9, roughHz: 73, breath: 0.4, drive: 2 }), 0.08, 0.5], [crackle(1.8, 22, 500, 1500, 0.012), 0.1, 0.5]),
        kuchisake: () => layer(1.8, [throat(1.6, { f0: [[0, 420], [0.07, 1080], [0.5, 1240], [0.8, 1020], [1, 380]], forms: [AH, OPEN, EE, OPEN], amp: [[0, 0], [0.03, 1], [0.8, 0.95], [1, 0]], rough: 0.7, roughHz: 82, breath: 0.22, jitter: 0.025, drive: 2.4 })], [throat(1.6, { f0: [[0, 430], [0.07, 1135], [0.5, 1170], [1, 340]], forms: [OPEN, EE, AH], amp: [[0, 0], [0.05, 1], [1, 0]], rough: 0.9, roughHz: 55, breath: 0.3, drive: 2 }), 0.02, 0.7]),
        mary: () => { const a = [1, 1.057, 0.94, 1.5].map((k, i) => throat(1.8, { f0: [[0, 300 * k], [0.15, 780 * k], [0.7, 860 * k], [1, 200 * k]], forms: [OH, OPEN, OPEN, AH], amp: [[0, 0], [0.1, 1], [0.75, 0.9], [1, 0]], rough: 0.65, roughHz: 48 + i * 17, breath: 0.3, jitter: 0.03, drive: 1.8 })); return layer(2, [a[0]], [a[1], 0.02, 0.8], [a[2], 0.05, 0.8], [a[3], 0.04, 0.4], [reversed(a[2]), 0, 0.3]); },
        smiling: () => { const a = track(2.1); for (let i = 0; i < 6; i++) mixIn(a, throat(0.13, { f0: [[0, 380 + i * 95], [0.3, 520 + i * 110], [1, 330 + i * 80]], forms: [AH, OPEN], amp: [[0, 0], [0.2, 1], [1, 0]], breath: 0.3, rough: i * 0.12, drive: 1.8 }), i * 0.125, 0.6 + i * 0.07); return layer(2.1, [a], [throat(1.3, { f0: [[0, 900], [0.15, 1400], [0.8, 1320], [1, 600]], forms: [OPEN, EE, OPEN], amp: [[0, 0.3], [0.1, 1], [0.8, 1], [1, 0]], rough: 0.8, roughHz: 90, breath: 0.2, jitter: 0.03, drive: 2.4 }), 0.74, 1]); },
        // The rattle first, then all of it at once
        grudge: () => layer(2.2, [croak(0.9, 26, 58), 0, 0.9], [throat(1.7, { f0: [[0, 380], [0.12, 1180], [0.5, 1420], [0.8, 1260], [1, 300]], forms: [AH, OPEN, EE, OPEN], amp: [[0, 0], [0.06, 1], [0.8, 0.95], [1, 0]], rough: 0.95, roughHz: 38, breath: 0.25, sub: 0.4, jitter: 0.05, drive: 2.5 }), 0.18, 1], [throat(1.6, { f0: [[0, 70], [0.4, 120], [1, 44]], forms: [GROWL, OPEN, GROWL], rough: 0.8, roughHz: 29, sub: 0.7, breath: 0.2, jitter: 0.12, drive: 2 }), 0.2, 0.7])
    };
    // ...and its own way of breathing when it does not know you are listening
    const croak = (secs, lo, hi) => throat(secs, { f0: [[0, lo], [0.3, hi], [0.6, lo * 1.2], [0.8, hi * 0.8], [1, lo]], forms: [GROWL, AH, OH, GROWL], amp: [[0, 0.2], [0.15, 1], [0.45, 0.25], [0.6, 1], [0.9, 0.7], [1, 0.2]], breath: 0.12, jitter: 0.2, sub: 0.5, drive: 1.6, bw: 70 });
    const wheeze = (f, forms = [AH, OH]) => throat(2.1, { f0: f, forms, amp: [[0, 0], [0.18, 0.8], [0.4, 0.05], [0.52, 0.1], [0.7, 1], [0.95, 0.05], [1, 0]], breath: 0.8, rough: 0.6, roughHz: 28, jitter: 0.1, sub: 0.5, drive: 1.3 });
    const IDLES = {
        grudge: () => layer(4.6, [croak(2.4, 21, 39), 0, 1], [croak(2.1, 18, 33), 2.35, 0.95], [crackle(4.2, 16, 600, 1900, 0.006), 0.05, 0.4]),
        stalker: () => layer(4.6, [wheeze(62), 0, 1], [wheeze(55), 2.3, 1, 0.93], [crackle(4, 7, 700, 1800), 0.2, 0.25]),
        listener: () => layer(4.6, [croak(2.2, 17, 34)], [croak(1.8, 14, 42), 2.5, 0.9], [crackle(4.2, 12, 1200, 3600), 0.1, 0.35]),
        drowned: () => layer(4.6, [wheeze(105, [OH, OH]), 0.1, 0.6], [bubbles(4.4, 80, 160, 600), 0, 0.8], [wheeze(96, [OH, AH]), 2.4, 0.6]),
        silbon: () => layer(4.6, [crackle(4.4, 26, 480, 1500, 0.014)]), // bones knocking together in the sack
        kuchisake: () => layer(4.6, [lowpassed(wheeze(190), 900), 0, 0.8], [lowpassed(wheeze(180), 900), 2.3, 0.8], [struck(0.5, [[4300, 0.12, 1], [6100, 0.09, 0.6]], 0.002, 0.7), 1.1, 0.12]),
        mary: () => { // she hums while she cries
            const a = track(5.2); [[0, 392], [0.8, 466], [1.5, 440], [2.2, 370], [3.3, 392], [4.1, 294]].forEach(([at, f]) => mixIn(a, throat(1, { f0: [[0, f * 0.97], [0.2, f], [1, f * 0.95]], forms: [[280, 900, 2200, 3200]], amp: [[0, 0], [0.2, 1], [0.7, 0.7], [1, 0]], breath: 0.25, jitter: 0.02, drive: 0.6 }), at, 0.7));
            return level(a);
        },
        smiling: () => { const a = track(4.8); for (const s of [0.2, 2.7]) for (let i = 0; i < 5; i++) mixIn(a, throat(0.12, { f0: [[0, 330 - i * 14], [1, 250 - i * 12]], forms: [[320, 1400, 2500, 3400]], amp: [[0, 0], [0.2, 1], [1, 0]], breath: 0.55, drive: 0.8 }), s + i * 0.19, 1 - i * 0.12); return level(a); }
    };

    const BANK = {
        // --- the player's own body ---
        heart: () => layer(0.6, [boom(0.2, 85, 40)], [lowpassed(air(0.09, 240, 200, [[0, 1], [1, 0]]), 300), 0, 0.5], [boom(0.24, 66, 34), 0.21, 0.75]),
        pant: () => layer(1.1, [air(0.36, [[0, 900], [1, 1700]], 700, [[0, 0], [0.6, 1], [1, 0]]), 0, 0.7], [throat(0.5, { f0: 120, forms: [AH, OH], amp: [[0, 0], [0.2, 1], [1, 0]], breath: 0.94, drive: 0.8 }), 0.47, 1]),
        shiver: () => { const a = throat(1.5, { f0: 165, forms: [[400, 1500, 2600, 3500], OH], amp: [[0, 0], [0.3, 0.7], [0.42, 0], [0.55, 1], [1, 0]], breath: 0.95, drive: 0.7 }); for (let i = 0; i < a.length; i++) a[i] *= 0.6 + 0.4 * Math.sin(i / SR * PI2 * 9.5); return level(a); }, // trying not to be heard
        gasp: () => throat(0.55, { f0: [[0, 260], [1, 420]], forms: [OH, AH], amp: [[0, 0], [0.5, 1], [0.85, 0.8], [1, 0]], breath: 0.88, drive: 1 }),
        // --- footsteps ---
        stepConcrete: () => layer(0.3, [boom(0.11, 130, 60), 0, 0.7], [air(0.05, rand(700, 1300), 900, [[0, 1], [1, 0]]), 0, 0.6], [air(0.13, rand(2200, 3600), 2200, [[0, 0], [0.3, 1], [1, 0]]), 0.05, 0.22], [struck(0.05, [[rand(900, 1500), 0.008, 1]], 0.001, 0.4), 0, 0.3]),
        stepCarpet: () => layer(0.32, [boom(0.12, 100, 50), 0, 0.8], [lowpassed(air(0.14, 500, 500, [[0, 1], [1, 0]]), 700), 0, 0.6], [bubbles(0.26, 5, 200, 500), 0.05, 0.14]), // the carpet is damp
        stepMetal: () => { const f = rand(0.93, 1.07); return layer(0.9, [struck(0.85, [[182 * f, 0.16, 1], [417 * f, 0.13, 0.7], [693 * f, 0.1, 0.45], [1130 * f, 0.07, 0.3], [2210 * f, 0.04, 0.2]], 0.003, 0.4)], [boom(0.12, 110, 55), 0, 0.6]); },
        stepWater: () => layer(0.65, [air(0.5, [[0, 700], [0.2, 1900], [1, 500]], 1100, [[0, 0], [0.1, 1], [0.4, 0.35], [1, 0]]), 0, 0.7], [bubbles(0.6, 16), 0.03, 0.5], [boom(0.12, 120, 60), 0, 0.4]),
        claw: () => layer(0.25, [crackle(0.13, 4, 1500, 3600)]),
        // --- objects ---
        slamDoor: () => { const f = rand(0.85, 1.12); return layer(2.2, [struck(2.1, [[74 * f, 0.5, 1], [131 * f, 0.4, 0.9], [223 * f, 0.34, 0.6], [389 * f, 0.26, 0.4], [612 * f, 0.18, 0.3], [1490 * f, 0.07, 0.2]], 0.01, 0.8)], [boom(0.8, 110, 34), 0, 0.9], [crackle(0.5, 8, 700, 2600, 0.01), 0.06, 0.3]); },
        locker: () => layer(1.2, [creak(0.45, [[0, 55], [1, 190]], [620, 1180, 1950, 2900]), 0, 0.5], [struck(0.7, [[146, 0.12, 1], [311, 0.12, 0.8], [768, 0.08, 0.5], [1730, 0.05, 0.3]], 0.006, 0.7), 0.42, 0.9]),
        groan: () => layer(4.2, [creak(4, [[0, 12], [0.3, 38], [0.6, 20], [1, 9]], [96, 187, 342, 640, 1020], 30)], [throat(3.6, { f0: [[0, 52], [0.5, 71], [1, 45]], forms: [[210, 520, 900, 1600]], amp: [[0, 0], [0.4, 1], [1, 0]], rough: 0.4, roughHz: 17, drive: 1.4 }), 0.2, 0.5]), // a building remembering its weight
        creakDoor: () => creak(2.2, [[0, 14], [0.3, 60], [0.6, 34], [1, 120]], [520, 830, 1420, 2350], 60),
        drag: () => layer(0.55, [creak(0.5, [[0, 160], [1, 260]], [260, 540, 910], 220), 0, 0.8], [air(0.5, [[0, 500], [0.5, 900], [1, 420]], 500, [[0, 0], [0.3, 1], [1, 0]]), 0, 0.7]),
        bones: () => crackle(0.55, 11, 700, 2600, 0.007),
        crunch: () => layer(1.1, [crackle(0.5, 26, 400, 1900, 0.011), 0, 1], [boom(0.6, 95, 32), 0, 1], [bubbles(0.7, 26, 130, 420), 0.18, 0.4], [air(0.3, 700, 700, [[0, 1], [1, 0]]), 0, 0.5]),
        glass: () => { const a = track(1.6); for (let i = 0; i < 34; i++) { const f = rand(2200, 8800); mixIn(a, struck(0.3, [[f, rand(0.02, 0.09), 1], [f * 1.51, 0.03, 0.5]], 0.001, 0.4), Math.pow(Math.random(), 2.4) * 1.2, rand(0.2, 1)); } return layer(1.6, [a], [air(0.2, 4200, 3000, [[0, 1], [1, 0]]), 0, 0.8]); },
        snip: () => layer(0.5, [creak(0.12, [[0, 500], [1, 900]], [3900, 5400, 7600], 200), 0, 0.7], [struck(0.35, [[3650, 0.07, 1], [5480, 0.06, 0.8], [8150, 0.04, 0.5]], 0.0015, 0.8), 0.12, 1]),
        lampPop: () => layer(0.9, [struck(0.35, [[2700, 0.03, 0.7], [4900, 0.03, 0.5]], 0.004, 1), 0, 1], [buzz(0.35, 0.9), 0, 0.5], [struck(0.3, [[5200, 0.05, 1], [7100, 0.04, 0.7]], 0.001, 0.2), rand(0.2, 0.4), 0.2]),
        powerDown: () => { const a = track(1.9); let ph = 0; for (let i = 0; i < a.length; i++) { const t = i / a.length; ph += 150 * Math.pow(1 - t, 1.7) / SR + 0.00012; a[i] = Math.tanh(3 * Math.sin(PI2 * ph) + Math.sin(PI2 * ph * 3)) * (1 - t); } return layer(2, [lowpassed(a, [[0, 2600], [1, 120]])], [boom(0.8, 90, 32), 0, 0.8]); },
        valve: () => layer(3.1, [creak(3, [[0, 40], [0.5, 75], [1, 50]], [350, 720, 1240, 2080], 70), 0, 0.8], [air(3, [[0, 1800], [1, 3400]], 2400, [[0, 0.1], [0.7, 0.6], [1, 1]]), 0, 0.5]),
        steam: () => air(2.6, [[0, 4200], [1, 1800]], 3200, [[0, 0], [0.04, 1], [0.6, 0.6], [1, 0]]),
        paper: () => { const a = track(0.45); for (let i = 0; i < a.length; i++) a[i] = noise() * (Math.random() < 0.02 ? 1 : 0.15) * Math.sin(Math.PI * i / a.length); return level(filtered(a, 4200, 3500)); },
        drip: () => layer(0.5, [bubbles(0.4, 1, 900, 1700)], [struck(0.12, [[rand(1500, 2400), 0.02, 1]], 0.0006, 0.1), 0, 0.3]),
        squeak: () => { // short, harsh chirps and small claws. A clean gliding note sounds like a person whistling
            const a = track(0.6), n = 3 + Math.floor(rand(0, 3));
            for (let c = 0, at = 0.01; c < n; c++) {
                const secs = rand(0.028, 0.06), b = track(secs), top = rand(3900, 5600); let ph = 0, ph2 = 0, wob = 0;
                for (let i = 0; i < b.length; i++) {
                    const t = i / b.length; wob += (noise() - wob) * 0.05;
                    const f = top * (1 - 0.4 * t) * (1 + wob * 0.9); ph += f / SR; ph2 += f * 0.53 / SR;
                    b[i] = (Math.tanh(2.5 * Math.sin(PI2 * ph)) * 0.5 + Math.tanh(2 * Math.sin(PI2 * ph2)) * 0.4 + noise() * 0.5) * (0.55 + 0.45 * Math.sin(PI2 * 210 * i / SR)) * Math.min(1, t * 9) * Math.pow(1 - t, 1.3);
                }
                mixIn(a, b, at, rand(0.5, 1)); at += secs + rand(0.02, 0.07);
            }
            return layer(0.75, [level(filtered(a, 3900, 2600)), 0, 0.8], [crackle(0.7, 16, 1500, 4200, 0.0018), 0.02, 0.45]);
        },
        dig: () => layer(0.9, [crackle(0.8, 34, 240, 1100, 0.008), 0, 1], [air(0.7, 700, 600, [[0, 0], [0.3, 1], [1, 0]]), 0, 0.3]),
        pickup: () => layer(1.2, [struck(1.1, [[523, 0.35, 1], [1571, 0.2, 0.4], [2860, 0.1, 0.25]], 0.002, 0.2)], [struck(1, [[622, 0.35, 1], [1870, 0.18, 0.4]], 0.002, 0.1), 0.09, 0.8]),
        charge: () => layer(0.5, [struck(0.2, [[210, 0.02, 1], [1480, 0.02, 0.5]], 0.003, 0.6)], [buzz(0.3, 0.4), 0.1, 0.35]),
        swallow: () => layer(0.9, [bubbles(0.35, 7, 180, 420)], [throat(0.45, { f0: 110, forms: [AH, OH], amp: [[0, 0], [0.3, 1], [1, 0]], breath: 0.95 }), 0.42, 0.35]),
        can: () => struck(0.35, [[1130, 0.05, 1], [1790, 0.045, 0.8], [2960, 0.03, 0.6], [4480, 0.02, 0.4]], 0.0015, 0.5),
        coin: () => layer(0.9, [struck(0.8, [[2380, 0.16, 1], [3710, 0.12, 0.7], [5920, 0.07, 0.4]], 0.0008, 0.3)], [struck(0.6, [[2490, 0.12, 1], [3880, 0.1, 0.6]], 0.0008, 0.2), 0.09, 0.7], [struck(0.4, [[2300, 0.08, 1], [3600, 0.06, 0.5]], 0.0008, 0.2), 0.21, 0.4]),
        drawer: () => layer(0.9, [creak(0.45, [[0, 90], [1, 240]], [310, 720, 1450, 2300], 160), 0, 0.6], [struck(0.4, [[190, 0.07, 1], [430, 0.06, 0.7], [1210, 0.03, 0.4]], 0.005, 0.8), 0.42, 0.9]),
        vend: () => layer(1.9, [buzz(0.8, 0.35), 0, 0.5], [creak(0.8, 34, [240, 610, 1100], 120), 0.1, 0.45], [struck(0.7, [[118, 0.14, 1], [260, 0.1, 0.8], [840, 0.05, 0.5]], 0.006, 0.9), 1, 1], [struck(0.4, [[150, 0.08, 1], [520, 0.05, 0.6]], 0.004, 0.6), 1.22, 0.5]),
        // --- fear ---
        stab: () => { // strings, all of them wrong
            const a = track(2.4), n = 15;
            for (let v = 0; v < n; v++) { const f = v < 9 ? 830 * Math.pow(2, v / 24 + rand(-0.01, 0.01)) : 98 * Math.pow(2, (v - 9) * 0.5 + (v % 2) / 12), up = v < 9 ? rand(1.01, 1.12) : 1; let ph = Math.random(); for (let i = 0; i < a.length; i++) { const t = i / a.length; ph += f * (1 + (up - 1) * t) * (1 + 0.004 * Math.sin(i / SR * 38 + v)) / SR; if (ph > 1) ph -= 1; a[i] += (1 - 2 * ph) * Math.exp(-t * 3.4) * Math.min(1, i / 120); } }
            return layer(2.4, [level(a)], [boom(1.1, 130, 34), 0, 0.9], [air(0.12, 3500, 3000, [[0, 1], [1, 0]]), 0, 0.5]);
        },
        violins: () => { // a thin bowed cluster that creeps upwards, for things that stand and watch
            const a = track(3.6); for (let v = 0; v < 7; v++) { const f = 1180 * Math.pow(2, v / 24); let ph = Math.random(); for (let i = 0; i < a.length; i++) { const t = i / a.length; ph += f * (1 + 0.1 * t * t) * (1 + 0.006 * Math.sin(i / SR * (31 + v * 2))) / SR; if (ph > 1) ph -= 1; a[i] += (1 - 2 * ph) * Math.pow(t, 1.4) * (0.75 + 0.25 * Math.sin(i / SR * PI2 * 11 + v)); } } return level(filtered(level(a), 2600, 2600)); },
        riser: () => { const a = track(2.2); let p1 = 0; for (let i = 0; i < a.length; i++) { const t = i / a.length; p1 += 55 * Math.pow(2, t * 3.2) / SR; a[i] = (Math.sin(PI2 * p1) + 0.6 * Math.sin(PI2 * p1 * 1.414) + noise() * 0.5 * t) * t * t; } return level(a); },
        slamHit: () => layer(1.6, [boom(1.4, 170, 30), 0, 1], [air(0.35, [[0, 5200], [1, 900]], 4200, [[0, 1], [0.3, 0.6], [1, 0]]), 0, 0.8], [struck(1, [[63, 0.4, 1], [97, 0.3, 0.8], [211, 0.2, 0.5]], 0.02, 1), 0, 0.7]),
        ringing: () => { const a = track(3.4); for (let i = 0; i < a.length; i++) { const t = i / a.length; a[i] = (Math.sin(i / SR * PI2 * 5230) + 0.5 * Math.sin(i / SR * PI2 * 6110)) * Math.min(1, t * 12) * Math.pow(1 - t, 2); } return level(a); },
        earBreath: () => layer(1.7, [throat(0.7, { f0: 70, forms: [[600, 1300, 2500, 3600], AH], amp: [[0, 0], [0.6, 0.7], [1, 0]], breath: 0.93, drive: 0.9 }), 0, 0.6], [throat(0.95, { f0: [[0, 48], [1, 36]], forms: [AH, OH], amp: [[0, 0], [0.15, 1], [1, 0]], breath: 0.7, jitter: 0.2, sub: 0.6, drive: 1.2 }), 0.74, 1]),
        sob: () => { const a = track(3); for (let i = 0; i < 4; i++) mixIn(a, throat(0.5, { f0: [[0, 420 - i * 20], [0.3, 510], [1, 330]], forms: [OH, AH], amp: [[0, 0], [0.15, 1], [1, 0]], breath: 0.5, jitter: 0.04, drive: 0.8 }), i * 0.62 + rand(0, 0.15), 1 - i * 0.15); return level(a); },
        childLaugh: () => { const a = track(1.6); for (let i = 0; i < 6; i++) mixIn(a, throat(0.12, { f0: [[0, 560 - i * 12], [0.4, 650 - i * 16], [1, 470]], forms: [[850, 1650, 3200, 4300]], amp: [[0, 0], [0.25, 1], [1, 0]], breath: 0.3, drive: 0.8 }), i * 0.19, 1 - i * 0.09); return level(a); },
        phone: () => { const a = track(4.4); for (let i = 0; i < a.length; i++) { const t = i / SR, on = t % 2.2 < 1.1 ? 1 : 0; a[i] = (Math.sin(PI2 * 1180 * t) + Math.sin(PI2 * 1490 * t)) * (Math.sin(PI2 * 21 * t) > 0 ? 1 : 0.15) * on; } return level(filtered(a, 1500, 900)); },
        chime: () => { const a = track(3.4); [[0, 466], [0.55, 370], [1.1, 311]].forEach(([at, f]) => mixIn(a, struck(1.8, [[f, 0.6, 1], [f * 2.01, 0.3, 0.3]], 0.001, 0.05), at)); let w = 0; const b = track(3.4); for (let i = 0; i < b.length; i++) { w = i + Math.sin(i / SR * 5) * 90; b[i] = a[clamp(Math.floor(w), 0, a.length - 1)]; } return level(filtered(b, 1100, 1300)); },
        howl: () => throat(3.4, { f0: [[0, 210], [0.25, 430], [0.7, 405], [1, 190]], forms: [OH, [420, 780, 2300, 3200], OH], amp: [[0, 0], [0.25, 1], [0.7, 0.8], [1, 0]], breath: 0.15, jitter: 0.01, drive: 0.7 }),
        // --- under the ground ---
        overhead: () => { // something very heavy crosses the floor above
            const a = track(5.5); for (let i = 0; i < 5; i++) { const at = 0.3 + i * 0.85 + rand(-0.08, 0.08), g = Math.sin((i + 0.7) / 5.4 * Math.PI); mixIn(a, boom(0.7, 105, 38), at, g); mixIn(a, crackle(0.5, 5, 500, 1500, 0.004), at + 0.06, g * 0.1); }
            return layer(5.5, [lowpassed(a, 520)], [air(5.3, 95, 70, [[0, 0], [0.5, 1], [1, 0]]), 0, 0.35]);
        },
        knocks: () => { const a = track(2.6), f = rand(0.9, 1.1); for (const [at, g] of [[0, 1], [0.42, 0.8], [0.84, 0.9]]) mixIn(a, struck(1.3, [[163 * f, 0.22, 1], [371 * f, 0.18, 0.7], [655 * f, 0.12, 0.4], [1240 * f, 0.05, 0.2]], 0.004, 0.5), at, g); return level(a); }, // three times, on a pipe
        rubble: () => layer(1.8, [crackle(1.7, 22, 420, 1900, 0.004), 0, 0.8], [air(1.5, [[0, 1900], [1, 700]], 1300, [[0, 0], [0.08, 0.7], [1, 0]]), 0, 0.3], [boom(0.25, 120, 60), 0.02, 0.5]), // the ceiling lets go of a little of itself
        // --- the hospital and the roof ---
        flies: () => { // six of them, close to your ear and away again
            const a = track(4);
            for (let v = 0; v < 6; v++) { let ph = Math.random(), wob = 0, near = Math.random(); const base = rand(150, 235), drift = rand(0.5, 1.6), off = rand(0, 7); for (let i = 0; i < a.length; i++) { const t = i / SR; wob += (noise() - wob) * 0.0015; near = Math.pow(0.5 + 0.5 * Math.sin(t * drift * 2.3 + off), 3); ph += base * (1 + wob * 2.2 + near * 0.09) / SR; if (ph > 1) ph -= 1; a[i] += ((1 - 2 * ph) * 0.7 + Math.sin(PI2 * ph * 2) * 0.5) * (0.12 + near); } }
            for (let i = 0; i < a.length; i++) a[i] *= Math.min(1, i / (0.6 * SR), (a.length - i) / (0.9 * SR));
            return layer(4, [level(filtered(a.slice(), 420, 380)), 0, 1], [level(filtered(a, 1900, 1500)), 0, 0.5]);
        },
        stepGoo: () => layer(0.55, [bubbles(0.4, 22, 150, 620), 0, 0.9], [boom(0.12, 105, 50), 0, 0.6], [air(0.16, [[0, 420], [1, 1500]], 600, [[0, 0], [0.7, 1], [1, 0]]), 0.16, 0.6], [bubbles(0.2, 9, 500, 1500), 0.24, 0.5]), // it does not want to let go of your shoe
        bark: () => layer(0.55, [throat(0.27, { f0: [[0, 190], [0.18, 470], [0.6, 360], [1, 150]], forms: [GROWL, OPEN, OH], amp: [[0, 0], [0.04, 1], [0.55, 0.75], [1, 0]], rough: 0.85, roughHz: 61, sub: 0.7, breath: 0.25, jitter: 0.03, drive: 2.7 }), 0, 1], [throat(0.24, { f0: [[0, 95], [0.2, 180], [1, 70]], forms: [GROWL, AH], amp: [[0, 0], [0.06, 1], [1, 0]], rough: 0.7, roughHz: 37, sub: 0.6, breath: 0.2, drive: 2.4 }), 0.01, 0.6], [boom(0.2, 150, 60), 0, 0.35], [bubbles(0.3, 9, 300, 900), 0.2, 0.2]),
        meow: () => throat(0.95, { f0: [[0, 520], [0.25, 830], [0.6, 760], [1, 430]], forms: [[420, 2300, 3000, 3900], [900, 1700, 2900, 3800], [560, 1000, 2700, 3700]], amp: [[0, 0], [0.12, 0.7], [0.4, 1], [1, 0]], breath: 0.16, jitter: 0.015, drive: 0.7 }),
        purr: () => { const a = air(2.4, [[0, 240], [0.5, 330], [1, 240]], 260, [[0, 0], [0.12, 1], [0.48, 0.8], [0.54, 0.35], [0.62, 0.9], [0.9, 0.7], [1, 0]]); for (let i = 0; i < a.length; i++) a[i] *= Math.pow(0.5 + 0.5 * Math.sin(i / SR * PI2 * 25), 3); return level(lowpassed(a, 700), 0.8); },
        yowl: () => layer(0.95, [throat(0.8, { f0: [[0, 480], [0.12, 1120], [0.5, 1380], [0.75, 940], [1, 380]], forms: [EE, OPEN, EE], amp: [[0, 0], [0.04, 1], [0.7, 0.85], [1, 0]], rough: 1, roughHz: 71, sub: 0.6, breath: 0.35, jitter: 0.06, drive: 2.7 }), 0, 1], [throat(0.7, { f0: [[0, 90], [0.3, 170], [1, 70]], forms: [GROWL, AH], amp: [[0, 0], [0.08, 1], [1, 0]], rough: 0.8, roughHz: 34, sub: 0.6, breath: 0.2, drive: 2.3 }), 0.02, 0.5], [air(0.5, [[0, 5200], [1, 3600]], 2600, [[0, 0], [0.1, 1], [1, 0]]), 0.35, 0.4]),
        whimper: () => throat(1.05, { f0: [[0, 640], [0.22, 980], [0.45, 760], [0.6, 900], [1, 560]], forms: [[480, 1500, 2700, 3600], OH], amp: [[0, 0], [0.15, 0.8], [0.42, 0.12], [0.58, 1], [1, 0]], breath: 0.32, jitter: 0.02, drive: 0.6 }),
        snarl: () => layer(1.9, [throat(1.7, { f0: [[0, 52], [0.6, 78], [1, 105]], forms: [GROWL, AH, GROWL], amp: [[0, 0], [0.25, 0.8], [0.9, 1], [1, 0]], rough: 0.95, roughHz: 31, sub: 0.7, breath: 0.35, jitter: 0.08, drive: 2.5 }), 0, 1], [bubbles(1.5, 18, 250, 800), 0.2, 0.3]),
        blood: () => { const a = track(0.95); for (let i = 0; i < a.length; i++) { const t = i / a.length; a[i] = (Math.random() * 2 - 1) * (Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.9)), 2) + 0.45 * Math.pow(Math.sin(Math.PI * clamp(t * 1.8 - 0.75, 0, 1)), 2)); } return level(lowpassed(lowpassed(a, [[0, 170], [0.25, 620], [0.6, 300], [1, 140]]), [[0, 260], [0.25, 800], [1, 220]]), 0.8); }, // heard from the inside
        gnaw: () => layer(1.5, [crackle(1.3, 20, 900, 3200, 0.003), 0, 0.7], [bubbles(1.3, 24, 200, 700), 0.05, 0.6]),
        trolley: () => { const a = track(3.6); for (let i = 0; i < 6; i++) mixIn(a, creak(0.34, [[0, 190], [0.5, 330], [1, 210]], [1240, 2130, 3300], 240), 0.1 + i * 0.55, 0.5 + 0.5 * Math.sin((i + 1) / 7 * Math.PI)); return layer(3.6, [a, 0, 0.6], [crackle(3.4, 40, 300, 1100, 0.004), 0, 0.35]); }, // one bad wheel, a long way off
        monitor: () => { const a = track(5); for (let i = 0; i < a.length; i++) { const t = i / SR, on = t < 2.6 ? (t % 0.65 < 0.11 ? 1 : 0) : Math.min(1, (5 - t) * 2); a[i] = Math.sin(PI2 * 940 * t) * on; } return level(lowpassed(a, 2400)); }, // and then it does not stop
        thunder: () => { const a = track(6); let y = 0; for (let i = 0; i < a.length; i++) { const t = i / SR; y += (noise() - y) * 0.03; a[i] = y * (Math.exp(-t * 0.75) * (0.6 + 0.4 * Math.sin(t * 7 + Math.sin(t * 3) * 2)) + 0.9 * Math.exp(-Math.pow((t - 1.1) * 2.2, 2))); } return layer(6, [level(a), 0, 1], [boom(1.6, 78, 26), 0.02, 0.8], [air(0.5, [[0, 3200], [1, 500]], 2600, [[0, 1], [0.3, 0.5], [1, 0]]), 0, 0.3]); },
        halyard: () => { const a = track(2.6); for (let i = 0; i < 5; i++) mixIn(a, struck(0.9, [[1180, 0.12, 1], [2470, 0.09, 0.6], [4020, 0.05, 0.3]], 0.0015, 0.3), rand(0, 1.6), rand(0.3, 1)); return level(a); }, // a wire beating on a mast
        gust: () => air(4.5, [[0, 260], [0.4, 640], [0.6, 480], [1, 240]], 190, [[0, 0], [0.4, 1], [1, 0]]),
        drum: () => layer(0.9, [boom(0.75, 125, 44)], [struck(0.4, [[88, 0.16, 1], [143, 0.1, 0.6]], 0.008, 0.7), 0, 0.6]),
        // --- the orchestra. Pitches: choir 220, cello 110, piano 110, brass 55, box 440 ---
        choir: () => { // people holding a note too long, none of them quite agreeing on it
            const parts = [1, 1.006, 0.993, 1.0595, 0.5].map((k, v) => {
                const f0 = []; for (let i = 0; i <= 90; i++) f0.push([i / 90, 220 * k * (1 + 0.011 * Math.sin(i / 90 * 6.5 * PI2 * (4.6 + v * 0.3) + v))]);
                return [throat(6.5, { f0, forms: v % 2 ? [[330, 720, 2400, 3200], [600, 1000, 2500, 3300], [330, 720, 2400, 3200]] : [[380, 800, 2500, 3300], [420, 860, 2500, 3300]], amp: [[0, 0], [0.45, 1], [0.6, 0.95], [1, 0]], breath: 0.16, jitter: 0.004, drive: 0.35, bw: 70 }), 0, v === 3 ? 0.55 : 0.8];
            });
            return layer(6.5, ...parts);
        },
        cello: () => { const f0 = []; for (let i = 0; i <= 80; i++) f0.push([i / 80, 110 * (1 + Math.min(1, i / 25) * 0.007 * Math.sin(i / 80 * 4.5 * PI2 * 5.1))]); return throat(4.5, { f0, forms: [[230, 480, 980, 2100]], amp: [[0, 0], [0.12, 0.7], [0.45, 1], [1, 0]], breath: 0.07, jitter: 0.008, drive: 0.6, bw: 60 }); },
        spiccato: () => throat(0.34, { f0: 110, forms: [[240, 520, 1100, 2600]], amp: [[0, 0], [0.04, 1], [0.35, 0.5], [1, 0]], breath: 0.16, jitter: 0.01, drive: 1.1, bw: 80 }), // short bow, dug in hard
        piano: () => { const m = []; for (let n = 1; n < 13; n++) for (const d of [0.9985, 1.0022]) m.push([110 * n * Math.sqrt(1 + 0.0007 * n * n) * d, 2.4 / (1 + n * 0.32), 1 / Math.pow(n, 1.15)]); return layer(6, [struck(6, m, 0.006, 0.25)]); }, // out of tune, in an empty room
        pianoBack: () => { const a = reversed(BANK.piano().subarray(0, Math.floor(2.6 * SR))); for (let i = 0; i < a.length; i++) a[i] *= Math.pow(i / a.length, 1.6); return level(a); },
        box: () => struck(2.6, [[440, 0.8, 1], [443, 0.7, 0.5], [2756, 0.22, 0.35], [5390, 0.09, 0.2]], 0.0015, 0.25),
        brass: () => { const f0 = [[0, 53], [0.08, 55], [0.7, 55], [1, 51]]; return layer(3.6, [throat(3.5, { f0, forms: [[180, 420, 800, 1600], [420, 950, 2100, 3200], [180, 380, 700, 1500]], amp: [[0, 0], [0.05, 1], [0.45, 0.8], [1, 0]], rough: 0.35, roughHz: 27, breath: 0.05, drive: 2.6 })], [throat(3.5, { f0: f0.map(([t, f]) => [t, f * 1.0595]), forms: [[180, 420, 800, 1600], [380, 900, 2000, 3000], [180, 380, 700, 1500]], amp: [[0, 0], [0.06, 1], [1, 0]], breath: 0.05, drive: 2 }), 0, 0.6], [boom(1.6, 90, 30), 0, 0.8]); },
        rising: () => { // seems to climb for ever and never arrives
            const secs = 12.5, a = track(secs), n = 7;
            for (let v = 0; v < n; v++) for (const d of [1, 1.0595]) { let ph = Math.random(), f = 0, g = 0; for (let i = 0; i < a.length; i++) { if (i % 64 === 0) { const x = v + i / SR / 12; f = 48 * d * Math.pow(2, x); g = Math.exp(-Math.pow((x - 3.3) / 1.35, 2)); } ph += f / SR; if (ph > 1) ph -= 1; a[i] += (Math.sin(PI2 * ph) + 0.35 * Math.sin(PI2 * 2 * ph)) * g; } }
            for (let i = 0; i < a.length; i++) a[i] *= 0.8 + 0.2 * Math.sin(i / SR * PI2 * 8); // trembling bows
            return loopable(level(a), 0.5);
        },
        tick: () => layer(0.16, [struck(0.14, [[1240, 0.012, 1], [2350, 0.008, 0.6], [310, 0.02, 0.6]], 0.002, 0.7)]),
        pour: () => layer(2.6, [bubbles(2.3, 170, 500, 1900), 0.05, 0.75], [air(2.5, [[0, 1500], [0.5, 2100], [1, 1400]], 1300, [[0, 0], [0.1, 0.8], [0.6, 1], [0.9, 0.7], [1, 0]]), 0, 0.4], [bubbles(2.3, 26, 180, 420), 0.1, 0.5]), // a thin stream, falling into its own puddle
        boyScream: () => layer(1.9, [throat(1.7, { f0: [[0, 520], [0.1, 1150], [0.6, 1420], [1, 700]], forms: [[850, 1650, 3200, 4300], OPEN, EE], amp: [[0, 0], [0.04, 1], [0.8, 0.8], [1, 0]], rough: 0.75, roughHz: 66, breath: 0.25, jitter: 0.03, drive: 2.1 }), 0, 1], [throat(1.6, { f0: [[0, 62], [1, 44]], forms: [GROWL, OH], amp: [[0, 0], [0.1, 1], [1, 0]], rough: 0.7, sub: 0.7, breath: 0.2, drive: 2 }), 0.05, 0.5]),
        gunshot: () => { const n = air(0.5, [[0, 2600], [0.2, 900], [1, 300]], 2200, [[0, 1], [0.05, 0.7], [0.25, 0.18], [1, 0]]); return layer(1, [n, 0, 1], [boom(0.42, 190, 36), 0, 1], [struck(0.12, [[3100, 0.01, 1], [1400, 0.02, 0.7]], 0.001, 0.9), 0, 0.7], [air(0.9, 420, 380, [[0, 0], [0.06, 0.6], [1, 0]]), 0.03, 0.35]); },
        gunLoad: () => layer(0.5, [struck(0.12, [[1800, 0.02, 1], [3300, 0.012, 0.6]], 0.001, 0.7), 0, 0.8], [struck(0.16, [[950, 0.03, 1], [2400, 0.016, 0.7]], 0.001, 0.7), 0.2, 1]),
        casing: () => { const a = track(1); [0, 0.21, 0.35, 0.44, 0.5].forEach((t, i) => mixIn(a, struck(0.3, [[4200, 0.07, 1], [6900, 0.04, 0.6], [2750, 0.05, 0.4]], 0.0008, 0.2), t, 1 / (1 + i * 0.7), 1 + i * 0.03)); return level(a); }, // small brass, on concrete
        clang: () => struck(2.6, [[212, 0.9, 0.8], [447, 0.8, 1], [803, 0.55, 0.8], [1290, 0.4, 0.6], [2110, 0.2, 0.4]], 0.002, 0.5),
        // --- spoken ---
        childBang: () => speak('bAAn', { whisper: 0.12, slow: 1.5, f0: [[0, 420], [0.3, 520], [1, 330]] }), youDropped: () => speak('yu_drapt_SIs', { slow: 1.45 }),
        five: () => speak('faIv', { slow: 1.7 }), four: () => speak('foR', { slow: 1.8 }), three: () => speak('trii', { slow: 1.7 }), two: () => speak('tuu', { slow: 1.7 }), one: () => speak('wUn', { slow: 2 }),
        behindYou: () => speak('bIhaInd_yu', { slow: 1.25 }), iSeeYou: () => speak('aI_si_yu', { slow: 1.5 }), dontRun: () => speak('dont_rUUn', { slow: 1.2 }), turnAround: () => speak('tRn_Uraund', { slow: 1.15 }), letMeIn: () => speak('lEt_mi_In', { slow: 1.35 }), comeHere: () => speak('kUm_hiR', { slow: 1.4 }),
        bloodyMary: () => speak('blUdi_mERi__blUdi_mERi', { slow: 1.1 }),
        amIPretty: () => speak('Am_aI_prIIti', { whisper: 0.22, slow: 1.3, f0: [[0, 205], [0.6, 235], [0.85, 330], [1, 300]], rough: 0.15 }),
        evenLikeThis: () => speak('ivEn_laIk_SIs', { whisper: 0.12, slow: 1.35, f0: [[0, 180], [0.7, 260], [1, 420]], rough: 0.7 })
    };
    SOUNDS.f = [[320, 1300, 2400], 0, [5400, 0.35]]; SOUNDS.v = [[300, 1300, 2400], 0.4, [5000, 0.15]];
    function buzz(secs, g) { const a = track(secs); for (let i = 0; i < a.length; i++) { const t = i / SR; a[i] = Math.sign(Math.sin(PI2 * 100 * t)) * (Math.random() < 0.5 ? 1 : 0.2) * (1 - i / a.length) * g; } return a; }
    for (const k in SCREAMS) { BANK['scream_' + k] = SCREAMS[k]; BANK['idle_' + k] = () => loopable(IDLES[k] ? IDLES[k]() : IDLES.stalker(), 0.4); }
    BANK.babble = () => { const a = track(8), lines = ['bIhaInd_yu', 'aI_si_yu', 'dont_rUUn', 'lEt_mi_In', 'kUm_hiR', 'tRn_Uraund'].map(t => speak(t, { slow: 1.2 })); for (let i = 0; i < 22; i++) mixIn(a, pick(lines), rand(0, 6.6), rand(0.25, 1), rand(0.75, 1.3)); return loopable(level(a), 0.8); };

    // The shape of each place: length of the echo, how dull it is, and how it bounces
    const ROOMS = {
        bunker: { secs: 3.4, dull: 2100, slaps: [0.019, 0.037, 0.061], flutter: 0.083, ring: [58, 87, 131], wet: 0.8 }, concrete: { secs: 2.6, dull: 2600, slaps: [0.09, 0.17, 0.29], wet: 0.5 }, carpet: { secs: 0.7, dull: 1300, slaps: [0.012, 0.021], wet: 0.4 },
        metal: { secs: 3.6, dull: 3400, slaps: [0.021, 0.034, 0.055, 0.089], wet: 0.75, ring: [173, 291, 466] }, water: { secs: 4.8, dull: 5200, slaps: [0.03, 0.06, 0.11], wet: 0.8 },
        shop: { secs: 3, dull: 3000, slaps: [0.05, 0.12], wet: 0.5 }, ward: { secs: 2.4, dull: 3800, slaps: [0.018, 0.036, 0.054], wet: 0.6 }, open: { secs: 1.5, dull: 1300, slaps: [0.21, 0.37], wet: 0.35 }
    };
    function roomEcho(r, ears = 2) {
        return Array.from({ length: ears }, () => {
            const a = track(r.secs); let y = 0;
            for (let i = 0; i < a.length; i++) { const t = i / a.length, k = 1 - Math.exp(-PI2 * r.dull * (1 - t * 0.85) / SR); y += k * (noise() - y); a[i] = y * Math.exp(-6.5 * t) * Math.min(1, i / (0.012 * SR)); }
            for (const s of r.slaps) { const at = Math.floor(s * rand(0.93, 1.07) * SR); for (let i = 0; i < 260 && at + i < a.length; i++) a[at + i] += noise() * 0.8 * Math.exp(-i / 60); }
            for (const f of r.ring || []) for (let i = 0; i < a.length; i++) a[i] += Math.sin(i / SR * PI2 * f) * (r.hum || 0.035) * Math.exp(-4 * i / a.length);
            if (r.flutter) for (let n = 1; n < 9; n++) { const at = Math.floor(n * r.flutter * rand(0.985, 1.015) * SR), g = 0.75 * Math.pow(0.68, n); for (let i = 0; i < 700 && at + i < a.length; i++) a[at + i] += noise() * g * Math.exp(-i / 160); } // clap in a bare concrete hall: it answers, and answers
        let e = 0; for (const v of a) e += v * v; const g = 1 / Math.sqrt(e); // every room equally loud
            for (let i = 0; i < a.length; i++) a[i] *= g;
            return a;
        });
    }
    // Wind, vents or water, moving between the ears
    function windBed() {
        const len = 6;
        return [0, 1].map(c => { const d = track(len + 0.5); for (let i = 0; i < d.length; i++) d[i] = noise() * (0.55 + 0.45 * Math.sin(i / SR * PI2 / 6.5 * (c ? 2 : 1) + c * 2)); return loopable(d, 0.5).slice(0, len * SR); });
    }
    return {
        names: Object.keys(BANK),
        build(name, small) { // a list of channels
            if (name === 'wind') return windBed();
            if (name.startsWith('room_')) { const r = ROOMS[name.slice(5)]; return roomEcho(r); }
            const d = BANK[name]();
            if (!/^idle_|babble|rising/.test(name)) for (let k = 0; k < 400; k++) d[d.length - 1 - k] *= k / 400; // no click at the end
            return [d];
        }
    };
}
const SOUND_NAMES = synth(8000).names;
const PI2 = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t, noise = () => Math.random() * 2 - 1; // synth() has its own
const VARIANTS = { stepConcrete: 5, stepCarpet: 5, stepMetal: 5, stepWater: 5, claw: 3, slamDoor: 3, bones: 4, drag: 4, drip: 4, stepGoo: 4, gnaw: 2, halyard: 2, knocks: 2, rubble: 2, squeak: 3, dig: 2, can: 3, lampPop: 2, crunch: 2, stab: 2, spiccato: 3, tick: 3 };
const ROOM_SEND = { bunker: 1.9 }; // how much more of every sound goes into the echo here
const ROOM_WET = { bunker: 0.8, concrete: 0.5, carpet: 0.4, metal: 0.75, water: 0.8, shop: 0.5, ward: 0.6, open: 0.35 };

// A phone has no real echo, that is far too heavy and crackles. It gets two repeats of every sound that answer each other: seconds, seconds
const ROOM_TAPS = { bunker: [0.061, 0.144], concrete: [0.09, 0.29], carpet: [0.017, 0.031], metal: [0.055, 0.127], water: [0.11, 0.23], shop: [0.067, 0.12], ward: [0.047, 0.083], open: [0.21, 0.37] };

// ---------- The workshop: builds sounds in the background, the most wanted first ----------
class Workshop {
    constructor(count) {
        this.jobs = []; this.idle = []; this.running = new Map(); this.slow = null;
        const code = `const rand = ${rand}, pick = ${pick}, clamp = ${clamp}; const synth = ${synth}; const made = {};
            onmessage = e => { const { name, rate, small } = e.data, all = (made[rate] = made[rate] || synth(rate)).build(name, small); postMessage(all, all.map(a => a.buffer)); };`;
        try {
            const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
            for (let i = 0; i < count; i++) {
                const w = new Worker(url);
                w.onmessage = e => { const job = this.running.get(w); this.running.delete(w); this.idle.push(w); job.done(e.data); this.next(); };
                w.onerror = e => { e.preventDefault(); const job = this.running.get(w); this.running.delete(w); this.idle = this.idle.filter(x => x !== w); w.terminate(); if (job) this.jobs.unshift(job); this.next(); };
                this.idle.push(w);
            }
        } catch { /* no workers here: next() does the work itself */ }
    }
    add(job) { // a lower number is more urgent
        const at = this.jobs.findIndex(j => j.rank > job.rank);
        at < 0 ? this.jobs.push(job) : this.jobs.splice(at, 0, job);
        this.next();
    }
    hurry(key, rank) { const i = this.jobs.findIndex(j => j.key === key); if (i >= 0 && this.jobs[i].rank > rank) { const [job] = this.jobs.splice(i, 1); job.rank = rank; this.add(job); } }
    next() {
        while (this.idle.length && this.jobs.length) { const w = this.idle.pop(), job = this.jobs.shift(); this.running.set(w, job); w.postMessage({ name: job.name, rate: job.rate, small: job.small }); }
        if (this.idle.length || this.running.size || !this.jobs.length || this.slow) return;
        this.slow = setTimeout(() => { this.slow = null; const job = this.jobs.shift(); try { if (job) job.done(synth(job.rate).build(job.name, job.small)); } finally { this.next(); } }, 30); // one at a time, with room to breathe
    }
}

class AudioEngine {
    constructor() { this.ctx = null; this.musicOn = this.wasOn = store.get('music', '1') !== '0'; this.chased = false; this.volume = clamp(parseFloat(store.get('volume', '0.8')) || 0, 0, 1); this.bank = {}; this.asked = {}; this.waiting = {}; this.voices = new Map(); this.nextOne = 6; this.breathIn = 0;
        this.small = matchMedia('(pointer: coarse)').matches; // a phone: lighter work, and fewer things at once
        this.rate = this.small ? 32000 : 44100; this.most = this.small ? 18 : 36; this.live = new Set(); this.fine = 0; this.afterlife = []; this.wokenAt = -1e9;
        this.shop = new Workshop(Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)));
        // What the title screen needs is made while the player reads it
        for (const [i, n] of ['charge', 'powerDown', ...(this.small ? [] : ['room_ward']), 'wind', 'stepConcrete', 'claw', 'lampPop', 'earBreath', 'babble', 'violins', 'slamDoor', 'groan', 'drip', 'bones'].entries()) this.ask(n, i / 100);
        // Phones stop the sound for a call, another app or a locked screen, and only a touch may start it again
        for (const type of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(type, () => this.wake(), { capture: true, passive: true });
        document.addEventListener('visibilitychange', () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend?.()?.catch?.(() => {}); else this.wake(); });
    }
    wake() {
        if (!this.ctx || this.offline || this.ctx.state === 'running' || document.hidden) return; // iPhones also have a state called 'interrupted'
        this.wokenAt = performance.now();
        this.ctx.resume?.()?.catch?.(() => {});
    }
    asleep() { return !this.offline && this.ctx.state !== 'running' && performance.now() - this.wokenAt > 1500; }

    // Must be called from a click, or browsers keep the sound blocked
    init(ctx = null) {
        if (!this.ctx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!ctx && !Ctx) return;
            this.offline = Boolean(ctx);
            try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iPhones */ } // or the silent switch mutes the game
            ctx = this.ctx = ctx || new Ctx({ latencyHint: this.small ? 0.1 : 'interactive' }); // a tenth of a second in hand rides out a slow moment on a phone without crackling. 'balanced' can be as little as a hundredth
            this.wokenAt = performance.now();
            // everything -> ears (goes dull after a shock) -> press (holds a crowd of sounds together) -> limiter -> soft ceiling -> volume
            this.master = this.gain(1);
            this.ears = this.filter('lowpass', 20000, 0.5);
            const limit = ctx.createDynamicsCompressor();
            const press = ctx.createDynamicsCompressor(), room = this.gain(0.7);
            press.threshold.value = -21; press.knee.value = 18; press.ratio.value = 3; press.attack.value = 0.006; press.release.value = 0.25;
            limit.threshold.value = -6; limit.knee.value = 4; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.15;
            const ceiling = ctx.createWaveShaper(), bend = new Float32Array(4097), shape = new Float32Array(2049);
            // Nothing ever gets past 0.95, to protect ears. Up to 0.6 it changes nothing at all, or high notes turn scratchy. It covers -2 to 2
            for (let i = 0; i < 4097; i++) { const x = i / 1024 - 2, a = Math.abs(x); bend[i] = a < 0.6 ? x : Math.sign(x) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)); }
            for (let i = 0; i < 2049; i++) shape[i] = Math.tanh((i / 1024 - 1) * 1.6) * 0.9; // for the siren, which should be dirty
            ceiling.curve = bend; ceiling.oversample = '2x';
            const half = this.gain(0.5, ceiling);
            this.out = this.gain(this.volume); this.mute = this.gain(1);
            this.master.connect(this.ears); this.ears.connect(room); room.connect(press); press.connect(limit); const even = this.gain(0.66); // what leaves the limiter has to stay under the 0.6 where the ceiling starts to bend, or a chase turns scratchy
             limit.connect(even); even.connect(half); this.duck = this.gain(1, this.mute); ceiling.connect(this.duck); this.dry = this.gain(1, half); // skips the muffling, never the ceiling
            this.mute.connect(this.out); 
            if (this.small) { const low = this.filter('highpass', 65, 0.7); this.out.connect(low); low.connect(ctx.destination); } // a phone speaker cannot play the deepest notes, it only rattles
            else this.out.connect(ctx.destination);
            this.under = this.gain(1); this.under.connect(this.master); // ambience, music and breathing: this is what falls silent before a scare
            this.echo = this.gain(0.5); this.back = this.gain(1, this.master);
            if (this.small) this.wet = this.repeats(); else { this.wet = ctx.createConvolver(); this.wet.connect(this.back); }
            this.echo.connect(this.wet);
            this.underEcho = this.gain(1, this.echo); // the echo of the quiet things, so it can fall silent with them

            this.chaseGain = this.gain(0, this.under);
            const cf = this.filter('lowpass', 900); cf.connect(this.chaseGain);
            [55, 58.27, 82.4, 87.3, 116.5].forEach(f => this.osc('sawtooth', f).connect(cf));
            const pulse = this.osc('sine', 5.2), pd = this.gain(0.35), trem = this.gain(0.65); pulse.connect(pd); pd.connect(trem.gain); cf.disconnect(); cf.connect(trem); this.chaseGain.feed = trem;

            // An old hand-cranked siren: slow to rise, slow to fall
            this.sirenGain = this.gain(0, this.under);
            const horn = this.filter('bandpass', 760, 0.8), edge = ctx.createWaveShaper(); edge.curve = shape.map(v => Math.tanh(v * 5));
            const sweep = this.osc('sine', 0.11);
            for (const f of [330, 334.5, 247]) { const o = this.osc('sawtooth', f), amt = this.gain(f * 0.42); sweep.connect(amt); amt.connect(o.frequency); o.connect(edge); }
            edge.connect(horn); this.sirenGain.feed = horn; this.sirenGain.connect(this.underEcho);

            // Voices that get louder as your mind goes
            this.madGain = this.gain(0, this.under); this.madPan = ctx.createStereoPanner ? ctx.createStereoPanner() : this.gain(1); this.madGain.feed = this.madPan;
        }
        this.wake();
    }
    repeats() {
        const soft = this.filter('lowpass', 2200, 0.4), [a, b] = this.taps = [0, 1].map(() => this.ctx.createDelay(0.5)), round = this.gain(0.32, a);
        soft.channelCount = 1; soft.channelCountMode = 'explicit';
        soft.connect(a); a.connect(b); b.connect(round); a.connect(this.gain(0.5, this.back)); b.connect(this.gain(0.34, this.back));
        return soft;
    }
    gain(v, to = null) { const g = this.ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
    osc(type, f) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; }
    filter(type, f, q = 1) { const n = this.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
    // The siren, the chase and the voices run for ever. While they are silent they are unplugged, so they cost nothing
    plug(g, v) {
        if (!g.feed) return;
        clearTimeout(g.unplug); g.unplug = 0;
        if (v > 0) { if (!g.fed) { g.fed = true; g.feed.connect(g); } }
        else if (g.fed) g.unplug = setTimeout(() => { g.fed = false; g.feed.disconnect(g); }, 5000); // after it has died away
    }
    fade(g, v, t = 0.4) { if (this.ctx && g) { this.plug(g, v); g.toGain = v; g.gain.setTargetAtTime(v, this.ctx.currentTime, t); } }
    // For things set on every frame: speaks up only when the value has really moved. Sixty orders a second pile up, and Safari slows down under them
    glide(node, param, v, t) {
        const key = param === 'gain' ? 'toGain' : 'to_' + param, was = node[key];
        if (was !== undefined && Math.abs(v - was) <= Math.abs(was) * 0.03 && (v !== 0 || was === 0)) return;
        if (param === 'gain') this.plug(node, v);
        node[key] = v; node[param].setTargetAtTime(v, this.ctx.currentTime, t);
    }
    setVolume(v) { this.volume = v; store.set('volume', v); if (this.ctx) this.fade(this.out, v, 0.03); }

    // Asks the workshop for the next version of a sound. rank: 0 is needed now, 9 can wait
    ask(name, rank = 5) {
        const n = this.asked[name] = (this.asked[name] || 0) + 1, room = name.startsWith('room_');
        this.shop.add({ key: name, name, rank, small: this.small, rate: room && this.ctx ? this.ctx.sampleRate : room ? 48000 : this.rate, done: all => { (this.bank[name] = this.bank[name] || []).push(all); const w = this.waiting[name]; delete this.waiting[name]; w?.forEach(fn => fn()); } });
        return n;
    }
    // The room is already in the recording.
    usePack(sounds) {
        if (!this.ctx) return;
        this.room = null;
        this.pack = sounds;
        if (sounds) {
            this.echo.disconnect(this.wet); this.back.disconnect();
        } else {
            this.echo.connect(this.wet); this.back.connect(this.master);
            for (const voice of this.live) voice.release?.();
        }
    }
    covered(n) { return this.small && n.startsWith('room_') || this.pack && (this.pack[n] || n === 'wind' || n.startsWith('room_')); }
    prepare(names, rank = 5) { for (const n of names) { if (this.covered(n)) continue; this.shop.hurry(n, rank); while ((this.asked[n] || 0) < (VARIANTS[n] || 1)) this.ask(n, rank + Math.min(1, this.asked[n] || 0) * 3); } } // one of each first, then the variations
    ready(names) { return names.every(n => this.covered(n) || this.bank[n]); }
    // A finished sound, or null if it is still being made. Never makes the game wait
    get(name, far = false) {
        const baked = (far && this.pack?.[name + '-far']) || this.pack?.[name];
        if (baked) return pick(baked);
        const list = this.bank[name];
        if (!list) { if (!this.asked[name]) this.ask(name, 0); else this.shop.hurry(name, 0); return null; }
        if ((this.asked[name] || 0) < (VARIANTS[name] || 1)) this.ask(name, 6);
        const i = Math.floor(Math.random() * list.length);
        if (Array.isArray(list[i])) { const all = list[i], b = this.ctx.createBuffer(all.length, all[0].length, this.rate); all.forEach((c, k) => b.getChannelData(k).set(c)); list[i] = b; }
        return list[i];
    }
    whenReady(name, fn) { if (this.pack?.[name] || this.bank[name]) fn(); else { this.get(name); (this.waiting[name] = this.waiting[name] || []).push(fn); } }
    // Always answers with { s, g }, also when nothing will be heard, so nobody has to check.
    // A sound that is not ready starts late if it is only a little late, and a loop always starts
    play(name, { out = null, vol = 1, rate = 1, delay = 0, wet = 0.35, loop = false } = {}) {
        if (!this.ctx) return null;
        const s = this.ctx.createBufferSource(), g = this.gain(vol), now = this.ctx.currentTime, at = now + delay, me = { at, name }, spot = out?.spot, music = Boolean(out) && out === this.box;
        if (spot) spot.uses++;
        const leave = () => { if (spot && !--spot.uses) setTimeout(() => { if (!spot.uses) spot.free(); }, 400); }; // the last sound from a place takes the place with it
        s.playbackRate.value = rate; s.loop = loop;
        const stop = s.stop.bind(s);
        let state = 'waiting', until = Infinity;
        s.stop = (t = 0) => { until = Math.min(until, t || this.ctx.currentTime); if (state === 'playing') stop(t); };
        if (!loop) {
            if (this.asleep()) { leave(); return { s, g }; } // or everything missed while asleep would come out at once
            let busy = 0, same = 0; for (const v of this.live) if (v.at <= at && v.at > at - 8) { busy++; if (v.name === name && v.at > at - 0.9) same++; }
            if (busy >= this.most * (vol >= 0.6 ? 1.5 : 1) || (!music && same >= 4)) { leave(); return { s, g }; } // too much already: the loud things that matter go first, and five of the same are only noise
        }
        const begin = () => {
            const t = this.ctx.currentTime;
            if (until <= t || (!loop && t > at + 0.35)) { leave(); return; }
            s.buffer = this.get(name, spot?.far || out?.far);
            if (this.pack?.[name]) {
                me.release = () => {
                    const now = this.ctx.currentTime;
                    g.gain.cancelScheduledValues(now);
                    g.gain.setTargetAtTime(0, now, 0.018);
                    s.stop(now + 0.18);
                };
                if (loop) { g.gain.value = 0; g.gain.setTargetAtTime(vol, Math.max(at, t), 0.012); }
            }
            s.connect(g); g.connect(out || this.master);
            let w = null;
            if (!this.pack && !out && wet) { w = this.gain(Math.min(0.9, wet * (ROOM_SEND[this.room] || 1))); g.connect(w); w.connect(this.echo); }
            state = 'playing'; this.live.add(me);
            s.addEventListener('ended', () => { this.live.delete(me); g.disconnect(); w?.disconnect(); leave(); });
            s.start(Math.max(at, t));
            if (until < Infinity) stop(until);
        };
        this.whenReady(name, begin);
        return { s, g };
    }
    panner(x, y, z, to = this.master, fine = true) {
        const p = this.ctx.createPanner();
        p.panningModel = this.small || !fine ? 'equalpower' : 'HRTF'; // HRTF is lovely, and far too heavy for a phone
        p.refDistance = 2.6; p.rolloffFactor = 1.35;
        this.place(p, x, y, z); p.connect(to);
        return p;
    }
    place(p, x, y, z) { if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); }
    listen(x, y, z, yaw) {
        if (!this.ctx) return;
        const l = this.ctx.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        this.place(l, x, y, z);
        if (l.forwardX) { l.forwardX.value = fx; l.forwardY.value = 0; l.forwardZ.value = fz; } else l.setOrientation(fx, 0, fz, 0, 1, 0);
    }
    // A place in the world to play a sound from. Walls muffle it, and distance turns it into echo
    at(x, z, y = 1.2) {
        if (!this.ctx) return null;
        const d = Math.hypot(x - pos.x, z - pos.z), hidden = world && !world.clear(x, z, pos.x, pos.z), f = this.filter('lowpass', hidden ? 900 : 19000 / (1 + d / 25), 0.4);
        const fine = this.fine < 4, p = this.panner(x, y, z, this.master, fine); f.connect(p); // a few at a time in full 3D. More than that and the computer falls behind, and the sound breaks up
        const w = this.gain(clamp(0.14 + d * 0.012, 0, 0.5) * (ROOM_SEND[this.room] || 1) / (1 + d / 22)); f.connect(w); w.connect(this.echo);
        if (fine) this.fine++;
        let gone = false;
        f.spot = { far: hidden || d > 8, uses: 0, free: () => { if (gone) return; gone = true; if (fine) this.fine--; for (const n of [f, p, w]) n.disconnect(); } };
        setTimeout(() => { if (!f.spot.uses) f.spot.free(); }, 1000); // nothing was ever played there
        return f;
    }
    setRoom(name) {
        if (this.pack) return;
        if (!this.ctx) return;
        const key = 'room_' + name;
        this.room = name;
        if (this.small) { // move the repeats while they cannot be heard
            const [a, b] = ROOM_TAPS[name], t = this.ctx.currentTime;
            this.echo.gain.setTargetAtTime(0, t, 0.02); this.back.gain.setTargetAtTime(0, t, 0.02);
            this.taps[0].delayTime.setValueAtTime(a, t + 0.15); this.taps[1].delayTime.setValueAtTime(b, t + 0.15);
            this.back.gain.setTargetAtTime(1, t + 0.17, 0.02); this.echo.gain.setTargetAtTime(ROOM_WET[name], t + 0.17, 0.1);
            return;
        }
        this.echo.gain.value = 0; // no echo until this room has one
        this.whenReady(key, () => {
            if (this.room !== name) return;
            const made = this.bank[key];
            if (Array.isArray(made[0])) { const all = made[0], SR = this.ctx.sampleRate, b = this.ctx.createBuffer(all.length, all[0].length, SR); all.forEach((c, k) => b.getChannelData(k).set(c)); made[0] = b; } // an echo must have the rate of the speakers
            const swap = () => { // the old echo dies away first. Cut off in the middle, it clicks
                if (this.room !== name) return;
                if (this.wet.buffer !== made[0]) { this.wet.normalize = false; this.wet.buffer = made[0]; }
                const t = this.ctx.currentTime;
                this.back.gain.setTargetAtTime(1, t, 0.02); this.echo.gain.setTargetAtTime(ROOM_WET[name], t, 0.1);
            };
            if (this.offline || !this.wet.buffer || this.wet.buffer === made[0]) swap();
            else { this.back.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); setTimeout(swap, 150); }
        });
    }

    // ----- Loudness is only frightening next to silence -----
    hush(secs) { // everything drains away...
        if (!this.ctx) return;
        const t = this.ctx.currentTime, low = this.tense ? 0.45 : 0; // ...but never in a chase. There it only sounds broken
        for (const { gain: g } of [this.under, this.underEcho]) { g.cancelScheduledValues(t); g.setTargetAtTime(low, t, 0.09); g.setTargetAtTime(1, t + (this.tense ? Math.min(secs, 1) : secs), this.tense ? 0.3 : 0.9); }
    }
    still(on) { // a room that gives nothing back: no echo, no music, no world
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        for (const { gain: g } of [this.under, this.underEcho]) { g.cancelScheduledValues(t); g.setTargetAtTime(on ? 0 : 1, t, on ? 0.25 : 0.9); }
        if (on) this.echo.gain.setTargetAtTime(0, t, 0.1); else if (this.room) this.setRoom(this.room);
    }
    deafen(secs = 2.6) { // ...and afterwards your ears ring
        if (!this.ctx) return;
        const f = this.ears.frequency, t = this.ctx.currentTime;
        f.cancelScheduledValues(t); f.setValueAtTime(20000, t + 0.75); f.exponentialRampToValueAtTime(this.tense ? 2400 : 900, t + 1.1); f.exponentialRampToValueAtTime(20000, t + 1.1 + (this.tense ? 0.6 : secs * 0.6));
        this.play('ringing', { vol: 0.1, delay: 0.7, wet: 0, out: this.dry });
    }

    // ----- The constant background of a level -----
    setBed(bed) {
        if (!this.ctx) return;
        this.stopBed();
        this.setRoom(bed.room);
        if (this.pack) {
            const g = this.bed = this.gain(0, this.under);
            this.loops = [this.play('bed', { out: g, loop: true }).s, this.play('babble', { out: this.madPan, loop: true }).s];
            this.bedParts = []; this.bedDef = bed; this.nextOne = rand(4, 9);
            this.fade(g, bed.vol * 0.26, 1.2);
            this.ears.frequency.cancelScheduledValues(this.ctx.currentTime); this.ears.frequency.value = 20000;
            return;
        }
        const ctx = this.ctx, g = this.bed = this.gain(0, this.under), f = this.filter('lowpass', bed.cut), nodes = [];
        for (const n of bed.notes) for (const off of [-0.35, 0.35]) { const o = this.osc(bed.wave || 'sawtooth', n + off), p = this.gain(0.5); o.connect(p); p.connect(f); nodes.push(o); } // slightly apart, so it throbs
        const breathe = this.osc('sine', 0.07), ba = this.gain(bed.cut * 0.45); breathe.connect(ba); ba.connect(f.frequency); nodes.push(breathe);
        f.connect(g);
        const sub = this.osc('sine', 36.5), sub2 = this.osc('sine', 38.2), sg = this.gain(0.9, g); sub.connect(sg); sub2.connect(sg); nodes.push(sub, sub2); // too low to notice, not too low to feel
        const wf = this.filter('bandpass', bed.airFreq || 300, 0.8); wf.connect(this.gain(bed.air || 0.4, g));
        nodes.push(this.play('wind', { out: wf, loop: true }).s);
        if (bed.rain) { const r = this.filter('highpass', 2600, 0.3), soft = this.filter('lowpass', 7500, 0.3); r.connect(soft); soft.connect(this.gain(bed.rain, g)); nodes.push(this.play('wind', { out: r, loop: true, rate: 0.83 }).s); }
        this.loops = nodes; this.bedDef = bed;
        this.fade(g, bed.vol * 0.26, 1.2);
        this.nextOne = rand(4, 9);
        nodes.push(this.play('babble', { out: this.madPan, loop: true }).s);
        this.bedParts = [f, wf, sg, ba];
        this.ears.frequency.cancelScheduledValues(ctx.currentTime); this.ears.frequency.value = 20000;
    }
    stopBed() {
        if (!this.bed) return;
        const g = this.bed, old = this.loops, parts = this.bedParts;
        this.loops = this.bedParts = null;
        this.fade(g, 0, 0.15); this.fade(this.madGain, 0, 0.1);
        old.forEach(n => n.stop(this.ctx.currentTime + 1));
        setTimeout(() => { g.disconnect(); parts.forEach(n => n.disconnect()); }, 1200);
        this.bed = null;
    }
    setMuted(m) { if (this.ctx) this.fade(this.mute, m ? 0 : 1, 0.06); }
    quiet() {
        if (!this.ctx) return;
        this.stopTheme();
        [this.chaseGain, this.sirenGain, this.madGain].forEach(g => this.fade(g, 0, 0.08));
        if (this.box) { const b = this.box; this.fade(b, 0, 0.06); setTimeout(() => b.disconnect(), 700); this.box = null; if (this.rise) this.rise.s.stop(this.ctx.currentTime + 1); this.rise = null; } // notes already queued go with it
        this.wasOn = this.musicOn; this.chased = false; this.beatIn = 2.5;
        for (const [h] of this.voices) this.dropVoice(h);
    }

    // ----- What the nearest creatures sound like when they are only breathing -----
    follow(hunters) {
        if (!this.ctx) return;
        const near = hunters.filter(h => !h.busy && h.role !== 'still' && dist2(h.p, pos) < 24).sort((a, b) => dist2(a.p, pos) - dist2(b.p, pos)).slice(0, this.small ? 2 : 3);
        for (const [h] of this.voices) if (!near.includes(h)) this.dropVoice(h);
        for (const h of near) {
            let v = this.voices.get(h);
            if (!v) {
                const f = this.filter('lowpass', 900, 0.5), p = this.panner(h.p.x, 1.6, h.p.z, this.under), w = this.gain(0.12, this.underEcho), size = h.body.group.scale.x;
                f.connect(p); f.connect(w);
                f.far = dist2(h.p, pos) > 8;
                v = { ...this.play('idle_' + h.kind, { out: f, vol: 0, loop: true, rate: rand(0.94, 1.05) / Math.pow(size, 0.45) }), f, p, w }; // bigger ones breathe deeper
                this.voices.set(h, v);
            }
            this.place(v.p, h.p.x, 1.6, h.p.z);
            this.glide(v.f, 'frequency', world.clear(h.p.x, h.p.z, pos.x, pos.z) ? 14000 : 800, 0.15);
            this.glide(v.g, 'gain', h.kind === 'silbon' ? 0.4 : h.state === 'chase' ? 1.5 : 0.95, 0.25);
        }
    }
    dropVoice(h) { const v = this.voices.get(h); this.voices.delete(h); this.fade(v.g, 0, 0.12); v.s.stop(this.ctx.currentTime + 0.8); setTimeout(() => { v.f.disconnect(); v.p.disconnect(); v.w.disconnect(); }, 1000); }

    // ----- Your own body -----
    body(dt, { tired, scared, hidden, sanity }) {
        if (!this.ctx) return;
        this.glide(this.madGain, 'gain', sanity < 60 ? 0.32 * Math.pow(1 - sanity / 60, 1.5) : 0, 0.8);
        if (this.madPan.pan && this.madGain.toGain) this.glide(this.madPan, 'pan', Math.sin(this.ctx.currentTime * 0.7) * 0.95, 0.2);
        this.breathIn -= dt;
        if (this.breathIn > 0) return;
        if (hidden && scared > 0.15) { this.play('shiver', { vol: 0.32 + scared * 0.15, rate: rand(0.95, 1.05), wet: 0.05 }); this.breathIn = 2.1; }
        else if (tired) { this.play('pant', { vol: 0.42, rate: rand(1.05, 1.18), wet: 0.08 }); this.breathIn = 0.95; }
        else if (scared > 0.55) { this.play('pant', { vol: 0.22, rate: rand(1.12, 1.25), wet: 0.08 }); this.breathIn = 1.1; }
        else this.breathIn = 0.3;
    }
    heartbeat(v) { this.play('heart', { vol: v * 1.9, rate: rand(0.97, 1.03), wet: 0 }); }

    // ----- Far-off things. Each place has its own -----
    ambient(dt) {
        if (!this.ctx || !this.bed) return;
        this.nextOne -= dt;
        if (this.nextOne > 0) return;
        this.nextOne = rand(5, 13);
        const a = rand(0, PI2), d = rand(9, 24), out = this.at(pos.x + Math.cos(a) * d, pos.z + Math.sin(a) * d, rand(0.5, 3));
        const [name, vol] = pick(this.bedDef.far);
        this.play(name, { out, vol: vol * (this.theme ? 0.6 : 1.5), rate: rand(0.82, 1.1) });
    }

    // ----- Music. It listens to the game: dread (0 to 1) is how close something is, chase is when it has seen you -----
    // Nothing near: a funeral tune in pieces, with long silences. Something near: a clock, two notes, and strings that never stop climbing.
    boxOut() { if (!this.box) { this.box = this.gain(1, this.under); this.box.connect(this.gain(0.16, this.underEcho)); } return this.box; }
    note(name, f, base, vol, delay = 0) { return this.play(name, { out: this.boxOut(), vol, rate: f / base, delay }); }
    music(dt, key, dread = 0, chase = false) {
        if (!this.ctx) return;
        this.tense = chase;
        const on = this.musicOn, p = (semi, oct) => key * Math.pow(2, oct + semi / 12);
        if (on !== this.wasOn) { this.wasOn = on; this.fade(this.boxOut(), on ? 1 : 0, 0.15); }
        const climb = !on ? 0 : chase ? 0.13 : Math.max(0, dread - 0.2) * 0.17;
        if (climb && !this.rise) this.rise = this.play('rising', { out: this.boxOut(), vol: 0, loop: true });
        if (this.rise) { this.glide(this.rise.g, 'gain', climb, 0.9); this.glide(this.rise.s, 'playbackRate', 1 + dread * 0.12 + (chase ? 0.12 : 0), 2); }
        if (!on || this.theme) return; // two tunes at once only fight each other
        if (chase !== this.chased) {
            this.chased = chase; this.beat = -1;
            if (chase) { this.note('brass', p(0, 0), 55, 0.6); this.play('stab', { out: this.boxOut(), vol: 0.35 }); this.beatIn = 0.5; }
            else { this.beatIn = 4.5; this.note('piano', p(0, 0), 110, 0.45, 1.6); } // it lost you. Or did it?
        }
        this.beatIn = (this.beatIn ?? 1.5) - dt;
        if (this.beatIn > 0) return;
        const n = this.beat = (this.beat ?? -1) + 1;
        if (chase) return this.hunt(n, p);
        if (dread > 0.22) return this.stalk(n, p, dread);
        this.lull(p);
    }
    // The bass walks like the title track: home, down to the sixth, home, down to the fifth
    hunt(n, p) { // running music, 120 beats a minute and creeping up
        this.beatIn = 0.125 - Math.min(0.02, n * 0.00005);
        const k = n % 16, bar = Math.floor(n / 16), root = [0, -4, 0, -5][Math.floor(k / 4)];
        if (k % 2 === 0) this.note('spiccato', p(root + (k % 4 ? 12 : 0), 1), 110, k % 4 ? 0.13 : 0.26);
        else if (bar % 2) this.note('spiccato', p([0, 1, 0, 6][Math.floor(k / 4)], 2), 110, 0.1);
        if (k % 4 === 0 || k === 7 || k === 14) this.play('drum', { out: this.boxOut(), vol: k % 8 === 0 ? 0.6 : k % 4 === 0 ? 0.42 : 0.28, rate: rand(0.94, 1.04) });
        if (k % 4 === 2) this.play('tick', { out: this.boxOut(), vol: 0.16 });
        if (k === 0 && bar % 2 === 0) this.note('brass', p(bar % 4 ? -4 : 0, 0), 55, 0.4);
        if (k === 0 && bar % 4 === 2) { this.note('choir', p(6, 2), 220, 0.26); this.note('choir', p(7, 2), 220, 0.26); } // the wrong note and the right one, together
        if (k === 8 && bar % 4 === 3) this.play('stab', { out: this.boxOut(), vol: 0.2, rate: rand(0.9, 1.15) });
    }
    stalk(n, p, dread) { // the clock quickens as it comes closer, and sometimes misses
        this.beatIn = lerp(0.8, 0.27, clamp((dread - 0.22) / 0.7, 0, 1));
        if (Math.random() > 0.06) this.play('tick', { out: this.boxOut(), vol: (n % 2 ? 0.13 : 0.22) * (0.6 + dread), rate: n % 2 ? 0.86 : 1 });
        if (n % 8 === 0) this.note('cello', p([0, -4, 0, -5][n / 8 % 4], 1), 110, 0.13 + dread * 0.12);
        if (n % 4 === 0) this.play('drum', { out: this.boxOut(), vol: 0.1 + dread * 0.22, rate: 0.8 }); // a slow, far-off pounding
        if (dread > 0.5 && n % 8 === 4) this.note('spiccato', p(n % 16 > 8 ? 1 : 0, 0), 110, 0.35);
        if (n % 24 === 12) this.play('violins', { out: this.boxOut(), vol: 0.08 + dread * 0.14, rate: pick([0.75, 0.8, 0.94]) });
        if (n % 32 === 20) this.note('choir', p(pick([1, 6]), 2), 220, 0.16 + dread * 0.12);
    }
    lull(p) { // Dies irae, the 800-year-old chant for the dead, played by things that half remember it
        const tune = [3, 2, 3, 0, 1, -2, 0, 0], r = Math.random();
        if (!this.theme && Math.random() < 0.13) { // one thin high note, a second of nothing, then the floor drops
            this.note('choir', p(2, 3), 220, 0.1);
            const at = 6.8;
            this.note('brass', p(0, 0), 55, 0.55, at); this.play('drum', { out: this.boxOut(), vol: 0.7, delay: at });
            for (let i = 1; i < 9; i++) { this.play('drum', { out: this.boxOut(), vol: 0.5 * (1 - i / 10), rate: 0.85, delay: at + i }); this.note('cello', p([0, -4, 0, -5][i % 4], 1), 110, 0.15 * (1 - i / 10), at + i); }
            this.beatIn = at + 15;
            return;
        }
        const wrong = () => (Math.random() < 0.12 ? 1.03 : rand(0.996, 1.004));
        if (r < 0.3) {
            const from = pick([0, 0, 4]), len = pick([4, 4, 8]), gap = rand(0.8, 1.05), stop = Math.min(8, from + len) - (Math.random() < 0.35 ? 1 : 0); // sometimes the last note never comes
            for (let i = from; i < stop; i++) this.note('box', p(tune[i], 3) * wrong(), 440, 0.15, (i - from) * gap * (1 + (i - from) * 0.05));
            this.note('cello', p(0, 0), 110, 0.1, 0.4);
            this.beatIn = (stop - from) * gap * 1.2 + rand(4, 9);
        } else if (r < 0.52) {
            this.note('choir', p(0, 2), 220, 0.2); this.note('choir', p(pick([1, 3, 6]), 2), 220, 0.15, 2.6); this.note('choir', p(-5, 1), 220, 0.17, 1.2);
            this.beatIn = rand(11, 17);
        } else if (r < 0.74) {
            this.note('pianoBack', p(0, 0), 110, 0.26); // a note that arrives backwards
            const at = 2.6 * 110 / p(0, 0);
            this.note('piano', p(0, 0), 110, 0.42, at); this.note('piano', p(pick([1, 6, 13]), 1) * wrong(), 110, 0.2, at + rand(1.2, 2.2));
            this.beatIn = at + rand(7, 13);
        } else if (r < 0.9) {
            [3, 2, 3, 0].forEach((s, i) => this.note('cello', p(s, 0), 110, 0.15, i * 2.3));
            this.note('choir', p(7, 1), 220, 0.12, 6);
            this.beatIn = rand(13, 18);
        } else this.beatIn = rand(7, 12); // nothing at all. Listen
    }

    // ----- The title track. Two pieces of it, with the game's own music alone in between -----
    loadTheme() {
        if (this.themeWait || !this.ctx) return;
        const lean = this.small && window.OfflineAudioContext ? new OfflineAudioContext(2, 1, this.rate) : this.ctx; // unpacked, the track is 30 MB. At a lower rate, 20
        const read = file => Promise.resolve(file).then(bytes => new Promise((ok, no) => { lean.decodeAudioData(bytes, ok, no)?.catch?.(no); })).catch(() => null); // what cannot be read stays silent
        const unpack = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
        const packed = typeof THEME_MP3 === 'string'; // inside the page, or fetched by boot.js
        read(packed ? unpack(SHOUT_MP3) : shoutFile).then(b => { this.shoutBuf = b; });
        this.caughtWait = read(packed ? unpack(CAUGHT_MP3) : caughtFile).then(b => { this.caughtBuf = b; });
        this.themeWait = read(packed ? unpack(THEME_MP3) : themeFile).then(b => { this.themeBuf = b; });
    }
    // The voice clips: one for the scare that ends the game, one for the player's own fright. They go past the ringing ears and the limiter, so the words stay clear.
    // The game steps back while one plays: 0.95 * 0.3 of game and 0.7 of voice stay under 1. Above 1 the speakers crackle
    // The words would wear out if they came every time: never within three deaths of the last time, and after that one time in four
    caught() {
        const since = (parseInt(store.get('since_voice', '0'), 10) || 0) + 1, now = Boolean(this.caughtBuf) && since > 3 && Math.random() < 0.25;
        store.set('since_voice', now ? 0 : since);
        this.spoke = now;
        if (now) this.speak(this.caughtBuf);
    }
    // What you hear once it is over, when nobody spoke. Never the same one twice running
    ending() {
        if (!this.ctx || this.spoke) { this.spoke = false; return; }
        const p = (name, o) => this.afterlife.push(this.play(name, o)), side = pick([-1, 1]);
        const all = {
            heart: () => { for (let i = 0, t = 0.2; i < 6; i++) { p('heart', { vol: 0.9 - i * 0.13, delay: t, wet: 0.1 }); t += 0.8 + i * 0.24; } }, // slower, and slower
            lullaby: () => [3, 2, 3, 0, 1, -2].forEach((n, i) => p('box', { vol: 0.2, rate: 311.1 / 440 * Math.pow(2, n / 12) * (i === 5 ? 1.03 : 1), delay: 0.4 + i * (0.7 + i * 0.06) })),
            child: () => { p('childLaugh', { vol: 0.4, rate: 0.9, delay: 0.9, wet: 0.7 }); p('stepConcrete', { vol: 0.25, delay: 2.9 }); p('stepConcrete', { vol: 0.16, delay: 3.3 }); },
            whisper: () => { p('earBreath', { vol: 0.5, delay: 0.5, wet: 0.1 }); p(pick(['comeHere', 'iSeeYou', 'letMeIn']), { vol: 0.6, delay: 2.4, wet: 0.2 }); },
            dragged: () => { for (let i = 0; i < 5; i++) p('drag', { vol: 0.6 - i * 0.11, rate: rand(0.7, 0.85), delay: 0.4 + i * 0.85, wet: 0.5 }); p('slamDoor', { vol: 0.45, delay: 5, wet: 0.7 }); },
            sobbing: () => p('sob', { vol: 0.35, rate: 0.85, delay: 0.8, wet: 0.8 }),
            piano: () => { p('pianoBack', { vol: 0.35, rate: 0.7, delay: 0.1 }); p('piano', { vol: 0.5, rate: 0.7, delay: 3.8 }); },
            choir: () => { p('choir', { vol: 0.2, rate: 0.707, delay: 0.3 }); p('choir', { vol: 0.15, rate: 0.749, delay: 1.8 }); },
            phone: () => { p('phone', { vol: 0.14, delay: 0.8, wet: 0.7 }); p('charge', { vol: 0.3, delay: 5.4 }); }, // somebody picks it up
            silence: () => p('ringing', { vol: 0.06, wet: 0 })
        };
        this.lastEnding = pick(Object.keys(all).filter(k => k !== this.lastEnding));
        all[this.lastEnding]();
    }
    shout() { this.speak(this.shoutBuf); }
    speak(clip) {
        if (!this.ctx || !clip) return;
        this.hushCaught();
        const s = this.ctx.createBufferSource(), g = this.gain(0.8, this.mute), t = this.ctx.currentTime;
        s.buffer = clip; s.connect(g); s.start();
        this.duck.gain.cancelScheduledValues(t); this.duck.gain.setTargetAtTime(0.18, t, 0.01); // 0.8 for the voice and 0.18 of 0.95 for the rest stay under 1 together
        this.duck.gain.setTargetAtTime(1, t + clip.duration, 0.4);
        const me = this.voice = { s, g };
        s.onended = () => { if (this.voice === me) this.voice = null; };
    }
    hushCaught() {
        for (const v of this.afterlife) if (v) { this.fade(v.g, 0, 0.05); v.s.stop(this.ctx.currentTime + 0.3); }
        this.afterlife = [];
        if (!this.voice) return;
        this.fade(this.voice.g, 0, 0.05); this.voice.s.stop(this.ctx.currentTime + 0.3); this.voice = null; this.fade(this.duck, 1, 0.3);
    }
    startTheme(part) { // returns when its big hit will land
        const [from, to, hit] = [[0, 48.8, 15.21], [51.3, 79.1, 51.66]][part], t = this.ctx.currentTime + 0.05, s = this.ctx.createBufferSource(), g = this.gain(0.8, this.under); // straight through, without the room echo
        if (this.box) { const b = this.box; this.fade(b, 0, 0.15); setTimeout(() => b.disconnect(), 1200); this.box = null; this.rise = null; } // last notes of the other tune
        s.buffer = this.themeBuf; s.connect(g); s.start(t, from, to - from);
        const me = this.theme = { s, g };
        s.onended = () => { if (this.theme === me) this.theme = null; };
        return t + hit - from;
    }
    stopTheme() { if (!this.theme) return; this.fade(this.theme.g, 0, 0.12); this.theme.s.stop(this.ctx.currentTime + 0.6); this.theme = null; }

    // ----- One-off sounds used by the game -----
    tone(type, from, to, dur, vol, delay = 0, out = null) {
        if (!this.ctx) return;
        const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.gain(0, out || this.master);
        o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g); o.start(t); o.stop(t + dur);
    }
    click() { this.play('charge', { vol: 0.16, rate: 1.7, wet: 0.1 }); }
    step(surface, loud, out = null, delay = 0, heavy = false) {
        const name = { concrete: 'stepConcrete', carpet: 'stepCarpet', metal: 'stepMetal', water: 'stepWater', goo: 'stepGoo' }[hushed ? 'carpet' : surface];
        this.play(name, { out, vol: loud * 0.42, rate: rand(0.93, 1.07) * (heavy ? 0.72 : 1), delay, wet: 0.3 });
        if (heavy) this.play('claw', { out, vol: loud * 0.16, rate: rand(0.8, 1.2), delay: delay + 0.03 });
    }
    pickup(big) { this.play(big ? 'pickup' : 'charge', { vol: big ? 0.5 : 0.4 }); if (big) this.play('riser', { vol: 0.13, rate: 1.6, wet: 0.5 }); }
    surge() { this.play('slamHit', { vol: 0.6, rate: 0.8 }); this.play('groan', { vol: 0.5, rate: 0.8 }); }
    sting() { this.play('stab', { vol: 0.75 }); }
    say(name, x, z, vol = 1) { this.play(name, { out: this.at(x, z, 1.65), vol: vol * 1.6, rate: rand(0.92, 1.03) }); }
    ear(name, side, vol = 0.8, delay = 0) { // right against your ear: no room, no distance
        if (!this.ctx) return;
        const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : this.gain(1);
        if (p.pan) p.pan.value = side * 0.94;
        p.connect(this.master);
        this.play(name, { out: p, vol, delay, rate: rand(0.94, 1.03) });
    }
    whisper(x, z) { this.say(pick(['behindYou', 'iSeeYou', 'dontRun', 'turnAround', 'letMeIn', 'comeHere']), x, z); }
    bang(x, z, v = 0.9) { this.play('slamDoor', { out: this.at(x, z), vol: v * 1.3, rate: rand(0.85, 1.12) }); }
    scream(x, z, v = 0.8, kind = 'stalker') { this.play('scream_' + kind, { out: this.at(x, z, 1.7), vol: v * 3.4 * ({ mary: 1.7, drowned: 1.5, still: 1.5, listener: 1.4, kuchisake: 1.3 }[kind] || 1), rate: rand(0.93, 1.05) }); }
    scrape(x, z) { this.play('drag', { out: this.at(x, z, 0.2), vol: 1.3, rate: rand(0.75, 1.05) }); }
    clicks(x, z) { this.play('bones', { out: this.at(x, z, 1.6), vol: 1.1, rate: rand(1.1, 1.6) }); }
    snip(x, z) { const out = this.at(x, z, 1.1); this.play('snip', { out, vol: 1 }); this.play('snip', { out, vol: 1, delay: 0.27, rate: 1.06 }); }
    laugh(x, z) { this.play('scream_smiling', { out: this.at(x, z, 1.7), vol: 1.7 }); }
    // El Silbon's seven rising notes. Loud and echoing means far away; faint and dry means he is beside you
    whistle(d) {
        if (!this.ctx) return;
        const far = clamp((d - 4) / 30, 0, 1), v = 0.02 + 0.11 * far, out = this.gain(1, this.under), t0 = this.ctx.currentTime; out.connect(this.gain(0.06 + far * 0.3, this.underEcho));
        const o = this.ctx.createOscillator(), g = this.gain(0, out), vib = this.ctx.createOscillator(), va = this.gain(7), h = this.ctx.createBufferSource(), hf = this.filter('bandpass', 900, 9), hg = this.gain(0, out);
        vib.frequency.value = 5.3; vib.connect(va); va.connect(o.frequency); o.connect(g);
        const SR = this.rate; h.buffer = this.breathBuf = this.breathBuf || (() => { const b = this.ctx.createBuffer(1, SR * 2, SR), c = b.getChannelData(0); for (let i = 0; i < c.length; i++) c[i] = noise(); return b; })(); h.loop = true; h.connect(hf); hf.connect(hg);
        [0, 2, 4, 5, 7, 9, 11].forEach((s, i) => {
            const f = 784 * Math.pow(2, s / 12) * rand(0.992, 1.006), t = t0 + i * 0.44, len = i === 6 ? 1.7 : 0.4;
            o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); hf.frequency.setValueAtTime(f, t);
            if (i === 6) o.frequency.exponentialRampToValueAtTime(f * 0.93, t + len);
            for (const [q, a] of [[g, v], [hg, v * 1.1]]) { q.gain.setValueAtTime(0.0001, t); q.gain.linearRampToValueAtTime(a, t + 0.05); q.gain.linearRampToValueAtTime(a * 0.7, t + len * 0.7); q.gain.linearRampToValueAtTime(0.0001, t + len); }
        });
        for (const n of [o, vib, h]) { n.start(t0); n.stop(t0 + 4.6); }
    }
    jumpscare(kind = 'stalker', full = true) {
        if (!this.ctx) return;
        this.under.gain.cancelScheduledValues(this.ctx.currentTime); this.under.gain.value = 0.35; this.under.gain.setTargetAtTime(1, this.ctx.currentTime + 0.8, 0.5);
        this.play('slamHit', { vol: 1.5, wet: 0.2 });
        this.play('scream_' + kind, { vol: 1.7, wet: 0.25 });
        if (full) this.play('scream_' + kind, { vol: 0.7, rate: 0.62, wet: 0.2 }); // the same throat an octave down, so it feels huge
        this.play('stab', { vol: 0.6, wet: 0.2 });
        this.deafen(full ? 3 : 2.2);
    }
}
const audio = new AudioEngine();

// ---------- Renderer and the VHS post effect ----------
const BASE_FOV = 72, RUN_FOV = 82;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050807);
scene.fog = new THREE.FogExp2(0x050807, 0.056);

const renderer = new THREE.WebGLRenderer({ canvas: $('game-canvas') });
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.2 : 1.5)); // phones have many small pixels and a small graphics chip
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;

const Target = renderer.capabilities.isWebGL2 ? THREE.WebGLMultisampleRenderTarget : THREE.WebGLRenderTarget;
const target = new Target(4, 4);
const postMat = new THREE.ShaderMaterial({
    depthTest: false,
    uniforms: {
        tex: { value: target.texture }, time: { value: 0 }, glitch: { value: 0 }, warp: { value: 0 },
        desat: { value: 0 }, fade: { value: 0 }, white: { value: 0 }, red: { value: 0 }
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tex;
        uniform float time, glitch, warp, desat, fade, white, red;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
            vec2 uv = vUv;
            uv += warp * 0.014 * vec2(sin(uv.y * 9.0 + time * 1.7), cos(uv.x * 7.0 + time * 1.3));
            float band = floor(uv.y * 26.0);
            float jump = step(1.0 - glitch * 0.6, hash(vec2(band, floor(time * 14.0))));
            uv.x += jump * (hash(vec2(band, floor(time * 9.0))) - 0.5) * 0.28 * glitch;
            uv = clamp(uv, 0.001, 0.999);
            vec2 away = (uv - 0.5) * (0.004 + 0.012 * warp + 0.045 * glitch);
            vec3 c = vec3(texture2D(tex, uv + away).r, texture2D(tex, uv).g, texture2D(tex, uv - away).b);
            float grey = dot(c, vec3(0.3, 0.59, 0.11));
            c = mix(c, vec3(grey), desat);
            c = mix(c, vec3(grey * 1.4, grey * 0.2, grey * 0.16), red);
            c += (hash(uv * 900.0 + fract(time) * 61.0) - 0.5) * (0.05 + 0.3 * glitch);
            c = mix(c, vec3(0.0), fade);
            c = mix(c, vec3(1.0), white);
            gl_FragColor = vec4(c, 1.0);
        }`
});
const postScene = new THREE.Scene();
const postCam = new THREE.Camera();
const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
postQuad.frustumCulled = false;
postScene.add(postQuad);

const bufferSize = new THREE.Vector2();
const dustLight = { from: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3(0, 0, -1) }, power: { value: 0 } }; // the torch, as the dust sees it
const NIGHT = new THREE.Color(0x5b86e6), dayColor = new THREE.Color();
let detail = 1; // share of full resolution, lowered by itself on slow computers
function draw(time) {
    const u = postMat.uniforms, w = innerWidth / team.length;
    u.time.value = time % 1000;
    team.forEach((p, i) => {
        usePlayer(p);
        aimLamps();
        if (world?.follows) world.follows.position.set(pos.x, 0, pos.z);
        dustLight.from.value.copy(flashlight.position); dustLight.dir.value.copy(flashlight.target.position).sub(flashlight.position).normalize();
        dustLight.power.value = Math.min(1, flashlight.intensity / 2.6);
        for (const q of team) q.body.visible = q !== p; // you never see your own body
        monsterGlow.intensity = p.glow ? p.glow.power : 0;
        if (p.glow) { monsterGlow.position.set(p.glow.x, p.glow.y, p.glow.z); monsterGlow.color.set(p.glow.color || 0xff2020); monsterGlow.distance = p.glow.range || 7; }
        for (const k in fx) u[k].value = k === 'glitch' && calm ? fx.glitch * 0.35 : fx[k];
        if (p.gloom) for (const l of lamps) l.intensity *= 1 - p.gloom; // one player's lights can fail alone
        // Eyes that are used to the dark see a little, in blue, and it costs nothing but nerve
        const eyes = p.eyes || 0, day = ambientLight.intensity; dayColor.copy(ambientLight.color); ambientLight.color.lerp(NIGHT, eyes * 0.85); ambientLight.intensity = day * (1 - (p.gloom || 0)) + (0.4 - Math.min(0.35, day) * 0.4) * eyes;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        ambientLight.intensity = day; ambientLight.color.copy(dayColor);
        renderer.setViewport(i * w, 0, w, innerHeight);
        renderer.setScissor(i * w, 0, w, innerHeight); // without this, drawing player 2 wipes player 1's half
        renderer.setScissorTest(true);
        renderer.render(postScene, postCam);
    });
}
function resize() {
    renderer.setSize(innerWidth, innerHeight);
    renderer.getDrawingBufferSize(bufferSize);
    target.setSize(Math.floor(bufferSize.x / team.length * detail), Math.floor(bufferSize.y * detail));
    for (const p of team) { p.cam.aspect = innerWidth / team.length / innerHeight; p.cam.updateProjectionMatrix(); }
}

// The number of lights never changes: adding or removing one makes Three.js recompile every material
const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
scene.add(ambientLight);
function makePlayer(id) {
    const cam = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.05, 160);
    cam.rotation.order = 'YXZ'; // turn first, then tilt, so looking around never rolls the view
    const torch = new THREE.SpotLight(0xfff4dc, 3.3, 60, Math.PI / 5.6, 0.5, 1.05);
    torch.position.set(0.25, -0.2, 0);
    torch.castShadow = true;
    torch.shadow.mapSize.set(1024, 1024);
    torch.shadow.bias = -0.002;
    cam.add(torch, torch.target);
    scene.add(cam);
    let view = $('view' + id);
    if (!view) { view = $('view0').cloneNode(true); view.id = 'view' + id; view.style.display = 'none'; $('view0').after(view); }
    const ui = {};
    view.querySelectorAll('[data-ui]').forEach(e => { ui[e.dataset.ui] = e; });
    // What the other player sees: a survivor in a yellow raincoat
    const body = new THREE.Group(), coat = new THREE.MeshStandardMaterial({ color: id ? 0x2f6f9f : 0xc9a227, roughness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: 0x1c2430, roughness: 0.9 }), face = new THREE.MeshStandardMaterial({ color: 0xb58a6c, roughness: 0.8 });
    const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.userData.shared = true; body.add(m); return m; };
    put(new THREE.CylinderGeometry(0.19, 0.33, 0.95, 14), coat, 0, 1.0, 0); put(new THREE.SphereGeometry(0.2, 14, 10), coat, 0, 1.42, 0).scale.y = 0.6;
    put(new THREE.SphereGeometry(0.15, 14, 12), coat, 0, 1.62, 0.02); put(new THREE.SphereGeometry(0.115, 14, 12), face, 0, 1.6, -0.06);
    for (const s of [-1, 1]) { put(new THREE.CylinderGeometry(0.075, 0.065, 0.6, 8), dark, s * 0.11, 0.3, 0); const a = put(new THREE.CylinderGeometry(0.06, 0.05, 0.62, 8), coat, s * 0.27, 1.12, -0.12); a.rotation.set(0.6, 0, s * 0.18); }
    scene.add(body);
    body.visible = false;
    return { id, cam, torch, view, ui, body, fx: { glitch: 0, warp: 0, desat: 0, fade: 0, white: 0, red: 0 } };
}
const everyone = [makePlayer(0), makePlayer(1)];
let team = [everyone[0]];
// The player whose turn it is. Everything below reads these, so call usePlayer() first
let P, pos, fx, camera, flashlight, ui;
function usePlayer(p) { P = p; pos = p.cam.position; fx = p.fx; camera = p.cam; flashlight = p.torch; ui = p.ui; }
usePlayer(everyone[0]);
function setTeam(n) {
    team = everyone.slice(0, n);
    everyone.forEach((p, i) => { p.torch.visible = i < n; p.view.style.display = i < n ? '' : 'none'; p.body.visible = false; });
    document.body.classList.toggle('two', n > 1);
    resize();
}
const lamps = Array.from({ length: 6 }, () => { const l = new THREE.PointLight(0xffffff, 0, 12); scene.add(l); return l; });
const monsterGlow = new THREE.PointLight(0xff2020, 0, 7);
scene.add(monsterGlow);

// ---------- Textures and materials ----------
// share: how much of its full size it is really painted at. A phone gets less of the big ones
function canvasTexture(w, h, paint, share = 1) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = w * share; c.height = h * share;
    if (g) { g.scale(share, share); paint(g, w, h); } // a phone that is out of memory gives no paint. Then it stays blank, and the game goes on
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
}
function grime(g, w, h, n = 5000) {
    for (let i = 0; i < n; i++) {
        g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.05)';
        g.fillRect(Math.random() * w, Math.random() * h, rand(1, 4), rand(1, 4));
    }
}
function stains(g, w, n, color) {
    for (let i = 0; i < n; i++) {
        const x = rand(0, w), y = rand(0, w * 0.6), r = rand(14, 50);
        const s = g.createRadialGradient(x, y, 0, x, y, r);
        s.addColorStop(0, color); s.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = s;
        g.fillRect(x - r, y - r, r * 2, r * 2);
        g.fillRect(x - 3, y, rand(2, 6), rand(20, 90));
    }
}
// tile = how many metres one copy of the texture covers
function surface(tile, paint, extra = {}) {
    const m = new THREE.MeshStandardMaterial({ map: canvasTexture(256, 256, paint), roughness: 0.95, ...extra });
    m.userData.tile = tile;
    return m;
}
const plain = base => (g, w) => { g.fillStyle = base; g.fillRect(0, 0, w, w); grime(g, w, w); g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 3; g.strokeRect(0, 0, w, w); };
const tiled = (base, line, n) => (g, w) => {
    g.fillStyle = base; g.fillRect(0, 0, w, w); grime(g, w, w, 1200);
    g.strokeStyle = line; g.lineWidth = 2;
    for (let i = 0; i <= n; i++) { const p = i * w / n; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, w); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
};
const MAT = {
    concrete: surface(3.5, plain('#7d8a83')),
    crate: surface(2.4, plain('#8a6a45')),
    ground: surface(4, plain('#5b645f')),
    wallpaper: surface(3, (g, w) => {
        g.fillStyle = '#b9a550'; g.fillRect(0, 0, w, w);
        g.fillStyle = 'rgba(120,98,30,0.28)';
        for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 14, w);
        g.strokeStyle = 'rgba(95,76,22,0.4)'; g.lineWidth = 2;
        for (let x = 16; x < w; x += 32) for (let y = 0; y < w; y += 24) { g.beginPath(); g.moveTo(x - 6, y + 8); g.lineTo(x, y); g.lineTo(x + 6, y + 8); g.stroke(); }
        grime(g, w, w, 2500); stains(g, w, 5, 'rgba(70,48,10,0.3)');
        g.fillStyle = '#6d5d2a'; g.fillRect(0, w - 14, w, 14);
    }),
    carpet: surface(3, (g, w) => { g.fillStyle = '#85743c'; g.fillRect(0, 0, w, w); grime(g, w, w, 14000); stains(g, w, 4, 'rgba(40,30,8,0.35)'); }),
    ceiling: surface(2.5, tiled('#b7b08c', 'rgba(60,54,30,0.7)', 2)),
    rust: surface(2.6, (g, w) => { plain('#54483f')(g, w); stains(g, w, 9, 'rgba(120,52,16,0.4)'); }),
    pipe: new THREE.MeshStandardMaterial({ color: 0x5f4a3a, roughness: 0.6, metalness: 0.35 }),
    grate: surface(1.6, tiled('#3a3a38', 'rgba(0,0,0,0.75)', 8)),
    pool: surface(2, tiled('#cfe6e2', 'rgba(70,120,120,0.55)', 8), { roughness: 0.35 }),
    ward: surface(3.2, (g, w) => {
        g.fillStyle = '#a7a08c'; g.fillRect(0, 0, w, w); g.fillStyle = '#4e6257'; g.fillRect(0, w * 0.55, w, w * 0.45);
        grime(g, w, w); stains(g, w, 5, 'rgba(110,8,8,0.55)');
    }),
    wardFloor: surface(2, (g, w) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#7a7a70' : '#3d423d'; g.fillRect(i * w / 4, j * w / 4, w / 4, w / 4); } grime(g, w, w); }),
    locker: new THREE.MeshStandardMaterial({ color: 0x4b5f5a, roughness: 0.6, metalness: 0.3 }),
    web: new THREE.MeshStandardMaterial({ map: canvasTexture(512, 512, (g, w) => { // the hub is the bottom left corner, threads fan out from it
        const spokes = Array.from({ length: 9 }, (_, i) => ({ a: i / 8 * Math.PI / 2, r: w * (i % 8 ? rand(0.68, 0.96) : 0.99) }));
        const at = (s, r) => [Math.cos(s.a) * r, w - Math.sin(s.a) * r];
        const haze = g.createRadialGradient(0, w, 0, 0, w, w * 0.75); haze.addColorStop(0, 'rgba(225,225,215,0.42)'); haze.addColorStop(1, 'rgba(225,225,215,0)');
        g.fillStyle = haze; g.fillRect(0, 0, w, w); g.lineCap = 'round';
        for (const s of spokes) { g.strokeStyle = 'rgba(238,238,230,0.9)'; g.lineWidth = rand(2, 3.6); g.beginPath(); g.moveTo(0, w); g.lineTo(...at(s, s.r)); g.stroke(); }
        for (let r = 34; r < w * 0.92; r += rand(20, 36)) for (let i = 0; i < 8; i++) {
            const a = spokes[i], b = spokes[i + 1];
            if (r > Math.min(a.r, b.r) || Math.random() < 0.13) continue; // torn here and there
            g.strokeStyle = `rgba(238,238,230,${rand(0.45, 0.85)})`; g.lineWidth = rand(1.4, 2.6);
            g.beginPath(); g.moveTo(...at(a, r)); g.quadraticCurveTo(...at({ a: (a.a + b.a) / 2 }, r * 0.88), ...at(b, r + rand(-5, 5))); g.stroke();
        }
        for (let i = 0; i < 40; i++) { const s = pick(spokes); g.fillStyle = 'rgba(210,205,190,0.7)'; g.beginPath(); g.arc(...at(s, rand(20, s.r)), rand(1.5, 4.5), 0, 7); g.fill(); } // caught dust
    }), color: 0xd8d8cc, emissive: 0x1c1c18, roughness: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0b0d0c, roughness: 1 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8b9391, roughness: 0.45, metalness: 0.4 }),
    rustMetal: surface(0.4, (g, w) => { plain('#6b5a4c')(g, w); stains(g, w, 14, 'rgba(150,62,14,0.75)'); stains(g, w, 6, 'rgba(40,20,8,0.7)'); }, { metalness: 0.45, roughness: 0.75 }),
    redPaint: new THREE.MeshStandardMaterial({ color: 0xa3201a, roughness: 0.5 })
};
MAT.web.onBeforeCompile = s => { // threads catch the light from any side, so they never turn black seen edge on
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vViewPosition); vec3 geometryNormal = normal;');
};

// ---------- One floor at a time ----------
const packBuild = '1690218031'; // only replaced in the web build
let attemptedFloor = null;
const packName = id => packBuild[0] === '@' ? null : LEVELS[id]?.pack;
let delivery = null, unpacking = null, floorPack = null;

async function downloadPack(file, signal) {
    let pieces = [], have = 0, tag = null;
    for (let attempt = 1; ; attempt++) {
        const stop = new AbortController(), cancel = () => stop.abort();
        signal.addEventListener('abort', cancel);
        const before = have;
        let timer;
        const beat = () => { clearTimeout(timer); timer = setTimeout(cancel, Math.min(30000, 6000 + attempt * 4000)); };
        try {
            if (signal.aborted) throw Error('Left the lift');
            beat();
            const headers = tag && have ? { Range: 'bytes=' + have + '-', 'If-Range': tag } : {};
            const r = await fetch(file, { headers, signal: stop.signal, cache: 'no-cache' });
            if (!r.ok) throw Error(file + ' ' + r.status);
            if (r.status === 206) {
                if (!tag || !r.headers.get('Content-Range')?.startsWith('bytes ' + have + '-')) { tag = null; throw Error('Wrong part'); }
            } else { pieces = []; have = 0; }
            tag = r.headers.get('Content-Encoding') ? null : r.headers.get('ETag');
            if (tag?.startsWith('W/')) tag = null;
            const reader = r.body.getReader();
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                beat(); pieces.push(value); have += value.length;
            }
            return new Blob(pieces);
        } catch (e) {
            if (signal.aborted) throw e;
            if (tag && have > before) attempt = 1; // it comes in pieces, but it comes
            else if (attempt >= 4) throw e; // about four seconds, then the floor opens without it
        } finally {
            clearTimeout(timer); signal.removeEventListener('abort', cancel);
        }
        await new Promise(done => setTimeout(done, Math.min(8000, 300 * attempt * attempt)));
    }
}

// The same cache as sw.js, even on the first visit, before it takes control.
async function storePack(name, signal, ahead) {
    const file = 'packs/' + name + '.pack?v=' + packBuild;
    let cache;
    try {
        cache = await caches.open('dead-light-' + packBuild);
        const hit = await cache.match(file);
        if (hit) return hit.blob();
    } catch { if (ahead) return null; }
    const blob = await downloadPack(file, signal);
    if (signal.aborted) return null;
    try { await cache?.put(file, new Response(blob)); } catch { /* full: still playable */ }
    return blob;
}
function fetchPack(name, ahead = false) {
    if (delivery?.name === name) return delivery.job;
    delivery?.stop.abort();
    const stop = new AbortController(), job = storePack(name, stop.signal, ahead);
    delivery = { name, stop, job };
    job.finally(() => { if (delivery?.job === job) delivery = null; }).catch(() => {});
    return job;
}

// Read PCM directly. Browser decoders resample everything to the speakers, even at 96 kHz.
function unpackWave(bytes) {
    const view = new DataView(bytes), channels = view.getUint16(22, true), rate = view.getUint32(24, true);
    const frames = (bytes.byteLength - 44) / (channels * 2);
    if (view.getUint32(0) !== 0x52494646 || view.getUint16(20, true) !== 1 || view.getUint16(34, true) !== 16 ||
        view.getUint32(40, true) !== bytes.byteLength - 44 || !Number.isInteger(frames)) throw Error('Bad WAV');
    const buffer = audio.ctx.createBuffer(channels, frames, rate);
    for (let c = 0; c < channels; c++) {
        const data = buffer.getChannelData(c);
        for (let i = 0, j = 44 + 2 * c; i < frames; i++, j += 2 * channels) data[i] = view.getInt16(j, true) / 32768;
    }
    return buffer;
}
function freePack(pack) {
    for (const m of Object.values(pack.materials)) {
        m.dispose();
        m.map = m.normalMap = m.roughnessMap = null;
    }
    for (const t of pack.textures) { t.dispose(); t.image.close(); t.image = null; }
    pack.textures.length = 0;
    pack.sounds = {};
}
async function unpackFloor(pack, blob) {
    const check = () => { if (unpacking !== pack) throw Error('Left the lift'); };
    check();
    const start = 4 + new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0, true);
    const { version, decoded, surfaces, files } = JSON.parse(await blob.slice(4, start).text());
    if (version !== 1 || decoded >= 64000000) throw Error('Wrong pack');
    const part = name => {
        const [offset, length] = files[name];
        if (start + offset + length > blob.size) throw Error('Short pack');
        return blob.slice(start + offset, start + offset + length);
    };
    for (const [name, [tile, metalness]] of Object.entries(surfaces)) {
        const m = pack.materials[name] = new THREE.MeshStandardMaterial({ roughness: 1, metalness });
        m.userData.tile = tile;
        for (const [slot, kind] of [['map', 'colour'], ['normalMap', 'normal'], ['roughnessMap', 'rough']]) {
            check();
            const size = SMALL ? 512 : 1024;
            const image = await createImageBitmap(part(name + '-' + kind + '.png'), {
                imageOrientation: 'flipY', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high'
            });
            if (unpacking !== pack || image.width !== size || image.height !== size) { image.close(); throw Error('Picture unavailable'); }
            const t = m[slot] = new THREE.Texture(image);
            pack.textures.push(t);
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.anisotropy = SMALL ? 2 : 4; t.needsUpdate = true;
            renderer.initTexture(t);
            await new Promise(requestAnimationFrame); // one upload at a time
        }
    }
    let bytes = 0;
    for (const file of Object.keys(files)) {
        if (!file.endsWith('.wav')) continue;
        const raw = await part(file).arrayBuffer();
        check();
        const [, name, index] = /^(.+)-(\d+)\.wav$/.exec(file);
        const b = unpackWave(raw);
        bytes += b.length * b.numberOfChannels * 4;
        (pack.sounds[name] ||= [])[Number(index)] = b;
    }
    if (bytes !== decoded || !pack.sounds.bed) throw Error('Missing sounds');
    check();
}
// The next floor that has to be fetched, however far up it is: the earlier it starts, the shorter the ride
function fetchAhead(id) {
    const next = LEVELS.slice(id).find(l => l.pack);
    if (next && packBuild[0] !== '@' && next.pack !== floorPack?.name) fetchPack(next.pack, true).catch(() => {});
}
function loadFloorPack(name) {
    const pack = unpacking = { name, materials: {}, textures: [], sounds: {} };
    const timer = setTimeout(() => cancelPack(pack), 180000); // a slow line gets a long ride. A dead one gives up by itself, much sooner
    fetchPack(name).then(blob => unpackFloor(pack, blob)).then(() => {
        if (unpacking !== pack) return;
        unpacking = null;
        floorPack = pack;
        audio.usePack(pack.sounds);
    }).catch(() => cancelPack(pack)).finally(() => clearTimeout(timer));
}
function cancelPack(pack) {
    if (!pack || unpacking !== pack) return;
    unpacking = null;
    delivery?.stop.abort();
    freePack(pack);
}
function leavePack() {
    cancelPack(unpacking);
    if (!floorPack) return;
    audio.usePack(null);
    freePack(floorPack);
    floorPack = null;
}
// ---------- Creatures ----------
// Each body is sculpted from a signed distance field (flesh blended over bone), turned into one
// smooth mesh, shaded with baked occlusion, and then rigged with bones so it can move.
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
function ell(x, y, z, cx, cy, cz, rx, ry, rz) {
    x -= cx; y -= cy; z -= cz;
    const a = Math.hypot(x / rx, y / ry, z / rz), b = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
    return b < 1e-6 ? -Math.min(rx, ry, rz) : a * (a - 1) / b;
}
function limb(x, y, z, ax, ay, az, bx, by, bz, ra, rb) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const t = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
    return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - (ra + (rb - ra) * t);
}
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function noise3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let fx = x - ix, fy = y - iy, fz = z - iz, sum = 0;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    for (let i = 0; i < 8; i++) {
        const a = i & 1, b = i >> 1 & 1, c = i >> 2;
        sum += hash3(ix + a, iy + b, iz + c) * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz);
    }
    return sum;
}

// Surface nets: one vertex per cell the surface passes through
function sculpt(sdf, lo, hi, cell) {
    const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n;
    const at = (i, j, k) => i + nx * (j + ny * k);
    const field = new Float32Array(nx * ny * nz), index = new Int32Array(nx * ny * nz).fill(-1);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
        field[at(i, j, k)] = sdf(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    const pos = [], tris = [];
    const edges = [];
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) edges.push([a, a | b]);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        let sx = 0, sy = 0, sz = 0, count = 0;
        for (const [a, b] of edges) {
            const va = field[at(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2))], vb = field[at(i + (b & 1), j + (b >> 1 & 1), k + (b >> 2))];
            if ((va < 0) === (vb < 0)) continue;
            const t = va / (va - vb);
            sx += (a & 1) + t * ((b & 1) - (a & 1));
            sy += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1));
            sz += (a >> 2) + t * ((b >> 2) - (a >> 2));
            count++;
        }
        if (!count) continue;
        index[at(i, j, k)] = pos.length / 3;
        pos.push(lo[0] + (i + sx / count) * cell, lo[1] + (j + sy / count) * cell, lo[2] + (k + sz / count) * cell);
    }
    const quad = (a, b, c, d, flip) => { if (Math.min(a, b, c, d) < 0) return; flip ? tris.push(a, c, b, a, d, c) : tris.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const inside = field[at(i, j, k)] < 0;
        if (inside !== field[at(i + 1, j, k)] < 0) quad(index[at(i, j - 1, k - 1)], index[at(i, j, k - 1)], index[at(i, j, k)], index[at(i, j - 1, k)], !inside);
        if (inside !== field[at(i, j + 1, k)] < 0) quad(index[at(i - 1, j, k - 1)], index[at(i - 1, j, k)], index[at(i, j, k)], index[at(i, j, k - 1)], !inside);
        if (inside !== field[at(i, j, k + 1)] < 0) quad(index[at(i - 1, j - 1, k)], index[at(i, j - 1, k)], index[at(i, j, k)], index[at(i - 1, j, k)], !inside);
    }
    return { pos, tris };
}

const KINDS = {
    stalker:  { skin: [0.40, 0.355, 0.31], gore: 0.9, eye: 1,    mouth: [0.040, 0.030], curve: 0,  hair: 34, cloth: 0x2b2620, glint: 0xffc9a0, rough: 0.62 },
    still:    { skin: [0.58, 0.55, 0.48], gore: 0.1, eye: 0.95, mouth: [0.064, 0.013], curve: 9,  hair: 0,  cracks: true, rough: 0.75 },
    listener: { skin: [0.38, 0.19, 0.155], gore: 1,   eye: 0,    mouth: [0.036, 0.080], curve: 0,  hair: 12, rough: 0.45 },
    // The four legends the class asked for
    silbon:    { skin: [0.31, 0.27, 0.215], gore: 0.35, eye: 1, mouth: [0.03, 0.02], curve: 0, hair: 20, cloth: 0x3a2f22, glint: 0xffb060, rough: 0.8, hat: true, sack: true, height: 1.22 },
    kuchisake: { skin: [0.62, 0.55, 0.50], gore: 0.45, eye: 1.05, ball: true, mouth: [0.074, 0.021], curve: 10, hair: 190, gown: [0.33, 0.045, 0.045], rough: 0.55, mask: true, scissors: true },
    mary:      { skin: [0.55, 0.53, 0.51], gore: 1, eye: 1.15, glint: 0xffffff, mouth: [0.032, 0.036], curve: -3, hair: 170, gown: [0.5, 0.46, 0.42], bloody: true, rough: 0.45 },
    smiling:   { skin: [0.66, 0.60, 0.53], gore: 0.05, eye: 1.2, ball: true, mouth: [0.078, 0.027], curve: 11, hair: 120, gown: [0.07, 0.09, 0.075], rough: 0.5 },
    drowned:  { skin: [0.30, 0.38, 0.375], gore: 0.15, eye: 1.1, mouth: [0.036, 0.034], curve: -4, hair: 150, cloth: 0x5d6b68, glint: 0xdff5f0, rough: 0.42 },
    grudge:   { skin: [0.66, 0.67, 0.66], gore: 0.03, eye: 1.3, dark: true, mouth: [0.034, 0.034], curve: -3, hair: 260, gown: [0.34, 0.335, 0.32], rough: 0.6, pale: true, crawls: true },
    corpse:   { skin: [0.42, 0.42, 0.33], gore: 0.8, eye: 1.25, mouth: [0.042, 0.042], curve: -2, hair: 60, cloth: 0x6d7566, rough: 0.42, eaten: true }, // does not get up
    headless: { skin: [0.5, 0.49, 0.44], gore: 0.7, eye: 1, mouth: [0.04, 0.03], curve: 0, hair: 0, gown: [0.42, 0.42, 0.38], bloody: true, rough: 0.5, headless: true } // neither does she
};
const JOINTS = { // rest pose, in metres
    hips: [0, 1.12, 0], spine: [0, 1.25, -0.01], head: [0, 2.08, 0.05], jaw: [0, 2.10, 0.04],
    armL: [-0.23, 1.86, 0], foreL: [-0.34, 1.34, -0.02], handL: [-0.39, 0.84, 0.05],
    armR: [0.23, 1.86, 0], foreR: [0.34, 1.34, -0.02], handR: [0.39, 0.84, 0.05],
    legL: [-0.11, 1.10, 0], shinL: [-0.13, 0.60, 0.04], legR: [0.11, 1.10, 0], shinR: [0.13, 0.60, 0.04]
};
const PARENT = { spine: 'hips', head: 'spine', jaw: 'head', armL: 'spine', foreL: 'armL', handL: 'foreL', armR: 'spine', foreR: 'armR', handR: 'foreR', legL: 'hips', shinL: 'legL', legR: 'hips', shinR: 'legR' };
const BONES = Object.keys(JOINTS);
// Bone segments used to decide which bone moves which bit of flesh: end point and flesh radius
const SEGMENTS = [
    ['hips', [0, 1.2, 0], 0.11], ['spine', [0, 1.9, -0.02], 0.14], ['head', [0, 2.3, 0.05], 0.05],
    ...['L', 'R'].flatMap((s, i) => { const m = i ? 1 : -1; return [
        ['arm' + s, JOINTS['fore' + s], 0.035], ['fore' + s, JOINTS['hand' + s], 0.03], ['hand' + s, [m * 0.4, 0.78, 0.05], 0.02],
        ['leg' + s, JOINTS['shin' + s], 0.055], ['shin' + s, [m * 0.14, 0.05, 0.02], 0.035]]; })
];

function bodyField(x, y, z) {
    const ax = Math.abs(x);
    const ribs = smooth(1.42, 1.5, y) * (1 - smooth(1.8, 1.86, y)) * smooth(-0.09, -0.02, z);
    let d = ell(ax, y, z, 0, 1.66, -0.01, 0.165, 0.25, 0.115) - 0.0105 * ribs * smooth(0.012, 0.04, ax) * (Math.pow(0.5 + 0.5 * Math.sin(y * 112 + ax * 26 - z * 22), 1.6) - 0.45);
    d = smax(d, -ell(ax, y, z, 0, 1.4, 0.13, 0.1, 0.13, 0.085), 0.05); // starved hollow under the ribs
    d = smin(d, limb(ax, y, z, 0, 1.46, -0.02, 0, 1.2, -0.01, 0.07, 0.075), 0.08);
    d = smin(d, ell(ax, y, z, 0, 1.13, 0, 0.145, 0.085, 0.085), 0.05);
    d = smin(d, limb(ax, y, z, 0.05, 1.17, 0.05, 0.13, 1.2, 0.02, 0.022, 0.028), 0.02);                       // hip bones
    d = smin(d, limb(ax, y, z, 0, 1.12, -0.07, 0, 1.96, -0.11, 0.024, 0.022) - 0.007 * Math.sin(y * 95), 0.025); // spine
    d = smin(d, limb(ax, y, z, 0.05, 1.6, -0.11, 0.15, 1.82, -0.1, 0.022, 0.026), 0.03);                       // shoulder blades
    d = smin(d, limb(ax, y, z, 0.02, 1.875, 0.075, 0.22, 1.9, 0.01, 0.014, 0.018), 0.018);                     // collar bones
    d = smin(d, limb(ax, y, z, 0, 1.84, -0.03, 0, 2.12, 0.04, 0.045, 0.04), 0.04);                             // neck
    d = smin(d, limb(ax, y, z, 0.035, 1.88, 0.06, 0.045, 2.1, 0.07, 0.012, 0.014), 0.016);
    let arm = limb(ax, y, z, 0.23, 1.86, 0, 0.34, 1.34, -0.02, 0.046, 0.026);
    arm = smin(arm, ell(ax, y, z, 0.285, 1.62, 0.012, 0.034, 0.11, 0.034), 0.03);
    arm = smin(arm, ell(ax, y, z, 0.34, 1.34, -0.025, 0.036, 0.04, 0.038), 0.02);
    arm = smin(arm, limb(ax, y, z, 0.34, 1.34, -0.02, 0.39, 0.82, 0.05, 0.034, 0.019), 0.02);
    d = smin(d, arm, 0.04);
    let leg = limb(ax, y, z, 0.11, 1.1, 0, 0.13, 0.6, 0.04, 0.066, 0.038);
    leg = smin(leg, ell(ax, y, z, 0.13, 0.6, 0.05, 0.043, 0.05, 0.046), 0.02);
    leg = smin(leg, limb(ax, y, z, 0.13, 0.6, 0.04, 0.14, 0.08, -0.02, 0.036, 0.022), 0.025);
    leg = smin(leg, ell(ax, y, z, 0.135, 0.42, -0.012, 0.034, 0.12, 0.042), 0.03);
    leg = smin(leg, limb(ax, y, z, 0.14, 0.05, -0.04, 0.16, 0.025, 0.2, 0.034, 0.02), 0.03);
    d = smin(d, leg, 0.035);
    return d + (noise3(x * 26, y * 14, z * 26) - 0.5) * 0.009 + (noise3(x * 50, y * 9, z * 50) - 0.5) * 0.008;
}
// What the rats have left: the belly is open, one shin is bare bone, and there are bites out of the neck and thigh
function wounds(x, y, z) {
    const rag = (noise3(x * 30 + 4, y * 30, z * 30) - 0.5) * 0.035;
    return Math.min(ell(x, y, z, 0.005, 1.41, 0.1, 0.12, 0.2, 0.115), ell(x, y, z, 0.055, 1.62, 0.115, 0.1, 0.15, 0.075), ell(x, y, z, 0.05, 1.95, 0.05, 0.045, 0.06, 0.045), ell(x, y, z, -0.12, 0.86, 0.07, 0.055, 0.13, 0.055), ell(x, y, z, 0.31, 1.58, 0.045, 0.04, 0.09, 0.035), ell(x, y, z, -0.14, 0.2, 0, 0.13, 0.27, 0.32)) + rag;
}
const severed = (x, y, z) => 1.955 - y + (noise3(x * 26 + 2, 1, z * 26) - 0.5) * 0.07; // below nought where her head should be
const headlessField = (x, y, z) => smax(bodyField(x, y, z), -severed(x, y, z), 0.008);
const eatenField = (x, y, z) => smax(bodyField(x, y, z), -wounds(x, y, z), 0.012);
function handField(x, y, z) {
    let d = ell(x, y, z, 0, -0.06, 0, 0.036, 0.06, 0.017);
    d = smin(d, limb(x, y, z, 0, 0.03, 0, 0, -0.03, 0, 0.02, 0.02), 0.02);
    for (let i = 0; i < 4; i++) {
        const bx = -0.027 + i * 0.018, L = i === 0 || i === 3 ? 0.88 : 1;
        let f = limb(x, y, z, bx, -0.1, 0, bx * 1.6, -0.1 - 0.095 * L, 0.018, 0.0085, 0.0075);
        f = smin(f, limb(x, y, z, bx * 1.6, -0.1 - 0.095 * L, 0.018, bx * 1.7, -0.1 - 0.17 * L, 0.05, 0.0085, 0.0062), 0.004);
        f = smin(f, limb(x, y, z, bx * 1.7, -0.1 - 0.17 * L, 0.05, bx * 1.6, -0.1 - 0.215 * L, 0.082, 0.0058, 0.0025), 0.003); // nail
        d = smin(d, f, 0.012);
    }
    d = smin(d, limb(x, y, z, 0.028, -0.04, 0.004, 0.062, -0.1, 0.026, 0.012, 0.009), 0.014);
    return smin(d, limb(x, y, z, 0.062, -0.1, 0.026, 0.066, -0.17, 0.058, 0.009, 0.003), 0.004);
}
function makeHeadField(k) {
    const [mw, mh] = k.mouth, my = k.eye ? -0.022 : 0.012;
    const flesh = (x, y, z) => {
        const ax = Math.abs(x);
        let d = ell(ax, y, z, 0, 0.14, -0.005, 0.091, 0.115, 0.112);
        d = smin(d, ell(ax, y, z, 0, 0.035, 0.04, 0.066, 0.115, 0.072), 0.045);
        d = smin(d, limb(ax, y, z, 0.044, 0.045, 0.098, 0.084, 0.06, 0.03, 0.014, 0.012), 0.022);  // cheek bones
        d = smin(d, limb(ax, y, z, 0, 0.108, 0.108, 0.068, 0.104, 0.08, 0.012, 0.012), 0.022);    // brow
        d = smin(d, limb(ax, y, z, 0.066, 0.0, 0.0, 0.018, -0.082, 0.086, 0.018, 0.019), 0.03);   // jaw
        if (!k.ball) d = smax(d, -ell(ax, y, z, 0.082, -0.005, 0.068, 0.02, 0.045, 0.04), 0.03);               // hollow cheeks
        d = smin(d, limb(ax, y, z, 0, 0.09, 0.114, 0, 0.05, 0.127, 0.008, 0.007), 0.016);         // what is left of a nose
        d += (noise3(x * 55, y * 80, z * 55) - 0.5) * 0.004;
        if (!k.eye) d += 0.0025 * Math.sin(y * 260 + ax * 90) * smooth(0.04, 0.09, z) * smooth(0.04, 0.07, y);
        return d;
    };
    const mouth = (x, y, z) => ell(x, y, z, 0, my + k.curve * x * x, 0.105, mw, mh, 0.062);
    const holes = (x, y, z) => {
        const ax = Math.abs(x);
        let h = ell(ax, y, z, 0.008, 0.032, 0.128, 0.006, 0.014, 0.022);
        if (k.eye) h = Math.min(h, ell(ax, y + (ax - 0.037) * 0.25, z, 0.038, 0.076, 0.112, 0.026 * k.eye, 0.027 * k.eye, 0.042));
        return h;
    };
    return { flesh, mouth, holes, my, field: (x, y, z) => smax(smax(flesh(x, y, z), -holes(x, y, z), 0.01), -mouth(x, y, z), 0.008) };
}

const shapeCache = {}, sculptOnce = (name, ...how) => shapeCache[name] = shapeCache[name] || sculpt(...how); // every creature has the same body and hands under its skin
const creatureCache = {};
function creatureParts(kind) {
    if (creatureCache[kind]) return creatureCache[kind];
    const k = KINDS[kind], P = [], N = [], C = [], SI = [], SW = [], T = [];
    const boneId = name => BONES.indexOf(name);

    // place(p) puts a sculpted point in the body; weigh() returns [[bone, weight], ...]
    function add(shape, sdf, cell, place, mirror, weigh, paint) {
        const base = P.length / 3, e = cell * 0.6;
        for (let i = 0; i < shape.pos.length; i += 3) {
            const x = shape.pos[i], y = shape.pos[i + 1], z = shape.pos[i + 2];
            let gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
            const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
            // Occlusion: how much of the space just outside the skin is filled with more flesh
            let ao = 0;
            for (const s of [1.5, 4, 8]) ao += clamp(sdf(x + gx * cell * s, y + gy * cell * s, z + gz * cell * s) / (cell * s), 0, 1) / 3;
            const p = place(mirror ? -x : x, y, z);
            P.push(...p); N.push(mirror ? -gx : gx, gy, gz);
            C.push(...paint(x, y, z, 0.18 + 0.82 * ao * ao, p));
            const w = weigh(x, y, z, p);
            const total = w.reduce((s, q) => s + q[1], 0);
            for (let q = 0; q < 4; q++) { SI.push(w[q] ? boneId(w[q][0]) : 0); SW.push(w[q] ? w[q][1] / total : 0); }
        }
        for (let i = 0; i < shape.tris.length; i += 3) {
            const [a, b, c] = [shape.tris[i], shape.tris[i + 1], shape.tris[i + 2]];
            mirror ? T.push(base + a, base + c, base + b) : T.push(base + a, base + b, base + c);
        }
    }
    const skin = (p, ao, blood) => {
        const blotch = 0.62 + 0.6 * noise3(p[0] * 13 + 7, p[1] * 11, p[2] * 13), pore = 0.86 + 0.28 * noise3(p[0] * 120, p[1] * 120, p[2] * 120);
        const vein = 1 - smooth(0, 0.035, Math.abs(noise3(p[0] * 17, p[1] * 13 + 40, p[2] * 17) - 0.5));
        let c = k.skin.map((v, i) => v * ao * blotch * pore * (1 - vein * (k.cracks ? 0.8 : [0.42, 0.4, 0.22][i])));
        const open = k.headless ? severed : wounds;
        if (k.eaten || k.headless) { // green, then purple, then black, and raw where it is open
            const go = smooth(0.4, 0.7, noise3(p[0] * 7 + 3, p[1] * 5, p[2] * 7)), old = smooth(0.52, 0.72, noise3(p[0] * 9, p[1] * 8 + 11, p[2] * 9)), raw = 1 - smooth(0.004, 0.03, open(...p)), edge = (1 - smooth(0.02, 0.07, open(...p))) * 0.7;
            c = c.map((v, i) => { v += ([0.11, 0.15, 0.06][i] * ao - v) * go * 0.75; v += ([0.085, 0.035, 0.06][i] * ao - v) * old * 0.8; v += ([0.09, 0.02, 0.015][i] * ao - v) * edge; return v + ([0.25, 0.025, 0.02][i] * (0.35 + 0.65 * ao) * (0.6 + 0.8 * noise3(p[0] * 60, p[1] * 25, p[2] * 60)) - v) * raw; });
        }
        const g = clamp(blood * k.gore * smooth(0.3, 0.62, noise3(p[0] * 24, p[1] * 9, p[2] * 24 + 9)) * 1.5, 0, 1);
        const wet = [0.2 * ao, 0.012, 0.01];
        return c.map((v, i) => v + (wet[i] - v) * g);
    };

    // Body
    const field = k.headless ? headlessField : k.eaten ? eatenField : bodyField;
    add(sculptOnce(k.headless ? 'headless' : k.eaten ? 'eaten' : 'body', field, [-0.5, -0.03, -0.24], [0.5, 2.17, 0.3], 0.021), field, 0.021, (x, y, z) => [x, y, z], false,
        (x, y, z) => SEGMENTS.filter(([b]) => !(x > 0.02 && b.endsWith('L')) && !(x < -0.02 && b.endsWith('R')))
            .map(([b, end, r]) => { const j = JOINTS[b]; return [b, 1 / Math.pow(Math.max(0.004, limb(x, y, z, ...j, ...end, r, r)) + 0.012, 3)]; })
            .sort((a, b) => b[1] - a[1]).slice(0, 4),
        (x, y, z, ao, p) => skin(p, ao, Math.max(1 - smooth(0.9, 1.15, y), smooth(1.55, 1.95, y) * smooth(0, 0.08, z)) * 0.8));

    // Hands
    const hand = sculptOnce('hand', handField, [-0.08, -0.33, -0.035], [0.1, 0.05, 0.1], 0.006);
    for (const s of ['L', 'R']) {
        const j = JOINTS['hand' + s], mirror = s === 'R';
        add(hand, handField, 0.006, (x, y, z) => [j[0] + x, j[1] + y, j[2] + z], mirror, () => [['hand' + s, 1]],
            (x, y, z, ao, p) => { const c = skin(p, ao, 0.4 + smooth(-0.12, -0.26, y)); const dark = 1 - 0.75 * smooth(-0.24, -0.3, y); return c.map(v => v * dark); });
    }

    // Head
    if (!k.headless) {
    const H = JOINTS.head, hf = makeHeadField(k);
    const jawWeight = (x, y, z) => smooth(0.008, -0.008, y - (hf.my + k.curve * x * x)) * smooth(-0.005, 0.045, z);
    add(sculpt(hf.field, [-0.13, -0.15, -0.14], [0.13, 0.28, 0.16], 0.006), hf.field, 0.006, (x, y, z) => [x + H[0], y + H[1], z + H[2]], false,
        (x, y, z) => { const w = jawWeight(x, y, z); return [['jaw', w], ['head', 1 - w]]; },
        (x, y, z, ao, p) => {
            const m = hf.mouth(x, y, z), h = hf.holes(x, y, z);
            const c = skin(p, ao, 1 - smooth(0, 0.05, m)), hole = 1 - smooth(-0.002, 0.012, h), gum = 1 - smooth(-0.001, 0.006, m);
            return c.map((v, i) => { v *= 1 - 0.97 * hole; return v + ([0.055, 0.006, 0.006][i] - v) * gum; });
        });

    // Teeth: long, uneven, set along the rim of the mouth
    const [mw, mh] = k.mouth, count = k.eye ? (k.cracks ? 17 : 11) : 15;
    for (const up of [1, -1]) for (let i = 0; i < count; i++) {
        const t = ((i + 0.5) / count * 2 - 1) * 0.93, x = t * mw, y = hf.my + k.curve * x * x + up * Math.sqrt(1 - t * t) * mh;
        let z = 0.2;
        while (z > 0 && hf.flesh(x, y, z) > 0) z -= 0.002;
        const len = (k.cracks ? 0.013 : rand(0.014, 0.03)), w = mw / count * (k.cracks ? 1.05 : 0.8), b = P.length / 3, back = z - 0.006;
        const verts = [[x - w, y, back], [x + w, y, back], [x, y, back + 0.006], [x, y, back - 0.007]];
        const tip = [x + rand(-0.002, 0.002), y - up * len, back + rand(-0.004, 0.003)];
        for (const [v, shade] of [...verts.map(v => [v, 0.45]), [tip, 1]]) {
            P.push(v[0] + H[0], v[1] + H[1], v[2] + H[2]); N.push((v[0] - x) * 60, 0.1, 1);
            C.push(0.66 * shade, 0.57 * shade, 0.38 * shade); SI.push(boneId(up > 0 ? 'head' : 'jaw'), 0, 0, 0); SW.push(1, 0, 0, 0);
        }
        const f = [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4]];
        f.forEach(([p, q, r]) => up < 0 ? T.push(b + p, b + q, b + r) : T.push(b + p, b + r, b + q));
    }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    geo.setIndex(T);

    // Hair and rags are torn strips
    function strips(list, color) {
        const p = [], idx = [], n = [];
        for (const { path, width, side } of list) {
            const b = p.length / 3;
            path.forEach((v, i) => {
                const w = width * (1 - 0.85 * (i / (path.length - 1)) ** 2);
                p.push(v[0] - side[0] * w, v[1], v[2] - side[1] * w, v[0] + side[0] * w, v[1], v[2] + side[1] * w);
                n.push(-side[1], 0.3, side[0], -side[1], 0.3, side[0]);
                if (i) { const a = b + i * 2; idx.push(a - 2, a - 1, a, a - 1, a + 1, a); }
            });
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
        g.setIndex(idx);
        return { geo: g, mat: new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide }) };
    }
    const hair = [];
    const longHair = k.hair > 100;
    for (let i = 0; i < k.hair; i++) {
        const a = rand(-Math.PI, Math.PI), sx = Math.sin(a), sz = Math.cos(a);
        if (sz > 0.75 && sx > 0.05 && sx < 0.6) continue; // one eye always shows through
        if (k.gown && sz > 0.72 && Math.random() < (k.crawls ? 0.93 : 0.96)) continue; // parted, so the face shows
        const len = k.crawls ? rand(0.45, 0.85) : longHair ? rand(0.3, 0.55) : rand(0.03, 0.26), path = [], from = rand(0, 0.5);
        for (let s = 0; s <= 9; s++) { // over the skull, then straight down
            const t = s / 9, over = Math.min(1, t * 2.4), a2 = from + over * (1.65 - from), drop = Math.max(0, t - 0.42) / 0.58 * len;
            path.push([sx * Math.sin(a2) * 0.099 + rand(-0.004, 0.004), 0.14 + Math.cos(a2) * 0.122 - drop, -0.004 + sz * Math.sin(a2) * 0.122 + rand(-0.004, 0.004)]);
        }
        hair.push({ path, width: rand(0.002, longHair ? 0.016 : 0.004), side: [sz, -sx] });
    }
    // The same hair for a head that hangs upside down: it falls past the crown
    const fallen = [];
    if (k.crawls) for (let i = 0; i < k.hair; i++) {
        const a = rand(-Math.PI, Math.PI), sx = Math.sin(a), sz = Math.cos(a), path = [], from = rand(0.7, 1.75), len = rand(0.26, 0.5);
        if (sz > 0.7 && (from > 1.1 || Math.random() < 0.6)) continue; // off the face
        for (let s = 0; s <= 9; s++) { const t = s / 9, flare = 1 + 0.5 * t; path.push([sx * Math.sin(from) * 0.105 * flare + rand(-0.005, 0.005), 0.14 + Math.cos(from) * 0.125 + t * len, -0.004 + sz * Math.sin(from) * 0.126 * flare + rand(-0.005, 0.005)]); }
        fallen.push({ path, width: rand(0.004, 0.016), side: [sz, -sx] });
    }
    const rags = [];
    if (k.cloth) for (let i = 0; i < 34; i++) {
        const a = i / 34 * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a), len = rand(0.18, 0.62), path = [];
        for (let s = 0; s <= 5; s++) { const t = s / 5; path.push([sx * (0.155 + t * 0.05) + rand(-0.008, 0.008), 0.09 - len * t, sz * (0.105 + t * 0.07) + rand(-0.01, 0.01)]); }
        rags.push({ path, width: rand(0.018, 0.034), side: [sz, -sx] });
    }
    // Long dress with folds, stained towards the hem
    let gown = null;
    if (k.gown) {
        const p = [], c = [], idx = [], R = 40, S = 80;
        const prof = [[0.77, 0.08], [0.72, 0.185], [0.6, 0.198], [0.4, 0.185], [0.17, 0.125], [0.02, 0.18], [-0.3, 0.24], [-0.7, 0.32], [-1.02, 0.38]];
        for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
            const t = i / R * (prof.length - 1), q = Math.min(prof.length - 2, Math.floor(t)), f = smooth(0, 1, t - q), a = j / S * Math.PI * 2;
            const y0 = prof[q][0] + (prof[q + 1][0] - prof[q][0]) * (t - q), y = k.crawls && y0 < 0 ? y0 * 0.72 : y0, low = smooth(0.1, -1, y);
            const fold = 1 + low * (0.13 * Math.sin(a * 11 + y * 2) + 0.06 * Math.sin(a * 23 - y * 5)) + 0.03 * noise3(Math.cos(a) * 4 + 9, y * 6, Math.sin(a) * 4 + 9);
            const r = (prof[q][1] + (prof[q + 1][1] - prof[q][1]) * f) * fold, hem = i === R ? 0.09 * noise3(Math.cos(a) * 9 + 20, 3, Math.sin(a) * 9 + 20) : 0;
            p.push(Math.sin(a) * r, y + hem, Math.cos(a) * r * (0.8 + 0.28 * smooth(0.22, 0.5, y)) + 0.015 * smooth(0.2, 0.5, y));
            const dirt = 1 - 0.7 * low * noise3(Math.cos(a) * 3 + 5, y * 5, Math.sin(a) * 3 + 5), red = k.bloody ? smooth(0.5, 0.62, noise3(Math.cos(a) * 5 + 30, y * 2, Math.sin(a) * 5 + 30)) : 0;
            const shade = dirt * (0.55 + 0.45 * smooth(0.86, 1.1, fold));
            c.push(...k.gown.map((v, n) => { const u = v * shade; return u + ([0.2, 0.008, 0.008][n] - u) * red; }));
            if (i && j) { const b = i * (S + 1) + j; idx.push(b - S - 2, b - 1, b, b - S - 2, b, b - S - 1); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        g.setIndex(idx); g.computeVertexNormals();
        gown = { geo: g, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, skinning: Boolean(k.crawls) }) };
        if (k.crawls) { // this dress has to bend with her back and her knees
            const gi = [], gw = [];
            for (let i = 0; i < p.length; i += 3) {
                const x = p[i], y = p[i + 1], up = smooth(0.02, 0.24, y), leg = smooth(0.02, -0.16, y), shin = smooth(-0.4, -0.64, y) * leg, r = smooth(-0.13, 0.13, x);
                const w = [['spine', up], ['hips', Math.max(0, 1 - up - leg)], ['legL', (leg - shin) * (1 - r)], ['legR', (leg - shin) * r], ['shinL', shin * (1 - r)], ['shinR', shin * r]].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((s, q) => s + q[1], 0);
                for (const [n, v] of w) { gi.push(boneId(n)); gw.push(v / sum); }
                p[i + 1] += JOINTS.hips[1];
            }
            g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
            g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(gi, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(gw, 4));
        }
    }
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: k.rough, metalness: 0.02, skinning: true, side: THREE.DoubleSide });
    // Pores, wrinkles and sinew too fine for the mesh are added per pixel
    material.extensions = { derivatives: true };
    material.onBeforeCompile = sh => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
            varying vec3 vRest;
            float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
            float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
                return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                           mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
            float skinHeight(vec3 p){ return n3(p * vec3(95.0, 24.0, 95.0)) * 0.0042 + abs(n3(p * 70.0) - 0.5) * 0.005 + n3(p * 260.0) * 0.0011; }`)
            .replace('#include <color_fragment>', `#include <color_fragment>
            float sk = skinHeight(vRest);
            diffuseColor.rgb *= 0.5 + 105.0 * sk;`)
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (n3(vRest * 34.0) - 0.5) * 0.5, 0.2, 1.0);')
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
            vec3 r1 = cross(py, normal), r2 = cross(normal, px);
            float det = dot(px, r1);
            vec3 bump = sign(det) * (dFdx(sk) * r1 + dFdy(sk) * r2);
            normal = normalize(abs(det) * normal - bump * 0.8);`);
    };
    if (k.pale) { material.emissive.set(0x23262a); gown.mat.emissive.set(0x121315); } // just enough to find her in the dark
    return creatureCache[kind] = { geo, material, gown, fallen: fallen.length ? strips(fallen, 0x060606) : null, hair: hair.length ? strips(hair, 0x080808) : null, rags: rags.length ? strips(rags, k.cloth) : null };
}

const PROP = {
    eyeball: new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.12, emissive: 0x3a3630 }), black: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.25 }),
    straw: surface(0.2, (g, w) => { g.fillStyle = '#6e5a34'; g.fillRect(0, 0, w, w); for (let i = 0; i < 1500; i++) { g.fillStyle = pick(['rgba(30,20,6,0.5)', 'rgba(170,140,80,0.4)']); g.fillRect(rand(0, w), rand(0, w), rand(10, 40), 1.5); } }),
    sack: surface(0.3, (g, w) => { plain('#4d3f2c')(g, w); stains(g, w, 8, 'rgba(60,8,6,0.7)'); }), bone: new THREE.MeshStandardMaterial({ color: 0xb8ab8c, roughness: 0.7 }),
    mask: new THREE.MeshStandardMaterial({ color: 0xcfd4d2, roughness: 0.9, side: THREE.DoubleSide })
};

class Creature {
    constructor(kind) {
        this.kind = kind;
        this.group = new THREE.Group();
        const parts = creatureParts(kind), k = KINDS[kind];
        this.bones = {};
        const list = BONES.map(name => {
            const b = this.bones[name] = new THREE.Bone(), j = JOINTS[name], o = PARENT[name] ? JOINTS[PARENT[name]] : [0, 0, 0];
            b.position.set(j[0] - o[0], j[1] - o[1], j[2] - o[2]);
            if (PARENT[name]) this.bones[PARENT[name]].add(b);
            return b;
        });
        const mesh = this.mesh = new THREE.SkinnedMesh(parts.geo, parts.material);
        mesh.add(this.bones.hips);
        mesh.updateMatrixWorld(true);
        mesh.bind(new THREE.Skeleton(list));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false; // the bones move it outside its rest-pose bounds
        this.group.add(mesh);
        this.group.userData.creature = true;
        for (const [part, bone] of [[parts.hair, 'head'], [parts.fallen, 'head'], [parts.rags, 'hips'], [parts.gown, 'hips']]) {
            if (!part) continue;
            const bends = k.crawls && part === parts.gown, m = bends ? new THREE.SkinnedMesh(part.geo, part.mat) : new THREE.Mesh(part.geo, part.mat);
            m.frustumCulled = false;
            if (part === parts.hair) this.hair = m;
            if (part === parts.fallen) this.hairDown = m;
            if (bends) { this.group.add(m); m.castShadow = true; m.bind(mesh.skeleton, mesh.bindMatrix); } else this.bones[bone].add(m);
        }
        if (k.glint) {
            this.glint = new THREE.MeshBasicMaterial({ color: k.glint });
            for (const s of [-1, 1]) {
                const eye = new THREE.Mesh(new THREE.SphereGeometry(kind === 'drowned' ? 0.013 : 0.0055, 10, 8), this.glint);
                eye.position.set(s * 0.036, 0.074, 0.084);
                this.bones.head.add(eye);
            }
        }
        const add = (bone, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; this.bones[bone].add(m); return m; };
        if (k.ball) for (const s of [-1, 1]) { // wide, wet, unblinking
            add('head', new THREE.SphereGeometry(0.0205, 16, 12), PROP.eyeball, s * 0.038, 0.076, 0.082);
            add('head', new THREE.SphereGeometry(0.0062, 10, 8), PROP.black, s * 0.036, 0.075, 0.1);
        }
        if (k.dark) for (const s of [-1, 1]) add('head', new THREE.SphereGeometry(0.023, 16, 12), PROP.black, s * 0.038, 0.076, 0.076); // black from lid to lid
        if (k.hat) {
            const brim = add('head', new THREE.CylinderGeometry(0.33, 0.36, 0.012, 40, 1), PROP.straw, 0, 0.19, -0.01);
            const v = brim.geometry.attributes.position; // sag and fray the brim
            for (let i = 0; i < v.count; i++) { const r = Math.hypot(v.getX(i), v.getZ(i)); if (r > 0.1) { const a = Math.atan2(v.getZ(i), v.getX(i)), n = 0.9 + 0.18 * noise3(Math.cos(a) * 6 + 8, 1, Math.sin(a) * 6 + 8); v.setXYZ(i, v.getX(i) * n, v.getY(i) - 0.035 * Math.sin(a * 3), v.getZ(i) * n); } }
            brim.geometry.computeVertexNormals();
            brim.rotation.x = 0.12;
            add('head', new THREE.CylinderGeometry(0.09, 0.125, 0.15, 24), PROP.straw, 0, 0.26, -0.01).rotation.x = 0.08;
            add('head', new THREE.CylinderGeometry(0.128, 0.128, 0.025, 24), PROP.black, 0, 0.205, -0.01);
        }
        if (k.sack) { // his father's bones
            const sack = add('spine', new THREE.SphereGeometry(0.27, 28, 22), PROP.sack, 0.1, 0.32, -0.36), v = sack.geometry.attributes.position;
            for (let i = 0; i < v.count; i++) { const x = v.getX(i), y = v.getY(i), z = v.getZ(i), n = 0.78 + 0.5 * noise3(x * 11 + 5, y * 8 + 5, z * 11 + 5); v.setXYZ(i, x * n, y * n * 1.35, z * n); }
            sack.geometry.computeVertexNormals();
            for (const [x, y, z, r] of [[0.05, 0.68, -0.3, 0.3], [0.16, 0.7, -0.38, -0.4], [0.1, 0.72, -0.34, 0.05]]) {
                add('spine', new THREE.CylinderGeometry(0.014, 0.017, 0.34, 8), PROP.bone, x, y, z).rotation.z = r;
                add('spine', new THREE.SphereGeometry(0.026, 10, 8), PROP.bone, x - Math.sin(r) * 0.17, y + Math.cos(r) * 0.17, z);
            }
        }
        if (k.mask) { this.mask = add('head', new THREE.SphereGeometry(0.1, 24, 14, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.32, Math.PI * 0.38), PROP.mask, 0, -0.012, 0.026); this.mask.scale.set(0.98, 0.95, 1.13); }
        if (k.scissors) for (const s of [-1, 1]) {
            const blade = add('handR', new THREE.ConeGeometry(0.016, 0.34, 4), MAT.steel, s * 0.017, -0.34, 0.07);
            blade.rotation.set(Math.PI - 0.25, 0, s * 0.09); blade.scale.z = 0.3;
            add('handR', new THREE.TorusGeometry(0.03, 0.006, 6, 16), PROP.black, s * 0.028, -0.15, 0.03);
        }
        this.setSize(1);
        this.phase = 0; this.clock = 0; this.nextTwitch = 0; this.twitch = [0, 0, 0]; this.jaw = 0; this.reach = 0;
        this.statue = 0;
        this.pose(0, 0);
    }

    setSize(s) { this.group.scale.setScalar(s * (KINDS[this.kind].height || 1)); }

    // Moves in hard little steps, like film with frames missing
    animate(dt, moved, { reach = 0, jaw = 0.1, frozen = false } = {}) {
        this.phase += moved * 2.5;
        this.reach += (reach - this.reach) * Math.min(1, dt * 7);
        this.jaw += (jaw - this.jaw) * Math.min(1, dt * 14);
        this.clock += dt;
        if (frozen) return;
        this.nextTwitch -= dt;
        if (this.nextTwitch < 0) {
            const hard = Math.random() < 0.3;
            this.nextTwitch = hard ? 0.07 : rand(0.3, 1.8);
            const s = hard ? 0.75 : 0.2;
            this.twitch = [rand(-s, s) * 0.5, rand(-s, s), rand(-s, s)];
        }
        const frame = Math.floor(this.clock * 13);
        if (frame === this.frame) return;
        this.frame = frame;
        this.pose(this.phase, moved > 0 ? 1 : 0);
    }

    pose(ph, going) {
        const b = this.bones, crawl = this.kind === 'listener', r = this.reach, j = () => rand(-0.05, 0.05);
        const t = this.twitch, breathe = Math.sin(this.clock * 1.9) * 0.03;
        b.hips.position.y = (crawl ? 0.88 : 1.12 - 0.04 * r) + going * Math.abs(Math.sin(ph)) * 0.03;
        b.hips.rotation.set(0, 0, going * Math.sin(ph) * 0.06);
        const lean = crawl ? 1.12 : 0.16 + r * 0.3;
        b.spine.rotation.set(lean + breathe, going * Math.sin(ph) * 0.12, j() * 0.5);
        b.head.rotation.set(-lean * 0.92 + 0.08 + t[0], t[1], t[2] + (this.kind === 'still' ? 0.22 : 0));
        b.jaw.rotation.x = this.jaw * (crawl ? 0.95 : 0.8) + Math.random() * 0.04;
        ['L', 'R'].forEach((s, i) => {
            const m = i ? 1 : -1, w = Math.sin(ph + i * Math.PI) * going, up = Math.max(0, Math.cos(ph + i * Math.PI)) * going;
            if (crawl) {
                b['leg' + s].rotation.set(-0.95 - w * 0.45, 0, m * 0.35);
                b['shin' + s].rotation.x = 1.5 + up * 0.5;
                b['arm' + s].rotation.set(-1.25 + w * 0.5 - r * 0.9, 0, m * 0.4);
                b['fore' + s].rotation.x = -0.35 - up * 0.5;
                b['hand' + s].rotation.x = -0.6;
            } else {
                b['leg' + s].rotation.set(-0.08 - w * (0.5 + 0.2 * r), 0, m * 0.03);
                b['shin' + s].rotation.x = 0.16 + up * 0.75;
                b['arm' + s].rotation.set(-lean + w * 0.35 * (1 - r) - r * 1.35 + j(), 0, m * (0.05 - r * 0.12));
                b['fore' + s].rotation.x = -0.22 - r * 0.45 + j();
                b['hand' + s].rotation.x = -0.1 + r * 0.9 + j() * 2;
            }
        });
    }

    // The Still One is found in a different position every time you look back
    strike(near) {
        const b = this.bones, n = near ? 2 : Math.floor(rand(0, 5));
        this.reach = near ? 1 : 0; this.jaw = near ? 0.75 : 0.05;
        this.twitch = [0, 0, 0];
        this.pose(rand(0, 6), n === 4 ? 1 : 0);
        for (const [s, m] of [['L', -1], ['R', 1]]) {
            if (n === 1) { b['arm' + s].rotation.set(-0.75, 0, -m * 0.35); b['fore' + s].rotation.x = -2.05; b['hand' + s].rotation.x = 0.1; } // hiding its face
            if (n === 3) { b['arm' + s].rotation.set(-0.2, 0, m * 1.35); b['fore' + s].rotation.x = -0.3; }                                  // arms spread
        }
        b.head.rotation.z = pick([-0.9, -0.4, 0.15, 0.5, 1.0]);
        if (n === 0) b.head.rotation.x = -0.5;
    }
}
// ---------- The boy in the corner ----------
// He stands with his face to the wall, in a wet nightshirt, and something black runs out of him onto a dead rat. You hear it first. Do not put your light on him
// He runs away once. Then he comes back, and stands behind you with his mouth open. He follows the light, and every click of it brings him closer
const BOY_GAPS = [8, 6, 4.4, 3.1, 2, 1.15]; // metres behind you, one step for each click
function layBoy(w, start) {
    const f = w.takeFace(f => !f.outer && dist2(f, start) > 13) || w.takeFace(farFrom(start, 11)); if (!f) return;
    const m = boyMesh(), g = m.g, x = f.x + f.nx * 0.5, z = f.z + f.nz * 0.5, yaw = Math.atan2(-f.nx, -f.nz);
    g.position.set(x, 0, z); g.rotation.y = yaw; w.add(g); m.setMouth(0.12); m.head.rotation.x = 0.3; g.updateMatrixWorld(true);
    const lip = m.head.localToWorld(m.face.clone().add(new THREE.Vector3(0, -0.05, 0.02))), top = lip.y; // it comes out of his mouth
    const black = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 0.08 });
    const X = lip.x, Z = lip.z, stream = w.add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.013, 1, 7).translate(0, -0.5, 0), black)); stream.position.set(X, top, Z); stream.scale.y = top - 0.05;
    const pool = w.add(new THREE.Mesh(new THREE.CircleGeometry(0.42, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 0.05 }))), v = pool.geometry.attributes.position; pool.position.set(X + f.nx * 0.2, 0.012, Z + f.nz * 0.2); for (let i = 1; i < v.count; i++) { const k = 0.72 + 0.5 * noise3(v.getX(i) * 6 + 9, 1, v.getZ(i) * 6 + 9); v.setX(i, v.getX(i) * k); v.setZ(i, v.getZ(i) * k); }
    const parts = ratParts(1), rat = new THREE.Group(); for (const [geo, mat, y, zz] of [[parts.body, RAT_MAT.hide, 0, 0], [parts.tail, RAT_MAT.bare, 0.048, -0.112]]) { const pale = mat.clone(); pale.color.multiplyScalar(2.6); const m = new THREE.Mesh(geo, pale); m.position.set(0, y, zz); rat.add(m); }
    rat.rotation.set(0, rand(0, 6), 1.55); rat.position.set(X + f.nx * 0.1, 0.07, Z + f.nz * 0.1); rat.scale.setScalar(1.7); // grey, so it shows in the black
    w.add(rat);
    w.boy = { m, p: g.position, state: 'pour', t: 0, yaw, stream, pour: 0, seed: rand(0, 9), turn: 0 };
}
function updateBoy(dt) {
    const e = world.boy; if (!e || e.state === 'gone') return;
    const m = e.m, g = m.g, d = dist2(e.p, pos); e.t += dt;
    if (escape) { g.visible = e.stream.visible = false; e.state = 'gone'; if (e.sound) { audio.fade(e.sound.g, 0, 0.1); e.sound.s.stop(audio.ctx.currentTime + 0.6); e.sound = null; } return; }
    g.visible = d < 26 && e.state !== 'away'; e.stream.visible = g.visible && e.state === 'pour'; e.stream.scale.x = e.stream.scale.z = 0.8 + 0.3 * noise3(clock * 14, e.seed, 1);
    if (e.state === 'pour' || e.state === 'turn') {
        const on = e.state === 'turn' ? smooth(0.5, 1.9, e.t) : 0, open = e.state === 'turn' ? smooth(1.7, 4.1, e.t) : 0, sway = Math.sin(clock * 0.8 + e.seed) * 0.02, jerk = on > 0 && on < 1 ? Math.floor(on * 9) / 9 : on; // it turns in clicks
        g.rotation.z = sway * 0.6; m.armL.rotation.x = m.armR.rotation.x = -sway; m.legL.rotation.x = m.legR.rotation.x = 0;
        m.head.rotation.set(0.3 * (1 - on) - open * 0.14, e.turn * jerk, on * 0.12 + open * Math.sin(clock * 39) * 0.02); m.setMouth(e.state === 'pour' ? 0.12 : lerp(0.12, 1, open)); // wider, and wider
    }
    if (gameState !== 'playing' || phase !== 'play') return;
    if (e.state === 'pour') {
        if (audio.ctx && d < 15 && (e.pour -= dt) < 0) { e.pour = 2.2; e.sound = audio.play('pour', { out: audio.at(e.p.x, e.p.z, 0.2), vol: 1.3, rate: rand(0.94, 1.06) }); }
        const me = P;
        for (const q of standing()) { usePlayer(q); const n = dist2(e.p, pos); if (n < 1.3 || n < 11 && P.light && P.flashFail <= 0 && facing(e.p) > 0.96 && world.clear(e.p.x, e.p.z, pos.x, pos.z)) { const a = Math.atan2(pos.x - e.p.x, pos.z - e.p.z) - e.yaw; e.turn = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(e.turn) < 0.4) e.turn = 0.4; e.state = 'turn'; e.t = 0; e.who = P; e.from = { x: pos.x, z: pos.z }; if (e.sound) audio.fade(e.sound.g, 0, 0.04); audio.hush(4.5); break; } }
        usePlayer(me);
    } else if (e.state === 'turn') {
        const out = () => audio.at(e.p.x, e.p.z, 1.1);
        if (!e.crack && e.t > 0.5) { e.crack = true; for (let i = 0; i < 4; i++) audio.play('bones', { out: out(), vol: 1.2, rate: rand(1, 1.4), delay: i * 0.33 }); }
        if (!e.croak && e.t > 1.9) { e.croak = true; const me = P; usePlayer(e.who); fright(46, 1.6); P.sanity = Math.max(1, P.sanity - 8); usePlayer(me); audio.play('creakDoor', { out: out(), vol: 0.9, rate: 0.6 }); audio.play('idle_grudge', { out: out(), vol: 1.4, rate: 1.35 })?.s.stop(audio.ctx.currentTime + 2.4); }
        if (e.t > 4.4) {
            e.state = 'flee'; e.t = 0; g.rotation.z = 0; audio.play('boyScream', { out: out(), vol: 1.7 });
            const away = [...world.spots].filter(s => world.nearestCell(s.x, s.z) >= 0).sort((a, c) => dist2(c, e.from) - dist2(a, e.from)).slice(0, 12).sort((a, c) => dist2(a, e.p) - dist2(c, e.p))[0]; e.home = away; e.field = away && world.field(away.x, away.z);
            for (const f of world.fixtures) if (!calm && !f.always && dist2(f, e.p) < 9) f.out = rand(0.3, 1);
        }
    } else if (e.state === 'away') {
        if ((e.wait -= dt) < 0) boyReturns(e);
    } else if (e.state === 'stalk') stalkBoy(e, dt);
    else {
        const to = e.field && world.follow(e.field, e.p.x, e.p.z, 5) || e.home || e.p, dx = to.x - e.p.x, dz = to.z - e.p.z, l = Math.hypot(dx, dz) || 1, step = Math.min(l, 7.4 * dt);
        e.p.x += dx / l * step; e.p.z += dz / l * step; world.push(e.p, 0.3); const a = Math.atan2(dx, dz) - g.rotation.y; g.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 14); e.run = (e.run || 0) + step * 5; const w = Math.sin(e.run); m.legL.rotation.x = w * 0.8; m.legR.rotation.x = -w * 0.8; m.armL.rotation.x = -w * 0.7; m.armR.rotation.x = w * 0.7; m.head.rotation.y *= Math.exp(-dt * 5); g.position.y = Math.abs(Math.cos(e.run)) * 0.03;
        if ((e.foot = (e.foot || 0) + step) > 0.62) { e.foot = 0; audio.play('stepGoo', { out: audio.at(e.p.x, e.p.z, 0.1), vol: 1.1, rate: rand(1.3, 1.6) }); } // small bare wet feet
        if (e.t > 6 || e.t > 0.7 && !world.clear(e.p.x, e.p.z, pos.x, pos.z) || l < 0.1) { e.state = 'away'; e.wait = rand(9, 15) + (e.visits ? 25 : 0); g.visible = false; if (d < 25) after(1.2, () => audio.play('childLaugh', { out: audio.at(e.p.x, e.p.z, 1), vol: 0.8, rate: 0.85 })); }
    }
}
function boyPlace(gap) { // a free place that far behind the player, or as near to it as the walls allow
    let best = null;
    for (const off of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) {
        const a = P.yaw + off, at = l => ({ x: pos.x + Math.sin(a) * l, z: pos.z + Math.cos(a) * l }); let l = 0.7;
        while (l < gap) { const p = at(l + 0.1); if (world.blocked(p.x, p.z, 0.3) || !sees(p, pos)) break; l += 0.1; }
        if (l >= 0.95 && (!best || l > best.l + 0.4)) best = { ...at(l), l };
    }
    return best;
}
const boySeen = e => !P.hidden && dist2(e.p, pos) < 20 && onScreen(e.p, 0.2) && sees(e.p, pos);
function boyFaces(e) { // he looks up at you, with his mouth as wide as it goes
    const m = e.m, g = m.g, d = dist2(e.p, pos);
    g.position.y = 0; g.rotation.set(0, Math.atan2(pos.x - e.p.x, pos.z - e.p.z), 0);
    m.armL.rotation.x = m.armR.rotation.x = m.legL.rotation.x = m.legR.rotation.x = 0;
    m.head.rotation.set(-0.14 - 0.35 * smooth(4, 1, d), 0, 0.12 + Math.sin(clock * 39) * 0.02); m.setMouth(1);
}
function boyReturns(e) {
    const up = standing(), me = P; if (!up.length) return;
    usePlayer(up.includes(e.who) ? e.who : pick(up)); e.who = P;
    const spot = !P.hidden && P.light && !P.question && !hunters.some(h => h.state === 'chase') && boyPlace(BOY_GAPS[0]);
    if (spot && spot.l > 2.5) {
        e.p.set(spot.x, 0, spot.z); Object.assign(e, { state: 'stalk', t: 0, click: 0, near: 0, met: false, stare: 0, breath: 0.8, foot: 0, steer: null, pathTimer: 0, stepped: 0, body: { group: e.m.g }, path: e.path || new Int32Array(world.gw * world.gd) });
        e.visits = (e.visits || 0) + 1; e.m.g.visible = true; boyFaces(e);
    } else e.wait = 1;
    usePlayer(me);
}
function boyLight() { // somebody clicked their flashlight
    const e = world?.boy; if (!e || escape || hushed || gameState !== 'playing' || phase !== 'play') return;
    if (e.state === 'away') { e.wait -= 3; return; } // he saw that
    if (e.state !== 'stalk' || e.who !== P) return;
    e.click = Math.min(BOY_GAPS.length - 1, e.click + 1); if (P.hidden) return; // he waits outside, but he has counted
    const gap = BOY_GAPS[e.click], d = dist2(e.p, pos);
    if (boySeen(e)) { if (d > gap) { const x = pos.x + (e.p.x - pos.x) / d * gap, z = pos.z + (e.p.z - pos.z) / d * gap; if (!world.blocked(x, z, 0.25)) { e.p.x = x; e.p.z = z; } } } // straight at you, in the blink of the light
    else { const s = boyPlace(gap); if (s) { e.p.x = s.x; e.p.z = s.z; } }
    e.steer = null; e.pathTimer = 0; boyFaces(e);
    audio.play('stepGoo', { out: audio.at(e.p.x, e.p.z, 0.1), vol: 1.3, rate: 1.4 });
}
function stalkBoy(e, dt) {
    const me = P; if (e.who.state !== 'up') { e.state = 'away'; e.wait = 6; e.m.g.visible = false; return; }
    usePlayer(e.who);
    const gap = BOY_GAPS[e.click], out = () => audio.at(e.p.x, e.p.z, 1.1); let d = dist2(e.p, pos);
    e.m.g.visible = d < 26;
    if (boySeen(e)) { // he never moves while you look at him
        boyFaces(e);
        if (!e.met) { e.met = true; fright(d < 3 ? 48 : 38, 1.2); P.sanity = Math.max(1, P.sanity - 5); audio.play('bones', { out: out(), vol: 1.1, rate: 1.2 }); }
        if (e.click === BOY_GAPS.length - 1 && d < 2.2 && (e.stare += dt) > 1.3) { // right behind you, and you turned round
            fright(50, 1.6); P.sanity = Math.max(1, P.sanity - 10); P.flashFail = Math.max(P.flashFail, 0.7);
            audio.play('boyScream', { out: out(), vol: 1.8 });
            const away = world.spots.filter(s => dist2(s, pos) > 12 && world.nearestCell(s.x, s.z) >= 0).sort((a, c) => sees(a, pos) - sees(c, pos) || dist2(a, e.p) - dist2(c, e.p))[0]; e.home = away; e.field = away && world.field(away.x, away.z); // round a corner, if there is one
            e.state = 'flee'; e.t = 0;
        }
    } else if (!P.hidden) {
        if (P.light && d > gap + 0.4) { // the light pulls him along. In the dark he loses you
            if (d > 18) { const s = boyPlace(BOY_GAPS[0]); if (s && s.l > gap) { e.p.x = s.x; e.p.z = s.z; e.steer = null; } }
            const own = e.field; e.field = e.path; const step = Hunter.prototype.walkTo.call(e, pos, Math.min(7.2, 2.5 + (d - gap) * 2), dt); e.field = own;
            boyFaces(e);
            e.run = (e.run || 0) + step * 5; const w = Math.sin(e.run) * 0.5; e.m.legL.rotation.x = w; e.m.legR.rotation.x = -w;
            if ((e.foot += step) > 0.62) { e.foot = 0; audio.play('stepGoo', { out: audio.at(e.p.x, e.p.z, 0.1), vol: 0.7, rate: rand(1.3, 1.6) }); }
        } else boyFaces(e);
        if (e.met && facing(e.p) < -0.2) e.met = false; // so that he can frighten you again
    }
    d = dist2(e.p, pos);
    if (d < 9 && (e.breath -= dt) < 0) { e.breath = rand(4, 7); audio.play('idle_grudge', { out: out(), vol: 0.5 + 0.7 * smooth(8, 1, d), rate: 1.35 })?.s.stop(audio.ctx.currentTime + 1.8); }
    usePlayer(me);
}
// All profiles and paint coordinates are in mm. The face is measured from the eye line.
const BOY = (() => {
    const {PI,sin,cos,sqrt,abs,min,max,pow,exp} = Math, tau=2*PI;
    const sat = x=>clamp(x,0,1), bell = x=>exp(-x*x);
    const spot = (x,y,w,h)=>bell(x/w)*bell(y/h);
    const palette={}, mats={}, V=THREE.Vector3;
    const rgb=c=>typeof c==='number' ? palette[c] || (palette[c]=new THREE.Color(c).convertSRGBToLinear().toArray()) : c;
    function mix(c,d,t) {
        c=rgb(c); d=rgb(d);
        return [lerp(c[0],d[0],t),lerp(c[1],d[1],t),lerp(c[2],d[2],t)];
    }
    function tint(c,t) {
        c=rgb(c);
        return [c[0]*t,c[1]*t,c[2]*t];
    }
    function material(name,roughness,extra) {
        mats[name]=new THREE.MeshStandardMaterial(Object.assign({vertexColors:true,side:THREE.DoubleSide,roughness},extra));
    }
    const moving={morphTargets:true,morphNormals:true};
    material('skin',.79,moving);
    material('flesh',.79);
    material('neck',.84,moving);
    material('hair',.37,{metalness:.34});
    material('eye',.22,{metalness:.93});
    material('glint',.29,{emissive:0xb6d1db});
    material('void',1,{...moving,metalness:1});
    material('wet',.29,{...moving,metalness:.57});
    material('enamel',.54,moving);
    material('shirt',.98,moving);
    material('cotton',.98);
    material('stain',.55,{metalness:.74});
    function sample(path,t) {
        let f=sat(t)*(path.length-1), i=min(path.length-2,Math.floor(f));
        f-=i;
        const a=path[max(0,i-1)], b=path[i], c=path[i+1], d=path[min(path.length-1,i+2)];
        return b.map((v,j)=>v+.5*f*(c[j]-a[j]+f*(2*a[j]-5*v+4*c[j]-d[j]+f*(3*(v-c[j])+d[j]-a[j]))));
    }
    const roots={g:[0,0,0],head:[0,896,12],armL:[-105,834,0],armR:[105,834,0],legL:[-54,509,0],legR:[54,509,0]};
    let cache;
    function bake() {
        let seed=7302;
        const rnd=(a=0,b=1)=>lerp(a,b,(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        const batches={}, sides=[-1,1];
        let B;
        function use(part,mat) {
            const key=part+mat;
            B=batches[key] || (batches[key]={part,mat,p:[],c:[],f:[],targets:[]});
        }
        function put(x,y,z,c,...ends) {
            const dy=B.part==='head'?104:0;
            B.p.push(x,y+dy,z);
            c=rgb(c);
            B.c.push(c[0],c[1],c[2]);
            for(let j=0;j<ends.length;j++) {
                const p=ends[j];
                (B.targets[j]||(B.targets[j]=[])).push(p[0],p[1]+dy,p[2]);
            }
        }
        function grid(n,m,loop,draw,flip=false,skip) {
            const stride=loop?n:n+1, start=B.p.length/3;
            for(let j=0;j<=m;j++) for(let i=0;i<stride;i++) {
                draw(i/n,j/m,i,j);
                if(j===m||i===n||skip&&skip(i,j)) continue;
                const a=start+j*stride+i,b=a+1-(i===stride-1?stride:0);
                if(flip) B.f.push(a,a+stride,b,b,a+stride,b+stride);
                else B.f.push(a,b,a+stride,b,b+stride,a+stride);
            }
        }
        function orb(x,y,z,w,h,d,c,n=10,m=6,tilt=0) {
            grid(n,m,true,(u,v)=>{
                const a=tau*u,b=PI*(v-.5),l=sin(a)*cos(b),r=cos(a)*cos(b);
                put(x+w*l,y+h*sin(b)+l*tilt,z+d*r,typeof c==='function'?c(l,sin(b),r):c);
            });
        }
        function tube(path,c,n=7,m=path.length*2) {
            const A=new V(1,0,0),D=new V(),S=new V();
            let p;
            grid(n,m,true,(u,t,i)=>{
                if(!i) {
                    p=sample(path,t);
                    const a=sample(path,t-.002),b=sample(path,t+.002);
                    D.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
                    if(abs(A.dot(D))>.999) A.set(0,0,1);
                    S.crossVectors(A,D).normalize();
                    A.crossVectors(D,S).normalize();
                }
                const l=sin(tau*u)*p[3],r=cos(tau*u)*(p[4]??p[3]);
                put(p[0]+l*A.x+r*S.x,p[1]+l*A.y+r*S.y,p[2]+l*A.z+r*S.z,typeof c==='function'?c(t,u):c);
            },true);
        }

        // Cross sections of the skull, from the chin up to the crown.
        const skull=[[-96,0,66,66],[-93,18,49,79],[-88,32,29,84],[-80,43,8,87],
            [-70,53,-11,88],[-54,61,-32,90],[-40,66,-54,90],[-28,69,-72,89],
            [-14,73,-88,88],[0,75,-96,87],[17,76,-100,91],[35,78,-101,91],
            [55,78,-97,87],[76,72,-86,77],[92,61,-69,63],[103,42,-49,44],[110,0,-6,-6]];
        function section(y) {
            let i=0;
            while(i<skull.length-2 && skull[i+1][0]<y) i++;
            return sample(skull,(i+sat((y-skull[i][0])/(skull[i+1][0]-skull[i][0])))/(skull.length-1));
        }
        function relief(x,y) {
            const l=abs(x),e=l-32;
            let z= -12*spot(e,y,23,16) + 4.3*spot(e,y-15-.05*e,25,7);
            z+=5*spot(l-43,y+18,18,12)-7*spot(l-43,y+43,12,16);
            z+=11*spot(x,y+9,7.5,21)+17*spot(x,y+23,8,7)+10*spot(l-10,y+25,4.8,5);
            z-=3*spot(l-7,y+29,3,2.5);
            z+=2*spot(l-4,y+36,2,7)-2.4*spot(l-16+.5*(y+28),y+38,3,11);
            z+=3*spot(x,y+46,22,10)-2*spot(x,y+64,20,5)+2*spot(x,y+78,20,9);
            return z;
        }
        function depth(x,y,r=section(y)) {
            const p=sat(abs(x)/max(.01,r[1])), c=sqrt(1-p*p);
            const front=lerp((r[2]+r[3])/2,r[3],c);
            return front+smooth(-85,-24,y)*c*p*p*22+relief(x,y)*smooth(0,.55,c);
        }
        function pallor(x,y,z) {
            const e=abs(x)-32,g=noise3(.068*x,.085*y,.08*z), grain=rnd(.91,1.05);
            let c=mix(0x9ca5a4,0xf3eee0,.23+.69*g);
            if(z>24) {
                const d=Math.hypot(e/23,(y+3+.025*e)/18)+.39*(g-.5);
                c=mix(c,0x655968,.97*smooth(1.85,.7,d));
                c=mix(c,0x1a1720,smooth(1.03,.48,d));
                c=mix(c,0x716775,.78*spot(abs(x)-42,y+42,13,18));
                c=mix(c,0x605862,.48*spot(abs(x)-12,y+22,4.5,7));
                c=mix(c,0x827578,.85*spot(x,y+30,16,5));
                c=mix(c,0x53484b,.8*spot(abs(x)-8,y+29,5,2));
                c=mix(c,0x6a6668,.5*smooth(19,43,y+g*7));
            }
            return tint(c,grain*(.32+.31*smooth(-5,79,z)));
        }
        const angle=1.01;
        function skullPoint(a,y,r=section(y)) {
            const x=r[1]*sin(a),ct=cos(a);
            const z=ct>0?depth(x,y,r):lerp((r[2]+r[3])/2,r[2],-ct);
            const w=smooth(-28,-80,y)*smooth(-.2,.77,ct);
            return [[x,y,z],[x*(1+w*.055),y-145*w,z+w*(42+8*ct)]];
        }
        const rows=[-96,-93,-90,-86,-83];
        for(let i=0;i<=18;i++) rows.push(lerp(-80,-28,i/18));
        rows.push(-26,-24,-22,-20,-18,-16,-14,-12,-10,-8,-6,-4,-2,0,2,4,6,8,10,13,16,20,25,32,41,52,65,77,87,95,102,107,110);
        const arcs=[];
        for(let i=0;i<28;i++) arcs.push(lerp(-angle,angle,i/28)-.105*sin(tau*(i/28-.5)));
        for(let i=0;i<32;i++) arcs.push(lerp(angle,tau-angle,i/32));
        use('head','skin');
        let row;
        grid(arcs.length,rows.length-1,true,(u,v,i,j)=>{
            if(!i) row=section(rows[j]);
            const [p,q]=skullPoint(arcs[i],rows[j],row);
            put(...p,pallor(...p),q);
        },false,(i,j)=>i<28&&j>=5&&j<23);

        // The lip and the outer jaw share a ring. Trace the rim clockwise from upper left.
        const rim=[];
        function spoke(i,j,b) {
            const a=arcs[i], y=rows[j],outer=skullPoint(a,y);
            const s=sin(b),c=cos(b),l=abs(s);
            const shut=[20*s,-49+.68*c-1.5*l*l+.45*sin(s*6)-.48*bell(s*5),94-4*l*l];
            const open=[39*s*(1+.14*c)+1.35*(1-c)+.9*sin(7*b),-119+80*c+2*s,97-10*l*l+43*pow(.5-.5*c,2)+2*s];
            rim.push({outer,shut,open,s,c});
        }
        for(let i=0;i<28;i++) spoke(i,23,lerp(-1.06,1.06,i/28));
        for(let i=0;i<18;i++) spoke(28,23-i,lerp(1.06,PI-1.06,i/18));
        for(let i=0;i<28;i++) spoke(28-i,5,lerp(PI-1.06,PI+1.06,i/28));
        for(let i=0;i<18;i++) spoke(0,5+i,lerp(PI+1.06,tau-1.06,i/18));
        const steps=[0,.035,.085,.15,.22,.31,.41,.52,.64,.76,.88,1];
        function ink(x,y) {
            const h=-y-49;
            let f=0;
            for(const [p,w,k] of [[-16,2.1,25],[-11,3.6,51],[-4,1.6,34],[4,2.8,51],[14,1.2,39],[19,1.3,14]]) {
                f=max(f,bell((x-p-sin(h*.21+p)*.82)/(w*(1.5-.93*sat(h/k))))*smooth(k,k-6,h));
            }
            return f*smooth(-1,3,h);
        }
        grid(rim.length,steps.length-1,true,(u,v,i,j)=>{
            const {shut,open,outer,s,c}=rim[i],t=steps[j],l=abs(s);
            const x=lerp(shut[0],outer[0][0],t),y=lerp(shut[1],outer[0][1],t);
            const roll=(2.95*bell((t-.115)/.095)-1.1*bell((t-.27)/.09))*smooth(0,.05,t);
            const z=lerp(shut[2],depth(x,y),smooth(0,.43,t))+roll*(1-.73*l*l)-1.25*spot(x,y+44,2,3);
            const q=open.map((p,k)=>lerp(p,outer[1][k],t));
            q[2]+=roll+sin(PI*t)*(sin(s*32+c*11)*1.4*l-6*bell((t-.63)/.3)*l);
            const taut=bell((t-.44)/.31)*l*l;
            let col=mix(0x483d46,pallor(x,y,z),smooth(.07,.36,t));
            col=tint(col,1-.35*taut+.17*taut*sin(s*32+c*11));
            col=mix(col,0x130f16,smooth(.132,0,t));
            col=mix(col,0x09080b,sat(ink(x,y)*1.38));
            put(x,y,z,col,q);
        });
        use('head','void');
        grid(rim.length,5,true,(u,t,i)=>{
            const {shut,open}=rim[i];
            const q=[open[0]*(1-t*t),lerp(open[1],-111,t*t),lerp(open[2],85,t)];
            put(shut[0]*(1-t*t),lerp(shut[1],-49,t*t),shut[2]-t*22,0x040305,q);
        },true);
        use('head','wet');
        // The tip curls back just inside the lower lip.
        const tongue=[[-99,5,75,1],[-115,10,82,3],[-140,17,98,6],[-166,21,121,9],
            [-181,19,138,8],[-186,14,144,6],[-188,8,146,4],[-188,0,145,0]];
        grid(20,18,true,(u,v)=>{
            const [y,w,z,d]=sample(tongue,v),s=sin(u*tau),c=cos(u*tau);
            const groove=bell(6*s)*smooth(.12,.47,v)*(1-v**6);
            put(w*s*.65,-49,78,tint(0x17121a,.12+v*.62-.19*groove),
                [w*s-4*sin(v*6-1),y+3.7*s+2*groove,z+d*c-2.4*groove+sin(s*9)*.74]);
        });
        // Roll the dark gum in behind the upper lip.
        grid(32,5,false,(u,t)=>{
            const a=(u-.5)*1.84,x=42*sin(a);
            put(x*.48,-49,90,tint(0x120d12,t),[x,-120+80*cos(a)+t*6+sin(5*a)*.6,
                96-10*sin(a)**2+2*sin(t*PI)+1.6*sin(a)-t*1.5]);
        });
        use('head','enamel');
        for(const [x,len] of [[-26,6],[-17,7],[-6,9],[4,8],[15,5],[26,6]]) {
            const top=-119+80*sqrt(1-(x/42)**2)+x*.05;
            grid(9,6,true,(u,t)=>{
                const d=.98-.14*t-.83*smooth(.81,1,t),a=sin(u*tau)*d;
                put(x*.4,-49,87,tint(0x403a39,.12+.71*t),[x+4.7*a,top+2-t*(len+2)-a*x*.059,95-9*(x/38)**2+2.6*cos(u*tau)*d+x*.04]);
            },true);
        }

        for(const s of sides) {
            use('head','eye');
            const eyeY=s*.6;
            function eyelid(sn,cs) {
                return (cs>0?8.7+s*.54:7.2)*cs*(.56+.44*abs(cs))-.95*sn*sn+.7*sn;
            }
            grid(36,8,true,(u,t)=>{
                const a=tau*u,l=sin(a),c=cos(a),x=l*16*t,h=eyelid(l,c)*t;
                const z=71.3-x*.38+12.7*sqrt(sat(1-(x/17.4)**2-(h/11.6)**2));
                put(s*(32+x),eyeY+h,z,0x030204);
            },s<0);
            use('head','glint');
            orb(32*s+2.2,eyeY+1.9,83.81-s*.84,1,.92,.65,0xd3ecff,7,4);
            use('head','flesh');
            // Taut lids and a second crease below the eye.
            grid(36,7,true,(u,t,i,j)=>{
                const a=tau*u,cs=cos(a),sn=sin(a);
                const h=eyelid(sn,cs),l=sn*16;
                const x=s*(32+l+sn*t*9),y=eyeY+h+cs*t*(cs>0?10:13);
                const z=71.3-l*.38+12.7*sqrt(sat(1-(l/17.4)**2-(h/11.6)**2));
                const f=[0,1.05,.04,-1.3,.35,-.16,.24,-1.9][j]*abs(cs);
                const base=depth(x,y);
                const col=mix(j<2?0x190f15:0x352632,pallor(x,y,base),smooth(.24,.91,t));
                put(x,y,j===0?z:lerp(z,base,smooth(0,.78,t))+f,
                    tint(col,(.79+.36*sin(a*6+1)*sin(t*3))*(j===3?.53:1)));
            },s<0);
            orb(s*7.7,-28,depth(8,-28)+1.2,3.3,1.6,1.85,0x30282b,10,6,s*.5);
            orb(s*73,-11,-2,11,23,14,(a,b,c)=>mix(0x706263,0xb1a59f,.4+.42*b),12,9,s*4);
            orb(s*81,-10,0,4,14,9,0x655458);
            tube([[s*79,-24,6,1],[s*85,-13,6,2],[s*86,1,1,3],[s*82,5,-7,3],[s*79,-6,-12,3],[s*77,-23,-9,1]],0xb0a39a,6,13);
            tube([[s*82,-21,4,.3],[s*85,-13,-4,2],[s*85,-5,-3,1.7],[s*84,0,2,.5]],0x948783,5,9);
            // Small capillaries at the temples and below the orbits.
            function vein(path,w) {
                grid(1,path.length*4,false,(u,t)=>{
                    const [a,y]=sample(path,t),x=s*(a+(u-.5)*w*(1-t*.83)+.42*sin(t*31+s));
                    const z=depth(x,y);
                    put(x,y,z+.55,mix(pallor(x,y,z),0x364765,.76-.31*t));
                });
            }
            vein([[54,5],[58,9],[57,15],[61,19],[60,27],[55,33]],1.2);
            vein([[57,15],[51,16],[48,19],[40,20]],.74);
            vein([[44,-11],[46,-17],[43,-22],[45,-24],[43,-28]],1.35);
            vein([[46,-17],[51,-18],[54,-22]],.74);
            vein([[24,-13],[22,-19],[24,-21],[21,-24],[20,-27]],.83);
            vein([[29,32],[31,26],[27,21],[29,17]],.82);
        }
        use('head','hair');
        function lock(a,t,add,cut) {
            const c=cos(a);
            const end=lerp(-46,34,smooth(-.42,.66,c))+5*sin(4*a)+4.5*sin(9*a)+2*sin(16*a)+cut;
            const b=t*Math.acos((end-17)/101);
            const y=17+101*cos(b),r=section(min(110,max(-37,y-8*smooth(0,88,y))));
            const f=smooth(118,111,y),w=r[1]+(5+add)*f;
            const z=(r[2]+r[3])*.5+((r[3]-r[2])*.5+(5+add)*f)*c+19*(1-c*c)*max(0,c);
            return [w*sin(a)+5*(1-t),y,z-4*bell((y+39)/36)+.34*sin(26*a)];
        }
        grid(64,18,true,(u,t,i)=>{
            const a=u*tau+.39*(1-t);
            put(...lock(a,t,1.1*sin(32*a),sin(i*53)*3),tint(0x181615,rnd(.32,1.22)));
        });
        for(let i=0;i<108;i++) {
            const a=i*2.39996,start=rnd(.08,.58),end=rnd(-18,3),thick=rnd(1.3,3.8);
            const width=rnd(.01,.067),drift=rnd(.05,.61),col=tint(0x241f1d,rnd(.31,1.4));
            grid(2,9,false,(u,v)=>{
                const t=lerp(start,1,v),l=(u-.5)*2;
                const b=a+drift*(1-t)+l*width*(1-.88*v**5)+.04*sin(t*6+a*3);
                put(...lock(b,t,thick*(1-l*l*.53)+1.25*sin(v*PI),end+abs(l)*2),tint(col,1-.6*abs(l)));
            },true);
        }
        for(let i=0;i<125;i++) {
            const a=rnd(-2.56,2.56),end=rnd(-23,2),drift=rnd(-.12,.46);
            const w=rnd(.0025,.012),col=tint(0x211e1d,rnd(.35,1.7)),start=rnd(.24,.78);
            grid(1,8,false,(u,v)=>{
                const t=lerp(start,1,v),b=a+(u-.5)*w*(1-v*v)+drift*(1-t)+.036*sin(t*9+a);
                put(...lock(b,t,3.8+.67*sin(v*8),end),col);
            });
        }
        // The base stays tucked into the collar while the upper folds twist.
        use('g','neck');
        grid(32,16,true,(u,v)=>{
            const a=tau*u,y=855+100*v,f=sin(39*v+2*sin(2*a)+a*3);
            const r=38+10*(v-.5)**2+1.8*f+2*sin(a*6+v*4);
            const twist=.97*smooth(.19,.96,v);
            const turn=b=>[sin(b)*r,y+1.8*f*twist,10+cos(b)*r];
            put(sin(a)*r,y,10+cos(a)*r,tint(0x696264,.33+.15*f+.12*sin(a*6+v*4)),
                turn(a+twist),turn(a-twist));
        });


        // Folds radiate from the collar and straighten towards the soaked edge.
        const gown=[[181,138,101,0],[186,139,102,0],[195,137,100,0],[243,135,97,-1],
            [341,131,92,-3],[476,127,88,-4],[620,120,83,-5],[734,113,78,-6],
            [791,115,77,-7],[827,123,70,-6],[846,116,64,-4],[858,98,57,-1],
            [868,69,49,4],[874,44,40,8],[863,30,28,10]];
        function cotton(x,y,z,fold,damp=0) {
            const stain=noise3(x*.019,y*.012,z*.021), grit=noise3(x*.081,y*.074,z*.07);
            const dirt=smooth(.46,.76,.62*stain+.38*grit);
            let c=mix(0xc3bfaf,0x665942,dirt);
            c=mix(c,0x211f1e,damp);
            return tint(c,(.62+fold*.235)*rnd(.72,1.1)*(.61+.57*grit));
        }
        function cloth(a,t,p=sample(gown,t)) {
            const [y,w,d,z]=p,s=sin(a),c=cos(a);
            const b=a+.039*sin(y*.011+3*a)+.09*sin(2*a+y*.003);
            const f=.55*sin(13*b)+.41*sin(19*b+2.1)+.38*sin(8*b+.6)+.21*sin(27*b+y*.009);
            const h=smooth(460,175,y),top=smooth(740,880,y);
            const drape=f*(5+4*h-3*top)+4*sin(6*a+y*.024)*top+2*sin(3*a+y*.035)+3*sin(y*.086+4*sin(a*3))*bell((y-776)/67)+1.2*sin(26*b+2*sin(9*b));
            const hem=h*(6*sin(5*a)+4*sin(12*b)+9*s);
            return [s*(w+drape),y+hem,z+c*(d+drape),f];
        }
        function walk(x,y,z,c,sign) {
            const r=max(0,530-y),w=r*smooth(0,181,r);
            const k=pow(smooth(-.07,.88,c*sign),.71);
            return [x*(1+w*.00033),y+w*(.06+.307*k),z+sign*w*.708*k];
        }
        use('g','shirt');
        grid(78,52,true,(u,t,i,j)=>{
            if(!i) row=sample(gown,t);
            const a=tau*u,c=cos(a),[x,y,z,f]=cloth(a,t,row);
            const d=noise3(x*.033,y*.016,z*.04);
            let col=cotton(x,y,z,f,smooth(303,202,y+94*(d-.49)));
            col=tint(col,(1-.45*smooth(776,875,y))*(1-.53*abs(sin(a))**6*smooth(350,690,y))*(j===2?.42:j===3?1.14:1));
            if(c>0) {
                const stain=bell((x+8*sin(y*.021))/(17+24*d))*smooth(513,801,y+d*68);
                col=mix(col,0x171514,sat(stain*1.61));
            }
            put(x,y,z,col,walk(x,y,z,c,1),walk(x,y,z,c,-1));
        },true);
        // A folded band around the neck, two turned-down points and a narrow placket.
        use('g','cotton');
        grid(38,6,true,(u,t)=>{
            const a=tau*u,w=45+16*t+sin(a*8+2*t)*1.85;
            put(w*sin(a),889-28*t-5*cos(a)+sin(a*9),9+(w-2)*cos(a),
                tint(0xada699,(.47+.22*t+.14*sin(a*11))*(t===0?.43:1)*(1-.97*smooth(.83,1,cos(a)))));
        });
        for(const s of sides) {
            grid(15,10,false,(u,t)=>{
                const a=s*(.035+1.6*u+.14*t),r=46+t*(30-8*u)+2*sin(7*u+4*t);
                const y=885+3*s-30*t+u*7-18*t*bell((u-.22)*6)-5*sin(PI*t+u*8);
                const edge=min(1-t,u,1-u);
                put(r*sin(a),y,10+r*cos(a)+4*sin(t*PI)+4*t,
                    tint(0xb4ae9c,(.59+.22*cos(u*9+t*5))*(.06+.94*smooth(.04,.36,u+.035*sin(t*10)))*(edge<.02?.62:1)*rnd(.79,1.13)));
            });
        }
        grid(4,20,false,(u,v)=>{
            const x=14*(u-.5),[a,y,z]=cloth(x/120,.53+.36*v);
            put(a,y,z+2+sin(u*PI),tint(0x28221f,.3+.57*u));
        });
        for(const t of [.58,.654,.745]) {
            const [x,y,z]=cloth(0,t);
            orb(x,y,z+4,4.2,4.2,1.8,0x39342c,8,4);
        }
        use('g','stain');
        for(let j=0;j<14;j++) {
            const a=rnd(-.26,.22),end=rnd(.4,.69),w=rnd(.006,.057);
            grid(2,22,false,(u,v)=>{
                const b=a+(u-.5)*w*(1-v**4)+.035*sin(j+v*9)+.012*sin(v*28);
                const [x,y,z]=cloth(b,lerp(.9,end,v));
                put(x,y,z+2.1,tint(0x080708,.8+.44*v));
            });
        }

        for(const s of sides) {
            const name=s<0?'L':'R';
            use('arm'+name,'cotton');
            const sleeve=[[-344,29,28,45,23],[-340,30,29,45,22],[-321,29,28,45,19],
                [-318,34,34,45,19],[-304,37,36,45,17],[-260,35,38,44,7],
                [-208,37,40,41,-5],[-181,39,39,40,-11],[-159,39,43,38,-10],
                [-113,39,43,35,-6],[-65,41,46,28,-3],[-30,44,48,19,-2],
                [-5,45,49,10,0],[14,36,40,3,0],[21,25,30,-4,0],[24,0,0,-13,0]];
            grid(24,36,true,(u,t,i)=>{
                if(!i) row=sample(sleeve,t);
                const [y,w,d,x,z]=row,a=u*tau;
                const r=sin(a*6+y*.04+s*.58)+.6*sin(a*10+t*7)+1.5*sin(y*.23+sin(a)*3)*bell((y+186)/46);
                const f=r*(1.58+1.6*bell((y+300)/28))*smooth(24,0,y);
                const X=s*(x+sin(a)*(w+f)),Y=y+3*cos(a*3+y*.05)+4*sin(t*15+s),Z=z+cos(a)*(d+f);
                const c=cotton(X,Y,Z,r,smooth(-284,-349,Y)*.66);
                put(X,Y,Z,tint(c,(.7+.35*sin(a))*(abs(y+321)<3||abs(y+340)<1?.43:1)));
            },s<0);
            use('arm'+name,'flesh');
            const hand=(t,u)=>tint(mix(0xaaa99d,0x51484b,smooth(.22,.96,t)),rnd(.61,.9)*(.75-.21*cos(tau*u)));
            tube([[s*45,-322,20,19,20],[s*46,-344,23,15,17],[s*48,-372,27,13,25],
                [s*49,-391,29,10,26],[s*49,-400,29,6,19]],hand,12,10);
            for(let i=0;i<4;i++) {
                const z=11+i*12,len=[38,48,52,46][i],d=-394-len;
                tube([[s*49,-388,z,6.6],[s*(49+i*.6),-406,z+i-2,5.7],
                    [s*45,d+11,z+2*i-4,4.9],[s*(38+2*i),d,z+2*i-3,4.4],
                    [s*(35+2*i),d-2,z+2*i-3,.2]],hand,7,10);
            }
            tube([[s*46,-364,40,9],[s*41,-378,54,8],[s*36,-395,59,6],[s*32,-402,57,4],[s*31,-404,56,.3]],hand,8,10);

            use('leg'+name,'flesh');
            const leg=[[34,22,26,-2],[56,19,23,-5],[79,18,20,-4],[126,22,24,-7],
                [173,26,31,-10],[203,29,32,-9],[250,27,28,0],[326,22,23,0]];
            function dirt(x,y,z) {
                const d=noise3(x*.12,y*.1,z*.1);
                return tint(mix(0x524843,0xa4a69d,smooth(-8,69,y+42*(d-.5))),
                    rnd(.68,1.06)*(.43+.66*d)*(1-.79*smooth(134,191,y)));
            }
            grid(18,14,true,(u,t,i)=>{
                if(!i) row=sample(leg,t);
                const [y,w,h,z]=row,x=sin(tau*u)*w,l=z+cos(tau*u)*h;
                put(x,y-509,l,dirt(x,y,l));
            });
            const foot=[[-38,0,29,29],[-34,18,8,45],[-20,24,1,58],[0,24,0,63],[26,22,5,52],
                [49,27,3,40],[75,32,0,30],[91,32,1,24],[100,26,4,18],[103,0,10,10]];
            grid(16,16,true,(u,t,i)=>{
                if(!i) row=sample(foot,t);
                const [z,w,lo,hi]=row,x=sin(tau*u)*w+s*.085*z,y=lerp(lo,hi,.5+.5*cos(tau*u));
                put(x,max(0,y)-509,z,dirt(x,y,z));
            });
            for(let j=0;j<5;j++) {
                const w=[9,7,6.6,6,5.5][j],x=s*(-15+13*j),z=109-1.36*j*j;
                orb(x,w-509,z,w,w,17-j,(a,b,c)=>dirt(x+a*8,w+w*b,z+12*c),8,6);
                orb(x,1.83*w-509,z+5,w*.65,1.4,w*.77,0x807465,6,4);
            }
        }


        // Bake normals at both ends so animating the rig only changes weights.
        return Object.values(batches).map(({part,mat,p,c,f,targets})=>{
            const geo=new THREE.BufferGeometry();
            const position=a=>new THREE.Float32BufferAttribute(a,3);
            const scaled=a=>position(a.map(v=>v*.001));
            geo.setIndex(f);
            geo.setAttribute('color',position(c));
            // A second open pose pulls the stretched jaw up and over the shoulder.
            if(part==='head'&&targets.length) {
                const turned=targets[0].slice();
                for(let i=0;i<turned.length;i+=3) {
                    const k=smooth(-3,-104,turned[i+1]);
                    turned[i+1]+=k*49;
                    turned[i+2]+=k*67;
                }
                targets.push(turned);
            }
            if(targets.length) {
                geo.morphAttributes.position=targets.map(scaled);
                geo.morphAttributes.normal=geo.morphAttributes.position.map(attr=>{
                    geo.setAttribute('position',attr);
                    geo.deleteAttribute('normal');
                    geo.computeVertexNormals();
                    return geo.attributes.normal;
                });
            }
            geo.setAttribute('position',scaled(p));
            geo.deleteAttribute('normal');
            geo.computeVertexNormals();
            return {part,mat,geo};
        });
    }
    return function() {
        const rig={}, mouth=[];
        let hem,neck;
        for(const part in roots) {
            const group=rig[part]=new THREE.Group();
            group.position.fromArray(roots[part]).multiplyScalar(.001);
            if(part!=='g') rig.g.add(group);
        }
        for(const {part,mat,geo} of cache||(cache=bake())) {
            const mesh=new THREE.Mesh(geo,mats[mat]);
            mesh.castShadow=mat!=='glint';
            rig[part].add(mesh);
            if(mat==='shirt') hem=mesh.morphTargetInfluences;
            else if(mat==='neck') neck=mesh.morphTargetInfluences;
            else if(mesh.morphTargetInfluences) mouth.push(mesh.morphTargetInfluences);
        }
        const {g,head,legL,legR}=rig;
        let gape=0, lastTurn=0;
        function pose(turn) {
            for(const weights of mouth) {
                weights[0]=gape*(1-turn);
                weights[1]=gape*turn;
            }
            lastTurn=turn;
        }
        const overShoulder=()=>smooth(.39,.96,abs(sin(head.rotation.y)));
        g.updateMatrixWorld=function(force) {
            const turn=overShoulder();
            if(turn!==lastTurn) pose(turn);
            neck[0]=sat(head.rotation.y/PI);
            neck[1]=sat(-head.rotation.y/PI);
            const a=legL.rotation.x,b=legR.rotation.x;
            hem[0]=sat(-min(a,b)/.9);
            hem[1]=sat(max(a,b)/.9);
            THREE.Group.prototype.updateMatrixWorld.call(this,force);
        };
        rig.face=new V(0,.087,.088);
        rig.setMouth=k=>{gape=sat(k); pose(overShoulder());};
        return rig;
    };
})();
function boyMesh() {
    return BOY();
}
// ---------- The girl who looks round corners ----------
// Seldom: a white face leans out from behind a wall and looks. Then she drops over backwards and is gone on hands and feet,
// belly up, head hanging. Now and then she does not go away, she comes. A locker saves you, if you reach one
class Grudge extends Creature {
    constructor() { super('grudge'); this.arch = 0; this.peek = 0; }
    animate(dt, moved, o = {}) {
        this.phase += moved * 5.6;
        this.gait = moved > 0 ? 1 : 0;
        super.animate(dt, 0, { ...o, frozen: true });
        this.nextTwitch -= dt;
        if (this.nextTwitch < 0) { this.nextTwitch = rand(0.08, 0.9); this.twitch = [rand(-0.1, 0.1), rand(-0.3, 0.3), rand(-0.3, 0.3)]; }
        const frame = Math.floor(this.clock * 24);
        if (frame === this.frame) return;
        this.frame = frame;
        this.pose(this.phase, this.gait);
    }
    pose(ph, going) {
        const k = this.arch || 0, b = this.bones;
        super.pose(ph, k ? 0 : going);
        b.hips.rotation.order = 'YXZ';
        if (this.peek) { // leaning out sideways, one hand round the corner. + is her own left, where x grows
            const s = Math.sign(this.peek), n = Math.abs(this.peek), side = s > 0 ? 'R' : 'L';
            b.hips.rotation.z -= s * n * 0.1;
            b.spine.rotation.z -= s * n * 0.3;
            b.head.rotation.z = -s * n * 0.12 + this.twitch[2] * 0.4;
            b['arm' + side].rotation.set(-0.95 * n, 0, -s * 0.3 * n);
            b['fore' + side].rotation.x = -1.15 * n;
            b['hand' + side].rotation.x = 1.2 * n;
        }
        if (this.hair) { this.hair.visible = k < 0.5; this.hairDown.visible = k >= 0.5; }
        if (!k) return;
        // The bridge. Worked out from the side with her head towards -z, then turned round so she runs head first
        const mix = (bone, x, y, z) => { const r = b[bone].rotation; r.set(r.x + (x - r.x) * k, r.y + (y - r.y) * k, r.z + (z - r.z) * k); };
        const turn = (y, z, a) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
        const reach = (dy, dz, l1, l2, bend) => { // two bones from a joint to a point on the floor
            const d = Math.min(Math.hypot(dy, dz), l1 + l2 - 0.01), a = Math.atan2(-dz, -dy) + bend * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
            return [a, Math.atan2(-(dz + l1 * Math.sin(a)), -(dy + l1 * Math.cos(a)))];
        };
        const H = 0.72 + going * Math.sin(ph * 2) * 0.035, A = -1.3, B = A - 0.55, waist = turn(0.13, -0.01, A), neck = turn(0.61, 0.01, B);
        b.hips.position.y += (H - b.hips.position.y) * k;
        mix('hips', A, Math.PI, going * Math.sin(ph) * 0.1);
        mix('spine', B - A, going * Math.sin(ph) * 0.14, 0);
        mix('head', -2.6 - B + this.twitch[0], this.twitch[1] * 0.6, this.twitch[2]);
        ['L', 'R'].forEach((s, i) => {
            const m = i ? 1 : -1, step = off => { const t = ph + off + i * Math.PI; return [-0.27 * Math.cos(t) * going, Math.max(0, -Math.sin(t)) * 0.17 * going]; };
            const [hz, hy] = step(0), [fz, fy] = step(Math.PI * 0.85), sy = H + waist[0] + neck[0], sz = waist[1] + neck[1];
            const [a1, a2] = reach(0.07 + hy - sy, -0.16 + hz, 0.5, 0.49, 1), [l1, l2] = reach(0.09 + fy - H, 0.46 + fz, 0.49, 0.54, -1);
            mix('arm' + s, a1 - B - Math.PI * 2, 0, m * 0.38);
            mix('fore' + s, a2 - a1, 0, -m * 0.1);
            mix('hand' + s, 1.5 - a2, 0, 0);
            mix('leg' + s, l1 - A, 0, m * 0.3);
            mix('shin' + s, l2 - l1, 0, -m * 0.1);
        });
    }
}

let grudge = null;
function makeGrudge() {
    const body = new Grudge();
    body.group.visible = false;
    world.add(body.group);
    return { body, p: body.group.position, mode: null, t: 0, owner: null, wait: rand(...(def().pace?.girl || [45, 80])), peeps: 0, field: new Int32Array(world.gw * world.gd), pathTimer: 0, steer: null, stepped: 0 };
}
function hideGrudge(wait = rand(60, 110)) {
    if (!grudge) return;
    if (grudge.mode && grudge.owner) grudge.owner.glow = null;
    grudge.mode = null; grudge.wait = wait;
    grudge.body.group.visible = false;
    grudge.body.arch = grudge.body.peek = 0;
    grudge.p.y = 0;
}
// A place the player cannot see, half a step from one he can
function findCorner(near) {
    for (let i = 0; i < 90; i++) {
        const a = P.yaw + rand(-0.6, 0.6), d = rand(near, near + 4), x = pos.x - Math.sin(a) * d, z = pos.z - Math.cos(a) * d;
        if (world.blocked(x, z, 0.36) || world.clear(pos.x, pos.z, x, z)) continue;
        for (const s of shuffle([-1, 1])) {
            const nx = Math.cos(a) * s, nz = -Math.sin(a) * s;
            let e = 0.1;
            while (e < 1 && !world.clear(pos.x, pos.z, x + nx * e, z + nz * e)) e += 0.05;
            if (e >= 1 || !world.clear(pos.x, pos.z, x + nx * (e + 0.35), z + nz * (e + 0.35))) continue;
            const out = e - 0.1, home = { x: x + nx * (out - 0.65), z: z + nz * (out - 0.65) }, edge = { x: x + nx * out, z: z + nz * out };
            if (world.blocked(home.x, home.z, 0.2) || world.blocked(edge.x, edge.z, 0.2)) continue;
            return { home, edge, nx, nz };
        }
    }
    return null;
}
function startPeep() {
    const G = grudge, hunt = G.peeps > 0 && Math.random() < 0.3, spot = findCorner(hunt ? 7 : 3.8); // she never comes the first time
    if (!spot) return false;
    Object.assign(G, { mode: 'peep', t: 0, seen: 0, stay: rand(1, 2), spot, owner: P, steer: null, pathTimer: 0, stepped: 0 });
    G.hunt = hunt;
    G.p.set(spot.home.x, 0, spot.home.z);
    G.body.arch = G.body.peek = 0; G.body.jaw = 0; G.body.reach = 0;
    G.body.group.rotation.set(0, Math.atan2(pos.x - G.p.x, pos.z - G.p.z), 0);
    G.body.group.visible = true;
    return true;
}
function updateGrudge(dt) {
    const G = grudge, body = G.body, d = dist2(G.p, pos), walk = (to, speed) => Hunter.prototype.walkTo.call(G, to, speed, dt);
    G.t += dt;
    const lit = 0.8 / Math.max(d, 0.8); // a pale light that stays just in front of her, or the wall she hides behind keeps her black
    P.glow = { x: G.p.x + (pos.x - G.p.x) * lit, y: body.arch > 0.5 ? 0.9 : 1.9, z: G.p.z + (pos.z - G.p.z) * lit, color: 0xcfdcff, range: 2.6, power: G.mode === 'peep' ? 1.5 * smooth(0, 0.5, G.t) : 1.2 };
    const next = mode => { G.mode = mode; G.t = 0; };
    const scuttle = () => { if (G.stepped > 0.5) { G.stepped = 0; const o = audio.ctx && audio.at(G.p.x, G.p.z, 0.2); audio.play('claw', { out: o, vol: 1.2, rate: rand(0.9, 1.5) }); audio.step(def().step, 1.6, o); } };
    if (G.mode === 'peep') {
        const out = smooth(0, 0.45, G.t), { home, edge, nx, nz } = G.spot, yaw = Math.atan2(pos.x - G.p.x, pos.z - G.p.z);
        G.p.x = home.x + (edge.x - home.x) * out; G.p.z = home.z + (edge.z - home.z) * out;
        body.group.rotation.y = yaw;
        body.peek = out * Math.sign(nx * Math.cos(yaw) - nz * Math.sin(yaw));
        body.animate(dt, 0, { jaw: G.seen > 0.6 ? 0.5 : 0.05 });
        if (G.t > 0.3 && onScreen(G.p, 0.1)) {
            if (!G.seen) { fright(48, 1.1); audio.hush(1.6); audio.play('violins', { vol: 0.4 }); audio.play('idle_grudge', { out: audio.ctx && audio.at(G.p.x, G.p.z, 1.7), vol: 1.6 }).s.stop(audio.ctx.currentTime + 2.2); }
            G.seen += dt;
        }
        if (!G.seen && G.t > 6) { hideGrudge(rand(6, 14)); return; } // nobody looked. She tries again
        if (G.seen > G.stay || d < 3 || escape || P.hidden) {
            G.peeps++;
            if (escape || P.hidden) G.hunt = false;
            next('drop');
            audio.play('bones', { out: audio.ctx && audio.at(G.p.x, G.p.z, 1), vol: 1.4 });
            if (G.hunt) audio.scream(G.p.x, G.p.z, 1.2, 'grudge');
        }
    } else if (G.mode === 'drop') {
        body.arch = Math.min(1, G.t / 0.28); body.peek *= 1 - body.arch;
        body.animate(dt, 0, { jaw: 0.8 });
        if (body.arch === 1) {
            next(G.hunt ? 'rush' : 'flee');
            const away = world.spots.filter(s => dist2(s, pos) > d + 3 && dist2(s, G.p) > 6).sort((a, b) => (sees(a, pos) - sees(b, pos)) || dist2(a, G.p) - dist2(b, G.p));
            G.away = away[0] || world.randomSpot(pos, 14, 40);
        }
    } else if (G.mode === 'flee') {
        body.animate(dt, walk(G.away, 10), { jaw: 0.3 });
        scuttle();
        if (G.t > 3 || dist2(G.p, G.away) < 0.6 || (G.t > 0.5 && !sees(G.p, pos))) hideGrudge();
    } else if (G.mode === 'rush') {
        body.animate(dt, walk(pos, 9), { jaw: 1.1 });
        scuttle();
        P.shake = Math.max(P.shake, clamp(1 - d / 12, 0, 1) * 0.5);
        if (P.hidden || escape || G.t > 6) { next('flee'); G.away = world.randomSpot(pos, 14, 40); audio.play('idle_grudge', { out: audio.ctx && audio.at(G.p.x, G.p.z, 0.8), vol: 1.4 })?.s.stop(audio.ctx.currentTime + 2.5); }
        else if (d < 3 && sees(G.p, pos)) { next('leap'); G.from = { x: G.p.x, z: G.p.z }; body.reach = 1; }
    } else if (G.mode === 'leap') { // off the floor and at your face
        const t = Math.min(1, G.t / 0.3), l = dist2(G.from, pos) || 1, near = 0.7 / l;
        const tx = pos.x + (G.from.x - pos.x) * near, tz = pos.z + (G.from.z - pos.z) * near;
        G.p.set(G.from.x + (tx - G.from.x) * t, Math.sin(t * Math.PI) * 0.55, G.from.z + (tz - G.from.z) * t);
        body.group.rotation.y = Math.atan2(pos.x - G.p.x, pos.z - G.p.z);
        body.arch = 1 - smooth(0.1, 0.75, t);
        body.animate(dt, 0, { reach: 1, jaw: 1.3 });
        P.shake = 0.8;
        if (t === 1) { G.p.y = 0; body.arch = 0; G.mode = 'kill'; body.pose(0, 0); die(body, 'She was only looking. Then she was not.'); }
    }
}
// Counts down to the next visit, and holds it back while something else is going on
function waitForGrudge(dt) {
    if (escape || def().final || blackout > 0 || P.hidden || P.question || phantom?.mode || hunters.some(h => h.state === 'chase')) return;
    if ((grudge.wait -= dt) < 0 && !startPeep()) grudge.wait = 1.5;
}
// ---------- The gun ----------
// You never see it: only a dot to aim with, a flash and a bang. It kills rats. It does not kill what is already dead
let gun = null, gunSafe = null, gunFound = false; // gunSafe: what you had when this floor began, for TRY AGAIN
const GUN_SAY = ['', 'one', 'two', 'three', 'four', 'five'];
const gunHere = id => id === 'endless' || (typeof id === 'number' && id > 0 && !LEVELS[id].final); // never Underground: that floor stays simple
function findGun() {
    gunFound = true;
    gun = { who: P.id, left: 6, wait: 0.6, flash: 0, fake: Math.random() < 0.2, told: {}, back: false }; // one time in five there never was a gun
    audio.play('gunLoad', { vol: 0.8 }); readNote('6 BULLETS.\nMAKE THEM COUNT.\n\nIT WORKS. I TRYED IT ON A RAT.');
    const r = world.rats?.find(r => !r.home); if (r) placeRat(r, 3, 7); // something to practise on
    armed();
}
function armed() { const me = P; everyone.forEach(p => { p.ui.crosshair.classList.toggle('armed', Boolean(gun) && gun.who === p.id); }); document.body.classList.toggle('armed', Boolean(gun)); usePlayer(me); }
function gunFrom(saved) { gun = saved ? { ...saved, wait: 0, flash: 0, told: { ...saved.told } } : null; armed(); }
const gunTell = (key, text, ms = 2600) => { if (gun.told[key]) return; gun.told[key] = true; after(0.9, () => showToast(text, ms)); };
function aimRay(far = 45) { // where the shot goes, and how far until a wall
    const o = pos.clone(), d = camera.getWorldDirection(new THREE.Vector3()); let end = far;
    for (let t = 0.4; t < far; t += 0.2) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < 0 || y > (world.ceiling || 9) || !world.clear(o.x, o.z, x, z)) { end = t; break; } }
    return { o, d, end };
}
function rayNear({ o, d, end }, x, y, z, r) { // how far along the ray it passes this ball, or nothing
    const t = (x - o.x) * d.x + (y - o.y) * d.y + (z - o.z) * d.z; if (t < 0.2 || t > end + 0.5) return Infinity;
    return Math.hypot(o.x + d.x * t - x, o.y + d.y * t - y, o.z + d.z * t - z) < r + t * 0.006 ? t : Infinity;
}
function rayBody(ray, p, tall = 1.95, wide = 0.45) { // something standing up
    const { o, d, end } = ray, flat = Math.hypot(d.x, d.z) || 1e-6, t = ((p.x - o.x) * d.x + (p.z - o.z) * d.z) / (flat * flat), y = o.y + d.y * t;
    return t > 0.2 && t < end + 0.4 && y > -0.1 && y < tall && Math.hypot(o.x + d.x * t - p.x, o.z + d.z * t - p.z) < wide ? t : Infinity;
}
function rayPipe(ray, [a, b, r]) { // the closest the shot comes to a pipe
    const u = new THREE.Vector3().subVectors(b, a), w = new THREE.Vector3().subVectors(ray.o, a), A = u.dot(u), B = u.dot(ray.d), C = u.dot(w), D = ray.d.dot(w), q = A - B * B, s = clamp(q < 1e-5 ? 0 : (C - B * D) / q, 0, 1), on = a.clone().addScaledVector(u, s), t = on.clone().sub(ray.o).dot(ray.d);
    return t > 0.4 && t < ray.end + 0.6 && ray.o.clone().addScaledVector(ray.d, t).distanceTo(on) < r + 0.05 ? [t, on] : [Infinity];
}
function gunTarget() {
    const ray = aimRay(), hits = [], add = (t, what, thing, at) => { if (t < Infinity) hits.push({ t, what, thing, at }); };
    for (const r of world.rats || []) if (r.g.visible) add(rayNear(ray, r.p.x, r.p.y + 0.06, r.p.z, 0.17), 'rat', r);
    for (const d of world.strays || []) if (d.g.visible && ['wait', 'friend', 'afraid'].includes(d.state)) add(rayNear(ray, d.x, 0.24, d.z, 0.27), 'stray', d);
    for (const h of hunters) if (!h.busy && h.grace <= 0) add(rayBody(ray, h.p), 'ghost', h);
    if (grudge?.mode && grudge.mode !== 'kill') add(rayBody(ray, grudge.p), 'her', grudge);
    if (phantom?.mode === 'stand' || phantom?.mode === 'behind') add(rayBody(ray, phantom.body.group.position), 'phantom', phantom);
    if (world.eater?.body.group.visible) add(rayBody(ray, world.eater.p, 1.3, 0.7), 'eater', world.eater);
    for (const u of world.usables) if (u.box && !u.open) add(rayNear(ray, u.at.x, 0.3, u.at.z, 0.34), 'lock', u);
    for (const f of world.fixtures) if (f.mode !== 'dead' && f.level > 0.05) add(rayNear(ray, f.x, f.y, f.z, def().final ? 0.5 : 0.4), 'lamp', f);
    for (const p of world.pipes) { const [t, at] = rayPipe(ray, p); add(t, 'pipe', p, at); }
    return { ray, hit: hits.sort((a, b) => a.t - b.t)[0] };
}
function shoot() {
    if (!gun || gun.who !== P.id || P.hidden || P.noteOpen || P.question || gun.wait > 0) return;
    gun.wait = 0.42;
    if (hushed || strayBusy()) { audio.play('gunLoad', { vol: 0.4, rate: 1.5, wet: 0 }); return; } // it will not fire in there
    if (gun.fake && (P.sanity < 45 || gun.left <= 3)) { // it was never there
        gun = null; armed(); audio.hush(3); audio.play('tick', { vol: 0.9, wet: 0 }); audio.play('childBang', { vol: 1, delay: 0.75, wet: 0.3 }); after(1.5, () => showToast('YOU ARE HOLDING NOTHING', 3200, true)); P.sanity = Math.max(1, P.sanity - 8); return;
    }
    if (!gun.left) { audio.play('tick', { vol: 0.8, wet: 0.2 }); return; }
    const { ray, hit } = gunTarget(), at = hit ? ray.o.clone().addScaledVector(ray.d, hit.t) : null;
    gun.left--; gun.flash = 0.13; gun.triple = null;
    audio.play('gunshot', { vol: 1.2, rate: rand(0.95, 1.05), wet: 0.9 }); audio.deafen(1.4);
    if (!calm) P.shake = Math.max(P.shake, 0.5); P.pitch = Math.min(1.4, P.pitch + 0.035); P.bpm = Math.min(188, P.bpm + 18);
    if (hit?.what === 'pipe') { // the one clever use: the noise is over there
        const p = hit.at; audio.play('clang', { out: audio.at(p.x, p.z, p.y), vol: 1.6, rate: rand(0.85, 1.15) }); makeNoise(p.x, p.z, 60); gunTell('pipe', 'THE PIPE RINGS. THEY GO TO THE SOUND, NOT TO YOU');
    } else { makeNoise(pos.x, pos.z, 60); if (hit?.what !== 'ghost') gunTell('loud', 'EVERYTHING ON THIS FLOOR HEARD THAT'); }
    // The flash shows what is really there: one, with two more beside it
    const near = hit?.what === 'ghost' ? hit.thing : hunters.filter(h => !h.busy && h.grace <= 0 && h.role !== 'runner' && dist2(h.p, pos) < 13 && facing(h.p) > 0.7 && sees(h.p, pos))[0];
    if (near) {
        const s = { x: -(near.p.z - pos.z), z: near.p.x - pos.x }, l = Math.hypot(s.x, s.z) || 1; gun.triple = { h: near, extra: [] }; near.body.group.visible = true;
        for (const [b, k] of [[phantom && !phantom.mode ? phantom.body : null, 1.1], [grudge && !grudge.mode ? grudge.body : null, -1.2]]) if (b) { const x = near.p.x + s.x / l * k, z = near.p.z + s.z / l * k; if (world.blocked(x, z, 0.3)) continue; b.group.position.set(x, 0, z); b.group.rotation.set(0, Math.atan2(pos.x - x, pos.z - z), 0); b.group.visible = true; gun.triple.extra.push(b); }
    }
    if (hit) gunHit(hit, at);
    // Someone is counting
    const left = gun.left, side = pick([-1, 1]); after(hit?.what === 'ghost' ? 2.6 : 1.3, () => left ? audio.ear(GUN_SAY[left], side, 0.8, 0) : audio.ear('childLaugh', side, 0.6, 0));
}
function gunHit({ what, thing }, at) {
    if (what === 'rat') {
        world.rats = world.rats.filter(r => r !== thing); thing.g.rotation.set(0, thing.yaw, 1.5); thing.p.y = thing.home ? thing.p.y : 0.03; thing.g.scale.set(1.15, 0.6, 1.1);
        const m = world.add(new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2), rawMats().blood)); m.position.set(thing.p.x, thing.p.y - 0.015, thing.p.z); m.rotation.y = rand(0, 6);
        audio.play('squeak', { out: audio.at(thing.p.x, thing.p.z, 0.1), vol: 0.9, rate: 0.7 }); audio.play('stepGoo', { out: audio.at(thing.p.x, thing.p.z, 0.1), vol: 1.6 }); addScore(20);
        if (Math.random() < 0.4) after(0.5, () => { addCoins(1); showToast('IT HAD EATEN A COIN. +1', 1800); }); else gunTell('rat', 'ONE SHOT. THIS GUN WORKS');
    } else if (what === 'stray') {
        if (thing.bad) { // it only smiles
            thing.good.g.visible = false; thing.bad.g.visible = true; thing.bad.g.scale.setScalar(1); thing.bad.head.rotation.set(-0.25, 0, 0.5); thing.bad.jaw.rotation.set(0.3, 0, 0); audio.hush(2); audio.play('childLaugh', { out: audio.at(thing.x, thing.z, 0.3), vol: 1.1, rate: 0.7 });
            after(1.1, () => { if (thing.state === 'wait') { thing.good.g.visible = true; thing.bad.g.visible = false; thing.bad.g.scale.setScalar(thing.kind === 'cat' ? 1.75 : 1.45); } }); return;
        }
        // The shot goes wide. It runs, and the others heard
        audio.play(CRY[thing.kind].sad, { out: audio.at(thing.x, thing.z, 0.3), vol: 1.5, rate: 1.4 }); P.sanity = Math.max(1, P.sanity - 50); P.flashFail = Math.max(P.flashFail, 0.7); thing.state = 'gone'; after(0.15, () => { thing.g.visible = false; });
        for (const d of world.strays) if (d.state === 'wait' && !d.bad) d.state = 'afraid'; after(1.2, () => showToast('IT TRUSTED YOU. SANITY -50%', 3200, true));
    } else if (what === 'lock') { const key = bag.key; bag.key = true; audio.play('clang', { out: audio.at(at.x, at.z, 0.4), vol: 1, rate: 1.7 }); openBox(thing); bag.key = key; }
    else if (what === 'lamp') {
        thing.mode = 'dead'; thing.level = 0; audio.play('lampPop', { out: audio.at(thing.x, thing.z, thing.y), vol: 1.5 });
        if (def().final) { blackout = 5; for (const h of hunters) h.lost = 4; after(0.5, () => showToast('THE LIGHTS GO OUT. THEY CANNOT FIND YOU. RUN', 2600)); }
    } else if (what === 'ghost') {
        if (thing.role === 'runner') { audio.play('childLaugh', { vol: 0.5, rate: 0.7 }); return; }
        // It stops. It tilts its head. Then it comes
        thing.shot = 1.5; thing.body.twitch = [0, 0.2, 1.1]; audio.hush(1.7); audio.play('bones', { out: audio.at(thing.p.x, thing.p.z, 1.6), vol: 1.3, rate: 0.7, delay: 0.5 });
        if (!gun.back) { gun.back = true; const f = forward(), x = pos.x - f.x * 1.2, z = pos.z - f.z * 1.2; audio.play('casing', { out: audio.at(x, z, 0.1), vol: 1.5, delay: 0.95 }); after(3.6, () => audio.ear('youDropped', pick([-1, 1]), 0.9, 0)); }
    } else if (what === 'her') { if (thing.mode === 'peep') { thing.hunt = true; thing.mode = 'drop'; thing.t = 0; audio.scream(thing.p.x, thing.p.z, 1.2, 'grudge'); } }
    else if (what === 'phantom' || what === 'eater') audio.play('childLaugh', { out: audio.at(at.x, at.z, 1.5), vol: 1, rate: 0.75 });
}
function updateGun(dt) { // runs after the creatures have moved, for whoever holds it
    if (!gun) return;
    const me = P; usePlayer(everyone[gun.who]); gun.wait -= dt;
    if (gun.flash > 0) {
        gun.flash -= dt; const on = gun.flash > 0, f = forward();
        P.glow = on ? { x: pos.x + f.x * 0.5, y: pos.y - 0.1, z: pos.z + f.z * 0.5, color: 0xffe0b0, range: 26, power: calm ? 1.2 : 2.6 } : null;
        if (gun.triple) { gun.triple.h.body.group.visible = on; if (!on) { gun.triple.extra.forEach(b => { b.group.visible = false; }); gun.triple = null; } }
    }
    // Point it at a frightened animal, and it knows
    if ((gun.look = (gun.look || 0) - dt) < 0 && P.state === 'up' && world.strays?.length) {
        gun.look = 0.15; const ray = aimRay(9);
        for (const d of world.strays) { const was = d.cower; d.cower = !d.bad && d.state !== 'gone' && gun.left > 0 && rayNear(ray, d.x, 0.24, d.z, 0.3) < Infinity; if (d.cower && !was && !(clock < d.cried)) { d.cried = clock + 4; audio.play(CRY[d.kind].sad, { out: audio.at(d.x, d.z, 0.3), vol: 1, rate: 1.35 }); } }
    }
    usePlayer(me);
}
// ---------- The hospital: wards, a wash room, an autopsy room and a morgue, and everything that rots in them ----------
const fewer = matchMedia('(pointer: coarse)').matches ? 0.5 : 1; // phones get half the flies, maggots and rain
const RAW = {}; // materials that only these floors need, painted the first time you get there
function rawMats() {
    if (RAW.pus) return RAW;
    const paper = (size, tile, paint, extra = {}) => { const m = new THREE.MeshStandardMaterial({ map: canvasTexture(size, size, paint), roughness: 0.9, ...extra }); m.userData.tile = tile; return m; };
    const mark = (w, h, paint, extra = {}) => new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -1, map: canvasTexture(w, h, paint), ...extra });
    const tiles = (g, w, base, line, n, broken) => {
        g.fillStyle = base; g.fillRect(0, 0, w, w); const s = w / n;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            g.fillStyle = `rgba(${pick(['0,0,0', '60,50,20', '255,255,240'])},${rand(0, 0.12)})`; g.fillRect(i * s, j * s, s, s);
            if (Math.random() < broken) { g.fillStyle = pick(['#3a352b', '#2a2721']); g.beginPath(); g.moveTo(i * s, j * s); g.lineTo((i + 1) * s, j * s); g.lineTo((i + rand(0.2, 1)) * s, (j + rand(0.5, 1)) * s); g.lineTo(i * s, (j + rand(0.3, 1)) * s); g.fill(); }
        }
        g.strokeStyle = line; g.lineWidth = 2; for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, w); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
    };
    const runs = (g, w, h, n, colors, long = 0.5) => { for (let i = 0; i < n; i++) { const x = rand(0, w), y = rand(0, h * 0.5), l = rand(0.1, long) * h, s = g.createLinearGradient(0, y, 0, y + l), c = pick(colors); s.addColorStop(0, `rgba(${c},0.6)`); s.addColorStop(1, `rgba(${c},0)`); g.fillStyle = s; g.fillRect(x, y, rand(1, 7), l); } };
    // A thick pool: a soft edge, a body, and lumps inside it
    const pool = (g, w, edge, body, core, n = 13, spread = 0.27) => {
        const blobs = Array.from({ length: n }, (_, i) => { const a = i * 2.4 + rand(-0.4, 0.4), d = i ? rand(0.07, spread) * w : 0; return [w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, (i ? rand(0.05, 0.15) : 0.19) * w]; });
        const pour = (grow, color, blur) => { g.filter = `blur(${blur}px)`; g.fillStyle = color; g.beginPath(); for (const [x, y, r] of blobs) if (r + grow > 2) { g.moveTo(x + r + grow, y); g.arc(x, y, r + grow, 0, 7); } g.fill(); g.filter = 'none'; };
        pour(w * 0.03, edge, w * 0.018); pour(0, body, 3); pour(-w * 0.03, core, w * 0.014);
        for (let i = 0; i < 26; i++) { const a = rand(0, 7), d = rand(0.28, 0.46) * w; g.fillStyle = body; g.beginPath(); g.arc(w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, rand(1, w * 0.012), 0, 7); g.fill(); } // spatter
        g.globalCompositeOperation = 'source-atop';
    };
    const cloth = blood => (g, w) => {
        g.fillStyle = '#8d8874'; g.fillRect(0, 0, w, w); grime(g, w, w, 4000); stains(g, w, 7, 'rgba(120,96,30,0.4)');
        for (let i = 0; i < 22; i++) { g.strokeStyle = `rgba(40,36,26,${rand(0.06, 0.2)})`; g.lineWidth = rand(2, 9); g.beginPath(); g.moveTo(rand(0, w), 0); g.quadraticCurveTo(rand(0, w), w / 2, rand(0, w), w); g.stroke(); }
        g.filter = 'blur(3px)'; for (let i = 0; i < blood; i++) { const x = rand(0.25, 0.75) * w, y = rand(0.15, 0.85) * w, r = rand(0.04, 0.17) * w, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(52,5,4,0.95)'); s.addColorStop(0.75, 'rgba(84,10,7,0.85)'); s.addColorStop(1, 'rgba(96,30,14,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); } g.filter = 'none';
    };
    const shine = { envMap: MAT.puddle.envMap };
    return Object.assign(RAW, {
        wall: paper(512, 3.1, (g, w) => { // tiles as high as your shoulder, sick green paint above
            tiles(g, w, '#7e8370', 'rgba(38,40,28,0.75)', 16, 0.03); g.fillStyle = '#66735e'; g.fillRect(0, 0, w, w * 0.52); g.fillStyle = '#39473c'; g.fillRect(0, w * 0.5, w, 11);
            for (let i = 0; i < 16; i++) { g.fillStyle = pick(['#a49f8a', '#5d5c4c']); g.beginPath(); const x = rand(0, w), y = rand(0, w * 0.45); for (let k = 0; k < 9; k++) g.lineTo(x + Math.cos(k * 0.7) * rand(6, 34), y + Math.sin(k * 0.7) * rand(6, 26)); g.fill(); } // paint coming off
            grime(g, w, w, 9000); stains(g, w, 9, 'rgba(48,40,14,0.5)'); runs(g, w, w, 40, ['58,46,16', '30,34,18', '84,12,8'], 0.7);
            const s = g.createLinearGradient(0, w * 0.8, 0, w); s.addColorStop(0, 'rgba(20,18,8,0)'); s.addColorStop(1, 'rgba(20,18,8,0.8)'); g.fillStyle = s; g.fillRect(0, w * 0.8, w, w * 0.2);
        }),
        plaster: paper(256, 2.4, (g, w) => { plain('#77836c')(g, w); stains(g, w, 7, 'rgba(48,40,14,0.5)'); }),
        cold: paper(512, 3.1, (g, w) => { tiles(g, w, '#7f8a87', 'rgba(34,44,46,0.8)', 20, 0.04); grime(g, w, w, 7000); stains(g, w, 8, 'rgba(60,48,20,0.45)'); runs(g, w, w, 46, ['70,8,6', '58,46,16', '40,52,48'], 0.8); }),
        floor: paper(512, 4, (g, w) => { tiles(g, w, '#6d7061', 'rgba(16,16,10,0.8)', 8, 0.05); grime(g, w, w, 12000); for (let i = 0; i < 26; i++) { const x = rand(0, w), y = rand(0, w), r = rand(20, 90), s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, `rgba(${pick(['40,32,10', '70,62,18', '56,12,6'])},0.5)`); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); } }, { roughness: 0.55 }),
        ceiling: paper(256, 2.4, (g, w) => { tiled('#8f8b74', 'rgba(40,36,20,0.8)', 2)(g, w); stains(g, w, 7, 'rgba(66,44,12,0.7)'); }),
        enamel: paper(512, 2.7, (g, w) => { g.fillStyle = '#7f8272'; g.fillRect(0, 0, w, w); grime(g, w, w, 14000); for (let i = 0; i < 60; i++) { const x = rand(0, w), y = rand(0, w), r = rand(4, 34), s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(74,36,14,0.85)'); s.addColorStop(1, 'rgba(90,50,20,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); } runs(g, w, w, 30, ['70,36,14', '50,44,18', '62,8,6'], 0.4); }, { roughness: 0.5, metalness: 0.2 }),
        steel: paper(256, 0.95, (g, w) => { g.fillStyle = '#89918f'; g.fillRect(0, 0, w, w); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${pick(['0,0,0', '255,255,255'])},0.06)`; g.fillRect(rand(0, w), rand(0, w), rand(20, 120), 1); } stains(g, w, 5, 'rgba(70,40,18,0.5)'); runs(g, w, w, 8, ['70,8,6', '50,40,16']); }, { roughness: 0.38, metalness: 0.45 }),
        mattress: paper(256, 1, (g, w) => { plain('#948b6b')(g, w); g.fillStyle = 'rgba(50,60,70,0.25)'; for (let x = 0; x < w; x += 22) g.fillRect(x, 0, 6, w); stains(g, w, 8, 'rgba(96,66,16,0.6)'); stains(g, w, 7, 'rgba(66,8,6,0.75)'); }),
        sheet: paper(512, 1, cloth(5), { side: THREE.DoubleSide }), shroud: paper(512, 1, cloth(11), { side: THREE.DoubleSide }),
        curtain: paper(256, 1.6, (g, w) => { g.fillStyle = '#5f7a72'; g.fillRect(0, 0, w, w); grime(g, w, w, 4000); stains(g, w, 6, 'rgba(50,40,12,0.5)'); runs(g, w, w, 9, ['70,6,5'], 0.9); }, { side: THREE.DoubleSide }),
        bag: new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 0.34, metalness: 0.15 }),
        dead: paper(256, 0.4, (g, w) => { plain('#8d9079')(g, w); stains(g, w, 12, 'rgba(58,66,40,0.7)'); stains(g, w, 7, 'rgba(60,28,48,0.6)'); }, { roughness: 0.6 }),
        gut: new THREE.MeshStandardMaterial({ color: 0x3d1613, roughness: 0.16, metalness: 0.1, ...shine, envMapIntensity: 0.7 }),
        gore: new THREE.MeshStandardMaterial({ color: 0x200404, roughness: 0.18, ...shine, envMapIntensity: 0.7 }),
        bone: new THREE.MeshStandardMaterial({ color: 0x6e5c40, roughness: 0.55 }),
        tube: new THREE.MeshStandardMaterial({ color: 0xc2c6ae, transparent: true, opacity: 0.6, roughness: 0.15 }),
        saline: new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.12, side: THREE.DoubleSide, map: canvasTexture(128, 192, (g, w, h) => {
            g.fillStyle = 'rgba(196,204,184,0.62)'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(150,120,40,0.75)'; g.fillRect(0, h * 0.62, w, h * 0.38); g.fillStyle = 'rgba(110,20,12,0.5)'; g.fillRect(0, h * 0.84, w, h * 0.16);
            g.fillStyle = 'rgba(20,40,70,0.95)'; g.font = 'bold 15px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('SODIUM', w / 2, 40); g.fillText('CHLORIDE', w / 2, 57); g.fillText('0.9%', w / 2, 76); for (let i = 0; i < 9; i++) g.fillRect(14, 90 + i * 9, i % 3 ? 9 : 17, 2);
        }) }),
        pus: mark(512, 512, (g, w) => {
            pool(g, w, 'rgba(92,84,20,0.5)', 'rgba(158,150,66,0.94)', 'rgba(196,186,108,0.8)');
            for (let i = 0; i < 16; i++) { g.strokeStyle = `rgba(${pick(['120,20,12', '96,104,30', '222,214,150'])},0.45)`; g.lineWidth = rand(2, 8); g.beginPath(); const x = rand(130, 380), y = rand(130, 380); g.moveTo(x, y); g.bezierCurveTo(x + rand(-90, 90), y + rand(-90, 90), x + rand(-90, 90), y + rand(-90, 90), x + rand(-90, 90), y + rand(-90, 90)); g.stroke(); }
            for (let i = 0; i < 60; i++) { const x = rand(100, 410), y = rand(100, 410), r = rand(2, 11); g.fillStyle = 'rgba(100,92,30,0.65)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = 'rgba(226,218,158,0.85)'; g.beginPath(); g.arc(x - r * 0.2, y - r * 0.25, r * 0.72, 0, 7); g.fill(); } // blisters
        }, { roughness: 0.16, color: 0x625f4a, ...shine, envMapIntensity: 0.55 }),
        vomit: mark(512, 512, (g, w) => {
            pool(g, w, 'rgba(70,52,16,0.45)', 'rgba(128,98,42,0.93)', 'rgba(152,116,54,0.7)', 17, 0.32);
            for (let i = 0; i < 260; i++) { g.fillStyle = pick(['#a4552a', '#c49a56', '#6d6a2a', '#d8c68c', '#5b2f18', '#8f7b38']); g.beginPath(); g.ellipse(rand(80, 430), rand(80, 430), rand(2, 9), rand(2, 6), rand(0, 3), 0, 7); g.fill(); }
        }, { roughness: 0.26, color: 0x665e4c, ...shine, envMapIntensity: 0.4 }),
        blood: mark(512, 512, (g, w) => { pool(g, w, 'rgba(50,8,4,0.6)', 'rgba(68,5,4,0.96)', 'rgba(38,3,3,0.8)'); }, { roughness: 0.14, color: 0x6e6a6a, ...shine, envMapIntensity: 0.45 }),
        stain: mark(512, 512, (g, w) => { pool(g, w, 'rgba(96,40,18,0.75)', 'rgba(74,9,6,0.92)', 'rgba(40,4,4,0.85)', 15, 0.3); }, { roughness: 0.7, color: 0x7a7470 }), // soaked in and dried
        smear: mark(256, 512, (g, w, h) => { for (let i = 0; i < 70; i++) { const x = w / 2 + rand(-1, 1) * rand(0, w * 0.4), y = rand(0, h * 0.3), l = rand(h * 0.3, h * 0.68), s = g.createLinearGradient(0, y, 0, y + l); s.addColorStop(0, 'rgba(62,5,4,0)'); s.addColorStop(0.3, 'rgba(62,5,4,0.55)'); s.addColorStop(1, 'rgba(62,5,4,0)'); g.fillStyle = s; g.fillRect(x, y, rand(1, 13), l); } }, { roughness: 0.35, color: 0x8a8484 }),
        maggot: new THREE.MeshStandardMaterial({ color: 0xb9ae86, roughness: 0.3, emissive: 0x1c1a10 }),
        fly: new THREE.MeshStandardMaterial({ color: 0x0c0f10, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide })
    });
}

// Something made of many parts, placed and turned as one. Everything goes into the merged level mesh
function prop(w, x, z, yaw = 0, y = 0) {
    const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), v = new THREE.Vector3(), quarter = Math.abs(Math.sin(yaw)) > 0.7;
    return {
        w, x, z, yaw,
        point(px, py, pz) { v.set(px, py, pz).applyMatrix4(M); return [v.x, v.y, v.z]; },
        geo(g, mat) { g.applyMatrix4(M); w.merge(g, mat); },
        box(px, py, pz, bw, bh, bd, mat, rx = 0, ry = 0, rz = 0) {
            const g = new THREE.BoxGeometry(bw, bh, bd), uv = g.attributes.uv, t = mat.userData.tile || 1, f = [[bd, bh], [bd, bh], [bw, bd], [bw, bd], [bw, bh], [bw, bh]];
            for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * f[i >> 2][0] / t, uv.getY(i) * f[i >> 2][1] / t);
            if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz);
            this.geo(g.translate(px, py, pz), mat);
        },
        rod(a, b, r, mat = MAT.steel) { w.pipe(...this.point(...a), ...this.point(...b), r, mat); },
        flat(mat, px, py, pz, sx, sz, turn = 0) { this.geo(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2).rotateY(turn).translate(px, py, pz), mat); },
        solid(px, pz, sx, sz, o = {}) { const [cx, , cz] = this.point(px, 0, pz), a = (quarter ? sz : sx) / 2, b = (quarter ? sx : sz) / 2; w.colliders.push({ minX: cx - a, maxX: cx + a, minZ: cz - b, maxZ: cz + b, tall: false, top: 1, ...o }); }
    };
}
const tubeOf = (points, r, seg = 24, sides = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), seg, r, sides);

// ----- Things that crawl, and what they crawl in -----
function spill(w, kind, x, z, r, y = 0) {
    w.merge(new THREE.PlaneGeometry(r * 2.5, r * 2.5).rotateX(-Math.PI / 2).rotateY(rand(0, 6.3)).translate(x, y + rand(0.007, 0.018), z), RAW[kind]);
    if (!y) w.puddles.push({ x, z, r: r * 0.8, goo: true });
}
const rot = (w, x, y, z, r, flies, maggots, land = []) => w.rot.push({ x, y, z, r, flies, maggots, land }); // a place that has gone bad

// ----- Furniture -----
const BED = 0.7; // how high the mattress is
function bed(w, x, z, yaw, { body = null, drip = 0, stained = true } = {}) { // the head end is towards -z
    const p = prop(w, x, z, yaw), E = RAW.enamel;
    for (const s of [-1, 1]) {
        p.box(s * 0.46, 0.5, 0, 0.05, 0.07, 2.02, E);
        for (const e of [-1, 1]) { p.rod([s * 0.46, 0.06, e * 1.01], [s * 0.46, e < 0 ? 1.18 : 0.98, e * 1.01], 0.022, E); p.geo(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 10).rotateZ(Math.PI / 2).translate(s * 0.46, 0.055, e * 1.01), MAT.dark); }
        if (Math.random() < 0.7) { const drop = pick([0, 0, -0.3]), l = 1.1; for (const y of [0.78, 0.93, 1.06]) p.rod([s * 0.5, y + drop, -l / 2 - 0.1], [s * 0.5, y + drop, l / 2 - 0.1], 0.011); for (const q of [-0.6, 0, 0.4]) p.rod([s * 0.5, 0.52 + drop * 0.5, q - 0.05], [s * 0.5, 1.06 + drop, q - 0.05], 0.011); }
    }
    for (const [e, top] of [[-1, 1.18], [1, 0.98]]) { p.rod([-0.46, top, e * 1.01], [0.46, top, e * 1.01], 0.022, E); p.rod([-0.46, 0.6, e * 1.01], [0.46, 0.6, e * 1.01], 0.016, E); for (let i = -3; i < 4; i++) p.rod([i * 0.12, 0.6, e * 1.01], [i * 0.12, top, e * 1.01], 0.009, E); }
    p.box(0, 0.46, 0, 0.9, 0.03, 2, MAT.rustMetal);
    p.box(0, 0.61, 0.02, 0.9, 0.17, 1.96, RAW.mattress);
    const pillow = new THREE.SphereGeometry(0.5, 18, 12), v = pillow.attributes.position, seed = rand(0, 50);
    for (let i = 0; i < v.count; i++) { const q = [v.getX(i), v.getY(i), v.getZ(i)].map((c, k) => Math.sign(c) * Math.pow(Math.abs(c) * 2, 0.6) * [0.29, 0.06, 0.18][k]); v.setXYZ(i, q[0], q[1] - 0.03 * noise3(q[0] * 7 + seed, 1, q[2] * 7) , q[2]); }
    pillow.computeVertexNormals(); p.geo(pillow.translate(rand(-0.04, 0.04), BED + 0.05, -0.79), RAW.sheet);
    if (stained) {
        p.flat(RAW.stain, rand(-0.06, 0.06), BED + 0.006, rand(-0.25, 0.25), 0.86, rand(1.1, 1.7));
        const s = pick([-1, 1]), run = new THREE.PlaneGeometry(rand(0.5, 1), 0.5).rotateY(s * Math.PI / 2).translate(s * 0.464, 0.44, rand(-0.3, 0.3)); p.geo(run, RAW.smear); // it ran down the side
        const [bx, , bz] = p.point(s * 0.62, 0, rand(-0.3, 0.3)); spill(w, 'blood', bx, bz, rand(0.35, 0.6));
    }
    if (body === 'covered') shroud(p, BED);
    else if (!body && Math.random() < 0.75) { // a sheet thrown half off
        const g = new THREE.PlaneGeometry(1.25, 1.2, 22, 18).rotateX(-Math.PI / 2), a = g.attributes.position, off = pick([-1, 1]) * rand(0.12, 0.3), sd = rand(0, 90);
        for (let i = 0; i < a.count; i++) { const X = a.getX(i) + off, Z = a.getZ(i) + 0.42, over = Math.max(0, Math.abs(X) - 0.46); a.setXYZ(i, Math.sign(X) * Math.min(Math.abs(X), 0.485 + over * 0.12), BED + 0.02 + 0.09 * noise3(X * 6 + sd, 3, Z * 6) * (over ? 0.4 : 1) - over * 0.95, Z + 0.1 * noise3(X * 4, sd, Z * 3)); }
        g.computeVertexNormals(); p.geo(g, RAW.sheet);
    }
    p.solid(0, 0, 1.02, 2.1, { low: true });
    if (drip) dripStand(p, pick([-1, 1]) * 0.78, -0.72, drip > 1);
    return p;
}
// A dead shape under a sheet that is too short: the feet stick out
function shroud(p, top) {
    const g = new THREE.PlaneGeometry(1.24, 1.86, 30, 46).rotateX(-Math.PI / 2), a = g.attributes.position, sd = rand(0, 90);
    const lumps = [[0, -0.78, 0.13, 0.15, 0.2], [0, -0.38, 0.24, 0.26, 0.23], [0, 0, 0.21, 0.3, 0.19], [-0.1, 0.5, 0.1, 0.4, 0.15], [0.1, 0.5, 0.1, 0.4, 0.15], [-0.27, -0.1, 0.08, 0.4, 0.1], [0.27, -0.1, 0.08, 0.4, 0.1]];
    for (let i = 0; i < a.count; i++) {
        const X = a.getX(i), Z = a.getZ(i) - 0.08, over = Math.max(0, Math.abs(X) - 0.43); let h = 0;
        for (const [cx, cz, rx, rz, up] of lumps) h = Math.max(h, up * Math.exp(-Math.pow(Math.hypot((X - cx) / rx, (Z - cz) / rz), 2.6) * 0.6));
        h += 0.022 * noise3(X * 16 + sd, 1, Z * 5) + 0.012 * Math.sin(X * 40 + Z * 9 + sd) * (1 - Math.min(1, h * 4));
        a.setXYZ(i, Math.sign(X) * Math.min(Math.abs(X), 0.46 + over * 0.1), top + 0.012 + h * (over ? 0.1 : 1) - over * 0.9, Z);
    }
    g.computeVertexNormals(); p.geo(g, RAW.shroud);
    for (const s of [-1, 1]) {
        p.geo(new THREE.SphereGeometry(0.05, 12, 10).scale(0.9, 1.9, 1).rotateX(0.15).rotateZ(-s * 0.3).translate(s * 0.1, top + 0.12, 0.93), RAW.dead); p.geo(new THREE.CylinderGeometry(0.036, 0.045, 0.2, 10).rotateX(Math.PI / 2).translate(s * 0.095, top + 0.055, 0.82), RAW.dead);
        for (let i = 0; i < 5; i++) p.geo(new THREE.SphereGeometry(i ? 0.012 : 0.018, 8, 6).scale(1, 1.5, 1).translate(s * (0.085 + i * 0.019), top + 0.222 - i * 0.012, 0.935), RAW.dead);
    }
    p.box(0.1, top + 0.15, 0.995, 0.075, 0.12, 0.004, PROP.mask, 0, 0, 0.2); p.rod([0.09, top + 0.225, 0.95], [0.1, top + 0.2, 0.995], 0.002, MAT.dark); // the tag
}
// A bent drip stand. The bag is torn and hangs by one corner, and what is left in it falls from the needle
function dripStand(p, px, pz, moving) {
    const lean = rand(-0.07, 0.07), top = [px + lean, 1.92, pz], hook = [px + lean + 0.16, 1.9, pz];
    p.rod([px, 0.1, pz], [px + lean * 0.4, 1.05, pz], 0.016); p.rod([px + lean * 0.4, 1.05, pz], top, 0.011);
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; p.rod([px, 0.12, pz], [px + Math.cos(a) * 0.27, 0.07, pz + Math.sin(a) * 0.27], 0.012); p.geo(new THREE.SphereGeometry(0.028, 8, 6).translate(px + Math.cos(a) * 0.27, 0.03, pz + Math.sin(a) * 0.27), MAT.dark); }
    p.rod([px + lean - 0.16, 1.9, pz], hook, 0.008); for (const s of [-1, 1]) p.rod([px + lean + s * 0.16, 1.9, pz], [px + lean + s * 0.18, 1.96, pz], 0.006);
    const sack = new THREE.BoxGeometry(0.14, 0.23, 0.05, 8, 10, 2), v = sack.attributes.position;
    for (let i = 0; i < v.count; i++) { const x = v.getX(i), y = v.getY(i), low = 0.5 - y / 0.23; v.setXYZ(i, x * (0.86 + 0.24 * Math.sin(low * 3)), y - 0.012 * Math.cos(x * 50), v.getZ(i) * (0.15 + 1.1 * Math.sin(low * 2.8) * (1 - Math.pow(Math.abs(x) / 0.075, 2) * 0.8))); }
    sack.computeVertexNormals(); sack.translate(-0.06, -0.12, 0).rotateZ(0.42);
    const flap = new THREE.PlaneGeometry(0.06, 0.1, 2, 3).rotateZ(-0.7).rotateY(0.5).translate(0.03, -0.27, 0.03), end = [-0.13, -1.38, 0.09];
    const hose = tubeOf([[0.0, -0.24, 0], [0.03, -0.5, 0.02], [-0.07, -0.75, 0.05], [0.05, -0.95, -0.04], [-0.02, -1.15, 0.02], end], 0.005, 40, 5), needle = new THREE.CylinderGeometry(0.0022, 0.0008, 0.06, 5).translate(end[0], end[1] - 0.03, end[2]);
    const parts = [[sack, RAW.saline], [flap, RAW.saline], [hose, RAW.tube], [needle, MAT.steel]], at = p.point(...hook);
    if (moving) { const g = new THREE.Group(); parts.forEach(([geo, mat]) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); }); g.position.set(...at); g.rotation.y = p.yaw; p.w.add(g); p.w.swings.push({ g, seed: rand(0, 9) }); }
    else parts.forEach(([geo, mat]) => p.geo(geo.translate(...hook), mat));
    addLeak(p.w, ...p.point(hook[0] + end[0], hook[1] + end[1] - 0.06, hook[2] + end[2]), 0.32);
    p.solid(px, pz, 0.3, 0.3);
}
// He has been here for weeks, and the rats found him first
function layCorpse(p, top = BED, alone = false) { // alone: the rats have not found this one yet
    const w = p.w, c = new Creature('corpse'), hold = new THREE.Group(), b = c.bones;
    hold.position.set(p.x, 0, p.z); hold.rotation.y = p.yaw; hold.add(c.group); w.add(hold);
    c.setSize(0.82); c.group.position.set(0, top + 0.09, 0.95); c.group.rotation.x = -Math.PI / 2;
    for (const k in b) b[k].rotation.set(0, 0, 0);
    b.hips.position.y = JOINTS.hips[1];
    b.head.rotation.set(-0.18, 0.75, 0.12); b.jaw.rotation.x = 0.62; b.spine.rotation.z = 0.04;
    b.armR.rotation.set(0, 0, 0.62); b.foreR.rotation.set(top > 0.5 ? 1.25 : 0.05, 0, top > 0.5 ? 0.1 : 0.5); b.handR.rotation.set(0.25, 0.4, 0); // one arm hangs over the edge
    b.armL.rotation.set(0.05, 0, -0.42); b.foreL.rotation.set(-0.12, 0, 1.15); b.handL.rotation.set(0.5, 0, 0.2);
    b.legR.rotation.set(-0.5, 0, 0.12); b.shinR.rotation.x = 0.95; b.legL.rotation.z = -0.1;
    const put = (bone, geo, mat) => { const m = new THREE.Mesh(geo, mat), j = JOINTS[bone]; geo.translate(-j[0], -j[1], -j[2]); m.castShadow = m.receiveShadow = true; b[bone].add(m); };
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { // bare ribs, some of them snapped
        const y = 1.46 + i * 0.056, k = 0.86 + 0.14 * Math.sin(i / 5 * Math.PI), arc = [[s * 0.03, y + 0.06, -0.085], [s * 0.125 * k, y + 0.045, -0.06], [s * 0.168 * k, y + 0.015, 0.01], [s * 0.125 * k, y - 0.01, 0.09], [s * 0.05, y - 0.005, 0.122], [s * 0.012, y + 0.01, 0.124]];
        put('spine', tubeOf(arc.map(([x, q, z]) => [x * 0.97 + rand(-0.003, 0.003), q + rand(-0.006, 0.006), z * 0.96]).slice(0, (i * 7 + (s > 0 ? 3 : 0)) % 5 < 2 ? 4 : 6), rand(0.006, 0.0085), 18, 6), RAW.bone);
    }
    put('spine', tubeOf([[0, 1.46, 0.122], [0, 1.6, 0.126], [0, 1.78, 0.105]], 0.013, 8, 7), RAW.bone);
    const coil = Array.from({ length: 17 }, (_, i) => [Math.sin(i * 1.9) * 0.062, 1.3 + (i % 6) * 0.034 + rand(-0.01, 0.01), 0.035 + Math.cos(i * 2.3) * 0.028 + i * 0.0015]);
    put('spine', tubeOf(coil, 0.019, 130, 8), RAW.gut);
    put('spine', tubeOf([[-0.04, 1.36, 0.07], [-0.12, 1.33, 0.1], [-0.2, 1.3, 0.04], [-0.27, 1.27, -0.07], [-0.33, 1.2, -0.085], [-0.3, 1.1, -0.085], [-0.38, 1.05, -0.085], [-0.43, 1.12, -0.09], [-0.52, 1.12, top > 0.5 ? -0.14 : -0.09], [-0.555, 1.13, top > 0.5 ? -0.33 : -0.09]], 0.018, 80, 8), RAW.gut); // some of it has been pulled out over the side
    for (const [x, y, z, r] of [[0.04, 1.52, 0.02, 0.05], [-0.05, 1.56, 0.0, 0.045], [0.02, 1.62, 0.03, 0.04]]) put('spine', new THREE.SphereGeometry(r, 14, 10).scale(1, 1.3, 0.8).translate(x, y, z), RAW.gore);
    put('shinL', new THREE.CylinderGeometry(0.013, 0.017, 0.4, 9).translate(-0.135, 0.3, 0.0), RAW.bone); put('shinL', new THREE.CylinderGeometry(0.007, 0.007, 0.36, 7).translate(-0.158, 0.3, -0.015), RAW.bone); // gnawed clean below the knee
    put('shinL', new THREE.SphereGeometry(0.026, 10, 8).scale(1.2, 0.8, 1).translate(-0.135, 0.1, 0), RAW.bone);
    w.bodies.push({ g: hold, x: p.x, z: p.z });
    if (w.def.step === 'water') { const cloud = w.add(new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2), RAW.blood)); cloud.position.set(p.x, 0.352, p.z); cloud.renderOrder = 2; // on top of the water
        const [X, , Z] = p.point(0, 0, -0.15); rot(w, X, 0.75, Z, 0.7, 16, 0, []); return; }
    p.flat(RAW.blood, 0, top + 0.012, -0.1, 0.92, 1.5); p.flat(RAW.pus, 0.18, top + 0.016, 0.35, 0.6, 0.8, 1); p.flat(RAW.pus, -0.2, top + 0.018, -0.75, 0.45, 0.45, 2);
    // Where the rats sit: [x, y, z, which way, how big]
    if (!alone) for (const [x, y, z, yaw, size] of [[-0.29, top + 0.02, -0.1, 1.35, 1.35], [0.02, top + 0.19, -0.6, 0.15, 1.15], [0.3, top + 0.02, -0.2, -1.5, 1.4], [-0.17, top + 0.03, 0.7, 2.8, 1.2], [0.21, top + 0.03, -0.96, 0.9, 1.15], [0.1, top + 0.17, 0.16, 3.3, 1.2]]) { const [X, Y, Z] = p.point(x, y, z); makeRat(w, { x: X, y: Y, z: Z, yaw: yaw + p.yaw, size }); }
    if (!alone) for (const [x, z, yaw] of [[-0.95, 0.1, 1.2], [0.95, 0.5, -2]]) { const [X, , Z] = p.point(x, 0, z); makeRat(w, { x: X, y: 0, z: Z, yaw: yaw + p.yaw, size: 1.4 }); }
    const [cx, , cz] = p.point(0, 0, -0.15), skin = [[0, 0.17, -0.2], [0.1, 0.17, -0.4], [-0.1, 0.17, -0.05], [0.05, 0.21, -0.86], [0.1, 0.15, 0.35], [-0.3, 0.02, 0.3], [0.3, 0.02, 0.1], [0, 0.16, -0.55]].map(([x, y, z]) => p.point(x, top + y, z));
    rot(w, cx, top + 0.35, cz, 0.75, 34, 0, skin);
    for (const [x, y, z, r, n] of [[0, 0.155, -0.17, 0.085, 34], [0.06, 0.17, -0.83, 0.04, 14], [0.2, 0.022, 0.35, 0.2, 26], [-0.2, 0.024, -0.72, 0.14, 16], [-0.12, 0.09, 0.42, 0.05, 10]]) { const [X, Y, Z] = p.point(x, top + y, z); rot(w, X, Y, Z, r, 0, n); }
    for (const [x, z, r, kind] of [[-0.95, 0.1, 0.7, 'blood'], [0.95, 0.35, 0.65, 'pus'], [-0.9, -0.9, 0.55, 'vomit'], [0.2, 1.6, 0.7, 'pus']]) { const [X, , Z] = p.point(x, 0, z); spill(w, kind, X, Z, r); rot(w, X, 0.02, Z, r * 0.65, 4, 26); }
}
// The surgeon wanted to know if two could live as one. The second patient's head is sewn inside the first one's belly
function experiment(w, x, z) {
    const top = 0.985, cx = x - 0.85, mid = z - 0.17, p = prop(w, cx, mid, -Math.PI / 2), c = new Creature('corpse'), hold = new THREE.Group(), b = c.bones; // lying face down, head towards the table
    hold.position.set(cx, 0, mid); hold.rotation.y = p.yaw + Math.PI; hold.add(c.group); w.add(hold); w.bodies.push({ g: hold, x: cx, z: mid });
    c.setSize(0.82); c.group.position.set(0, top + 0.1, -0.95); c.group.rotation.x = Math.PI / 2;
    for (const k in b) b[k].rotation.set(0, 0, 0);
    b.hips.position.y = JOINTS.hips[1]; b.head.rotation.x = 0.12;
    b.armR.rotation.set(-0.15, 0, 0.75); b.foreR.rotation.set(-1.25, 0, 0); b.armL.rotation.set(-0.1, 0, -0.55); b.foreL.rotation.set(-1.3, 0, 0); b.legL.rotation.z = -0.1; b.legR.rotation.z = 0.14;
    p.box(0, 0.95, 0.42, 0.72, 0.05, 1.68, RAW.steel); for (const s of [-1, 1]) for (const e of [-0.3, 1.15]) p.rod([s * 0.3, 0, e], [s * 0.3, 0.95, e], 0.022);
    p.flat(RAW.blood, 0, 0.982, 0.2, 0.7, 1.2); p.solid(0, 0.42, 0.75, 1.7);
    for (let i = 0; i < 15; i++) { // sutures as thick as string, from his belly to her neck
        const a = i / 15 * 6.283, at = (r, off) => [x + off, 1.075 + Math.sin(a) * r, mid + Math.cos(a) * r];
        if (Math.sin(a) < -0.75) continue;
        w.merge(tubeOf([at(0.062, -0.17), at(0.105, -0.13), at(0.135, -0.07), at(0.125, -0.02)], 0.0042, 10, 5), MAT.dark);
    }
    for (let i = 0; i < 13; i++) { const q = 0.62 - i * 0.075; p.rod([-0.045, top + 0.185, q], [0.045, top + 0.185, q + 0.012], 0.0038); } // staples, all the way down the back
    // One bag for both of them, and a pump that ran for as long as there was power
    const s = prop(w, x + 0.35, z - 1.45); dripStand(s, 0, 0, true);
    for (const [bend, end] of [[[x - 0.1, 1.75, z - 1], [x - 0.75, 1.17, mid + 0.02]], [[x + 0.2, 1.6, z - 1.1], [x + 0.1, 1.05, z - 0.45]]]) w.merge(tubeOf([[x + 0.35, 1.7, z - 1.45], bend, [(bend[0] + end[0]) / 2, end[1] + 0.25, (bend[2] + end[2]) / 2], end], 0.008, 34, 6), RAW.gut);
    const m = prop(w, x - 1.5, z - 1.35); m.box(0, 0.45, 0, 0.6, 0.9, 0.5, RAW.enamel); m.box(0, 0.7, 0.255, 0.44, 0.24, 0.02, MAT.dark); for (const k of [-0.12, 0.12]) m.geo(new THREE.TorusGeometry(0.075, 0.008, 6, 20).translate(k, 0.7, 0.27), MAT.steel);
    for (let i = 0; i < 6; i++) m.geo(new THREE.CylinderGeometry(i % 2 ? 0.13 : 0.17, i % 2 ? 0.17 : 0.13, 0.05, 16).translate(0, 0.93 + i * 0.05, 0), RAW.bag); m.solid(0, 0, 0.6, 0.5); w.merge(tubeOf([[x - 1.5, 1.2, z - 1.35], [x - 1.4, 1.5, z - 0.9], [x - 1.05, 1.17, mid - 0.08]], 0.014, 24, 7), MAT.dark);
    // His drawing of it
    const board = new THREE.MeshStandardMaterial({ roughness: 0.95, map: w.own(canvasTexture(768, 512, (g, W, H) => {
        g.fillStyle = '#1d2723'; g.fillRect(0, 0, W, H); for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(150,160,150,0.035)'; g.fillRect(rand(0, W), rand(0, H), rand(60, 300), rand(10, 60)); }
        g.strokeStyle = g.fillStyle = 'rgba(206,208,192,0.85)'; g.lineWidth = 4; g.lineCap = 'round'; const line = (...q) => { g.beginPath(); q.forEach(([u, v], i) => i ? g.lineTo(u + rand(-3, 3), v + rand(-3, 3)) : g.moveTo(u, v)); g.stroke(); };
        g.beginPath(); g.arc(560, 120, 26, 0, 7); g.stroke(); line([560, 146], [560, 330]); line([560, 170], [610, 250]); line([560, 330], [535, 440]); line([560, 330], [590, 440]); g.beginPath(); g.ellipse(556, 250, 46, 58, 0, 0, 7); g.stroke();
        g.beginPath(); g.arc(548, 250, 24, 0, 7); g.stroke(); line([524, 250], [330, 262]); line([470, 254], [450, 330]); line([330, 262], [215, 240]); line([330, 262], [212, 292]); line([420, 90], [520, 205]); line([500, 200], [520, 205], [518, 184]);
        g.font = 'bold 30px "Courier New", monospace'; ['DAY 1  SOWN', 'DAY 3  1 HART OR 2?', 'DAY 6  THEY SHARE A PULS', 'DAY 9  STIL BREETHING'].forEach((t, i) => g.fillText(t, 26, 52 + i * 42)); g.font = 'bold 46px "Courier New", monospace'; g.save(); g.translate(230, 460); g.scale(-1, 1); g.fillText('NEXT: 3', -190, 0); g.restore(); stains(g, W, 5, 'rgba(80,6,4,0.7)');
    })) });;
    const e = prop(w, x - 2.2, -21.5); e.geo(new THREE.PlaneGeometry(1.8, 1.2).translate(0, 1.55, 0.04), board); e.box(0, 1.55, 0, 1.9, 1.3, 0.05, MAT.crate); for (const k of [-0.8, 0.8]) e.rod([k, 0, 0], [k, 0.95, 0], 0.025, MAT.crate); e.solid(0, 0, 1.9, 0.3);
}
function gurney(w, x, z, yaw, covered) {
    const p = prop(w, x, z, yaw), top = 0.82;
    for (const s of [-1, 1]) for (const e of [-1, 1]) { p.rod([s * 0.27, 0.1, e * 0.75], [s * 0.27, 0.72, -e * 0.55], 0.014); p.geo(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12).rotateZ(Math.PI / 2).translate(s * 0.27, 0.07, e * 0.75), MAT.dark); }
    for (const s of [-1, 1]) { p.rod([s * 0.31, 0.72, -0.98], [s * 0.31, 0.72, 0.98], 0.016); p.rod([s * 0.34, 0.95, -0.5], [s * 0.34, 0.95, 0.5], 0.01); for (const q of [-0.5, 0.5]) p.rod([s * 0.34, 0.72, q], [s * 0.34, 0.95, q], 0.01); }
    p.box(0, 0.76, 0, 0.62, 0.09, 1.96, RAW.bag);
    if (covered) shroud(p, top - 0.015); else { p.flat(RAW.stain, 0, top - 0.008, 0, 0.6, 1.4); for (const q of [-0.4, 0.35]) p.box(0, 0.8, q, 0.66, 0.012, 0.05, MAT.rust); }
    p.solid(0, 0, 0.72, 2, { low: true });
}
function bodyBag(w, x, z, yaw, y = 0, solid = true) {
    const p = prop(w, x, z, yaw, y), g = new THREE.SphereGeometry(1, 26, 18), a = g.attributes.position, sd = rand(0, 90);
    for (let i = 0; i < a.count; i++) { const X = a.getX(i), Y = a.getY(i), Z = a.getZ(i), n = 0.85 + 0.3 * noise3(X * 3 + sd, Y * 3, Z * 5); a.setXYZ(i, Math.sign(X) * Math.pow(Math.abs(X), 0.8) * 0.29 * n, Math.max(-0.02, Y * 0.2 * n) + 0.02, Math.sign(Z) * Math.pow(Math.abs(Z), 0.8) * 0.98); }
    g.computeVertexNormals(); p.geo(g, RAW.bag);
    p.geo(tubeOf(Array.from({ length: 9 }, (_, i) => { const t = -0.8 + i * 0.2; return [0.03 * Math.sin(i), 0.035 + 0.19 * Math.sqrt(1 - t * t * 0.95), t * 0.98]; }), 0.007, 30, 5), MAT.steel);
    if (solid) p.solid(0, 0, 0.55, 1.9, { low: true });
}
function wheelchair(w, x, z, yaw) {
    const p = prop(w, x, z, yaw);
    for (const s of [-1, 1]) {
        p.geo(new THREE.TorusGeometry(0.29, 0.015, 6, 26).rotateY(Math.PI / 2).translate(s * 0.29, 0.305, 0.12), MAT.dark); p.geo(new THREE.TorusGeometry(0.25, 0.007, 5, 24).rotateY(Math.PI / 2).translate(s * 0.32, 0.305, 0.12), MAT.steel);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI; p.rod([s * 0.29, 0.305 + Math.sin(a) * 0.28, 0.12 + Math.cos(a) * 0.28], [s * 0.29, 0.305 - Math.sin(a) * 0.28, 0.12 - Math.cos(a) * 0.28], 0.003); }
        p.geo(new THREE.TorusGeometry(0.07, 0.014, 6, 14).rotateY(Math.PI / 2).translate(s * 0.23, 0.085, -0.33), MAT.dark);
        p.rod([s * 0.23, 0.48, -0.25], [s * 0.23, 0.48, 0.22], 0.012); p.rod([s * 0.23, 0.12, -0.3], [s * 0.23, 0.48, -0.22], 0.012); p.rod([s * 0.23, 0.48, 0.2], [s * 0.23, 1, 0.27], 0.012); p.rod([s * 0.23, 1, 0.27], [s * 0.23, 1, 0.4], 0.014, MAT.dark); p.rod([s * 0.23, 0.7, -0.18], [s * 0.23, 0.7, 0.2], 0.018, MAT.dark);
        p.box(s * 0.12, 0.1, -0.48, 0.16, 0.015, 0.14, MAT.steel, 0.25);
    }
    p.box(0, 0.49, -0.02, 0.43, 0.03, 0.42, RAW.bag); p.box(0, 0.76, 0.235, 0.43, 0.4, 0.025, RAW.bag, 0.13); p.flat(RAW.stain, 0, 0.51, -0.02, 0.4, 0.4);
    w.colliders.push({ minX: x - 0.36, maxX: x + 0.36, minZ: z - 0.4, maxZ: z + 0.4, tall: false, low: true, top: 1 });
}
function curtain(w, x, z, yaw, len) { // on a rail, torn, and long unwashed
    const p = prop(w, x, z, yaw), g = new THREE.PlaneGeometry(len, 1.9, 60, 14), a = g.attributes.position, sd = rand(0, 90), uv = g.attributes.uv;
    for (let i = 0; i < a.count; i++) { const X = a.getX(i), Y = a.getY(i), low = 0.5 - Y / 1.9; a.setXYZ(i, X, Y + (low > 0.93 ? 0.3 * noise3(X * 5 + sd, 2, 1) : 0), Math.sin(X * 26 + sd) * (0.035 + 0.02 * low) + 0.08 * (noise3(X * 2 + sd, Y, 4) - 0.5)); uv.setXY(i, uv.getX(i) * len / 1.6, uv.getY(i)); }
    g.computeVertexNormals(); p.geo(g.translate(0, 1.2, 0), RAW.curtain);
    p.rod([-len / 2 - 0.1, 2.17, 0], [len / 2 + 0.1, 2.17, 0], 0.012); for (const s of [-1, 1]) p.rod([s * len / 2, 2.17, 0], [s * len / 2, 3.1, 0], 0.007);
    p.solid(0, 0, len, 0.12, { tall: true });
}
const signs = {};
function wardSign(w, x, y, z, text, yaw = 0, size = 1.7) {
    signs[text] = signs[text] || new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, emissive: 0x141a16, map: canvasTexture(512, 128, g => { g.fillStyle = '#c9cbb6'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#24483c'; g.fillRect(8, 8, 496, 112); g.font = 'bold 66px Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#dcdcc8'; g.fillText(text, 256, 88, 470); grime(g, 512, 128, 3500); stains(g, 512, 4, 'rgba(70,8,6,0.6)'); }) });
    for (const s of [0, Math.PI]) { const m = w.add(new THREE.Mesh(new THREE.PlaneGeometry(size, size / 4), signs[text])); m.material = signs[text]; m.position.set(x + Math.sin(yaw + s) * 0.012, y, z + Math.cos(yaw + s) * 0.012); m.rotation.y = yaw + s; }
}

// ----- The building -----
function buildHospital(w) {
    rawMats();
    const h = 3.1, T = 0.3, hw = 30, hd = 22, F = pick([-1, 1]), R = RAW; // F: now and then the whole floor is the other way round
    slab(w, hw * 2, hd * 2, R.floor, R.ceiling, h);
    w.chunk = 16;
    // A wall from one point to another. gaps are doorways: [where along it, how wide]
    const doors = [];
    const wall = (x0, z0, x1, z1, gaps = [], mat = R.wall, outer = 0) => {
        const along = z0 === z1, from = along ? x0 : z0, to = along ? x1 : z1, at = along ? z0 : x0;
        const piece = (a, b, y, ph, m, solid) => along ? w.box(F * (a + b) / 2, y, at, b - a, ph, T, m, { solid }) : w.box(F * at, y, (a + b) / 2, T, ph, b - a, m, { solid });
        let a = from;
        for (const [mid, wide] of [...gaps].sort((p, q) => p[0] - q[0]).concat([[to + 50, 100]])) {
            const b = Math.min(to, mid - wide / 2);
            if (b - a > 0.05) {
                piece(a, b, h / 2, h, mat, true);
                const n = Math.max(1, Math.floor((b - a) / 3.3));
                if (b - a > 1.5) for (let i = 0; i < n; i++) for (const s of outer ? [outer] : [-1, 1]) { const q = a + (i + 0.5) * (b - a) / n; w.faces.push(along ? { x: F * q, z: at + s * T / 2, nx: 0, nz: s, outer: Boolean(outer) } : { x: F * (at + s * T / 2), z: q, nx: F * s, nz: 0, outer: Boolean(outer) }); }
            }
            if (mid > to) break;
            piece(mid - wide / 2, mid + wide / 2, (h + 2.25) / 2, h - 2.25, R.plaster, false);
            for (const s of [-1, 1]) along ? w.box(F * (mid + s * wide / 2), 1.13, at, 0.07, 2.26, T + 0.08, R.enamel, { solid: false }) : w.box(F * at, 1.13, mid + s * wide / 2, T + 0.08, 2.26, 0.07, R.enamel, { solid: false });
            doors.push(along ? { x: F * mid, z: at, wide, along } : { x: F * at, z: mid, wide, along });
            a = mid + wide / 2;
        }
    };
    const D = 1.9, W2 = 2.3;
    wall(-hw, -hd, hw, -hd, [], R.cold, 1); wall(-hw, hd, hw, hd, [], R.wall, -1); wall(-hw, -hd, -hw, hd, [], R.wall, 1); wall(hw, -hd, hw, hd, [], R.wall, -1);
    wall(-hw, -10, hw, -10, [[-23.5, W2], [-9.5, D], [3.5, D], [15.5, D], [25.5, D]]);
    wall(-hw, -6, hw, -6, [[-26.5, D], [-17.5, D], [-8.5, D], [0, 6], [8.5, D], [17.5, D], [27.5, D]]);
    wall(-hw, 6, hw, 6, [[-21.5, D], [-6.5, D], [0, 6], [10.5, D], [21.5, D]]);
    wall(-hw, 10, hw, 10, [[-24.5, D], [-15.5, D], [-8.5, D], [0, 3], [9.5, D], [20.5, D], [27.5, D]]);
    wall(-4, -hd, -4, -10, [[-17.5, D]], R.cold); wall(10, -hd, 10, -10, [[-13.5, D]], R.cold);
    wall(-14, -6, -14, 6, [[2.5, D]]); wall(-3, -6, -3, 6); wall(3, -6, 3, 6); wall(14, -6, 14, 6, [[-2.5, D]]);
    wall(-12, 10, -12, hd, [[18.5, D]]); wall(-5, 10, -5, hd); wall(5, 10, 5, hd, [[14.5, D]]); wall(16, 10, 16, hd, [[18.5, D]]);
    for (const d of doors) if (d.wide < 2.5) for (const s of [-1, 1]) { // swing doors, forced open or gone
        if (Math.random() < 0.35) continue;
        const L = d.wide / 2 - 0.02, side = pick([-1, 1]), a = rand(1.35, 1.6), e = d.along ? prop(w, d.x + s * (d.wide / 2 + 0.02), d.z + side * 0.17, 0) : prop(w, d.x + side * 0.17, d.z + s * (d.wide / 2 + 0.02), Math.PI / 2);
        e.box(0, 1.1, (d.along ? side : side) * L / 2, 0.045, 2.18, L, R.enamel, 0, 0, 0); e.box(0, 1.55, side * L / 2, 0.052, 0.34, 0.24, MAT.dark); e.box(0, 0.35, side * L / 2, 0.05, 0.3, L - 0.1, R.steel);
        e.solid(0, side * L / 2, 0.05, L, { tall: true });
    }
    const nearDoor = (x, z, r) => doors.some(d => Math.hypot(d.x - x, d.z - z) < r + (d.wide > 2.5 ? 1 : 0));

    // A ward: beds with their heads to the wall, curtains, drips
    const ward = (x0, x1, z0, z1, hero) => {
        const beds = [];
        for (const s of [-1, 1]) for (let x = x0 + 1.7; x < x1 - 1.2; x += 2.75) { const z = s < 0 ? z0 + 1.35 : z1 - 1.35, X = F * x; if (!nearDoor(X, s < 0 ? z0 : z1, 2.05) && !nearDoor(X, z, 1.9)) beds.push({ x: X, z, s }); }
        const star = hero && [...beds].sort((a, b) => Math.abs(a.x - F * (x0 + x1) / 2) - Math.abs(b.x - F * (x0 + x1) / 2))[0];
        for (const b of beds) {
            const face = b.s < 0 ? 0 : Math.PI;
            if (b === star) { // the one you smell first
                layCorpse(bed(w, b.x, b.z, face, { body: 'eaten', drip: 2 }));
                w.lamp(b.x, h - 0.03, b.z - b.s * 1.1, 0xd8e8b8, 1.25, 8, 'flicker', [1.2, 0.05, 0.3]);
                w.spots.push({ x: b.x + pick([-1.5, 1.5]), z: b.z - b.s * 2.6, always: true });
                continue;
            }
            if (Math.random() < 0.12) continue;
            bed(w, b.x + rand(-0.06, 0.06), b.z, face + rand(-0.05, 0.05), { body: Math.random() < 0.26 ? 'covered' : null, drip: Math.random() < 0.42 ? pick([1, 1, 2]) : 0 });
            if (Math.random() < 0.3 && beds.some(q => q.s === b.s && Math.abs(q.x - b.x - 2.75) < 0.2)) curtain(w, b.x + 1.375, b.z, Math.PI / 2, 2.1);
        }
        for (let x = x0 + 3.5; x < x1 - 1; x += 6) w.lamp(F * x, h - 0.03, (z0 + z1) / 2, 0xcfe6c4, 0.9, 9.5, pick(['steady', 'flicker', 'flicker', 'dead']), [1.4, 0.05, 0.35]);
        for (let i = 0; i < 2; i++) { const x = F * rand(x0 + 3, x1 - 3), z = (z0 + z1) / 2 + rand(-1, 1); if (!w.blocked(x, z, 0.9) && !nearDoor(x, z, 2)) wheelchair(w, x, z, rand(0, 6.3)); }
    };
    const eaten = shuffle([0, 1, 2, 3]).slice(0, 2); // which two wards have a body the rats have found
    [[-30, -12, 10, 22], [14, 30, -6, 6], [-30, -14, -6, 6], [16, 30, 10, 22]].forEach((q, i) => ward(...q, eaten.includes(i)));

    // The morgue: a wall of steel doors, and not all of them shut
    w.box(F * -17, -0.008, -16, 25.7, 0.02, 11.7, R.cold, { solid: false });
    const mz = -21.85, cols = 23, open = new Map([[3, 0], [8, 1], [12, 0], [17, 1], [20, 0]]);
    w.box(F * -17, 1.25, mz + 0.36, cols * 1.02 + 0.2, 2.5, 0.72, R.steel);
    for (let c = 0; c < cols; c++) for (let r = 0; r < 3; r++) {
        const x = -17 + (c - (cols - 1) / 2) * 1.02, y = 0.46 + r * 0.8, p = prop(w, F * x, mz + 0.72), out = open.get(c) === r;
        p.box(0, y, 0.004, 0.94, 0.72, 0.02, MAT.dark);
        if (!out) { p.box(0, y, 0.025, 0.86, 0.66, 0.04, R.steel); p.box(0.31, y, 0.07, 0.05, 0.2, 0.05, MAT.dark); p.box(-0.15, y + 0.17, 0.05, 0.2, 0.1, 0.006, PROP.mask); if (Math.random() < 0.14) p.geo(new THREE.PlaneGeometry(0.5, 0.6).translate(rand(-0.1, 0.1), y - 0.32, 0.05), R.smear); continue; }
        p.box(-0.46, y, 0.42, 0.04, 0.66, 0.84, R.steel); // the door
        p.box(0, y - 0.24, 1, 0.72, 0.04, 2.1, R.steel); for (const s of [-1, 1]) p.box(s * 0.36, y - 0.2, 1, 0.02, 0.1, 2.1, R.steel);
        if (c % 2) bodyBag(w, F * x, mz + 1.75, 0, y - 0.21, false); else { const q = prop(w, F * x, mz + 1.78, 0, y - 0.22); shroud(q, 0); }
        p.solid(0, 1.05, 0.9, 2.2); spill(w, pick(['blood', 'pus']), F * x, mz + 3.3, 0.6); rot(w, F * x, y + 0.2, mz + 2, 0.6, 7, 0, [[F * x, y + 0.05, mz + 2]]);
    }
    for (const [i, x] of [-24, -17, -10].entries()) { // slabs with a drain
        const p = prop(w, F * x, -14.6, Math.PI / 2);
        p.box(0, 0.4, 0, 0.35, 0.8, 0.5, R.steel); p.box(0, 0.83, 0, 0.86, 0.06, 2.1, R.steel); for (const s of [-1, 1]) p.box(s * 0.43, 0.88, 0, 0.03, 0.06, 2.1, R.steel);
        p.flat(R.stain, 0, 0.865, 0.1, 0.7, 1.6); if (i !== 1) shroud(p, 0.86); else for (let k = 0; k < 5; k++) p.box(rand(-0.25, 0.25), 0.875, rand(-0.8, 0.8), 0.02, 0.012, rand(0.12, 0.28), MAT.steel, 0, rand(0, 3));
        p.solid(0, 0, 0.95, 2.15); w.lamp(F * x, h - 0.03, -14.6, 0xa9d4ff, 1.05, 9, i === 1 ? 'flicker' : 'steady', [1.6, 0.05, 0.3]);
        spill(w, 'blood', F * x + rand(-1, 1), -13.6, 0.7);
    }
    for (const [x, z, a] of [[-28.4, -13.5, 0.2], [-28.3, -15.9, 0], [-5.6, -12.4, 1.5]]) bodyBag(w, F * x, z, a);

    // The operating theatre
    {
        const p = prop(w, F * 3, -16.4);
        p.box(0, 0.42, 0, 0.4, 0.84, 0.9, R.steel); p.box(0, 0.86, 0, 0.9, 0.06, 2.15, R.steel); for (const s of [-1, 1]) p.box(s * 0.45, 0.91, 0, 0.03, 0.07, 2.15, R.steel);
        p.solid(0, 0, 1, 2.2); p.flat(R.blood, 0, 0.9, 0, 0.8, 1.9); layCorpse(p, 0.895, true); experiment(w, p.x, p.z);
        p.rod([0, 3.1, 0.2], [0, 2.35, 0.2], 0.03); p.geo(new THREE.CylinderGeometry(0.12, 0.52, 0.2, 26).translate(0, 2.26, 0.2), R.enamel); w.lamp(F * 3, 2.15, -16.2, 0xf2ffe0, 1.5, 9, 'flicker', [0.55, 0.02, 0.55]);
        const t = prop(w, F * 3 + 1.35, -16.9); t.box(0, 0.9, 0, 0.5, 0.03, 0.8, R.steel); for (const s of [-1, 1]) for (const e of [-1, 1]) t.rod([s * 0.22, 0.02, e * 0.36], [s * 0.22, 0.9, e * 0.36], 0.011);
        for (let i = 0; i < 7; i++) t.box(rand(-0.16, 0.16), 0.925, -0.32 + i * 0.105, rand(0.16, 0.28), 0.008, 0.018, MAT.steel, 0, rand(-0.3, 0.3)); t.flat(R.stain, 0, 0.918, 0, 0.45, 0.6); t.solid(0, 0, 0.5, 0.8);
        const jar = new THREE.MeshStandardMaterial({ color: 0xa9c47a, transparent: true, opacity: 0.45, roughness: 0.08, emissive: 0x26330e });
        for (const [k, y] of [[0, 1], [1, 1.45]]) { w.box(F * 8.6, y, -21.6, 2.4, 0.04, 0.42, R.steel, { solid: false }); for (let i = 0; i < 6; i++) { const q = prop(w, F * 8.6 - 1 + i * 0.4, -21.6, rand(0, 6), y + 0.02); q.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 14).translate(0, 0.13, 0), jar); q.geo(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 14).translate(0, 0.27, 0), MAT.dark); q.geo(new THREE.SphereGeometry(0.05, 10, 8).scale(1, rand(0.7, 1.5), 0.9).translate(0, 0.1, 0), pick([R.gut, R.dead, R.gore])); } }
        w.colliders.push({ minX: F * 8.6 - 1.2, maxX: F * 8.6 + 1.2, minZ: -21.9, maxZ: -21.35, tall: false });
    }
    // Where they ran out of drawers
    for (const [x, z, a] of [[13, -19.6, 0.1], [14.3, -19.3, -0.1], [15.8, -19.7, 0.05], [17.2, -19.4, 0.12], [21.5, -20.7, 1.5], [21.6, -19.9, 1.62], [27.6, -14, 0.1], [28.6, -14.4, 0]]) bodyBag(w, F * x, z, a);
    bodyBag(w, F * 14.9, -19.5, 0.35, 0.28, false); gurney(w, F * 20.5, -13.4, 1.5, true); w.lamp(F * 16, h - 0.03, -16, 0xa9d4ff, 0.8, 9, 'flicker', [1.4, 0.05, 0.35]); w.lamp(F * 25, h - 0.03, -16, 0xa9d4ff, 0.8, 9, 'dead', [1.4, 0.05, 0.35]);

    // The wash room
    for (let i = 0; i < 4; i++) { const p = prop(w, F * -5.4, 12.6 + i * 2, -F * Math.PI / 2); p.box(0, 0.82, 0, 0.62, 0.2, 0.46, R.enamel); p.box(0, 0.925, 0.03, 0.48, 0.012, 0.32, MAT.dark); p.rod([0, 0.3, 0], [0, 0.75, 0], 0.03, MAT.filth); p.rod([0, 0.92, -0.17], [0, 1.12, -0.17], 0.015); p.flat(pick([R.vomit, R.blood]), 0, 0.934, 0.03, 0.5, 0.34); p.solid(0, 0, 0.64, 0.5); const [x, , z] = p.point(0, 0, 0.8); spill(w, 'vomit', x, z, rand(0.45, 0.7)); }
    { const p = prop(w, F * -9, 20.7, Math.PI / 2); p.box(0, 0.32, 0, 0.82, 0.6, 1.75, R.enamel); p.box(0, 0.625, 0, 0.66, 0.012, 1.58, MAT.dark); p.flat(R.blood, 0, 0.64, 0, 0.8, 1.7); p.flat(R.pus, 0.05, 0.645, 0.2, 0.6, 1); p.solid(0, 0, 0.85, 1.8, { low: true }); rot(w, p.x, 0.8, p.z, 0.6, 10, 0, []); rot(w, p.x, 0.65, p.z, 0.3, 0, 34); }
    w.lamp(F * -8.5, h - 0.03, 16, 0xcfe6c4, 0.8, 8, 'flicker', [1.2, 0.05, 0.3]);

    // Stores, waiting room, and the desk where you start
    for (const [x, z] of [[-8.5, 0], [8.5, 0.5]]) { for (const s of [-1, 1]) for (const y of [0.3, 0.9, 1.5]) w.box(F * x + s * 1.6, y, z, 0.5, 0.04, 3.4, R.steel, { solid: false }); for (const s of [-1, 1]) { w.colliders.push({ minX: F * x + s * 1.6 - 0.27, maxX: F * x + s * 1.6 + 0.27, minZ: z - 1.7, maxZ: z + 1.7, tall: false }); for (let i = 0; i < 11; i++) w.box(F * x + s * 1.6, pick([0.32, 0.92, 1.52]) + 0.11, z + rand(-1.5, 1.5), rand(0.2, 0.4), 0.22, rand(0.2, 0.4), pick([MAT.crate, R.enamel, R.sheet, R.bag]), { solid: false }); } w.lamp(F * x, h - 0.03, z, 0xcfe6c4, 0.8, 8, pick(['flicker', 'steady']), [1.2, 0.05, 0.3]); }
    for (let i = 0; i < 6; i++) { const p = prop(w, F * (7.2 + i * 1.3), 20.9, rand(-0.1, 0.1) + Math.PI); if (i === 2) continue; p.box(0, 0.44, 0, 0.5, 0.05, 0.48, R.curtain); p.box(0, 0.75, 0.24, 0.5, 0.42, 0.04, R.curtain, 0.12); for (const s of [-1, 1]) for (const e of [-1, 1]) p.rod([s * 0.21, 0, e * 0.2], [s * 0.21, 0.44, e * 0.2], 0.012); p.solid(0, 0, 0.55, 0.55, { low: true }); }
    w.lamp(F * 10.5, h - 0.03, 16, 0xcfe6c4, 0.9, 9, 'steady', [1.4, 0.05, 0.35]);
    w.box(F * -1.6, 0.52, 15.4, 3.4, 1.04, 0.7, R.enamel, { low: true }); w.box(F * -1.6, 1.06, 15.4, 3.6, 0.04, 0.85, R.steel, { solid: false }); w.lamp(0, h - 0.03, 17.5, 0xd8e8b8, 1, 9, 'steady', [1.4, 0.05, 0.35]);
    gurney(w, F * 0.7, -0.6, 0.35, true); w.lamp(0, h - 0.03, -0.6, 0xe4f0c8, 1.2, 9, 'flicker', [1.4, 0.05, 0.35]); // the first thing you see, down the hall
    for (const [x, z] of [[-13, -9.4], [12, -6.6], [-18.5, 9.4], [15, 6.6]]) if (!nearDoor(F * x, z, 1.8)) gurney(w, F * x, z, Math.PI / 2, Math.random() < 0.5);
    for (const [x, z] of [[-3.8, -7], [22, -9.2], [-28.5, 8], [5.5, 9]]) if (!nearDoor(F * x, z, 1.4)) wheelchair(w, F * x, z, rand(0, 6.3));
    for (const z of [-8, 8]) for (let x = -26; x < 28; x += 8.6) w.lamp(F * x, h - 0.03, z, 0xcfe6c4, 0.85, 9, pick(['steady', 'flicker', 'dead', 'flicker']), [1.4, 0.05, 0.3]);
    for (const [x, z, t, a] of [[-23.5, -9.8, 'MORGUE', 0], [3.5, -9.8, 'THEATRE', 0], [-24.5, 9.8, 'ISOLATION', 0], [-26.5, -6.2, 'WARD 1', 0], [21.5, 6.2, 'WARD 2', 0], [20.5, 9.8, 'WARD 3', 0]]) wardSign(w, F * x, 2.62, z, t, a);
    // Something was dragged from the ward to the morgue, more than once
    for (const [x0, z0, x1, z1] of [[-15.5, 13, -15.5, 8], [-15.5, 8, 0, 8], [0, 8, 0, -8], [0, -8, -23.5, -8], [-23.5, -8, -23.5, -13.5]]) { const L = Math.hypot(x1 - x0, z1 - z0); for (let d = 0.8; d < L; d += 1.5) { const t = d / L; w.merge(new THREE.PlaneGeometry(rand(0.5, 0.85), 2.4).rotateX(-Math.PI / 2).rotateY(Math.atan2(F * (x1 - x0), z1 - z0) + rand(-0.12, 0.12)).translate(F * (x0 + (x1 - x0) * t) + rand(-0.2, 0.2), rand(0.012, 0.02), z0 + (z1 - z0) * t + rand(-0.2, 0.2)), R.smear); } }

    for (let x = -27.5; x < 29; x += 5) for (const z of [-19, -15.5, -12.5, -8, -3.5, 0, 3.5, 8, 12.5, 16, 19]) if (!w.blocked(x, z, 0.85) && Math.hypot(x, z - 19) > 4) w.spots.push({ x, z });
    w.faces = w.faces.filter(f => !w.blocked(f.x + f.nx * 0.95, f.z + f.nz * 0.95, 0.78) && !nearDoor(f.x, f.z, 1.5)); // nothing may stand in front of a wall we hang things on
    return [hw * 2 + 2, hd * 2 + 2];
}
// Every floor tile has something on it that used to be inside somebody
function soil(w, somewhere, start) {
    layFeast(w, somewhere, start);
    for (const [kind, n, lo, hi] of [['blood', 85, 0.4, 1.5], ['pus', 170, 0.4, 1.35], ['vomit', 120, 0.35, 1.05]]) for (let i = 0; i < n; i++) {
        const p = somewhere(0.35); if (!p) continue;
        const r = rand(lo, hi); spill(w, kind, p.x, p.z, r);
        if (kind !== 'blood' && i % 2) rot(w, p.x, 0.018, p.z, r * 0.6, i % 8 === 1 ? 6 : 1, 11);
    }
    makeSwarms(w);
}

// ----- Flies and maggots -----
function makeSwarms(w) {
    const fly = new THREE.SphereGeometry(0.0038, 6, 5).scale(1, 0.9, 1.6), m = [], land = [];
    { const wing = new THREE.PlaneGeometry(0.0135, 0.006).rotateX(-Math.PI / 2).translate(0, 0.004, -0.004), parts = [fly, wing], g = new THREE.BufferGeometry(), P = [], N = [], I = []; for (const q of parts) { const b = P.length / 3; P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); I.push(...[...q.index.array].map(i => i + b)); q.dispose(); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); m.push(g); }
    const grub = new THREE.SphereGeometry(0.0033, 7, 9).rotateX(Math.PI / 2).scale(1, 0.85, 2.1), v = grub.attributes.position; // ringed, and thinner at the front
    for (let i = 0; i < v.count; i++) { const z = v.getZ(i), k = (1 + 0.13 * Math.sin(z * 3800)) * (1 - z * 32); v.setXY(i, v.getX(i) * k, v.getY(i) * k); } grub.computeVertexNormals(); m.push(grub);
    w.flies = []; w.maggots = [];
    for (const s of w.rot) {
        for (let i = 0; i < s.flies * fewer; i++) w.flies.push({ s, p: new THREE.Vector3(s.x + rand(-1, 1) * s.r, s.y + rand(0, 0.5), s.z + rand(-1, 1) * s.r), v: new THREE.Vector3(), to: new THREE.Vector3(s.x, s.y + 0.3, s.z), t: rand(0, 1), sit: 0, yaw: rand(0, 6) });
        for (let i = 0; i < s.maggots * (fewer + 1) / 2; i++) { const a = rand(0, 6.3), d = s.r * Math.sqrt(Math.random()); w.maggots.push({ s, x: s.x + Math.cos(a) * d, y: s.y + rand(0, 0.006), z: s.z + Math.sin(a) * d, yaw: rand(0, 6.3), seed: rand(0, 60), size: rand(0.8, 1.7), pace: rand(2, 5) }); }
    }
    w.flyMesh = new THREE.InstancedMesh(m[0], RAW.fly, Math.max(1, w.flies.length)); w.grubMesh = new THREE.InstancedMesh(m[1], RAW.maggot, Math.max(1, w.maggots.length));
    for (const q of [w.flyMesh, w.grubMesh]) { q.frustumCulled = false; q.count = 0; w.add(q); }
    w.grubMesh.receiveShadow = true;
}
const swarmM = new THREE.Matrix4(), swarmE = new THREE.Euler(), swarmQ = new THREE.Quaternion(), swarmS = new THREE.Vector3(), swarmP = new THREE.Vector3();
function updateSwarms(dt) {
    const w = world; updateEater(dt); updateStrays(dt); updateBoy(dt);
    for (const s of w.swings) { const near = Math.hypot(s.g.position.x - pos.x, s.g.position.z - pos.z) < 14; if (near) { s.g.rotation.z = Math.sin(clock * 1.7 + s.seed) * 0.07 + Math.sin(clock * 0.6 + s.seed) * 0.05; s.g.rotation.x = Math.sin(clock * 1.3 + s.seed * 2) * 0.06; } }
    for (const b of w.bodies) b.g.visible = Math.hypot(b.x - pos.x, b.z - pos.z) < 26;
    if (!w.flies) return;
    let n = 0, loud = null, loudD = 9;
    for (const s of w.rot) { s.d = Math.hypot(s.x - pos.x, s.z - pos.z); if (s.flies > 3 && s.d < loudD) { loud = s; loudD = s.d; } }
    for (const f of w.flies) {
        const s = f.s; if (s.d > 11) continue;
        f.t -= dt;
        if (f.sit > 0) { // walking about, stopping, washing its hands
            f.sit -= s.d < 1.3 ? dt * 6 : dt;
            if (f.t < 0) { f.t = rand(0.1, 0.8); f.yaw += rand(-1.5, 1.5); f.go = Math.random() < 0.5 ? 0.04 : 0; }
            f.p.x += Math.sin(f.yaw) * f.go * dt; f.p.z += Math.cos(f.yaw) * f.go * dt;
        } else {
            if (f.t < 0) {
                f.t = rand(0.12, 0.6); f.landing = Math.random() < 0.16;
                if (f.landing) { const q = s.land.length ? pick(s.land) : [s.x + rand(-0.7, 0.7) * s.r, s.y + 0.004, s.z + rand(-0.7, 0.7) * s.r]; f.to.set(...q); f.t = 1.2; }
                else if (s.d < 2 && Math.random() < 0.12) f.to.set(pos.x + rand(-0.3, 0.3), pos.y + rand(-0.15, 0.15), pos.z + rand(-0.3, 0.3)); // some of them would like to try you
                else f.to.set(s.x + rand(-1, 1) * s.r * 1.3, Math.max(0.05, s.y + rand(-0.1, 0.9)), s.z + rand(-1, 1) * s.r * 1.3);
            }
            swarmP.copy(f.to).sub(f.p); const far = swarmP.length() || 1;
            f.v.addScaledVector(swarmP, dt * 26 / Math.max(0.25, far)).multiplyScalar(Math.exp(-dt * (f.landing ? 9 : 4.5))); f.v.x += rand(-9, 9) * dt; f.v.y += rand(-9, 9) * dt; f.v.z += rand(-9, 9) * dt;
            f.p.addScaledVector(f.v, dt); f.yaw = Math.atan2(f.v.x, f.v.z);
            if (f.landing && far < 0.05) { f.p.copy(f.to); f.v.set(0, 0, 0); f.sit = rand(0.8, 5); f.t = 0; f.go = 0; }
        }
        swarmM.makeRotationY(f.yaw); swarmM.setPosition(f.p); w.flyMesh.setMatrixAt(n++, swarmM);
    }
    w.flyMesh.count = n; w.flyMesh.instanceMatrix.needsUpdate = true;
    n = 0;
    for (const g of w.maggots) {
        if (g.s.d > 6.5) continue;
        const beat = Math.sin(clock * g.pace + g.seed), turn = g.yaw + Math.sin(clock * g.pace * 0.5 + g.seed) * 0.7, creep = Math.sin(clock * 0.11 + g.seed) * 0.025;
        swarmE.set(Math.max(0, Math.sin(clock * g.pace * 0.7 + g.seed * 3)) * -0.35, turn, 0); swarmQ.setFromEuler(swarmE); swarmS.set(g.size * (1 + beat * 0.12), g.size * (1 + beat * 0.12), g.size * (1 - beat * 0.24));
        swarmP.set(g.x + Math.sin(g.yaw) * creep, g.y + 0.004, g.z + Math.cos(g.yaw) * creep); w.grubMesh.setMatrixAt(n++, swarmM.compose(swarmP, swarmQ, swarmS));
    }
    w.grubMesh.count = n; w.grubMesh.instanceMatrix.needsUpdate = true;
    w.buzz = (w.buzz || 0) - dt;
    if (loud && w.buzz < 0 && gameState === 'playing') { w.buzz = 2.9; audio.play('flies', { out: audio.at(loud.x, loud.z, loud.y), vol: Math.min(1, 0.25 + loud.flies / 30), rate: rand(0.92, 1.08) }); }
}

// ----- The other floors have had visitors too -----
function hanged(w, x, z) { // somebody wrapped up and hung by the feet
    const top = w.ceiling || 5.2, long = Math.max(0.35, top - 2.15), g = new THREE.Group(), body = new THREE.SphereGeometry(1, 26, 30), a = body.attributes.position, sd = rand(0, 90);
    for (let i = 0; i < a.count; i++) { const X = a.getX(i), Y = a.getY(i), Z = a.getZ(i), t = Y * 0.5 + 0.5, wide = 0.1 + 0.17 * smooth(1, 0.45, t) - 0.1 * smooth(0.28, 0.16, t) + 0.02 * smooth(0.16, 0.05, t), n = 0.88 + 0.24 * noise3(X * 4 + sd, Y * 7, Z * 4), l = Math.hypot(X, Z) || 1, r = wide * Math.min(1, l * 2.4) * n; a.setXYZ(i, X / l * r, -long - 0.82 + Y * 0.82, Z / l * r * 0.8); }
    body.computeVertexNormals();
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); };
    add(body, RAW.shroud); add(new THREE.CylinderGeometry(0.012, 0.012, long + 0.06, 6).translate(0, -long / 2, 0), MAT.dark);
    for (const [y, r] of [[-long - 0.16, 0.1], [-long - 0.5, 0.17], [-long - 0.95, 0.21], [-long - 1.3, 0.13]]) add(new THREE.TorusGeometry(r, 0.012, 5, 18).rotateX(Math.PI / 2 + rand(-0.15, 0.15)).scale(1, 1, 0.82).translate(0, y, 0), MAT.dark);
    g.position.set(x, top, z); g.rotation.y = rand(0, 6); w.add(g); w.swings.push({ g, seed: rand(0, 60) });
    w.colliders.push({ minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25, tall: false, top: 2 });
    if (w.def.step !== 'water') spill(w, 'blood', x, z, rand(0.6, 1)); addLeak(w, x, Math.max(0.4, top - long - 1.66), z, 0.3); rot(w, x, 1.1, z, 0.5, 7, 0);
}
function carnage(w, somewhere, start) {
    rawMats();
    const d = w.def, wet = d.step === 'water', far = (r, near) => { for (let i = 0; i < 30; i++) { const p = somewhere(r); if (p && dist2(p, start) > near && !w.usables.some(u => dist2(u, p) < 1.7) && !w.pickups.some(u => dist2(u, p) < 1.4)) return p; } return null; };
    for (let i = 0; i < d.gore[0]; i++) { // the ones on the floor
        const p = far(1.35, 7); if (!p) continue;
        const q = prop(w, p.x, p.z, pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]));
        if (!wet) { layCorpse(q, 0); q.solid(0, 0, 0.6, 1.7, { low: true }); continue; }
        layCorpse(q, 0.27); q.solid(0, 0, 0.6, 1.7, { low: true }); // afloat
    }
    for (let i = 0; i < d.gore[1]; i++) { const p = far(0.75, 6); if (p) hanged(w, p.x, p.z); }
    layFeast(w, somewhere, start);
    if (!wet) for (const [kind, n] of [['blood', 13], ['pus', 5], ['vomit', 7]]) for (let i = 0; i < n; i++) { const p = somewhere(0.4); if (!p) continue; const r = rand(0.35, 1); spill(w, kind, p.x, p.z, r); if (i % 3 === 0) rot(w, p.x, 0.018, p.z, r * 0.6, 4, kind === 'blood' ? 0 : 14); }
    makeSwarms(w);
}

// ----- Something is eating here, and it does not like the light -----
function layFeast(w, somewhere, start) {
    if (w.def.step === 'water' || !w.def.hospital && Math.random() > 0.35) return; // always in the hospital, now and then elsewhere
    for (let i = 0; i < 90; i++) {
        const c = somewhere(0.8), yaw = pick([0, 1, 2, 3]) * Math.PI / 2; if (!c || dist2(c, start) < 13 || w.bodies.some(b => dist2(b, c) < 7)) continue;
        const p = prop(w, c.x, c.z, yaw), [ex, , ez] = p.point(0, 0, -1.55), [fx, , fz] = p.point(0, 0, 1);
        if (w.blocked(ex, ez, 0.65) || w.blocked(fx, fz, 0.3) || w.usables.some(u => dist2(u, { x: ex, z: ez }) < 1.6 || dist2(u, c) < 1.6)) continue;
        const c2 = new Creature('headless'), hold = new THREE.Group(), b = c2.bones; // a woman in a hospital gown. Her head is not here
        hold.position.set(c.x, 0, c.z); hold.rotation.y = yaw; hold.add(c2.group); w.add(hold); w.bodies.push({ g: hold, x: c.x, z: c.z });
        c2.setSize(0.78); c2.group.position.set(0, 0.085, 0.95); c2.group.rotation.x = -Math.PI / 2;
        for (const k in b) b[k].rotation.set(0, 0, 0);
        b.hips.position.y = JOINTS.hips[1]; b.armL.rotation.z = -1.1; b.foreL.rotation.z = -0.7; b.armR.rotation.z = 0.5; b.foreR.rotation.z = 0.8; b.legL.rotation.z = -0.12; b.legR.rotation.z = 0.05;
        for (const m of b.hips.children) if (m.isMesh) { m.scale.z = 0.42; m.position.z = 0.025; }
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.07, 8), RAW.bone); neck.position.set(0, 0.7, -0.01); b.spine.add(neck);
        for (const [x, z, r] of [[0, -0.85, 0.8], [0.5, -0.4, 0.5], [-0.3, -1.3, 0.6]]) { const [X, , Z] = p.point(x, 0, z); spill(w, 'blood', X, Z, r); }
        p.solid(0, 0.1, 0.5, 1.5, { low: true }); rot(w, c.x, 0.3, c.z, 0.6, 9, 0);
        const body = new Creature('stalker'), g = body.group; g.position.set(ex, 0, ez); g.rotation.y = yaw; w.add(g);
        w.eater = { body, p: g.position, state: 'eat', t: 0, chew: 1, yaw, frame: -1, seed: rand(0, 9) };
        return;
    }
}
function updateEater(dt) {
    const e = world.eater; if (!e || e.state === 'gone') return;
    const b = e.body.bones, g = e.body.group, d = dist2(e.p, pos); e.t += dt;
    if (escape) { g.visible = false; e.state = 'gone'; return; }
    g.visible = d < 30;
    if (e.state === 'eat' || e.state === 'stare') {
        const f = Math.floor(clock * 14); // squatting, elbows out, face in it
        if (f !== e.frame) {
            e.frame = f; const up = e.state === 'stare' ? smooth(0, 0.16, e.t) : 0, tug = Math.max(0, Math.sin(clock * 2.1 + e.seed)) * (1 - up), nod = Math.sin(clock * 11) * 0.09 * (1 - up), lean = 1.62 + nod * 0.5 - tug * 0.22 - up * 0.55, j = () => rand(-0.03, 0.03);
            b.hips.position.y = 0.47; b.hips.rotation.set(0, 0, 0); b.spine.rotation.set(lean, 0, tug * 0.12 + j());
            const turn = e.look || 0; b.head.rotation.set(0.12 + nod - up * 1.15, j() + turn * up, tug * Math.sin(clock * 27) * 0.3); b.jaw.rotation.x = up ? 0.75 : 0.25 + 0.3 * Math.abs(Math.sin(clock * 7.5));
            for (const [s, m] of [['L', -1], ['R', 1]]) { b['leg' + s].rotation.set(-1.7, 0, m * 0.42); b['shin' + s].rotation.set(2.2, 0, 0); b['arm' + s].rotation.set(-1.2 - lean + j(), 0, m * 0.35); b['fore' + s].rotation.set(1.55 + tug * 0.2, 0, -m * 0.3); b['hand' + s].rotation.set(0.5 + j(), 0, 0); }
        }
    }
    if (gameState !== 'playing') return;
    if (e.state === 'eat') {
        if ((e.chew -= dt) < 0) { e.chew = rand(0.7, 1.9); if (d < 17) audio.play(pick(['gnaw', 'gnaw', 'crunch']), { out: audio.at(e.p.x, e.p.z, 0.4), vol: 1.1, rate: rand(0.6, 0.85) }); } // you hear it first
        const me = P;
        for (const q of standing()) { usePlayer(q); const n = dist2(e.p, pos); if (n < 2.4 || n < 14 && P.light && P.flashFail <= 0 && facing(e.p) > 0.95 && world.clear(e.p.x, e.p.z, pos.x, pos.z)) { e.state = 'stare'; e.t = 0; e.from = { x: pos.x, z: pos.z }; const a = Math.atan2(pos.x - e.p.x, pos.z - e.p.z) - g.rotation.y; e.look = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.3, 1.3); P.shake = 0.35; P.sanity = Math.max(1, P.sanity - 7); audio.sting(); break; } }
        usePlayer(me);
    } else if (e.state === 'stare' && e.t > 0.6) { // it knows it has been seen
        e.state = 'flee'; e.t = 0; audio.scream(e.p.x, e.p.z, 1, 'stalker');
        const away = [...world.spots].filter(s => { const c = world.nearestCell(s.x, s.z); return c >= 0; }).sort((a, c) => dist2(c, e.from) - dist2(a, e.from)).slice(0, 12), side = away.sort((a, c) => dist2(a, e.p) - dist2(c, e.p))[0];
        e.field = side && world.field(side.x, side.z); e.home = side;
        for (const f of world.fixtures) if (!calm && !f.always && dist2(f, e.p) < 9) f.out = rand(0.3, 1.1);
    } else if (e.state === 'flee') {
        const to = e.field && world.follow(e.field, e.p.x, e.p.z, 5) || e.home || e.p, dx = to.x - e.p.x, dz = to.z - e.p.z, l = Math.hypot(dx, dz) || 1, step = Math.min(l, 8.8 * dt);
        e.p.x += dx / l * step; e.p.z += dz / l * step; world.push(e.p, 0.4);
        const a = Math.atan2(dx, dz) - g.rotation.y; g.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 14); e.body.animate(dt, step, { reach: 0.6, jaw: 0.5 });
        if ((e.foot = (e.foot || 0) + step) > 1.1) { e.foot = 0; audio.step(world.def.step, 2.4, audio.at(e.p.x, e.p.z, 0.2), 0, true); }
        if (e.t > 6 || e.t > 0.5 && !world.clear(e.p.x, e.p.z, pos.x, pos.z) || l < 0.1) { e.state = 'gone'; g.visible = false; }
    }
}
// ---------- The kitchen: a dining room laid for nobody, a hot line, a wash-up, a dry store, a butcher and a cold room ----------
const KITCHEN = {};
function kitchenMats() {
    rawMats();
    if (KITCHEN.floor) return KITCHEN;
    const wood = (g, w) => { g.fillStyle = '#4a3222'; g.fillRect(0, 0, w, w); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${pick(['20,10,4', '120,84,50'])},${rand(0.05, 0.2)})`; g.fillRect(0, rand(0, w), w, rand(1, 4)); } g.fillStyle = 'rgba(0,0,0,0.6)'; for (let y = 0; y < w; y += w / 4) g.fillRect(0, y, w, 3); grime(g, w, w, 4000); };
    const flame = canvasTexture(64, 128, (g, w, h) => { // a soft tongue, brightest low down
        for (const [wide, tall, a] of [[30, 120, 0.25], [22, 96, 0.4], [13, 66, 0.7], [7, 40, 1]]) { g.filter = 'blur(4px)'; g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.moveTo(32, h - tall); g.bezierCurveTo(32 + wide * 0.4, h - tall * 0.6, 32 + wide, h - tall * 0.35, 32, h - 6); g.bezierCurveTo(32 - wide, h - tall * 0.35, 32 - wide * 0.4, h - tall * 0.6, 32, h - tall); g.fill(); }
    });
    const glow = color => new THREE.SpriteMaterial({ map: flame, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    return Object.assign(KITCHEN, {
        floor: surface(2.4, (g, w) => { tiled('#6e3527', 'rgba(20,10,8,0.85)', 8)(g, w); grime(g, w, w, 9000); stains(g, w, 9, 'rgba(24,14,6,0.6)'); }, { roughness: 0.4 }), // red quarry tiles, greasy
        boards: surface(2, wood, { roughness: 0.6 }), block: surface(0.9, (g, w) => { wood(g, w); stains(g, w, 7, 'rgba(70,6,4,0.7)'); }),
        cloth: surface(1.4, (g, w) => { plain('#b9b09a')(g, w); stains(g, w, 6, 'rgba(90,10,8,0.55)'); stains(g, w, 5, 'rgba(90,70,24,0.4)'); }),
        iron: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.55, metalness: 0.5 }), copper: new THREE.MeshStandardMaterial({ color: 0x8a4a2c, roughness: 0.35, metalness: 0.55, side: THREE.DoubleSide }),
        china: new THREE.MeshStandardMaterial({ color: 0xc9c5b6, roughness: 0.25 }), strip: new THREE.MeshStandardMaterial({ color: 0xa9c6c4, transparent: true, opacity: 0.32, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }),
        ticket: new THREE.MeshStandardMaterial({ map: ORDER_TEX, side: THREE.DoubleSide, emissive: 0x2a2618 }), blue: glow(0x2f7dff), fire: glow(0xff6a1c)
    });
}
const ORDER_TEX = canvasTexture(128, 224, (g, w, h) => {
    g.fillStyle = '#e4dcc0'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a1c14'; g.textAlign = 'center'; g.font = 'bold 21px Courier New, monospace'; g.fillText('TABLE 6', w / 2, 34); g.fillRect(12, 44, w - 24, 2);
    g.font = 'bold 17px Courier New, monospace'; ['1 TONGUE', '2 HANDS', '1 HEART', 'RARE'].forEach((t, i) => g.fillText(t, w / 2, 76 + i * 30)); g.fillRect(12, 180, w - 24, 2);
    grime(g, w, h, 500); stains(g, w, 3, 'rgba(110,8,6,0.65)');
});
const PAN_GEO = new THREE.LatheGeometry([[0, 0], [0.13, 0], [0.17, 0.075], [0.175, 0.075]].map(p => new THREE.Vector2(...p)), 18).rotateX(Math.PI / 2).translate(0, -0.42, 0), PAN_GRIP = new THREE.BoxGeometry(0.028, 0.26, 0.012).translate(0, -0.13, 0);

function island(w, x, z, long, hot) { // waist high, so you can jump over it. They have to go round
    const K = KITCHEN, R = RAW, p = prop(w, x, z), top = 0.9;
    p.solid(0, 0, long, 1.5, { low: true });
    p.box(0, top, 0, long, 0.06, 1.5, hot ? K.iron : R.steel); p.box(0, 0.06, 0, long - 0.1, 0.12, 1.3, MAT.dark);
    if (!hot) { // a table for cutting things up on
        for (let q = -long / 2 + 0.1; q <= long / 2; q += (long - 0.2) / 3) for (const s of [-1, 1]) p.box(q, 0.45, s * 0.66, 0.06, 0.88, 0.06, R.steel);
        p.box(0, 0.35, 0, long - 0.2, 0.03, 1.3, R.steel);
        for (let i = 0; i < 6; i++) p.geo(new THREE.CylinderGeometry(rand(0.14, 0.22), rand(0.12, 0.18), rand(0.2, 0.34), 14).translate(-long / 2 + 0.7 + i * (long - 1.3) / 5, 0.52, rand(-0.35, 0.35)), pick([R.steel, K.copper, K.iron]));
        for (let i = 0; i < 3; i++) {
            const q = -long / 2 + 1.1 + i * (long - 2.2) / 2, s = rand(-0.3, 0.3); p.box(q, top + 0.05, s, 0.62, 0.04, 0.42, K.block, 0, rand(-0.3, 0.3)); p.flat(R.stain, q, top + 0.075, s, 0.7, 0.5, rand(0, 3));
            p.box(q + 0.4, top + 0.045, s, 0.05, 0.02, 0.3, MAT.dark, 0, 0.4); p.box(q + 0.49, top + 0.045, s + 0.24, 0.085, 0.006, 0.24, MAT.steel, 0, 0.4); // a cleaver, put down for a moment
            if (Math.random() < 0.7) { p.geo(new THREE.SphereGeometry(rand(0.09, 0.15), 14, 10).scale(1.4, 0.6, 1).translate(q, top + 0.12, s), pick([R.gut, R.gore, R.dead])); const [rx, , rz] = p.point(q, 0, s); rot(w, rx, top + 0.1, rz, 0.25, 4, 5); }
        }
        return;
    }
    const n = Math.round(long / 1.1);
    for (let i = 0; i < n; i++) {
        const q = -long / 2 + (i + 0.5) * long / n;
        for (const s of [-1, 1]) {
            p.box(q, 0.48, s * 0.71, long / n - 0.06, 0.62, 0.06, R.enamel); p.box(q, 0.5, s * 0.745, long / n - 0.34, 0.26, 0.02, MAT.dark); p.rod([q - 0.35, 0.72, s * 0.8], [q + 0.35, 0.72, s * 0.8], 0.014); // oven doors
            for (const k of [-0.25, 0, 0.25]) p.geo(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 10).rotateX(Math.PI / 2).translate(q + k, 0.83, s * 0.77), MAT.dark);
            for (const a of [0, Math.PI / 2]) p.box(q, top + 0.045, s * 0.36, 0.42, 0.02, 0.025, MAT.dark, 0, a);
            const [fx, , fz] = p.point(q, 0, s * 0.36), lit = Math.random() < 0.3, f = new THREE.Sprite(lit ? KITCHEN.blue : KITCHEN.fire); f.center.set(0.5, 0.04);
            f.position.set(fx, top + 0.04, fz); f.visible = false; w.add(f); w.flames.push({ m: f, x: fx, z: fz, lit, seed: rand(0, 60) });
            if (Math.random() < 0.55) { // something has been on the heat for a very long time
                const r = rand(0.15, 0.21), tall = rand(0.16, 0.34); p.geo(new THREE.CylinderGeometry(r, r * 0.95, tall, 18, 1, true).translate(q, top + 0.06 + tall / 2, s * 0.36), pick([K.copper, KITCHEN.copper])); p.geo(new THREE.CircleGeometry(r * 0.97, 18).rotateX(-Math.PI / 2).translate(q, top + tall * 0.8 + 0.05, s * 0.36), pick([R.gore, R.gut]));
                if (Math.random() < 0.45) p.geo(new THREE.SphereGeometry(r * 0.55, 12, 9).translate(q, top + tall * 0.85 + 0.05, s * 0.36), pick([R.bone, R.dead])); if (i % 2) rot(w, fx, top + tall, fz, 0.2, 5, 0);
            }
        }
    }
    // the hood, black with fat
    p.box(0, 2.55, 0, long + 0.3, 0.34, 1.9, R.steel); p.box(0, 3.05, 0, long * 0.6, 0.7, 1, R.steel); p.box(0, 2.37, 0, long, 0.03, 1.6, MAT.dark);
    w.lamp(x, 2.34, z, 0xffb066, 1, 8.5, pick(['steady', 'flicker']), [1.6, 0.03, 0.14]);
}

// Pans on hooks over the way through. Run under them and they ring. If they swing and you did nothing, something else has just gone by
function panRack(w, x, z, turn) {
    const g = new THREE.Group(), top = (w.ceiling || 3.4) - 0.04, bar = 2.42, add = (geo, mat, to = g) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; to.add(m); return m; }, pans = [];
    add(new THREE.BoxGeometry(2, 0.035, 0.035).translate(0, bar, 0), KITCHEN.iron); for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.018, top - bar, 0.018).translate(s * 0.9, (top + bar) / 2, 0), KITCHEN.iron);
    for (let i = 0; i < 5; i++) { const h = new THREE.Group(), k = rand(0.75, 1.15); h.position.set(-0.8 + i * 0.4, bar, 0); h.scale.setScalar(k); add(PAN_GEO, i % 2 ? KITCHEN.copper : KITCHEN.iron, h); add(PAN_GRIP, KITCHEN.iron, h); g.add(h); pans.push(h); }
    g.position.set(x, 0, z); g.rotation.y = turn; w.add(g); w.pans.push({ g, x, z, pans, swing: 0, quiet: 0 });
}
function updateKitchen(dt) {
    if (!world.pans) return;
    for (const r of world.pans) {
        r.quiet -= dt; r.g.visible = dist2(r, pos) < 24;
        if (phase === 'play' && r.quiet <= 0) {
            const loud = standing().some(p => (p.running || p.air > 0) && dist2(r, p.cam.position) < 1.25), ghost = !loud && hunters.some(h => h.grace <= 0 && !h.busy && dist2(r, h.p) < 1.25);
            if (loud || ghost) {
                r.quiet = loud ? 2.5 : 5; r.swing = loud ? 1 : 0.6;
                for (let i = 0; i < (loud ? 4 : 2); i++) audio.play(i % 2 ? 'can' : 'clang', { out: audio.at(r.x, r.z, 2), vol: loud ? 0.9 - i * 0.15 : 0.35, rate: rand(0.9, 1.5), delay: i * 0.13 });
                if (loud) { makeNoise(r.x, r.z, 20); if (!world.rang) { world.rang = true; showToast('THE PANS RING IF YOU RUN UNDER THEM', 2600); } }
            }
        }
        r.swing = Math.max(0, r.swing - dt * 0.22);
        if (r.g.visible) r.pans.forEach((p, i) => { p.rotation.x = Math.sin(clock * (5.2 + i * 0.4) + i) * r.swing * 0.55; p.rotation.z = Math.sin(clock * 3.7 + i * 2) * r.swing * 0.15; });
    }
    for (const f of world.flames) { // service begins again when the last order is in
        const on = Boolean(f.lit || escape) && dist2(f, pos) < 22; f.m.visible = on; if (!on) continue;
        if (escape && f.m.material !== KITCHEN.fire) f.m.material = KITCHEN.fire;
        const s = 0.85 + 0.25 * Math.sin(clock * 17 + f.seed) * Math.sin(clock * 11 + f.seed); f.m.scale.set(escape ? 0.62 : 0.34, s * (escape ? 1.15 : 0.24), 1);
    }
}

function buildKitchen(w) {
    const K = kitchenMats(), R = RAW, h = 3.4, T = 0.3, hw = 24, hd = 20, F = pick([-1, 1]), D = 1.9; // F: now and then the other way round
    w.pans = []; w.flames = []; w.chunk = 14; w.side = F;
    slab(w, hw * 2, hd * 2, K.floor, R.ceiling, h);
    w.box(0, -0.006, 15.5, hw * 2 - 0.4, 0.02, 8.7, MAT.carpet, { solid: false }); w.box(F * 15, -0.006, -11.5, 17.7, 0.02, 16.7, R.cold, { solid: false });
    const doors = [];
    const wall = (x0, z0, x1, z1, gaps = [], mat = R.cold, outer = 0) => {
        const along = z0 === z1, from = along ? x0 : z0, to = along ? x1 : z1, at = along ? z0 : x0;
        const piece = (a, b, y, ph, m, solid) => along ? w.box(F * (a + b) / 2, y, at, b - a, ph, T, m, { solid }) : w.box(F * at, y, (a + b) / 2, T, ph, b - a, m, { solid });
        let a = from;
        for (const [mid, wide] of [...gaps, [to + 50, 100]]) {
            const b = Math.min(to, mid - wide / 2);
            if (b - a > 0.05) {
                piece(a, b, h / 2, h, mat, true);
                const n = Math.max(1, Math.floor((b - a) / 2.6));
                if (b - a > 1.5) for (let i = 0; i < n; i++) for (const s of outer ? [outer] : [-1, 1]) { const q = a + (i + 0.5) * (b - a) / n; w.faces.push(along ? { x: F * q, z: at + s * T / 2, nx: 0, nz: s, outer: Boolean(outer) } : { x: F * (at + s * T / 2), z: q, nx: F * s, nz: 0, outer: Boolean(outer) }); }
            }
            if (mid > to) break;
            piece(mid - wide / 2, mid + wide / 2, (h + 2.3) / 2, h - 2.3, mat, false);
            for (const s of [-1, 1]) along ? w.box(F * (mid + s * wide / 2), 1.15, at, 0.07, 2.3, T + 0.08, R.steel, { solid: false }) : w.box(F * at, 1.15, mid + s * wide / 2, T + 0.08, 2.3, 0.07, R.steel, { solid: false });
            doors.push(along ? { x: F * mid, z: at, wide } : { x: F * at, z: mid, wide }); a = mid + wide / 2;
        }
    };
    wall(-hw, -hd, hw, -hd, [], R.cold, 1); wall(-hw, hd, hw, hd, [], MAT.wallpaper, -1); wall(-hw, -hd, -hw, hd, [], R.cold, 1); wall(hw, -hd, hw, hd, [], R.cold, -1);
    wall(-hw, 11, hw, 11, [[-16, 2.4], [0, 8], [17, D]]); wall(-hw, -3, hw, -3, [[-18, D], [-2, 2.6], [13, D], [21, D]]);
    wall(10, -3, 10, 11, [[4, 2.4]]); wall(-10, -hd, -10, -3, [[-12, D]]); wall(6, -hd, 6, -3, [[-9, D]]);
    const nearDoor = (x, z, r) => doors.some(d => d.wide < 5 && Math.hypot(d.x - x, d.z - z) < r);

    // The dining room, where you come in. Every table is laid, and every plate has a cover
    [[-20, 14.6], [-12.4, 17], [-8, 13.6], [8.5, 14], [13.4, 17.2], [20.4, 14.4], [2.4, 13.5]].forEach(([x, z], i) => {
        const p = prop(w, F * x, z, rand(-0.3, 0.3)); p.geo(new THREE.CylinderGeometry(0.75, 0.8, 0.74, 22).translate(0, 0.38, 0), K.cloth); p.solid(0, 0, 1.5, 1.5, { low: true });
        for (const s of [-1, 1]) {
            p.geo(new THREE.CylinderGeometry(0.17, 0.12, 0.02, 18).translate(0, 0.765, s * 0.42), K.china); p.box(0.24, 0.76, s * 0.42, 0.02, 0.008, 0.2, MAT.steel); p.box(-0.24, 0.76, s * 0.42, 0.02, 0.008, 0.2, MAT.steel);
            if ((i + s) % 3) p.geo(new THREE.SphereGeometry(0.16, 16, 8, 0, 6.3, 0, Math.PI / 2).translate(0, 0.775, s * 0.42), R.steel); else p.geo(new THREE.SphereGeometry(0.08, 12, 8).scale(1.3, 0.6, 1).translate(0, 0.8, s * 0.42), pick([R.gut, R.dead]));
            const c = s * 1.12; p.box(0, 0.45, c, 0.44, 0.05, 0.44, K.boards); p.box(0, 0.82, c + s * 0.21, 0.44, 0.7, 0.04, K.boards); for (const a of [-1, 1]) for (const b of [-1, 1]) p.box(a * 0.19, 0.22, c + b * 0.19, 0.04, 0.44, 0.04, K.boards); p.solid(0, c, 0.46, 0.46, { low: true });
        }
        w.lamp(F * x, 2.5, z, 0xffb870, 0.75, 7.5, pick(['steady', 'flicker', 'dead', 'steady']), [0.3, 0.16, 0.3]); p.rod([0, 2.58, 0], [0, h, 0], 0.012);
    });
    w.lamp(0, h - 0.03, 17, 0xffd9a0, 0.95, 9, 'steady', [1.2, 0.05, 0.3]);

    // The pass: the long hatch between the cooks and the guests. You can jump it
    w.box(0, 0.5, 11, 8, 1, 0.8, R.steel, { low: true }); w.box(0, 1.03, 11, 8.1, 0.05, 1, R.steel, { solid: false });
    const rail = prop(w, 0, 11); rail.box(0, 1.98, 0, 7.6, 0.05, 0.08, MAT.steel);
    for (let i = 0; i < 17; i++) if (Math.random() < 0.75) rail.geo(new THREE.PlaneGeometry(0.17, 0.3).rotateZ(rand(-0.12, 0.12)).translate(-3.6 + i * 0.45, 1.81, 0.05), K.ticket);
    for (const x of [-2.6, 0, 2.6]) { rail.geo(new THREE.ConeGeometry(0.2, 0.2, 18, 1, true).translate(x, 2.14, 0.3), K.copper); w.lamp(x, 2.06, 11.3, 0xff8a3a, 0.7, 6, x ? 'steady' : 'flicker', [0.14, 0.04, 0.14]); rail.geo(new THREE.CylinderGeometry(0.17, 0.12, 0.02, 18).translate(x + 0.5, 1.07, 0.1), K.china); rail.flat(R.blood, x + 0.5, 1.085, 0.1, 0.4, 0.4); }
    wardSign(w, 0, 2.86, 11.18, 'KITCHEN', 0, 2.6);
    for (const [x, z] of [[-1.9, -7.4], [3.4, -9.6], [8.4, -18.2], [16, -10], [16.2, -11], [22.6, -5.2]]) { w.box(F * x, 0.3, z, 0.95, 0.6, 0.8, MAT.crate, { low: true }); if (x !== 16) w.box(F * x + 0.1, 0.63, z, 0.8, 0.05, 0.7, R.gore, { solid: false }); } // deliveries, still packed

    // The hot line: four islands, two of them on fire
    const hot = shuffle([true, true, false, false]);
    [[-17, 1], [-4.5, 1], [-17, 7], [-4.5, 7]].forEach(([x, z], i) => island(w, F * x, z, 7.6, hot[i]));
    for (const [x, z, t] of shuffle([[-10.8, 1, 1], [-10.8, 7, 1], [-17, 4, 0], [-4.5, 4, 0], [2.2, 4, 1], [-17, 9.4, 0], [3.5, 9.2, 1]]).slice(0, 5)) panRack(w, F * x, z, t ? Math.PI / 2 : 0);
    for (const [x, z] of [[-10.8, 4], [5.5, 1], [5.5, 8]]) w.lamp(F * x, h - 0.03, z, 0xffe0b0, 0.85, 9, pick(['steady', 'flicker', 'flicker']), [1.4, 0.05, 0.3]);

    // The wash-up
    for (const [i, z] of [0, 7.8].entries()) {
        const p = prop(w, F * 17, z); p.solid(0, 0, 6, 0.95, { low: true }); p.box(0, 0.86, 0, 6, 0.06, 0.95, R.steel); p.box(0, 0.4, 0, 5.9, 0.04, 0.8, R.steel); for (const q of [-2.9, 0, 2.9]) for (const s of [-1, 1]) p.box(q, 0.43, s * 0.42, 0.05, 0.86, 0.05, R.steel);
        for (const q of [-1.9, 0, 1.9]) { p.box(q, 0.895, 0, 1.1, 0.012, 0.7, MAT.dark); p.flat(pick([R.vomit, R.blood, R.pus]), q, 0.905, 0, 1, 0.66); p.rod([q, 0.9, -0.42], [q, 1.35, -0.42], 0.018); p.rod([q, 1.35, -0.42], [q, 1.35, -0.12], 0.018); }
        for (let k = 0; k < 9; k++) p.geo(new THREE.CylinderGeometry(0.14, 0.1, 0.016, 16).translate(i ? 2.75 : -2.75, 0.9 + k * 0.02, 0.1), K.china);
        w.lamp(F * 17, h - 0.03, z + (i ? -1.6 : 1.6), 0xd8efe4, 0.85, 8.5, i ? 'flicker' : 'steady', [1.4, 0.05, 0.3]); rot(w, F * 17, 0.92, z, 0.8, 6, 12);
    }
    for (let i = 0; i < 5; i++) layPuddle(w, F * rand(11.5, 22.5), rand(1.5, 6.5), rand(0.5, 1.1));

    // The dry store: shelves up to the ceiling, tins without labels, and sacks that are the wrong shape
    for (const x of [-21, -17, -13]) for (const [z0, z1] of [[-18.3, -12.9], [-10.9, -6]]) {
        const z = (z0 + z1) / 2, L = z1 - z0; w.colliders.push({ minX: F * x - 0.32, maxX: F * x + 0.32, minZ: z0, maxZ: z1, tall: true, top: 2.3 });
        for (const y of [0.12, 0.75, 1.4, 2.05]) { w.box(F * x, y, z, 0.62, 0.04, L, K.boards, { solid: false }); for (let q = z0 + 0.3; q < z1 - 0.3; q += rand(0.3, 0.6)) { if (Math.random() < 0.25) continue; const p = prop(w, F * x + rand(-0.1, 0.1), q, rand(0, 6), y + 0.02); Math.random() < 0.6 ? p.geo(new THREE.CylinderGeometry(0.1, 0.1, rand(0.2, 0.36), 12).translate(0, 0.14, 0), pick([R.steel, MAT.rustMetal, K.copper])) : p.geo(new THREE.SphereGeometry(0.2, 12, 9).scale(1, 0.85, 0.8).translate(0, 0.16, 0), PROP.sack); } }
        for (const s of [-1, 1]) w.box(F * x, 1.1, z + s * L / 2, 0.64, 2.2, 0.05, K.boards, { solid: false });
    }
    w.lamp(F * -19, h - 0.03, -12, 0xffc890, 0.8, 9, 'flicker', [0.3, 0.1, 0.3]); w.lamp(F * -12, h - 0.03, -6, 0xffc890, 0.8, 8, 'steady', [0.3, 0.1, 0.3]);

    // The butcher
    for (const [x, z] of [[-5, -13.5], [1.5, -14]]) {
        const p = prop(w, F * x, z); p.box(0, 0.42, 0, 1.5, 0.84, 1, K.block); p.solid(0, 0, 1.5, 1, { low: true }); p.flat(R.blood, 0, 0.85, 0, 1.4, 1); spill(w, 'blood', F * x + rand(-0.5, 0.5), z + 1, 1);
        if (x < 0) { layCorpse(prop(w, F * x, z, Math.PI / 2), 0.845, true); rot(w, F * x, 1, z, 0.6, 10, 18); } else for (let i = 0; i < 6; i++) p.box(-0.55 + i * 0.22, 0.86, rand(-0.2, 0.2), 0.05, 0.012, rand(0.2, 0.4), MAT.steel, 0, rand(-0.4, 0.4));
        w.lamp(F * x, h - 0.03, z, 0xffd0b0, 1, 8.5, x < 0 ? 'flicker' : 'steady', [1.4, 0.05, 0.3]);
    }
    { const p = prop(w, F * 4.6, -18.4); p.box(0, 0.45, 0, 0.8, 0.9, 0.7, R.enamel); p.geo(new THREE.CylinderGeometry(0.34, 0.12, 0.34, 18, 1, true).translate(0, 1.32, 0), K.copper); p.box(0, 1.03, 0.1, 0.36, 0.28, 0.7, R.steel); p.geo(tubeOf([[0, 1, 0.45], [0.05, 0.8, 0.6], [-0.06, 0.45, 0.62], [0.08, 0.03, 0.75]], 0.055, 20, 8), R.gut); p.solid(0, 0, 0.9, 0.9); spill(w, 'blood', p.x, p.z + 1, 0.8); } // the mincer
    hanged(w, F * -7.6, -17.3); hanged(w, F * -1.8, -17.6);

    // The cold room. What hangs here was not brought in by a butcher
    for (const x of [10, 14, 18, 22]) { w.box(F * x, h - 0.12, -12, 0.07, 0.09, 13, MAT.steel, { solid: false }); for (const z of [-16.5, -12.4, -8]) if (Math.random() < 0.62) hanged(w, F * x + rand(-0.15, 0.15), z + rand(-0.5, 0.5)); }
    for (const [x, z] of [[12, -7], [20, -10], [12, -15], [20, -17]]) w.lamp(F * x, h - 0.03, z, 0x9fd0ff, 0.85, 9, pick(['steady', 'flicker', 'steady']), [1.4, 0.05, 0.25]);
    for (const [x, z, a] of [[F * 13, -3, 0], [F * 21, -3, 0], [F * 6, -9, Math.PI / 2]]) { const p = prop(w, x, z, a); for (let i = 0; i < 7; i++) if (Math.random() < 0.75) p.geo(new THREE.PlaneGeometry(0.27, 2.2).translate(-0.8 + i * 0.27, 1.15, rand(-0.06, 0.06)), K.strip); } // plastic strips in the doorways
    for (const [x, z, t, a] of [[-18, -2.8, 'DRY STORE', 0], [-2, -2.8, 'BUTCHER', 0], [13, -2.8, 'COLD ROOM', 0], [9.8, 4, 'WASH UP', -Math.PI / 2]]) wardSign(w, F * x, 2.66, z, t, a * F);
    for (let z = 9.5; z > -13; z -= 1.5) w.merge(new THREE.PlaneGeometry(rand(0.5, 0.8), 2.3).rotateX(-Math.PI / 2).rotateY(rand(-0.12, 0.12)).translate(F * -10.8 + (z < -1 ? F * Math.min(8, (-1 - z) * 2.2) : 0), 0.012, z), R.smear); // from the pass to the block

    w.begin = { x: F * rand(-3, 3), z: 16.4 };
    for (let x = -22; x <= 22; x += 3.6) for (const z of [-18, -15, -12, -9, -5.5, -1.2, 4, 9.4, 13, 16, 18.4]) if (!w.blocked(F * x, z, 0.8) && dist2({ x: F * x, z }, w.begin) > 4) w.spots.push({ x: F * x, z });
    w.faces = w.faces.filter(f => !w.blocked(f.x + f.nx * 0.95, f.z + f.nz * 0.95, 0.75) && !nearDoor(f.x, f.z, 1.7)); // nothing may stand in front of a wall we hang things on
    return [hw * 2 + 2, hd * 2 + 2];
}
// ---------- Freight lift ----------
// Paint the landings once. Only their position changes on a frame.
let lift = null;
const LIFT_LINES = ['It is a long way up', 'Do not put your fingers through the gate', 'Something got on the roof of the lift', 'It stops where it wants to', 'Do not look at the ones who are waiting'];
function paintLift(canvas, gate) {
    canvas.width = 960; canvas.height = gate ? 600 : 1800;
    const g = canvas.getContext('2d');
    if (!g) return;
    const box = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
    function light(x, y, r, colour) {
        const a = g.createRadialGradient(x, y, 0, x, y, r);
        a.addColorStop(0, colour); a.addColorStop(1, 'transparent');
        box(x - r, y - r, r * 2, r * 2, a);
    }
    function steel(x, y, w, h) {
        const a = g.createLinearGradient(x, y, x + w, y);
        ['#080906', '#604a33', '#392b21', '#171814', '#090909'].forEach((c, i) => a.addColorStop(i / 4, c));
        box(x, y, w, h, a);
    }
    function bolt(x, y) {
        box(x - 3, y - 3, 7, 8, '#080907'); box(x - 3, y - 3, 6, 5, '#53412e'); box(x - 2, y - 3, 4, 1, '#a58a63');
    }
    if (!gate) for (let j = 0; j < 2; j++) {
        g.save(); g.translate(0, j * 600);
        box(0, 0, 960, 600, '#070b0b');
        box(60, 126, 840, 364, '#202a26');
        box(60, 349, 840, 141, '#111c19');
        light(j ? 356 : 584, 233, 235, j ? '#ac6934' : '#7b9380');
        for (let x = 82; x < 900; x += 156) {
            box(x, 126, 3, 370, '#0006');
            for (let i = 0; i < 20; i++) box(x + rand(-9, 12), 137, rand(1, 5), rand(8, 290), '#140a051c');
        }
        for (const x of [218, 569]) {
            box(x - 7, 178, 182, 311, '#101311'); box(x, 185, 168, 304, '#050807');
            box(x, 185, 4, 304, '#76634b'); box(x + 16, 202, 143, 281, '#0e1411');
        }
        for (const x of [303, 653]) box(x - 29, 204, 58, 4, '#e3c793');
        box(40, 483, 880, 10, '#484335'); box(40, 497, 880, 24, '#171410');
        for (const x of [126, 149, 786]) steel(x, 0, 17, 600);
        for (const y of [28, 540]) { box(0, y, 960, 22, '#181814'); box(0, y, 960, 2, '#433828'); }
        if (j) {
            g.fillStyle = '#070807';
            g.beginPath(); g.ellipse(416, 253, 22, 32, -0.25, 0, Math.PI * 2); g.fill();
            g.beginPath(); g.moveTo(413, 266); g.lineTo(383, 287); g.lineTo(375, 416); g.lineTo(391, 326);
            g.lineTo(387, 472); g.lineTo(415, 483); g.lineTo(425, 400); g.lineTo(433, 483);
            g.lineTo(454, 476); g.lineTo(447, 329); g.lineTo(463, 439); g.lineTo(460, 296); g.lineTo(428, 272); g.fill();
        }
        g.restore();
    }
    // Repeat the first landing below the second so the join is out of sight.
    if (!gate) g.drawImage(canvas, 0, 0, 960, 600, 0, 1200, 960, 600);
    if (gate) {
        // Scissor gate. Every joint has a pin.
        for (let x = -60; x < 1060; x += 112) {
            for (let y = 30; y < 600; y += 164) {
                for (const side of [-1, 1]) {
                    g.save(); g.translate(x, y); g.rotate(side * 0.33);
                    steel(-6, -96, 12, 192); g.restore();
                }
                bolt(x, y); bolt(x + 56, y + 82);
            }
        }
        for (const x of [184, 746]) {
            steel(x, 0, 30, 600);
            for (let y = 20; y < 600; y += 64) bolt(x + 12, y);
        }
        for (const y of [0, 523]) {
            box(0, y, 960, y ? 77 : 108, '#241e17');
            box(0, y + 3, 960, 7, '#090907'); box(0, y + 12, 960, 2, '#705137');
        }
        light(480, 14, 356, '#e691354d');
        box(361, 23, 238, 73, '#110d09'); box(367, 26, 226, 65, '#483622'); box(371, 30, 218, 57, '#100e09');
        for (const x of [383, 577]) for (const y of [41, 77]) bolt(x, y);
        box(402, 98, 156, 8, '#ffdea1'); light(480, 108, 194, '#e089404d');
        for (let x = 409; x < 559; x += 16) box(x, 98, 3, 9, '#0b0805');
        const dark = g.createRadialGradient(480, 288, 132, 480, 288, 520);
        dark.addColorStop(0, '#0000'); dark.addColorStop(1, '#010302fa'); box(0, 0, 960, 600, dark);
    }
    for (let i = 0; i < 9500; i++) {
        const x = rand(0, 960), y = rand(0, canvas.height);
        if (!gate && y >= 1200) continue;
        if (gate && y > 108 && y < 523) continue;
        box(x, y, rand(1, 5), rand(1, 3), i % 5 ? '#09070338' : '#c685481c');
    }
}
function rideLift(id) {
    phase = 'lift';
    const shaft = $('lift-shaft'), gate = $('lift-gate');
    paintLift(shaft, false); paintLift(gate, true);
    lift = { id, shaft, gate, t: 0, travel: 0, brake: 0, still: calm || matchMedia('(prefers-reduced-motion: reduce)').matches };
    $('lift').hidden = false;
    $('lift-sign').textContent = LEVELS[id - 1]?.sign || 'B'; $('lift-line').textContent = '';
    audio.play('creakDoor', { vol: 0.25, rate: 0.76, wet: 0 });
    audio.tone('sine', 48, 66, 4.6, 0.11);
    moveLift(0);
}
function closeLift() {
    if (!lift) return;
    $('lift').hidden = true;
    lift.gate.width = lift.shaft.width = 0;
    for (const c of [lift.gate, lift.shaft]) { c.style.opacity = ''; c.style.transform = ''; }
    lift = null;
}
function moveLift(dt) {
    const l = lift;
    l.t += dt;
    if (!l.brake && l.t >= 4.35 && !unpacking) {
        l.brake = l.t;
        audio.play('slamHit', { vol: 0.45, rate: 0.68, delay: 0.42, wet: 0 });
    }
    const n = l.brake ? -1 : Math.floor((l.t - 8) / 8); // a long ride: it gets less comfortable
    if (n >= 0 && n !== l.line) {
        l.line = n; $('lift-line').textContent = LIFT_LINES[n % LIFT_LINES.length];
        audio.play(n % 5 === 2 ? 'slamDoor' : n % 2 ? 'drag' : 'groan', { vol: 0.28, rate: rand(0.7, 0.9), wet: 0 });
    }
    const braking = l.brake ? clamp((l.t - l.brake) / 0.55, 0, 1) : 0;
    const speed = Math.min(1, l.t * 1.4) * (1 - braking);
    l.travel += dt * speed * (l.still ? 0.24 : 0.83);
    const y = ((l.travel + 1) % 2) - 1;
    const shake = l.still ? 0 : speed * (Math.sin(l.t * 29) + Math.sin(l.t * 19)) * 0.16;
    l.shaft.style.transform = 'translate(-50%, ' + (-50 + y * 100 / 3) + '%)';
    l.gate.style.transform = 'translate(-50%, ' + (-50 + shake) + '%)';
    const dim = !l.still && l.t % 4.6 > 2.3 && l.t % 4.6 < 2.43;
    l.gate.style.opacity = dim ? '0.87' : '1';
    l.shaft.style.opacity = dim ? '0.64' : '1';
    const sign = l.brake ? LEVELS[l.id].sign : l.t < 1.2 ? LEVELS[l.id - 1]?.sign || 'B' : '↑';
    if ($('lift-sign').textContent !== sign) $('lift-sign').textContent = sign;
    if (l.brake && l.t - l.brake >= 0.85) {
        closeLift();
        floorCard(l.id);
    }
}
// ---------- Dogs and cats, alive and otherwise. Designed with Codex (GPT-6.3 Astra) ----------
// Measurements below are in millimetres. Only the finished buffers and pivots use metres.
const PET = (() => {
    const cache = Object.create(null), colors = Object.create(null), materials = {};
    const {sin, cos, abs, PI, sqrt, max, min, pow} = Math;
    const tau = PI * 2, V = THREE.Vector3;
    // The same noise lattice is sampled by skin, markings and thousands of tufts.
    const lattice = new Float32Array(48*48*48).fill(-1);
    function corner(i,x,y,z) {
        if (lattice[i] < 0) lattice[i] = noise3(x,y,z);
        return lattice[i];
    }
    function field(x,y,z) {
        const a=Math.floor(x), b=Math.floor(y), c=Math.floor(z);
        const i=(a+22)+48*(b+14)+2304*(c+18);
        const u=x-a, v=y-b, w=z-c;
        const p=u*u*(3-2*u), q=v*v*(3-2*v), r=w*w*(3-2*w);
        return lerp(
            lerp(lerp(corner(i,a,b,c),corner(i+1,a+1,b,c),p),
                lerp(corner(i+48,a,b+1,c),corner(i+49,a+1,b+1,c),p),q),
            lerp(lerp(corner(i+2304,a,b,c+1),corner(i+2305,a+1,b,c+1),p),
                lerp(corner(i+2352,a,b+1,c+1),corner(i+2353,a+1,b+1,c+1),p),q),r);
    }
    function material(name, roughness, settings) {
        materials[name] = new THREE.MeshStandardMaterial(Object.assign({
            roughness, side: THREE.DoubleSide, vertexColors: true
        }, settings));
    }
    material('coat', .93);
    material('hide', .81);
    material('enamel', .48);
    material('eye', .16);
    material('mucosa', .53);
    material('hole', 1, {metalness: .98});
    material('throat', 1, {metalness: .98, skinning: true});
    material('tissue', .69, {skinning: true});
    material('shine', .15, {emissive: 0xacd5ec});
    material('coal', .3, {emissive: 0xff5409});
    material('spit', .12, {transparent: true, opacity: .48, depthWrite: false});

    function rgb(c) {
        if (typeof c !== 'number') return c;
        return colors[c] || (colors[c] = new THREE.Color(c).convertSRGBToLinear().toArray());
    }
    function tint(c, k) {
        c = rgb(c);
        return [c[0]*k, c[1]*k, c[2]*k];
    }
    function mix(c, d, t) {
        c = rgb(c); d = rgb(d);
        return [lerp(c[0],d[0],t), lerp(c[1],d[1],t), lerp(c[2],d[2],t)];
    }
    // Interpolate the profiles, including the width and depth of each section.
    function sample(path, t) {
        let u = t * (path.length-1), i = min(path.length-2, Math.floor(u));
        u -= i;
        const a = path[max(i-1,0)], b = path[i], c = path[i+1], d = path[min(i+2,path.length-1)], r = [];
        for (let j=0; j<b.length; j++) {
            r.push(b[j] + .5*u*(c[j]-a[j]+u*(2*a[j]-5*b[j]+4*c[j]-d[j]+u*(3*(b[j]-c[j])+d[j]-a[j]))));
        }
        return r;
    }
    function bake(cat, dead, coat) {
        let seed = 9717 + 103*coat + 17*cat;
        const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
        const range = (a,b) => a+(b-a)*random();
        const size = cat ? .74 : .985, scale = size*.001;
        const neck = cat ? [0,302,66] : [0,329,76], hinge = [0,5,36];
        const arch = dead ? (cat ? 124 : 149) : (cat ? 109 : 141);
        const sides = [-1,1], batches = {}, pieces = [], anchors = [];
        const skin = dead ? 'hide' : 'coat';
        let part = 'body', mat = skin, groom = '', batch;
        function use(name, m = skin, hair = '') {
            part = name; mat = m; groom = hair;
            const id = name + '/' + m;
            batch = batches[id] || (batches[id] = {part, mat, p:[], c:[], f:[], w:[], hair:[]});
        }
        function vertex(x,y,z,c,w) {
            const b = batch;
            b.p.push(x,y,z);
            c = rgb(c);
            b.c.push(c[0],c[1],c[2]);
            if (part === 'web') b.w.push(w);
        }
        function grid(n,m,loop,draw,reverse=false) {
            const b = batch, start = b.p.length/3, stride = loop ? n : n+1;
            for (let j=0;j<=m;j++) {
                for (let i=0;i<stride;i++) {
                    draw(i/n,j/m,i,j);
                    if (!j || i>=n) continue;
                    let a = start+(j-1)*stride+i, h = i+1===stride ? a-i : a+1;
                    if (reverse) b.f.push(a,a+stride,h,h,a+stride,h+stride);
                    else b.f.push(a,h,a+stride,h,h+stride,a+stride);
                }
            }
            if (groom) b.hair.push([start,b.p.length/3,groom]);
        }
        function ball(x,y,z,rx,ry,rz,color,n=12,m=8,slant=0) {
            grid(n,m,true,(u,t) => {
                const a=tau*u, b=(t-.5)*PI, dx=sin(a)*cos(b), dy=sin(b), dz=cos(a)*cos(b);
                vertex(x+dx*rx, y+dy*ry+dx*slant, z+dz*rz,
                    typeof color==='function' ? color(dx,dy,dz) : color);
            });
        }
        function stack(path,n,m,paint) {
            let row;
            grid(n,m,true,(u,t,i) => {
                if (!i) row=sample(path,t);
                const sn=sin(tau*u), cs=cos(tau*u);
                paint((row[4]||0)+sn*row[1],row[0],lerp(row[2],row[3],.5+.5*cs),sn,cs,t);
            });
        }
        // Keep a continuous frame around each bent taper.
        function tube(path,color,n=7,m=path.length*2,adjust) {
            const axis=new V(1,0,0), side=new V(), dir=new V();
            let row;
            grid(n,m,true,(u,t,i) => {
                if (!i) {
                    row = sample(path,t);
                    const a=sample(path,max(0,t-.001)), b=sample(path,min(1,t+.001));
                    dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
                    if (abs(axis.dot(dir))>.999) axis.set(0,0,1);
                    side.crossVectors(axis,dir).normalize();
                    axis.crossVectors(dir,side).normalize();
                }
                const sn=sin(tau*u), cs=cos(tau*u), h=sn*row[3], k=cs*(row[4]===undefined ? row[3] : row[4]);
                const x=row[0]+h*axis.x+k*side.x, y=row[1]+h*axis.y+k*side.y, z=row[2]+h*axis.z+k*side.z;
                const c=typeof color==='function' ? color(t,sn,cs,x,y,z) : color;
                if (adjust) adjust(x,y,z,c,t,sn,cs);
                else vertex(x,y,z,c);
            });
        }
        const palette = (cat ? [
            [0x958b78,0x352f29,0xebe2cf], [0xd48844,0x804320,0xffe5bb],
            [0x342f2c,0x191817,0xe9e5dd], [0xd6bf97,0x51413a,0xf6e6cc]
        ] : [
            [0xc5874b,0x633c28,0xf2e1bd], [0x36302d,0x161616,0xd59855],
            [0xe6d6b9,0x563c32,0xffefd8], [0x977761,0x413831,0xeadcc5]
        ])[coat];
        const [base,dark,light] = palette;
        const grit = (x,y,z) => field(x*.073,y*.073,z*.073);
        const blot = (x,y,z) => field(x*.014+coat*4,y*.014,z*.014);
        const bell = v => max(0,1-v*v)**2;
        function hide(x,y,z,pale=0,stain=0) {
            const n=grit(x,y,z), f=random(), a=blot(x,y,z);
            let c=mix(0x635e60,0xc4c6b9,smooth(.15,.82,a*.7+n*.3));
            c=mix(c,0xe3d6b6,pale);
            c=mix(c,0x351b20,clamp(stain+(n-.5)*.36,0,1));
            return tint(c,( .28+f*.78)*(.28+n*1.21));
        }
        function bodyColor(x,y,z) {
            const ax=abs(x), n=grit(x,y,z), a=blot(x,y,z);
            let c;
            if (dead) {
                const stain=smooth(174,295,y+50*(a-.5))*smooth(60,111,z);
                c=tint(hide(x,y,z,.1, .89*stain),.37+.35*n);
            }
            else {
                const pattern = cat && coat<2 ? smooth(.48,.93,sin(.183*y+.035*z+4*a+ax*.04)) :
                    smooth(.47,.57,a+.13*(n-.5));
                c=mix(base,dark,pattern*.88);
                const bib=smooth(47,28,ax+16*(n-.5)+.18*abs(y-247))*smooth(65,110,z);
                c=mix(c,light,max(bib,smooth(72,36,y+30*(a-.5)+10*(n-.5)))*smooth(-55,28,z));
            }
            return tint(c,( .43+.86*n)*(.39+.61*smooth(0,65,y))*(.62+.38*smooth(0,86,z))*(1-.46*smooth(250,319,y)));
        }
        // The line of the spine bends forward between the folded haunches and shoulders.
        use('body',skin,'body');
        const thin=dead?.77:cat?.85:.95;
        stack([[9,0,-96,-96],[18,54,-164,-31],[58,83,-185,-5],[113,78,-174,14],
            [154,65,-148,50],[193,69,-111,98],[226,72,-74,126],[252,61,-44,129],
            [280,52,-15,124],[neck[1],50,14,116],[neck[1]+26,0,60,60]],44,36,(x,y,z,s,c)=>{
            const rib=bell((y-198)/65)*sin(.29*(y+z*.33))*abs(s)*(dead?4:1.4);
            x=x*thin+rib*s;
            z-=cat?max(0,(y-190)*.085):0;
            vertex(x,y,z,tint(bodyColor(x,y,z),1+rib*.09));
        });
        for (const s of sides) {
            const off=s>0?6:-6, x=s*(cat?35:44);
            for (const back of [false,true]) {
                const px=back?s*92:x, pz=(back?40:118)+off, width=(cat?.85:1)*(dead?.86:1);
                const profile=back ? [[4,0,-94,-94,73],[19,23,-137,-37,84],[48,32,-146,5,86],[80,38,-130,31,78],
                    [111,33,-103,27,72],[140,23,-89,-4,63],[155,0,-52,-52,59]] :
                    [[12,0,102,102,abs(x)],[25,19,79,121,abs(x)],[48,16,74,111,abs(x)],
                    [82,16,64,103,abs(x)-2],[126,18,47,99,abs(x)-1],[155,21,28,92,abs(x)+2],
                    [191,26,25,102,abs(x)+3],[222,24,15,94,abs(x)-2],[249,0,48,48,abs(x)]];
                stack(profile.map(p=>[p[0],p[1]*width,p[2]+off,p[3]+off,s*p[4]]),20,18,(a,b,c)=>{
                    vertex(a,b,c,bodyColor(a,b,c));
                });
                if(back) tube([[s*85,53,-77,22],[px,25,-29,19],[px,18,pz,16]],(t,u,v,a,b,c)=>bodyColor(a,b,c),12,7);
                const pad=tint(bodyColor(px,22,pz),1.14);
                groom='';
                ball(px,18,pz-10,25*width,18,30,(a,b,c)=>tint(pad,.78+.28*b+.23*c),14,8);
                for(let i=0;i<4;i++) {
                    const dx=(i-1.5)*11*width, h=14-abs(i-1.5), z=pz+15-abs(dx)*.36;
                    ball(px+dx,h,z,8.4*width,h,17,(a,b,c)=>tint(pad,(1-.52*a*a)*(.81+.34*b)),10,6);
                    if(dead||!cat) tube([[px+dx,11,z+13,3],[px+dx*1.08,8,z+18,2],[px+dx*1.1,4,z+21,.1]],dead?0x958369:0x49382a,5,3);
                }
                groom='body';
            }
        }
        const tailRoot=[0,53,-151];
        use('tail',skin,'tail');
        const tailPath=cat ? [[0,0,0,20],[90,-26,-14,17],[150,-30,55,16],[165,-31,168,17],
            [143,-31,265,18],[78,-31,326,17],[11,-27,339,16],[-28,-10,325,14],[-33,8,306,9],[-29,15,298,0]] :
            [[0,0,0,22],[-76,-25,-41,20],[-158,-34,-8,16],[-202,-37,60,13],[-205,-30,109,8],[-198,-21,127,0]];
        tube(tailPath,(t,a,b,x,y,z)=>dead?hide(x,y,z):tint(mix(mix(base,dark,cat?smooth(.1,.8,sin(49*t)):t),light,smooth(.78,.88,t)),.54+random()*.32),16,38);

        const ex=cat?39:37, ey=(cat?48:53)+(dead?10:0), ew=cat?22:19, eh=cat?18:15.8;
        const skull=cat ? [[-15,0,20,20],[-6,53,-29,75],[17,86,-61,90],[39,93,-70,95],
            [63,87,-69,93],[86,72,-56,80],[105,46,-35,60],[114,0,12,12]] :
            [[-15,0,20,20],[-4,50,-30,73],[16,77,-58,94],[40,85,-69,98],
            [64,83,-70,92],[92,71,-56,76],[113,43,-28,54],[121,0,12,12]];
        if(dead) {
            skull[0]=[3,0,8,8]; skull[1]=[9,53,-39,53];
            skull[2]=[21,cat?75:68,-58,77];
            skull[3][1]-=4;
        }
        function front(x,y) {
            let i=0;
            while(i<skull.length-2 && y>skull[i+1][0]) i++;
            const a=skull[i], b=skull[i+1], t=clamp((y-a[0])/(b[0]-a[0]),0,1);
            const r=sample(skull,(i+t)/(skull.length-1));
            return lerp(r[2],r[3],.5+.5*sqrt(max(0,1-(x/max(1,r[1]))**2)));
        }
        function orbit(x,y) {
            const u=abs(x)-ex, v=y-ey-u*(dead?.24:cat?.13:-.08);
            return sqrt((u/ew)**2+(v/eh)**2);
        }
        function relief(x,y) {
            const d=orbit(x,y), a=abs(x);
            return (dead?-27:-10)*smooth(1.38,.36,d)+(dead?6:3)*bell((d-1.38)/.36)
                +bell((y-28)/13)*bell((a-58)/22)*(dead?8:4)
                -bell((y-17)/12)*bell((a-43)/12)*(dead?9:0);
        }
        function faceColor(x,y,z) {
            const a=abs(x), n=grit(x,y,z), h=blot(x,y,z), d=orbit(x,y);
            if(dead) {
                const pit=smooth(1.68,.96,d+.22*(n-.5))*smooth(10,50,z);
                const bone=smooth(.48,.66,h+n*.15);
                const gum=smooth(46,18,y+24*n-12)*smooth(0,53,z);
                const c=hide(x,y,z,bone,gum);
                const bruise=bell((d-1.53)/.46)*smooth(10,59,z);
                return mix(mix(c,0x44232d,bruise*.74),0x09070a,pit);
            }
            const jitter=(n-.5)*8+(h-.5)*13;
            let mask=smooth(.42,.64,h);
            if (cat && coat===3) mask=smooth(94,48,y+.39*a+jitter)*.97;
            else if (cat && coat<2) {
                const stripe=cos((a-.23*(y-75)+jitter*.3)*.31);
                mask=max(smooth(.1,.94,stripe)*smooth(54,85,y),smooth(.12,.93,sin(.43*y+.23*a+h*3))*smooth(50,77,a));
            } else if (!coat) mask=smooth(34,73,a+jitter)*.62;
            else if (coat===2) mask=smooth(9,30,abs(x+14)+jitter)*smooth(18,49,y+12*sin(x*.038));
            let c=mix(base,dark,mask);
            const blaze=(cat?5:10)+max(0,52-y)*.54+4*sin(.075*y+coat);
            const white=smooth(blaze+3,blaze-2,a+jitter)*smooth(114,87,y)*smooth(30,77,z);
            const chin=smooth(33,7,y+.24*a+jitter)*smooth(16,61,z);
            const brow=bell((a-32)/22)*bell((y-77+.21*(a-32))/11);
            c=mix(c,light,max(white,chin,brow*(cat?.41:.84)));
            return tint(c,( .51+.84*n)*(.86+.25*h)*(1-.8*smooth(1.65,.85,d)*smooth(25,60,z))*(.52+.48*smooth(-7,34,y)));
        }
        use('head',skin,'face');
        stack(skull,dead?88:68,dead?51:40,(x,y,z,s,c)=>{
            const bump=(grit(x,y,z)-.5)*(dead?6.7:2.2)+(random()-.5)*(dead?1.7:.5);
            z+=relief(x,y)*smooth(.1,.57,c)+c*bump;
            x+=s*bump;
            vertex(x,y,z,faceColor(x,y,z));
        });
        for(const s of sides) {
            use('head',skin,'ear');
            // A cupped pinna with a rolled edge, or a folded hanging flap.
            const path=cat ? [[58,58,4,30,28],[83,65,8,39,25],[111,74,8,30,18],[143,85,3,16,10],[s>0?166:171,96,-5,1,1]] :
                [[75,52,7,22,20],[94,79,20,29,23],[81,94,31,32,20],[46,99,38,27,17],[10,96,47,21,12],[-17,94,55,11,7],[-25,93,55,1,1]];
            let r;
            grid(32,27,true,(u,t,i)=>{
                if(!i) r=sample(path,t);
                const a=sin(tau*u), b=cos(tau*u), out=a>.01?1:-1;
                const rip=dead ? max(bell((t-(s>0?.63:.43))/.069),.7*bell((t-.75)/.04),.5*bell((t-.26)/.05))*smooth(.37,.96,a) : 0;
                const h=dead && s<0 ? .74:1;
                let x=r[1]+a*r[3]*(1-.67*rip), y=lerp(65,r[0],h), z=r[2]+b*r[4];
                if (cat) {
                    z+=.34*(r[1]-x)+r[4]*(.73*abs(a)-.87*max(0,b)**3);
                    x+=dead?t*(s<0?27:13):0;
                } else {
                    x+=b*r[4]*.48;
                    z+=a*r[3]*.37+cos(a*5+1)*t*4;
                    y+=s*t*8;
                    if(dead && s<0) { x+=t*19; z-=t*26; }
                }
                const n=grit(s*x,y,z);
                if(dead) { x+=range(-1.8,1.8); y+=rip*11*out+range(-2,2); z+=range(-2,2); }
                let c=dead?hide(s*x,y,z,0,.44+rip):mix(dark,base,cat?(coat===3?.22:.65):.09+.38*t);
                if(cat) c=mix(c,dead?0x331f25:0xd9867b,smooth(.39,.78,b)*smooth(.08,.31,t)*smooth(1,.79,t));
                vertex(s*x,y,z,tint(c,( .32+n*.93)*(.63+.37*t)));
            },s<0!==!cat);
        }
        // Eyelids and eyes share the curvature of the face.
        for (const s of sides) {
            const px=ex*s, pz=front(px,ey), slope=cat?.23:.26;
            const tilt=dead?.24:cat?.14:-.12;
            if (!dead) {
                use('head','eye');
                grid(48,17,true,(u,t)=>{
                    const a=tau*u, dx=sin(a)*t, dy=cos(a)*t*(1-(cat?.39:.27)*dx*dx);
                    const r=sqrt((dx+.07*s)**2+(dy-.08)**2);
                    const pup=sqrt(((dx+.07*s)*(cat?2.18:.99))**2+(dy-.075)**2);
                    let c=mix(0x19110d,cat?(coat===1?0xc5a354:0x9aaf74):0x804929,smooth(.89,.69,r)*(.71-.38*dy)*range(.77,1.13));
                    c=mix(c,0x080609,smooth(.78,.66,pup));
                    c=mix(c,0x8b9eb6,.16*bell((dy-.48+.24*dx*dx)/.31)*smooth(.94,.73,t));
                    vertex(px+dx*ew,ey+dy*eh+s*tilt*dx*ew,pz-s*dx*ew*slope+2+10*(1-t*t),c);
                });
                // Blend the outer lids down into the recess in the skull.
                use('head',skin);
                grid(40,6,true,(u,t)=>{
                    const dx=sin(u*tau), dy=cos(u*tau)*(1-(cat?.39:.27)*dx*dx);
                    const x=px+dx*(ew+t*10), y=ey+dy*(eh+t*8)+s*tilt*dx*ew;
                    const z=lerp(pz-s*dx*ew*slope+2,front(x,y)+relief(x,y)-2,t)+3*sin(PI*t);
                    vertex(x,y,z,mix(0x241c17,faceColor(x,y,z),t));
                });
                for(const upper of [true,false]) {
                    use('head',skin);
                    const line=[];
                    for(let i=0;i<=12;i++) {
                        const a=i*PI/12, dx=cos(a), dy=sin(a)*(upper?1:-1)*(1-(cat?.39:.27)*dx*dx);
                        line.push([px+s*dx*ew,ey+dy*eh+tilt*dx*ew,pz-dx*ew*slope+1,upper?2.6:1.65]);
                    }
                    tube(line,upper?0x1c1412:0x44312b,7,20);
                }
                use('head','shine');
                ball(px+4,ey+6,pz+10.1-s*1,3.55,3.55,2.2,0xf5fcff,9,6);
                ball(px-4,ey+3,pz+11+s,1.15,1.1,1,0xb4c3d0,7,4);
                use('head',skin,'brow');
                const brow=[];
                for(let i=0;i<=5;i++) {
                    const x=16+i*8, y=ey+eh+7+sin(i*.68)*3-i*2.25;
                    brow.push([s*x,y,front(x,y)+relief(x,y)-1,1+sin(i*.63)*4.4]);
                }
                tube(brow,t=>tint(mix(light,base,.51+.46*t),.71+.43*random()),9,12);
                // Taper the inner corner into a dark tear line.
                use('head','hide');
                tube([[px-s*ew,ey+1,pz+6,1.7],[px-s*(ew-2),ey-7,pz+6,1.3],
                    [px-s*(ew-5),ey-15,pz+6,.1]],mix(dark,0x17100e,.67),6,6);
            } else {
                use('head','hole');
                ball(px,ey,pz-18,ew*1.19,eh*1.23,14,0x050206,24,14,s*4);
                if (s<0) {
                    use('head','eye');
                    const rad=cat?16:14;
                    ball(px,ey,pz-8,rad,rad*.96,rad,(a,b,c)=>{
                        const r=sqrt((a-.11)**2+(b+.06)**2);
                        return tint(mix(0x676767,0xb1beb1,smooth(.77,.46,r)),(.39+.47*c)*range(.57,1.21)*(1-.39*bell(r/.22)));
                    },28,16);
                    use('head','shine');
                    ball(px+4,ey+4,pz-9+rad,1.9,2,1.4,0xffffff,8,5);
                } else {
                    use('head','eye');
                    ball(px-2,ey-2,pz-5,7,6,4,0x681400);
                    use('head','coal');
                    ball(px-2,ey-2,pz,1.65,2.15,1.45,0xffba42);
                    use('head','shine');
                    ball(px-1.6,ey-1,pz+1.6,.9,1,.5,0xffdd94,7,4);
                }
                use('head',skin);
                for (const top of [-1,1]) {
                    const path=[];
                    for(let i=0;i<=10;i++) {
                        const a=i*PI/10, x=ex+ew*1.27*cos(a), y=ey+top*eh*1.29*sin(a)+(x-ex)*tilt;
                        path.push([s*x,y,front(x,y)+relief(x,y)-1,range(2,4)+sin(a)*(top>0?3:1)]);
                    }
                    tube(path,(t,a,b,x,y,z)=>hide(x,y,z,.52,.1+.53*bell((t-.6)/.23)),8,19);
                }
            }
        }

        if (!dead) {
            use('head',skin,'muzzle');
            const nz=arch+3, ny=cat?26:31;
            tube([[0,28,54,40,31],[0,26,85,34,27],[0,ny-10,arch-16,27,19],[0,ny-8,arch,13,11]],
                (t,u,v,x,y,z)=>tint(mix(base,light,cat?.66:.9),.57+.7*grit(x,y,z)),24,12);
            for(const s of sides) {
                const w=cat?22:26, len=cat?22:39;
                ball(s*16,14,arch-len+2,w,cat?17:20,len,(a,b,c)=>tint(mix(light,base,.18+.32*abs(a)),(.75+.22*b)*range(.71,1.28)),22,14);
                use('head','hide');
                for(let i=0;i<(cat?9:3);i++) {
                    const x=23+(i%3)*5, y=8+Math.floor(i/3)*4+range(-1,1);
                    const z=arch-len+2+len*sqrt(1-((x-16)/w)**2-((y-14)/17)**2);
                    ball(s*x,y,z,1.35,1.05,1.12,0x493528,6,4);
                    const l=cat?range(72,104):range(12,24), h=(i-3.5)*(cat?4.8:2);
                    tube([[s*x,y,z,.77],[s*(x+l*.25),y+h*.4+3,z+9,.67],[s*(x+l*.67),y+h*.8+2,z+13,.48],
                        [s*(x+l),y+h-9,z+10,.08]],cat?0xe0daca:0x987458,4,7);
                }
                tube([[0,ny,arch+2,1],[0,10,arch+1,1.1],[s*9,0,arch-3,1.3],[s*22,-3,arch-9,1.4],
                    [s*31,-4,arch-23,1.2],[s*28,2,68,.4]],0x251b17,7,14);
                use('head',skin,'muzzle');
            }
            use('head','eye');
            const nw=cat?12:21, nh=cat?7:12.8;
            stack([[-1,0,0,2],[-.65,.55,-4,6],[0,1,-8,9],[.65,.94,-7,8],[1,.56,-4,5],[1.02,0,0,0]],28,13,(x,y,z)=>{
                vertex(x*nw,ny+y*nh,nz+z,tint(cat?0xb5655f:0x211919,range(.64,1.13)*(1+.48*y)));
            });
            for(const s of sides) {
                use('head','hole');
                ball(s*nw*.53,ny,nz+7.1,nw*.24,nh*.27,2,0x090506,12,6,s*1.3);
            }
            use('jaw',skin);
            const end=arch-42;
            tube([[0,-5,-12,34,13],[0,-7,end*.55,32,13],[0,-8,end-11,26,13],[0,-7,end,13,8],[0,-6,end+2,0,0]],
                (t,a,b)=>tint(light,.34+.47*t-.22*abs(a)),20,13);
            use('jaw','mucosa');
            ball(0,-.5,end*.49,29,7,end*.56,0x321920,16,7);
        } else {
            const ash=0x35171b;
            const gum=(t,a,b,x,y,z)=>tint(mix(ash,0x746058,grit(x,y,z)**2),range(.39,1.06));
            // Forked sutures and capillaries follow the brow and temple.
            use('head','hide');
            function fissure(x,y,dx,dy,steps,width,c,branch) {
                const path=[];
                for(let i=0;i<=steps;i++) {
                    const r=width*(1-i/(steps+1))**.73;
                    path.push([x,y,front(x,y)+relief(x,y)+1,r]);
                    if(branch && i===3) fissure(x,y,dy*.58,-dx*.62,5,width*.57,c,false);
                    x+=dx+range(-2.3,2.3);
                    y+=dy+range(-1.8,1.8);
                }
                tube(path,c,4,steps*2);
            }
            for(const s of sides) {
                if(s>0) fissure(21,76,-2,3.4,10,1.7,0x251a1c,true);
                else fissure(-16,72,-2,2.5,6,1.25,0x341b21,true);
                fissure(s*57,44,s*2.5,-3.6,7,1.25,0x3d1b23,true);
                fissure(s*27,43,s*1.7,-3,7,1.1,0x311922,true);
                fissure(s*48,s>0?79:87,-s*2.7,2.3,6,1.33,0x45303a,true);
                for(let i=0;i<6;i++) {
                    const x=s*(54+range(-8,9)), y=range(16,30), z=front(x,y)-2;
                    tube([[x,y,z,range(2.2,4.5)],[x+s*3,y-9,z+4,2],
                        [x+s*range(1,8),y-range(16,35),z+7,.3]],gum,5,5);
                }
            }
            // Compress the skin into short folds above the stop.
            for(let j=0;j<4;j++) {
                const crease=[];
                for(let i=-4;i<=4;i++) {
                    const x=i*(2.6+j*.47), y=55+j*5+.037*x*x+range(-1.5,1.5);
                    crease.push([x,y,front(x,y)+relief(x,y)+.9,1.9-.35*abs(i)]);
                }
                tube(crease,(t,a,b,x,y,z)=>hide(x,y,z,.15,.36),6,11);
            }
            // A stripped nose with paired openings in the nasal bone.
            use('head',skin);
            tube([[0,36,58,35,31],[0,35,86,24,24],[0,29,arch-31,19,17],[0,26,arch-9,16,13],[0,25,arch,11,9]],
                (t,a,b,x,y,z)=>hide(x,y,z,.55,smooth(38,15,y+range(-6,6))),36,24,(x,y,z,c,t,a,b)=>{
                    const fold=sin(z*.54+abs(x)*.34)*bell((t-.56)/.4);
                    vertex(x+fold*a*2,y-fold*b*2,z,tint(c,.83+fold*.23));
                });
            for(const s of sides) {
                use('head','hole');
                ball(7*s,29,arch,6.5,10,5,0x070507,13,8,-s*2);
                use('head',skin);
                tube([[s,19,arch+2,2],[s*2,30,arch+3,1.5],[6*s,39,arch,2.5],[13*s,35,arch-1,2.7],[16*s,21,arch-4,2]],gum,7,10);
                for(let i=0;i<4;i++) {
                    const z=arch-12-i*(cat?6:11);
                    tube([[s*5,40+i,z-4,1],[s*17,37+i,z+1,2.4],[s*25,29,z,2.3],[s*32,17,z-6,.7]],
                        (t,a,b,x,y,z)=>hide(x,y,z,.6,.37*t),7,8);
                }
            }
            // Fluted maxilla between the nasal bridge and the tooth roots.
            for(const s of sides) {
                grid(24,14,false,(u,v)=>{
                    const x=lerp(12+u*35,5+u*29,v), y=lerp(15,39-12*u,v)+4*sin(PI*u);
                    const z=lerp(arch-5-(arch-68)*u*u,arch-10-(arch-79)*u,v);
                    const ridge=sin(34*u+v*2);
                    vertex(s*x,y,z+2*ridge+range(-.7,.7),tint(hide(s*x,y,z,.46,.8*(1-v)),.72+.25*ridge));
                },s<0);
            }
            // The palate and the fork of the mandible follow matching U-shaped arcs.
            function dental(t,lower) {
                const a=t*PI*.5, f=lower?arch-6:arch;
                const x=(cat?60:57)*sin(a)**.87*(lower?.93:1);
                const z=lerp(37,f,cos(a)**1.72);
                return [x,lower?-2+5*t*t:10+8*sin(t*PI),z-(lower?36:0)];
            }
            for(const lower of [false,true]) {
                const who=lower?'jaw':'head', up=lower?1:-1;
                for(const s of sides) {
                    const rim=[], bone=[];
                    for(let i=0;i<=12;i++) {
                        const t=i/12, [x,y,z]=dental(t,lower);
                        rim.push([s*(x-.3),y+range(-1.5,1.5),z,range(4.2,8)]);
                        bone.push([s*(x-1),y-up*7,z-5,range(5.3,9.4),range(6.1,10.3)]);
                    }
                    use(who,skin);
                    tube(bone,(t,a,b,x,y,z)=>hide(x,y,z,.51,smooth(.23,.78,grit(x,y,z)+range(-.18,.18))),12,25,
                        (x,y,z,c)=>vertex(x+range(-.68,.68),y+range(-1,1),z+range(-1,1),c));
                    use(who,'mucosa');
                    tube(rim,gum,10,28,(x,y,z,c)=>vertex(x,y+range(-1.2,1.2),z+range(-1,1),c));
                    for(let i=0;i<12;i++) {
                        const [x,y,z]=dental((i+.5)/14,lower), h=range(6,14);
                        tube([[s*x,y,z+3,range(2.7,4.4)],[s*(x+2),y-up*h*.53,z+4,3],
                            [s*(x+4),y-up*h,z-2,.6]],(t,a,b,X,Y,Z)=>hide(X,Y,Z,.48,.82-.48*t+range(-.25,.25)),6,4);
                    }
                    use(who,'enamel');
                    for(let row=0;row<2;row++) {
                        const count=row?10:14;
                        for(let i=0;i<count;i++) {
                            const t=(i+.48+range(-.13,.13))/count, [x,y,z]=dental(t,lower);
                            const fang=!row && i===(lower?2:3);
                            const width=fang?5.9:row?2.45:range(3.1,4.35);
                            const l=(fang?range(41,53):row?range(13,25):range(15,31))*(lower?.83:1)*(1-.27*t);
                            const a=s*(x-row*8*sin(t*1.57)), h=y+up*1.6, b=z-row*8*cos(t*1.57);
                            const dx=range(-5,5)+s*(fang?5:0), dz=range(-5,5);
                            tube([[a,h,b,width],[a+dx*.42,h+up*l*.34,b+3,width*.72],
                                [a+dx,h+up*l*.76,b+dz*.56,width*.31],[a+dx*.7,h+up*l,b+dz-3,.09]],
                                (v,r,q)=>tint(mix(0x503127,0xd6cda4,smooth(.1,.76,v)),range(.76,1.04)*(row?.47:.89)),6,5);
                        }
                    }
                }
                use(who,'hole');
                grid(18,15,false,(u,t)=>{
                    const [x,y,z]=dental(t,lower);
                    vertex((2*u-1)*x,y-up*(3+7*sin(u*PI)),z,0x13080b);
                },!lower);
            }
            // Cheek tissue is weighted to both pivots so the rips pull apart in a scream.
            use('web','throat');
            grid(24,12,false,(u,v)=>{
                const x=(2*u-1)*50;
                vertex(x,lerp(-6,23,v),97-41*sin(v*PI)-.007*x*x,0x070206,1-v);
            });
            use('web','tissue');
            for(const s of sides) {
                for(let i=0;i<7;i++) {
                    const t=.43+.082*i, [x,y,z]=dental(t,false), [a,b,c]=dental(t,true);
                    const width=range(.93,2.15), lean=range(-5,5);
                    grid(6,12,true,(u,v)=>{
                        const r=width*(.37+2.87*abs(2*v-1)**3)*range(.79,1.2);
                        vertex(s*(lerp(a,x,v)+5+sin(v*PI)*lean)+r*sin(u*tau),lerp(b+2,y+6,v),
                            lerp(c+36,z,v)+cos(u*tau)*r,gum(0,0,0,x,y,v*90),1-v);
                    });
                }
            }
            use('jaw','mucosa');
            const end=arch-40;
            tube([[0,-4,0,7,1],[1,-1,32,12,5],[-5,4,end*.7,12,7],[0,9,end,13,5],
                [14,8,end+23,12,5],[29,-4,end+39,11,5],[31,-25,end+50,9,4],[22,-42,end+58,6,3],[11,-48,end+62,0,0]],
                (t,a,b,x,y,z)=>tint(mix(0x2a111c,0x895057,grit(x,y,z)*.88),(.045+smooth(.09,.75,t)*1.08)*(.27+.73*smooth(.02,.21,abs(a)))),20,41,
                (x,y,z,c,t,a,b)=>vertex(x,y+1.5*bell(a/.29)*b,z,tint(c,range(.64,1.1))));
            for(let i=0;i<6;i++) {
                const [x,y,z]=dental(.12+.13*i,true), l=range(29,91);
                anchors.push([x*(i%2?1:-1),y-11,z]);
                use('drop'+i,'spit');
                tube([[0,0,0,2.45],[0,-6,0,1.1],[0,-l*.48,0,.66],[0,-l+7,0,1],[0,-l,0,2.55],[0,-l-3,0,.05]],0xd4cfb5,7,14);
            }
        }

        // Lay short locks along the surface. Give each lock the normal of its roots.
        for(const b of Object.values(batches)) {
            const geo=new THREE.BufferGeometry();
            const count=!b.hair.length?0:dead?1850:b.part==='head'?14900:b.part==='body'?14600:1600;
            let used=b.p.length;
            const p=new Float32Array(used+count*9), c=new Float32Array(p.length);
            p.set(b.p); c.set(b.c);
            const attr=(name,data,n=3)=>geo.setAttribute(name,new THREE.Float32BufferAttribute(data,n));
            geo.setAttribute('position',new THREE.BufferAttribute(p.subarray(0,used),3));
            geo.setIndex(b.f);
            geo.computeVertexNormals();
            if(count) {
                const normals=new Float32Array(p.length);
                normals.set(geo.attributes.normal.array);
                const layers=new Array(used/3);
                for(const layer of b.hair) layers.fill(layer[2],layer[0],layer[1]);
                const N=new V(), D=new V(), W=new V();
                const end=b.hair[b.hair.length-1][1];
                for(let j=0;j<count;j++) {
                    const i=Math.floor(random()*end);
                    const type=layers[i];
                    if(!type) continue;
                    const k=i*3, x=p[k], y=p[k+1], z=p[k+2], s=x<0?-1:1;
                    N.fromArray(normals,k);
                    if(!N.lengthSq() || y<5 && b.part==='body') continue;
                    if(type==='face' && z>36 && orbit(x,y)<1.36) continue;
                    if(type==='ear' && cat && z>14 && random()<.66) continue;
                    if(dead && (blot(x,y,z)<.49 || type==='face' && z>50)) continue;
                    let l=range(6,17), w=range(.48,1.64);
                    if(type==='face') {
                        D.set(.81*s,y>ey?.69:-.93,-.66);
                        if(z>50) l*=.55;
                        if(y<43 && abs(x)>58) { l*=1.7; D.x*=1.4; }
                    } else if(type==='ear') D.set(s*.34,cat?1:-1,-.28);
                    else if(type==='muzzle'||type==='brow') { D.set(s,-.5,-.5); l*=.5; w*=.68; }
                    else if(type==='tail') D.set(cat?-1:-.55,-.42,.8);
                    else { D.set(.25*s,-1,-.47); if(y<140) l*=.7; }
                    D.x+=range(-.29,.29); D.z+=range(-.28,.28);
                    D.addScaledVector(N,-N.dot(D)).normalize().addScaledVector(N,range(.16,.53));
                    W.crossVectors(N,D).normalize().multiplyScalar(w);
                    const clump=grit(x+D.x*4,y+D.y*4,z+D.z*4);
                    const r=used/3, shade=range(.51,1.38)*(.58+clump*.85);
                    for(let q=0;q<3;q++) {
                        const a=q===2?l:0, d=q===2?0:q===1?1:-1, lift=q===2?0:-.29;
                        p[used]=x+a*D.x+d*W.x+lift*N.x;
                        p[used+1]=y+a*D.y+d*W.y+lift*N.y;
                        p[used+2]=z+a*D.z+d*W.z+lift*N.z;
                        N.toArray(normals,used);
                        const f=shade*(q===2?1.24:.76);
                        c[used]=c[k]*f; c[used+1]=c[k+1]*f; c[used+2]=c[k+2]*f;
                        used+=3;
                    }
                    b.f.push(r,r+2,r+1);
                }
                geo.setAttribute('normal',new THREE.BufferAttribute(normals.subarray(0,used),3));
                geo.setIndex(b.f);
            }
            // Flatten the tips of the coat against the floor.
            if(b.part==='body'||b.part==='tail') {
                const floor=b.part==='tail'?-tailRoot[1]:0;
                for(let i=1;i<used;i+=3) p[i]=max(floor,p[i]);
            }
            for(let i=0;i<used;i++) p[i]*=scale;
            geo.setAttribute('position',new THREE.BufferAttribute(p.subarray(0,used),3));
            geo.setAttribute('color',new THREE.BufferAttribute(c.subarray(0,used),3));
            if(b.part==='web') {
                const ids=[], weights=[];
                for(const w of b.w) { ids.push(0,1,0,0); weights.push(1-w,w,0,0); }
                geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(ids,4));
                attr('skinWeight',weights,4);
            }
            pieces.push({part:b.part,mat:b.mat,geo});
        }
        return {pieces,anchors,neck,hinge,tailRoot,scale,face:[0,ey-10,cat?94:109]};
    }
    return function(cat,dead,coat) {
        const key=cat+'-'+dead+'-'+coat;
        const data=cache[key] || (cache[key]=bake(cat,dead,coat));
        const vec=a=>new V().fromArray(a).multiplyScalar(data.scale);
        const g=new THREE.Group(), head=new THREE.Group(), jaw=new THREE.Group(), tail=new THREE.Group();
        head.position.copy(vec(data.neck)); jaw.position.copy(vec(data.hinge)); tail.position.copy(vec(data.tailRoot));
        g.add(head,tail); head.add(jaw);
        const parents={body:g,head,jaw,tail}, strings=[];
        let rig;
        for(const {part,mat,geo} of data.pieces) {
            if(part==='web') {
                if(!rig) rig=new THREE.Skeleton([head,jaw],[new THREE.Matrix4(),new THREE.Matrix4().makeTranslation(0,-jaw.position.y,-jaw.position.z)]);
                const web=new THREE.SkinnedMesh(geo,materials[mat]);
                head.add(web);
                web.bind(rig,new THREE.Matrix4());
                web.frustumCulled=false;
            } else {
                const mesh=new THREE.Mesh(geo,materials[mat]);
                if(mat==='spit') {
                    mesh.position.copy(vec(data.anchors[strings.length]));
                    mesh.rotation.x=-.46;
                    jaw.add(mesh); strings.push(mesh);
                } else {
                    mesh.castShadow=mat==='coat'||mat==='hide'||mat==='enamel';
                    parents[part].add(mesh);
                }
            }
        }
        return {g,head,jaw,tail,strings,face:vec(data.face)};
    };
})();
function petMesh(kind, dead, coat) {
    return PET(kind==='cat',!!dead,((coat%4)+4)%4);
}
// ---------- The quiet room: walls that swallow every sound, until all that is left is you ----------
// It is on one floor or another, never twice in a game. The world outside stands still while you are in it
const HUSH = { size: 7, high: 4.4, away: 420, locked: 120, comes: 100 };
let hushed = null, quietDone = false;
function quietSign(room, paint, w, h) { return new THREE.MeshStandardMaterial({ map: room.own(canvasTexture(w, h, paint)), roughness: 0.7 }); }
function layQuiet(w, start) {
    const f = w.takeFace(farFrom(start, 9)); if (!f) return;
    const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), g = w.onFace(f, 0.05);
    w.piece(g, B(1.5, 2.45, 0.1), MAT.dark, 0, 1.22, 0); w.piece(g, B(1.16, 2.2, 0.1), MAT.steel, 0, 1.1, 0.05); w.piece(g, B(0.05, 0.5, 0.07), MAT.dark, 0.44, 1.1, 0.13);
    w.piece(g, new THREE.PlaneGeometry(0.8, 0.3), quietSign(w, (c, W, H) => { c.fillStyle = '#c9c2ae'; c.fillRect(0, 0, W, H); c.fillStyle = '#1a1512'; c.textAlign = 'center'; c.font = 'bold 74px Arial, sans-serif'; c.fillText('QUIET ROOM', W / 2, 92, W - 40); c.font = '34px Arial, sans-serif'; c.fillText('NO SOUND LEAVES. NO SOUND ENTERS', W / 2, 150, W - 40); grime(c, W, H, 2500); }, 512, 192), 0, 1.72, 0.106);
    const cx = f.x + HUSH.away, cz = f.z + HUSH.away, S = HUSH.size / 2, H = HUSH.high, foam = MAT.foam = MAT.foam || new THREE.MeshStandardMaterial({ color: 0x3b3d42, roughness: 1 });
    // Foam wedges, a quarter turn from one to the next, on the walls and overhead
    const wedge = (turn, place) => { const p = new THREE.ConeGeometry(0.35, 0.42, 4, 1, true).rotateY(Math.PI / 4).scale(1, 1, 0.42); const all = [-0.165, 0.165].map(o => p.clone().translate(0, 0.21, o)); for (const q of all) { if (turn) q.rotateY(Math.PI / 2); w.merge(place(q), foam); } };
    for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) wedge((i + j) % 2, q => q.rotateX(Math.PI).translate(cx - S + 0.25 + i * 0.5, H, cz - S + 0.25 + j * 0.5));
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const turn = Math.atan2(nx, nz);
        for (let i = 0; i < 14; i++) for (let j = 0; j < 9; j++) { const u = -S + 0.25 + i * 0.5; if (nz === 1 && Math.abs(u) < 0.8 && j < 5) continue; wedge((i + j) % 2, q => q.rotateX(Math.PI / 2).translate(u, 0.25 + j * 0.5, -S).rotateY(turn).translate(cx, 0, cz)); }
        w.merge(new THREE.PlaneGeometry(HUSH.size, H).translate(0, H / 2, -S).rotateY(turn).translate(cx, 0, cz), foam);
        const a = S + 0.5, x = cx - nx * a, z = cz - nz * a, hx = nx ? 0.95 : a + 1, hz = nz ? 0.95 : a + 1; w.colliders.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, top: 2, tall: true });
    }
    w.merge(new THREE.PlaneGeometry(HUSH.size, HUSH.size).rotateX(-Math.PI / 2).translate(cx, 0, cz), foam); w.merge(new THREE.PlaneGeometry(HUSH.size, HUSH.size).rotateX(Math.PI / 2).translate(cx, H, cz), foam);
    // The door, from the inside. Others have waited here
    const inside = new THREE.Group(); inside.position.set(cx, 0, cz - S + 0.06); w.add(inside); w.piece(inside, B(1.5, 2.5, 0.1), MAT.dark, 0, 1.25, 0);
    w.piece(inside, new THREE.PlaneGeometry(1.2, 2.2), quietSign(w, (c, W, Hh) => {
        c.fillStyle = '#6d7068'; c.fillRect(0, 0, W, Hh); grime(c, W, Hh, 9000); c.lineCap = 'round';
        const mark = (x, y, X, Y, ink, wide) => { c.strokeStyle = ink; c.lineWidth = wide; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + X) / 2 + rand(-6, 6), (y + Y) / 2 + rand(-6, 6), X, Y); c.stroke(); };
        for (let k = 0; k < 9; k++) { const x = 60 + k % 3 * 140 + rand(-9, 9), y = 60 + Math.floor(k / 3) * 74; for (let i = 0; i < 4; i++) mark(x + i * 17, y, x + i * 17 + rand(-4, 4), y + 48, '#d8d4c4', 3); mark(x - 12, y + 42, x + 66, y + 6, '#d8d4c4', 3); }
        c.save(); c.translate(W / 2, 400); c.rotate(-0.05); c.fillStyle = '#3d0503'; c.textAlign = 'center'; c.font = 'bold 82px "Comic Sans MS", cursive'; c.fillText('IT LIKS THE', 0, 0, W - 60); c.fillText('QUITE', 0, 84, W - 60); c.fillText('DONT LOOK UP', 0, 178, W - 50); c.restore();
        for (let k = 0; k < 5; k++) for (let i = 0; i < 4; i++) { const x = 90 + k * 75 + i * 13; mark(x, 660 + rand(0, 30), x + rand(-30, 30), 830 + rand(0, 90), k % 2 ? '#4a0806' : '#c8c4b4', rand(2, 5)); } // nails
    }, 512, 940), 0, 1.1, 0.056);
    const seat = [cx + 0.6, cz + 0.5]; for (const [x, y, z, a, b, c] of [[0, 0.46, 0, 0.44, 0.04, 0.44], [0, 0.75, 0.21, 0.44, 0.5, 0.03], [-0.19, 0.23, -0.19, 0.04, 0.46, 0.04], [0.19, 0.23, -0.19, 0.04, 0.46, 0.04], [-0.19, 0.23, 0.19, 0.04, 0.46, 0.04], [0.19, 0.23, 0.19, 0.04, 0.46, 0.04]]) w.merge(B(a, b, c).translate(seat[0] + x, y, seat[1] + z), MAT.dark);
    w.colliders.push({ minX: seat[0] - 0.24, maxX: seat[0] + 0.24, minZ: seat[1] - 0.24, maxZ: seat[1] + 0.24, top: 0.9, low: true });
    const out = { x: f.x + f.nx * 0.8, z: f.z + f.nz * 0.8, yaw: Math.atan2(-f.nx, -f.nz) }, busy = () => hunters.some(h => h.state === 'chase') || phantom?.mode || grudge?.mode || P.question || strayBusy();
    w.quiet = { cx, cz, out };
    w.usables.push({ x: out.x, z: out.z, hold: 0, text: () => quietDone || escape ? null : standing().length < team.length ? 'NOT WITHOUT THE OTHER ONE' : busy() ? 'NOT NOW. SOMETHING IS WITH YOU' : 'ENTER THE QUIET ROOM', use: () => { if (!quietDone && !escape && !busy() && standing().length === team.length) enterQuiet(); } });
}
function enterQuiet() {
    const q = world.quiet, body = new Creature('grudge'); body.group.visible = false; world.add(body.group);
    hushed = { ...q, t: 0, body, mode: 'wait', at: 0, breath: 4, drip: 0, door: false, spot: null };
    hushed.use = { x: q.cx, z: q.cz - HUSH.size / 2 + 0.75, hold: 0, text: () => hushed?.door ? 'OPEN THE DOOR' : 'LOCKED', use: () => { if (!hushed.door) { audio.play('slamHit', { vol: 0.18, rate: 1.5, wet: 0 }); return; } if (hushed.mode === 'wait' && hushed.spot) { springQuiet(); return; } leaveQuiet(); } }; // it does not let you go without a goodbye
    world.usables.push(hushed.use);
    const me = P; team.forEach((p, i) => { usePlayer(p); P.keep = { battery: Math.max(35, P.battery), sanity: P.sanity }; P.battery = P.keep.battery; closeNote(); pos.set(q.cx + (team.length > 1 ? (i - 0.5) * 1.3 : 0), EYE, q.cz - 1.6); P.yaw = Math.PI; P.pitch = 0; P.glow = null; P.holdTarget = null; fx.fade = 1; fx.glitch = 0; ui['danger-vignette'].style.opacity = 0; wipeClaws(); }); usePlayer(me);
    audio.play('slamDoor', { vol: 0.9, wet: 0 }); audio.still(true);
}
function leaveQuiet() {
    const q = hushed; world.usables = world.usables.filter(u => u !== q.use); q.body.group.visible = false; hushed = null; quietDone = true;
    const me = P; team.forEach((p, i) => { usePlayer(p); pos.set(q.out.x + (team.length > 1 ? (i - 0.5) * 0.5 : 0), EYE, q.out.z); world.push(pos, RADIUS); P.yaw = q.out.yaw; P.pitch = 0; P.glow = null; P.battery = 100; P.holdTarget = null; P.hint = null; fx.fade = 1; ui['hud-hint'].classList.remove('on'); }); usePlayer(me);
    audio.still(false); audio.play('slamDoor', { vol: 0.7 }); addCoins(5); showToast('YOU STAYED. +5 COINS, AND A FULL BATTERY', 3200);
}
function dropQuiet() { if (!hushed) return; hushed = null; audio.still(false); } // the game was left from in there
function quietAngle(s) { const d = camera.getWorldDirection(new THREE.Vector3()), v = new THREE.Vector3(s.x - pos.x, HUSH.high - 0.7 - pos.y, s.z - pos.z).normalize(); return d.dot(v); }
function springQuiet() { const q = hushed; q.mode = 'seen'; q.at = 0; q.who = P; q.body.twitch = [0.9, 1.1, 0.5]; audio.play('bones', { vol: 1, rate: 0.75, wet: 0 }); }
function updateQuiet(dt) {
    const q = hushed, g = q.body.group; q.t += dt; q.at += dt;
    const used = smooth(3, 30, q.t), left = Math.max(0, HUSH.locked - q.t), up = standing();
    if (!q.door && q.t >= HUSH.locked && (q.mode === 'wait' || q.mode === 'after' && q.at > 2.5)) { q.door = true; audio.play('locker', { vol: 0.35, wet: 0 }); }
    if (q.mode === 'wait') {
        // It is simply there, once nobody is looking. Nothing tells you
        if (!q.spot && q.t > HUSH.comes) { const s = { x: q.cx + rand(-2, 2), z: q.cz + rand(-2, 2) }; if (up.every(p => { usePlayer(p); return quietAngle(s) < 0.35 && dist2(s, pos) > 0.9; })) { q.spot = s; g.position.set(s.x, HUSH.high - 0.36, s.z); g.rotation.set(0, rand(0, 6), Math.PI); g.visible = true; q.body.arch = 1; q.body.jaw = 0.1; } }
        if (q.spot) {
            q.body.arch = 1; q.body.animate(dt * 0.35, 0, { jaw: 0.35 });
            for (const p of up) { usePlayer(p); if (P.light && P.battery > 0 && P.flashFail <= 0 && quietAngle(q.spot) > 0.945) { springQuiet(); break; } }
            if (q.mode === 'wait' && q.t > HUSH.locked + 4 && (q.drip -= dt) < 0) { q.drip = rand(3, 5); audio.play('drip', { out: audio.ctx && audio.panner(q.spot.x, 3.8, q.spot.z), vol: 1.5, wet: 0 }); }
        }
    } else {
        usePlayer(q.who); const s = q.spot, f = forward();
        if (q.mode === 'seen') {
            q.body.arch = 1; q.body.animate(dt, 0, { jaw: 1 }); P.glow = { x: s.x, y: 2.6, z: s.z, color: 0xcfdcff, range: 4, power: 0.8 };
            if (q.at > 0.55) { q.mode = 'fall'; q.at = 0; audio.play('scream_grudge', { vol: 1.15, wet: 0 }); audio.sting(); P.bpm = 176; if (!calm) fx.white = 0.6; }
        } else if (q.mode === 'fall') {
            const t = Math.min(1, q.at / 0.26); q.body.arch = 1 - t; q.body.animate(dt, 0, { reach: 1, jaw: 1.3 });
            g.rotation.set(0, Math.atan2(pos.x - s.x, pos.z - s.z), Math.PI * (1 - t)); g.position.set(lerp(s.x, pos.x + f.x * 0.6, t), lerp(HUSH.high - 0.36, 0, t), lerp(s.z, pos.z + f.z * 0.6, t)); P.shake = calm ? 0.2 : 0.8;
            if (t === 1) { q.mode = 'face'; q.at = 0; audio.play('slamHit', { vol: 1, wet: 0 }); }
        } else if (q.mode === 'face') {
            q.body.arch = 0; q.body.animate(dt, 0, { reach: 1, jaw: 1.35 }); g.rotation.z = 0; faceCamera(q.body, 0.46 - Math.min(0.2, q.at * 0.22) + (calm ? 0 : rand(-0.008, 0.008))); P.shake = calm ? 0.15 : 0.7; fx.red = 0.35;
            if (q.at > 1.05) { q.mode = 'after'; q.at = 0; g.visible = false; P.glow = null; P.flashFail = 2.4; P.keep.sanity = Math.max(5, P.keep.sanity - 10); audio.deafen(3); }
        }
    }
    for (const p of up) { // the body, which has been this loud all along
        usePlayer(p); const shocked = q.mode !== 'wait', want = q.mode === 'after' ? 150 - Math.min(70, q.at * 5) : shocked ? 178 : 74 - used * 14 + (P.running ? 30 : P.moving ? 8 : 0);
        P.battery = P.keep.battery; P.sanity = P.keep.sanity; P.bpm += (want - P.bpm) * Math.min(1, dt * (want > P.bpm ? 1.2 : 0.3)); P.heart -= dt; P.beat += dt;
        const first = p === up[0];
        if (P.heart <= 0) { P.heart = 60 / P.bpm; P.beat = 0; if (first) { audio.play('heart', { vol: 0.25 + used * 0.85 + (shocked ? 0.35 : 0), rate: rand(0.95, 1), wet: 0 }); audio.play('blood', { vol: 0.08 + used * 0.42, rate: clamp(P.bpm / 66, 0.9, 1.7), delay: 0.12, wet: 0 }); } }
        if (first && (q.breath -= dt) < 0 && q.mode !== 'seen' && q.mode !== 'fall' && q.mode !== 'face') { const fast = q.mode === 'after' && q.at < 16 || P.running || P.tired; audio.play('pant', { vol: fast ? 0.5 : 0.1 + used * 0.24, rate: fast ? rand(1.05, 1.2) : rand(0.62, 0.7), wet: 0 }); q.breath = fast ? 0.98 : rand(3.1, 3.7); }
        drawHeart(); fx.fade = Math.max(0, fx.fade - dt * 1.2); fx.white = Math.max(0, fx.white - dt * 3); fx.red = Math.max(0, fx.red - dt); fx.glitch = Math.max(0, fx.glitch - dt * 1.6); fx.warp = 0;
        updateHud(); ui['hud-obj'].textContent = q.door ? 'OPEN' : 'LOCKED IN'; ui['hud-threat-text'].textContent = 'SILENCE'; ui['hud-threat'].className = 'hud-threat'; ui['hud-extra'].textContent = q.door ? '' : `DOOR ${fmt(left)}`;
        const say = q.door && q.mode === 'wait' && q.t > HUSH.locked + 14 ? 'THE DOOR IS OPEN. SOMETHING IS DRIPPING' : q.door ? 'THE DOOR IS OPEN' : shocked ? '' : q.t < 9 ? 'THE DOOR OPENS BY ITSELF IN 2 MINUTES' : q.t > 16 && q.t < 24 ? 'LISTEN. THAT IS YOUR OWN BLOOD' : q.t > 60 && q.t < 67 ? 'NOTHING IS IN HERE WITH YOU' : '', box = ui['hud-hint'];
        if (say && box.textContent !== say) box.textContent = say; box.classList.toggle('on', Boolean(say));
    }
    if (audio.ctx && up.length) { usePlayer(up[0]); audio.listen(pos.x, pos.y, pos.z, P.yaw); }
}
// ---------- The roof: four buildings, three catwalks, a storm, and a very long way down ----------
const ROOFS = [[16, -52, 'gravel', -1], [-62, -118, 'tar', 1], [-128, -176, 'pad', 0], [-186, -234, 'tar', -1]]; // from z, to z, what it is covered with, and the side that is wide
const SKY = {};
function skyMats() {
    if (SKY.tar) return SKY;
    const paper = (size, tile, paint, extra = {}) => { const m = new THREE.MeshStandardMaterial({ map: canvasTexture(size, size, paint), roughness: 0.9, ...extra }); m.userData.tile = tile; return m; };
    const lit = canvasTexture(256, 256, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (Math.random() < 0.09) { g.fillStyle = pick(['#8a4a1c', '#7a1c12', '#5a5a48']); g.fillRect(i * 32 + 8, j * 32 + 7, 16, 19); } });
    return Object.assign(SKY, {
        gravel: paper(512, 4, (g, w) => { g.fillStyle = '#4b4a48'; g.fillRect(0, 0, w, w); for (let i = 0; i < 9000; i++) { g.fillStyle = pick(['#2c2b2a', '#6d6a66', '#57544f', '#3a3836']); g.beginPath(); g.arc(rand(0, w), rand(0, w), rand(1, 3.6), 0, 7); g.fill(); } }),
        tar: paper(512, 5, (g, w) => { g.fillStyle = '#2c2c30'; g.fillRect(0, 0, w, w); grime(g, w, w, 16000); g.strokeStyle = '#141416'; g.lineWidth = 9; for (const p of [0, w / 2]) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, w); g.stroke(); } for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(12,12,14,${rand(0.4, 0.9)})`; g.fillRect(rand(0, w), rand(0, w), rand(30, 130), rand(30, 130)); } }, { roughness: 0.42 }),
        brick: paper(256, 1.6, (g, w) => { g.fillStyle = '#2b1f1b'; g.fillRect(0, 0, w, w); for (let r = 0; r < 16; r++) for (let c = -1; c < 6; c++) { g.fillStyle = pick(['#5b3a30', '#4d3029', '#65443a', '#432a25']); g.fillRect(c * 51 + (r % 2) * 25 + 2, r * 16 + 2, 47, 12); } grime(g, w, w, 4000); stains(g, w, 5, 'rgba(10,8,8,0.6)'); }),
        city: Object.assign(new THREE.MeshStandardMaterial({ map: canvasTexture(256, 256, (g, w) => { g.fillStyle = '#1b181a'; g.fillRect(0, 0, w, w); g.fillStyle = '#0a090b'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) g.fillRect(i * 32 + 8, j * 32 + 7, 16, 19); }), emissive: 0xffffff, emissiveMap: lit, roughness: 0.95 }), { userData: { tile: 16 } }),
        mesh: Object.assign(new THREE.MeshStandardMaterial({ map: canvasTexture(128, 128, g => { g.clearRect(0, 0, 128, 128); g.strokeStyle = '#4a4744'; g.lineWidth = 7; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 128); g.moveTo(0, i * 32); g.lineTo(128, i * 32); g.stroke(); } }), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }), { userData: { tile: 0.35 } }), // you can see the street through it
        pad: new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, roughness: 0.6, map: canvasTexture(512, 512, (g, w) => {
            g.strokeStyle = 'rgba(205,190,150,0.9)'; g.lineWidth = 22; g.beginPath(); g.arc(256, 256, 236, 0, 7); g.stroke(); g.fillStyle = 'rgba(170,24,18,0.9)'; g.fillRect(150, 120, 52, 272); g.fillRect(310, 120, 52, 272); g.fillRect(150, 230, 212, 52);
            g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${rand(0.1, 0.8)})`; g.beginPath(); g.arc(rand(0, w), rand(0, w), rand(1, 9), 0, 7); g.fill(); }
        }) }),
        beacon: new THREE.MeshBasicMaterial({ color: 0xff2214 }), rain: new THREE.LineBasicMaterial({ color: 0x9aa3b8, transparent: true, opacity: 0.3 })
    });
}
function buildRooftop(w) {
    skyMats(); rawMats();
    const half = 4.5, cz = -RUN_LENGTH / 2 + 6, S = SKY;
    // The sky goes where you go, or you would run out of it
    const before = w.group.children.length; w.sky();
    w.follows = new THREE.Group(); w.group.children.slice(before).forEach(m => w.follows.add(m)); w.add(w.follows); w.dome = w.follows.children[0];

    const beacon = (x, y, z, lamp) => { w.merge(new THREE.SphereGeometry(0.09, 10, 8).translate(x, y, z), S.beacon); if (lamp) w.lamp(x, y, z, 0xff3a24, 1.15, 12, 'steady', [0.02, 0.02, 0.02]); };
    const mast = (x, z, h) => { const q = 0.35; for (const [a, b] of [[-q, -q], [q, -q], [0, q]]) w.pipe(x + a, 0, z + b, x, h, z, 0.03, MAT.rustMetal); for (let y = 1; y < h - 1; y += 1.1) { const k = q * (1 - y / h); w.pipe(x - k, y, z - k, x + k, y + 0.5, z - k, 0.014, MAT.rustMetal); w.pipe(x + k, y, z - k, x, y + 0.5, z + k, 0.014, MAT.rustMetal); } w.pipe(x, h, z, x, h + 1.6, z, 0.015, MAT.steel); beacon(x, h + 1.6, z); };
    const tank = (x, z, r) => { const p = prop(w, x, z, rand(0, 6)); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; p.rod([Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8], [Math.cos(a) * r * 0.75, 2.2, Math.sin(a) * r * 0.75], 0.06, MAT.rustMetal); p.rod([Math.cos(a) * r * 0.8, 0.2, Math.sin(a) * r * 0.8], [Math.cos(a + 1.57) * r * 0.75, 2.1, Math.sin(a + 1.57) * r * 0.75], 0.025, MAT.rustMetal); } p.geo(new THREE.CylinderGeometry(r, r * 1.03, 2.6, 22).translate(0, 3.5, 0), MAT.crate); for (const y of [2.4, 3.2, 4, 4.7]) p.geo(new THREE.TorusGeometry(r * 1.03, 0.025, 5, 28).rotateX(Math.PI / 2).translate(0, y, 0), MAT.rustMetal); p.geo(new THREE.ConeGeometry(r * 1.15, 1, 22).translate(0, 5.3, 0), MAT.rustMetal); };
    const dish = (x, z) => { const p = prop(w, x, z, rand(0, 6)); p.rod([0, 0, 0], [0, 1.3, 0], 0.05); p.geo(new THREE.SphereGeometry(0.8, 20, 8, 0, 6.3, 0, 0.9).rotateX(-1).translate(0, 1.2, 0.3), RAW.enamel); };
    const unit = (x, z, uw, ud, h) => { // an air conditioner. The fan stopped a long time ago
        w.box(x, h / 2 + 0.1, z, uw, h, ud, RAW.enamel, { solid: false }); w.box(x, 0.06, z, uw + 0.1, 0.12, ud + 0.1, MAT.dark, { solid: false });
        for (let y = 0.35; y < h - 0.1; y += 0.13) for (const s of [-1, 1]) w.box(x, y, z + s * (ud / 2 + 0.01), uw * 0.84, 0.05, 0.03, MAT.dark, { solid: false });
        w.merge(new THREE.CylinderGeometry(Math.min(uw, ud) * 0.38, Math.min(uw, ud) * 0.38, 0.12, 20).translate(x, h + 0.15, z), MAT.dark);
    };

    ROOFS.forEach(([z0, z1, cover, wide], n) => {
        const L = z0 - z1, mid = (z0 + z1) / 2, left = wide < 0 ? 12 : half + 0.6, right = wide > 0 ? 12 : half + 0.6, W = left + right, x = (right - left) / 2;
        w.box(x, -0.1, mid, W, 0.2, L, S[cover === 'pad' ? 'tar' : cover], { solid: false });
        w.box(x, -24.2, mid, W - 0.1, 48, L - 0.1, S.city, { solid: false });
        for (const s of [-1, 1]) { // the parapet you could step over
            w.box(s * (half + 0.15), 0.5, mid, 0.3, 1, L, S.brick); w.box(s * (half + 0.15), 1.03, mid, 0.42, 0.08, L, MAT.concrete, { solid: false });
            if ((s < 0 ? left : right) > 6) { // machines, masts and tanks on the wide side
                for (let z = z0 - 6; z > z1 + 5; z -= rand(8, 12)) { const X = s * rand(7, 9.6); pick([() => tank(X, z, 1.5), () => mast(X, z, rand(7, 12)), () => { unit(X, z, 2.4, 1.8, 1.7); unit(X, z - 2.4, 2.4, 1.8, 1.7); }, () => dish(X, z)])(); }
                w.pipe(s * 5.6, 0.3, z0 - 1, s * 5.6, 0.3, z1 + 1, 0.16, MAT.filth); w.pipe(s * 6, 0.24, z0 - 1, s * 6, 0.24, z1 + 1, 0.09, MAT.filth);
            }
        }
        if (n < 3) { // a catwalk to the next roof
            const a = z1, b = ROOFS[n + 1][0], c = (a + b) / 2, len = a - b;
            const g = new THREE.PlaneGeometry(4.2, len + 0.6).rotateX(-Math.PI / 2).translate(0, -0.02, c), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 12, uv.getY(i) * 30); w.merge(g, S.mesh);
            for (const s of [-1, 1]) {
                w.box(s * 2.1, -0.16, c, 0.14, 0.3, len + 0.8, MAT.rustMetal, { solid: false });
                for (const y of [0.55, 1.05]) w.pipe(s * 2.1, y, a, s * 2.1, y, b, 0.03, MAT.rustMetal);
                for (let z = a; z >= b; z -= 2) w.pipe(s * 2.1, 0, z, s * 2.1, 1.05, z, 0.03, MAT.rustMetal);
                w.colliders.push({ minX: s < 0 ? -9 : 2.05, maxX: s < 0 ? -2.05 : 9, minZ: b, maxZ: a, tall: false });
                for (const z of [a + 0.15, b - 0.15]) { w.box(s * (half + 2.1) / 2, 0.5, z, half - 2.1, 1, 0.3, S.brick); w.box(s * (half + 2.1) / 2, 1.03, z, half - 2.1, 0.08, 0.42, MAT.concrete, { solid: false }); }
            }
            for (let i = 0; i < 5; i++) w.box(0, -0.2, a - (i + 0.5) * len / 5, 4.2, 0.08, 0.08, MAT.rustMetal, { solid: false });
            beacon(-2.1, 1.2, a, true); beacon(2.1, 1.2, b, false);
        }
    });
    // The way up is behind you, the way out is at the other end
    for (const [z, d] of [[17, 1], [-RUN_LENGTH - 1.5, -1]]) { w.box(0, 1.7, z, half * 2 + 0.6, 3.4, 3, S.brick); w.box(0, 3.45, z, half * 2 + 1, 0.12, 3.4, MAT.concrete, { solid: false }); w.box(d * 3, 2.4, z - d * 1.52, 1.4, 0.8, 0.06, MAT.dark, { solid: false }); }
    w.box(0, 1.1, 15.46, 1.3, 2.2, 0.08, MAT.steel, { solid: false }); w.lamp(0, 2.6, 15.2, 0xffd9a0, 1, 9, 'flicker', [0.3, 0.12, 0.12]);

    // What stands in your way
    let last = 0;
    const onEdge = z => ROOFS.some(([a, b]) => z < a + 3.2 && z > a - 3.2 && a < 10 || z < b + 3.2 && z > b - 3.2), over = z => !ROOFS.some(([a, b]) => z < a && z > b);
    for (let z = -14; z > -RUN_LENGTH + 14; z -= rand(8.5, 11)) {
        if (over(z) || onEdge(z) || (z < -134 && z > -147)) continue;
        const gap = pick([-2.8, 0, 2.8].filter(g => g !== last)); last = gap;
        const a = Math.max(-half, gap - 1.4), b = Math.min(half, gap + 1.4), sides = [[-half, a], [b, half]].filter(([p, q]) => q - p > 0.4), kind = Math.random();
        if (kind < 0.24) for (const [p, q] of sides) { w.box((p + q) / 2, 1.3, z, q - p, 2.6, 0.5, S.brick); w.box((p + q) / 2, 2.64, z, q - p + 0.1, 0.1, 0.7, MAT.concrete, { solid: false }); if (q - p > 3) w.scrawl({ x: (p + q) / 2, z: z + 0.25, nx: 0, nz: 1 }, pick(['DONT LOOK BAK', 'FASTR', 'JUMP THE LOW ONES', 'THE DOR IS A LYE', 'NEERLY THERE']), ['214,206,182', '190,182,158', '226,220,200']); }
        else if (kind < 0.42) for (const [p, q] of sides) { const n = Math.max(1, Math.round((q - p) / 1.9)), s = (q - p) / n; for (let i = 0; i < n; i++) unit(p + (i + 0.5) * s, z, s - 0.08, 1.5, 2); w.colliders.push({ minX: p, maxX: q, minZ: z - 0.8, maxZ: z + 0.8, tall: true, top: 2.1 }); }
        else if (kind < 0.55) for (const [p, q] of sides) { // hospital sheets, still on the line
            for (const x of [p + 0.05, q - 0.05]) w.pipe(x, 0, z, x, 2.3, z, 0.04, MAT.rustMetal); w.pipe(p, 2.25, z, q, 2.25, z, 0.008, MAT.steel);
            const g = new THREE.PlaneGeometry(q - p - 0.2, 1.8, 24, 12), v = g.attributes.position, sd = rand(0, 90); for (let i = 0; i < v.count; i++) { const low = 0.5 - v.getY(i) / 1.8; v.setZ(i, low * (0.35 * Math.sin(v.getX(i) * 3 + sd) + 0.35)); } g.computeVertexNormals(); w.merge(g.translate((p + q) / 2, 1.33, z), RAW.shroud);
            w.colliders.push({ minX: p, maxX: q, minZ: z - 0.12, maxZ: z + 0.12, tall: true, top: 2.3 });
        } else for (const x of [-3.1, 0, 3.1]) if (Math.abs(x - gap) > 1.2) { // low enough to jump
            const t = Math.random();
            if (t < 0.35) { w.box(x, 0.4, z, 2.2, 0.8, 1.5, RAW.enamel, { low: true }); for (let i = -4; i < 5; i++) w.box(x + i * 0.22, 0.82, z, 0.1, 0.04, 1.3, MAT.dark, { solid: false }); }
            else if (t < 0.7) { w.box(x, 0.3, z, 2.2, 0.6, 1.4, S.brick, { low: true }); const g = new THREE.CylinderGeometry(0.9, 0.9, 2.1, 4, 1).rotateY(Math.PI / 4).rotateZ(Math.PI / 2).scale(1, 0.4, 0.95).translate(x, 0.62, z); w.merge(g, MIRROR); } // a skylight. Nothing lit below
            else { for (const y of [0.35, 0.7]) w.pipe(x - 1.15, y, z, x + 1.15, y, z, 0.17, MAT.filth); for (const s of [-1, 1]) w.box(x + s, 0.4, z, 0.12, 0.85, 0.5, MAT.rustMetal, { solid: false }); w.colliders.push({ minX: x - 1.15, maxX: x + 1.15, minZ: z - 0.3, maxZ: z + 0.3, tall: false, low: true, top: 0.9 }); }
        }
    }
    w.merge(new THREE.PlaneGeometry(8.6, 8.6).rotateX(-Math.PI / 2).translate(0, 0.012, -140.5), S.pad); // nobody is coming for you
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; w.merge(new THREE.SphereGeometry(0.07, 8, 6).translate(Math.cos(a) * 4.2, 0.05, -140.5 + Math.sin(a) * 4.2), S.beacon); }
    for (const [i, z] of [-8, -20, -32, -44, -70, -82, -94, -106, -134, -147, -160, -170, -194, -206, -218].entries()) { const s = i % 2 ? 1 : -1; w.pipe(s * 4.6, 1, z, s * 4.6, 2.1, z, 0.03, MAT.rustMetal); if (i % 3) beacon(s * 4.6, 2.2, z, true); else w.lamp(s * 4.5, 2.2, z, 0xc6d8ff, 1.2, 13, pick(['steady', 'flicker']), [0.4, 0.16, 0.14]); }
    for (const [x, z, a] of [[-3.7, 4, 0.1], [3.6, -29, 1.4], [-3.6, -75, 0.2], [3.4, -153, 1.2], [-3.7, -200, 0.1]]) { bodyBag(w, x, z, a, 0, false); spill(w, 'blood', x, z, 1); rot(w, x, 0.35, z, 0.6, 6, 0); }

    // A dead city on both sides, and the street far below
    for (const s of [-1, 1]) for (let row = 0; row < 3; row++) for (let z = 46; z > -330;) { const bw = rand(13, 24), top = rand(-16, [9, 24, 44][row]), X = s * ([27, 52, 84][row] + rand(0, 9)); w.box(X, top - 40, z - bw / 2, rand(13, 20), 80, bw, S.city, { solid: false }); if (Math.random() < 0.3) { w.pipe(X, top, z - bw / 2, X, top + rand(4, 9), z - bw / 2, 0.12, MAT.dark); } z -= bw + rand(3, 14); }
    for (let i = 0; i < 6; i++) { const top = rand(8, 40); w.box(-60 + i * 24, top - 40, -RUN_LENGTH - 45 - rand(0, 25), 18, 80, 14, S.city, { solid: false }); }

    const N = Math.round(620 * fewer), g = new THREE.BufferGeometry(); // rain
    w.drop = Float32Array.from({ length: N * 3 }, (_, i) => i % 3 === 1 ? rand(0, 9) : rand(-9, 9));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); w.rain = w.add(new THREE.LineSegments(g, S.rain)); w.rain.frustumCulled = false;
    w.storm = { t: rand(3, 6), flash: 0 };
    w.spots = ROOFS.flatMap(([a, b]) => Array.from({ length: 5 }, (_, i) => ({ x: 0, z: Math.max(b + 2, Math.min(4, a - 3 - i * 10)) })));
    w.faces = [{ x: 0, z: -RUN_LENGTH, nx: 0, nz: 1, outer: true }];
    makeSwarms(w);
    return [half * 2 + 3, RUN_LENGTH + 22];
}
function updateRoof(dt) {
    const w = world;
    if (w.rain) {
        const a = w.rain.geometry.attributes.position.array, d = w.drop, wrap = v => ((v + 9) % 18 + 18) % 18 - 9;
        for (let i = 0; i < d.length; i += 3) {
            d[i + 1] -= dt * 15; if (d[i + 1] < 0) d[i + 1] += 9; d[i] += dt * 3.4;
            const x = pos.x + wrap(d[i] - pos.x), z = pos.z + wrap(d[i + 2] - pos.z), y = d[i + 1], j = i * 2;
            a[j] = x; a[j + 1] = y; a[j + 2] = z; a[j + 3] = x - 0.075; a[j + 4] = y + 0.34; a[j + 5] = z;
        }
        w.rain.geometry.attributes.position.needsUpdate = true;
        if (Math.random() < dt * 9) ripple(pos.x + rand(-3, 3), pos.z - rand(0, 5), 0.16, 0.02);
    }
    const s = w.storm;
    if (!s) return;
    s.flash = Math.max(0, s.flash - dt * 2.6);
    if ((s.t -= dt) < 0) { const far = rand(0.25, 1.8); s.t = rand(5, 13); s.flash = calm ? 0.25 : 1; s.again = calm ? 0 : pick([0, 0.14]); audio.play('thunder', { vol: 1.1 - far * 0.35, rate: rand(0.8, 1.1), delay: far, wet: 0.5 }); }
    if (s.again && (s.again -= dt) <= 0) { s.again = 0; s.flash = 0.8; }
    const f = s.flash * s.flash;
    ambientLight.intensity = w.def.ambient[1] + f * 1.5; w.dome.material.color.setScalar(1 + f * 2.2);
}
// ---------- Strays: frightened dogs and cats to be saved. One of them is not what it looks like ----------
// The animals themselves are made in 5-pets.js. On a floor at most one is a trap, and there is a way to tell: it never shivers
const CRY = { dog: { sad: 'whimper', glad: 'whimper', roar: 'bark', name: 'DOG' }, cat: { sad: 'meow', glad: 'purr', roar: 'yowl', name: 'CAT' } };
function layStrays(w, start, n) {
    while (SPIT.length < 3) SPIT.push(makeSpit());
    w.strays = []; w.saved = 0;
    const trap = Math.random() < (n > 2 ? 0.85 : 0.5) ? Math.floor(rand(0, n)) : -1;
    for (let i = 0; i < n; i++) {
        const apart = f => !w.strays.some(d => dist2(d, f) < 9), f = w.takeFace(f => !f.outer && dist2(f, start) > (i ? 9 : 12) && apart(f)) || w.takeFace(f => dist2(f, start) > 9 && apart(f)); if (!f) break;
        const kind = Math.random() < 0.6 ? 'dog' : 'cat', side = pick([-1, 1]), at = (out, along) => ({ x: f.x + f.nx * out + f.nz * along * side, z: f.z + f.nz * out + f.nx * along * side }), c = at(0.55, 1), spot = at(0.42, 0.12);
        w.box(c.x, 0.45, c.z, 0.9, 0.9, 0.9, MAT.crate); // a wall and a crate: a corner to be afraid in
        const g = new THREE.Group(), good = petMesh(kind, 0, Math.floor(rand(0, 4))), bad = i === trap ? petMesh(kind, 1, 0) : null; g.add(good.g);
        if (bad) { bad.g.visible = false; bad.g.scale.setScalar(kind === 'cat' ? 1.75 : 1.45); g.add(bad.g); }
        g.position.set(spot.x, 0, spot.z); g.rotation.y = Math.atan2(f.nx, f.nz) - side * 0.35; w.add(g);
        const d = { g, kind, good, bad, x: spot.x, z: spot.z, yaw: g.rotation.y, state: 'wait', t: rand(0, 9), look: 0, cry: rand(1, 5), barks: 0, out: at(1.1, 0) };
        w.strays.push(d);
        w.usables.push({ x: d.out.x, z: d.out.z, hold: 1.5, noise: 0, soft: true, text: () => d.state === 'afraid' ? 'IT IS AFRAID OF YOU NOW' : d.state === 'wait' && !escape ? `PET THE ${CRY[kind].name}` : null, use: () => { if (d.state !== 'wait') return; d.state = 'love'; d.t = 0; d.who = P; audio.play(CRY[kind].glad, { vol: 0.5, rate: kind === 'dog' ? 1.25 : 1 }); showToast('IT STOPS SHIVERING', 1500); } });
    }
    w.toSave = w.strays.filter(d => !d.bad).length;
}
const strayBusy = () => Boolean(world.strays?.some(d => d.state === 'love' || d.state === 'turn'));
function saveStray(d) {
    const me = P; usePlayer(d.who); d.state = 'friend'; d.t = 0; world.saved++; savedPets++;
    P.sanity = Math.min(100, P.sanity + 30); P.bpm = Math.max(62, P.bpm - 25); addScore(100);
    const all = world.saved === world.toSave; showToast(`YOU SAVED THE ${CRY[d.kind].name}. SANITY +30%`, 2600);
    if (all && world.toSave > 1) after(2.8, () => { showToast('ALL THE STRAYS ARE SAFE. +10 COINS', 3000); addCoins(10); });
    usePlayer(me);
}
function updateStrays(dt) { for (const d of world.strays || []) if (d.state !== 'gone') updateStray(d, dt); }
function updateStray(d, dt) {
    const far = dist2(d, pos), a = d.good, voice = CRY[d.kind]; d.t += dt; d.g.visible = d.state === 'turn' || far < 26;
    if (d.state !== 'turn' && d.g.visible) {
        const loved = d.state === 'friend' ? 1 : d.state === 'love' ? smooth(0, 0.5, d.t) : 0, shake = d.bad ? 0 : Math.sin(clock * 74) * 0.0034 * (1 - loved) * (0.55 + 0.45 * Math.sin(clock * 1.7 + d.x)), turn = Math.atan2(pos.x - d.x, pos.z - d.z) - d.yaw, cat = d.kind === 'cat';
        d.look += ((far < 5 ? 1 : 0) - d.look) * Math.min(1, dt * 3);
        a.g.position.x = shake; a.g.rotation.z = shake * 3 + loved * Math.sin(clock * (cat ? 2.2 : 9)) * (cat ? 0.03 : 0.04); a.g.scale.y = 1 + Math.sin(clock * (loved ? 4 : 9)) * 0.008;
        a.head.rotation.set((cat ? 0.3 : 0.36) - d.look * (cat ? 0.75 : 0.85) - loved * 0.1 + shake * 6, clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -0.8, 0.8) * d.look, Math.sin(clock * 0.9 + d.z) * 0.08 + loved * 0.2);
        if (d.cower || d.state === 'afraid') { a.head.rotation.x = 0.55; a.g.scale.y = 0.86; a.g.position.x = Math.sin(clock * 81) * 0.006; }
        a.jaw.rotation.x = cat ? 0 : loved * (0.16 + 0.07 * Math.sin(clock * 17)); if (a.tail) a.tail.rotation.y = loved * Math.sin(clock * (cat ? 2 : 15)) * (cat ? 0.25 : 0.5) + shake * 9;
    }
    if (gameState !== 'playing' || phase !== 'play') return;
    if (d.state === 'afraid') return;
    if (d.state === 'wait') {
        if ((d.cry -= dt) < 0) { d.cry = rand(4, 9); if (far < 17) audio.play(voice.sad, { out: audio.at(d.x, d.z, 0.3), vol: 1, rate: rand(0.95, 1.2) }); }
    } else if (d.state === 'friend') { // once you look away it goes to wait for you at the exit
        if (d.t > 6 && !d.home && world.door && far > 9 && !sees(d, pos) && !sees(world.door, pos)) {
            const D = world.door, n = world.strays.filter(o => o.home).length, w = world.doorFace, s = n % 2 ? 1 : -1, off = 1.25 + Math.floor(n / 2) * 0.45, x = w.x + w.nx * 0.45 + w.nz * off * s, z = w.z + w.nz * 0.45 + w.nx * off * s;
            d.home = true; if (dist2(D, { x, z }) < 4) { d.x = x; d.z = z; d.yaw = Math.atan2(w.nx, w.nz); d.g.position.set(x, 0, z); d.g.rotation.y = d.yaw; }
        }
        if (far < 6 && (d.cry -= dt) < 0) { d.cry = rand(7, 14); audio.play(voice.glad, { out: audio.at(d.x, d.z, 0.3), vol: 0.7, rate: 1.25 }); }
    } else if (d.state === 'love') {
        if (!d.bad) { if (d.t > 1.5) saveStray(d); return; }
        if (d.t > 1.75) a.head.rotation.z = 0.2 + smooth(1.75, 2.2, d.t) * 1.5; // that is not how far a head turns
        if (d.t > 1.75 && !d.snap) { d.snap = true; audio.hush(1.2); audio.play('bones', { vol: 0.8, rate: 0.8 }); }
        if (d.t > 2.35) { d.state = 'turn'; d.t = 0; d.next = 2.75; a.g.visible = false; d.bad.g.visible = true; audio.play('lampPop', { vol: 0.5 }); }
    } else {
        const me = P; usePlayer(d.who); if (P.state !== 'up') { usePlayer(me); return leaveStray(d); }
        // The torch dies. Two eyes, down where it sat. They get up, higher than it can stand, and come. Then the torch works again
        const b = d.bad, dir = camera.getWorldDirection(new THREE.Vector3()), dark = d.t < 2.45, rise = smooth(0.7, 1.9, d.t), come = smooth(1.5, 2.4, d.t), bite = Math.max(0, 1 - (d.t - (d.hit ?? -9)) * 4), long = Math.hypot(dir.x, dir.z) || 1;
        const near = lerp(1.7, 0.43, come) - bite * 0.13, flat = lerp(1, long, come), look = new THREE.Vector3(pos.x + dir.x / long * near * flat, lerp(0.58, pos.y + dir.y * near * come + 0.07, rise), pos.z + dir.z / long * near * flat); // where its face is
        P.gloom = dark ? smooth(0, 0.15, d.t) * 0.93 : 0.25;
        if (dark) { P.flashFail = 0.03; P.eyes = 0; P.glow = null; } else P.glow = { x: pos.x, y: pos.y - 0.3, z: pos.z, color: 0xffd8b8, range: 4, power: calm ? 1.8 : rand(1.8, 2.8) };
        if (!d.growl && d.t > 0.35) { d.growl = true; audio.play('snarl', { vol: 0.8, rate: d.kind === 'cat' ? 1.15 : 0.75 }); } if (!d.crack && d.t > 0.8) { d.crack = true; audio.play('bones', { vol: 0.9, rate: 0.7 }); audio.play('bones', { vol: 0.7, rate: 0.55, delay: 0.5 }); }
        d.tilt = (d.tilt || 0) * 0.8 + (!calm && Math.random() < 0.12 ? rand(-0.3, 0.3) : 0); const tw = dark ? 0 : calm ? 0.002 : 0.005;
        d.g.position.copy(look); d.g.lookAt(pos.x, lerp(look.y, pos.y, come), pos.z); // it squares up to your eyes, wherever they point
        d.g.position.sub(b.head.position.clone().add(b.face).multiplyScalar(b.g.scale.x).applyQuaternion(d.g.quaternion)).add(new THREE.Vector3(rand(-tw, tw), rand(-tw, tw), rand(-tw, tw)));
        b.head.rotation.set(0.1 - bite * 0.42, d.tilt * 0.5, (dark ? 0.5 * rise * (1 - come) : 0.14) + d.tilt); b.jaw.rotation.set(0.4 + bite * 0.95 + (dark ? 0 : Math.sin(d.t * 47) * 0.025), 0, 0.1);
        b.strings.forEach((s, i) => { s.scale.y = 0.6 + 0.5 * Math.sin(d.t * 3 + i * 2) + bite * 0.8; s.rotation.set(-b.head.rotation.x - b.jaw.rotation.x + bite * 0.8, 0, Math.sin(d.t * 13 + i) * 0.25); });
        if (d.t > d.next) {
            d.hit = d.t; d.next = d.t + rand(0.34, 0.5); d.barks++; audio.play(voice.roar, { vol: 1.15, rate: d.kind === 'cat' ? rand(0.85, 1.1) : rand(0.62, 0.8), wet: 0.25 }); if (!calm) P.shake = 0.5; if (d.barks < 7) spit();
            if (d.barks === 1) { P.sanity = Math.max(1, P.sanity - 15); makeNoise(pos.x, pos.z, 14); fright(48, 1); audio.sting(); if (!calm) fx.white = 0.7; }
        }
        if (d.barks > 6 && d.t > d.hit + 0.24) { leaveStray(d); if (!calm) P.shake = 0.6; audio.play('slamHit', { vol: 0.6 }); after(2.6, () => showToast('THE REAL ONES SHIVER', 2600)); }
        usePlayer(me);
    }
}
function leaveStray(d) { d.state = 'gone'; d.g.visible = false; const me = P; usePlayer(d.who); P.glow = null; P.gloom = 0; P.flashFail = 0.9; usePlayer(me); }
// Saliva on the glass: it lands, hangs, and slides. Worked out as real thickness, so it catches the light like something wet
const SPIT = [];
function makeSpit() {
    const n = 230, h = new Float32Array(n * n), can = document.createElement('canvas'); can.width = can.height = n;
    const drop = (x, y, r, k = 1) => { const R = Math.ceil(r * 1.6), X = Math.round(x), Y = Math.round(y); for (let j = Math.max(1, Y - R); j < Math.min(n - 1, Y + R); j++) for (let i = Math.max(1, X - R); i < Math.min(n - 1, X + R); i++) { const q = 1 - ((i - x) ** 2 + (j - y) ** 2) / (r * r * 2.4); if (q > 0) h[j * n + i] += q * q * k; } };
    for (let i = 0; i < 11; i++) { const a = rand(0, 6.283), far = rand(20, 88); for (let d = 0; d < far; d += 3) { const r = (1 - d / far) * rand(5, 9) + 1.4; drop(n / 2 + Math.cos(a) * d + rand(-1.5, 1.5), 92 + Math.sin(a) * d * 0.8 + rand(-1.5, 1.5), r, 0.55); } drop(n / 2 + Math.cos(a) * (far + rand(4, 14)), 92 + Math.sin(a) * (far + 8) * 0.8, rand(1.5, 5)); }
    for (let i = 0; i < 26; i++) drop(rand(8, n - 8), rand(8, 185), rand(0.9, 3));
    for (let i = 0; i < 7; i++) { const x = rand(60, 170), y = rand(80, 120), l = rand(26, 96); for (let d = 0; d < l; d++) drop(x + Math.sin(d * 0.09 + i) * 1.6, y + d, 2 - d / l * 0.8, 0.5); drop(x + Math.sin(l * 0.09 + i) * 1.6, y + l, rand(3, 4.6)); }
    const g = can.getContext('2d'), img = g.createImageData(n, n);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
        const k = j * n + i, v = h[k]; if (v < 0.28) continue; const t = q => Math.min(1.5, h[q]), dx = t(k + 1) - t(k - 1), dy = t(k + n) - t(k - n), edge = smooth(0.28, 0.42, v), shine = Math.pow(clamp((-dx * 0.55 - dy * 0.85) * 2.4, 0, 1), 1.6), shade = clamp((dx * 0.5 + dy * 0.8) * 1.6, 0, 1), foam = noise3(i * 0.35, j * 0.35, 2) > 0.7 ? 0.14 : 0;
        img.data.set([lerp(176, 255, shine) * (1 - shade * 0.75), lerp(178, 255, shine) * (1 - shade * 0.75), lerp(146, 246, shine) * (1 - shade * 0.8), 255 * edge * clamp(0.17 + foam + shine * 0.75 + shade * 0.42, 0, 0.95)], k * 4);
    }
    g.putImageData(img, 0, 0); return can;
}
function spit() {
    if (!SPIT.length) SPIT.push(makeSpit());
    const from = pick(SPIT), can = document.createElement('canvas'); can.width = can.height = from.width; can.getContext('2d').drawImage(from, 0, 0);
    can.className = 'spit'; can.style.left = rand(0, 60) + '%'; can.style.top = rand(-6, 40) + '%'; ui.claws.append(can); after(4.6, () => can.remove());
}
// ---------- Filth: leaking pipes, dirty puddles, rats and moles ----------
Object.assign(MAT, {
    filth: surface(1, (g, w) => { // a pipe nobody has cleaned: rust, slime and old drips
        plain('#5a4433')(g, w); stains(g, w, 16, 'rgba(140,62,18,0.7)'); stains(g, w, 7, 'rgba(18,14,8,0.8)'); stains(g, w, 6, 'rgba(62,84,26,0.6)');
        for (let i = 0; i < 26; i++) { g.fillStyle = pick(['rgba(20,14,8,0.5)', 'rgba(74,92,34,0.45)', 'rgba(160,78,28,0.4)']); g.fillRect(rand(0, w), rand(0, w * 0.7), rand(2, 7), rand(30, 150)); }
    }, { roughness: 0.5, metalness: 0.35 }),
    seep: new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -1, map: canvasTexture(256, 512, (g, w, h) => { // what runs down the wall
        for (let i = 0; i < 46; i++) {
            const x = w / 2 + rand(-1, 1) * rand(0, w * 0.42), top = rand(0, h * 0.12), long = rand(h * 0.25, h * 0.98) * (1 - Math.abs(x - w / 2) / w), wide = rand(3, 20);
            const s = g.createLinearGradient(0, top, 0, top + long); const c = pick(['34,24,12', '48,54,20', '70,38,14', '14,12,8']);
            s.addColorStop(0, `rgba(${c},0)`); s.addColorStop(0.08, `rgba(${c},0.5)`); s.addColorStop(1, `rgba(${c},0)`);
            g.fillStyle = s; g.beginPath(); g.ellipse(x, top + long / 2, wide / 2, long / 2, 0, 0, 7); g.fill();
        }
    }) }),
    puddle: new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.1, metalness: 0.45, polygonOffset: true, polygonOffsetFactor: -1, map: canvasTexture(512, 512, (g, w) => {
        const blobs = Array.from({ length: 13 }, (_, i) => { const a = i * 2.4, d = i ? rand(40, 135) : 0; return [w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, i ? rand(34, 88) : 120]; });
        const pour = (grow, color, blur) => { g.filter = `blur(${blur}px)`; g.fillStyle = color; g.beginPath(); for (const [x, y, r] of blobs) { g.moveTo(x + r + grow, y); g.arc(x, y, r + grow, 0, 7); } g.fill(); g.filter = 'none'; };
        pour(20, 'rgba(20,14,7,0.45)', 12); pour(0, 'rgba(70,61,34,0.8)', 4); pour(-16, 'rgba(52,54,32,0.6)', 9);
        g.globalCompositeOperation = 'source-atop';
        for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(${pick(['120,112,64', '86,104,60', '140,120,90'])},0.28)`; g.lineWidth = rand(2, 7); g.beginPath(); g.ellipse(rand(130, 380), rand(130, 380), rand(20, 90), rand(8, 34), rand(0, 3), 0, rand(2, 6)); g.stroke(); } // scum
        for (let i = 0; i < 90; i++) { g.fillStyle = pick(['rgba(8,6,3,0.8)', 'rgba(120,100,60,0.5)']); g.fillRect(rand(90, 420), rand(90, 420), rand(1, 5), rand(1, 4)); }
    }) }),
    soil: surface(0.5, (g, w) => { plain('#3b2a1b')(g, w); grime(g, w, w, 4000); stains(g, w, 8, 'rgba(12,8,4,0.6)'); }),
    fur: surface(0.2, (g, w) => { g.fillStyle = '#4a4038'; g.fillRect(0, 0, w, w); for (let i = 0; i < 2600; i++) { g.strokeStyle = pick(['rgba(20,16,13,0.5)', 'rgba(130,116,100,0.35)']); g.beginPath(); const x = rand(0, w), y = rand(0, w); g.moveTo(x, y); g.lineTo(x + rand(-3, 3), y + rand(6, 16)); g.stroke(); } }),
    velvet: new THREE.MeshStandardMaterial({ color: 0x2b2528, roughness: 0.8 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xb8776c, roughness: 0.55 }),
    eyeshine: new THREE.MeshBasicMaterial({ color: 0xff6a3a })
});

// Still water mirrors a dim ceiling with a few lamps in it. That is what makes it look wet
MAT.puddle.envMap = canvasTexture(256, 128, g => {
    g.fillStyle = '#0a0b09'; g.fillRect(0, 0, 256, 128); g.filter = 'blur(3px)';
    for (let i = 0; i < 9; i++) { g.fillStyle = pick(['#8d8468', '#6d7564', '#a08a5c']); g.fillRect(rand(0, 240), rand(6, 46), rand(10, 34), rand(2, 7)); }
});
MAT.puddle.envMap.mapping = THREE.EquirectangularReflectionMapping; MAT.puddle.envMapIntensity = 2.2;

// ----- Building -----
function layPuddle(w, x, z, r, y = 0) {
    w.merge(new THREE.PlaneGeometry(r * 2.6, r * 2.6).rotateX(-Math.PI / 2).rotateY(rand(0, 6.3)).translate(x, y + rand(0.008, 0.016), z), MAT.puddle);
    w.puddles.push({ x, z, r });
}
function addLeak(w, x, y, z, r) {
    const water = w.def.step === 'water' ? 0.34 : 0;
    w.leaks.push({ x, y, z, floor: water, t: rand(0, 2), every: rand(0.7, 2.6) });
    if (!water) layPuddle(w, x, z, r);
}
function dirtyPipe(w, f) { // stands against a wall, and one of its joints has given up
    const top = Math.min(w.ceiling || 3.1, 4.4), at = (t, y, off) => [f.x + f.nx * off + f.nz * t, y, f.z + f.nz * off + f.nx * t];
    const run = (a, b, r) => w.pipe(...a, ...b, r, MAT.filth), side = pick([-1, 1]), joint = rand(1.2, Math.min(2, top - 0.6));
    run(at(0, 0, 0.15), at(0, top, 0.15), 0.1);
    run(at(0.24 * side, 0, 0.1), at(0.24 * side, top, 0.1), 0.05);
    for (const y of [0.12, joint, top - 0.12]) run(at(0, y - 0.035, 0.15), at(0, y + 0.035, 0.15), 0.145); // flanges
    run(at(0, joint - 0.35, 0.15), at(-0.75 * side, joint - 0.35, 0.15), 0.06); run(at(-0.75 * side, joint - 0.35, 0.2), at(-0.75 * side, joint - 0.35, -0.02), 0.06); // a branch, back into the wall
    if (!w.ceiling) run(at(0, top, 0.24), at(0, top, -0.02), 0.1);
    const s = new THREE.PlaneGeometry(1.1, joint + 0.1); s.rotateY(Math.atan2(f.nx, f.nz)); s.translate(...at(0, (joint + 0.1) / 2, 0.012)); w.merge(s, MAT.seep);
    addLeak(w, ...at(rand(-0.06, 0.06), joint - 0.05, 0.3), rand(0.55, 0.95));
}
function addFilth(w, width, depth, start) {
    const d = w.def, [cx, cz] = d.centre || [0, 0], wet = d.step === 'water';
    const somewhere = r => { for (let i = 0; i < 25; i++) { const x = cx + rand(-0.5, 0.5) * (width - 4), z = cz + rand(-0.5, 0.5) * (depth - 4); if (!w.blocked(x, z, r)) return { x, z }; } return null; };
    if (d.build === buildTitleHall) {
        for (const [x, z] of [[2.7, -8.5], [-2.7, -5.75], [2.7, -12.4], [-2.7, -8.6]]) dirtyPipe(w, { x, z, nx: -Math.sign(x), nz: 0 });
        for (const [x, z, r] of [[0.7, -2.6, 1], [-0.7, -5.8, 0.8], [1, -8, 0.9], [-0.2, -11, 1.2]]) layPuddle(w, x, z, r);
        return;
    }
    if (d.hospital) { soil(w, somewhere, start); for (let i = 0; i < 6; i++) { const f = w.takeFace(); if (f) dirtyPipe(w, f); } for (let i = 0; i < 8; i++) { const p = somewhere(0.4); if (p) addLeak(w, p.x, w.ceiling - 0.03, p.z, rand(0.4, 0.7)); } return; }
    if (!d.final) { carnage(w, somewhere, start); for (let i = 0; i < 16; i++) { const f = w.takeFace(); if (f) dirtyPipe(w, f); } }
    if (w.ceiling) for (let i = 0; i < 14; i++) { const p = somewhere(0.4); if (p) addLeak(w, p.x, w.ceiling - 0.03, p.z, rand(0.5, 1)); } // through the roof
    if (wet) return;
    for (let i = 0; i < Math.min(90, width * depth / 50); i++) { const p = somewhere(0.5); if (p) layPuddle(w, p.x, p.z, rand(0.4, 1.4)); }
    if (d.final) return;
    for (let i = 0; i < 7; i++) {
        const p = somewhere(0.75);
        if (p && dist2(p, start) > 5 && !w.usables.some(u => dist2(u, p) < 1.3)) moleHill(w, p.x, p.z);
    }
}
function moleHill(w, x, z) {
    const clod = (r, px, py, pz, flat) => { const g = new THREE.SphereGeometry(r, 12, 8), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const k = 0.8 + 0.4 * noise3(a.getX(i) * 9 + x, a.getY(i) * 9, a.getZ(i) * 9 + z); a.setXYZ(i, a.getX(i) * k, a.getY(i) * k * flat, a.getZ(i) * k); } g.computeVertexNormals(); w.merge(g.translate(px, py, pz), MAT.soil); };
    clod(0.46, x, -0.02, z, 0.42);
    for (let i = 0; i < 12; i++) { const a = rand(0, 7), d = rand(0.4, 0.72); clod(rand(0.03, 0.085), x + Math.cos(a) * d, 0.02, z + Math.sin(a) * d, 0.8); }
    const g = new THREE.Group(), add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
    add(new THREE.SphereGeometry(0.13, 16, 12).scale(1, 1.5, 0.95), MAT.velvet, 0, 0, 0);
    add(new THREE.SphereGeometry(0.095, 14, 10).scale(1, 0.95, 1.25), MAT.velvet, 0, 0.16, 0.05);
    add(new THREE.ConeGeometry(0.045, 0.12, 10).rotateX(Math.PI / 2), MAT.skin, 0, 0.15, 0.2);
    for (const s of [-1, 1]) { // spades for hands
        add(new THREE.SphereGeometry(0.055, 10, 8).scale(1, 0.4, 1.15), MAT.skin, s * 0.14, 0.05, 0.1);
        for (const k of [-1, 0, 1]) add(new THREE.ConeGeometry(0.01, 0.055, 6).rotateX(Math.PI / 2), MAT.steel, s * 0.14 + k * 0.03, 0.05, 0.18);
    }
    g.position.set(x, -0.4, z); w.add(g);
    w.moles.push({ g, x, z, up: 0, want: 0, t: rand(1, 6), seed: rand(0, 50) });
}
// One rat, sculpted like the creatures are: lean, hunched, greasy, with sores. Sculpted once, twice if some of them are bloody
const RATS = {};
function ratField(x, y, z) {
    const ax = Math.abs(x);
    let d = ell(ax, y, z, 0, 0.051, -0.066, 0.031, 0.036, 0.056);
    d = smin(d, ell(ax, y, z, 0, 0.047, 0.012, 0.0245, 0.028, 0.055), 0.03);
    d = smin(d, limb(ax, y, z, 0, 0.054, 0.045, 0, 0.06, 0.088, 0.019, 0.0155), 0.018);
    d = smin(d, ell(ax, y, z, 0, 0.061, 0.103, 0.0148, 0.0145, 0.026), 0.012);
    d = smin(d, limb(ax, y, z, 0, 0.0585, 0.118, 0, 0.0515, 0.153, 0.0098, 0.0042), 0.01); // the snout
    d = smin(d, ell(ax, y, z, 0.026, 0.034, -0.066, 0.013, 0.023, 0.03), 0.009); // haunches
    d = smin(d, ell(ax, y, z, 0.02, 0.036, 0.04, 0.009, 0.017, 0.015), 0.008);
    d += 0.0016 * Math.exp(-Math.pow((y - 0.05) * 60, 2)) * Math.sin(z * 520) * smooth(-0.03, 0, z) * smooth(0.05, 0.02, z); // you can count its ribs
    return d + (noise3(x * 210, y * 210, z * 60) - 0.5) * 0.0032 * (1 - smooth(0.09, 0.12, z));
}
function ratParts(bloody) {
    if (RATS[bloody]) return RATS[bloody];
    const P = [], N = [], C = [], T = [], sk = sculpt(ratField, [-0.05, 0.003, -0.135], [0.05, 0.1, 0.165], 0.005), e = 0.002, base = [];
    const tone = (x, y, z) => {
        const n = noise3(x * 60 + 5, y * 60, z * 40), sore = smooth(0.66, 0.74, noise3(x * 38, y * 38 + 9, z * 30 + 4)) * (1 - smooth(0.08, 0.1, z)), nose = smooth(0.128, 0.15, z), low = smooth(0.045, 0.02, y);
        let c = [0.062, 0.05, 0.042].map(v => v * (0.45 + 1.1 * n) * (1 - low * 0.35));
        c = c.map((v, i) => v + ([0.2, 0.07, 0.058][i] * (0.6 + 0.6 * n) - v) * Math.max(sore * 0.85, nose * 0.6)); // bald, scabbed skin
        const wet = bloody ? smooth(0.1, 0.13, z + (n - 0.5) * 0.05) * 0.9 : 0;
        return c.map((v, i) => v + ([0.09, 0.006, 0.005][i] - v) * wet);
    };
    for (let i = 0; i < sk.pos.length; i += 3) {
        const [x, y, z] = [sk.pos[i], sk.pos[i + 1], sk.pos[i + 2]];
        let n = [ratField(x + e, y, z) - ratField(x - e, y, z), ratField(x, y + e, z) - ratField(x, y - e, z), ratField(x, y, z + e) - ratField(x, y, z - e)]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l);
        P.push(x, y, z); N.push(...n); C.push(...tone(x, y, z)); base.push([x, y, z, ...n]);
    }
    T.push(...sk.tris);
    for (let i = 0; i < 950; i++) { // wet hair stuck together in points, all lying backwards
        const [x, y, z, nx, ny, nz] = pick(base); if (z > 0.115 || y < 0.022 || noise3(x * 38, y * 38 + 9, z * 30 + 4) > 0.68) continue;
        const len = rand(0.006, 0.0155) * (z > 0.08 ? 0.5 : 1), b = P.length / 3, wide = rand(0.0009, 0.0021), up = rand(0.12, 0.42), c = tone(x, y, z).map(v => v * rand(0.5, 1.7));
        P.push(x - wide * ny, y + wide * nx, z, x + wide * ny, y - wide * nx, z, x + nx * len * up + rand(-0.002, 0.002), y + ny * len * up - 0.0015, z + nz * len * up - len);
        for (let k = 0; k < 3; k++) { N.push(nx, ny, nz); C.push(...c.map(v => k === 2 ? v * 1.35 : v * 0.7)); } T.push(b, b + 1, b + 2);
    }
    const lay = (geo, color) => { const b = P.length / 3, p = geo.attributes.position, n = geo.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(...color); } for (const i of geo.index.array) T.push(b + i); };
    for (const s of [-1, 1]) {
        const ear = new THREE.SphereGeometry(0.0105, 12, 8, 0, Math.PI).scale(1, 1.15, 0.3); lay(ear.rotateX(-0.3).rotateY(s * 0.85).translate(s * 0.0145, 0.077, 0.09), [0.13, 0.062, 0.052]);
        for (let i = 0; i < 5; i++) lay(new THREE.CylinderGeometry(0.00025, 0.0001, 0.034, 3).rotateZ(s * (1.1 + i * 0.2)).rotateY(s * -0.4).translate(s * 0.017, 0.05 + i * 0.0025, 0.139 - i * 0.002), [0.25, 0.23, 0.2]); // whiskers
        lay(new THREE.BoxGeometry(0.0021, 0.0075, 0.0014).translate(s * 0.0013, 0.0445, 0.152), [0.42, 0.26, 0.07]); // teeth
    }
    const make = (p, n, c, t) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(t); return g; };
    const line = new THREE.CatmullRomCurve3([[0, 0, 0], [0.008, -0.022, -0.05], [-0.014, -0.04, -0.11], [0.016, -0.041, -0.17], [-0.004, -0.041, -0.215]].map(p => new THREE.Vector3(...p))), tail = new THREE.TubeGeometry(line, 40, 0.0046, 7), tp = tail.attributes.position, q = new THREE.Vector3();
    for (let i = 0; i < tp.count; i++) { const t = Math.floor(i / 8) / 40, k = (1 - 0.8 * t) * (1 + 0.07 * (Math.floor(i / 8) % 2)); line.getPointAt(t, q); tp.setXYZ(i, q.x + (tp.getX(i) - q.x) * k, q.y + (tp.getY(i) - q.y) * k, q.z + (tp.getZ(i) - q.z) * k); } // it thins out, in rings
    tail.computeVertexNormals();
    RAT_MAT.hide = RAT_MAT.hide || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, side: THREE.DoubleSide });
    const leg = long => { // with a foot and three claws, as one piece
        const p = [], n = [], t = [], parts = [new THREE.CylinderGeometry(0.0042, 0.0026, 0.03, 6).translate(0, -0.013, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.3)), new THREE.BoxGeometry(0.0065, 0.003, long).translate(0, -0.026, long * 0.4), ...[-1, 0, 1].map(k => new THREE.ConeGeometry(0.0012, 0.01, 4).rotateX(Math.PI / 2 + 0.15).rotateY(k * 0.35).translate(k * 0.003, -0.0262, long * 0.9 + 0.004))];
        for (const g of parts) { const b = p.length / 3; p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); for (const i of g.index.array) t.push(b + i); }
        return make(p, n, p.map(() => 1), t);
    };
    return RATS[bloody] = { body: make(P, N, C, T), tail, hind: leg(0.028), fore: leg(0.015) };
}
const RAT_MAT = { bare: new THREE.MeshStandardMaterial({ color: 0x6a443d, roughness: 0.55 }), eye: new THREE.MeshStandardMaterial({ color: 0x050303, roughness: 0.08, emissive: 0x3a0a04 }) };
function makeRat(w, home = null) { // home: a rat that has found something to eat, and where it sits
    const g = new THREE.Group(), add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; }, parts = ratParts(home ? 1 : 0);
    add(parts.body, RAT_MAT.hide, 0, 0, 0);
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.0033, 8, 6), RAT_MAT.eye, s * 0.0112, 0.0665, 0.1165);
    const legs = [[-1, 0.045], [1, 0.045], [-1, -0.075], [1, -0.075]].map(([s, z]) => add(z < 0 ? parts.hind : parts.fore, RAT_MAT.bare, s * 0.022, 0.028, z));
    const tail = add(parts.tail, RAT_MAT.bare, 0, 0.048, -0.112);
    g.scale.setScalar(home ? home.size : rand(0.95, 1.25)); w.add(g);
    if (home) { g.position.set(home.x, home.y, home.z); g.rotation.y = home.yaw; }
    w.rats.push({ g, legs, tail, p: g.position, goal: null, speed: 0, t: rand(0, 3), stuck: 0, yaw: home ? home.yaw : rand(0, 6), scared: 0, seed: rand(0, 50), home, eating: Boolean(home), drop: 0, nerve: rand(0.9, 2.1) });
}

// ----- Living -----
function placeRat(r, near, far) {
    for (let i = 0; i < 40; i++) {
        const c = Math.floor(Math.random() * world.walk.length);
        if (!world.walk[c]) continue;
        const q = world.cellPos(c), d = dist2(q, pos);
        if (d < near || d > far || (i < 30 && world.clear(q.x, q.z, pos.x, pos.z))) continue; // never appears in plain sight
        r.p.set(q.x, 0, q.z); r.goal = null; r.t = rand(0.3, 2); return;
    }
}
function ratGoal(r, flee) {
    let best = null, score = -Infinity;
    for (let i = 0; i < 12; i++) {
        const a = rand(0, 6.3), d = rand(1.5, flee ? 8 : 5), q = { x: r.p.x + Math.sin(a) * d, z: r.p.z + Math.cos(a) * d };
        if (!world.clear(r.p.x, r.p.z, q.x, q.z, 0.16)) continue;
        const v = flee ? dist2(q, pos) : Math.random();
        if (v > score) { score = v; best = q; }
    }
    return best;
}
function updateVermin(dt) {
    if (!world.rats) return;
    for (const r of world.rats) {
        const d = dist2(r.p, pos);
        if (r.home) { if (!r.eating && d > 11) { r.eating = true; r.p.set(r.home.x, r.home.y, r.home.z); r.yaw = r.home.yaw; r.goal = null; r.speed = 0; } } // back to the table
        else if (d > 24 && levelId !== 'title') placeRat(r, 8, 18);
        r.g.visible = d < (r.home ? 15 : 24) && flood < 0.1;
        if (!r.g.visible) continue;
        if (r.eating) {
            const tug = Math.max(0, Math.sin(clock * 1.3 + r.seed)), bite = Math.sin(clock * 17 + r.seed) * 0.05;
            r.g.rotation.set(0.16 + bite - tug * 0.16, r.yaw + Math.sin(clock * 0.9 + r.seed) * 0.12 + tug * Math.sin(clock * 23) * 0.05, Math.sin(clock * 3.1 + r.seed) * 0.04); r.tail.rotation.y = Math.sin(clock * 2.4 + r.seed) * 0.5;
            if (d < 7 && Math.random() < dt * 0.22) audio.play('gnaw', { out: audio.at(r.p.x, r.p.z, r.home.y), vol: 0.5, rate: rand(0.9, 1.3) });
            if (d > r.nerve) continue; // they let you come very close
            r.eating = false; r.drop = r.p.y; r.scared = 3.2; world.push(r.p, 0.12); r.goal = ratGoal(r, true); r.t = 0;
            audio.play('squeak', { out: audio.at(r.p.x, r.p.z, 0.3), vol: 0.7, rate: rand(0.7, 0.95) });
        }
        r.t -= dt; r.scared -= dt;
        if (r.scared <= 0 && (d < 3.4 || (P.light && d < 7 && facing(r.p) > 0.95 && Math.random() < dt * 1.5))) {
            r.scared = 2.2; r.goal = ratGoal(r, true); r.t = 0;
            audio.play('squeak', { out: audio.at(r.p.x, r.p.z, 0.1), vol: 0.42, rate: rand(0.9, 1.15) });
        }
        if (!r.goal && r.t < 0) r.goal = ratGoal(r, r.scared > 0);
        const top = r.goal ? r.scared > 0 ? 4.6 : 1.9 : 0;
        r.speed += (top - r.speed) * Math.min(1, dt * 9);
        if (r.goal) {
            const dx = r.goal.x - r.p.x, dz = r.goal.z - r.p.z, turn = Math.atan2(dx, dz) + Math.sin(clock * 5 + r.seed) * 0.25 - r.yaw, x = r.p.x, z = r.p.z;
            r.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 12);
            r.p.x += Math.sin(r.yaw) * r.speed * dt; r.p.z += Math.cos(r.yaw) * r.speed * dt;
            world.push(r.p, 0.12);
            r.stuck = Math.hypot(r.p.x - x, r.p.z - z) < r.speed * dt * 0.3 ? r.stuck + dt : 0;
            if (Math.hypot(dx, dz) < 0.25 || r.stuck > 0.4) { r.goal = r.scared > 0 ? ratGoal(r, true) : null; r.t = rand(0.6, 4); r.stuck = 0; }
        }
        const run = Math.min(1, r.speed / 1.5), beat = clock * (16 + r.speed * 6) + r.seed;
        r.g.rotation.set(run ? 0 : -0.02, r.yaw, 0);
        r.drop = Math.max(0, r.drop - dt * 3.5);
        r.p.y = r.drop + Math.abs(Math.sin(beat)) * 0.014 * run;
        r.legs.forEach((l, i) => { l.rotation.x = Math.sin(beat + (i % 3 ? 0 : Math.PI)) * 0.85 * run; });
        r.tail.rotation.y = Math.sin(clock * (2 + r.speed * 3) + r.seed) * 0.35;
        r.g.children[0].scale.y = 1 + (1 - run) * Math.sin(clock * 9 + r.seed) * 0.02; // breathing fast
    }
    for (const m of world.moles) {
        const d = dist2(m, pos);
        m.g.visible = d < 22 && flood < 0.1 && m.up > 0.02 || m.want > 0;
        if (d > 22) continue;
        m.t -= dt;
        if (d < 2.6 && m.want) { m.want = 0; m.t = rand(4, 8); audio.play('dig', { out: audio.at(m.x, m.z, 0.1), vol: 0.6 }); }
        else if (m.t < 0) {
            m.want = m.want || d < 2.6 ? 0 : 1; m.t = m.want ? rand(3, 7) : rand(2, 7);
            if (d < 12) audio.play('dig', { out: audio.at(m.x, m.z, 0.1), vol: 0.45, rate: rand(0.85, 1.1) });
        }
        m.up += (m.want - m.up) * Math.min(1, dt * (m.want ? 3 : 14));
        m.g.position.y = -0.26 + m.up * 0.42;
        m.g.rotation.set(Math.sin(clock * 3 + m.seed) * 0.08, Math.atan2(pos.x - m.x, pos.z - m.z) + Math.sin(clock * 1.3 + m.seed) * 0.8, Math.sin(clock * 9 + m.seed) * 0.03);
    }
    for (const q of world.leaks) {
        if (Math.hypot(q.x - pos.x, q.z - pos.z) > 13) { if (q.drop) { q.drop.visible = false; q.drop = null; } continue; }
        if (!q.drop) { if ((q.t -= dt) < 0) { q.drop = drops.find(m => !m.visible); if (q.drop) { q.drop.visible = true; q.drop.position.set(q.x, q.y, q.z); q.v = 0; } q.t = q.every * rand(0.7, 1.3); } continue; }
        q.v += 9.8 * dt; q.drop.position.y -= q.v * dt; q.drop.scale.set(1, 1 + q.v * 0.5, 1);
        if (q.drop.position.y > q.floor) continue;
        q.drop.visible = false; q.drop = null;
        ripple(q.x, q.z, 0.28, q.floor + 0.02);
        if (Math.hypot(q.x - pos.x, q.z - pos.z) < 8) audio.play('drip', { out: audio.at(q.x, q.z, 0.1), vol: 0.4, rate: rand(0.85, 1.15) });
    }
}
const drops = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), new THREE.MeshStandardMaterial({ color: 0xb0a47c, emissive: 0x2a2618, roughness: 0.1 })); m.visible = false; scene.add(m); return m; });
const inPuddle = () => { const q = world.puddles.find(q => Math.hypot(q.x - pos.x, q.z - pos.z) < q.r); return q && (q.goo ? 'goo' : 'water'); };
// ---------- World ----------
let world = null; // everything that belongs to the current level

class World {
    constructor(def) {
        this.def = def;
        this.group = new THREE.Group();
        scene.add(this.group);
        this.batches = new Map();
        this.colliders = []; // solid boxes, seen from above: { minX, maxX, minZ, maxZ, tall }
        this.fixtures = []; this.pipes = [];
        this.faces = [];     // free stretches of wall: { x, z, nx, nz }
        this.spots = [];     // open floor
        this.usables = [];
        this.pickups = [];
        this.mirrors = [];
        this.leaks = []; this.puddles = []; this.rats = []; this.moles = [];
        this.rot = []; this.swings = []; this.bodies = [];
        this.owned = []; // pictures made for this floor only, thrown away with it
    }

    // Static geometry is merged into one mesh per material. A crowded floor sets "chunk", in metres: then it is one mesh per material
    // and square of floor, so that what is behind you need not be drawn
    merge(geo, mat) {
        let key = mat;
        if (this.chunk) { const p = geo.attributes.position.array, q = p.length - 3; key = `${mat.uuid} ${Math.floor((p[0] + p[q]) / 2 / this.chunk)} ${Math.floor((p[2] + p[q + 2]) / 2 / this.chunk)}`; }
        if (!this.batches.has(key)) this.batches.set(key, { mat, p: [], n: [], u: [], i: [] });
        const b = this.batches.get(key), base = b.p.length / 3, a = geo.attributes;
        for (const v of a.position.array) b.p.push(v);
        for (const v of a.normal.array) b.n.push(v);
        for (const v of a.uv.array) b.u.push(v);
        for (const v of geo.index.array) b.i.push(base + v);
        geo.dispose();
    }
    box(x, y, z, w, h, d, mat, { solid = true, tall = true, low = false, turn = 0 } = {}) {
        const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, tile = mat.userData.tile || 1;
        const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
        for (let i = 0; i < uv.count; i++) { const [u, v] = faces[Math.floor(i / 4)]; uv.setXY(i, uv.getX(i) * u / tile, uv.getY(i) * v / tile); }
        if (turn) geo.rotateY(turn);
        geo.translate(x, y, z);
        this.merge(geo, mat);
        if (solid) this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, tall: tall && !low, low, top: y + h / 2 });
    }
    pipe(ax, ay, az, bx, by, bz, r, mat = this.pipeMat || MAT.pipe) {
        if (r >= 0.04) this.pipes.push([new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz), r]); // they ring when they are shot
        const a = new THREE.Vector3(ax, ay, az), dir = new THREE.Vector3(bx, by, bz).sub(a), len = dir.length();
        const geo = new THREE.CylinderGeometry(r, r, len, r < 0.025 ? 5 : 8);
        if (mat === this.pipeMat) {
            const uv = geo.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len / mat.userData.tile);
        }
        geo.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())));
        geo.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
        this.merge(geo, mat);
    }
    // mode: 'steady' | 'flicker' | 'dead'
    lamp(x, y, z, color, power, range, mode = 'steady', size = [1.2, 0.05, 0.6]) {
        this.fixtures.push({ x, y, z, color: new THREE.Color(color), power, range, mode, size, seed: Math.random() * 100, level: 0, out: 0 });
    }
    add(mesh) { this.group.add(mesh); return mesh; }
    own(tex) { this.owned.push(tex); return tex; }
    web(hub, a, b) { // one triangle of cobweb, spun from the hub out to a and b
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([...hub, ...a, ...b], 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
        g.setIndex([0, 1, 2]);
        this.merge(g, MAT.web);
    }
    webOnWall(f, size) { // hangs between a wall and the ceiling, across your way but above your head
        const y = this.ceiling - 0.01, x = f.x + f.nx * 0.02, z = f.z + f.nz * 0.02, lean = rand(-0.6, 0.6) * size;
        this.web([x, y, z], [x + f.nx * size + f.nz * lean, y, z + f.nz * size + f.nx * lean], [x, y - size * 0.85, z]);
    }
    cobwebs() {
        // Corners: where the side of one wall meets the side of another
        const walls = this.colliders.filter(c => c.tall && c.top > 2.4), E = 0.12;
        for (const a of walls) for (const b of walls) {
            if (a === b || a.minX > b.maxX + E || b.minX > a.maxX + E || a.minZ > b.maxZ + E || b.minZ > a.maxZ + E) continue;
            for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
                const x = sx > 0 ? a.maxX : a.minX, z = sz > 0 ? b.maxZ : b.minZ, s = rand(0.7, 1.25);
                const reachZ = z + sz * s, reachX = x + sx * s;
                if (reachZ < a.minZ || reachZ > a.maxZ || reachX < b.minX || reachX > b.maxX) continue; // each wall must run on past the web
                if (this.blocked(x + sx * 0.3, z + sz * 0.3, 0.2) || Math.random() < 0.3) continue;
                const y = (this.ceiling || Math.min(a.top, b.top, 3.3)) - 0.01, X = x + sx * 0.03, Z = z + sz * 0.03;
                this.web([X, y - s * rand(0.8, 1.2), Z], [reachX, y, Z], [X, y, reachZ]);
            }
        }
        if (!this.ceiling) return;
        for (const f of this.faces) {
            const t = rand(-1, 1), p = { ...f, x: f.x + f.nz * t, z: f.z + f.nx * t };
            if (Math.random() < 0.4 && !(this.door && dist2(f, this.door) < 2)) this.webOnWall(p, rand(0.5, 1));
        }
        for (const c of walls) { // pillars
            if (c.maxX - c.minX > 1 || c.maxZ - c.minZ > 1 || Math.random() < 0.45) continue;
            const [nx, nz] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]), x = (c.minX + c.maxX) / 2 + nx * (c.maxX - c.minX) / 2, z = (c.minZ + c.maxZ) / 2 + nz * (c.maxZ - c.minZ) / 2;
            if (!this.blocked(x + nx * 0.5, z + nz * 0.5, 0.4)) this.webOnWall({ x, z, nx, nz }, rand(0.6, 1.1));
        }
    }

    finish(w, d) { // w, d = size of the walking grid in metres, centred on (cx, cz)
        for (const b of this.batches.values()) {
            const mat = b.mat;
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
            g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
            g.setIndex(b.i);
            const m = new THREE.Mesh(g, mat);
            m.castShadow = m.receiveShadow = !mat.transparent;
            this.add(m);
        }
        this.batches.clear();
        if (this.fixtures.length) {
            const mesh = this.panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), this.fixtures.length);
            const m = new THREE.Matrix4();
            this.fixtures.forEach((f, i) => { m.makeScale(...f.size).setPosition(f.x, f.y, f.z); mesh.setMatrixAt(i, m); mesh.setColorAt(i, f.color); });
            mesh.frustumCulled = false;
            this.add(mesh);
        }
        // Walking grid: 1 m cells. Creatures follow distances through it, so walls cannot trap them
        const [cx, cz] = this.def.centre || [0, 0];
        this.gw = Math.ceil(w); this.gd = Math.ceil(d);
        this.ox = cx - this.gw / 2; this.oz = cz - this.gd / 2;
        this.walk = new Uint8Array(this.gw * this.gd);
        for (let z = 0; z < this.gd; z++) for (let x = 0; x < this.gw; x++)
            this.walk[z * this.gw + x] = x && z && x < this.gw - 1 && z < this.gd - 1 && !this.blocked(this.ox + x + 0.5, this.oz + z + 0.5, 0.5) ? 1 : 0;
    }
    dispose() {
        drops.forEach(m => { m.visible = false; });
        scene.remove(this.group);
        this.group.traverse(o => { if (o.geometry && !o.isSkinnedMesh && o.type !== 'Bone') o.geometry.dispose(); if (o.isSkinnedMesh) o.skeleton.dispose?.(); if (o.isInstancedMesh) o.dispose?.(); });
        // Nothing lets go of a picture by itself. A phone ran out of memory after a few floors
        for (const t of this.owned) { t.dispose(); t.image.width = t.image.height = 0; }
        this.owned = [];
    }

    blocked(x, z, r) {
        return this.colliders.some(c => {
            const dx = x - clamp(x, c.minX, c.maxX), dz = z - clamp(z, c.minZ, c.maxZ);
            return dx * dx + dz * dz < r * r;
        });
    }
    // Slide a circle out of any solid box it overlaps
    push(pos, r, air = 0) { // low things can be jumped over
        for (const c of this.colliders) {
            if (c.low && air > 0.5) continue;
            const nx = clamp(pos.x, c.minX, c.maxX), nz = clamp(pos.z, c.minZ, c.maxZ);
            const dx = pos.x - nx, dz = pos.z - nz, d = Math.hypot(dx, dz);
            if (d >= r) continue;
            if (d > 0) { pos.x = nx + dx / d * r; pos.z = nz + dz / d * r; continue; }
            const exits = [[pos.x - c.minX, 'x', c.minX - r], [c.maxX - pos.x, 'x', c.maxX + r], [pos.z - c.minZ, 'z', c.minZ - r], [c.maxZ - pos.z, 'z', c.maxZ + r]];
            const [, axis, to] = exits.sort((a, b) => a[0] - b[0])[0];
            pos[axis] = to;
        }
    }
    // Is the straight line free? grow > 0 tests for a body, grow = 0 for a line of sight
    clear(ax, az, bx, bz, grow = 0) {
        const dx = bx - ax, dz = bz - az;
        for (const c of this.colliders) {
            if (!grow && !c.tall) continue;
            let t0 = 0, t1 = 1, hit = true;
            for (const [p, d, lo, hi] of [[ax, dx, c.minX - grow, c.maxX + grow], [az, dz, c.minZ - grow, c.maxZ + grow]]) {
                if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { hit = false; break; } continue; }
                const a = (lo - p) / d, b = (hi - p) / d;
                t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
                if (t0 > t1) { hit = false; break; }
            }
            if (hit) return false;
        }
        return true;
    }
    nearestCell(x, z) {
        const cx = Math.floor(x - this.ox), cz = Math.floor(z - this.oz);
        let best = -1, bestD = Infinity;
        for (let gz = Math.max(0, cz - 3); gz <= Math.min(this.gd - 1, cz + 3); gz++) for (let gx = Math.max(0, cx - 3); gx <= Math.min(this.gw - 1, cx + 3); gx++) {
            if (!this.walk[gz * this.gw + gx]) continue;
            const d = Math.hypot(this.ox + gx + 0.5 - x, this.oz + gz + 0.5 - z);
            if (d < bestD) { bestD = d; best = gz * this.gw + gx; }
        }
        return best;
    }
    cellPos(c) { return { x: this.ox + c % this.gw + 0.5, z: this.oz + Math.floor(c / this.gw) + 0.5 }; }
    field(x, z, out = new Int32Array(this.gw * this.gd)) { // walking distance from every cell to (x, z)
        out.fill(-1);
        const start = this.nearestCell(x, z);
        if (start < 0) return out;
        out[start] = 0;
        const queue = [start], w = this.gw;
        for (let i = 0; i < queue.length; i++) for (const n of [queue[i] - 1, queue[i] + 1, queue[i] - w, queue[i] + w])
            if (this.walk[n] && out[n] < 0) { out[n] = out[queue[i]] + 1; queue.push(n); }
        return out;
    }
    // Follow a field downhill and return the farthest point that can be walked to in a straight line
    follow(field, x, z, reach = 9) {
        let cell = this.nearestCell(x, z);
        if (cell < 0 || field[cell] < 0) return null;
        let goal = this.cellPos(cell);
        for (let i = 0; i < reach; i++) {
            let next = cell;
            for (const n of [cell - 1, cell + 1, cell - this.gw, cell + this.gw]) if (field[n] >= 0 && field[n] < field[next]) next = n;
            if (next === cell) break;
            cell = next;
            const p = this.cellPos(cell);
            if (i < 1 || this.clear(x, z, p.x, p.z, 0.42)) goal = p; else break;
        }
        return goal;
    }
    takeFace(test = () => true) {
        const f = shuffle(this.faces.filter(f => !f.used && test(f)))[0];
        if (f) f.used = true;
        return f;
    }
    randomSpot(from, near, far) {
        const ok = this.spots.filter(s => { const d = dist2(s, from); return d >= near && d <= far; });
        return pick(ok.length ? ok : this.spots);
    }

    // ----- Furniture that sits on a wall face -----
    onFace(f, off = 0) {
        const g = new THREE.Group();
        g.position.set(f.x + f.nx * off, 0, f.z + f.nz * off);
        g.rotation.y = Math.atan2(f.nx, f.nz);
        return this.add(g);
    }
    piece(g, geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; }

    locker(f) {
        const g = this.onFace(f, 0.4), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(0.95, 2.1, 0.76), MAT.locker, 0, 1.05, 0);
        for (const x of [-0.235, 0.235]) {
            this.piece(g, B(0.44, 1.96, 0.03), MAT.locker, x, 1.06, 0.39);
            for (let i = 0; i < 4; i++) this.piece(g, B(0.28, 0.018, 0.01), MAT.dark, x, 1.72 + i * 0.05, 0.41);
        }
        this.piece(g, B(0.03, 0.16, 0.03), MAT.steel, 0.05, 1.1, 0.42);
        const c = g.position, w = f.nx ? 0.76 : 0.95, d = f.nx ? 0.95 : 0.76;
        this.colliders.push({ minX: c.x - w / 2, maxX: c.x + w / 2, minZ: c.z - d / 2, maxZ: c.z + d / 2, tall: false });
        const spot = { x: f.x + f.nx * 0.95, z: f.z + f.nz * 0.95, yaw: Math.atan2(-f.nx, -f.nz) };
        this.usables.push({ x: c.x + f.nx * 0.4, z: c.z + f.nz * 0.4, hold: 0, text: () => escape || this.colliders.length === 0 ? null : 'HIDE', use: () => hideIn(spot) });
    }
    breaker(f) {
        const g = this.onFace(f, 0.08), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(0.7, 1, 0.16), MAT.steel, 0, 1.45, 0);
        this.piece(g, B(0.5, 0.78, 0.02), MAT.dark, 0, 1.45, 0.09);
        const lever = this.piece(g, B(0.08, 0.34, 0.08), MAT.redPaint, 0, 1.6, 0.16);
        const bulb = this.piece(g, new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 }), 0.2, 1.83, 0.1);
        this.objective(f, 'PULL BREAKER', 2.2, 10, () => { lever.position.y = 1.3; bulb.material.color.set(0x30ff70); audio.play('powerDown', { vol: 0.7 }); audio.bang(f.x, f.z, 0.5); });
    }
    valve(f) {
        const g = this.onFace(f, 0.3);
        this.piece(g, new THREE.CylinderGeometry(0.12, 0.12, 2.6, 10), this.pipeMat || MAT.pipe, 0, 1.3, -0.12);
        const wheel = this.piece(g, new THREE.TorusGeometry(0.26, 0.035, 8, 20), MAT.redPaint, 0, 1.3, 0.12);
        for (const r of [0, Math.PI / 2]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.04), MAT.redPaint); s.rotation.z = r; wheel.add(s); }
        this.objective(f, 'TURN VALVE (LOUD)', 3, 21, () => audio.play('steam', { vol: 0.6 }), dt => { wheel.rotation.z -= dt * 3; });
    }
    objective(f, label, hold, noise, done, turning) {
        const u = { x: f.x + f.nx * 0.3, z: f.z + f.nz * 0.3, hold, noise, goal: true, text: () => u.done ? null : label, turning, use: () => { u.done = true; done(); gainObjective(u); } };
        this.usables.push(u);
    }
    // ----- Things worth searching -----
    drawers(f, loot) { // a filing cabinet. One drawer in it still has something inside
        const g = this.onFace(f, 0.3), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(0.62, 1.18, 0.56), MAT.locker, 0, 0.59, 0);
        const fronts = [0.22, 0.59, 0.96].map(y => {
            const d = this.piece(g, B(0.54, 0.32, 0.04), MAT.steel, 0, y, 0.29);
            const h = new THREE.Mesh(B(0.18, 0.03, 0.04), MAT.dark); h.position.z = 0.035; d.add(h);
            const tray = new THREE.Mesh(B(0.5, 0.26, 0.4), MAT.dark); tray.position.z = -0.215; d.add(tray);
            return d;
        });
        this.solidOnFace(f, 0.3, 0.62, 0.56);
        const u = { x: f.x + f.nx * 0.7, z: f.z + f.nz * 0.7, hold: 0.9, noise: 5, loot, front: fronts[2], drawer: true, text: () => u.open ? null : 'SEARCH DRAWER', use: () => { u.open = true; u.front.position.z = 0.6; searchDrawer(u); } };
        this.usables.push(u);
    }
    lockedBox(f) {
        const g = this.onFace(f, 0.32), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(0.8, 0.42, 0.5), MAT.crate, 0, 0.21, 0);
        const lid = new THREE.Group(); lid.position.set(0, 0.42, -0.25); g.add(lid);
        const top = new THREE.Mesh(B(0.84, 0.1, 0.54), MAT.rustMetal); top.position.set(0, 0.05, 0.25); lid.add(top);
        this.piece(g, B(0.12, 0.15, 0.05), new THREE.MeshStandardMaterial({ color: 0xffc94a, emissive: 0x6a4708, roughness: 0.4 }), 0, 0.33, 0.27);
        this.solidOnFace(f, 0.32, 0.8, 0.5);
        const u = { x: f.x + f.nx * 0.7, z: f.z + f.nz * 0.7, hold: 0, box: true, at: { x: f.x + f.nx * 0.32, z: f.z + f.nz * 0.32 }, lid, text: () => u.open ? null : bag.key ? 'UNLOCK THE BOX' : 'LOCKED BOX — FIND THE SMALL KEY', use: () => openBox(u) };
        this.usables.push(u);
    }
    vending(f) {
        const g = this.onFace(f, 0.42), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(1.1, 2.05, 0.78), MAT.redPaint, 0, 1.025, 0);
        this.piece(g, new THREE.PlaneGeometry(1.02, 1.95), new THREE.MeshBasicMaterial({ map: VEND_TEX, color: 0xb8b8b8 }), 0, 1.03, 0.395);
        this.solidOnFace(f, 0.42, 1.1, 0.78);
        this.lamp(f.x + f.nx * 1, 1.5, f.z + f.nz * 1, 0x9fe8ff, 0.75, 6, 'steady', [0.001, 0.001, 0.001]);
        this.fixtures[this.fixtures.length - 1].always = true; // it never goes out. Do not ask who pays for the power
        this.usables.push({ x: f.x + f.nx * 1.05, z: f.z + f.nz * 1.05, hold: 0, shop: true, text: () => { const k = P.id ? [8, 9] : [1, 2]; return touchMode ? `YOU HAVE ${bag.coins} COINS` : `[${k[0]}] COLD DRINK ${PRICE.drink}   [${k[1]}] PROTEIN BAR ${PRICE.bar}   (YOU HAVE ${bag.coins})`; }, use: () => showToast(touchMode ? 'CHOOSE A DRINK OR A BAR' : `PRESS ${P.id ? '8 OR 9' : '1 OR 2'} TO BUY`) });
    }
    solidOnFace(f, off, w, d) {
        const x = f.x + f.nx * off, z = f.z + f.nz * off, a = f.nx ? d : w, b = f.nx ? w : d;
        this.colliders.push({ minX: x - a / 2, maxX: x + a / 2, minZ: z - b / 2, maxZ: z + b / 2, tall: false });
    }
    mirror(f) { // Bloody Mary travels between these
        const g = this.onFace(f, 0.03);
        this.piece(g, new THREE.BoxGeometry(1.15, 1.95, 0.06), MAT.rustMetal, 0, 1.25, 0);
        this.piece(g, new THREE.PlaneGeometry(0.98, 1.78), MIRROR, 0, 1.25, 0.035);
        this.mirrors.push({ x: f.x + f.nx * 0.8, z: f.z + f.nz * 0.8 });
    }
    // Something behind the walls: sky, moon and skyline
    sky(red) {
        const dome = this.add(new THREE.Mesh(new THREE.SphereGeometry(118, 32, 20), new THREE.MeshBasicMaterial({ map: this.own(skyTexture()), side: THREE.BackSide, fog: false, depthWrite: false })));
        dome.renderOrder = -2;
        const moon = this.moon = this.add(new THREE.Mesh(new THREE.CircleGeometry(13, 48), new THREE.MeshBasicMaterial({ map: MOON_TEX, fog: false, transparent: true, depthWrite: false })));
        moon.position.set(-34, 46, -88); moon.lookAt(0, 0, 0); moon.renderOrder = -1;
        const halo = this.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: HALO_TEX, color: 0xff2a1a, fog: false, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })));
        halo.position.copy(moon.position).multiplyScalar(0.98); halo.scale.set(75, 75, 1); halo.renderOrder = -1;
    }
    note(f, text) {
        const g = this.onFace(f, 0.02);
        const m = this.piece(g, new THREE.PlaneGeometry(0.34, 0.46), new THREE.MeshStandardMaterial({ map: NOTE_TEX, emissive: 0x4a4430, emissiveIntensity: 0.5 }), 0, 1.5, 0);
        m.rotation.z = rand(-0.12, 0.12);
        this.usables.push({ x: f.x, z: f.z, hold: 0, text: () => 'READ', use: () => readNote(text) });
    }
    // Written in a hurry, by people who had stopped being good at it: letters the wrong way round, wrong sizes, wrong heights
    scrawl(f, text, inks = ['96,6,6', '70,4,4', '112,12,8'], nails = false) {
        const words = text.split(' '), lines = ['']; // two lines if it is long
        for (const word of words) { if (lines[lines.length - 1] && (lines[lines.length - 1] + ' ' + word).length > 15) lines.push(word); else lines[lines.length - 1] += (lines[lines.length - 1] ? ' ' : '') + word; }
        const H = 70 + lines.length * 180, turns = 'SNREZKJLCPBDFG23457?', tex = this.own(canvasTexture(1024, H, g => {
            g.textAlign = 'center'; g.textBaseline = 'middle';
            lines.forEach((line, r) => {
                const gap = Math.min(78, 930 / line.length); let due = 2; // the third letter that can be turned is, if none was before it
                [...line].forEach((ch, i) => {
                    if (ch === ' ') return;
                    const x = 512 + (i - (line.length - 1) / 2) * gap + rand(-5, 5), y = 95 + r * 172 + rand(-13, 13) + (i - line.length / 2) * 1.6, can = turns.includes(ch), flip = can && (due <= 0 || Math.random() < 0.34); if (can) due = flip ? 3 : due - 1;
                    g.save(); g.translate(x, y); g.rotate(rand(-0.16, 0.16)); g.scale((flip ? -1 : 1) * rand(0.88, 1.12), (ch === 'A' || ch === 'V' ? Math.random() < 0.12 ? -1 : 1 : 1) * rand(0.9, 1.25));
                    g.font = `bold ${Math.min(136, gap * 1.8)}px "Courier New", monospace`;
                    for (let k = 0; k < 4; k++) { g.fillStyle = `rgba(${pick(inks)},${k ? 0.5 : 0.95})`; g.fillText(ch, k ? rand(-5, 5) : 0, k ? rand(-5, 5) : 0); } // gone over with a finger
                    g.restore();
                    if (Math.random() < 0.6) { const l = rand(25, 100), w = rand(2, 7), dx = x + rand(-16, 16), s = g.createLinearGradient(0, y, 0, y + l); s.addColorStop(0, `rgba(${inks[0]},0.95)`); s.addColorStop(1, `rgba(${inks[1]},0.35)`); g.fillStyle = s; g.fillRect(dx, y, w, l); g.beginPath(); g.arc(dx + w / 2, y + l, w * 0.75, 0, 7); g.fill(); }
                });
            });
            if (nails) for (let r = 0; r < 2; r++) { const x = r ? rand(760, 880) : rand(60, 170), y = rand(20, 60); for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + k * 26, y + rand(0, 26)); g.quadraticCurveTo(x + k * 26 - 26, y + 90, x + k * 26 - rand(30, 60), H - rand(20, 70)); g.strokeStyle = 'rgba(8,2,2,0.9)'; g.lineWidth = rand(3, 7); g.lineCap = 'round'; g.stroke(); } } // that was not a finger
        }, SMALL ? 0.5 : 1));
        const g = this.onFace(f, 0.015), m = this.piece(g, new THREE.PlaneGeometry(2.9, 2.9 * H / 1024), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, depthWrite: false, emissive: 0x160101 }), 0, 1.7, 0);
        m.castShadow = false;
    }
    exit(f) {
        const g = this.onFace(f, 0.06), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(1.7, 2.5, 0.12), MAT.dark, 0, 1.25, 0);
        const door = this.piece(g, B(1.3, 2.2, 0.08), MAT.steel, 0, 1.1, 0.06);
        const light = this.piece(g, new THREE.PlaneGeometry(1.3, 2.2), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 0, 1.1, 0.065);
        light.visible = false;
        this.piece(g, new THREE.PlaneGeometry(0.9, 0.34), new THREE.MeshBasicMaterial({ map: EXIT_TEX }), 0, this.def.roof ? this.def.roof - 0.2 : 2.72, 0.115);
        const lamp = { x: f.x + f.nx * 0.7, y: Math.min(2.7, (this.def.roof || 9) - 0.1), z: f.z + f.nz * 0.7, color: new THREE.Color(0xff3018), power: 0.7, range: 8, mode: 'steady', size: [0.01, 0.01, 0.01], seed: 1, level: 0, out: 0, always: true };
        this.fixtures.push(lamp);
        this.doorFace = f;
        this.door = { x: f.x + f.nx * 0.5, z: f.z + f.nz * 0.5, open: false, unlock: () => {
            this.door.open = true; door.visible = false; light.visible = true;
            lamp.color.set(0xd8ffe8); lamp.power = 2.2; lamp.range = 16; audio.bang(f.x, f.z, 1);
        } };
        this.usables.push({ x: f.x, z: f.z, hold: 0, text: () => this.door.open ? null : `LOCKED — ${this.def.needText}`, use: () => { audio.bang(f.x, f.z, 0.4); makeNoise(f.x, f.z, 14); } });
    }
    shopSign(x, y, z, text, size = 2.6, turn = 0) {
        const tex = this.own(canvasTexture(512, 112, g => { g.fillStyle = '#5c0d0d'; g.fillRect(0, 0, 512, 112); g.font = 'bold 72px Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#f0e6d0'; g.fillText(text, 256, 82, 480); grime(g, 512, 112, 2500); }));
        const m = this.add(new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.22), new THREE.MeshBasicMaterial({ map: tex, color: 0x9a9a9a, side: THREE.DoubleSide })));
        m.position.set(x, y, z); m.rotation.y = turn;
    }
    cart(x, z) {
        const a = rand(0, 3), c = Math.cos(a), s = Math.sin(a), bar = (px, py, pz, w, h, d) => this.box(x + px * c + pz * s, py, z - px * s + pz * c, w, h, d, MAT.steel, { solid: false, turn: a });
        for (const k of [-0.3, 0.3]) for (let i = 0; i < 5; i++) bar(k, 0.5 + i * 0.11, 0, 0.015, 0.015, 0.95);
        for (const k of [-0.46, 0.46]) for (let i = 0; i < 5; i++) bar(0, 0.5 + i * 0.11, k, 0.6, 0.015, 0.015);
        for (let i = 0; i < 7; i++) for (const k of [-0.3, 0.3]) bar(k, 0.72, -0.45 + i * 0.15, 0.012, 0.46, 0.012);
        bar(0, 0.48, 0, 0.6, 0.02, 0.95); bar(0, 1.05, 0.56, 0.62, 0.035, 0.035); bar(0, 0.16, 0, 0.5, 0.03, 0.85);
        this.colliders.push({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.42, maxZ: z + 0.42, tall: false, low: true });
    }
    pickup(type, x, z) {
        const g = new THREE.Group(), glow = (c, e) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, roughness: 0.3 });
        const put = (geo, mat, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
        const color = { fuse: 0x22d3ee, battery: 0xfacc15, water: 0xf5e6c4, key: 0xffd070, tag: 0xff8a6a, order: 0xffdf9a }[type];
        if (type === 'fuse') { // a rusty cylinder with sharp ends, and something still burning inside
            put(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 16), glow(color, 1.1));
            for (const s of [-1, 1]) {
                put(new THREE.CylinderGeometry(0.115, 0.115, 0.14, 18), MAT.rustMetal, s * 0.17);
                put(new THREE.CylinderGeometry(0.135, 0.135, 0.03, 18), MAT.rustMetal, s * 0.11);
                const tip = put(new THREE.ConeGeometry(0.035, 0.22, 6), MAT.rustMetal, s * 0.34); if (s < 0) tip.rotation.x = Math.PI;
                for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, c = put(new THREE.ConeGeometry(0.016, 0.13, 5), MAT.rustMetal, s * 0.27); c.position.x = Math.cos(a) * 0.085; c.position.z = Math.sin(a) * 0.085; c.rotation.set(s < 0 ? Math.PI : 0, 0, -Math.cos(a) * 0.3 * s); }
            }
            for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2, bar = put(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 5), MAT.rustMetal); bar.position.x = Math.cos(a) * 0.1; bar.position.z = Math.sin(a) * 0.1; }
            g.rotation.z = 0.35;
        }
        if (type === 'battery') { put(new THREE.CylinderGeometry(0.1, 0.1, 0.34, 12), glow(color, 0.7)); put(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8), MAT.steel, 0.2); }
        if (type === 'water') { put(new THREE.CylinderGeometry(0.09, 0.1, 0.3, 12), glow(color, 0.45)); put(new THREE.CylinderGeometry(0.035, 0.05, 0.12, 8), glow(0xffffff, 0.4), 0.2); }
        if (type === 'key') { put(new THREE.TorusGeometry(0.1, 0.025, 8, 16), glow(color, 1), 0.12); put(new THREE.BoxGeometry(0.04, 0.3, 0.03), glow(color, 1), -0.12); put(new THREE.BoxGeometry(0.12, 0.04, 0.03), glow(color, 1), -0.24); }
        if (type === 'tag') { // off somebody's toe
            const paper = new THREE.MeshStandardMaterial({ map: TAG_TEX, emissive: 0xffffff, emissiveMap: TAG_TEX, emissiveIntensity: 0.55, side: THREE.DoubleSide });
            const card = put(new THREE.PlaneGeometry(0.2, 0.34), paper, -0.03); card.rotation.z = 0.18; const loop = put(new THREE.TorusGeometry(0.055, 0.005, 6, 18), MAT.dark, 0.2); loop.position.x = -0.04;
        }
        if (type === 'order') { // a ticket off the rail
            const card = put(new THREE.PlaneGeometry(0.2, 0.35), new THREE.MeshStandardMaterial({ map: ORDER_TEX, emissive: 0xffffff, emissiveMap: ORDER_TEX, emissiveIntensity: 0.55, side: THREE.DoubleSide })); card.rotation.z = -0.14;
        }
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: HALO_TEX, color, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
        halo.scale.set(1.5, 1.5, 1);
        g.add(halo);
        g.position.set(x, 1, z);
        this.add(g);
        const item = { type, mesh: g, x, z, goal: ['fuse', 'key', 'tag', 'order'].includes(type) };
        this.pickups.push(item);
        return item;
    }
}
const VEND_TEX = canvasTexture(512, 1024, (g, w, h) => {
    g.fillStyle = '#7d0f12'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8f6ff'; g.font = 'bold 92px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('THIRSTY?', w / 2, 112);
    g.fillStyle = '#0c1a20'; g.fillRect(34, 150, 340, 640);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
        const x = 54 + c * 80, y = 172 + r * 124;
        if (Math.random() < 0.18) continue; // sold out
        g.fillStyle = r < 3 ? pick(['#4fc3f7', '#e53935', '#66bb6a']) : pick(['#c78a3b', '#8d5a2b']);
        g.fillRect(x, y + (r < 3 ? 0 : 34), 50, r < 3 ? 88 : 54); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(x + 6, y + (r < 3 ? 30 : 50), 38, 14);
        g.fillStyle = '#8fa3aa'; g.fillRect(44 + c * 80, y + 92, 70, 6);
    }
    g.fillStyle = '#1a1a1a'; g.fillRect(400, 220, 84, 330); g.fillStyle = '#7dffb0'; g.fillRect(410, 236, 64, 40); g.fillStyle = '#d8d8d8';
    for (let i = 0; i < 9; i++) g.fillRect(412 + (i % 3) * 21, 300 + Math.floor(i / 3) * 30, 16, 20);
    g.fillStyle = '#050505'; g.fillRect(438, 420, 8, 60); g.fillRect(60, 840, 290, 110);
    stains(g, w, 4, 'rgba(30,4,4,0.6)');
});
const HALO_TEX = canvasTexture(128, 128, g => { const s = g.createRadialGradient(64, 64, 0, 64, 64, 64); s.addColorStop(0, 'rgba(255,255,255,0.8)'); s.addColorStop(0.3, 'rgba(255,255,255,0.2)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 128, 128); });
const EXIT_TEX = canvasTexture(256, 96, g => { g.fillStyle = '#2a0303'; g.fillRect(0, 0, 256, 96); g.font = 'bold 74px Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ff4030'; g.fillText('EXIT', 128, 74); });
const NOTE_TEX = canvasTexture(128, 170, g => { g.fillStyle = '#cfc6a4'; g.fillRect(0, 0, 128, 170); g.fillStyle = '#3a3220'; for (let y = 18; y < 155; y += 12) g.fillRect(12, y, rand(50, 104), 3); });

const TAG_TEX = canvasTexture(128, 218, (g, w, h) => {
    g.fillStyle = '#c9b88c'; g.fillRect(0, 0, w, h); grime(g, w, h, 900); g.fillStyle = '#120d08'; g.beginPath(); g.arc(w / 2, 18, 8, 0, 7); g.fill();
    g.fillStyle = '#3a2a18'; g.font = 'bold 21px "Courier New", monospace'; g.fillText('NAME', 12, 56); g.fillText('CAUSE', 12, 116); g.fillRect(12, 84, 100, 2); g.fillRect(12, 146, 100, 2); g.fillStyle = '#6a0c08'; g.font = 'bold 30px "Courier New", monospace'; g.fillText('YOU', 24, 81); g.beginPath(); g.ellipse(88, 178, 20, 25, 0.4, 0, 7); g.fill();
});
const MIRROR = new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0.55, map: canvasTexture(128, 256, g => {
    const s = g.createLinearGradient(0, 0, 128, 256); s.addColorStop(0, '#5f7078'); s.addColorStop(0.5, '#1b2226'); s.addColorStop(1, '#3d4a50'); g.fillStyle = s; g.fillRect(0, 0, 128, 256);
    g.fillStyle = 'rgba(120,8,8,0.8)'; g.beginPath(); g.ellipse(70, 110, 13, 15, 0, 0, 7); g.fill(); // a hand print from the other side
    for (let i = 0; i < 5; i++) { g.save(); g.translate(70, 108); g.rotate(-0.8 + i * 0.36); g.fillRect(-3, -38, 6, 26); g.restore(); g.fillRect(58 + i * 6, 120, 2, rand(20, 110)); }
}) });
const MOON_TEX = canvasTexture(256, 256, g => {
    g.beginPath(); g.arc(128, 128, 122, 0, 7); g.clip(); g.fillStyle = '#c03222'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${pick(['60,8,6', '225,90,60'])},${rand(0.05, 0.22)})`; g.beginPath(); g.arc(rand(0, 256), rand(0, 256), rand(4, 40), 0, 7); g.fill(); }
});
function skyTexture() {
    return canvasTexture(2048, 1024, (g, w, h) => {
        const s = g.createLinearGradient(0, 0, 0, h * 0.55); s.addColorStop(0, '#07060a'); s.addColorStop(0.7, '#1c0a0c'); s.addColorStop(1, '#3a100e'); g.fillStyle = s; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,230,220,${rand(0.1, 0.6)})`; g.fillRect(rand(0, w), rand(0, h * 0.4), 1.5, 1.5); }
        for (let i = 0; i < 130; i++) { const x = rand(0, w), y = rand(h * 0.1, h * 0.46), r = rand(50, 190), c = g.createRadialGradient(x, y, 0, x, y, r); c.addColorStop(0, 'rgba(48,14,16,0.28)'); c.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = c; g.fillRect(x - r, y - r, r * 2, r * 2); }
        g.fillStyle = '#040303'; // dead towers and pylons
        for (let x = 0; x < w;) { const bw = rand(14, 60), bh = rand(20, 150); g.fillRect(x, h * 0.5 - bh, bw, h); if (Math.random() < 0.3) g.fillRect(x + bw / 2, h * 0.5 - bh - rand(15, 50), 2, 60); x += bw * rand(0.8, 1.4); }
        g.fillRect(0, h * 0.49, w, h);
    }, SMALL ? 0.5 : 1);
}

// ---------- Level builders ----------
// A maze where every cell can be reached. "keep" is how many of the spare walls stay up.
function buildMaze(w, { cols, rows, cell, keep, height, thick, wall }) {
    const east = Array.from({ length: rows }, () => Array(cols).fill(true)), south = Array.from({ length: rows }, () => Array(cols).fill(true));
    const seen = new Set([0]), stack = [[0, 0]];
    while (stack.length) {
        const [c, r] = stack[stack.length - 1];
        const next = shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]).find(([dc, dr]) => c + dc >= 0 && c + dc < cols && r + dr >= 0 && r + dr < rows && !seen.has((r + dr) * cols + c + dc));
        if (!next) { stack.pop(); continue; }
        const [dc, dr] = next;
        if (dc) east[r][Math.min(c, c + dc)] = false; else south[Math.min(r, r + dr)][c] = false;
        seen.add((r + dr) * cols + c + dc);
        stack.push([c + dc, r + dr]);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (c < cols - 1 && Math.random() > keep) east[r][c] = false;
        if (r < rows - 1 && Math.random() > keep) south[r][c] = false;
    }
    const X = c => (c - cols / 2) * cell, Z = r => (r - rows / 2) * cell, posts = new Set();
    const wallAt = (x, z, along, sides, outer) => {
        const len = cell - thick, off = thick / 2;
        along ? w.box(x, height / 2, z, len, height, thick, wall) : w.box(x, height / 2, z, thick, height, len, wall);
        for (const s of sides) w.faces.push(along ? { x, z: z + s * off, nx: 0, nz: s, outer } : { x: x + s * off, z, nx: s, nz: 0, outer });
        for (const s of [-1, 1]) posts.add((along ? x + s * cell / 2 : x) + ',' + (along ? z : z + s * cell / 2));
    };
    for (let c = 0; c < cols; c++) { wallAt(X(c + 0.5), Z(0), true, [1], true); wallAt(X(c + 0.5), Z(rows), true, [-1], true); }
    for (let r = 0; r < rows; r++) { wallAt(X(0), Z(r + 0.5), false, [1], true); wallAt(X(cols), Z(r + 0.5), false, [-1], true); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (c < cols - 1 && east[r][c]) wallAt(X(c + 1), Z(r + 0.5), false, [-1, 1]);
        if (r < rows - 1 && south[r][c]) wallAt(X(c + 0.5), Z(r + 1), true, [-1, 1]);
        w.spots.push({ x: X(c + 0.5), z: Z(r + 0.5) });
    }
    for (const p of posts) { const [x, z] = p.split(',').map(Number); w.box(x, height / 2, z, thick + 0.05, height, thick + 0.05, wall); }
    return { width: cols * cell, depth: rows * cell };
}
function slab(w, width, depth, floor, ceiling, height, cx = 0, cz = 0) {
    w.box(cx, -0.1, cz, width, 0.2, depth, floor, { solid: false });
    if (ceiling) w.ceiling = height;
    if (ceiling) w.box(cx, height + 0.1, cz, width, 0.2, depth, ceiling, { solid: false });
}
function waterPlane(w, width, depth, color, opacity, y) {
    const m = w.add(new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.08, metalness: 0.4 })));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    return w.water = m;
}
const farFrom = (p, d) => f => dist2(f, p) > d;

// The walls, the fuses and the door you came in by are somewhere else every time, so there is nothing to learn by heart
function buildCompound(w) {
    const half = 44, h = w.def.roof, W = MAT.concrete;
    slab(w, 88, 88, MAT.ground, MAT.concrete, h);
    [[0, -half, 88, 2], [0, half, 88, 2], [-half, 0, 2, 88], [half, 0, 2, 88]].forEach(([x, z, a, b]) => w.box(x, h / 2, z, a, h, b, W));
    const edge = pick([-36, 36]), along = rand(-28, 28), begin = w.begin = Math.random() < 0.5 ? { x: edge, z: along } : { x: along, z: edge };
    const walls = [{ x: begin.x, z: begin.z, a: 4, b: 4 }]; // the first is not a wall, but nothing may stand there
    for (let i = 0; i < 900 && walls.length < 20; i++) { // no wall touches another, so you can always walk round it
        const L = rand(8, 19), flat = Math.random() < 0.5, a = flat ? L : 1.2, b = flat ? 1.2 : L, x = rand(-39 + a / 2, 39 - a / 2), z = rand(-39 + b / 2, 39 - b / 2);
        if (walls.some(q => Math.abs(q.x - x) < (q.a + a) / 2 + 3.6 && Math.abs(q.z - z) < (q.b + b) / 2 + 3.6)) continue;
        walls.push({ x, z, a, b }); w.box(x, h / 2, z, a, h, b, W);
        for (const s of [-1, 1]) for (const q of L > 13 ? [-L / 4, L / 4] : [0]) w.faces.push(flat ? { x: x + q, z: z + s * b / 2, nx: 0, nz: s } : { x: x + s * a / 2, z: z + q, nx: s, nz: 0 });
    }
    for (const p of [-34, -20, -6, 8, 20, 34]) { const q = () => p + rand(-2.5, 2.5); w.faces.push(
        { x: q(), z: -43, nx: 0, nz: 1, outer: true }, { x: q(), z: 43, nx: 0, nz: -1, outer: true },
        { x: -43, z: q(), nx: 1, nz: 0, outer: true }, { x: 43, z: q(), nx: -1, nz: 0, outer: true }); }
    const free = (x, z, room, from) => !w.blocked(x, z, room) && dist2(begin, { x, z }) > from && w.faces.every(f => dist2(f, { x, z }) > 2.6);
    for (let i = 0, n = 0; i < 200 && n < 9; i++) { const x = rand(-38, 38), z = rand(-38, 38); if (free(x, z, 3.2, 5)) { w.box(x, 1.1, z, 2.4, 2.2, 2.4, MAT.crate); n++; } }
    for (const gap of [11, 8]) for (let i = 0; i < 500 && w.spots.length < 24; i++) { const s = { x: rand(-38, 38), z: rand(-38, 38) }; if (free(s.x, s.z, 1.7, 5) && w.spots.every(q => dist2(q, s) > gap)) w.spots.push(s); }
    shuffle([...w.faces]).slice(0, 13).forEach((f, i) => { // beside the place where something may hang, not over it
        const q = pick([-2.1, 2.1]); w.lamp(f.x + f.nx * 0.13 + f.nz * q, 2.1, f.z + f.nz * 0.13 + f.nx * q, 0xffc98a, 0.8, 9, i % 3 === 0 ? 'flicker' : i % 4 === 1 ? 'dead' : 'steady', [0.26, 0.16, 0.26]);
    });
    // A forest of pillars holds the roof up, so you can never see far
    for (let x = -38.5; x < 40; x += 7) for (let z = -38.5; z < 40; z += 7) {
        const p = { x, z }, near = (list, d) => list.some(q => dist2(q, p) < d);
        if (w.blocked(x, z, 1.7) || near(w.spots, 2) || near(w.faces, 2.6) || near([begin], 3)) continue;
        w.box(x, h / 2, z, 0.9, h, 0.9, W);
    }
    for (let p = -42; p < 43; p += 7) w.box(0, h - 0.11, p, 86, 0.22, 0.5, W, { solid: false }); // beams you feel you should duck under
    for (const p of [-40, -26.5, -12.5, 1.6, 15.5, 29.5]) { w.pipe(p, h - 0.33, -43, p, h - 0.33, 43, 0.09); w.pipe(p + 0.28, h - 0.3, -43, p + 0.28, h - 0.3, 43, 0.05); }
    w.spots.forEach((s, i) => w.lamp(s.x, h - 0.05, s.z, 0xffb870, 0.55, 7, ['flicker', 'steady', 'dead'][i % 3], [0.7, 0.08, 0.16]));
    return [88, 88];
}
// The endless game, out in the open: the walls go on and on, and they are different every time
function buildEndlessMaze(w) {
    const h = 5.5, m = buildMaze(w, { cols: 16, rows: 16, cell: 6, keep: 0.6, height: h, thick: 0.7, wall: MAT.concrete });
    slab(w, m.width, m.depth, MAT.ground);
    w.sky();
    shuffle([...w.spots]).slice(0, 14).forEach(s => w.box(s.x + pick([-1.7, 1.7]), 0.6, s.z + pick([-1.7, 1.7]), 1.2, 1.2, 1.2, MAT.crate, { low: true }));
    shuffle([...w.faces]).slice(0, 60).forEach((f, i) => w.lamp(f.x + f.nx * 0.2, 3.3, f.z + f.nz * 0.2, 0xffc98a, 0.9, 11, i % 3 === 0 ? 'flicker' : i % 5 === 1 ? 'dead' : 'steady', [0.3, 0.3, 0.3]));
    return [m.width + 2, m.depth + 2];
}
function buildLobby(w) {
    const cell = 5, n = 12, h = 3;
    const m = buildMaze(w, { cols: n, rows: n, cell, keep: 0.42, height: h, thick: 0.3, wall: MAT.wallpaper });
    slab(w, m.width, m.depth, MAT.carpet, MAT.ceiling, h);
    w.spots.forEach(s => { if (Math.random() < 0.8) w.lamp(s.x, h - 0.02, s.z, 0xffedb0, 0.85, 9, pick(['steady', 'steady', 'steady', 'flicker', 'dead']), [1.3, 0.05, 1.3]); });
    return [m.width + 2, m.depth + 2];
}
function buildPipes(w) {
    const cell = 4, n = 14, h = 2.75;
    const skin = floorPack?.materials;
    w.pipeMat = skin?.pipe;
    const m = buildMaze(w, { cols: n, rows: n, cell, keep: 0.72, height: h, thick: 0.4, wall: skin?.wall || MAT.rust });
    slab(w, m.width, m.depth, skin?.grate || MAT.grate, skin?.ceiling || MAT.rust, h);
    const half = m.width / 2;
    for (let i = 0; i < n; i++) {
        const p = (i - n / 2) * cell + 0.55;
        w.pipe(-half, h - 0.28, p, half, h - 0.28, p, 0.16);
        w.pipe(-half, h - 0.16, p + 0.32, half, h - 0.16, p + 0.32, 0.07);
        if (i % 2) w.pipe(p, h - 0.55, -half, p, h - 0.55, half, 0.1);
    }
    w.spots.forEach(s => { if (Math.random() < 0.34) w.lamp(s.x, h - 0.12, s.z, 0xff7a3a, 0.8, 7.5, pick(['steady', 'flicker', 'flicker']), [0.25, 0.12, 0.25]); });
    waterPlane(w, m.width, m.depth, 0x1d2a22, 0.88, -0.3).visible = false;
    return [m.width + 2, m.depth + 2];
}
function buildPools(w) {
    const cell = 7, n = 9, h = 4.4;
    const m = buildMaze(w, { cols: n, rows: n, cell, keep: 0.4, height: h, thick: 0.6, wall: MAT.pool });
    slab(w, m.width, m.depth, MAT.pool, MAT.pool, h);
    w.spots.forEach(s => {
        if (Math.random() < 0.3) for (const [a, b] of [[-1.9, -1.9], [1.9, 1.9], [-1.9, 1.9], [1.9, -1.9]]) w.box(s.x + a, h / 2, s.z + b, 0.5, h, 0.5, MAT.pool);
        if (Math.random() < 0.72) w.lamp(s.x, h - 0.03, s.z, 0xa8f0ff, 0.75, 12, pick(['steady', 'steady', 'flicker', 'dead']), [2.2, 0.05, 0.5]);
    });
    waterPlane(w, m.width, m.depth, 0x1e6f78, 0.62, 0.34);
    return [m.width + 2, m.depth + 2];
}
// Tall shelves make the aisles. The freezers and checkouts are low enough to jump over
const PRODUCTS = ['#8c2f2a', '#b08a2e', '#2f5d7c', '#4f7a3a', '#a9a294', '#6d3f73'].map((c, i) => surface(0.5, (g, w) => {
    g.fillStyle = c; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(240,235,215,0.8)'; g.fillRect(24, 60 + i * 9, w - 48, 74); g.fillStyle = c; g.fillRect(40, 80 + i * 9, w - 90, 12); g.fillRect(40, 104 + i * 9, w - 130, 8); grime(g, w, w, 2500); stains(g, w, 3, 'rgba(20,10,4,0.5)');
}));
const SHOP_FLOOR = surface(4, (g, w) => { tiled('#8f948c', 'rgba(20,22,20,0.6)', 4)(g, w); stains(g, w, 3, 'rgba(70,6,6,0.5)'); }, { roughness: 0.45 });
function buildMarket(w) {
    const W2 = 66, D = 60, h = 6.5, hw = W2 / 2, hd = D / 2;
    w.begin = { x: rand(-23, 23), z: 26.5 };
    slab(w, W2, D, SHOP_FLOOR);
    w.sky();
    [[0, -hd, W2, 1], [0, hd, W2, 1], [-hw, 0, 1, D], [hw, 0, 1, D]].forEach(([x, z, a, b]) => w.box(x, h / 2, z, a, h, b, MAT.concrete));
    for (let x = -hw + 6; x < hw; x += 9) w.box(x, h - 0.1, 0, 0.25, 0.45, D, MAT.rustMetal, { solid: false }); // the roof is gone, the beams are not
    for (let i = 0; i < 3; i++) w.box(0, h + 0.1, -18 + i * 18, W2, 0.2, 0.25, MAT.rustMetal, { solid: false });
    for (let c = 0; c < 8; c++) for (let r = 0; r < 3; r++) {
        const x = -24.5 + c * 7, z = -18 + r * 14.5 + rand(-0.8, 0.8), L = 10;
        if (Math.random() < 0.13) continue;
        w.box(x, 1.35, z, 0.08, 2.7, L, MAT.steel, { solid: false });
        for (const y of [0.12, 0.8, 1.45, 2.1]) {
            w.box(x, y, z, 1.1, 0.05, L, MAT.steel, { solid: false });
            for (const s of [-1, 1]) for (let q = -L / 2 + 0.3; q < L / 2 - 0.2;) {
                const run = rand(0.5, 1.7), ph = rand(0.22, 0.5);
                if (Math.random() < 0.66) w.box(x + s * rand(0.25, 0.31), y + 0.025 + ph / 2, z + q + run / 2, 0.4, ph, Math.min(run, L / 2 - q), pick(PRODUCTS), { solid: false });
                q += run + rand(0.04, 0.4);
            }
        }
        w.colliders.push({ minX: x - 0.56, maxX: x + 0.56, minZ: z - L / 2, maxZ: z + L / 2, tall: true });
        for (const s of [-1, 1]) w.box(x, 1.4, z + s * (L / 2 + 0.03), 1.14, 2.8, 0.06, MAT.locker, { solid: false });
        if (r === 1 && c < 7) w.shopSign(x + 3.5, 3.6, z, `AISLE ${c + 1}`);
    }
    for (let i = 0; i < 6; i++) { // checkouts
        const x = -20 + i * 8;
        w.box(x, 0.45, 23.4, 1, 0.9, 3.4, MAT.locker, { low: true }); w.box(x, 0.93, 23.4, 0.8, 0.05, 2.6, MAT.dark, { solid: false }); w.box(x + 0.2, 1.2, 24.6, 0.4, 0.5, 0.35, MAT.steel, { solid: false });
    }
    for (const z of [-26.6]) for (let i = 0; i < 5; i++) { const x = -22 + i * 11; w.box(x, 0.42, z, 6, 0.84, 1.6, MAT.pool, { low: true }); w.box(x, 0.86, z, 5.6, 0.04, 1.25, MIRROR, { solid: false }); }
    for (let i = 0; i < 9; i++) w.cart(rand(-hw + 3, hw - 3), pick([-10.7, 3.8, 18.7]) + rand(-0.6, 0.6));
    for (let x = -28; x <= 28; x += 8) { w.faces.push({ x, z: hd - 0.5, nx: 0, nz: -1, outer: true }); if (x % 16) w.faces.push({ x: x * 0.98 + 0.5, z: -hd + 0.5, nx: 0, nz: 1, outer: true }); }
    for (let z = -24; z <= 24; z += 6) for (const s of [-1, 1]) w.faces.push({ x: s * (hw - 0.5), z, nx: -s, nz: 0, outer: true });
    for (let c = 0; c < 9; c++) for (const z of [-24, -18, -10.7, -3.5, 3.8, 11, 18.7]) w.spots.push({ x: -28 + c * 7, z: z + ([-18, -3.5, 11].includes(z) ? rand(-3, 3) : 0) });
    for (let c = 0; c < 9; c++) for (const z of [-18, -4, 10, 21]) w.lamp(-28 + c * 7, 4.6, z, 0xdff2ff, 0.95, 11, pick(['steady', 'flicker', 'dead', 'steady']), [0.25, 0.08, 3]);
    w.shopSign(0, 5, 28.9, 'SUPER MARKET', 9, Math.PI);
    return [W2 + 2, D + 2];
}
const RUN_LENGTH = 230;

// "pace" gives the first levels room to breathe. wake: seconds until each creature starts hunting. scare, again: seconds to the first
// big scare and between the next ones. found: the chance of one after a pickup. girl: seconds to her first visit. chase: how many may chase at once
// gore: how many bodies lie on the floor, and how many hang
// Who walks where. Now and then one of the four on a floor is a guest from another, and a line on the wall says how to live through it.
// The Whistler is never a guest: he keeps to his own floors, or the whistling gets tiresome
const GUESTS = { stalker: 'LITE OFF ITS HARDR TO SEE YOU', smiling: 'DONT STAIR AT HER SMILE', listener: 'CROWCH IT HAS NO EYES', kuchisake: 'IF SHE ASKS SAY SO-SO', mary: 'SHE COMES OUT OF MIRORS' };
function castOf(d) {
    if (d.final) return d.kinds;
    const own = shuffle([...d.kinds]), other = Object.keys(GUESTS).filter(k => !d.kinds.includes(k) && (k !== 'mary' || d.mirrors));
    if (Math.random() < 0.6 && other.length) { const twice = own.findIndex((k, i) => own.indexOf(k) !== i); own.splice(twice < 0 ? 3 : twice, 1); own.push(pick(other)); } // the guest wakes last
    return own;
}
// "ease" is how gentle the creatures are. speed and sight: how fast they chase and how far they see, against full strength. lose: seconds until
// one that cannot see you gives up the chase. start: seconds before they come once the door is open. hearing: how far your noise carries
const EASE = { speed: 0.88, sight: 0.75, lose: 1.8, start: 6 }, FULL = { speed: 1, sight: 1, lose: 2.5, start: 3 };
const LEVELS = [
    {
        pace: { wake: [70, 130, 195, 260], scare: [70, 100], again: [50, 80], found: 0.2, girl: [130, 180], chase: 1, trap: 0 }, ease: { speed: 0.82, sight: 0.6, lose: 1.5, start: 10 },
        name: 'THE COMPOUND', gore: [1, 2], floor: 'UNDERGROUND', sign: 'B', build: buildCompound, roof: 2.55, kinds: ['stalker', 'silbon', 'smiling', 'stalker'], start: [0, 36], goal: ['fuse', 5], goalName: 'FUSES', needText: 'NEEDS 5 FUSES',
        card: 'Find 5 fuses\nMore signal bars: a fuse is closer\nHunted? Get out of its sight, then hide in a locker\nFaint whistle: he is close. Move away\nRising note: look away from her',
        fog: 0x040504, density: 0.075, ambient: [0x9fb0a0, 0.2], step: 'concrete', bed: { notes: [41, 43.5, 61], cut: 130, room: 'bunker', vol: 0.26, air: 0.75, airFreq: 105, far: [['drip', 1.3], ['drip', 1.3], ['overhead', 1], ['knocks', 0.8], ['rubble', 0.8], ['slamDoor', 0.7], ['groan', 0.9], ['drag', 0.7]] },
        escape: { time: 60, text: 'THE DOOR IS OPEN. IT KNOWS WHERE YOU ARE.' }, scrawls: ['DONT RUN IT HEERS YOU', 'FAINT WISTLE HE IS NEER', 'HIDE IN THE LOKKERS', 'LITE OFF ITS HARDR TO SEE YOU', '5 FUZES THEN THE DOR', 'DONT STAIR AT HER SMILE'],
        notes: ['Day 3. The door wants five fuses and there are always five fuses. Nobody put them there.\n\nWhen the siren starts it stops looking for you. It just comes.', 'It lost me when I got into the locker. It stood outside for a long time. I could hear it smelling the door.']
    },
    {
        pace: { wake: [50, 90, 135, 180], scare: [45, 65], again: [38, 60], found: 0.4, girl: [90, 130], chase: 1, trap: 0.3 }, ease: { speed: 0.84, sight: 0.7, lose: 1.7, start: 7 },
        name: 'THE LOBBY', gore: [1, 0], floor: 'GROUND FLOOR', sign: 'G', build: buildLobby, kinds: ['still', 'mary', 'still', 'kuchisake'], mirrors: 7, goal: ['breaker', 4], goalName: 'BREAKERS', needText: 'PULL 4 BREAKERS',
        card: 'Pull 4 breakers\nHold E on a breaker until it drops\nWatch the Still One and it cannot move\nStay away from mirrors\nIf she asks, answer so-so',
        fog: 0x2a2410, density: 0.045, ambient: [0xffe9a8, 0.34], step: 'carpet', bed: { notes: [120, 240.6, 361], cut: 520, room: 'carpet', vol: 0.1, air: 0.7, airFreq: 180, far: [['phone', 0.35], ['lampPop', 0.6], ['creakDoor', 0.6], ['stepCarpet', 1], ['sob', 0.5], ['childLaugh', 0.35]] },
        escape: { time: 55, text: 'THE LIGHTS ARE GOING OUT. THERE IS MORE THAN ONE.', dark: true, extra: 2 }, scrawls: ['DONT BLINK ITS A STATCHOO', 'KEEP LOOKING AT IT', 'SHE COMES OUT OF MIRORS', 'SAY SO-SO THEN RUN', '4 BRAKERS'],
        notes: ['Six hundred million square miles of wet carpet, and I keep finding my own footprints.', 'I counted the statue in this room. One. I turned around to write that down.\n\nIt has moved its arms.']
    },
    {
        pace: { wake: [85, 135, 185, 235], scare: [42, 62], again: [36, 56], found: 0.45, girl: [80, 120], chase: 1, trap: 0.35 }, ease: { speed: 0.78, sight: 0.55, lose: 1.2, start: 9, hearing: 0.55 },
        pack: 'pipes', name: 'THE PIPES', gore: [1, 4], floor: 'FIRST FLOOR', sign: '1', build: buildPipes, roof: 2.75, kinds: ['listener', 'stalker', 'listener', 'mary'], mirrors: 5, goal: ['valve', 4], goalName: 'VALVES', needText: 'TURN 4 VALVES',
        card: 'Turn 4 valves\nHold E on a valve to turn it. It is loud, so move away after\nThe Listener is blind, but hears every step\nHold C to crouch in silence',
        fog: 0x0c0603, density: 0.075, ambient: [0xc08060, 0.2], step: 'metal', bed: { notes: [36, 54.5, 73], cut: 210, room: 'metal', vol: 0.2, air: 1.1, airFreq: 420, far: [['groan', 1], ['stepMetal', 1], ['steam', 0.4], ['drip', 1], ['slamDoor', 0.7], ['drag', 0.8]] },
        escape: { time: 60, text: 'THE PIPES HAVE BURST. GET OUT BEFORE IT FILLS.', flood: true }, scrawls: ['SHHHH', 'CROWCH OR IT HEERS', 'IT HAS NO EYES', 'TURN THE VALV THEN MOVE', 'WATER COMES UP GET OUT'],
        notes: ['It has no eyes. It grew over them. I walked right past it on my hands and knees and it turned its head to follow my breathing.', 'Turn the valve, then MOVE. It comes to where the noise was, not to where you are.']
    },
    {
        pace: { wake: [62, 102, 146, 190], scare: [40, 60], again: [35, 55], found: 0.45, girl: [80, 120], chase: 1, trap: 0.35 }, ease: { speed: 0.8, sight: 0.58, lose: 1.3, start: 8 },
        name: 'THE POOLROOMS', gore: [2, 0], floor: 'SECOND FLOOR', sign: '2', build: buildPools, kinds: ['drowned', 'smiling', 'mary', 'drowned'], mirrors: 6, goal: ['key', 5], goalName: 'KEYS', needText: 'NEEDS 5 KEYS',
        card: 'Find 5 keys\nWatch the water\nStand still. Any ripples are not yours\nHunted? Get out of its sight, then hide in a locker',
        fog: 0x0a2226, density: 0.04, ambient: [0x9fe8f0, 0.32], step: 'water', bed: { notes: [65, 98.2, 130.4], wave: 'sine', cut: 600, room: 'water', vol: 0.12, air: 0.35, airFreq: 700, far: [['drip', 1.2], ['drip', 1.2], ['stepWater', 0.9], ['childLaugh', 0.45], ['sob', 0.6], ['groan', 0.5]] },
        escape: { time: 60, text: 'THE WATER HAS TURNED. RUN.', blood: true }, scrawls: ['WACH THE WATTER', 'STAND STIL NOT YOUR RIPLES', 'SHE IS UNDER IT', '5 KEES THEN RUN', 'THE SMILE GETS FASTR IF YOU LOOK'],
        notes: ['The water is warm. That is the worst part. It is exactly as warm as a person.', 'There are five keys on the hooks by the shower. There are six wet footprints. She only has the one good leg.']
    },
    {
        pace: { wake: [44, 76, 112, 150], scare: [38, 56], again: [34, 52], found: 0.45, girl: [80, 120], chase: 1, trap: 0.35 },
        name: 'THE SUPERMARKET', gore: [1, 5], floor: 'THIRD FLOOR', sign: '3', build: buildMarket, kinds: ['silbon', 'kuchisake', 'mary', 'smiling'], mirrors: 7, start: [0, 26.5], goal: ['fuse', 6], goalName: 'FUSES', needText: 'NEEDS 6 FUSES',
        card: 'Find 6 fuses\nLights falter where they walk\nJump over freezers and carts. They cannot\nIf she asks, answer so-so',
        fog: 0x120708, density: 0.036, ambient: [0xd09a90, 0.3], step: 'concrete', bed: { notes: [60, 120.4, 180.8], cut: 300, room: 'shop', vol: 0.13, air: 0.7, airFreq: 260, far: [['chime', 0.6], ['glass', 0.4], ['creakDoor', 0.6], ['groan', 0.6], ['drag', 0.8], ['snip', 0.6]] },
        escape: { time: 60, text: 'THE SHOP IS NOW CLOSING.' }, scrawls: ['AM I PRITTY', 'SAY SO-SO', 'JUMP THE FREEZRS THEY CANT', 'LOWD WISTLE IS GOOD', 'THE MASHINE MAKES NOYS'],
        notes: ['She asked if she was pretty. My sister said yes. My brother said no.\n\nI said "so-so" and she just stood there, thinking.', 'You know the whistle: do re mi fa so la si. If it hurts your ears, relax, he is far off.\n\nIt was very, very quiet tonight.']
    },
    {
        pace: { wake: [36, 60, 90, 124], scare: [38, 56], again: [34, 52], found: 0.45, girl: [80, 120], chase: 2, trap: 0.35 }, ease: { speed: 0.9, sight: 0.8, lose: 1.9, start: 6 },
        name: 'THE KITCHEN', gore: [1, 0], floor: 'FOURTH FLOOR', sign: '4', build: buildKitchen, kinds: ['listener', 'stalker', 'kuchisake', 'smiling'], start: [0, 16.4], goal: ['order', 6], goalName: 'ORDERS', needText: 'NEEDS 6 ORDERS',
        card: 'Find 6 orders\nWalk under the pans. If you run, they ring\nPans that swing by themselves mean it is near\nJump over counters and tables. They cannot',
        menu: ['TABLE 2 WANTS A TONGUE', 'TABLE 5 WANTS TWO HANDS', 'TABLE 1 WANTS IT STILL WARM', 'TABLE 3 SENT IT BACK', 'TABLE 6 ASKED FOR YOU'],
        fog: 0x0d0705, density: 0.046, ambient: [0xd9b08c, 0.27], step: 'concrete', bed: { notes: [46.2, 49, 92.5], cut: 260, room: 'ward', vol: 0.18, air: 0.9, airFreq: 330, far: [['can', 1], ['steam', 0.35], ['trolley', 0.6], ['snip', 0.6], ['chime', 0.35], ['drip', 1.1], ['slamDoor', 0.7], ['groan', 0.6]] },
        escape: { time: 60, text: 'THE LAST ORDER IS YOU.' }, scrawls: ['WALK UNDER THE PANS', 'PANS MOVE IT IS NEER', 'JUMP THE COWNTER THEY CANT', 'CROWCH IT HAS NO EYES', 'DONT LIFT THE LIDS', 'THE COLD ROOM IS FULL OF US'],
        notes: ['They ring the bell and I cook. Nobody has come to eat for a very long time, but the plates come back empty.', 'New delivery for the cold room. No label. The driver said it walked in by itself.', 'Six orders tonight. I know five of the names.\n\nThe last one is not a dish.']
    },
    {
        pace: { wake: [42, 72, 108, 145], scare: [36, 54], again: [32, 50], found: 0.45, girl: [80, 120], chase: 2, trap: 0.35 }, ease: { speed: 0.9, sight: 0.8, lose: 1.9, start: 5 },
        name: 'THE HOSPITAL', floor: 'FIFTH FLOOR', sign: '5', build: buildHospital, hospital: true, kinds: ['listener', 'kuchisake', 'mary', 'stalker'], mirrors: 5, start: [0, 19], goal: ['tag', 6], goalName: 'TOE TAGS', needText: 'NEEDS 6 TOE TAGS',
        card: 'Find 6 toe tags\nThe flies know where the dead are\nJump over the beds. They cannot\nHear clicking? Crouch and keep quiet',
        fog: 0x0b0f0a, density: 0.052, ambient: [0xaec4a2, 0.24], step: 'concrete', bed: { notes: [48.9, 51.9, 97.6], cut: 240, room: 'ward', vol: 0.2, air: 0.7, airFreq: 210, far: [['trolley', 0.7], ['trolley', 0.7], ['monitor', 0.16], ['drip', 1.2], ['sob', 0.6], ['slamDoor', 0.7], ['snip', 0.6], ['groan', 0.7]] },
        escape: { time: 65, text: 'THE DRAWERS ARE OPENING. ALL OF THEM.' }, scrawls: ['FOLOW THE FLYS TO A TAG', 'CROWCH IT HAS NO EYES', 'JUMP THE BEDS THEY CANT', 'THE RATS ATE HIM FIRST', 'THE DOKTER SOWED THEM TOGETHR', 'DRINK THE WATTER STAY SAYN'],
        notes: ['Bed nine. Admitted Monday. Passed Tuesday. The rats came Wednesday.\n\nOn Thursday he asked the nurse to make them stop.', 'We ran out of drawers in the spring. Then we ran out of bags.\n\nPlease check for a tag before you check for a pulse. It saves time.', 'Theatre log. Two patients, one circulation. Everyone said the bodies would refuse each other.\n\nThey did not refuse. On the ninth day the one underneath began to answer when I spoke to the other.']
    },
    {
        name: 'RUN', floor: 'ROOF TOP', sign: 'R', build: buildRooftop, kinds: ['stalker', 'drowned', 'listener', 'still', 'silbon', 'mary', 'smiling', 'kuchisake'], start: [0, 6], centre: [0, -RUN_LENGTH / 2 + 6], goalName: 'RUN', needText: '',
        card: 'Run to the far end\nHold SHIFT to run\nPress SPACE to jump the vents\nDo not look back', final: true,
        fog: 0x1b0a0c, density: 0.017, ambient: [0xa292b0, 0.36], step: 'concrete', bed: { notes: [55, 58.3, 82.4], cut: 420, room: 'open', vol: 0.24, air: 1.5, airFreq: 380, rain: 0.5, far: [['halyard', 0.7], ['gust', 1], ['howl', 0.6], ['scream_mary', 0.5], ['scream_stalker', 0.5], ['slamDoor', 0.7]] },
        escape: { time: 60, text: 'RUN' }, scrawls: [], notes: []
    }
];
// The place behind the title screen
function buildTitleHall(w) {
    const h = 3.2, half = 2.7, L = 40, cz = -12;
    slab(w, half * 2, L, MAT.wardFloor, MAT.ceiling, h, 0, cz);
    for (const s of [-1, 1]) w.box(s * (half + 0.25), h / 2, cz, 0.5, h, L, MAT.ward);
    w.box(0, h / 2, 8, half * 2, h, 0.5, MAT.ward); w.box(0, h / 2, -30, half * 2, h, 0.5, MAT.ward);
    for (const z of [-7, -15, -23]) for (const s of [-1, 1]) { w.box(s * (half - 0.03), 1.1, z, 0.1, 2.2, 1.1, MAT.dark, { solid: false }); w.box(s * (half - 0.05), 1.1, z, 0.12, 2, 0.9, MAT.steel, { solid: false }); }
    const left = z => ({ x: -half, z, nx: 1, nz: 0 }), right = z => ({ x: half, z, nx: -1, nz: 0 });
    w.vending(right(-10)); w.drawers(right(-4.6), 'empty'); w.locker(left(-3.4)); w.locker(left(-4.5)); w.mirror(left(-10.5));
    w.scrawl(right(-2.4), 'IT SEES YOUR LIGHT');
    for (const [f, s] of [[right(-1.2), 1.15], [right(-3.6), 0.9], [left(-2.7), 1.2], [left(-6.2), 1], [right(-7.4), 1.1], [left(-12), 1.2], [right(-13), 1]]) w.webOnWall(f, s);
    w.box(-1.5, 0.62, -13, 1, 0.18, 2.1, MAT.steel); w.box(-1.5, 0.8, -13, 0.9, 0.18, 1.95, MAT.ward, { solid: false });
    for (let z = -1; z > -29; z -= 5.5) w.lamp(0, h - 0.03, z, z === -1 ? 0xffc15a : 0xff3018, z === -1 ? 0.8 : 1.15, 9, z < -10 && z > -16 ? 'flicker' : 'steady', [1.4, 0.05, 0.35]);
    w.spots = [{ x: 0, z: 0 }];
    w.faces = [{ x: 0, z: -29.75, nx: 0, nz: 1, outer: true }];
    return [half * 2 + 3, L + 2];
}
const TITLE = { ...LEVELS[LEVELS.length - 1], name: '', build: buildTitleHall, start: [-0.5, 4], centre: [0, -12], kinds: [], fog: 0x140304, density: 0.045, ambient: [0x5fa9b4, 0.24],
    bed: { notes: [41, 43.5, 61], cut: 170, room: 'ward', vol: 0.2, air: 0.8, airFreq: 260, far: [['slamDoor', 0.5], ['groan', 0.7], ['creakDoor', 0.6], ['sob', 0.5], ['drip', 1], ['childLaugh', 0.3]] } };
const SECTORS = {
    ...LEVELS[0], pace: null, wake: [26, 46, 68, 92], gore: [2, 5], name: 'THE MAZE', build: buildEndlessMaze, roof: null, density: 0.056, ambient: [0x8fb3a4, 0.3],
    bed: { notes: [41, 43.5, 61], cut: 160, room: 'concrete', vol: 0.2, air: 0.9, airFreq: 240, far: [['gust', 0.9], ['howl', 0.5], ['slamDoor', 0.6], ['groan', 0.8], ['creakDoor', 0.5]] }, start: null, kinds: LEVELS[4].kinds, mirrors: 8, goal: ['fuse', 9], endless: true, needText: '', escape: null, notes: [],
    scrawls: ['SAY SO-SO', 'LITES FLIKKER THEY ARE NEER', 'LOWD WISTLE IS GOOD', 'YOU WAS HERE BEFOR', 'BUY A BAR IT BRINGS YOU BAK', 'HIDE FROM THE WITE FACE'],
    card: 'Find 5 fuses per sector\nThere is no way out. See how far you get\nEach sector, they are bigger and faster\nEvery third is a blood moon'
};
// ---------- Game state ----------
let gameState = 'title'; // 'title' | 'playing' | 'paused' | 'over'
let phase = 'card';      // while playing: 'card' | 'play' | 'dying' | 'leaving'
let levelId = 0;         // index into LEVELS, or 'endless'
let pending = null;      // level to start once the mouse is captured
let clock = 0, levelTime = 0, runTime = 0, runFromStart = false;
let count = 0, sector = 1, escape = null, blackout = 0, nextBlackout = 30, flood = 0;
let savedPets = 0; // strays saved in this game
let hunters = [], phantom = null, queue = [], bloodMoon = 0;
let cast = []; // the creatures on this floor, this time
let nextBig = 30, nextSmall = 10, lockerTrap = true, guide = null;
if (store.get('floors', '7') !== '8') { // the kitchen came in under the hospital: move what was already won one floor up
    const open = parseInt(store.get('unlocked', '0'), 10) || 0, had = parseInt(store.get('relics', '0'), 10) || 0;
    if (open >= 5) store.set('unlocked', open + 1);
    if (had & 32) store.set('relics', had & 31 | 64);
    store.set('floors', '8');
}
let unlocked = clamp(parseInt(store.get('unlocked', '0'), 10) || 0, 0, LEVELS.length - 1);
let bestFuses = parseInt(store.get('best_fuses', '0'), 10) || 0;
let bestTime = parseInt(store.get('best_time', '0'), 10) || 0;
let bestSector = parseInt(store.get('best_sector', '1'), 10) || 1;
let bestRun = parseInt(store.get('best_run', '0'), 10) || 0;
const freshPlayer = () => ({ state: 'up', yaw: 0, pitch: 0, stamina: 100, tired: false, sanity: 100, battery: 100, light: true, bob: 0, crouch: 0, hidden: null, noise: 0, moving: false, running: false,
    air: 0, fall: 0, exposure: 0.5, flashFail: 0, cold: 0, shake: 0, lookX: 0, lookY: 0, noteOpen: false, holdTime: 0, holdTarget: null, heart: 0, bpm: 68, beat: 9, trace: new Float32Array(64), shouted: -99, eyes: 0, gloom: 0, glow: null, death: null, question: null });
everyone.forEach(p => Object.assign(p, freshPlayer()));
// ---------- Coins, secrets and the vending machine ----------
const PRICE = { drink: 3, bar: 8 }, MAX_BARS = 2;
const whole = (key, most) => clamp(parseInt(store.get(key, '0'), 10) || 0, 0, most);
const bag = { coins: whole('coins', 999), bars: whole('bars', MAX_BARS), key: false }; // shared by both players
let score = 0, levelScore = 0, bestScore = whole('best_score', 1e9), relics = whole('relics', 127);
const RELICS = ['A WIND-UP BIRD, STILL WARM', 'A LIFT BUTTON MARKED 7', "A MINER'S GOLD TOOTH", 'A RUBBER DUCK', 'A COUPON THAT NEVER EXPIRES', 'A SERVICE BELL THAT RINGS BY ITSELF', 'A WRISTBAND WITH YOUR NAME ON IT']; // one in the locked box of each level
const relicCount = () => RELICS.filter((_, i) => relics >> i & 1).length;
function saveBag() { store.set('coins', bag.coins); store.set('bars', bag.bars); }
function addScore(n) { score += n; if (score > bestScore) { bestScore = score; store.set('best_score', score); } }
function addCoins(n) { bag.coins = Math.min(999, bag.coins + n); addScore(n * 10); saveBag(); audio.play('coin', { vol: 0.5 }); }
const LOOT = ['key', 3, 2, 2, 1, 'battery', 'scare', 'empty'];
function searchDrawer(u) {
    audio.play('drawer', { out: audio.at(u.x, u.z, 0.9), vol: 1 });
    if (u.loot === 'gun') { findGun(); return; }
    if (u.loot === 'key') { bag.key = true; audio.pickup(false); showToast('A SMALL KEY. SOMETHING HERE IS LOCKED.', 2600); }
    else if (u.loot === 'battery') { if (!P.battery) P.light = true; P.battery = Math.min(100, P.battery + 33.4); audio.pickup(false); showToast('BATTERY +1 CELL'); }
    else if (u.loot === 'empty') showToast('EMPTY. SOMEONE WAS HERE FIRST.');
    else if (u.loot === 'scare') { addCoins(1); showToast('+1 COIN'); if (phantom && !phantom.mode && !escape) after(0.5, () => { if (phantom && !phantom.mode && phase === 'play' && standing().length && levelTime > (def().pace?.scare[0] || 0)) { usePlayer(standing()[0]); slam(); } }); }
    else { addCoins(u.loot); showToast(`+${u.loot} COIN${u.loot > 1 ? 'S' : ''}`); }
}
function openBox(u) {
    if (!bag.key) { audio.play('locker', { vol: 0.3, rate: 1.5 }); showToast('LOCKED. THE KEY IS IN A DRAWER SOMEWHERE.', 2200); return; }
    bag.key = false; u.open = true; u.lid.rotation.x = -1.9;
    audio.play('creakDoor', { vol: 0.5 });
    const fresh = RELICS[levelId] && !(relics >> levelId & 1);
    addCoins(fresh ? 5 : 10);
    if (!fresh) { showToast('+10 COINS', 2400); return; }
    relics |= 1 << levelId; store.set('relics', relics); addScore(500); audio.pickup(true);
    const n = relicCount();
    showToast(n === RELICS.length ? 'ALL SEVEN SECRETS. YOUR LIGHT TURNS TO GOLD.' : `SECRET ${n} / ${RELICS.length}: ${RELICS[levelId]}   +5 COINS`, 4500);
    if (n === RELICS.length) goldenLight();
}
function goldenLight() { const me = P; everyone.forEach(p => { usePlayer(p); if (relicCount() === RELICS.length) flashlight.color.set(0xffc45a); }); usePlayer(me); }
function buy(choice) {
    const what = ['drink', 'bar'][choice];
    if (!what) return;
    if (what === 'bar' && bag.bars >= MAX_BARS) { showToast(`YOU CAN ONLY CARRY ${MAX_BARS}`); return; }
    if (bag.coins < PRICE[what]) { audio.play('locker', { vol: 0.25, rate: 1.6 }); showToast(`NOT ENOUGH COINS. IT COSTS ${PRICE[what]}.`); return; }
    bag.coins -= PRICE[what];
    audio.play('coin', { vol: 0.4 }); audio.play('vend', { vol: 0.9, delay: 0.2 });
    makeNoise(pos.x, pos.z, 15); // everything near hears it drop
    if (what === 'drink') { P.cold = 20; P.stamina = 100; P.tired = false; P.sanity = Math.min(100, P.sanity + 25); audio.play('swallow', { vol: 0.6, delay: 1.7 }); showToast('COLD DRINK — RUN FOR 20 SECONDS WITHOUT TIRING', 2800); }
    else { bag.bars++; showToast('PROTEIN BAR — IT WILL BRING YOU BACK ONCE', 2800); }
    saveBag();
}
function secondChance(p) { // eaten in the dark, after you have already been caught
    usePlayer(p);
    if (phantom) phantom.body.group.visible = false;
    hideGrudge();
    hunters.forEach(h => {
        if (h.role === 'runner') { h.p.set(rand(-2, 2), 0, Math.min(pos.z + 15, 14)); h.busy = false; h.steer = null; h.grace = 2; }
        else if (h.busy || dist2(h.p, pos) < 14) h.retreat();
        h.grace = Math.max(h.grace, h.role === 'runner' ? 2 : 5);
    });
    P.yaw = P.death.look; // still facing the way you were going
    revive(p);
    P.hidden = null; P.stamina = 100; P.tired = false;
    if (escape) { escape.left = Math.max(escape.left, 15); ui.escape.style.display = 'block'; audio.fade(audio.sirenGain, 0.1); }
    audio.play('gasp', { vol: 0.8 }); audio.play('swallow', { vol: 0.5 });
    showToast(`THE PROTEIN BAR BROUGHT YOU BACK — ${bag.bars} LEFT`, 3200);
}

const standing = () => team.filter(p => p.state === 'up');
const keys = {};
let touchMode = matchMedia('(pointer: coarse)').matches; // follows the last tap or click
const stick = { id: null, x: 0, y: 0 };
function setKeys(el, text) { // [E] in a text becomes a drawn key
    if (el.dataset.text === text) return;
    el.dataset.text = text;
    el.replaceChildren(...text.split(/(\[[^\]]+\])/).filter(Boolean).map(t => { if (t[0] !== '[') return t; const k = document.createElement('kbd'); k.textContent = t.slice(1, -1); return k; }));
}
const useKey = (hold = '') => `[${hold}${touchMode ? 'USE' : P.id ? 'ENTER' : 'E'}]`;
const def = () => world.def;
const EYE = 1.7, WALK = 4.8, RUN = 7.8, CREEP = 2.3, RADIUS = 0.45;

// Runs fn after some seconds of play, so pausing also pauses it
const after = (secs, fn) => queue.push({ at: clock + secs, fn });
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const forward = () => ({ x: -Math.sin(P.yaw), z: -Math.cos(P.yaw) });
function facing(p) { // 1 = straight ahead, -1 = directly behind
    const f = forward(), d = dist2(p, pos) || 1;
    return ((p.x - pos.x) * f.x + (p.z - pos.z) * f.z) / d;
}
function onScreen(p, margin = 0.4) {
    const d = dist2(p, pos), half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect);
    return Math.abs(P.pitch) < 0.95 && Math.acos(clamp(facing(p), -1, 1)) < half + Math.atan(margin / Math.max(d, 0.3));
}
const sees = (a, b) => world.clear(a.x, a.z, b.x, b.z);
function makeNoise(x, z, r) { if (!hushed) hunters.forEach(h => h.hear(x, z, r)); }

let toastTimer = 0;
function showToast(text, ms = 1900, evil = false) {
    const t = $('toast');
    if (evil) haunt(t, text, 0.025); else setKeys(t, text);
    t.className = 'show' + (evil ? ' evil' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- Hunters ----------
// Every time you die on a floor it gets a little easier, up to a point. Nobody is told
const falls = {};
function ease() {
    const d = def(), first = d.endless ? clamp((sector - 1) / 3, 0, 1) : 1, soft = LEVELS[0].ease; // the maze starts gently, and is at full strength from sector 4
    if (first < 1) return { speed: lerp(soft.speed, 1, first), sight: lerp(soft.sight, 1, first), lose: lerp(soft.lose, FULL.lose, first), start: FULL.start, hearing: 1 };
    const e = d.endless || d.final ? FULL : d.ease || EASE, m = d.endless || d.final ? 0 : Math.min(4, falls[levelId] || 0);
    return { speed: e.speed * (1 - m * 0.035), sight: e.sight * (1 - m * 0.07), lose: e.lose * (1 - m * 0.06), start: e.start + m, hearing: e.hearing || 1 };
}
class Hunter {
    constructor(kind, x, z, role = kind) {
        this.kind = kind; this.role = role;
        this.body = new Creature(kind);
        this.p = this.body.group.position;
        this.p.set(x, 0, z);
        world.add(this.body.group);
        this.state = 'patrol'; this.goal = null; this.known = null; this.timer = 0; this.grace = 7; this.awake = false;
        this.field = new Int32Array(world.gw * world.gd);
        this.pathTimer = 0; this.steer = null; this.sound = 0; this.wasSeen = false; this.sawHide = false; this.stepped = 0;
        this.special = rand(3, 9); this.thinking = 0; this.busy = false;
        if (def().endless) this.body.setSize(1 + 0.85 * (1 - Math.exp(-(sector - 1) / 16)));
    }
    hear(x, z, r) {
        if (this.grace > 0 || this.role === 'still' || this.role === 'runner') return;
        if (dist2(this.p, { x, z }) > r) return;
        this.known = { x, z };
        if (this.state !== 'chase') this.state = 'investigate';
        this.timer = this.kind === 'listener' ? 5 : 7;
    }
    walkTo(t, speed, dt) {
        this.pathTimer -= dt;
        const d = dist2(this.p, t);
        if (this.pathTimer <= 0 || !this.steer || dist2(this.p, this.steer) < 0.3) {
            this.pathTimer = 0.25;
            if (d < 1.8 && sees(this.p, t) || world.clear(this.p.x, this.p.z, t.x, t.z, 0.42)) this.steer = { x: t.x, z: t.z };
            else this.steer = world.follow(world.field(t.x, t.z, this.field), this.p.x, this.p.z) || { x: t.x, z: t.z };
        }
        const dx = this.steer.x - this.p.x, dz = this.steer.z - this.p.z, l = Math.hypot(dx, dz);
        if (l < 0.02) return 0;
        const step = Math.min(speed * dt, l);
        this.p.x += dx / l * step; this.p.z += dz / l * step;
        world.push(this.p, 0.5);
        const g = this.body.group, turn = Math.atan2(dx, dz) - g.rotation.y;
        g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 9);
        this.stepped += step;
        return step;
    }
    update(dt) {
        this.grace -= dt;
        if (this.busy) return;
        if (this.lost > 0) { this.lost -= dt; this.threat = 'SEARCHING'; this.body.group.visible = false; return; } // somebody shot the lights out
        if (this.shot > 0) { // and somebody shot this
            this.shot -= dt; this.threat = 'IT IS LOOKING AT YOU'; this.body.group.visible = false; this.body.group.rotation.y = Math.atan2(pos.x - this.p.x, pos.z - this.p.z);
            if (this.shot <= 0 && this.role !== 'still') { this.known = { x: pos.x, z: pos.z }; this.enter('chase'); this.timer = 4; this.fury = 5; audio.scream(this.p.x, this.p.z, 1.1, this.kind); }
            return;
        }
        this.fury = Math.max(0, (this.fury || 0) - dt);
        const soft = ease();
        if (!this.awake && this.grace <= 0) { // it never starts hunting right on top of you
            if (def().pace && !escape && (this.late = (this.late || 0) + dt) < 30 && dist2(this.p, pos) < 18) this.grace = 0.01; else this.awake = true;
        }
        const d = dist2(this.p, pos), los = sees(this.p, pos), bonus = (def().endless ? 2.3 * (1 - Math.exp(-(sector - 1) / 14)) : levelId * 0.08) + (bloodMoon > 0 ? 0.6 : 0);
        this.body.group.visible = false; // never seen, only felt: the only time you see one is when it gets you
        if (this.grace <= 0) this.disturb(d, dt);
        const rage = Boolean(escape) || P.sanity <= 0;
        let moved = 0;

        if (this.role === 'still') {
            const seen = this.watched();
            if (seen) {
                if (!this.wasSeen) {
                    this.body.strike(d < 3.5);
                    if (d < 16) audio.play('bones', { out: audio.at(this.p.x, this.p.z, 1.5), vol: 1.1, rate: rand(0.7, 1) });
                    this.body.group.rotation.y = Math.atan2(pos.x - this.p.x, pos.z - this.p.z);
                    if (d < 6 && this.sound <= 0) { audio.sting(); P.shake = 0.25; this.sound = 6; }
                }
            } else if (this.grace <= 0) {
                moved = this.walkTo(pos, ((escape ? 4.5 : 3.5 + count * 0.3) + bonus * 0.5) * soft.speed, dt);
                if (this.stepped > 0.9) { this.stepped = 0; audio.scrape(this.p.x, this.p.z); this.mark(d); }
            }
            this.wasSeen = seen;
            this.sound -= dt;
            this.threat = d < 14 ? (seen ? 'KEEP LOOKING' : 'IT IS MOVING') : 'UNSEEN';
            this.body.group.updateMatrixWorld(true);
            if (!seen && d < 1.15 && los && this.grace <= 0) die(this.body, 'You looked away from the Still One.');
            return;
        }

        let speed = 3.1 + bonus, target;
        if (this.role === 'runner') {
            this.state = 'chase';
            target = pos;
            speed = this.grace > 0 ? 0 : d > 13 ? 8.7 : 6.9;
            for (const o of hunters) if (o !== this) { const q = dist2(o.p, this.p); if (q < 1 && q > 0) { this.p.x += (this.p.x - o.p.x) / q * dt * 2; this.p.z += (this.p.z - o.p.z) / q * dt * 2; } }
        } else {
            const blind = this.kind === 'listener';
            const front = d < 4 || ((pos.x - this.p.x) * Math.sin(this.body.group.rotation.y) + (pos.z - this.p.z) * Math.cos(this.body.group.rotation.y)) / d > -0.1;
            const range = (P.light ? 23 : 12) * (P.crouch > 0.5 ? 0.6 : 1) * soft.sight + bonus * 4;
            const visible = !blind && los && front && d < range && (!P.hidden || this.sawHide);
            const heard = !P.hidden && P.noise * soft.hearing > d * (los ? 1 : 1.3);
            if (this.grace <= 0) {
                if (rage && !P.hidden) { this.known = { x: pos.x, z: pos.z }; this.enter('chase'); this.timer = 3; }
                else if (visible || (blind && heard && d < 13)) { this.known = { x: pos.x, z: pos.z }; this.enter('chase'); this.timer = soft.lose; }
                else if (heard) this.hear(pos.x, pos.z, 99);
            }
            if (this.state === 'chase') {
                target = this.known;
                speed = (blind ? 6.1 : 5.5) + bonus + (rage ? 0.3 : 0) + count * 0.06;
                this.timer -= dt;
                if (this.timer <= 0) { this.state = 'investigate'; this.timer = 7; }
            } else if (this.state === 'investigate') {
                target = this.known;
                speed = blind ? 5.2 * soft.speed : 4.2;
                if (dist2(this.p, target) < 1.6) {
                    this.timer -= dt; speed = 0;
                    if (this.timer <= 0) this.state = 'patrol';
                    else if (Math.random() < dt * 0.6) { const s = world.randomSpot(this.p, 2, 10); this.known = { x: s.x, z: s.z }; }
                }
            } else {
                this.sawHide = false;
                if (!this.goal || dist2(this.p, this.goal) < 2) this.goal = def().pace && !this.awake ? world.randomSpot(pos, 30, 99) : world.randomSpot(pos, 6, 32); // it always drifts your way, once it is awake
                target = this.goal;
            }
        }
        const own = this.role === 'runner' ? null : this.ability(d, los, dt);
        if (own !== null) speed = own + (own ? bonus : 0);
        if (this.state === 'chase') speed *= soft.speed * (this.fury > 0 ? 1.18 : 1);
        if (target && speed) moved = this.walkTo(target, speed, dt);
        const chasing = this.state === 'chase';
        this.threat = chasing ? 'HUNTED' : this.state === 'investigate' ? 'SEARCHING' : 'UNSEEN';

        // Sounds it makes
        if (this.stepped > (chasing ? 1.35 : 0.95)) {
            this.stepped = 0;
            if (audio.ctx && d < 30) audio.step(def().step, (chasing ? 3 : 1.7), audio.at(this.p.x, this.p.z, 0.2), 0, true);
            this.mark(d);
        }
        this.sound -= dt;
        if (this.sound <= 0 && this.kind === 'listener' && d < 22) { audio.clicks(this.p.x, this.p.z); this.sound = rand(1.6, 4); }
        const reach = P.hidden ? 1.7 : 1.15;
        if (d < reach && this.grace <= 0 && los && P.air < 0.75 && !(this.thinking > 0) && !P.question && (!P.hidden || this.sawHide)) die(this.body, {
            stalker: P.hidden ? 'It saw you get in.' : 'The Stalker does not get tired.', listener: 'The Listener found the sound.', drowned: 'The Drowned took you under.',
            silbon: 'The whistle was so quiet.', kuchisake: 'Wrong answer.', mary: 'Bloody Mary, Bloody Mary, Bloody Mary.', smiling: 'You stared at the Smiling Lady.'
        }[this.role] || 'You looked back.');
    }
    mark(d) { // footprints that nobody is making
        if (d > 18) return;
        if (world.water && world.water.visible) { ripple(this.p.x, this.p.z, 1.5); return; }
        this.foot = -(this.foot || 1);
        footprint(this.p.x, this.p.z, this.body.group.rotation.y, this.foot, this.body.group.scale.x);
    }
    disturb(d, dt) { // now and then it knocks something over
        this.knock = (this.knock ?? rand(4, 12)) - dt;
        if (this.knock > 0 || d > 16 || d < 3) return;
        this.knock = rand(9, 20);
        dropCan(this.p.x, this.p.z);
    }
    watched() { // is any player looking at it, with enough light to see by?
        const me = P;
        const seen = standing().some(p => {
            usePlayer(p);
            const d = dist2(this.p, pos) || 1, sx = (this.p.z - pos.z) / d * 0.35, sz = -(this.p.x - pos.x) / d * 0.35;
            const open = [-1, 0, 1].some(s => sees({ x: this.p.x + sx * s, z: this.p.z + sz * s }, pos));
            const beam = P.light && P.flashFail <= 0 && facing(this.p) > 0.8 && d < 24;
            return open && onScreen(this.p) && (beam || (blackout <= 0 && !(escape && def().escape.dark) && d < 32) || d < 1.6);
        });
        usePlayer(me);
        return seen;
    }
    // What makes each legend different. Returns a speed, or null to behave normally
    ability(d, los, dt) {
        this.special -= dt;
        if (this.kind === 'silbon') {
            if (this.special <= 0 && this.grace <= 0) { audio.whistle(d); const rest = rand(25, 40); hunters.forEach(h => { if (h.kind === 'silbon') h.special = rest; }); } // seldom, never before he is awake, and never two at once
        } else if (this.kind === 'smiling') {
            const stared = los && d < 24 && onScreen(this.p, 0) && facing(this.p) > 0.9;
            this.stare = clamp((this.stare || 0) + (stared ? dt : -dt * 0.5), 0, 3);
            if (stared && !this.warned) { this.warned = true; audio.play('riser', { vol: 0.45, rate: 1.7 }); }
            if (!this.stare) this.warned = false;
            if (this.stare > 1.1) { if (!this.mad) { this.mad = true; audio.laugh(this.p.x, this.p.z); } }
            else if (this.stare <= 0) this.mad = false;
            if (this.state === 'chase') return this.mad ? 6.7 : 2.1;
        } else if (this.kind === 'mary') {
            if (this.special <= 0 && this.grace <= 0 && d > 9 && this.state !== 'chase' && !P.hidden) { // out of the mirror closest to you
                const wild = def().endless && sector > 2, m = [...world.mirrors].sort((a, b) => dist2(a, pos) - dist2(b, pos))[0];
                this.special = 3;
                if (m && dist2(m, pos) < 13 && dist2(m, pos) > (wild ? 3.5 : 6)) {
                    this.p.x = m.x; this.p.z = m.z; this.steer = null; this.special = wild ? rand(16, 26) : rand(26, 42); this.grace = wild ? 0 : 1.6; // glass breaks first, so you can move
                    audio.play('glass', { out: audio.at(m.x, m.z), vol: 1.6 }); audio.say('bloodyMary', m.x, m.z, 1.2);
                    this.known = { x: pos.x, z: pos.z }; this.state = 'investigate'; this.timer = 5;
                }
            }
        } else if (this.kind === 'kuchisake') {
            if (this.thinking > 0) { this.thinking -= dt; this.state = 'patrol'; return 0; }
            if (P.question && P.question.who === this) {
                P.question.left -= dt;
                if (P.question.left <= 0) answer(1);
                return 0;
            }
            if (this.state === 'chase' && !this.asked && los && d < 7.5 && !P.question && !P.hidden && !escape) {
                this.asked = true;
                P.question = { who: this, left: 5 };
                audio.hush(4);
                audio.play('amIPretty', { out: audio.at(this.p.x, this.p.z, 1.7), vol: 2.4 });
                const k = P.id ? ['8', '9', '0'] : ['1', '2', '3'];
                haunt(ui['question-text'], '"AM I PRETTY?"', 0.05);
                setKeys(ui['question-keys'], touchMode ? '' : `[${k[0]}] YES     [${k[1]}] NO     [${k[2]}] SO-SO`);
                ui.question.style.display = 'block';
                return 0;
            }
            if (this.state !== 'chase' && d > 15) this.asked = false;
            if (this.state === 'chase' && this.special <= 0) { audio.snip(this.p.x, this.p.z); this.special = rand(0.9, 1.6); }
        }
        return null;
    }
    retreat() { // after a catch it goes back into the dark
        const s = pick([...world.spots].sort((a, b) => dist2(b, pos) - dist2(a, pos)).slice(0, 8));
        this.p.set(s.x, 0, s.z);
        this.busy = false; this.state = 'patrol'; this.goal = null; this.steer = null; this.grace = 5; this.sawHide = false;
        this.body.group.rotation.set(0, 0, 0);
    }
    enter(state) {
        if (this.state === state) return;
        // Only so many may chase at once, or a full sector would be impossible
        const cap = def().endless ? Math.min(6, 2 + Math.floor(sector / 3)) + (bloodMoon > 0 ? 2 : 0) : escape && !def().pace ? 3 : def().pace?.chase || 2;
        if (hunters.filter(h => h.state === 'chase').length >= cap) return;
        this.state = state;
        if (this.sound <= 0 || this.kind !== 'listener') audio.scream(this.p.x, this.p.z, 0.8, this.kind);
        P.shake = Math.max(P.shake, 0.2);
    }
}

// ---------- Jumpscares that are only in your head ----------
// A ghost shows itself: the heart jumps. If it is pounding already, the player says so out loud, but seldom enough to stay funny
function fright(jump, wait) {
    const p = P;
    p.bpm = Math.min(188, p.bpm + jump);
    if (p.bpm < 118 || clock - p.shouted < 75) return;
    p.shouted = clock;
    after(wait, () => { if (p.state === 'up' && phase === 'play') audio.shout(); });
}
function vanish(hit) {
    if (!phantom) return;
    phantom.body.group.visible = false;
    phantom.mode = null;
    if (phantom.owner) phantom.owner.glow = null;
    P.glow = null;
    if (hit) { fx.glitch = 0.9; P.sanity = Math.max(1, P.sanity - 9); blackout = Math.max(blackout, 0.35); }
}
// Put a creature's face at a point in front of the camera
const tmp = new THREE.Vector3();
function faceCamera(body, distance, drop = 0.03) {
    const f = forward(), g = body.group, cp = Math.cos(P.pitch);
    g.visible = true;
    g.rotation.y = Math.atan2(-f.x, -f.z);
    g.updateMatrixWorld(true);
    body.bones.head.getWorldPosition(tmp);
    g.position.x += pos.x + f.x * distance * cp - tmp.x;
    g.position.z += pos.z + f.z * distance * cp - tmp.z;
    g.position.y += pos.y - 0.06 - drop + Math.sin(P.pitch) * distance - tmp.y;
    g.updateMatrixWorld(true);
    P.glow = { x: pos.x + f.x * 0.08, y: pos.y - 0.32, z: pos.z + f.z * 0.08, power: 1.6 };
}
function bigScare(kind) {
    if (!phantom || phantom.mode || grudge?.mode || P.hidden || escape || phase !== 'play' || P.state !== 'up' || P.question) return false;
    if (hunters.some(h => (dist2(h.p, pos) < 8) || h.state === 'chase')) return false;
    const body = phantom.body, g = body.group, f = forward();
    phantom.t = 0; phantom.owner = P;
    body.jaw = 0.1; body.reach = 0; body.twitch = [0, 0, 0];
    if (kind === 'face') {
        P.flashFail = 1.5; blackout = Math.max(blackout, 1.4);
        audio.click();
        audio.hush(1.6); // the silence is the warning
        audio.ear('earBreath', pick([-1, 1]), 0.5, 0.45);
        phantom.mode = 'face';
        return true;
    }
    if (kind === 'behind') {
        const x = pos.x - f.x * 1.7, z = pos.z - f.z * 1.7;
        if (!world.clear(pos.x, pos.z, x, z, 0.3)) return false;
        g.position.set(x, 0, z);
        g.rotation.y = Math.atan2(f.x, f.z);
        g.visible = true;
        const side = pick([-1, 1]);
        audio.hush(3);
        audio.ear('earBreath', side, 0.75, 0.3);
        audio.ear(pick(['behindYou', 'turnAround', 'iSeeYou']), side, 0.7, 1.8);
        phantom.mode = 'behind';
        return true;
    }
    // 'stand' and 'rush' need open floor in front of the player
    for (let i = 0; i < 24; i++) {
        const a = P.yaw + rand(-0.55, 0.55), d = kind === 'rush' ? rand(8, 17) : rand(9, 20), x = pos.x - Math.sin(a) * d, z = pos.z - Math.cos(a) * d;
        if (world.blocked(x, z, 0.5) || !world.clear(pos.x, pos.z, x, z, 0.35)) continue;
        g.position.set(x, 0, z);
        g.rotation.y = Math.atan2(pos.x - x, pos.z - z);
        g.visible = true;
        body.pose(0, 0);
        phantom.mode = kind;
        if (kind === 'rush') { audio.scream(x, z, 1.1, body.kind); P.bpm = Math.min(188, P.bpm + 25); }
        else { audio.hush(2.6); audio.play('violins', { vol: 0.42 }); }
        return true;
    }
    return false;
}
function updatePhantom(dt) {
    if (!phantom || !phantom.mode) return;
    const { body, mode } = phantom, g = body.group, p = g.position, d = dist2(p, pos);
    phantom.t += dt;
    if (mode === 'stand') {
        body.animate(dt, 0, { jaw: 0.3 });
        if (d < 7 || phantom.t > 0.9) { // a glimpse, then darkness
            blackout = Math.max(blackout, 0.5); audio.sting(); vanish(false); fright(42, 0.3); }
    } else if (mode === 'rush') {
        const step = 13 * dt;
        p.x += (pos.x - p.x) / d * step; p.z += (pos.z - p.z) / d * step;
        g.rotation.y = Math.atan2(pos.x - p.x, pos.z - p.z);
        body.animate(dt, step, { reach: 1, jaw: 1 });
        P.shake = Math.max(P.shake, 0.35);
        if (d < 1.7 || phantom.t > 2.5) { if (d < 3) slam(); else vanish(false); }
    } else if (mode === 'behind') {
        body.animate(dt, 0, { jaw: 0.2 });
        if (facing(p) > 0.55) slam();
        else if (phantom.t > 11 || d > 9) vanish(false);
    } else if (mode === 'face') {
        if (phantom.t > 1.5) slam();
    } else if (mode === 'slam') {
        body.animate(dt, 0, { reach: 1, jaw: 1.1 });
        faceCamera(body, 0.5 - Math.min(0.24, phantom.t * 0.7));
        P.shake = 1;
        if (phantom.t > 0.42) vanish(true);
    }
}
function slam() {
    phantom.owner = P;
    if (phantom.body.mask) phantom.body.mask.visible = false;
    phantom.mode = 'slam'; phantom.t = 0;
    phantom.body.jaw = 0.6; phantom.body.reach = 1;
    phantom.body.group.position.y = 0;
    phantom.body.pose(0, 0);
    audio.jumpscare(phantom.body.kind, false);
    fright(65, 0.6); // once it has gone again
}

function smallScare() {
    const f = forward(), behind = { x: pos.x - f.x * 5, z: pos.z - f.z * 5 }, side = pick([-1, 1]);
    const r = Math.random();
    if (r < 0.24) for (let i = 0; i < 5; i++) after(i * 0.33, () => audio.ctx && audio.step(def().step, 1.5 + i * 0.3, audio.at(pos.x - f.x * (6 - i), pos.z - f.z * (6 - i), 0.2)));
    else if (r < 0.34) { audio.hush(1.8); audio.ear('earBreath', side, 0.6, 0.2); }
    else if (r < 0.45) audio.whisper(pos.x - f.z * side * 1.2 - f.x, pos.z + f.x * side * 1.2 - f.z);
    else if (r < 0.6) audio.bang(behind.x + rand(-9, 9), behind.z + rand(-9, 9));
    else if (r < 0.8) world.fixtures.map(x => [dist2(x, pos), x]).filter(([d, x]) => d < 26 && !x.always).sort((a, b) => b[0] - a[0]) // lights die one by one, towards you
        .forEach(([, x], i) => after(i * 0.16, () => { x.out = 5; audio.play('lampPop', { out: audio.at(x.x, x.z, 3), vol: 1.1, rate: rand(0.9, 1.15) }); }));
    else if (r < 0.9 || P.sanity > 65) { const s = world.randomSpot(pos, 14, 40); audio.scream(s.x, s.z, 0.9, pick(cast)); }
    else showToast(pick(['BEHIND YOU', 'IT IS IN HERE', 'STOP WALKING', 'YOU NEVER LEFT']), 900, true);
}

// ---------- Ripples and dust ----------
const ringGeo = new THREE.RingGeometry(0.9, 1, 28);
const rings = Array.from({ length: 24 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xd8ffff, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.t = 9;
    scene.add(m);
    return m;
});
function ripple(x, z, size, y) { // y: the surface of a puddle, when it is not the water of the level
    if (y === undefined && (!world.water || !world.water.visible)) return;
    const m = rings.reduce((a, b) => a.userData.t > b.userData.t ? a : b);
    m.userData.t = 0; m.userData.size = size; m.userData.dim = y === undefined ? 1 : 0.45;
    m.position.set(x, y ?? world.water.position.y + 0.015, z);
    m.visible = true;
}
const FOOT_TEX = canvasTexture(64, 128, g => {
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(33, 46, 21, 22, 0.1, 0, 7); g.fill(); g.beginPath(); g.ellipse(27, 80, 14, 32, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(28, 108, 16, 16, 0, 0, 7); g.fill();
    [[49, 13, 9], [35, 9, 6], [25, 11, 5.5], [16, 16, 5], [8, 24, 4.5]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) g.fillRect(rand(0, 64), rand(0, 128), rand(1, 3), rand(1, 3));
});
const prints = Array.from({ length: 48 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: FOOT_TEX, color: 0x3d0505, roughness: 0.25, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.visible = false; m.userData.t = 99; m.receiveShadow = true; scene.add(m);
    return m;
});
function footprint(x, z, turn, side, size) {
    const m = prints.reduce((a, b) => a.userData.t > b.userData.t ? a : b);
    m.userData.t = 0; m.visible = true;
    m.position.set(x + Math.cos(turn) * 0.13 * side, 0.012, z - Math.sin(turn) * 0.13 * side);
    m.rotation.y = turn + Math.PI; m.scale.set(side * size, 1, size); // the toes point the way it is going
}
const cans = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 14), MAT.rustMetal);
    m.rotation.z = Math.PI / 2; m.castShadow = true; m.visible = false; m.userData = { t: 99, v: new THREE.Vector3() }; scene.add(m);
    return m;
});
function dropCan(x, z) { // it falls beside whatever pushed it, and rolls
    const m = cans.reduce((a, b) => a.userData.t > b.userData.t ? a : b), a = rand(0, 7), s = rand(0.8, 1.9);
    m.visible = true; m.userData.t = 0; m.userData.v.set(Math.cos(a) * s, 0.6, Math.sin(a) * s);
    m.position.set(x, 1.5, z); m.rotation.set(0, -a, Math.PI / 2);
    m.rotation.order = 'YXZ'; m.rotation.y = -a + Math.PI / 2;
}
function updateSigns(dt) {
    for (const m of prints) {
        if (!m.visible) continue;
        const t = m.userData.t += dt;
        m.material.opacity = clamp((11 - t) / 4, 0, 1) * 0.9;
        if (t > 11) m.visible = false;
    }
    for (const m of cans) {
        const u = m.userData, v = u.v;
        if (!m.visible || (u.t += dt) > 7) continue;
        v.y -= 9.8 * dt;
        m.position.addScaledVector(v, dt);
        world.push(m.position, 0.07);
        if (m.position.y < 0.045) {
            m.position.y = 0.045;
            if (v.y < -0.7) { audio.play('can', { out: audio.at(m.position.x, m.position.z, 0.1), vol: clamp(-v.y * 0.35, 0.15, 1.5), rate: rand(0.9, 1.1) }); v.y *= -0.38; } else v.y = 0;
            v.x *= Math.exp(-dt * 0.55); v.z *= Math.exp(-dt * 0.55);
        }
        m.rotation.x += Math.hypot(v.x, v.z) * dt / 0.045;
    }
}
// Specks a pixel or two wide. The torch beam shows them, and outside it they are all but gone
const MOTES = 800, dustMat = new THREE.PointsMaterial({ color: 0xffefcf, size: 0.012, map: HALO_TEX, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
dustMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { torchFrom: dustLight.from, torchDir: dustLight.dir, torchPower: dustLight.power });
    s.vertexShader = 'attribute float mote; uniform vec3 torchFrom, torchDir; uniform float torchPower; varying float vLit;\n' + s.vertexShader.replace('gl_PointSize = size;', `gl_PointSize = size * mote;
        vec3 ray = mvPosition.xyz - torchFrom;
        float beam = smoothstep(0.84, 0.95, dot(normalize(ray), torchDir)) / (1.0 + 0.03 * dot(ray, ray));
        vLit = (0.12 + 4.0 * torchPower * beam) * smoothstep(0.3, 1.0, -mvPosition.z);`) // none right against the eye
        .replace('#include <logdepthbuf_vertex>', 'gl_PointSize = clamp(gl_PointSize, 2.0, max(2.0, scale * 0.0065));\n#include <logdepthbuf_vertex>'); // near ones stay specks too, or they look like snow
    s.fragmentShader = 'varying float vLit;\n' + s.fragmentShader.replace('#include <map_particle_fragment>', '#include <map_particle_fragment>\n diffuseColor.a = min(1.0, diffuseColor.a * vLit * 1.6);');
};
const dust = new THREE.Points(new THREE.BufferGeometry(), dustMat);
dust.geometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: MOTES * 3 }, (_, i) => i % 3 === 1 ? rand(0, 3) : rand(-6, 6)), 3));
dust.geometry.setAttribute('mote', new THREE.Float32BufferAttribute(Array.from({ length: MOTES }, () => 0.6 + 0.9 * Math.random() ** 2), 1));
dust.frustumCulled = false;
scene.add(dust);
function updateAir(dt) {
    if (!hushed) { updateSigns(dt); updateVermin(dt); updateSwarms(dt); updateRoof(dt); updateKitchen(dt); }
    for (const m of rings) {
        if (!m.visible) continue;
        const t = m.userData.t += dt, s = 0.2 + t * m.userData.size;
        m.scale.set(s, s, 1);
        m.material.opacity = Math.max(0, 0.5 - t * 0.4) * m.userData.dim;
        if (t > 1.25) m.visible = false;
    }
    const a = dust.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
        a.array[i * 3 + 1] += dt * (Math.sin(clock * 0.5 + i * 1.7) * 0.03 - 0.003); // hanging in the air, not falling
        a.array[i * 3] += dt * Math.sin(clock * 0.31 + i) * 0.09; a.array[i * 3 + 2] += dt * Math.cos(clock * 0.27 + i * 2.3) * 0.09;
        if (a.array[i * 3 + 1] < 0) a.array[i * 3 + 1] = 3;
        a.array[i * 3] = pos.x + (((a.array[i * 3] - pos.x + 6) % 12) + 12) % 12 - 6; // keep the cloud around the player
        a.array[i * 3 + 2] = pos.z + (((a.array[i * 3 + 2] - pos.z + 6) % 12) + 12) % 12 - 6;
    }
    a.needsUpdate = true;
}

// ---------- Levels: loading, objectives, escape ----------
function buildLevel(id, tries = 0) {
    dropQuiet();
    if (world) world.dispose();
    rings.forEach(r => { r.visible = false; r.userData.t = 9; });
    [...prints, ...cans].forEach(m => { m.visible = false; m.userData.t = 99; });
    levelId = id;
    const d = id === 'endless' ? SECTORS : id === 'title' ? TITLE : LEVELS[id];
    world = new World(d);
    const [w, h] = d.build(world);
    const start = world.begin ? { ...world.begin } : d.start ? { x: d.start[0], z: d.start[1] } : world.spots[world.spots.length - 1 - Math.floor(Math.sqrt(world.spots.length) / 2)];
    const outer = f => f.outer && farFrom(start, w * 0.45)(f);
    if (!d.endless) world.exit(d.final ? world.faces[0] : world.takeFace(outer));
    if (!d.final) {
        if (typeof id === 'number' && d.step !== 'water') layStrays(world, start, id === 0 ? 4 : 2);
        if (d.step !== 'water' && Math.random() < 0.5) layBoy(world, start);
        if (typeof id === 'number' && !quietDone && d.step !== 'water' && Math.random() < 0.45) layQuiet(world, start);
        for (let i = 0; i < 9; i++) { const f = world.takeFace(farFrom(start, 4)); if (f) world.locker(f); }
        const spots = shuffle(world.spots.filter(s => dist2(s, start) > 9)).sort((a, b) => Boolean(a.always) - Boolean(b.always)); // these are taken from the end
        if (d.goal) {
            const [type, n] = d.goal;
            for (let i = 0; i < n; i++) {
                if (world[type]) {
                    // Spread the wall switches out
                    const done = world.usables.filter(u => u.goal);
                    const f = [22, 14, 8, 0].reduce((got, gap) => got || world.takeFace(f => dist2(f, start) > 10 && done.every(u => dist2(u, f) > gap)), null);
                    world[type](f);
                } else { const s = spots.pop(); world.pickup(type, s.x, s.z); }
            }
        }
        for (let i = 0; i < 4; i++) { const s = spots.pop(); if (s) world.pickup('battery', s.x, s.z); }
        for (let i = 0; i < 3; i++) { const s = spots.pop(); if (s) world.pickup('water', s.x, s.z); }
        bag.key = false;
        for (let i = 0; i < (d.endless ? 3 : 1); i++) { const f = world.takeFace(farFrom(start, i ? 20 : 6)); if (f) world.vending(f); }
        const chest = world.takeFace(farFrom(start, 12));
        if (chest) world.lockedBox(chest);
        for (const loot of LOOT.map(l => l === 'empty' && gunHere(id) && !gunFound && (id !== 1 || Math.random() < 0.7) ? 'gun' : l)) { const f = world.takeFace(farFrom(start, 5)); if (f) world.drawers(f, loot); } // the key goes first, so it always has a drawer
        for (let i = 0; i < (d.mirrors || 0); i++) { const f = world.takeFace(farFrom(start, 5)); if (f) world.mirror(f); }
        [...d.scrawls, ...cast.filter(k => !d.kinds.includes(k)).map(k => GUESTS[k])].forEach((t, i) => { const f = world.takeFace(f => i ? true : dist2(f, start) < 14) || world.takeFace(); if (f) world.scrawl(f, t); });
        for (const lie of liesFor(cast.length ? cast : d.kinds)) { const f = world.takeFace(farFrom(start, 9)); if (f) world.scrawl(f, lie, ['12,6,8', '4,2,3', '24,10,12'], true); }
        if (gunHere(id)) for (const [t, evil] of [['GUNS ONLEY MAKE THEM ANGRY'], ['SHOOT IT IN THE HED', true]]) { const f = world.takeFace(farFrom(start, 6)); if (f) evil ? world.scrawl(f, t, ['12,6,8', '4,2,3'], true) : world.scrawl(f, t); }
        if (!d.endless) d.notes.forEach((t, i) => { const f = world.takeFace(f => i ? true : dist2(f, start) < 16) || world.takeFace(); if (f) world.note(f, t); });
    }
    if (id !== 'title' && !d.final) world.cobwebs();
    addFilth(world, w, h, start);
    if (d.step !== 'water') for (let i = 0; i < (id === 'title' ? 3 : 7); i++) makeRat(world);
    world.finish(w, h);
    world.start = start;
    if (!d.final && tries < 5) { // furniture is placed at random: if it has walled something in, shuffle again
        const f = world.field(start.x, start.z), stuck = u => { const c = world.nearestCell(u.x, u.z); return c < 0 || f[c] < 0; };
        if (world.usables.some(stuck) || world.pickups.some(stuck)) { buildLevel(id, tries + 1); return; }
    }
    goldenLight();
    const eye = pos.clone(); pos.set(start.x, EYE, start.z);
    world.rats.filter(r => !r.home).forEach(r => placeRat(r, id === 'title' ? 7 : 5, id === 'title' ? 14 : 18));
    pos.copy(eye);

    scene.background.set(d.fog); scene.fog.color.set(d.fog); scene.fog.density = d.density;
    ambientLight.color.set(d.ambient[0]); ambientLight.intensity = d.ambient[1];
    let yaw = 0;
    if (!d.start || world.begin) { // start by looking down the longest open line
        yaw = [0, 1, 2, 3].map(i => i * Math.PI / 2).map(a => { let n = 0; while (n < 30 && world.clear(start.x, start.z, start.x - Math.sin(a) * (n + 1), start.z - Math.cos(a) * (n + 1))) n++; return [n, a]; }).sort((a, b) => b[0] - a[0])[0][1];
    }
    count = 0; sector = 1; escape = null; blackout = 0; flood = 0; levelTime = 0; bloodMoon = 0;
    nextBlackout = rand(25, 35); nextBig = rand(...(d.pace?.scare || [20, 32])); nextSmall = rand(7, 12); lockerTrap = Math.random() < (d.pace?.trap ?? 0.6);
    hunters = []; phantom = null; grudge = null; guide = null;
    everyone.forEach((p, i) => {
        usePlayer(p);
        Object.assign(P, freshPlayer(), { yaw });
        pos.set(start.x + (team.length > 1 ? (i - 0.5) * 1.4 : 0), EYE, start.z);
        world.push(pos, RADIUS);
        Object.assign(fx, { glitch: 0, warp: 0, desat: 0, white: 0, red: 0 });
        camera.fov = BASE_FOV; camera.updateProjectionMatrix(); camera.rotation.set(0, yaw, 0);
        closeNote();
        for (const k of ['slats', 'escape', 'prompt', 'question']) ui[k].style.display = 'none';
        ui['danger-vignette'].style.opacity = 0; wipeClaws(); P.hint = null; ui['hud-hint'].classList.remove('on');
        updateHud();
    });
    usePlayer(team[0]);
}
function spawnHunter(kind, role) {
    const far = [...world.spots].sort((a, b) => dist2(b, pos) - dist2(a, pos)).slice(0, def().pace ? 6 : Math.max(6, world.spots.length * 0.35)), s = pick(far), h = new Hunter(kind, s.x, s.z, role);
    hunters.push(h);
    return h;
}

// The note before a floor: what to do there, on the tag they have ready for you. The first time it waits until you have read it
let noteRead = null; // while it waits: opens the floor
function levelNote(d) {
    const lines = d.card.split('\n');
    if (d.escape && !d.endless) lines.push(d.final ? `You have ${d.escape.time} seconds` : `Then run to the exit. You have ${d.escape.time} seconds`);
    const touch = t => t.replace('Hold C to crouch', 'Tap CROUCH to move').replace('Hold SHIFT', 'Tap RUN').replace('Press SPACE', 'Tap JUMP').replace('Hold E', 'Hold USE');
    $('card-text').replaceChildren(...lines.map((line, i) => { const e = document.createElement('div'); e.textContent = touchMode ? touch(line) : line; e.style.animationDelay = `${0.9 + i * 0.3}s`; return e; }));
    $('card-no').textContent = `Kept for body no. ${(parseInt(store.get('bodies', '0')) || 0) + 1}`;
    $('card-go').className = ''; noteRead = null;
}
function readOn() { if (noteRead && gameState === 'playing' && phase === 'card') { const go = noteRead; noteRead = null; go(); } }
addEventListener('pointerdown', e => { if (!e.button) readOn(); });

function beginLevel(id, between = false) {
    const name = packName(id);
    if (floorPack && floorPack.name !== name) leavePack();
    const load = name && !floorPack && id !== attemptedFloor;
    attemptedFloor = id;
    if (!between && !load) { floorCard(id); return; }
    audio.stopBed(); audio.hushCaught();
    queue = []; noteRead = null;
    rideLift(id);
    if (load) loadFloorPack(name);
}
function floorCard(id) {
    gunSafe = gun && { ...gun, told: { ...gun.told }, triple: null };
    audio.hushCaught();
    shade.visible = false;
    const d = id === 'endless' ? SECTORS : LEVELS[id];
    queue = [];
    levelScore = score;
    phase = 'card';
    everyone.forEach(p => { p.fx.fade = 1; p.fx.white = 0; });
    $('card').classList.remove('leaving');
    $('card').style.display = 'flex';
    $('card-level').textContent = id === 'endless' ? 'NO WAY OUT' : d.floor;
    haunt($('card-name'), d.name);
    $('card-big').textContent = id === 'endless' ? '∞' : d.sign;
    levelNote(d);
    hud(false);
    // Sculpting a creature takes about a second, so do it one at a time behind the card
    cast = castOf(d);
    const kinds = [...new Set(cast)], guest = d.final ? [] : ['grudge'];
    [...kinds, ...guest, ...(d.final ? [] : ['corpse', ...(d.step === 'water' ? [] : ['headless', ...(kinds.includes('stalker') ? [] : ['stalker'])])])].forEach((k, i) => after(0.1 + i * 0.05, () => creatureParts(k)));
    // Sounds are made beside the game, in this order: what this level cannot do without, then the music, then the rest
    const voices = [...kinds, ...guest].flatMap(k => ['scream_' + k, 'idle_' + k]);
    const must = [...(audio.pack ? ['bed'] : ['room_' + d.bed.room, 'wind']), 'step' + d.step[0].toUpperCase() + d.step.slice(1), 'heart', 'slamHit', 'stab', 'ringing', 'claw', 'crunch', ...voices];
    audio.prepare(must, 1);
    audio.prepare(['gunshot', 'gunLoad', 'casing', 'clang', 'childLaugh', 'childBang', 'youDropped', ...GUN_SAY.slice(1), ...(d.step === 'water' || d.final ? [] : ['pour', 'boyScream', 'whimper', 'meow', 'purr', 'snarl', 'bark', 'yowl']), 'blood', 'scream_grudge', 'flies', 'stepGoo', 'gnaw', ...(d.final ? ['thunder'] : []), 'locker', 'pickup', 'charge', 'riser', 'pant', 'gasp', 'earBreath', 'slamDoor', 'can', 'drum', 'tick', 'spiccato', 'brass', 'rising', 'cello', 'box', 'piano', 'pianoBack', 'choir', ...d.bed.far.map(q => q[0])], 2);
    audio.prepare(['scream_stalker', 'scream_mary', ...SOUND_NAMES.filter(n => !/^(scream|idle)_/.test(n))], 4);
    after(0.8, () => {
        buildLevel(id);
        if (d.final) kinds.forEach((k, i) => { const h = new Hunter(k, (i % 4 - 1.5) * 1.5, i < 4 ? 13 : 14.6, 'runner'); h.grace = 1.4 + i * 0.2; hunters.push(h); });
        else cast.forEach((k, i) => { spawnHunter(k).grace = ((d.pace || d).wake?.[i] ?? 7 + i * 4) * rand(0.95, 1.4); });
        const ghost = d.final ? 'stalker' : pick(kinds);
        phantom = { body: new Creature(ghost), mode: null, t: 0, owner: null };
        phantom.body.group.visible = false;
        world.add(phantom.body.group);
        if (guest.length) grudge = makeGrudge();
        audio.setBed(d.bed);
        for (const d of world.strays || []) if (d.bad) { d.g.visible = d.bad.g.visible = true; draw(clock); d.bad.g.visible = false; }
        draw(clock); // compile every shader now, while the screen is black
    });
    const latest = performance.now() + 15000; // a slow phone gets a longer look at the card, but not for ever
    const open = () => {
        if (audio.ctx && !audio.ready(must) && performance.now() < latest) { after(0.1, open); return; }
        const go = () => { $('card').classList.add('leaving'); audio.play('paper', { vol: 0.35 }); after(0.5, enter); };
        if (falls[id]) { go(); return; } // you have read it before you died
        setKeys($('card-go'), touchMode ? 'TAP TO GO IN' : '[E] or click to go in'); $('card-go').className = 'on'; noteRead = go;
    };
    after(falls[id] ? 4.4 : 3, open);
    const enter = () => {
        $('card').style.display = 'none';
        phase = 'play';
        if (id !== 'endless') fetchAhead(id + 1);
        hud(true);
        audio.surge();
        if (d.final) startEscape();
    };
}

function gainObjective() {
    count++;
    addScore(50);
    audio.pickup(true);
    const d = def();
    if (d.endless) {
        if (count > bestFuses) { bestFuses = count; store.set('best_fuses', count); }
        if (count >= sector * 5) nextSector();
        else showToast(`${sector * 5 - count} FUSES LEFT IN SECTOR ${sector}`);
        return;
    }
    const left = d.goal[1] - count;
    if (left > 0) {
        showToast(d.menu ? `${left} LEFT. ${d.menu[count - 1]}` : `${left} LEFT`, d.menu ? 2600 : 1900);
        if (Math.random() < (d.pace?.found ?? 0.65) && levelTime > (d.pace?.scare[0] || 0)) after(rand(0.9, 2.6), () => { if (bigScare(pick(['behind', 'face', 'rush']))) nextBig = rand(...(d.pace?.again || [26, 40])); });
    } else {
        showToast('...');
        after(1.3, startEscape);
    }
}

const MAX_MONSTERS = 14; // more than this and most computers cannot keep up
function nextSector() {
    if (sector >= 999) { finishSectors(); return; }
    sector++;
    if (sector > bestSector) { bestSector = sector; store.set('best_sector', sector); }
    audio.surge();
    team.forEach(p => { p.fx.glitch = 0.7; if (p.state === 'down') revive(p); });
    blackout = 1.6;
    addScore(200);
    bag.key = false; // everything is locked and filled again
    const loot = shuffle([...LOOT]);
    for (const u of world.usables) { if (u.drawer) { u.open = false; u.front.position.z = 0.29; u.loot = loot.pop(); } if (u.box) { u.open = false; u.lid.rotation.x = 0; } }
    for (let i = 0; i < 5 && hunters.length < MAX_MONSTERS; i++) spawnHunter(cast[hunters.length % 4]).grace = 5 + i * 2;
    hunters.forEach(h => h.body.setSize(1 + 0.85 * (1 - Math.exp(-(sector - 1) / 16))));
    if (sector % 3 === 0) after(2.5, () => { bloodMoon = 40; showToast('BLOOD MOON — THEY ARE ALL AWAKE', 4000, true); hunters.slice(0, 4).forEach((h, i) => after(i * 0.35, () => audio.scream(h.p.x, h.p.z, 1.4, h.kind))); });
    showToast(`SECTOR ${sector} — ${hunters.length} MONSTERS, BIGGER AND FASTER`, 3600);
}
function finishSectors() {
    endScreen('SECTOR 999', 'There is no sector 1000. The moon goes out.', [['Fuses', count], ['Time', fmt(levelTime)]], '#e2fbe9', 'GO AGAIN', 'endless');
}

// Kuchisake-onna's question: 0 = yes, 1 = no, 2 = so-so
function answer(choice) {
    const who = P.question.who;
    P.question = null;
    ui.question.style.display = 'none';
    if (choice === 2) { who.thinking = 12; showToast('"...SO-SO?" SHE HAS TO THINK ABOUT THAT. GO.', 2600); return; }
    if (who.body.mask) who.body.mask.visible = false; // off comes the mask
    P.shake = 0.7;
    if (choice === 0) audio.play('evenLikeThis', { out: audio.at(who.p.x, who.p.z, 1.7), vol: 2.4 }); else audio.scream(who.p.x, who.p.z, 1.2, 'kuchisake');
    if (choice === 0) { who.thinking = 2.2; showToast('"EVEN LIKE THIS?"', 2200, true); } else showToast('WRONG ANSWER', 1500, true);
}

// ---------- Helping a fallen partner ----------
function goDown(p) {
    if (grudge?.mode === 'kill') hideGrudge();
    p.state = 'down';
    p.glow = null;
    p.fx.fade = 0.72; p.fx.red = 0.6; p.fx.glitch = 0;
    p.cam.position.y = 0.45;
    p.cam.rotation.set(0.1, p.yaw, 1.2);
    haunt(p.ui['question-text'], 'YOU ARE DOWN');
    setKeys(p.ui['question-keys'], 'Your partner can help you up');
    p.ui.question.style.display = 'block';
    p.help = { x: p.cam.position.x, z: p.cam.position.z, hold: 3, noise: 6, text: () => p.state === 'down' ? 'HELP THEM UP' : null, use: () => revive(p) };
    world.usables.push(p.help);
}
function revive(p) {
    world.usables = world.usables.filter(u => u !== p.help);
    p.state = 'up'; p.death = null; p.stamina = 60; p.sanity = Math.max(p.sanity, 40); p.pitch = 0;
    p.fx.fade = 0; p.fx.red = 0;
    p.cam.fov = BASE_FOV;
    p.ui.question.style.display = 'none';
    p.ui.hud.style.display = 'flex';
    hunters.forEach(h => { if (dist2(h.p, p.cam.position) < 12) h.retreat(); });
}

function startEscape() {
    if (phase !== 'play') return;
    const d = def(), e = d.escape;
    vanish(false);
    team.forEach(p => { usePlayer(p); leaveLocker(); closeNote(); if (P.question) { P.question = null; ui.question.style.display = 'none'; } });
    escape = { left: e.time, total: e.time };
    const head = ease().start; hunters.forEach(h => { h.grace = clamp(h.grace, head - 2, head); }); // whatever was still asleep is awake now
    world.door.unlock();
    guide = world.field(world.door.x, world.door.z);
    if (audio.ctx) audio.fade(audio.sirenGain, e.dark ? 0.06 : 0.14);
    audio.surge(); audio.sting();
    if (e.dark) audio.play('powerDown', { vol: 0.9 });
    team.forEach(p => { p.shake = 0.7; p.fx.glitch = 0.7; p.ui.escape.style.display = 'block'; });
    showToast(e.text, 4000);
    for (let i = 0; i < (e.extra || 0); i++) { const h = spawnHunter(d.kinds[0]); h.grace = 2; }
    if (e.flood) world.water.visible = true;
    if (e.blood) { world.water.material.color.set(0x4a0505); world.water.material.opacity = 0.85; }
}

function leaveLevel() {
    phase = 'leaving';
    audio.quiet();
    audio.play('riser', { vol: 0.6 }); audio.play('slamHit', { vol: 0.8, delay: 1.5, rate: 0.7 });
    hud(false);
    team.forEach(p => { p.ui.escape.style.display = 'none'; p.ui.question.style.display = 'none'; if (p.state === 'down') p.state = 'up'; });
    const next = levelId + 1, final = def().final;
    falls[levelId] = 0;
    if (!final && next > unlocked) { unlocked = next; store.set('unlocked', next); }
    after(1.6, () => final ? finishGame() : beginLevel(next, true));
}
function finishGame() {
    if (runFromStart && (!bestRun || runTime < bestRun)) { bestRun = Math.floor(runTime); store.set('best_run', bestRun); }
    endScreen('YOU GOT OUT', 'The door opens. Stale air. Concrete. A roof too low to stand easily under, and a locked door at the far end.\nThere are five fuses in the dark.\n\nYou have been here before.',
        [['Run time', runFromStart ? fmt(runTime) : '—'], ['Best full run', bestRun ? fmt(bestRun) : '—'], ['Strays saved', savedPets]], '#e2fbe9', 'GO AGAIN', 0);
}

// ---------- Death ----------
function die(body, reason) {
    if (phase !== 'play' || P.state !== 'up') return;
    P.state = 'dying';
    fx.fade = 0;
    if (phantom && phantom.owner === P) vanish(false);
    closeNote();
    P.hidden = null; P.question = null;
    ui.question.style.display = 'none';
    if (body.mask) body.mask.visible = false;
    hunters.forEach(h => { if (h.body === body) h.busy = true; else if (!standing().length) h.body.group.visible = false; });
    ui['slats'].style.display = 'none'; ui['escape'].style.display = 'none'; ui['prompt'].style.display = 'none'; ui.hud.style.display = 'none';
    const g = body.group.position, from = clamp(dist2(g, pos), 0.6, 2);
    P.death = { body, reason, t: 0, from, look: P.yaw, yaw: Math.atan2(-(g.x - pos.x), -(g.z - pos.z)), hits: 0 };
    body.jaw = 0.3; body.reach = 1; body.twitch = [0, 0, 0];
    audio.quiet();
    audio.jumpscare(body.kind);
    P.death.last = !bag.bars && !standing().length; // nobody and nothing left to bring you back
    if (P.death.last) audio.caught();
    if (def().endless) {
        const t = Math.floor(levelTime);
        if (t > bestTime) { bestTime = t; store.set('best_time', t); }
    }
}
// What the last screen says. Some are only for the one that got you
const EPITAPHS = ['GRAVE MISTAKE', 'YOU GOT GHOSTED', 'WATT A WAY TO GO', 'REST IN PIECES', 'LIGHTS OUT', 'DEAD BATTERY', 'TOMB IT MAY CONCERN', 'OVER YOUR DEAD BODY', 'SCREAM ON, SCREAM OFF', 'BOO HOO', 'YOU DIED. RE-VOLT?', 'DYING TO MEET YOU'];
const OWN_EPITAPHS = {
    grudge: ['SHE HELD A GRUDGE', 'PEEK-A-BOO, YOU LOSE', 'BENT OUT OF SHAPE'], silbon: ['HE BLEW IT. YOU TOO', 'BAGGED AND TAGGED'], kuchisake: ['PRETTY DEAD', 'CUT SHORT'],
    mary: ['BLOODY HELL, MARY', 'BAD REFLECTION ON YOU'], smiling: ['DIED LAUGHING', 'GRIN AND BURY IT'], drowned: ['IN TOO DEEP', 'DEAD IN THE WATER'],
    still: ['STILL DEAD', 'DEAD STILL'], listener: ['DEAD QUIET', 'NOW HEAR DIES'], stalker: ['DEAD END', 'STALK ABOUT BAD LUCK']
};
let lastEpitaph = '';
function epitaph(kind) {
    const own = OWN_EPITAPHS[kind];
    return lastEpitaph = pick((own && Math.random() < 0.6 ? own : EPITAPHS).filter(t => t !== lastEpitaph));
}
// It grabs you, screams in your face, then bites
function updateDeath(dt) {
    const s = P.death, b = s.body;
    s.t += dt;
    const turn = s.yaw - P.yaw;
    P.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 22);
    P.pitch += (0.02 - P.pitch) * Math.min(1, dt * 18);
    b.animate(dt, 0, { reach: 1, jaw: s.t > 0.95 ? 1.5 : 1.05 });
    const near = s.t < 0.95 ? 0.44 + (s.from - 0.44) * Math.pow(1 - Math.min(1, s.t / 0.2), 2) : 0.44 - Math.min(1, (s.t - 0.95) / 0.16) * 0.27;
    faceCamera(b, near);
    P.glow.power = calm ? 1.5 : 1 + Math.random() * 1.3;
    flashlight.intensity = 0.25;
    P.shake = 1.2;
    fx.red = s.t > 0.95 ? 0.7 : 0.15;
    fx.glitch = 0.16;
    camera.fov += ((s.t > 0.95 ? 50 : 62) - camera.fov) * Math.min(1, dt * 14);
    if (!s.hits && s.t > 0.95) { s.hits = 1; const vol = s.last && audio.voice ? 0.4 : 1; audio.play('scream_' + b.kind, { vol: 1.3 * vol, rate: 0.8, wet: 0.2 }); audio.play('slamHit', { vol: 0.9 * vol }); }
    if (s.t > 1.22 && s.hits === 1) {
        s.hits = 2;
        fx.fade = 1; P.glow = null;
        const me = P;
        if (bag.bars) { // one more chance
            bag.bars--; saveBag();
            audio.play('crunch', { vol: 1.2, wet: 0.15 });
            after(1.6, () => secondChance(me));
            return;
        }
        if (standing().length) after(1.1, () => { hunters.forEach(h => { if (h.body === b) h.retreat(); }); goDown(me); });
        else audio.stopBed();
        audio.play('crunch', { vol: 1.2, wet: 0.15 });
        if (standing().length) return;
        const rows = def().endless ? [['Sector', `${sector} / 999`], ['Best sector', bestSector], ['Fuses', count], ['Best fuses', bestFuses], ['Time', fmt(levelTime)], ['Best time', fmt(bestTime)]]
            : [['Floor', def().floor], [def().final ? 'Distance' : def().goalName, def().final ? `${Math.round(clamp(-pos.z, 0, RUN_LENGTH))} m` : `${count} / ${def().goal[1]}`]];
        falls[levelId] = (falls[levelId] || 0) + 1;
        after(1.3, () => endScreen(epitaph(b.kind), s.reason, rows, '#ef4444', 'TRY AGAIN', levelId));
    }
}
let retryLevel = 0;
function endScreen(title, text, rows, color, button, next) {
    gameState = 'over';
    phase = 'card';
    team.forEach(p => { p.fx.fade = 1; p.ui.question.style.display = 'none'; });
    audio.quiet(); audio.stopBed();
    releaseKeys();
    document.exitPointerLock?.();
    hud(false);
    retryLevel = next;
    if (button === 'TRY AGAIN') audio.ending();
    haunt($('go-title'), title, 0.09); $('go-title').style.color = color;
    $('go-text').textContent = text;
    rows = [...rows, ['Score', score], ['Best score', bestScore]];
    // The numbers are typed on the tag that hangs from your toe. If you got out, it is your release paper
    const dead = button === 'TRY AGAIN', bodies = (parseInt(store.get('bodies', '0')) || 0) + (dead ? 1 : 0), now = new Date(), part = (cls, text = '') => { const e = document.createElement('div'); e.className = cls; e.textContent = text; return e; };
    if (dead) store.set('bodies', bodies);
    const head = part('tag-head'), fields = part('tag-fields'), field = (label, value, cls = '') => { const f = part('tag-field ' + cls); f.append(part('label', label), part('val', value)); fields.append(f); };
    head.append(part('tag-name', dead ? 'County morgue' : 'Release form'), part('tag-no', dead ? `Body no. ${bodies}` : 'Subject: alive'));
    if (dead) field('Cause of death', text, 'wide');
    if (dead) field('Time of death', now.toTimeString().slice(0, 5));
    rows.forEach(([l, v]) => field(l, v, l === 'Best score' && score > 0 && score >= bestScore ? 'record' : ''));
    fields.classList.toggle('many', rows.length > 5);
    $('go-text').hidden = dead;
    $('go-tag').replaceChildren(head, fields, part('tag-stamp', dead ? 'Deceased' : 'Released'));
    setTimeout(() => { if (gameState === 'over') audio.play('drum', { vol: 0.8, rate: 1.5 }); }, 1500); // the stamp comes down
    $('retry-btn').lastChild.data = button; // the last thing in it is its word
    $('gameover-screen').classList.remove('hidden');
}

// ---------- Lockers and notes ----------
function hideIn(spot) {
    if (escape) return;
    if (lockerTrap && phantom && !phantom.mode && !hunters.some(h => h.state === 'chase')) { // already occupied
        lockerTrap = false;
        audio.bang(spot.x, spot.z);
        slam();
        makeNoise(pos.x, pos.z, 16);
        return;
    }
    hunters.forEach(h => { h.sawHide = h.state === 'chase' && dist2(h.p, pos) < 11 && sees(h.p, pos); });
    P.hidden = spot;
    P.yaw = spot.yaw; P.pitch = 0;
    pos.x = spot.x; pos.z = spot.z;
    audio.play('locker', { vol: 0.6 });
    ui['slats'].style.display = 'block';
    showToast(`HIDDEN — ${useKey()} TO LEAVE`, 1500);
}
function leaveLocker() {
    if (!P.hidden) return;
    P.hidden = null;
    hunters.forEach(h => { h.sawHide = false; });
    world.push(pos, RADIUS);
    audio.play('locker', { vol: 0.5, rate: 1.1 });
    ui['slats'].style.display = 'none';
}
function readNote(text) {
    P.noteOpen = true;
    ui['note-text'].textContent = text;
    setKeys(ui.note.querySelector('small'), `${useKey()} put it down`);
    ui['note'].style.display = 'block';
    audio.play('paper', { vol: 0.35 });
}
function closeNote() { P.noteOpen = false; ui['note'].style.display = 'none'; }

// ---------- HUD ----------
function hud(on) { document.body.classList.toggle('playing', on); if (!on) resetTouch(); everyone.forEach(p => { p.ui.hud.style.display = on && p.state !== 'down' ? 'flex' : 'none'; p.ui.crosshair.style.display = on ? 'block' : 'none'; }); }
function nearestGoal() {
    let best = null, bestD = Infinity;
    const list = [...world.pickups.filter(p => p.goal), ...world.usables.filter(u => u.goal && !u.done)];
    for (const p of list) { const d = dist2(p, pos); if (d < bestD) { bestD = d; best = p; } }
    return best ? bestD : world.door ? dist2(world.door, pos) : Infinity;
}
function updateHud() {
    const d = def();
    const got = d.endless ? count - (sector - 1) * 5 : count, goal = d.endless ? 5 : d.final ? 0 : d.goal[1];
    ui['hud-level'].textContent = d.endless ? `SECTOR ${sector} / 999` : `${d.floor} · ${d.name}`;
    ui['hud-obj'].textContent = d.final ? 'RUN' : escape && !d.endless ? 'REACH THE EXIT' : `${d.endless ? 'FUSES' : d.goalName} ${got} / ${goal}`;
    const pips = ui['hud-pips'];
    if (pips.childElementCount !== goal) pips.replaceChildren(...Array.from({ length: goal }, () => document.createElement('i')));
    [...pips.children].forEach((p, i) => p.classList.toggle('on', i < got));
    ui['bag-coins'].textContent = bag.coins; ui['bag-bars'].textContent = bag.bars;
    ui['bag-bars-box'].hidden = !bag.bars; ui['bag-key'].hidden = !bag.key;
    ui['hud-score'].textContent = score ? `${score} PTS` : '';
    ui['hud-extra'].textContent = d.endless ? bloodMoon > 0 ? `BLOOD MOON ${Math.ceil(bloodMoon)}s` : `${hunters.length} MONSTERS` : world.toSave ? `STRAYS ${world.saved}/${world.toSave}` : '';
    if (gun && gun.who === P.id) ui['hud-extra'].textContent += `${ui['hud-extra'].textContent ? ' · ' : ''}${gun.left ? `${gun.left} BULLET${gun.left > 1 ? 'S' : ''}` : 'EMPTY GUN'}`;
    ui['timer-hud'].textContent = fmt(d.endless ? levelTime : runTime);
    const order = ['UNSEEN', 'SEARCHING', 'KEEP LOOKING', 'IT IS MOVING', 'IT IS LOOKING AT YOU', 'HUNTED'];
    const threat = P.hidden && !hunters.some(h => h.sawHide) ? 'HIDDEN' : order[Math.max(0, ...hunters.map(h => order.indexOf(h.threat)))];
    const level = Math.max(0, order.indexOf(threat));
    ui['hud-threat-text'].textContent = threat;
    ui['hud-threat'].style.setProperty('--open', [0.06, 0.4, 0.6, 0.85, 1.1, 1.1][level]);
    ui['hud-threat'].className = 'hud-threat' + (level > 2 ? ' seen' : level ? ' near' : '');
    const bars = clamp(Math.ceil(5 - nearestGoal() / 9), 0, 5);
    ui['hud-signal'].querySelectorAll('i').forEach((b, i) => b.classList.toggle('on', i < bars));
    const meter = (name, full, low) => { ui[name + '-box'].classList.toggle('full', full); ui[name + '-box'].classList.toggle('low', low); };
    meter('stamina', P.stamina > 99 && !P.cold && !d.final, P.tired);
    ui['stamina-fill'].style.width = `${P.stamina}%`;
    ui['stamina-state'].textContent = d.final ? 'ADRENALINE' : P.cold > 0 ? `COLD DRINK ${Math.ceil(P.cold)}s` : P.tired ? 'EXHAUSTED' : '';
    meter('sanity', P.sanity > 99, P.sanity < 30);
    ui['sanity-fill'].style.width = `${P.sanity}%`;
    ui['sanity-state'].textContent = P.sanity <= 0 ? 'IT HEARS YOU' : `${Math.ceil(P.sanity)}%`;
    meter('battery', false, P.battery < 20);
    for (let i = 0; i < 3; i++) ui['cell' + i].style.width = `${clamp(P.battery * 3 - i * 100, 0, 100)}%`; // three cells, emptied one after another
    ui['battery-pct'].textContent = P.battery <= 0 ? 'EMPTY' : P.light ? '' : 'OFF';
    if (!escape) return;
    ui['escape-label'].textContent = d.final ? 'DO NOT LOOK BACK' : 'ESCAPE';
    ui['escape-time'].textContent = Math.max(0, escape.left).toFixed(1);
    const cell = world.nearestCell(pos.x, pos.z), to = world.follow(guide, pos.x, pos.z, 7);
    ui['escape-dist'].textContent = `EXIT ${Math.max(0, guide[cell] ?? 0)} m`;
    if (to) {
        const f = forward(), dx = to.x - pos.x, dz = to.z - pos.z;
        ui['escape-arrow'].style.transform = `rotate(${Math.atan2(-dx * f.z + dz * f.x, dx * f.x + dz * f.z)}rad)`;
    }
}

// ---------- Lights ----------
const lampColor = new THREE.Color(), RED = new THREE.Color(0xff2010);
function updateLamps(dt) {
    const e = escape && def().escape;
    world.fixtures.forEach((f, i) => {
        f.out -= dt;
        let v = f.mode === 'dead' ? 0 : 1;
        if (f.mode === 'flicker') v = calm ? 0.7 + 0.3 * Math.sin(clock * 1.5 + f.seed) : noise3(clock * 7, f.seed, 0) > 0.42 ? 1 : 0.12;
        // lamps falter as something walks underneath. Watch the lights and you can follow it
        if (v && hunters.some(h => h.grace <= 0 && !h.busy && Math.hypot(h.p.x - f.x, h.p.z - f.z) < 6)) v = calm ? 0.35 : noise3(clock * 13, f.seed, 3) > 0.52 ? 0.9 : 0.06;
        if (f.out > 0 || (blackout > 0 && !f.always)) v = 0;
        lampColor.copy(f.color);
        if (e && !f.always) {
            if (e.dark) v = 0;
            else { v = Math.max(v, 0.3) * (calm ? 0.8 : 0.55 + 0.45 * Math.sin(clock * 5 + f.x * 0.2)); lampColor.lerp(RED, 0.85); }
        }
        if (bloodMoon > 0) lampColor.lerp(RED, 0.85);
        f.level += (v - f.level) * Math.min(1, dt * 25);
        lampColor.multiplyScalar(0.05 + f.level * 0.95);
        world.panels.setColorAt(i, lampColor);
    });
    world.panels.instanceColor.needsUpdate = true;
}
// Give the few real lights to the lamps nearest this player
function aimLamps() {
    const e = escape && def().escape;
    const litLamps = world.fixtures.map(f => [Math.hypot(f.x - pos.x, f.z - pos.z), f]).filter(q => q[1].mode !== 'dead').sort((a, b) => a[0] - b[0]);
    const cut = litLamps[lamps.length] ? litLamps[lamps.length][0] : Infinity;
    lamps.forEach((l, i) => {
        const q = litLamps[i];
        if (!q) { l.intensity = 0; return; }
        const f = q[1];
        l.position.set(f.x, f.y - 0.25, f.z);
        l.color.copy(f.color);
        if ((e || bloodMoon > 0) && !f.always) l.color.lerp(RED, 0.85);
        l.distance = f.range;
        l.intensity = f.power * f.level * clamp((cut - q[0]) / 3, 0, 1); // fade before handing over to the next lamp
    });
}

// ---------- One step of the game ----------
function updatePlayer(dt) {
    const d = def();
    const two = team.length > 1, on = (...codes) => codes.some(c => keys[c]) ? 1 : 0;
    let fwd, str, run, crouching;
    if (P.id) { // player 2 steers with the arrow keys
        fwd = on('ArrowUp') - on('ArrowDown'); str = 0;
        run = on('ShiftRight'); crouching = on('Slash') > 0;
        const turn = on('ArrowLeft') - on('ArrowRight');
        P.turn = (P.turn || 0) + (turn * 2.5 - (P.turn || 0)) * Math.min(1, dt * 12);
        P.yaw += P.turn * dt;
        if (P.hidden) keepInLocker();
    } else {
        fwd = on('KeyW', ...(two ? [] : ['ArrowUp'])) - on('KeyS', ...(two ? [] : ['ArrowDown']));
        str = on('KeyD', ...(two ? [] : ['ArrowRight'])) - on('KeyA', ...(two ? [] : ['ArrowLeft']));
        if (stick.x || stick.y) { fwd = -stick.y; str = stick.x; }
        run = on('ShiftLeft', ...(two ? [] : ['ShiftRight'])); crouching = on('KeyC') > 0;
    }
    if (d.final) crouching = false;
    if (P.air > 0 || P.fall > 0) { // jumping
        P.air += P.fall * dt; P.fall -= 13.5 * dt;
        const top = (d.roof || 9) - EYE - 0.3; // mind your head
        if (P.air > top) { P.air = top; P.fall = Math.min(P.fall, 0); }
        if (P.air <= 0) { P.air = 0; P.fall = 0; audio.step(d.step, 0.9); makeNoise(pos.x, pos.z, 13); ripple(pos.x, pos.z, 1.8); }
    }
    P.crouch += ((crouching && !P.hidden ? 1 : 0) - P.crouch) * Math.min(1, dt * 9);
    P.moving = !P.hidden && (fwd !== 0 || str !== 0);
    P.running = P.moving && !crouching && !P.tired && Boolean(run);
    P.noise = !P.moving ? 0 : crouching ? 0 : P.running ? 25 : d.step === 'metal' ? 10 : 8;
    if (P.moving) {
        const wade = (d.step === 'water' ? 0.92 : 1) * (1 - 0.32 * clamp(flood, 0, 1));
        const step = (P.running ? RUN : crouching ? CREEP : WALK) * wade * dt / Math.hypot(fwd, str);
        pos.x += (str * Math.cos(P.yaw) - fwd * Math.sin(P.yaw)) * step;
        pos.z += (-str * Math.sin(P.yaw) - fwd * Math.cos(P.yaw)) * step;
        world.push(pos, RADIUS, P.air);
        const last = Math.floor(P.bob / Math.PI);
        P.bob += dt * (P.running ? 12 : crouching ? 5 : 8);
        if (Math.floor(P.bob / Math.PI) !== last && !P.air) {
            const wet = inPuddle();
            audio.step(flood > 0.1 ? 'water' : wet || d.step, P.running ? 0.85 : crouching ? 0.12 : 0.38);
            ripple(pos.x, pos.z, wet ? 0.6 : 1, wet ? 0.02 : undefined);
        }
    }
    P.cold = Math.max(0, P.cold - dt);
    if (d.final || P.cold > 0) P.stamina = 100;
    else if (P.running) { P.stamina = Math.max(0, P.stamina - 14 * dt); if (!P.stamina) { P.tired = true; audio.play('gasp', { vol: 0.4 }); } }
    else { P.stamina = Math.min(100, P.stamina + (P.moving ? 9 : 16) * dt); if (P.stamina >= 35) P.tired = false; }

    if (P.light && !d.final) {
        P.battery = Math.max(0, P.battery - 0.6 * dt);
        if (!P.battery) { P.light = false; audio.click(); showToast('FLASHLIGHT DEAD — FIND A BATTERY', 2600); }
    }
    if (P.air === 0) world.push(pos, RADIUS);
    aimLamps();
    // Sanity: the dark and the things in it wear you down, light brings you back
    const lit = lamps.reduce((s, l) => s + (Math.hypot(l.position.x - pos.x, l.position.z - pos.z) < l.distance * 0.6 ? l.intensity : 0), 0);
    let drain = lit > 0.4 ? -0.5 : P.light ? 0.28 : 1.1;
    for (const h of hunters) if (h.grace <= 0 && dist2(h.p, pos) < 8 && sees(h.p, pos)) drain += 1.6; // you cannot see it, but some part of you knows
    if (!d.final) P.sanity = clamp(P.sanity - drain * dt, 0, 100);
}

function updateUse(dt) {
    let best = null, bestD = 1.75;
    if (!P.hidden && !P.noteOpen) for (const u of world.usables) {
        const d = dist2(u, pos);
        if (d < bestD && (d < 0.5 || facing(u) > 0.5) && u.text()) { best = u; bestD = d; }
    }
    if (best !== P.holdTarget) { P.holdTarget = best; P.holdTime = 0; }
    ui['prompt'].style.display = best ? 'block' : 'none';
    if (!best) return;
    setKeys(ui['prompt-text'], best.shop ? best.text() : `${useKey(best.hold ? 'HOLD ' : '')} ` + best.text());
    ui['hold-track'].style.display = best.hold ? 'block' : 'none';
    if (!best.hold) return;
    if (keys[P.id ? 'Enter' : 'KeyE']) {
        if (Math.floor(P.holdTime * 3) !== Math.floor((P.holdTime + dt) * 3)) { makeNoise(best.x, best.z, best.noise); if (best.turning) { if (P.holdTime < 0.05) P.holdSound = audio.play('valve', { vol: 0.6 }); } else if (!best.soft) audio.play('bones', { vol: 0.3, rate: 0.6 }); }
        P.holdTime += dt;
        if (best.turning) best.turning(dt);
        if (P.holdTime >= best.hold) { P.holdTime = 0; best.use(); }
    } else P.holdTime = Math.max(0, P.holdTime - dt * 2);
    if (P.holdSound && !keys[P.id ? 'Enter' : 'KeyE']) { audio.fade(P.holdSound.g, 0, 0.05); P.holdSound = null; }
    ui['hold-fill'].style.width = `${clamp(P.holdTime / best.hold, 0, 1) * 100}%`;
}
function pressUse() {
    if (P.noteOpen) { closeNote(); return; }
    if (P.hidden) { leaveLocker(); return; }
    if (P.holdTarget && !P.holdTarget.hold && P.holdTarget.text()) P.holdTarget.use();
}

function updatePickups(dt) {
    for (const item of [...world.pickups]) {
        const m = item.mesh;
        m.rotation.y += dt * 1.6 / team.length;
        m.position.y = 1 + Math.sin(clock * 2.4 + item.x) * 0.08;
        if (dist2(item, pos) > 1.3) continue;
        if (item.type === 'battery') { if (P.battery > 97) continue; if (!P.battery) P.light = true; P.battery = Math.min(100, P.battery + 33.4); audio.pickup(false); showToast('BATTERY +1 CELL'); }
        if (item.type === 'water') { if (P.sanity > 97) continue; P.sanity = Math.min(100, P.sanity + 40); audio.play('swallow', { vol: 0.6 }); showToast('ALMOND WATER — SANITY +40%'); }
        if (def().endless) { // endless items come back somewhere else
            const free = world.spots.filter(s => dist2(s, pos) > 12 && !world.pickups.some(p => dist2(p, s) < 1)), s = pick(free.length ? free : world.spots);
            Object.assign(item, s);
            m.position.set(s.x, 1, s.z);
        } else { world.group.remove(m); world.pickups.splice(world.pickups.indexOf(item), 1); }
        if (item.goal) gainObjective();
    }
}

function updateDirector(dt) {
    const d = def();
    if (escape) {
        escape.left -= dt;
        const gone = 1 - escape.left / escape.total;
        if (d.escape.flood) {
            flood = clamp(gone * 1.35, 0, 1);
            world.water.position.y = -0.1 + gone * 1.72;
        }
        if (Math.random() < dt * 0.5) { P.shake = Math.max(P.shake, 0.4); audio.bang(pos.x + rand(-12, 12), pos.z + rand(-12, 12), 0.7); }
        escape.at = escape.at || -rand(55, 185); // never twice at the same place
        if (d.final && !escape.ghost && pos.z < escape.at) { // something steps out ahead
            escape.ghost = true;
            const g = phantom.body.group;
            phantom.owner = P;
            g.position.set(0, 0, pos.z - 17); g.rotation.y = 0; g.visible = true;
            phantom.mode = 'rush'; phantom.t = 0;
            audio.scream(0, pos.z - 17, 1.4, phantom.body.kind);
        }
        if (escape.left <= 0) { standing().forEach((p, i) => { usePlayer(p); die((hunters.filter(h => !h.busy)[0] || phantom).body, d.escape.flood ? 'The water reached the ceiling.' : 'Too slow.'); }); return; }
        if (standing().some(p => dist2(world.door, p.cam.position) < 1.35)) leaveLevel();
        return;
    }
    if (bloodMoon > 0) {
        bloodMoon -= dt;
        if (Math.random() < dt * 0.4) { const h = pick(hunters); h.hear(pos.x, pos.z, 45); }
    }
    if (d.kinds[0] === 'still') {
        nextBlackout -= dt;
        if (nextBlackout <= 0) { blackout = rand(2.2, 3.6); nextBlackout = rand(20, 34); audio.play('powerDown', { vol: 0.8 }); audio.hush(blackout); if (Math.random() < 0.4) P.flashFail = 1.1; }
    }
    const nerves = 0.55 + P.sanity / 220;
    nextSmall -= dt;
    if (nextSmall <= 0) { nextSmall = rand(9, 18) * nerves; smallScare(); }
    nextBig -= dt;
    if (nextBig <= 0) nextBig = bigScare(pick(['stand', 'stand', 'rush', 'behind', 'face'])) ? rand(...(d.pace?.again || [28, 48])) * (d.pace ? 1 : nerves) : 3;
}

function updateSound(dt) { // both players share the speakers, so it follows the first one still standing
    const near = hunters.filter(h => !h.busy).sort((a, b) => dist2(a.p, pos) - dist2(b.p, pos))[0], hunted = hunters.some(h => h.state === 'chase');
    if (!audio.ctx) return;
    audio.listen(pos.x, pos.y, pos.z, P.yaw);
    audio.follow(hunters);
    audio.ambient(dt);
    const close = near ? clamp(1 - (dist2(near.p, pos) - 2) / 18, 0, 1) : 0;
    audio.music(dt, 43.65 * Math.pow(2, (def().bed.notes[0] % 7) / 12), Math.max(close, bloodMoon > 0 ? 0.6 : 0, phantom?.mode ? 0.45 : 0), hunted || Boolean(escape)); // every level in its own key
    audio.body(dt, { tired: P.tired, scared: close, hidden: P.hidden, sanity: P.sanity });
    audio.glide(audio.chaseGain, 'gain', hunted ? 0.04 + close * 0.1 : 0, 0.4);
}
function drawHeart() {
    const can = ui['heart-line'], box = ui['heart-box'], c = can.getContext('2d'), n = P.trace.length, w = can.width, h = can.height, hump = (at, wide, tall) => tall * Math.exp(-(((P.beat - at) / wide) ** 2)), fast = P.bpm > 118;
    P.trace.copyWithin(0, 1);
    P.trace[n - 1] = P.state !== 'up' ? 0 : hump(0.02, 0.014, -0.22) + hump(0.06, 0.018, 1) + hump(0.105, 0.018, -0.42) + hump(0.24, 0.04, 0.24);
    c.clearRect(0, 0, w, h);
    c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = fast ? '#ff3b26' : P.bpm > 92 ? '#ffb52e' : '#e8d5b5';
    c.beginPath();
    for (let i = 0; i < n; i++) c.lineTo(i / (n - 1) * (w - 8) + 2, h * (0.62 - P.trace[i] * 0.52));
    c.stroke();
    c.fillStyle = c.strokeStyle; c.beginPath(); c.arc(w - 6, h * (0.62 - P.trace[n - 1] * 0.52), 4.5, 0, Math.PI * 2); c.fill();
    box.style.setProperty('--thump', Math.exp(-P.beat * 9).toFixed(2));
    box.classList.toggle('near', P.bpm > 92 && !fast); box.classList.toggle('seen', fast);
    ui['heart-bpm'].textContent = Math.round(P.bpm);
}
function updateAtmosphere(dt) {
    const nearD = Math.min(Infinity, ...hunters.filter(h => !h.busy).map(h => dist2(h.p, pos)));
    const danger = clamp(1 - (nearD - 2) / 20, 0, 1);
    ui['danger-vignette'].style.opacity = (danger * 0.5).toFixed(2);
    updateHints(dt);
    updateClaws(dt, Math.min(Infinity, ...hunters.filter(h => !h.busy && h.grace <= 0).map(h => dist2(h.p, pos))));
    // The heart: calm at 65, near 180 with something at your heels. It races at once and settles slowly
    const up = P.state === 'up', want = !up ? 0 : Math.min(182, 64 + danger * 46 + (hunters.some(h => h.state === 'chase' && !h.busy) ? 44 : 0) + (escape ? 40 : 0) + (P.running ? 18 : 0) + (1 - P.sanity / 100) * 20 + (phantom?.mode || grudge?.mode === 'rush' ? 26 : 0));
    P.bpm += (want - P.bpm) * Math.min(1, dt * (want > P.bpm ? 0.9 : up ? 0.16 : 3));
    P.heart -= dt; P.beat += dt;
    if (up && P.heart <= 0) {
        P.heart = 60 / Math.max(50, P.bpm); P.beat = 0;
        const loud = Math.max(danger, (P.bpm - 88) / 90);
        if (loud > 0.05) audio.heartbeat(0.12 + Math.min(1, loud) * 0.35);
    }
    drawHeart();
    const mad = 1 - P.sanity / 100;
    fx.warp = mad * mad * 0.9;
    fx.desat = mad * 0.55;
    fx.glitch = Math.max(danger > 0.75 ? 0.07 : 0, fx.glitch - dt * 1.6);
    fx.fade = Math.max(0, fx.fade - dt * 1.2);
    fx.red = Math.max(0, fx.red - dt); if (!def().final) fx.white = Math.max(0, fx.white - dt * 3);
}

function updateCamera(dt) {
    P.shake = Math.max(0, P.shake - dt * 1.7);
    const s = P.shake * P.shake * 0.05;
    camera.rotation.set(P.pitch + rand(-s, s), P.yaw + rand(-s, s), rand(-s, s));
    if (P.state === 'down') return;
    if (P.state === 'up') pos.y = EYE + P.air - P.crouch * 0.75 + Math.sin(P.bob * 2) * 0.045 * (1 - P.crouch * 0.6);
    if (phase === 'play' && P.state === 'up') {
        const want = (P.running ? RUN_FOV : BASE_FOV) + (camera.aspect < 0.8 ? 14 : 0); // an upright phone sees too little to the sides
        camera.fov += (want - camera.fov) * Math.min(1, dt * 8);
        // The hand holding the light lags behind the eyes
        P.lookX *= Math.exp(-dt * 9); P.lookY *= Math.exp(-dt * 9);
        flashlight.target.position.set(clamp(P.lookX, -3, 3) + Math.sin(P.bob) * 0.12, clamp(P.lookY, -2, 2) + Math.sin(P.bob * 2) * 0.1, -10);
        P.flashFail -= dt;
        // The eye adapts: turn the beam down on near things so they do not wash out to white
        const f = forward();
        let ahead = 11;
        for (let i = 1; i < 11; i++) if (!world.clear(pos.x, pos.z, pos.x + f.x * i, pos.z + f.z * i)) { ahead = i; break; }
        P.exposure += (clamp(ahead / 11, 0.3, 1) - P.exposure) * Math.min(1, dt * 6);
        const weak = (P.battery < 15 || blackout > 0 || (!calm && hunters.some(h => h.grace <= 0 && dist2(h.p, pos) < 6))) && Math.random() < 0.14;
        const dark = !P.light && P.state === 'up';
        P.eyes = clamp((P.eyes || 0) + (dark ? dt / 1.5 : -dt / 0.25), 0, 1);
        flashlight.angle = dark ? 1.05 : Math.PI / 5.6; flashlight.penumbra = dark ? 1 : 0.5; flashlight.distance = dark ? 17 : 60; // off, it stands in for the little light there is, wide and blue
        flashlight.color.set(dark ? 0x6f98ff : relicCount() === RELICS.length ? 0xffc45a : 0xfff4dc);
        flashlight.intensity = dark ? 0.42 * P.eyes : P.flashFail > 0 ? 0 : weak ? 0.9 : 3.3 * P.exposure;
    }
    camera.updateProjectionMatrix();
}

function tick(dt) {
    clock += dt;
    const due = queue.filter(q => q.at <= clock);
    if (due.length) { queue = queue.filter(q => q.at > clock); for (const q of due) q.fn(); }
    if (gameState !== 'playing') return;
    if (phase === 'play' && hushed) { // in there, nothing else exists
        for (const p of standing()) { usePlayer(p); updatePlayer(dt); if (hushed) updateUse(dt); }
        if (hushed) updateQuiet(dt);
    } else if (phase === 'play') {
        levelTime += dt; runTime += dt;
        blackout -= dt;
        for (const p of standing()) { usePlayer(p); updatePlayer(dt); updateUse(dt); updatePickups(dt); }
        if (phantom && phantom.mode && phantom.owner.state === 'up') { usePlayer(phantom.owner); updatePhantom(dt); }
        if (grudge && grudge.mode && grudge.mode !== 'kill' && grudge.owner.state === 'up') { usePlayer(grudge.owner); updateGrudge(dt); }
        else if (grudge?.mode && grudge.mode !== 'kill') hideGrudge();
        for (const h of hunters) { // each one goes for whoever is closest
            const up = standing();
            if (phase !== 'play' || !up.length) break;
            usePlayer(up.reduce((a, b) => dist2(h.p, b.cam.position) < dist2(h.p, a.cam.position) ? b : a));
            h.update(dt);
        }
        updateGun(dt);
        if (standing().length && phase === 'play') {
            usePlayer(pick(standing()));
            updateDirector(dt);
            if (grudge && !grudge.mode && phase === 'play') waitForGrudge(dt);
        }
        for (const p of standing()) { usePlayer(p); updateAtmosphere(dt); updateHud(); }
        if (standing().length) { usePlayer(standing()[0]); updateSound(dt); }
        for (const p of team) if (p.state === 'dying') { usePlayer(p); updateDeath(dt); if (gameState !== 'playing') return; }
    }
    if (phase === 'card') return;
    updateLamps(dt);
    for (const p of team) {
        usePlayer(p);
        if (phase === 'leaving') {
            if (def().final) fx.white = Math.min(1, fx.white + dt * 0.9);
            else { fx.glitch = Math.min(1, fx.glitch + dt * 1.5); fx.fade = Math.min(1, fx.fade + dt * 0.7); }
        }
        updateCamera(dt);
        p.body.position.set(pos.x, p.state === 'down' ? 0.2 : P.air - P.crouch * 0.5, pos.z);
        p.body.rotation.set(p.state === 'down' ? -1.45 : 0, P.yaw, 0);
    }
    usePlayer(team[0]);
    updateAir(dt);
}

// ---------- Input ----------
function releaseKeys() { for (const code in keys) keys[code] = false; }
const upright = matchMedia('(orientation: portrait)');
let turning = false, uprightOk = false; // waiting for the phone to be turned, and: the player would rather not
function startTouch() {
    if (!turning) return;
    turning = false;
    $('rotate-screen').classList.add('hidden');
    onLocked();
}
upright.addEventListener('change', () => { if (!upright.matches) startTouch(); });
$('upright-btn').onclick = () => { uprightOk = true; startTouch(); };
function lockPointer() {
    audio.init();
    if (touchMode) { // a finger has no pointer to capture, so play starts at once, full screen where the phone allows it
        if (turning) return;
        turning = true;
        const el = document.documentElement;
        const full = el.requestFullscreen && !document.fullscreenElement ? el.requestFullscreen({ navigationUI: 'hide' }) : Promise.resolve();
        // Android can turn the picture by itself. An iPhone cannot, so there the player is shown how to turn the phone
        const turned = full.then(() => screen.orientation?.lock?.('landscape')).then(() => new Promise(r => setTimeout(r, 300))).catch(() => {});
        if (!upright.matches || uprightOk) { startTouch(); return; }
        Promise.race([turned, new Promise(r => setTimeout(r, 1500))]).then(() => {
            if (!turning) return; // it has turned by now, and play has begun
            if (!upright.matches) { startTouch(); return; }
            haunt($('rotate-title'), 'TURN YOUR PHONE', 0.05);
            $('rotate-screen').classList.remove('hidden');
        });
        return;
    }
    const request = document.body.requestPointerLock(); // newer browsers return a promise
    if (request && request.catch) request.catch(() => {});
}
document.addEventListener('pointerlockerror', () => showToast('MOUSE NOT CAPTURED — WAIT A SECOND, THEN CLICK AGAIN', 2500)); // Chrome refuses for about a second after ESC
function onLocked() {
    gameState = 'playing';
    audio.setMuted(false);
    ['title-screen', 'pause-screen', 'gameover-screen'].forEach(id => $(id).classList.add('hidden'));
    if (pending !== null) { const id = pending; pending = null; audio.quiet(); beginLevel(id); } else hud(phase === 'play');
}
document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === document.body) onLocked();
    else pauseGame();
});
function pauseGame() {
    if (gameState !== 'playing') return;
    gameState = 'paused';
    audio.setMuted(true);
    releaseKeys();
    hud(false);
    $('pause-screen').classList.remove('hidden');
}
document.addEventListener('visibilitychange', () => { if (document.hidden && touchMode) pauseGame(); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && touchMode) pauseGame(); }); // the phone's back gesture
function keepInLocker() { const off = P.yaw - P.hidden.yaw; P.yaw = P.hidden.yaw + clamp(Math.atan2(Math.sin(off), Math.cos(off)), -0.7, 0.7); }
function look(dx, dy) { // in mouse pixels
    if (gameState !== 'playing' || phase !== 'play') return;
    usePlayer(everyone[0]);
    if (P.state !== 'up') return;
    P.yaw -= dx * 0.0022;
    P.pitch = clamp(P.pitch - dy * 0.0022, -1.45, 1.45);
    if (P.hidden) keepInLocker();
    P.lookX = clamp(P.lookX + dx * 0.012, -3, 3); P.lookY = clamp(P.lookY - dy * 0.012, -2, 2);
}
document.addEventListener('mousemove', e => { if (!touchMode) look(e.movementX, e.movementY); });
addEventListener('keydown', e => { if (!e.repeat) press(e); });
function press(e) { // a real key, or a touch button standing in for one
    keys[e.code] = true;
    if (e.code === 'KeyM') { setMusic(!audio.musicOn); showToast(audio.musicOn ? 'MUSIC ON' : 'MUSIC OFF'); }
    if (e.code === 'KeyV') setLines($('scanlines').classList.contains('off'));
    if (noteRead && ['KeyE', 'Enter', 'Space'].includes(e.code)) { e.preventDefault?.(); readOn(); return; }
    if (gameState !== 'playing' || phase !== 'play') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'Slash', 'Enter'].includes(e.code)) e.preventDefault?.();
    const second = team.length > 1 && ['Enter', 'Period', 'Comma', 'Digit8', 'Digit9', 'Digit0'].includes(e.code);
    usePlayer(everyone[second ? 1 : 0]);
    if (P.state !== 'up') return;
    if (P.question) { const a = (second ? ['Digit8', 'Digit9', 'Digit0'] : ['Digit1', 'Digit2', 'Digit3']).indexOf(e.code); if (a >= 0) answer(a); }
    else if (P.holdTarget && P.holdTarget.shop) { const a = (second ? ['Digit8', 'Digit9'] : ['Digit1', 'Digit2']).indexOf(e.code); if (a >= 0) buy(a); }
    if (e.code === (team.length > 1 && gun?.who === 1 ? 'KeyL' : 'Fire')) { const me = P; if (gun) usePlayer(everyone[gun.who]); if (P.state === 'up') shoot(); usePlayer(me); }
    if (e.code === (second ? 'Comma' : 'KeyF') && P.battery > 0) { P.light = !P.light; audio.click(); boyLight(); }
    if (e.code === (second ? 'Enter' : 'KeyE')) pressUse();
    if (e.code === (second ? 'Period' : 'Space') && !P.air && !P.hidden && P.stamina > 6) { P.air = 0.01; P.fall = 5.2; if (!def().final) P.stamina -= 6; }
}
addEventListener('mousedown', e => { if (e.button === 0 && !touchMode && document.pointerLockElement && gun?.who === 0) press({ code: 'Fire' }); });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', releaseKeys);
addEventListener('resize', resize);

// ---------- Touch: left half of the screen walks, right half looks, buttons stand in for keys ----------
function setTouch(on) { touchMode = on; document.body.classList.toggle('touch', on); }
setTouch(touchMode);
document.addEventListener('pointerdown', e => { if (gameState !== 'playing') setTouch(e.pointerType !== 'mouse'); }, true);
const lookFinger = { id: null, x: 0, y: 0 }, STICK = 48; // how far the knob travels, in pixels
function moveStick(e) {
    const dx = e.clientX - stick.cx, dy = e.clientY - stick.cy, d = Math.hypot(dx, dy), k = d > STICK ? STICK / d : 1;
    [stick.x, stick.y] = d < 9 ? [0, 0] : [dx / d, dy / d]; // a small dead zone, so a resting thumb makes no footsteps
    $('stick-knob').style.transform = `translate(${dx * k}px, ${dy * k}px)`;
}
function dropStick() {
    stick.id = null; stick.x = stick.y = 0;
    $('stick').classList.remove('on'); $('stick').style.cssText = ''; $('stick-knob').style.transform = '';
}
function resetTouch() {
    dropStick(); lookFinger.id = null;
    document.querySelectorAll('#touch [data-toggle]').forEach(b => toggleKey(b, false));
    document.querySelectorAll('#touch [data-key]').forEach(b => { b.classList.remove('down'); keys[b.dataset.key] = false; });
}
function toggleKey(b, on) { b.setAttribute('aria-pressed', on); keys[b.dataset.toggle] = on; }
$('touch-pad').addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.clientX < innerWidth * 0.45) {
        if (stick.id !== null) return;
        const s = $('stick'), r = s.offsetWidth / 2; // the stick comes to wherever the thumb lands
        stick.id = e.pointerId; stick.cx = e.clientX; stick.cy = e.clientY;
        s.classList.add('on'); s.style.cssText = `left:${e.clientX - r}px;top:${e.clientY - r}px;bottom:auto`;
    } else if (lookFinger.id === null) Object.assign(lookFinger, { id: e.pointerId, x: e.clientX, y: e.clientY, from: e.clientX, at: e.timeStamp });
    else return;
    e.target.setPointerCapture(e.pointerId);
});
$('touch-pad').addEventListener('pointermove', e => {
    if (e.pointerId === stick.id) moveStick(e);
    else if (e.pointerId === lookFinger.id) {
        const dx = e.clientX - lookFinger.x, fast = clamp(Math.abs(dx) / Math.max(4, e.timeStamp - lookFinger.at) - 0.35, 0, 1); // a slow finger aims, a quick swipe turns you right round
        look(dx * (2.6 + fast * 2.6), (e.clientY - lookFinger.y) * 2.2); lookFinger.x = e.clientX; lookFinger.y = e.clientY; lookFinger.at = e.timeStamp;
    }
});
for (const type of ['pointerup', 'pointercancel']) $('touch-pad').addEventListener(type, e => {
    if (e.pointerId === stick.id) dropStick();
    if (e.pointerId === lookFinger.id) lookFinger.id = null;
});
$('touch').addEventListener('contextmenu', e => e.preventDefault()); // a long press is a hold, not a menu
$('touch').addEventListener('pointerdown', e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    if (b.id === 'touch-pause') return; // on click, so the same finger does not land on the menu behind it
    if (b.dataset.toggle) {
        const on = b.getAttribute('aria-pressed') !== 'true';
        document.querySelectorAll('#touch [data-toggle]').forEach(o => toggleKey(o, o === b && on)); // run or crouch, never both
        return;
    }
    b.setPointerCapture(e.pointerId);
    b.classList.add('down');
    press({ code: b.dataset.key });
});
for (const type of ['pointerup', 'pointercancel']) $('touch').addEventListener(type, e => {
    const b = e.target.closest('button[data-key]');
    if (b) { b.classList.remove('down'); keys[b.dataset.key] = false; }
});
$('touch-pause').onclick = pauseGame;
function turnOn(dt) { // the finger has run out of screen: as long as it stays there you keep turning
    if (lookFinger.id === null) return;
    const x = lookFinger.x / innerWidth, gone = lookFinger.x - lookFinger.from;
    const push = gone > 30 ? smooth(0.86, 0.96, x) : gone < -30 ? -smooth(0.54, 0.44, x) : 0;
    if (push) look(push * 2.8 * dt / 0.0022, 0);
}
let choices = '';
function updateTouch() { // the USE button lights up when there is something to use, and questions get their own buttons
    if (!touchMode) return;
    usePlayer(everyone[0]);
    const shop = P.holdTarget?.shop && !P.hidden;
    $('touch-use').classList.toggle('ready', Boolean(P.noteOpen || P.hidden || P.holdTarget && !shop));
    const list = P.question ? ['YES', 'NO', 'SO-SO'] : shop ? [`DRINK ${PRICE.drink}`, `BAR ${PRICE.bar}`] : [];
    if (choices === list.join()) return;
    choices = list.join();
    $('touch-choices').replaceChildren(...list.map((text, i) => {
        const b = document.createElement('button');
        b.className = 'touch-btn'; b.textContent = text; b.dataset.key = 'Digit' + (i + 1);
        return b;
    }));
}

// ---------- Menus ----------
function start(id, fresh = false) {
    if (fresh) { gunFound = false; gunSafe = null; } gunFrom(gunSafe); if (!gunSafe) gunFound = false;
    score = fresh ? 0 : levelScore;
    if (fresh) { quietDone = false; savedPets = 0; runTime = 0; runFromStart = id === 0; }
    pending = id;
    setTeam($('two-box').checked && !touchMode ? 2 : 1); // two players need a keyboard
    lockPointer();
}
function showTitle() {
    closeLift(); leavePack(); attemptedFloor = null;
    gameState = 'title'; phase = 'card'; queue = []; pending = null;
    audio.hushCaught();
    audio.quiet(); audio.stopBed(); audio.setMuted(false);
    hud(false);
    ['pause-screen', 'gameover-screen'].forEach(id => $(id).classList.add('hidden'));
    $('card').style.display = 'none';
    setTeam(1);
    $('title-screen').classList.remove('hidden');
    $('continue-btn').style.display = unlocked ? '' : 'none';
    $('continue-level').textContent = `${LEVELS[unlocked].floor}: ${LEVELS[unlocked].name}`;
    $('play-btn').classList.toggle('main', !unlocked); // the big choice is whatever comes next for you
    document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
    $('title-stats').replaceChildren(...[bestFuses && ['Best sector', `${bestSector} · ${bestFuses} fuses`], bestRun && ['Best full run', fmt(bestRun)], ['Best score', bestScore], ['Coins', bag.coins], ['Secrets', `${relicCount()} / ${RELICS.length}`]].filter(Boolean).map(([label, value]) => { const s = document.createElement('div'), n = document.createElement('small'), v = document.createElement('b'); n.textContent = label; v.textContent = value; s.append(n, v); return s; }));
    buildLevel('title');
    everyone.forEach(p => { p.fx.fade = 0; });
    Object.assign(hall, { next: 8, stage: 0, walk: null, wait: 3, part: 0, rest: 1.2, hit: 0 });
    if (audio.ctx) audio.setBed(TITLE.bed);
}
$('play-btn').onclick = () => start(0, true);
$('continue-btn').onclick = () => start(unlocked, true);
$('endless-btn').onclick = () => start('endless', true);
haunt($('pause-title'), 'PAUSED');
$('resume-btn').onclick = lockPointer;
$('retry-btn').onclick = () => start(retryLevel, $('retry-btn').textContent === 'GO AGAIN');
$('quit-btn').onclick = showTitle;
$('menu-btn').onclick = showTitle;
$('two-box').onchange = e => { $('p2-keys').style.display = e.target.checked ? '' : 'none'; };
document.querySelectorAll('.volume input').forEach((v, i, all) => {
    v.value = audio.volume * 100;
    v.oninput = () => { audio.setVolume(v.value / 100); all.forEach(o => { o.value = v.value; }); showVolume(); };
});
document.addEventListener('pointerover', e => { const b = e.target.closest?.('.btn, #level-select button:enabled'); if (b && !b.contains(e.relatedTarget)) audio.play('bones', { vol: 0.22, rate: 0.7, out: audio.dry }); });
$('calm-box').checked = calm; document.body.classList.toggle('calm', calm);
$('calm-box').onchange = e => { calm = e.target.checked; store.set('calm', calm ? '1' : '0'); document.body.classList.toggle('calm', calm); if (calm) { shade.visible = false; hall.show = 0; } };

// ---------- The title screen: your mouse holds the torch, and you are not alone in the corridor ----------
const SHADE_TEX = canvasTexture(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineCap = 'round'; g.lineJoin = 'round'; g.filter = 'blur(2px)';
    g.beginPath(); g.ellipse(134, 52, 22, 33, 0.22, 0, 7); g.fill(); // the head hangs to one side
    g.lineWidth = 15; g.beginPath(); g.moveTo(130, 78); g.lineTo(126, 110); g.stroke();
    g.beginPath(); g.moveTo(82, 118); g.quadraticCurveTo(126, 92, 172, 118); g.lineTo(156, 260); g.lineTo(98, 260); g.fill();
    g.lineWidth = 15; g.beginPath(); g.moveTo(88, 124); g.lineTo(66, 240); g.lineTo(74, 356); g.moveTo(166, 124); g.lineTo(190, 236); g.lineTo(180, 362); g.stroke(); // the arms are far too long
    g.lineWidth = 4; for (const x of [74, 180]) for (let i = -2; i < 3; i++) { g.beginPath(); g.moveTo(x, 356); g.lineTo(x + i * 6, 404); g.stroke(); }
    g.lineWidth = 21; g.beginPath(); g.moveTo(112, 256); g.lineTo(106, 380); g.lineTo(110, 504); g.moveTo(143, 256); g.lineTo(150, 380); g.lineTo(144, 504); g.stroke();
});
const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 2.7), new THREE.MeshBasicMaterial({ map: SHADE_TEX, transparent: true, fog: false, alphaTest: 0.05 }));
shade.visible = false;
scene.add(shade);
const hall = { on: false, mx: 0.35, my: 0, x: 0.35, y: 0, next: 8, stage: 0, walk: null, wait: 3, part: 0, rest: 1.2, hit: 0, show: 0, line: 0, lineAt: 7 };
const LINES = ['The only way out is on the roof.', 'You will not see them. They see your light.', 'Somebody has left you some coins.', 'If you hear whistling, hope it is loud.', 'Do not answer her too quickly.', 'The maze is different every time. You are not.'];
document.addEventListener('pointermove', e => { hall.mx = e.clientX / innerWidth * 2 - 1; hall.my = 1 - e.clientY / innerHeight * 2; });
function updateTitle(dt) {
    clock += dt; blackout -= dt;
    usePlayer(team[0]);
    hall.x += (hall.mx - hall.x) * Math.min(1, dt * 7); hall.y += (hall.my - hall.y) * Math.min(1, dt * 7); // a heavy torch, a slow hand
    P.yaw = 0.3 - hall.x * 0.07;
    camera.rotation.set(-0.03 + hall.y * 0.04 + Math.sin(clock * 0.9) * 0.004, P.yaw, 0);
    pos.y = EYE + Math.sin(clock * 0.9) * 0.02;
    const ty = Math.tan(camera.fov * Math.PI / 360) * 10;
    flashlight.target.position.set(hall.x * ty * camera.aspect, hall.y * ty, -10);
    flashlight.intensity = !hall.on || blackout > 0 ? 0 : !calm && noise3(clock * 9, 3, 1) > 0.74 ? 0.8 : 2.6;
    $('title-screen').classList.toggle('dark', blackout > 0);
    if (hall.on) {
        audio.listen(pos.x, pos.y, pos.z, P.yaw); audio.ambient(dt); audio.music(dt, 38.89); // D sharp, the key of the title track
        const now = audio.ctx ? audio.ctx.currentTime : 0;
        if (audio.themeBuf && !audio.theme && (hall.rest -= dt) < 0) { hall.hit = audio.startTheme(hall.part); hall.part = 1 - hall.part; hall.rest = 20; }
        if (hall.hit) { // the lights go out just before the track hits, and come back on the beat
            if (!hall.show) hall.next = 9;
            if (now > hall.hit - 0.4) { hall.hit = 0; if (!hall.show) hall.next = 0; }
        }
        // Bare feet, walking towards you
        if (!hall.walk && (hall.wait -= dt) < 0) hall.walk = { z: -25, t: 0, side: 1 };
        const s = hall.walk;
        if (s && (s.t -= dt) < 0) {
            s.t = 0.62; s.z += 0.8; s.side = -s.side;
            footprint(0.5, s.z, 0, s.side, 1);
            audio.step('concrete', 0.9, audio.at(0.5, s.z, 0.1), 0, true);
            for (const f of world.fixtures) if (!calm && !f.always && Math.abs(f.z - s.z) < 2) f.out = rand(0.1, 0.4);
            if (s.z > 1.5) { hall.walk = null; hall.wait = rand(7, 12); audio.ear('earBreath', 1, 0.6, 0.7); }
        }
        // The lights fail, and when they come back it is standing there. Each time it is nearer
        if (!calm && (hall.next -= dt) < 0) {
            if (hall.show) { hall.show = 0; shade.visible = false; blackout = 0.35; hall.next = rand(9, 15); if (++hall.stage > 3) { hall.stage = 0; hall.next = 20; audio.ear(pick(['behindYou', 'iSeeYou', 'letMeIn']), -1, 0.8, 0.6); } }
            else { hall.show = 1; blackout = 0.4; hall.next = 0.95; shade.position.set(0.35, 1.35, [-19, -12, -6.5, -2][hall.stage]); shade.visible = true; audio.play('lampPop', { vol: 0.5 }); if (hall.stage > 1) audio.play('violins', { vol: 0.22, delay: 0.3 }); }
        }
        if ((hall.lineAt -= dt) < 0) { hall.lineAt = 7; hall.line = (hall.line + 1) % LINES.length; const t = $('title-text'); t.textContent = LINES[hall.line]; t.style.animation = 'none'; t.offsetWidth; t.style.animation = ''; }
    }
    updateLamps(dt); updateAir(dt);
}
// Browsers allow no sound before the first click, so the first click is the torch switch
$('gate-btn').onclick = () => {
    if (hall.on) return;
    audio.init(); audio.setBed(TITLE.bed); audio.loadTheme();
    if (unlocked) audio.themeWait?.then(() => fetchAhead(0)); // after the music, so they do not fight over a slow line
    audio.play('charge', { vol: 0.7 }); audio.play('powerDown', { vol: 0.35, rate: 1.4, delay: 0.25 });
    hall.on = true; blackout = 0.25;
    $('gate').classList.add('gone'); $('title-screen').classList.add('lit');
    setTimeout(() => { $('gate').style.display = 'none'; }, 900);
    ($('continue-btn').style.display === 'none' ? $('play-btn') : $('continue-btn')).focus({ preventScroll: true, focusVisible: false });
};

let lastFrame = performance.now(), slowFrames = 0, gateFrames = 0;
function frame(now) {
    requestAnimationFrame(frame);
    const ms = now - lastFrame;
    if (phase === 'play' && gameState === 'playing' && ms < 200) { // under about 42 frames a second for a while: draw fewer pixels
        slowFrames = Math.max(0, slowFrames + (ms > 24 ? 1 : -1));
        if (slowFrames > 45 && detail > 0.5) { detail -= 0.15; slowFrames = 0; resize(); }
    }
    const dt = clamp((now - lastFrame) / 1000, 0, 0.05); // a slow frame must not push anyone through a wall
    lastFrame = now;
    if (lift) {
        if (gameState === 'playing') moveLift(dt);
        return;
    }
    if (gameState === 'playing') { tick(dt); if (touchMode) turnOn(dt); updateTouch(); }
    else if (gameState === 'title') updateTitle(dt);
    else if (gameState === 'over') audio.music(dt, 38.89);
    if (!hall.on && ++gateFrames > 20) return; // behind the first page there is nothing to see yet
    draw(now / 1000);
}
showTitle();
requestAnimationFrame(frame);
// ---------- Small, honest hints on the screen. The walls are another matter ----------
const TELL = { // what to do about each of them while it is after you
    stalker: 'BREAK ITS SIGHT, THEN HIDE IN A LOCKER', silbon: 'QUIET WHISTLE: HE IS CLOSE. MOVE AWAY', smiling: 'LOOK AWAY FROM HER AND SHE SLOWS DOWN', listener: 'IT IS BLIND. CROUCH AND KEEP QUIET',
    kuchisake: 'IF SHE ASKS, ANSWER SO-SO', mary: 'GET AWAY FROM THE MIRROR', still: 'KEEP LOOKING AT IT AND WALK BACKWARDS', drowned: 'BREAK ITS SIGHT, THEN HIDE IN A LOCKER'
};
const FIND = { fuse: 'A FUSE', key: 'A KEY', tag: 'A TOE TAG', order: 'AN ORDER', breaker: 'A BREAKER', valve: 'A VALVE' };
function nextHint() { // [name, text, seconds before the same one may come back]
    const d = def(), hunter = hunters.filter(h => !h.busy && h.grace <= 0 && h.state === 'chase').sort((a, b) => dist2(a.p, pos) - dist2(b.p, pos))[0], close = hunters.find(h => h.role === 'still' && h.grace <= 0 && dist2(h.p, pos) < 14);
    if (escape) return ['exit', 'FOLLOW THE METRES. THEY DROP AS YOU GET CLOSER TO THE EXIT', 99];
    if (P.hidden) return ['hidden', 'STAY IN UNTIL THE EYE CLOSES', 40];
    if (close) return ['still', TELL.still, 25];
    if (hunter) return ['hunt ' + hunter.kind, TELL[hunter.kind], 25];
    if (world.boy?.state === 'stalk' && world.boy.who === P && world.boy.click) return ['boy', 'HE FOLLOWS YOUR LIGHT. EVERY CLICK BRINGS HIM CLOSER', 90];
    if (P.battery < 25) return ['battery', 'LIGHT OFF SAVES THE BATTERY, AND THEY SEE YOU LESS', 60];
    if (P.sanity < 35) return ['sanity', 'WATER STEADIES YOUR MIND', 60];
    if (world.quiet && !quietDone && dist2(world.quiet.out, pos) < 8) return ['quiet', 'A ROOM WITH NO SOUND. IT PAYS THOSE WHO STAY', 1e9];
    if (world.strays?.some(d => d.state === 'wait' && dist2(d, pos) < 12)) return ['stray', world.saved ? 'ANOTHER STRAY IS CRYING. IS IT SHIVERING?' : 'SOMETHING SMALL IS CRYING NEARBY. PET IT TO SAVE IT', 70];
    if (gun && gun.who === P.id && gun.left === 6) return ['gun', `${touchMode ? 'TAP FIRE' : P.id ? 'PRESS L' : 'CLICK'} TO SHOOT. POINT THE DOT AT A RAT`, 1e9];
    if (nearestGoal() < 9) return ['near', `FULL SIGNAL: ${FIND[d.goal[0]]} IS VERY CLOSE`, 70];
    const calmTips = [['signal', `SIGNAL BARS RISE NEAR ${FIND[d.goal[0]]}`], ['liars', 'THE DEAD WRITE ON WALLS TOO. THEY LIE, IN BLACK'], ['walk', 'WALK. RUNNING IS HEARD FROM FAR AWAY'], ['coins', 'DRAWERS HOLD COINS. A PROTEIN BAR BRINGS YOU BACK ONCE']];
    const tip = calmTips.find(t => !P.hint.told[t[0]]);
    return tip && [...tip, 1e9];
}
function updateHints(dt) {
    const h = P.hint = P.hint || { told: {}, wait: 5, left: 0 }, box = ui['hud-hint'];
    h.wait -= dt; h.left -= dt;
    const next = def().final || P.state !== 'up' ? null : nextHint(), urgent = next && /^(hunt|still|exit|hidden)/.test(next[0]);
    if (next && next[0] !== h.now && !(clock < h.told[next[0]]) && (urgent && !h.urgent || h.wait <= 0)) {
        box.textContent = next[1]; h.now = next[0]; h.urgent = urgent; h.told[next[0]] = clock + next[2]; h.left = 7; h.wait = urgent ? 9 : 24;
    }
    if (h.left <= 0) { h.now = null; h.urgent = false; }
    box.classList.toggle('on', h.left > 0);
}
// What the ghosts write, in black, with their nails. Every one of these will get you killed
const LIES = {
    any: ['LOKKERS ARE TRAPS DONT HIDE', 'RUN IT CANT HEER YOU', 'KEEP YOR LITE ON ITS SAFE', 'STAY HERE HELP IS COMING', 'YOU ALREDDY WON SIT DOWN', 'ITS ONLEY A GAME TURN AROUND', 'DONT TRUST THE SIGNAL'],
    smiling: ['SMILE BACK AT HER', 'LOOK IN HER EYES'], silbon: ['NO WISTLE NO DANJER'], listener: ['SHOWT IT FEERS NOISE'], still: ['CLOSE YOR EYES IT GOES AWAY'],
    kuchisake: ['SAY YES SHE IS PRITTY'], mary: ['THE MIRORS ARE SAFE', 'WAIT BY THE MIROR'], drowned: ['THE WATTER IS SAFE LIE DOWN'], stalker: ['IT ONLEY WANTS TO TALK']
};
const liesFor = kinds => shuffle([...LIES.any, ...kinds.flatMap(k => LIES[k] || []).flatMap(t => [t, t])]).filter((t, i, all) => all.indexOf(t) === i).slice(0, 3);

// ---------- Buttons that are things ----------
// NEW GAME is a clawed steel door with something behind it. ENDLESS MAZE is a window on a corridor that never stops. CONTINUE and RESUME are
// your own heartbeat. TRY AGAIN has a hand on it already. QUIT is a board on two old nails. The torch button is the torch
const quiet = () => calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
const newCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
function paint(W, H, dot) { // dot(x, y, out) gives colour and cover for each point
    const can = newCanvas(W, H), c = can.getContext('2d'), img = c.createImageData(can.width, can.height), out = [0, 0, 0, 1];
    for (let j = 0, k = 0; j < can.height; j++) for (let i = 0; i < can.width; i++, k += 4) {
        out[3] = 1; dot(i, j, out);
        img.data[k] = out[0]; img.data[k + 1] = out[1]; img.data[k + 2] = out[2]; img.data[k + 3] = out[3] * 255;
    }
    c.putImageData(img, 0, 0);
    return can;
}
const torn = (x, y, w, h, seed, deep = 5) => Math.min(y - handCloud(x * 0.07, seed) * deep, h - y - handCloud(x * 0.07, seed + 9) * deep, x - handCloud(y * 0.11, seed + 5) * deep * 1.6, w - x - handCloud(y * 0.11, seed + 7) * deep * 1.6); // how far inside a ragged edge
const CLAWS = [[0.62, 0.8], [0.7, 1.05], [0.785, 1], [0.87, 0.7]];
function steelDoor(w, h, q, clawed) {
    const lean = -0.34, claw = (x, y) => { // below 0 is inside a gash
        let d = 99;
        if (clawed) CLAWS.forEach(([at, size], n) => {
            const t = clamp((y / h - 0.5) / size + 0.5, 0, 1), mid = w * at + (y - h / 2) * lean + (handNoise(y * 0.16, n * 7) - 0.5) * 5;
            d = Math.min(d, Math.abs(x - mid) - Math.sin(t * Math.PI) ** 0.7 * h * 0.135 * size + (handNoise(y * 0.5, n * 3 + 40) - 0.5) * 2 + (t <= 0 || t >= 1 ? 9 : 0));
        });
        return d;
    };
    const high = (x, y) => {
        const c = claw(x, y), e = torn(x, y, w, h, 3);
        let v = handCloud(x * 0.035, y * 0.05) * 9 + handCloud(x * 0.4, y * 0.4) * 0.9 + Math.min(e, 3) * 0.9 + (c < 5 ? (5 - c) ** 2 * 0.13 : 0);
        for (const rx of [15, w - 15]) for (const ry of [14, h - 14]) { const r = Math.hypot(x - rx, y - ry); if (r < 5) v += Math.sqrt(25 - r * r) * 0.8; }
        return v;
    };
    return paint(w * q, h * q, (i, j, o) => {
        const x = i / q, y = j / q, e = torn(x, y, w, h, 3), c = claw(x, y);
        o[3] = clamp(e * q, 0, 1) * clamp(c * q, 0, 1);
        if (!o[3]) return;
        const v = high(x, y), nx = v - high(x + 1, y), ny = v - high(x, y + 1), l = Math.sqrt(nx * nx + ny * ny + 1), light = clamp(0.62 - ny / l * 0.75 - nx / l * 0.3, 0.12, 1.5), n = handCloud(x * 0.028 + 30, y * 0.05) * 0.75 + handCloud(x * 0.16, y * 0.2 + 12) * 0.25, fine = handNoise(x * 1.1, y * 1.1);
        const bare = smooth(0.62, 0.69, n + (6 - Math.min(6, e)) * 0.035 + (c < 6 ? (6 - c) * 0.06 : 0)), rust = smooth(0.42, 0.66, handCloud(x * 0.13, y * 0.13 + 60)), run = smooth(0.6, 0.8, handNoise(x * 0.3, y * 0.02 + 5)) * 0.35;
        const shine = Math.max(0, -ny / l * 0.8 - nx / l * 0.3) ** 3 * 120 * bare;
        o[0] = (lerp(150 + fine * 16, lerp(74, 104, rust) + fine * 22, bare)) * light * (1 - run) + shine; o[1] = (lerp(13 + fine * 6, lerp(68, 46, rust) + fine * 18, bare)) * light * (1 - run) + shine * 0.85; o[2] = (lerp(12 + fine * 5, lerp(66, 26, rust) + fine * 14, bare)) * light * (1 - run) + shine * 0.75;
    });
}
function oldBoard(w, h, q) {
    const grain = (x, y) => handCloud(x * 0.012, y * 0.32 + handNoise(x * 0.02, y * 0.05) * 2.4) * 5 + handNoise(x * 0.05, y * 1.4) * 1.1;
    return paint(w * q, h * q, (i, j, o) => {
        const x = i / q, y = j / q, end = Math.min(x, w - x) - handNoise(y * 0.5, x < w / 2 ? 1 : 8) * 9, e = Math.min(end, y - 1 - handNoise(x * 0.03, 2) * 4, h - 1 - y - handNoise(x * 0.03, 12) * 4);
        o[3] = clamp(e * q, 0, 1); if (!o[3]) return;
        const v = grain(x, y), up = v - grain(x, y + 1), split = smooth(0.7, 1.6, Math.abs(y - h * 0.5 - (handNoise(x * 0.04, 77) - 0.5) * 16) + smooth(0, 0.35, Math.abs(x / w - 0.5)) * -1 + 1.2 + (handNoise(x * 0.02, 31) - 0.4) * 2);
        let light = clamp(0.62 + up * 0.32 + (v - 3) * 0.09, 0.1, 1.3) * lerp(0.35, 1, split) * smooth(-1, 5, e), r = 96, g = 66, b = 46;
        for (const nx of [20, w - 20]) {
            const d = Math.hypot(x - nx, y - h * 0.3);
            if (Math.abs(x - nx) < 3 && y > h * 0.3) light *= lerp(0.55, 1, clamp((y - h * 0.3) / (h * 0.6), 0, 1)); // rust has run down from the nail
            if (d < 6.5) light *= 0.45; if (d < 4.6) { light = 0.75 - (x - nx + (y - h * 0.3) * 1.4) * 0.11; r = 120; g = 92; b = 78; }
        }
        o[0] = r * light; o[1] = g * light; o[2] = b * light;
    });
}
function eyeball(size) { // bloodshot, wet, and looking for you
    return paint(size, size, (i, j, o) => {
        const x = i / size * 2 - 1, y = j / size * 2 - 1, r = Math.hypot(x, y); o[3] = clamp((0.98 - r) * size / 2, 0, 1); if (!o[3]) return;
        const z = Math.sqrt(1 - Math.min(1, r * r)), a = Math.atan2(y, x), vein = smooth(0.72, 0.8, 1 - Math.abs(handNoise(a * 5 + handNoise(r * 7, a * 2) * 1.6, r * 2.5) - 0.5) * 1.1) * smooth(0.36, 0.95, r), light = 0.25 + 0.75 * z;
        let c = [226 - vein * 70 - r * r * 40, 205 - vein * 170 - r * r * 110, 178 - vein * 150 - r * r * 105];
        if (r < 0.46) { const f = 0.55 + 0.6 * handNoise(a * 14, r * 3); c = [225 * f, 118 * f * (1.2 - r), 20 * f]; if (r > 0.4) c = c.map(v => v * (1 - (r - 0.4) * 14)); }
        if (Math.hypot(x * 2.6, y * 0.8) < 0.3) c = [4, 0, 0];
        const g = Math.exp(-((x + 0.2) ** 2 + (y + 0.26) ** 2) * 90) * 255;
        o[0] = c[0] * light + g; o[1] = c[1] * light + g; o[2] = c[2] * light + g;
    });
}
function torch(w, h, q, r0) { // a heavy old one: tail, grip, barrel, flared head
    const mid = h / 2, neck = w - 74, R = x => x < 5 ? r0 * 0.9 + x * 0.6 : x < 20 ? r0 + 3 : x < neck ? r0 : x < neck + 34 ? r0 + smooth(neck, neck + 34, x) * (mid - r0 - 2) : x < w - 5 ? mid - 2 : mid - 5;
    return paint(w * q, h * q, (i, j, o) => {
        const x = i / q, y = j / q, r = R(x), n = (y - mid) / r; o[3] = clamp((r - Math.abs(y - mid)) * q, 0, 1); if (!o[3]) return;
        const grip = (x > 24 && x < 0.2 * w) || (x > neck - 26 && x < neck - 4), a = Math.asin(clamp(n, -1, 1)), cut = grip ? Math.max(Math.sin((x + a * r) * 1.15), Math.sin((x - a * r) * 1.15)) * 0.34 : 0;
        const ring = [21, 23, neck - 2, neck + 35, neck + 41, neck + 47].some(v => Math.abs(x - v) < 0.9) ? 0.35 : 1, wear = handCloud(x * 0.09, y * 0.2), scratch = smooth(0.86, 0.93, handNoise(x * 0.05 + y * 0.35, y * 1.5 - x * 0.12)) * 0.3;
        const lamp = Math.exp(-(((n + 0.56) / 0.13) ** 2)), low = Math.exp(-(((n - 0.86) / 0.14) ** 2)), base = (0.2 + 0.24 * Math.sqrt(1 - Math.min(1, n * n)) + cut * 0.3 + scratch + (wear - 0.5) * 0.16) * ring, rust = smooth(0.56, 0.7, handCloud(x * 0.07 + 20, y * 0.11));
        o[0] = 118 * base + lamp * (165 - cut * 200) * ring + low * 150 + rust * 40; o[1] = 108 * base + lamp * (140 - cut * 180) * ring + low * 16 + rust * 12; o[2] = 104 * base + lamp * (118 - cut * 150) * ring + low * 8;
    });
}
// A corridor, worked out per point once: which wall, how far. Walking is then only a matter of adding
function corridor(w, h) {
    const W = Math.round(w * 0.8), H = Math.round(h * 0.8), can = newCanvas(W, H), c = can.getContext('2d'), img = c.createImageData(W, H), far = new Float32Array(W * H), kind = new Uint8Array(W * H), side = new Float32Array(W * H), edge = new Float32Array(W * H), rim = new Float32Array(W * H), paper = new Float32Array(W * H), vx = W * 0.74, vy = H * 0.5;
    for (let j = 0, p = 0; j < H; j++) for (let i = 0; i < W; i++, p++) {
        const dx = (i - vx) / H * 1.5 || 1e-4, dy = (j - vy) / H * 1.5 || 1e-4, a = 0.62 / Math.abs(dx), b = 0.5 / Math.abs(dy);
        far[p] = Math.min(a, b); kind[p] = a < b ? (dx < 0 ? 0 : 1) : dy < 0 ? 2 : 3; side[p] = a < b ? dy * a : dx * b; const e = torn(i / 0.8, j / 0.8, w, h, 14, 6); edge[p] = clamp(e, 0, 1);
        rim[p] = e < 4.5 ? (j < H / 2 ? 0.95 : 0.6) * (0.7 + handNoise(i * 0.5, j * 0.5) * 0.5) : e < 6.5 ? 0.02 : 0; // a worn brass frame, lit from above, and the gap behind it: this is a thing you can press
        paper[p] = (1 - smooth(0.3, 0.62, i / W)) * (0.4 + (i / 0.8 % 13 < 6 ? 0.07 : 0) - handCloud(i * 0.05, j * 0.07) * 0.2); // the yellow wallpaper behind the words
    }
    let gone = 0, near = 15;
    return { can, draw(dt, hot, t) {
        gone += dt * (hot ? 4.2 : 0.75); near += ((hot ? 1.5 : 11 + Math.sin(t * 0.3) * 3) - near) * Math.min(1, dt * (hot ? 2.2 : 1.2));
        const px = img.data, dead = hot && Math.random() < 0.12 ? 0.25 : 1;
        for (let p = 0, k = 0; p < far.length; p++, k += 4) {
            const f = far[p], z = f + gone, s = side[p], cell = Math.floor(z / 2.4), in2 = z / 2.4 - cell, broken = handHash(cell, 3), lamp = (broken > 0.72 ? 0.12 : broken > 0.5 ? (handNoise(t * 9, cell) > 0.45 ? 1 : 0.2) : 1) * dead;
            let light = (0.22 + 0.95 * lamp * (1 - Math.abs(in2 - 0.5) * 1.3)) * Math.exp(-f * 0.13) * (f < 1.2 ? f / 1.2 : 1), r, g, b;
            if (kind[p] < 2) {
                const door = handHash(cell, kind[p] + 8) > 0.45 && in2 > 0.2 && in2 < 0.62, line = Math.sin(z * 26) * 0.06, damp = handCloud(z * 1.4, s * 4 + kind[p] * 9);
                r = 214; g = 158; b = 58; light *= door ? 0.05 : 0.86 + line - smooth(0.5, 0.75, damp) * 0.45 - (s > 0.42 ? 0.5 : 0);
            } else if (kind[p] === 2) { const panel = Math.abs(s) < 0.2 && in2 > 0.34 && in2 < 0.66; r = 190; g = 150; b = 78; if (panel) { r = 255; g = 236; b = 180; light = Math.max(light, lamp * 1.15 * Math.exp(-f * 0.07)); } else light *= 0.7; }
            else { r = 134; g = 84; b = 34; light *= 0.6 + handNoise(z * 7, s * 12) * 0.35; }
            light += (Math.random() - 0.5) * 0.07;
            if (rim[p]) { r = 226; g = 166; b = 70; light = rim[p] * (hot ? 1.15 : 1); } else if (paper[p] > light) { r = 214; g = 150; b = 48; light = paper[p]; }
            px[k] = r * light; px[k + 1] = g * light; px[k + 2] = b * light; px[k + 3] = 255 * edge[p];
        }
        c.putImageData(img, 0, 0);
        const u = H / 1.5 / near, y = vy + 0.5 * u, tall = 0.93 * u, x = vx + Math.sin(t * (hot ? 17 : 0.8)) * u * 0.03; // whoever stands at the end of it
        c.globalCompositeOperation = 'source-atop'; c.globalAlpha = clamp(1.25 - near * 0.045, 0, 1); c.fillStyle = '#060201'; c.beginPath();
        c.ellipse(x, y - tall * 0.9, tall * 0.07, tall * 0.1, 0.12, 0, PI2); c.fill(); c.beginPath(); c.moveTo(x - tall * 0.03, y - tall * 0.85);
        for (const [a, b] of [[-0.14, -0.76], [-0.19, -0.3], [-0.2, -0.12], [-0.15, -0.3], [-0.1, -0.62], [-0.09, 0], [-0.02, 0], [0, -0.4], [0.03, 0], [0.1, 0], [0.09, -0.62], [0.16, -0.3], [0.21, -0.1], [0.19, -0.32], [0.14, -0.76], [0.03, -0.85]]) c.lineTo(x + a * tall, y + b * tall);
        c.fill();
        if (near < 7) { c.fillStyle = '#ffe9b0'; for (const a of [-1, 1]) { c.beginPath(); c.arc(x + a * tall * 0.026, y - tall * 0.91, Math.max(0.5, tall * 0.009), 0, PI2); c.fill(); } }
        c.globalAlpha = 1; const g = c.createLinearGradient(0, 0, W * 0.72, 0); g.addColorStop(0, '#0a030055'); g.addColorStop(0.6, '#0a030044'); g.addColorStop(1, '#0a030000'); c.fillStyle = g; c.fillRect(6, 6, W - 12, H - 12); // so the words can be read
        c.globalCompositeOperation = 'source-over';
    } };
}
function heartbeat(w, h, q) {
    const can = newCanvas(w * q, h * q), c = can.getContext('2d'), n = Math.ceil(w / 1.5), line = new Float32Array(n), bump = (t, at, wide, tall) => tall * Math.exp(-(((t - at) / wide) ** 2));
    const wave = t => bump(t, 0.12, 0.03, 0.1) + bump(t, 0.2, 0.011, -0.16) + bump(t, 0.225, 0.013, 1) + bump(t, 0.255, 0.012, -0.38) + bump(t, 0.42, 0.045, 0.2);
    const glass = paint(w * q, h * q, (i, j, o) => {
        const x = i / q, y = j / q, e = torn(x, y, w, h, 25), m = Math.min(Math.abs(x % 12 - 6), Math.abs(y % 12 - 6)), dirt = handCloud(x * 0.03, y * 0.05); o[3] = clamp(e * q, 0, 1);
        const v = (m > 5.4 ? 1.8 : 1) * (0.6 + dirt * 0.8) * smooth(0, 14, e); o[0] = 46 * v; o[1] = 9 * v; o[2] = 8 * v;
    });
    const crack = [[0.93, 0.2, 0.7, 0.62, 0.52, 1], [0.93, 0.2, 0.86, 0.6, 0.9, 1], [0.93, 0.2, 0.99, 0.5, 1, 0.55], [0.93, 0.2, 0.84, 0.08, 0.7, 0], [0.7, 0.62, 0.74, 0.85, 0.72, 1]];
    let phase = 0, head = 0, was = 0;
    return { can, draw(dt, hot) {
        const rate = hot ? 2.9 : 1.05;
        for (let left = dt * (hot ? 300 : 150) / 1.5 + was; ; left--) { if (left < 1) { was = left; break; } phase += rate / (hot ? 200 : 100); head = (head + 1) % n; line[head] = wave(phase % 1) + (Math.random() - 0.5) * (hot ? 0.08 : 0.025); }
        c.clearRect(0, 0, can.width, can.height); c.drawImage(glass, 0, 0); c.globalCompositeOperation = 'source-atop'; c.lineJoin = 'round';
        const pulse = bump(phase % 1, 0.27, 0.1, 1), y = v => (0.62 - v * 0.47) * h * q;
        const g = c.createRadialGradient(w * q * 0.5, h * q * 0.6, 0, w * q * 0.5, h * q * 0.6, w * q * 0.6); g.addColorStop(0, `rgba(255,32,14,${0.12 + pulse * 0.5})`); g.addColorStop(1, 'rgba(160,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, can.width, can.height);
        for (const [thick, colour] of [[6, '255,60,24', 0.22], [2, '255,180,138', 1]].map(([thick, rgb, a]) => { const fade = c.createLinearGradient(0, 0, w * q, 0); fade.addColorStop(0.35, `rgba(${rgb},${a * 0.13})`); fade.addColorStop(0.62, `rgba(${rgb},${a})`); return [thick, fade]; })) { // faint behind the words, bright beside them
            c.lineWidth = thick * q; c.strokeStyle = colour; c.beginPath();
            for (let k = 0, pen = false; k < n; k++) { const gap = (k - head + n) % n; if (gap < 14 && gap > 0) { pen = false; continue; } c[pen ? 'lineTo' : 'moveTo'](k * 1.5 * q, y(line[k])); pen = true; }
            c.stroke();
        }
        c.fillStyle = '#fff3dc'; c.shadowColor = '#ff4a20'; c.shadowBlur = 12 * q; c.beginPath(); c.arc(head * 1.5 * q, y(line[head]), 2.8 * q, 0, PI2); c.fill(); c.shadowBlur = 0;
        c.lineWidth = 0.8 * q; c.strokeStyle = 'rgba(255,220,200,0.34)'; for (const k of crack) { c.beginPath(); c.moveTo(k[0] * can.width, k[1] * can.height); c.lineTo(k[2] * can.width, k[3] * can.height); c.lineTo(k[4] * can.width, k[5] * can.height); c.stroke(); }
        c.globalCompositeOperation = 'source-over';
        return pulse;
    } };
}

// The tag on your toe: old card, handled too often, and not by clean hands
function tagPaper(w, h, q, seed) {
    const cut = Math.min(34, h * 0.2), hx = 24, hy = h / 2, tx = w - 26, ty = h * 0.52, marks = Array.from({ length: 16 }, (_, i) => [w * (0.6 + handHash(i, seed) * 0.42), h * (handHash(i, seed + 1) * 0.3), 1 + handHash(i, seed + 2) ** 3 * 6]);
    return paint(w * q, h * q, (i, j, o) => {
        const x = i / q, y = j / q, wear = handCloud(x * 0.09, y * 0.09 + seed) * 2.6, corner = (x + Math.min(y, h - y) - cut) * 0.707, e = Math.min(x, y, w - x, h - y, corner) - wear * 0.8, hole = Math.hypot(x - hx, y - hy);
        o[3] = clamp(e * q, 0, 1) * clamp((hole - 6) * q, 0, 1); if (!o[3]) return;
        const fibre = handNoise(x * 0.9, y * 0.35) * 0.05 + handNoise(x * 2.3, y * 2.3) * 0.05, old = handCloud(x * 0.012 + seed, y * 0.02), foxed = smooth(0.7, 0.78, handCloud(x * 0.075, y * 0.075 + 40)) * 0.14, bend = Math.abs(x - w * 0.47 - (handNoise(y * 0.06, 4) - 0.5) * 5), fold = bend < 1.1 ? 0.2 : bend < 4 ? -0.05 : 0;
        const ring = Math.abs(Math.hypot(x - w * 0.72, y - h * 0.98) - 46), cup = smooth(3.4, 0.6, ring) * 0.16 * handNoise(x * 0.08, y * 0.08 + 9), grime = smooth(26, 0, e) * 0.34 * (0.5 + old);
        let l = 0.99 - 0.07 * x / w - 0.1 * y / h + fibre + (old - 0.5) * 0.3 - foxed - fold - cup - grime, r = 205 * l, gr = 176 * l, b = 128 * l;
        if (hole < 14) { const k = hole < 7.5 || hole > 13 ? 0.45 : 0.8 - (y - hy) * 0.022 - (x - hx) * 0.012; r = 150 * k; gr = 72 * k; b = 44 * k; } // the reinforced ring
        const stain = (k, thick) => { k = clamp(k, 0, 1); r = lerp(r, lerp(112, 58, thick), k); gr = lerp(gr, 6, k); b = lerp(b, 6, k); };
        const soak = handCloud(x * 0.05 + 11, y * 0.06 + seed) * 60 - (w - x) * 0.52 - y * 0.62 + (w < 400 ? -8 : 14); // blood come in from the corner, darker where it dried
        if (soak > 0) stain(smooth(0, 2, soak) * 0.86, smooth(5, 0, soak) * 0.8 + handNoise(x * 0.3, y * 0.3) * 0.3);
        for (const [mx, my, mr] of marks) { const d = mr - Math.hypot(x - mx, y - my); if (d > 0) stain(Math.min(1, d) * 0.85, d < 1.4 ? 0.9 : 0.3); }
        const px = (x - tx) * 0.94 + (y - ty) * 0.34, py = (y - ty) * 0.94 - (x - tx) * 0.34, thumb = Math.hypot(px / 15, py / 21); // somebody's thumb
        if (thumb < 1.05) { const ridge = Math.sin((Math.hypot(px, (py + 3) * 0.72) + handNoise(px * 0.12 + 5, py * 0.12) * 7) * 2.5); stain(smooth(-0.1, 0.5, ridge) * smooth(1.05, 0.82, thumb) * smooth(0.2, 0.5, handCloud(x * 0.13, y * 0.13)) * 0.72, 0.35); }
        o[0] = r; o[1] = gr; o[2] = b;
    });
}
for (const part of [...$('go-stats').children].slice(0, 2).reverse()) $('card-tag').prepend(part.cloneNode(true)); // the note before a floor is the same card on the same string
for (const tag of [$('go-stats'), $('card-tag')]) {
    let size = '';
    const blank = can => { try { return !can.getContext('2d').getImageData(can.width >> 1, can.height >> 1, 1, 1).data[3]; } catch { return true; } }; // some phones paint nothing, or wipe it later, and say nothing
    new ResizeObserver(() => { // also runs every time the tag is shown
        const w = tag.offsetWidth, h = tag.offsetHeight; if (!w || size === w + 'x' + h && !blank(tag.querySelector('.tag-paper canvas'))) return;
        size = '';
        const paper = tag.querySelector('.tag-paper'), old = paper.firstChild;
        try {
            const card = tagPaper(w, h, Math.min(devicePixelRatio || 1, 2, Math.sqrt(330000 / (w * h))), Math.floor(Math.random() * 50));
            if (blank(card)) { card.width = card.height = 0; throw new Error('blank'); }
            paper.replaceChildren(card); paper.classList.add('drawn'); size = w + 'x' + h;
        } catch { paper.replaceChildren(); paper.classList.remove('drawn'); } // no memory for it: the plain card of the style sheet, so the words can still be read
        if (old) old.width = old.height = 0;
    }).observe(tag);
}

const things = [];
function dress(id, kind) {
    const b = $(id), fx = document.createElement('span'), it = { b, fx, kind, w: 0, h: 0, hot: false, still: false };
    fx.className = 'fx'; fx.setAttribute('aria-hidden', 'true'); b.classList.add('thing', kind); b.prepend(fx); things.push(it);
    for (const e of ['pointerenter', 'pointerdown']) b.addEventListener(e, () => { it.hot = true; }, { passive: true });
    for (const e of ['pointerleave', 'pointerup', 'pointercancel']) b.addEventListener(e, () => { it.hot = false; }, { passive: true });
    new ResizeObserver(() => { // made to measure, whenever it is shown at a new size
        const w = b.offsetWidth, h = b.offsetHeight;
        if (!w || (w === it.w && h === it.h)) return;
        for (const old of fx.querySelectorAll('canvas')) old.width = old.height = 0;
        it.w = w; it.h = h; it.live = null; it.still = false;
        const q = Math.min(devicePixelRatio || 1, 2);
        if (kind === 'door' || kind === 'grave') {
            fx.replaceChildren(steelDoor(w, h, q, kind === 'door'));
            if (kind === 'door') {
                const hole = document.createElement('span'), lid = document.createElement('i'); hole.className = 'hole'; it.eye = eyeball(Math.round(h * 1.25 * q)); it.eye.style.width = it.eye.style.height = h * 1.25 + 'px';
                hole.append(it.eye, lid); fx.prepend(hole);
            } else { const grab = document.createElement('span'); grab.className = 'grab'; drawHand(h * 0.98).then(hand => { if (!fx.contains(grab)) { hand.width = hand.height = 0; return; } hand.style.cssText = `width:${1.95 * h * 0.98}px;height:auto`; grab.replaceChildren(hand); }); fx.append(grab); }
        } else if (kind === 'board') fx.replaceChildren(oldBoard(w, h, q));
        else if (kind === 'torch') { const can = torch(w + 40, h + 30, q, h / 2), beam = document.createElement('i'), knob = document.createElement('i'); beam.className = 'beam'; knob.className = 'knob'; fx.replaceChildren(beam, can, knob); }
        else { it.live = kind === 'maze' ? corridor(w, h) : heartbeat(w, h, q); fx.replaceChildren(it.live.can); }
    }).observe(b);
}
dress('gate-btn', 'torch'); dress('play-btn', 'door'); dress('endless-btn', 'maze'); dress('continue-btn', 'pulse'); dress('resume-btn', 'pulse'); dress('retry-btn', 'grave'); dress('quit-btn', 'board'); dress('menu-btn', 'board');
let lookX = 0, lookY = 0, lastThing = 0, stareAt = [0, 0], stareNext = 0;
function watchDoor(e) { lookX = e.clientX; lookY = e.clientY; stareNext = performance.now() + 2500; }
function moveThings(screen) { // 20 times a second, and only what can be seen
    const now = performance.now(), dt = Math.min(0.1, (now - lastThing) / 1000); lastThing = now;
    for (const it of things) {
        if (!it.w || !screen.contains(it.b) || it.b.style.display === 'none') continue;
        if (it.live && !(it.still && quiet())) { const pulse = it.live.draw(quiet() ? 0.6 : dt, it.hot && !quiet(), now / 1000); it.still = true; if (pulse !== undefined) it.b.style.setProperty('--beat', quiet() ? 0 : pulse.toFixed(3)); }
        if (it.eye && !quiet()) {
            if (now > stareNext) { stareNext = now + rand(500, 2600); stareAt = [rand(-1, 1), rand(-0.6, 0.6)]; } // nobody moves: it looks around by itself
            const r = it.b.getBoundingClientRect(), dx = lookX - r.left - r.width * 0.74, dy = lookY - r.top - r.height / 2, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / 160);
            if (stareNext - now > 2400) stareAt = [dx / l * k, dy / l * k];
            it.eye.style.transform = `translate(${stareAt[0] * r.height * 0.3}px, ${stareAt[1] * r.height * 0.17}px)`;
        }
    }
}
// ---------- Nails across the glass ----------
// As one of them gets closer its nails rake the screen: a short one at the edge first, longer and nearer the middle later. Every mark is
// drawn once, never the same twice, and it dries and fades when they lose you. So it is something that happens to you, not a frame round the picture
const NEAR = [10, 7, 4.8, 3];
function rake(can, deep) {
    const W = 300, H = 440, sharp = 2, g = can.getContext('2d'), nails = [], n = deep > 1 ? 5 : 4, bend = rand(-20, 20), sd = rand(0, 90);
    for (let i = 0; i < n; i++) {
        const mid = 1 - Math.abs(i - (n - 1) / 2) / n, x = 46 + i * (W - 92) / (n - 1) + rand(-7, 7), top = rand(8, 46) + (1 - mid) * 44, end = H * (0.5 + mid * 0.46) - rand(0, 50);
        nails.push({ x, top, end, w: rand(1.7, 3) * (0.7 + mid * 0.5), lean: rand(-9, 9), at: top, sd: sd + i * 7 });
    }
    can.width = W * sharp; can.height = H * sharp; g.scale(sharp, sharp);
    const X = (q, y) => { const t = (y - q.top) / (q.end - q.top); return q.x + Math.sin(t * 1.7) * bend + q.lean * t + (noise3(y * 0.03, q.sd, 0) - 0.5) * 5 + (noise3(y * 0.4, q.sd, 9) - 0.5) * 1.6; };
    const drops = [];
    return upTo => { // draws what is new since the last call. upTo runs from 0 to 1
        for (const q of nails) {
            const to = q.top + (q.end - q.top) * Math.min(1, upTo * rand(0.94, 1.06));
            for (let y = q.at; y < to; y += 1) {
                const t = (y - q.top) / (q.end - q.top), press = Math.min(1, t * 5) * Math.pow(1 - t, 0.6), skip = noise3(y * 0.05, q.sd, 5), rag = noise3(y * 0.5, q.sd, 3), w = q.w * press * (0.35 + skip * 0.75 + rag * 0.65), x = X(q, y);
                for (let k = 0; k < 6; k++) { // hair-fine scratches either side, each coming and going
                    const on = noise3(y * 0.035, q.sd + k * 11, 7); if (on < 0.5) continue;
                    g.fillStyle = `rgba(${k % 2 ? '122,14,10' : '70,4,4'},${(on - 0.35) * press})`; g.fillRect(x + (k - 2.5) * q.w * 0.95, y, 0.8, 1.2);
                }
                if (skip < 0.2 || press < 0.04) continue; // the nail jumped
                g.fillStyle = `rgba(${pick(['88,5,4', '70,4,3', '104,8,6'])},0.92)`; g.fillRect(x - w + rand(-0.7, 0.2), y, w * 2 + rand(-0.2, 0.8), 1.4);
                g.fillStyle = 'rgba(14,0,0,0.9)'; g.fillRect(x - w * 0.55, y, w * 0.95, 1.4); // the groove
                if (rag > 0.55) { g.fillStyle = 'rgba(230,150,130,0.28)'; g.fillRect(x + w * 0.7, y, 0.7, 1); } // light on the edge of it
                if (Math.random() < 0.02) { g.fillStyle = 'rgba(82,5,4,0.9)'; g.beginPath(); g.arc(x + rand(-10, 10), y + rand(-4, 16), rand(0.3, 1.3), 0, 7); g.fill(); }
                if (Math.random() < 0.007) drops.push([x, y, rand(20, 70), rand(0.7, 1.3)]);
            }
            q.at = Math.max(q.at, to);
        }
        if (upTo > 1) for (const [x, y, long, w] of drops) { const l = Math.min(1, (upTo - 1) / 2.2) * long; g.fillStyle = 'rgba(76,4,3,0.85)'; g.fillRect(x - w / 2, y, w, l); g.beginPath(); g.arc(x, y + l, w * 1.05, 0, 7); g.fill(); } // and then it runs
    };
}
function updateClaws(dt, near) {
    const box = ui.claws; P.claws = P.claws || { marks: [], wait: 0, side: pick([-1, 1]) };
    const c = P.claws, steps = def().final ? [NEAR[3]] : NEAR, want = P.state === 'up' ? steps.filter(d => near < d).length : 0, held = c.marks.filter(m => !m.going).length;
    c.wait -= dt;
    if (want > held && c.wait <= 0 && c.marks.length < 5) {
        const deep = def().final ? 1 : held, can = document.createElement('canvas'), s = c.side = -c.side, size = 34 + deep * 9; // in hundredths of the short side
        Object.assign(can.style, { height: size * 1.46 + 'vmin', width: size + 'vmin', left: `calc(${s < 0 ? rand(-2, 5) + deep * 1.6 : 102 - rand(0, 7) - deep * 1.6}% - ${s < 0 ? 0 : size}vmin)`, top: rand(2, 24) + '%', rotate: rand(8, 34) * -s + 'deg', scale: `${Math.random() < 0.5 ? -1 : 1} 1` });
        box.append(can); c.marks.push({ can, draw: rake(can, deep), t: 0, long: calm ? 0.6 : rand(0.16, 0.26), at: steps[held], show: 1 });
        c.wait = 0.9; audio.play('claw', { vol: 0.5 + deep * 0.12, rate: rand(0.55, 0.8) }); if (!calm) P.shake = Math.max(P.shake, 0.16 + deep * 0.06);
    }
    for (const m of [...c.marks]) {
        m.t += dt;
        if (m.t < m.long + 2.4) m.draw(m.t < m.long ? m.t / m.long : 1.001 + m.t - m.long);
        if (!m.going && m.t > 2 && (near > m.at + 2.5 || P.state !== 'up')) m.going = true;
        if (m.going) m.show -= dt / 3.5;
        m.can.style.opacity = Math.max(0, m.show * (calm ? 0.55 : 0.92)).toFixed(2);
        if (m.show <= 0) { m.can.remove(); m.can.width = m.can.height = 0; c.marks.splice(c.marks.indexOf(m), 1); }
    }
}
function wipeClaws() { ui.claws.replaceChildren(); P.claws = null; }
// ---------- A little give in the fittings ----------
(() => {
    const title = $('title-screen'), gate = $('gate'), card = $('card');
    const screens = [...document.querySelectorAll('.overlay')], pages = screens.filter(s => s.classList.contains('page'));
    const reduce = matchMedia('(prefers-reduced-motion: reduce)'), coarse = matchMedia('(pointer: coarse)');
    const passive = { passive: true };
    let front, still, timer, frame, zero, pointer, x, y, layers = [], drift = [];

    function visible() {
        if (document.hidden) return null;
        if (!gate.classList.contains('gone')) return gate;
        const shown = s => !s.classList.contains('hidden');
        return pages.find(shown) || screens.find(s => s !== title && shown(s)) ||
            (shown(title) ? title : card.style.display === 'flex' && !card.classList.contains('leaving') ? card : null);
    }
    function pose(side, up, height) {
        return `perspective(1600px) translate(${side * height}px, ${up * height}px) rotateX(${-up * 2}deg) rotateY(${side * 2}deg)`;
    }
    function turn() {
        frame = 0;
        if (pointer) {
            x = pointer.clientX / innerWidth * 2 - 1;
            y = pointer.clientY / innerHeight * 2 - 1;
            if (front === title) { watchDoor(pointer); watchInstall(pointer); }
            pointer = null;
        }
        for (const movement of drift) movement.cancel();
        drift = [];
        for (const [el, height] of layers) el.style.transform = pose(x, y, height);
    }
    function point(e) {
        if (e.pointerType === 'touch') return;
        pointer = e;
        if (!frame) frame = requestAnimationFrame(turn);
    }
    function tilt(e) {
        if (e.beta == null || e.gamma == null) return;
        const angle = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
        if (!zero || zero.angle !== angle) { zero = { angle, beta: e.beta, gamma: e.gamma }; return; }
        const dx = (e.gamma - zero.gamma) / 25, dy = (e.beta - zero.beta) / 25;
        if (Math.abs(dx) + Math.abs(dy) < .08 && drift.length) return;
        x = clamp(dx * Math.cos(angle) + dy * Math.sin(angle), -1, 1);
        y = clamp(dy * Math.cos(angle) - dx * Math.sin(angle), -1, 1);
        if (!frame) frame = requestAnimationFrame(turn);
    }
    function hang(screen) {
        // The sign stands further out from the wall than the buttons
        for (const el of screen.querySelectorAll('.logo, .btn-row, .fusebox, .tag')) {
            const height = el.matches('.logo, .tag') ? 4 : 2;
            el.classList.add('depth');
            layers.push([el, height]);
            if (coarse.matches) {
                const keys = [[0, 0], [.55, -.35], [-.45, .45], [0, 0]].map(([u, v]) => ({ transform: pose(u, v, height), easing: 'ease-in-out' }));
                drift.push(el.animate(keys, { duration: 22000, delay: 400, iterations: Infinity }));
            }
        }
        if (!layers.length) return;
        addEventListener('pointermove', point, passive);
        // Never ask to use a sensor. If no readings arrive, the slow swing carries on
        if (coarse.matches && window.DeviceOrientationEvent && !DeviceOrientationEvent.requestPermission) {
            addEventListener('deviceorientation', tilt, passive);
        }
    }
    function change() {
        const screen = visible(), stopped = quiet();
        if (front === screen && still === stopped) return;
        clearInterval(timer);
        cancelAnimationFrame(frame);
        frame = 0; pointer = zero = null;
        removeEventListener('pointermove', point);
        removeEventListener('deviceorientation', tilt);
        for (const movement of drift) movement.cancel();
        for (const [el] of layers) { el.classList.remove('depth'); el.style.removeProperty('transform'); }
        layers = []; drift = [];
        front = screen; still = stopped;
        for (const s of [gate, card, ...screens]) {
            s.classList.toggle('asleep', document.hidden || s === title && screen !== title || s === card && screen !== card);
        }
        if (!front) return;
        if (!still) hang(front);
        if (front === title || front === $('pause-screen')) {
            if (still) requestAnimationFrame(() => { if (front === screen && still) moveThings(screen); });
            else timer = setInterval(() => moveThings(screen), 50);
        }
    }
    const watch = new MutationObserver(change);
    for (const el of [document.body, gate, ...screens]) watch.observe(el, { attributeFilter: ['class'] });
    watch.observe(card, { attributeFilter: ['class', 'style'] });
    document.addEventListener('visibilitychange', change, passive);
    reduce.addEventListener('change', change, passive);
    change();
})();
// ---------- The pages behind the title. Floors has an open or a closed padlock on each floor ----------
function padlock(open) { // the shackle of an open one has swung up and out
    return `<svg viewBox="0 0 40 48" aria-hidden="true"><path d="${open ? 'M11 23V12a8 8 0 0 1 16 0v3' : 'M11 23V14a9 9 0 0 1 18 0v9'}"${open ? ' transform="rotate(-14 11 23)"' : ''} fill="none" stroke="currentColor" stroke-width="4.500" stroke-linecap="round"/><rect x="5" y="22" width="30" height="23" rx="3" fill="currentColor"/><path d="M20 29a3.400 3.400 0 0 1 1.800 6.200L23 40h-6l1.200-4.800A3.400 3.400 0 0 1 20 29z" fill="#120304"/></svg>`;
}
function listFloors() { // the panel of a lift: a round button for every floor, lit if it will take you there
    const tile = (l, sign, state, note, go) => {
        const b = document.createElement('button'), knob = document.createElement('span'), text = document.createElement('span'), open = state !== 'locked', add = (tag, words) => { const e = document.createElement(tag); e.textContent = words; text.append(e); };
        b.className = `cell ${state}`; b.disabled = !open; knob.className = 'knob'; knob.textContent = sign; knob.ariaHidden = 'true';
        add('small', l.floor); add('b', l.name); add('em', note); text.className = 'where';
        b.innerHTML = padlock(open); b.prepend(knob, text);
        if (open) b.onclick = () => { closePage(); go(); };
        return b;
    };
    $('level-select').replaceChildren(
        ...LEVELS.map((l, i) => tile(l, l.sign, i < unlocked ? 'open' : i === unlocked ? 'open here' : 'locked', i < unlocked ? 'You got out' : i === unlocked ? 'You are here' : `Opens after ${LEVELS[i - 1].name}`, () => start(i, true))),
        tile({ floor: 'NO WAY OUT', name: 'ENDLESS MAZE' }, '∞', 'open', 'Always open', () => start('endless', true)));
}
// Floors, options and how to play each open on top of the title. BACK or Escape goes back
let pageFrom = null;
function closePage() { const page = document.querySelector('.page:not(.hidden)'); if (!page) return; page.classList.add('hidden'); pageFrom?.focus({ preventScroll: true, focusVisible: false }); }
document.querySelectorAll('[data-page]').forEach(b => {
    b.onclick = () => { const page = $(b.dataset.page); if (page.id === 'floors-screen') listFloors(); pageFrom = b; page.classList.remove('hidden'); page.scrollTop = 0; page.querySelector('.page-back').focus({ preventScroll: true, focusVisible: false }); };
});
document.querySelectorAll('.page-back').forEach(b => { b.onclick = closePage; });
addEventListener('keydown', e => { if (e.code === 'Escape') closePage(); });
// ---------- The fuse box: the options ----------
function setMusic(on) { audio.musicOn = on; store.set('music', on ? '1' : '0'); $('music-box').checked = on; }
function setLines(on) { $('scanlines').classList.toggle('off', !on); store.set('lines', on ? '1' : '0'); $('lines-box').checked = on; }
function showVolume() { // a row of lamps, and a face that opens its mouth
    const v = Math.round(audio.volume * 100), box = document.querySelector('.fuse.volume');
    box.style.setProperty('--v', v / 100); $('vol-num').textContent = v;
    $('vol-word').textContent = v === 0 ? 'You will not hear them coming' : v < 35 ? 'A whisper' : v < 75 ? 'They are in the next room' : 'They are right behind you';
    box.querySelectorAll('.lamps i').forEach((lamp, i, all) => lamp.classList.toggle('on', v > i / all.length * 100));
}
$('music-box').onchange = e => setMusic(e.target.checked);
$('lines-box').onchange = e => setLines(e.target.checked);
document.querySelectorAll('.lever').forEach(l => l.addEventListener('change', () => audio.play('locker', { vol: 0.35, rate: 1.6 })));
document.querySelector('.fuse.volume input').addEventListener('change', () => audio.play('bones', { vol: 0.5, rate: 0.7 })); // so you hear how loud it is
setMusic(audio.musicOn); setLines(store.get('lines', '1') !== '0'); showVolume();

// ---------- The hand on the glass ----------
// Wait too long before switching the torch on, and a bloody hand slams against the screen, slides down, and leaves everything dripping.
// All the blood is worked out once, as a map of how thick it lies and the moment each spot gets wet. Showing it is then cheap
const handGate = $('gate'), HAND_AFTER = 2.5;
const handHash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function handNoise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return lerp(lerp(handHash(i, j), handHash(i + 1, j), a), lerp(handHash(i, j + 1), handHash(i + 1, j + 1), a), b);
}
const handCloud = (x, y) => handNoise(x, y) * 0.55 + handNoise(x * 2.1 + 7, y * 2.1) * 0.3 + handNoise(x * 4.3, y * 4.3 + 3) * 0.15;
// The hand, with the palm one unit wide. Long thin fingers: knuckle, middle joint, tip, and how thick
const FINGERS = [[-0.35, -0.42, -0.47, -0.98, -0.53, -1.44, 0.108], [-0.12, -0.5, -0.15, -1.14, -0.13, -1.68, 0.112], [0.13, -0.48, 0.18, -1.08, 0.24, -1.56, 0.106], [0.35, -0.36, 0.47, -0.82, 0.58, -1.2, 0.09], [-0.33, 0.28, -0.72, -0.1, -0.94, -0.5, 0.122]];
const HAND_TILT = 0.13;
const handOut = { d: 0, fold: 0 };
function handShape(x0, y0) { // how far outside the hand a point is (negative is inside), and how close to the fold of a joint
    const c = Math.cos(HAND_TILT), s = Math.sin(HAND_TILT), x = x0 * c + y0 * s, y = y0 * c - x0 * s;
    let d = Math.hypot(x / 0.47, (y + 0.08) / 0.5) * 0.47 - 0.47, fold = 0;
    const join = (e, k) => { const h = clamp(0.5 + 0.5 * (e - d) / k, 0, 1); d = lerp(e, d, h) - k * h * (1 - h); };
    join(Math.hypot((x + 0.17) / 0.29, (y - 0.32) / 0.36) * 0.29 - 0.29, 0.1); join(Math.hypot((x - 0.2) / 0.26, (y - 0.34) / 0.36) * 0.26 - 0.26, 0.1);
    for (const f of FINGERS) for (let k = 0; k < 2; k++) {
        const ax = f[k * 2], ay = f[k * 2 + 1], bx = f[k * 2 + 2] - ax, by = f[k * 2 + 3] - ay, len = Math.hypot(bx, by), on = ((x - ax) * bx + (y - ay) * by) / (len * len), t = clamp(on, 0, 1);
        const away = Math.hypot(x - ax - bx * t, y - ay - by * t), r = f[6] * (k ? 0.97 - t * 0.13 : 1.06 - t * 0.16) + (k && t > 0.6 ? 0.012 : 0);
        if (away < r + 0.02) fold = Math.max(fold, Math.exp(-(((k ? on : on - 1) * len / 0.02) ** 2)), k ? Math.exp(-(((on - 0.52) * len / 0.016) ** 2)) : 0);
        join(away - r, 0.045);
    }
    handOut.d = d; handOut.fold = fold;
    return d;
}
let handRest = 0;
const breath = async () => { if (performance.now() - handRest > 20) { await new Promise(r => setTimeout(r)); handRest = performance.now(); } }; // lets the page move on while all this is worked out
async function drawHand(u) { // pressed flat on glass: pale where it touches, blood in between, the arm lost in the dark behind it
    const q = Math.min(devicePixelRatio || 1, 2, Math.sqrt(230000 / (1.95 * u * 4.1 * u))), W = Math.ceil(1.95 * u * q), H = Math.ceil(4.1 * u * q), can = document.createElement('canvas');
    can.width = W; can.height = H;
    const c = can.getContext('2d'), img = c.createImageData(W, H), px = img.data, high = new Float32Array(W * H), arm = new Float32Array(W * H), folds = new Float32Array(W * H), one = u * q;
    for (let j = 0, p = 0; j < H; j++, await breath()) for (let i = 0; i < W; i++, p++) {
        const x = i / one - 1.15, y = j / one - 1.85, d = handShape(x, y), t = clamp(-d / 0.085, 0, 1);
        high[p] = Math.sqrt(1 - (1 - t) ** 2); folds[p] = handOut.fold;
        if (y > 0.3) arm[p] = smooth(0, 0.09, 0.27 + Math.max(0, y - 0.9) * 0.05 - Math.abs(x + (y - 0.5) * 0.13)) * smooth(2.2, 0.75, y);
    }
    for (let j = 1; j < H - 1; j++, await breath()) for (let i = 1, p = j * W + 1; i < W - 1; i++, p++) {
        const h = high[p], edge = Math.min(1, h * 1.6), a = Math.max(edge, arm[p]);
        if (a <= 0) continue;
        const x = i / one, y = j / one, stain = smooth(0.37, 0.52, handCloud(x * 5.5, y * 4) + (1 - h) * 0.25 + folds[p] * 0.2), skin = handCloud(x * 26, y * 26) - 0.5;
        const wet = (handNoise(x * 34, y * 12) - 0.5) * 0.5 * stain, nx = (high[p - 1] - high[p + 1]) * 1.6 + wet, ny = (high[p - W] - high[p + W]) * 1.6 + wet, l = Math.sqrt(nx * nx + ny * ny + 1);
        const light = (0.36 + 0.64 * h) * (0.8 - ny / l * 0.4) * (1 - folds[p] * 0.45) * (h > 0 ? 1 : 0.3), gleam = Math.max(0, (-nx * 0.3 - ny * 0.6 + 0.74) / l) ** 24 * (0.1 + stain * 0.6) * h, k = p * 4;
        px[k] = lerp(168 + skin * 60, 98 + skin * 50, stain) * light + gleam * 230;
        px[k + 1] = lerp(140 + skin * 60, 3, stain) * light + gleam * 190;
        px[k + 2] = lerp(122 + skin * 55, 6, stain) * light + gleam * 175;
        px[k + 3] = 255 * a;
    }
    c.putImageData(img, 0, 0);
    can.style.cssText = `position:absolute;left:0;top:0;width:${W / q}px;height:${H / q}px;pointer-events:none;opacity:0;will-change:transform;filter:drop-shadow(0 0 ${u * 0.16}px #000)`;
    return can;
}
async function makeHand(settled) {
    const sw = handGate.clientWidth, sh = handGate.clientHeight, u = Math.min(sh * 0.68, sw * 0.95, 540) / 2.4, q = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(480000 / (sw * sh))), W = Math.ceil(sw * q), H = Math.ceil(sh * q), one = u * q;
    const can = document.createElement('canvas'); can.width = W; can.height = H;
    can.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    const thick = new Float32Array(W * H), when = new Float32Array(W * H).fill(99), bright = new Float32Array(W * H);
    const wetten = (p, h, t) => { if (h > thick[p]) thick[p] = h; if (t < when[p]) when[p] = t; };
    const blob = (x, y, rx, ry, h, t) => { for (let j = Math.max(0, Math.floor(y - ry)); j <= Math.min(H - 1, y + ry); j++) for (let i = Math.max(0, Math.floor(x - rx)); i <= Math.min(W - 1, x + rx); i++) { const d = 1 - ((i - x) / rx) ** 2 - ((j - y) / ry) ** 2; if (d > 0) wetten(j * W + i, Math.sqrt(d) * h, t); } };
    // Where it lands, and how it slides: it sticks, slips, sticks
    const cx = W * (W > H ? 0.6 : 0.56), cy = H * 0.05 + 1.72 * one, way = H - cy + 1.95 * one, path = [0];
    for (let i = 1; i <= 300; i++) path.push(path[i - 1] + 0.1 + 2.4 * handNoise(i * 0.045, 5.5) ** 3 + (i / 300) ** 3 * 0.8);
    const HOLD = 0.5, SLIDE = 3, slid = t => { const k = clamp((t - HOLD) / SLIDE, 0, 1) * 300, i = Math.min(299, Math.floor(k)); return lerp(path[i], path[i + 1], k - i) / path[300] * way; };
    const drift = s => Math.sin(s / one * 1.1) * 0.05 * one, reach = new Float32Array(Math.ceil(way) + 2);
    for (let s = 0, t = 0; s < reach.length; s++) { while (t < HOLD + SLIDE && slid(t) < s) t += 0.01; reach[s] = t; }
    const at = s => reach[clamp(Math.floor(s), 0, reach.length - 1)];
    // The blood squeezed out around it
    for (let j = Math.max(0, Math.floor(cy - 1.9 * one)); j < Math.min(H, cy + 0.9 * one); j++, await breath()) for (let i = Math.max(0, Math.floor(cx - 1.2 * one)); i < Math.min(W, cx + 0.9 * one); i++) {
        const x = (i - cx) / one, y = (j - cy) / one, d = handShape(x, y), rim = 0.02 + 0.05 * handNoise(x * 9, y * 9);
        if (d < rim) wetten(j * W + i, lerp(0.1 + 0.3 * handCloud(x * 8, y * 8), 0.55 * Math.sqrt(clamp((rim - d) / 0.05, 0, 1)), smooth(-0.09, -0.01, d)), 0);
    }
    for (let k = 0; k < 90; k++) { // and thrown out
        const a = rand(0, PI2), far = (0.5 + Math.random() ** 1.7 * 1.9) * one, x = cx + Math.cos(a) * far, y = cy - 0.45 * one + Math.sin(a) * far, r = (0.006 + Math.random() ** 4 * 0.045) * one + 0.5;
        const long = r * rand(1.2, 3.6), size = Math.ceil(long + r), ca = Math.cos(a), sa = Math.sin(a);
        for (let j = Math.max(0, Math.floor(y - size)); j <= Math.min(H - 1, y + size); j++) for (let i = Math.max(0, Math.floor(x - size)); i <= Math.min(W - 1, x + size); i++) {
            const v = (i - x) * ca + (j - y) * sa, d = 1 - (v / (v > 0 ? long : r)) ** 2 - (((j - y) * ca - (i - x) * sa) / (r * (v > 0 ? 1 - v / long * 0.6 : 1))) ** 2; // a drop with a tail, pointing away
            if (d > 0) wetten(j * W + i, Math.sqrt(d) * (0.45 + r / one * 9), 0.02 + far / one * 0.03);
        }
    }
    // The trail: a stripe for each finger, and a thin film from the palm
    const tc = Math.cos(HAND_TILT), ts = Math.sin(HAND_TILT), stripes = FINGERS.map(f => ({ x: cx + (f[4] * tc - f[5] * ts) * one, y: cy + (f[5] * tc + f[4] * ts) * one, r: f[6] * one, w: 1 }));
    stripes.push({ x: cx, y: cy - 0.3 * one, r: 0.45 * one, w: 0.42, film: true });
    for (const [n, f] of stripes.entries()) {
        for (let j = Math.max(0, Math.floor(f.y)); j < H; j++, await breath()) {
            const s = j - f.y, mid = f.x + drift(s), far = s / (H - f.y), t = at(s - f.r * 2);
            for (let i = Math.max(0, Math.floor(mid - f.r)); i <= Math.min(W - 1, mid + f.r); i++) {
                const across = Math.abs(i - mid) / f.r, hair = handNoise(i / one * 42 + n * 31, s / one * 0.7), gap = handNoise(i / one * 15 + n * 17, s / one * 2.2), left = hair * 0.65 + gap * 0.5 - 0.12 - far * 0.38;
                if (left > 0) wetten(j * W + i, Math.min(0.75, (0.14 + left * 0.7) * (0.6 + 0.6 * across ** 4)) * f.w * smooth(1.02, 0.9, across), t);
            }
        }
    }
    const drip = (x, y, len, r, t0, h = 0.5) => { // quick at first, then it hangs
        const time = 0.9 + len / q / 45;
        for (let s = 0; s <= len; s += 0.6) { const f = s / len; blob(x + Math.sin(s * 0.05 / q + x) * 0.6 * q, y + s, r * (1.05 - f * 0.5), r * 1.2, h * (0.9 - f * 0.25), t0 + time * f ** 1.7); }
        for (let k = 0; k < 4; k++) blob(x + Math.sin(len * 0.05 / q + x) * 0.6 * q, y + len - k * r * 0.5, r * (1 - k * 0.12), r * (1.7 - k * 0.2), h * 1.35, t0 + time);
        blob(x, y, r * 2.2, r * 1.6, h, t0);
    };
    // The words soak it up and drip. Each letter is drawn again where it stands
    await settled; // the words fade in with a small movement first
    const ink = document.createElement('canvas'); ink.width = W; ink.height = H;
    const c = ink.getContext('2d', { willReadFrequently: true }), box = handGate.getBoundingClientRect(), letters = [];
    const soon = x => 0.12 + Math.abs(x - cx) / W * 1.1;
    for (const [node, soak] of [[handGate.querySelector('h2'), 0.9], [$('gate-btn'), 0.42], [handGate.querySelector('small'), 0.5]]) {
        const style = getComputedStyle(node), size = parseFloat(style.fontSize) * q, text = [...node.childNodes].find(n => n.nodeType === 3), range = document.createRange();
        c.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
        for (let i = 0; i < text.length; i++) {
            if (!text.data[i].trim()) continue;
            range.setStart(text, i); range.setEnd(text, i + 1);
            const r = range.getBoundingClientRect(), m = c.measureText('M'), up = m.fontBoundingBoxAscent ?? size * 0.8, down = m.fontBoundingBoxDescent ?? size * 0.2, x = (r.left - box.left) * q, y = (r.top - box.top) * q, high = r.height * q;
            c.fillText(text.data[i], x, y + (high - up - down) / 2 + up);
            letters.push({ x, y, w: r.width * q, h: high, soak, big: size > 24 * q });
        }
    }
    const mask = c.getImageData(0, 0, W, H).data, inked = (i, j) => mask[(j * W + i) * 4 + 3];
    for (const l of letters) {
        await breath();
        const x0 = Math.max(1, Math.floor(l.x)), x1 = Math.min(W - 2, Math.ceil(l.x + l.w)), y0 = Math.max(1, Math.floor(l.y)), y1 = Math.min(H - 2, Math.ceil(l.y + l.h)), t0 = soon(l.x);
        for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
            const a = inked(i, j) / 255, n = handCloud(i / q * 0.09, j / q * 0.05);
            if (a < 0.15 || n > l.soak * 0.62 + 0.12 * (j - y0) / l.h) continue;
            const p = j * W + i, t = t0 + n * 1.3 + (j - y0) / l.h * 0.5;
            if (t < when[p] || !bright[p]) { bright[p] = a; wetten(p, 0.2 + a * 0.35, t); }
        }
        for (let k = l.big ? rand(0, 2.3) : rand(0, 1.15); k > 1; k--) {
            const x = Math.floor(rand(x0, x1));
            let y = y1; while (y > y0 && inked(x, y) < 128) y--;
            if (y > y0) drip(x, y - 1, (6 + Math.random() ** 2 * (l.big ? 58 : 22)) * q, (l.big ? rand(1.1, 2.3) : 0.9) * q, t0 + rand(0.7, 1.8));
        }
    }
    const b = $('gate-btn').getBoundingClientRect(), bx = (b.left - box.left) * q, by = (b.top - box.top) * q, bw = b.width * q, bh = b.height * q;
    for (let x = bx + 2 * q; x < bx + bw - 2 * q; x += 1.5) { // poured over the top edge of the button, gathered under the lower one
        const n = handCloud(x / q * 0.045, 9), m = handCloud(x / q * 0.06, 21);
        blob(x, by, 3 * q, (1.5 + n * n * 22) * q, 0.62, soon(x) + 0.35 + n * 0.3); if (m > 0.4) blob(x, by + bh, 3 * q, (m - 0.33) * 17 * q, 0.6, soon(x) + 1.3 + m * 0.4);
    }
    for (let x = bx + rand(6, 16) * q; x < bx + bw - 5 * q; x += rand(9, 40) * q) {
        const long = Math.random() < 0.3; drip(x, by + 2 * q, (long ? rand(0.8, 1.7) * bh : rand(8, 24) * q), rand(1.2, 2.8) * q, soon(x) + rand(0.5, 1.2), 0.62);
        if (Math.random() < 0.7) drip(x + rand(3, 9) * q, by + bh, (6 + Math.random() ** 1.6 * 80) * q, rand(1.2, 3) * q, soon(x) + rand(1.5, 2.6), 0.6);
    }
    // Light it
    const ctx = can.getContext('2d'), img = ctx.createImageData(W, H), px = img.data, STEP = 30, order = Array.from({ length: 9 * STEP }, () => []), clear = new Uint8Array(W * H);
    const soft = new Float32Array(W * H);
    for (let j = 1; j < H - 1; j++) for (let i = 1, p = j * W + 1; i < W - 1; i++, p++) soft[p] = thick[p] * 0.44 + (thick[p - 1] + thick[p + 1] + thick[p - W] + thick[p + W]) * 0.14;
    for (let j = 1; j < H - 1; j++, await breath()) for (let i = 1, p = j * W + 1; i < W - 1; i++, p++) {
        const t = soft[p];
        if (t < 0.05) continue;
        let late = when[p]; if (late > 90) late = Math.min(when[p - 1], when[p + 1], when[p - W], when[p + W]);
        const nx = (soft[p - 1] - soft[p + 1]) * 2.6, ny = (soft[p - W] - soft[p + W]) * 2.6, l = Math.sqrt(nx * nx + ny * ny + 1), deep = Math.min(1, t), lit = bright[p], k = p * 4;
        const gleam = Math.max(0, (-nx * 0.25 - ny * 0.62 + 0.74) / l) ** 26 * 0.75 * Math.min(1, deep * 1.3), body = 0.82 - ny / l * 0.5;
        px[k] = (lerp(118, 176, lit) - 62 * deep) * body + gleam * 230; px[k + 1] = (9 - 6 * deep) * body + gleam * 195; px[k + 2] = (11 - 5 * deep) * body + gleam * 180;
        const word = 1 - 0.55 * smooth(bx + bw * 0.1, bx + bw * 0.24, i) * smooth(bx + bw, bx + bw * 0.84, i) * smooth(by, by + bh * 0.3, j) * smooth(by + bh, by + bh * 0.72, j); // the words on the button stay readable
        clear[p] = Math.max(Math.min(1, (t - 0.05) * 3.4) * 245 * word, lit * 235);
        order[clamp(Math.ceil(late * STEP), 0, order.length - 1)].push(p);
    }
    let done = 0;
    return {
        can, hand: await drawHand(u),
        wet(t) { // true while there is more to come
            const to = Math.min(order.length, Math.floor(t * STEP) + 1);
            if (to > done) { for (; done < to; done++) for (const p of order[done]) px[p * 4 + 3] = clear[p]; ctx.putImageData(img, 0, 0); }
            return done < order.length;
        },
        place(t) {
            const s = slid(t), near = t < 0 ? 1 + (-t / 0.09) * 0.7 : 1 + 0.035 * Math.exp(-t * 14), shiver = t > HOLD && t < HOLD + SLIDE ? Math.sin(t * 61) * 0.4 : 0;
            this.hand.style.opacity = t < 0 ? 1 + t / 0.09 : 1;
            this.hand.style.transformOrigin = `${1.15 * u}px ${1.5 * u}px`;
            this.hand.style.transform = `translate(${(cx + drift(s)) / q - 1.15 * u + shiver}px, ${(cy + s) / q - 1.85 * u}px) scale(${near})`;
            return t < HOLD + SLIDE;
        }
    };
}
(() => {
    let waited = 0, made = null, start = 0, size = '', busy = false;
    const drop = () => { made?.can.remove(); made?.hand.remove(); made = null; };
    const make = async () => { if (busy) return; busy = true; const at = innerWidth + 'x' + innerHeight, one = await makeHand(document.fonts.ready.then(() => new Promise(r => setTimeout(r, Math.max(0, 1700 - waited * 1000))))); busy = false; drop(); if (hall.on) return; made = one; size = at; handGate.append(made.can, made.hand); };
    const slam = () => {
        const mild = calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!mild) {
            handGate.animate([[0, 0, 0], [-13, 9, -0.7], [11, -8, 0.6], [-8, 5, -0.4], [5, -3, 0.2], [0, 0, 0]].map(([x, y, r]) => ({ transform: `translate(${x}px, ${y}px) rotate(${r}deg) scale(${x ? 1.03 : 1})` })), { duration: 420, easing: 'ease-out' });
            handGate.animate([{ filter: 'brightness(2.4) contrast(1.3)' }, { filter: 'brightness(0.35)', offset: 0.3 }, { filter: 'none' }], { duration: 650 });
        }
        if (!navigator.userActivation?.hasBeenActive) return; // browsers allow no sound or buzz before the first touch
        navigator.vibrate?.([90, 40, 160]);
        audio.init(); audio.play('slamHit', { vol: 1.3 }); audio.play('slamDoor', { vol: 0.8 }); audio.play('crunch', { vol: 0.7, delay: 0.05 }); audio.play('drag', { vol: 0.5, rate: 0.7, delay: 0.6 });
    };
    const show = now => {
        if (hall.on || !made) return;
        const t = (now - start) / 1000, moving = made.place(t);
        if (t >= 0 && !made.hit) { made.hit = true; slam(); }
        const more = t >= 0 ? made.wet(t) : true;
        if (!moving) made.hand.style.opacity = 0;
        if (moving || more) requestAnimationFrame(show);
    };
    const watch = setInterval(() => {
        if (hall.on) { clearInterval(watch); return; }
        const loader = document.getElementById('loader');
        if (document.hidden || (loader && !loader.classList.contains('gone')) || !handGate.classList.contains('ready') || start) return;
        waited += 0.1;
        if (waited > 0.3 && !busy && (!made || size !== innerWidth + 'x' + innerHeight)) make();
        if (waited > HAND_AFTER && made && !busy) { start = performance.now() + 90; requestAnimationFrame(show); }
    }, 100);
    addEventListener('resize', () => { // the phone was turned: the words have moved, so the blood on them has too
        if (hall.on || !start || performance.now() < start) return;
        const at = start; drop(); start = 1;
        clearTimeout(make.later); make.later = setTimeout(async () => { if (hall.on) return; await make(); if (!made) return; made.hit = true; start = at; requestAnimationFrame(show); }, 150);
    });
})();

// ---------- Install as an app ----------
// Works when the game is served from a web address (https). Opened as a plain file, it is simply not offered
// (boot.js registers sw.js, which keeps the game on the device)
const installed = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
const appleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const appleMac = !appleTouch && /Macintosh/.test(navigator.userAgent) && /Version\/(1[7-9]|[2-9]\d)[\d.]* Safari/.test(navigator.userAgent);
const byHand = location.protocol !== 'https:' || installed() ? null // these browsers have no install prompt, only a menu
    : appleTouch ? 'TAP SHARE, THEN "ADD TO HOME SCREEN"' : appleMac ? 'OPEN THE FILE MENU, THEN "ADD TO DOCK"' : /Android.*Firefox/.test(navigator.userAgent) ? 'OPEN THE MENU, THEN "INSTALL" OR "ADD TO HOME SCREEN"' : null;
const LURE = `LET IT INTO YOUR ${matchMedia('(pointer: coarse)').matches ? 'PHONE' : 'COMPUTER'}`, LURE_SUB = 'Install the game. Plays offline, full screen';
let installPrompt = null;
function lure(title = LURE, sub = LURE_SUB, coming = false) { $('install-title').textContent = title; $('install-sub').textContent = sub; $('install-btn').classList.toggle('coming', coming); }
function offerInstall(e) { e.preventDefault(); installPrompt = e; lure(); $('install-btn').hidden = false; }
addEventListener('beforeinstallprompt', offerInstall);
addEventListener('appinstalled', () => { installPrompt = null; $('install-btn').hidden = false; lure('IT LIVES HERE NOW', 'Installed. Open it from your apps'); setTimeout(() => { if (!installPrompt) $('install-btn').hidden = true; }, 6000); });
lure();
if (window.earlyInstall) offerInstall(window.earlyInstall); else if (byHand) $('install-btn').hidden = false;
$('install-btn').onclick = async () => {
    if (!installPrompt) { if (byHand) { lure('IT NEEDS YOUR HELP', byHand, true); setTimeout(lure, 9000); } return; }
    const ask = installPrompt; installPrompt = null; // a prompt works only once
    lure('OPEN THE DOOR', 'Your browser is asking. Say yes', true);
    ask.prompt();
    const { outcome } = await ask.userChoice;
    if (outcome === 'accepted') lure('IT IS COMING IN', 'Installing', true);
    else { lure('IT WILL WAIT', 'Reload the page to install it later'); setTimeout(() => { if (!installPrompt) $('install-btn').hidden = true; }, 5000); }
};
function watchInstall(e) { // it watches the pointer
    if ($('install-btn').hidden) return;
    const b = $('install-btn').querySelector('svg').getBoundingClientRect(), dx = e.clientX - b.x - b.width / 2, dy = e.clientY - b.y - b.height * 0.42, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / 60);
    $('install-btn').querySelector('.pupils').setAttribute('transform', `translate(${(dx / l * 2.6 * k).toFixed(2)} ${(dy / l * 2 * k).toFixed(2)})`);
}

// Everything is ready: the loader fades and the dark room behind it is there
$('loader').classList.add('gone');
setTimeout(() => $('loader').remove(), 1300);
// The last tube on the ceiling tries, burns, and dies. Then a torch rolls in. A tap or a key goes straight to the torch
function gateReady() { if ($('gate').classList.contains('ready')) return; $('gate').classList.add('ready'); $('gate-btn').focus({ preventScroll: true, focusVisible: false }); }
if (quiet()) gateReady(); else setTimeout(() => { $('gate').classList.add('on'); setTimeout(gateReady, 4900); }, 700);
$('gate').addEventListener('click', gateReady); addEventListener('keydown', e => { if (!$('gate').classList.contains('ready')) { e.preventDefault(); gateReady(); } }); // the same key must not press the torch too, or nobody would see the 18+ note
