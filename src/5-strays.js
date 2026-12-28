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
