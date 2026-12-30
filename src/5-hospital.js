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
