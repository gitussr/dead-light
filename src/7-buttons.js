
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
