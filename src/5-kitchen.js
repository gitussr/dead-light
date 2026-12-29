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
