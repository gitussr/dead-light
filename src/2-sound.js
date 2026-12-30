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

