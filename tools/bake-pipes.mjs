// node tools/bake-pipes.mjs writes loose files. build.sh asks for one download.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { createHash } from 'node:crypto';

const web = process.argv.includes('--web'), dir = web ? 'web/packs' : 'packs/pipes';
mkdirSync(dir, { recursive: true });
const files = {}, parts = [];
let offset = 0, decoded = 0, seed = 714;
function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
}
function save(name, data) {
    if (!web) writeFileSync(dir + '/' + name, data);
    files[name] = [offset, data.length];
    parts.push(data);
    offset += data.length;
}
const sound = readFileSync('src/2-sound.js', 'utf8');
const helpers = readFileSync('src/1-helpers.js', 'utf8');
const recipe = sound.slice(sound.indexOf('function synth('), sound.indexOf('const SOUND_NAMES'));
const rate = 32000, tau = Math.PI * 2;
const bank = Function('Math', helpers.slice(helpers.indexOf('const rand'), helpers.indexOf('const dist')) +
    recipe.replace('ring: [173, 291, 466]', 'ring: []') + 'return synth(' + rate + ')')(Object.assign(Object.create(Math), { random }));
function wav(name, channels, ceiling = 0.67) {
    const n = channels[0].length, count = channels.length, size = n * count * 2;
    decoded += size * 2;
    const b = Buffer.alloc(44 + size);
    b.write('RIFF'); b.writeUInt32LE(36 + size, 4); b.write('WAVEfmt ', 8);
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(count, 22);
    b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * count * 2, 28);
    b.writeUInt16LE(count * 2, 32); b.writeUInt16LE(16, 34);
    b.write('data', 36); b.writeUInt32LE(size, 40);
    let peak = 0;
    for (const a of channels) for (const x of a) peak = Math.max(peak, Math.abs(x));
    if (!Number.isFinite(peak) || !peak) throw Error(name);
    const gain = 32767 * Math.min(1, ceiling / peak);
    for (let i = 0; i < n; i++) for (let c = 0; c < count; c++)
        b.writeInt16LE(Math.round(channels[c][i] * gain), 44 + (i * count + c) * 2);
    save(name + '.wav', b);
}

// Convolve off the phone. Keep the early slaps and diffuse tail, lose the three singing modes.
function fft(re, im, inverse = false) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        while (j & bit) { j ^= bit; bit >>= 1; }
        j ^= bit;
        if (i < j) {
            const a = re[i], b = im[i];
            re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = b;
        }
    }
    for (let h = 1; h < n; h *= 2) {
        const angle = (inverse ? Math.PI : -Math.PI) / h, c = Math.cos(angle), s = Math.sin(angle);
        for (let k = 0; k < n; k += h * 2) {
            let x = 1, y = 0;
            for (let i = k; i < k + h; i++) {
                const j = i + h, a = x * re[j] - y * im[j], b = x * im[j] + y * re[j];
                re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b;
                const next = x * c - y * s;
                y = x * s + y * c; x = next;
            }
        }
    }
}
const impulse = bank.build('room_metal')[0], rooms = new Map();
function echo(dry, loop) {
    const tail = Math.floor(rate * 1.85);
    let n = 1;
    while (n < dry.length + tail) n *= 2;
    if (!rooms.has(n)) {
        const a = new Float64Array(n), b = new Float64Array(n);
        for (let i = 0; i < tail; i++) a[i] = impulse[i] * Math.min(1, (tail - i) / 4800);
        fft(a, b); rooms.set(n, [a, b]);
    }
    const [a, b] = rooms.get(n), x = new Float64Array(n), y = new Float64Array(n);
    x.set(dry); fft(x, y);
    for (let i = 0; i < n; i++) {
        const v = x[i] * a[i] - y[i] * b[i];
        y[i] = x[i] * b[i] + y[i] * a[i]; x[i] = v;
    }
    fft(x, y, true);
    const wet = new Float32Array(loop ? dry.length : dry.length + tail);
    for (let i = 0; i < dry.length + tail; i++) wet[i % wet.length] += x[i] / n;
    return wet;
}
function soften(a) {
    for (const hz of [173, 291, 466]) {
        const r = Math.exp(-Math.PI * hz / (6 * rate)), c = 2 * Math.cos(tau * hz / rate);
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < a.length; i++) {
            const x = a[i], y = x - c * x1 + x2 + r * (c * y1 - r * y2);
            a[i] = x * 0.38 + y * 0.62;
            x2 = x1; x1 = x; y2 = y1; y1 = y;
        }
    }
}
const variants = { stepMetal: 5, stepWater: 3, stepCarpet: 2, stepGoo: 2, claw: 4, drip: 5, bones: 4, drag: 3, slamDoor: 2, squeak: 2 };
const distant = new Set('stepMetal stepWater stepGoo claw bones drip drag slamDoor groan steam clang can lampPop squeak gnaw boyScream childLaugh'.split(' '));
const skip = new Set(('stepConcrete trolley monitor thunder halyard gust drum choir cello spiccato piano pianoBack box brass rising tick ' +
    'idle_silbon scream_silbon idle_drowned scream_drowned idle_still scream_still phone chime howl overhead knocks rubble').split(' '));
for (const name of bank.names) {
    if (skip.has(name)) continue;
    const loop = /^idle_|^babble$/.test(name);
    for (let v = 0; v < (variants[name] || 1); v++) {
        const [dry] = bank.build(name);
        if (!loop) {
            soften(dry);
            for (let i = 0; i < 64; i++) dry[i] *= i / 64;
        }
        const wet = echo(dry, loop);
        for (const far of [false, true]) {
            if (far && !distant.has(name) && !/^scream_|^idle_/.test(name)) continue;
            const a = new Float32Array(loop ? dry.length : dry.length + (far ? 1.85 : 0.64) * rate);
            let dull = 0;
            if (loop) for (let i = dry.length - 200; i < dry.length; i++) dull += 0.47 * (dry[i] - dull); // start where the last round ended, or every round clicks
            for (let i = 0; i < a.length; i++) {
                const direct = dry[i] || 0;
                dull += 0.47 * (direct - dull);
                const edge = loop ? 1 : Math.min(1, (a.length - 1 - i) / (rate * 0.24));
                a[i] = far ? dull * 0.54 + wet[i] * edge * 0.47 : direct + wet[i] * edge * 0.16;
            }
            wav(name + (far ? '-far' : '') + '-' + v, [a]);
        }
    }
}

// Two detuned shafts and a draught. Fold two seconds over the join.
function bed(side) {
    const n = rate * 24, overlap = 2 * rate, a = new Float32Array(n + overlap);
    const notes = [36, 54.5, 73].flatMap(f => [f - 0.35, f + 0.35]);
    let low = 0, high = 0;
    for (let i = 0; i < a.length; i++) {
        const t = i / rate, p = t * tau, cut = 210 + 94 * Math.sin(p * 0.07);
        let v = 0.9 * (Math.sin(p * 36.5) + Math.sin(p * 38.2));
        for (const f of notes) for (let k = 1; k <= 6; k++) {
            const q = f * k / cut;
            v -= 0.31 * Math.sin(p * f * k + side * k * 0.12) / (k * Math.sqrt(1 + q ** 4));
        }
        low += 0.135 * (random() * 2 - 1 - low); high += 0.04 * (low - high);
        a[i] = 0.19 * v + (low - high) * (0.51 + 0.34 * Math.sin(p / 7.3 + side * 2));
    }
    for (let i = 0; i < overlap; i++) {
        const t = i / overlap * Math.PI / 2;
        a[i] = a[i] * Math.sin(t) + a[n + i] * Math.cos(t);
    }
    return a.subarray(0, n);
}
wav('bed-0', [bed(0), bed(1)]);
if (decoded >= 64000000) throw Error('Decoded sound: ' + decoded);
console.log('Decoded sound', decoded, 'bytes');

function chunk(tag, body) {
    const data = Buffer.alloc(body.length + 12);
    data.writeUInt32BE(body.length); data.write(tag, 4); body.copy(data, 8);
    data.writeUInt32BE(crc32(data.subarray(4, -4)), data.length - 4);
    return data;
}
const size = 1024, mask = size - 1, area = size * size;
const byte = x => Math.round(Math.max(0, Math.min(255, x)));
function png(name, pixels, channels = 3) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = channels === 1 ? 0 : 2;
    const stride = size * channels, rows = Buffer.alloc((stride + 1) * size);
    for (let i = 0; i < size; i++) rows.set(pixels.subarray(i * stride, (i + 1) * stride), i * (stride + 1) + 1);
    save(name + '.png', Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
        chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
}

// Wrap every octave and both neighbours of every normal.
function grain(nx, ny) {
    const grid = Float32Array.from({ length: nx * ny }, () => random() - 0.5);
    const smooth = t => t * t * (3 - 2 * t);
    return (x, y) => {
        const u = x * nx / size, v = y * ny / size, i = Math.floor(u), j = Math.floor(v);
        const left = i % nx, right = (i + 1) % nx, top = j % ny * nx, bottom = (j + 1) % ny * nx;
        const f = smooth(u - i), g = smooth(v - j);
        return (grid[top + left] * (1 - f) + grid[top + right] * f) * (1 - g) +
            (grid[bottom + left] * (1 - f) + grid[bottom + right] * f) * g;
    };
}
const edge = (x, period) => Math.abs((x + period / 2) % period - period / 2);
const fall = (d, r) => Math.max(0, 1 - d / r);
function paint(name) {
    const colour = Buffer.alloc(area * 3), normal = Buffer.alloc(area * 3), rough = Buffer.alloc(area), height = new Float32Array(area);
    const cloud = grain(6, 6), flakes = grain(32, 32), pits = grain(128, 128), streak = grain(128, 5), scale = grain(256, 256);
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
        const p = cloud(x, y), q = flakes(x, y), s = streak(x, y), grit = pits(x, y) + scale(x, y) * 0.55;
        const speck = random() - 0.5, corrosion = p + q * 0.55 + s * 0.4 + grit * 0.32 + speck * 0.1;
        const rust = Math.min(1, Math.max(0, corrosion * 4 + 0.32));
        let light = 1, relief = 0, shine = 0, steel = 105;
        if (name === 'grate') {
            const a = edge(x, 32), b = edge(y, 128), frame = Math.min(edge(x, 512), edge(y, 512));
            const bar = Math.max(fall(a, 8), fall(b, 6), fall(frame, 15));
            const lit = Math.min(1, bar * 3);
            light = 0.085 + lit * 0.62 + bar * 0.32;
            relief = lit * 4 + bar * 2; shine = bar * 110; steel = 88;
        } else if (name === 'pipe') {
            const joint = edge(y, 256), weld = fall(Math.abs(joint - 12), 5);
            const band = fall(joint, 14);
            light = 0.8 + band * 0.31 - fall(joint, 36) * 0.28 + weld * 0.25 + s * 0.24;
            relief = band * 5 + weld * (1.2 + grit) - fall(edge(x, 512), 6);
            shine = 62 + weld * 36; steel = 125;
        } else {
            const wall = name === 'wall', dx = edge(x, 512), dy = edge(y, wall ? 1024 : 256);
            const seam = Math.min(dx, dy), bolt = Math.hypot(dx - 18, edge(y + 64, 128));
            const head = fall(bolt, 7), channel = fall(seam, 4);
            const shade = wall ? fall(y, 110) * 0.52 + fall(size - y, 78) * 0.43 : 0;
            light = 1 - shade - channel * 0.65 - fall(seam, 18) * 0.22 - fall(bolt, 13) * 0.47 + head * 0.58;
            relief = -channel * 3 + head * 5 + fall(Math.abs(seam - 6), 3);
            if (!wall) { light *= 0.79 + fall(dy, 24) * 0.19; relief += fall(dy, 24) * 6; }
            shine = 18 + head * 80;
        }
        const value = steel + 38 * p + 24 * q + 22 * s + 30 * grit + 34 * speck;
        colour[3 * i] = byte((value + rust * 37) * light);
        colour[3 * i + 1] = byte((value * 1.04 - rust * 41) * light);
        colour[3 * i + 2] = byte((value * 1.02 - rust * 68) * light);
        rough[i] = byte(185 + rust * 58 - shine + 38 * grit + speck * 18);
        height[i] = relief + 1.2 * q + (grit + speck * 0.4) * (0.24 + rust * 0.79) - rust * 0.8;
    }
    for (let i = 0; i < area; i++) {
        const row = i & ~mask;
        const x = height[row + ((i - 1) & mask)] - height[row + ((i + 1) & mask)];
        const y = height[(i + size) % area] - height[(i + area - size) % area];
        const k = 127 / Math.sqrt(4 + x * x + y * y);
        normal[i * 3] = byte(128 + x * k); normal[i * 3 + 1] = byte(128 + y * k); normal[i * 3 + 2] = byte(128 + 2 * k);
    }
    png(name + '-colour', colour); png(name + '-normal', normal); png(name + '-rough', rough, 1);
}
for (const name of ['wall', 'grate', 'pipe', 'ceiling']) paint(name);

const surfaces = { wall: [2.75, 0.25], grate: [2, 0.46], pipe: [1.5, 0.38], ceiling: [3, 0.22] };
const manifest = Buffer.from(JSON.stringify({ version: 1, decoded, surfaces, files }));
if (!web) writeFileSync(dir + '/manifest.json', manifest);
const header = Buffer.alloc(4);
header.writeUInt32LE(manifest.length);
const pack = Buffer.concat([header, manifest, ...parts]);
const hash = createHash('sha256').update(pack).digest('hex').slice(0, 16);
writeFileSync(dir + '/pipes.pack', pack);
if (web) writeFileSync(dir + '/version', hash);
console.log('Pipes', hash, pack.length, 'bytes');
