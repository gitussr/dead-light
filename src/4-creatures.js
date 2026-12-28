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
