// ---------- The quiet room: walls that swallow every sound, until all that is left is you ----------
// It is on one floor or another, never twice in a game. The world outside stands still while you are in it
const HUSH = { size: 7, high: 4.4, away: 420, locked: 120, comes: 100 };
let hushed = null, quietDone = false;
function quietSign(room, paint, w, h) { return new THREE.MeshStandardMaterial({ map: room.own(canvasTexture(w, h, paint)), roughness: 0.7 }); }
function layQuiet(w, start) {
    const f = w.takeFace(farFrom(start, 9)); if (!f) return;
    const B = (x, y, z) => new THREE.BoxGeometry(x, y, z), g = w.onFace(f, 0.05);
    w.piece(g, B(1.5, 2.45, 0.1), MAT.dark, 0, 1.22, 0); w.piece(g, B(1.16, 2.2, 0.1), MAT.steel, 0, 1.1, 0.05); w.piece(g, B(0.05, 0.5, 0.07), MAT.dark, 0.44, 1.1, 0.13);
    w.piece(g, new THREE.PlaneGeometry(0.8, 0.3), quietSign(w, (c, W, H) => { c.fillStyle = '#c9c2ae'; c.fillRect(0, 0, W, H); c.fillStyle = '#1a1512'; c.textAlign = 'center'; c.font = 'bold 74px Arial, sans-serif'; c.fillText('QUIET ROOM', W / 2, 92, W - 40); c.font = '34px Arial, sans-serif'; c.fillText('NO SOUND LEAVES. NO SOUND ENTERS', W / 2, 150, W - 40); grime(c, W, H, 2500); }, 512, 192), 0, 1.72, 0.106);
    const cx = f.x + HUSH.away, cz = f.z + HUSH.away, S = HUSH.size / 2, H = HUSH.high, foam = MAT.foam = MAT.foam || new THREE.MeshStandardMaterial({ color: 0x3b3d42, roughness: 1 });
    // Foam wedges, a quarter turn from one to the next, on the walls and overhead
    const wedge = (turn, place) => { const p = new THREE.ConeGeometry(0.35, 0.42, 4, 1, true).rotateY(Math.PI / 4).scale(1, 1, 0.42); const all = [-0.165, 0.165].map(o => p.clone().translate(0, 0.21, o)); for (const q of all) { if (turn) q.rotateY(Math.PI / 2); w.merge(place(q), foam); } };
    for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) wedge((i + j) % 2, q => q.rotateX(Math.PI).translate(cx - S + 0.25 + i * 0.5, H, cz - S + 0.25 + j * 0.5));
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const turn = Math.atan2(nx, nz);
        for (let i = 0; i < 14; i++) for (let j = 0; j < 9; j++) { const u = -S + 0.25 + i * 0.5; if (nz === 1 && Math.abs(u) < 0.8 && j < 5) continue; wedge((i + j) % 2, q => q.rotateX(Math.PI / 2).translate(u, 0.25 + j * 0.5, -S).rotateY(turn).translate(cx, 0, cz)); }
        w.merge(new THREE.PlaneGeometry(HUSH.size, H).translate(0, H / 2, -S).rotateY(turn).translate(cx, 0, cz), foam);
        const a = S + 0.5, x = cx - nx * a, z = cz - nz * a, hx = nx ? 0.95 : a + 1, hz = nz ? 0.95 : a + 1; w.colliders.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, top: 2, tall: true });
    }
    w.merge(new THREE.PlaneGeometry(HUSH.size, HUSH.size).rotateX(-Math.PI / 2).translate(cx, 0, cz), foam); w.merge(new THREE.PlaneGeometry(HUSH.size, HUSH.size).rotateX(Math.PI / 2).translate(cx, H, cz), foam);
    // The door, from the inside. Others have waited here
    const inside = new THREE.Group(); inside.position.set(cx, 0, cz - S + 0.06); w.add(inside); w.piece(inside, B(1.5, 2.5, 0.1), MAT.dark, 0, 1.25, 0);
    w.piece(inside, new THREE.PlaneGeometry(1.2, 2.2), quietSign(w, (c, W, Hh) => {
        c.fillStyle = '#6d7068'; c.fillRect(0, 0, W, Hh); grime(c, W, Hh, 9000); c.lineCap = 'round';
        const mark = (x, y, X, Y, ink, wide) => { c.strokeStyle = ink; c.lineWidth = wide; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + X) / 2 + rand(-6, 6), (y + Y) / 2 + rand(-6, 6), X, Y); c.stroke(); };
        for (let k = 0; k < 9; k++) { const x = 60 + k % 3 * 140 + rand(-9, 9), y = 60 + Math.floor(k / 3) * 74; for (let i = 0; i < 4; i++) mark(x + i * 17, y, x + i * 17 + rand(-4, 4), y + 48, '#d8d4c4', 3); mark(x - 12, y + 42, x + 66, y + 6, '#d8d4c4', 3); }
        c.save(); c.translate(W / 2, 400); c.rotate(-0.05); c.fillStyle = '#3d0503'; c.textAlign = 'center'; c.font = 'bold 82px "Comic Sans MS", cursive'; c.fillText('IT LIKS THE', 0, 0, W - 60); c.fillText('QUITE', 0, 84, W - 60); c.fillText('DONT LOOK UP', 0, 178, W - 50); c.restore();
        for (let k = 0; k < 5; k++) for (let i = 0; i < 4; i++) { const x = 90 + k * 75 + i * 13; mark(x, 660 + rand(0, 30), x + rand(-30, 30), 830 + rand(0, 90), k % 2 ? '#4a0806' : '#c8c4b4', rand(2, 5)); } // nails
    }, 512, 940), 0, 1.1, 0.056);
    const seat = [cx + 0.6, cz + 0.5]; for (const [x, y, z, a, b, c] of [[0, 0.46, 0, 0.44, 0.04, 0.44], [0, 0.75, 0.21, 0.44, 0.5, 0.03], [-0.19, 0.23, -0.19, 0.04, 0.46, 0.04], [0.19, 0.23, -0.19, 0.04, 0.46, 0.04], [-0.19, 0.23, 0.19, 0.04, 0.46, 0.04], [0.19, 0.23, 0.19, 0.04, 0.46, 0.04]]) w.merge(B(a, b, c).translate(seat[0] + x, y, seat[1] + z), MAT.dark);
    w.colliders.push({ minX: seat[0] - 0.24, maxX: seat[0] + 0.24, minZ: seat[1] - 0.24, maxZ: seat[1] + 0.24, top: 0.9, low: true });
    const out = { x: f.x + f.nx * 0.8, z: f.z + f.nz * 0.8, yaw: Math.atan2(-f.nx, -f.nz) }, busy = () => hunters.some(h => h.state === 'chase') || phantom?.mode || grudge?.mode || P.question || strayBusy();
    w.quiet = { cx, cz, out };
    w.usables.push({ x: out.x, z: out.z, hold: 0, text: () => quietDone || escape ? null : standing().length < team.length ? 'NOT WITHOUT THE OTHER ONE' : busy() ? 'NOT NOW. SOMETHING IS WITH YOU' : 'ENTER THE QUIET ROOM', use: () => { if (!quietDone && !escape && !busy() && standing().length === team.length) enterQuiet(); } });
}
function enterQuiet() {
    const q = world.quiet, body = new Creature('grudge'); body.group.visible = false; world.add(body.group);
    hushed = { ...q, t: 0, body, mode: 'wait', at: 0, breath: 4, drip: 0, door: false, spot: null };
    hushed.use = { x: q.cx, z: q.cz - HUSH.size / 2 + 0.75, hold: 0, text: () => hushed?.door ? 'OPEN THE DOOR' : 'LOCKED', use: () => { if (!hushed.door) { audio.play('slamHit', { vol: 0.18, rate: 1.5, wet: 0 }); return; } if (hushed.mode === 'wait' && hushed.spot) { springQuiet(); return; } leaveQuiet(); } }; // it does not let you go without a goodbye
    world.usables.push(hushed.use);
    const me = P; team.forEach((p, i) => { usePlayer(p); P.keep = { battery: Math.max(35, P.battery), sanity: P.sanity }; P.battery = P.keep.battery; closeNote(); pos.set(q.cx + (team.length > 1 ? (i - 0.5) * 1.3 : 0), EYE, q.cz - 1.6); P.yaw = Math.PI; P.pitch = 0; P.glow = null; P.holdTarget = null; fx.fade = 1; fx.glitch = 0; ui['danger-vignette'].style.opacity = 0; wipeClaws(); }); usePlayer(me);
    audio.play('slamDoor', { vol: 0.9, wet: 0 }); audio.still(true);
}
function leaveQuiet() {
    const q = hushed; world.usables = world.usables.filter(u => u !== q.use); q.body.group.visible = false; hushed = null; quietDone = true;
    const me = P; team.forEach((p, i) => { usePlayer(p); pos.set(q.out.x + (team.length > 1 ? (i - 0.5) * 0.5 : 0), EYE, q.out.z); world.push(pos, RADIUS); P.yaw = q.out.yaw; P.pitch = 0; P.glow = null; P.battery = 100; P.holdTarget = null; P.hint = null; fx.fade = 1; ui['hud-hint'].classList.remove('on'); }); usePlayer(me);
    audio.still(false); audio.play('slamDoor', { vol: 0.7 }); addCoins(5); showToast('YOU STAYED. +5 COINS, AND A FULL BATTERY', 3200);
}
function dropQuiet() { if (!hushed) return; hushed = null; audio.still(false); } // the game was left from in there
function quietAngle(s) { const d = camera.getWorldDirection(new THREE.Vector3()), v = new THREE.Vector3(s.x - pos.x, HUSH.high - 0.7 - pos.y, s.z - pos.z).normalize(); return d.dot(v); }
function springQuiet() { const q = hushed; q.mode = 'seen'; q.at = 0; q.who = P; q.body.twitch = [0.9, 1.1, 0.5]; audio.play('bones', { vol: 1, rate: 0.75, wet: 0 }); }
function updateQuiet(dt) {
    const q = hushed, g = q.body.group; q.t += dt; q.at += dt;
    const used = smooth(3, 30, q.t), left = Math.max(0, HUSH.locked - q.t), up = standing();
    if (!q.door && q.t >= HUSH.locked && (q.mode === 'wait' || q.mode === 'after' && q.at > 2.5)) { q.door = true; audio.play('locker', { vol: 0.35, wet: 0 }); }
    if (q.mode === 'wait') {
        // It is simply there, once nobody is looking. Nothing tells you
        if (!q.spot && q.t > HUSH.comes) { const s = { x: q.cx + rand(-2, 2), z: q.cz + rand(-2, 2) }; if (up.every(p => { usePlayer(p); return quietAngle(s) < 0.35 && dist2(s, pos) > 0.9; })) { q.spot = s; g.position.set(s.x, HUSH.high - 0.36, s.z); g.rotation.set(0, rand(0, 6), Math.PI); g.visible = true; q.body.arch = 1; q.body.jaw = 0.1; } }
        if (q.spot) {
            q.body.arch = 1; q.body.animate(dt * 0.35, 0, { jaw: 0.35 });
            for (const p of up) { usePlayer(p); if (P.light && P.battery > 0 && P.flashFail <= 0 && quietAngle(q.spot) > 0.945) { springQuiet(); break; } }
            if (q.mode === 'wait' && q.t > HUSH.locked + 4 && (q.drip -= dt) < 0) { q.drip = rand(3, 5); audio.play('drip', { out: audio.ctx && audio.panner(q.spot.x, 3.8, q.spot.z), vol: 1.5, wet: 0 }); }
        }
    } else {
        usePlayer(q.who); const s = q.spot, f = forward();
        if (q.mode === 'seen') {
            q.body.arch = 1; q.body.animate(dt, 0, { jaw: 1 }); P.glow = { x: s.x, y: 2.6, z: s.z, color: 0xcfdcff, range: 4, power: 0.8 };
            if (q.at > 0.55) { q.mode = 'fall'; q.at = 0; audio.play('scream_grudge', { vol: 1.15, wet: 0 }); audio.sting(); P.bpm = 176; if (!calm) fx.white = 0.6; }
        } else if (q.mode === 'fall') {
            const t = Math.min(1, q.at / 0.26); q.body.arch = 1 - t; q.body.animate(dt, 0, { reach: 1, jaw: 1.3 });
            g.rotation.set(0, Math.atan2(pos.x - s.x, pos.z - s.z), Math.PI * (1 - t)); g.position.set(lerp(s.x, pos.x + f.x * 0.6, t), lerp(HUSH.high - 0.36, 0, t), lerp(s.z, pos.z + f.z * 0.6, t)); P.shake = calm ? 0.2 : 0.8;
            if (t === 1) { q.mode = 'face'; q.at = 0; audio.play('slamHit', { vol: 1, wet: 0 }); }
        } else if (q.mode === 'face') {
            q.body.arch = 0; q.body.animate(dt, 0, { reach: 1, jaw: 1.35 }); g.rotation.z = 0; faceCamera(q.body, 0.46 - Math.min(0.2, q.at * 0.22) + (calm ? 0 : rand(-0.008, 0.008))); P.shake = calm ? 0.15 : 0.7; fx.red = 0.35;
            if (q.at > 1.05) { q.mode = 'after'; q.at = 0; g.visible = false; P.glow = null; P.flashFail = 2.4; P.keep.sanity = Math.max(5, P.keep.sanity - 10); audio.deafen(3); }
        }
    }
    for (const p of up) { // the body, which has been this loud all along
        usePlayer(p); const shocked = q.mode !== 'wait', want = q.mode === 'after' ? 150 - Math.min(70, q.at * 5) : shocked ? 178 : 74 - used * 14 + (P.running ? 30 : P.moving ? 8 : 0);
        P.battery = P.keep.battery; P.sanity = P.keep.sanity; P.bpm += (want - P.bpm) * Math.min(1, dt * (want > P.bpm ? 1.2 : 0.3)); P.heart -= dt; P.beat += dt;
        const first = p === up[0];
        if (P.heart <= 0) { P.heart = 60 / P.bpm; P.beat = 0; if (first) { audio.play('heart', { vol: 0.25 + used * 0.85 + (shocked ? 0.35 : 0), rate: rand(0.95, 1), wet: 0 }); audio.play('blood', { vol: 0.08 + used * 0.42, rate: clamp(P.bpm / 66, 0.9, 1.7), delay: 0.12, wet: 0 }); } }
        if (first && (q.breath -= dt) < 0 && q.mode !== 'seen' && q.mode !== 'fall' && q.mode !== 'face') { const fast = q.mode === 'after' && q.at < 16 || P.running || P.tired; audio.play('pant', { vol: fast ? 0.5 : 0.1 + used * 0.24, rate: fast ? rand(1.05, 1.2) : rand(0.62, 0.7), wet: 0 }); q.breath = fast ? 0.98 : rand(3.1, 3.7); }
        drawHeart(); fx.fade = Math.max(0, fx.fade - dt * 1.2); fx.white = Math.max(0, fx.white - dt * 3); fx.red = Math.max(0, fx.red - dt); fx.glitch = Math.max(0, fx.glitch - dt * 1.6); fx.warp = 0;
        updateHud(); ui['hud-obj'].textContent = q.door ? 'OPEN' : 'LOCKED IN'; ui['hud-threat-text'].textContent = 'SILENCE'; ui['hud-threat'].className = 'hud-threat'; ui['hud-extra'].textContent = q.door ? '' : `DOOR ${fmt(left)}`;
        const say = q.door && q.mode === 'wait' && q.t > HUSH.locked + 14 ? 'THE DOOR IS OPEN. SOMETHING IS DRIPPING' : q.door ? 'THE DOOR IS OPEN' : shocked ? '' : q.t < 9 ? 'THE DOOR OPENS BY ITSELF IN 2 MINUTES' : q.t > 16 && q.t < 24 ? 'LISTEN. THAT IS YOUR OWN BLOOD' : q.t > 60 && q.t < 67 ? 'NOTHING IS IN HERE WITH YOU' : '', box = ui['hud-hint'];
        if (say && box.textContent !== say) box.textContent = say; box.classList.toggle('on', Boolean(say));
    }
    if (audio.ctx && up.length) { usePlayer(up[0]); audio.listen(pos.x, pos.y, pos.z, P.yaw); }
}
