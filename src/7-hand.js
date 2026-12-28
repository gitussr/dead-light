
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
