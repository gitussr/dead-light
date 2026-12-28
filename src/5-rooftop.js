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
