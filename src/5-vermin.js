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
