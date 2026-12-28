// ---------- The boy in the corner ----------
// He stands with his face to the wall, in a wet nightshirt, and something black runs out of him onto a dead rat. You hear it first. Do not put your light on him
function layBoy(w, start) {
    const f = w.takeFace(f => !f.outer && dist2(f, start) > 13) || w.takeFace(farFrom(start, 11)); if (!f) return;
    const m = boyMesh(), g = m.g, x = f.x + f.nx * 0.5, z = f.z + f.nz * 0.5, yaw = Math.atan2(-f.nx, -f.nz);
    g.position.set(x, 0, z); g.rotation.y = yaw; w.add(g); m.setMouth(0.12); m.head.rotation.x = 0.3; g.updateMatrixWorld(true);
    const lip = m.head.localToWorld(m.face.clone().add(new THREE.Vector3(0, -0.05, 0.02))), top = lip.y; // it comes out of his mouth
    const black = new THREE.MeshStandardMaterial({ color: 0x020202, roughness: 0.08 });
    const X = lip.x, Z = lip.z, stream = w.add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.013, 1, 7).translate(0, -0.5, 0), black)); stream.position.set(X, top, Z); stream.scale.y = top - 0.05;
    const pool = w.add(new THREE.Mesh(new THREE.CircleGeometry(0.42, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 0.05 }))), v = pool.geometry.attributes.position; pool.position.set(X + f.nx * 0.2, 0.012, Z + f.nz * 0.2); for (let i = 1; i < v.count; i++) { const k = 0.72 + 0.5 * noise3(v.getX(i) * 6 + 9, 1, v.getZ(i) * 6 + 9); v.setX(i, v.getX(i) * k); v.setZ(i, v.getZ(i) * k); }
    const parts = ratParts(1), rat = new THREE.Group(); for (const [geo, mat, y, zz] of [[parts.body, RAT_MAT.hide, 0, 0], [parts.tail, RAT_MAT.bare, 0.048, -0.112]]) { const pale = mat.clone(); pale.color.multiplyScalar(2.6); const m = new THREE.Mesh(geo, pale); m.position.set(0, y, zz); rat.add(m); }
    rat.rotation.set(0, rand(0, 6), 1.55); rat.position.set(X + f.nx * 0.1, 0.07, Z + f.nz * 0.1); rat.scale.setScalar(1.7); // grey, so it shows in the black
    w.add(rat);
    w.boy = { m, p: g.position, state: 'pour', t: 0, yaw, stream, pour: 0, seed: rand(0, 9), turn: 0 };
}
function updateBoy(dt) {
    const e = world.boy; if (!e || e.state === 'gone') return;
    const m = e.m, g = m.g, d = dist2(e.p, pos); e.t += dt;
    if (escape) { g.visible = e.stream.visible = false; e.state = 'gone'; if (e.sound) { audio.fade(e.sound.g, 0, 0.1); e.sound.s.stop(audio.ctx.currentTime + 0.6); e.sound = null; } return; }
    g.visible = d < 26; e.stream.visible = g.visible && e.state === 'pour'; e.stream.scale.x = e.stream.scale.z = 0.8 + 0.3 * noise3(clock * 14, e.seed, 1);
    if (e.state === 'pour' || e.state === 'turn') {
        const on = e.state === 'turn' ? smooth(0.5, 1.9, e.t) : 0, open = e.state === 'turn' ? smooth(1.7, 4.1, e.t) : 0, sway = Math.sin(clock * 0.8 + e.seed) * 0.02, jerk = on > 0 && on < 1 ? Math.floor(on * 9) / 9 : on; // it turns in clicks
        g.rotation.z = sway * 0.6; m.armL.rotation.x = m.armR.rotation.x = -sway; m.legL.rotation.x = m.legR.rotation.x = 0;
        m.head.rotation.set(0.3 * (1 - on) - open * 0.14, e.turn * jerk, on * 0.12 + open * Math.sin(clock * 39) * 0.02); m.setMouth(e.state === 'pour' ? 0.12 : lerp(0.12, 1, open)); // wider, and wider
    }
    if (gameState !== 'playing' || phase !== 'play') return;
    if (e.state === 'pour') {
        if (audio.ctx && d < 15 && (e.pour -= dt) < 0) { e.pour = 2.2; e.sound = audio.play('pour', { out: audio.at(e.p.x, e.p.z, 0.2), vol: 1.3, rate: rand(0.94, 1.06) }); }
        const me = P;
        for (const q of standing()) { usePlayer(q); const n = dist2(e.p, pos); if (n < 1.3 || n < 11 && P.light && P.flashFail <= 0 && facing(e.p) > 0.96 && world.clear(e.p.x, e.p.z, pos.x, pos.z)) { const a = Math.atan2(pos.x - e.p.x, pos.z - e.p.z) - e.yaw; e.turn = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(e.turn) < 0.4) e.turn = 0.4; e.state = 'turn'; e.t = 0; e.who = P; e.from = { x: pos.x, z: pos.z }; if (e.sound) audio.fade(e.sound.g, 0, 0.04); audio.hush(4.5); break; } }
        usePlayer(me);
    } else if (e.state === 'turn') {
        const out = () => audio.at(e.p.x, e.p.z, 1.1);
        if (!e.crack && e.t > 0.5) { e.crack = true; for (let i = 0; i < 4; i++) audio.play('bones', { out: out(), vol: 1.2, rate: rand(1, 1.4), delay: i * 0.33 }); }
        if (!e.croak && e.t > 1.9) { e.croak = true; const me = P; usePlayer(e.who); fright(46, 1.6); P.sanity = Math.max(1, P.sanity - 8); usePlayer(me); audio.play('creakDoor', { out: out(), vol: 0.9, rate: 0.6 }); audio.play('idle_grudge', { out: out(), vol: 1.4, rate: 1.35 })?.s.stop(audio.ctx.currentTime + 2.4); }
        if (e.t > 4.4) {
            e.state = 'flee'; e.t = 0; g.rotation.z = 0; audio.play('boyScream', { out: out(), vol: 1.7 });
            const away = [...world.spots].filter(s => world.nearestCell(s.x, s.z) >= 0).sort((a, c) => dist2(c, e.from) - dist2(a, e.from)).slice(0, 12).sort((a, c) => dist2(a, e.p) - dist2(c, e.p))[0]; e.home = away; e.field = away && world.field(away.x, away.z);
            for (const f of world.fixtures) if (!calm && !f.always && dist2(f, e.p) < 9) f.out = rand(0.3, 1);
        }
    } else {
        const to = e.field && world.follow(e.field, e.p.x, e.p.z, 5) || e.home || e.p, dx = to.x - e.p.x, dz = to.z - e.p.z, l = Math.hypot(dx, dz) || 1, step = Math.min(l, 7.4 * dt);
        e.p.x += dx / l * step; e.p.z += dz / l * step; world.push(e.p, 0.3); const a = Math.atan2(dx, dz) - g.rotation.y; g.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 14); e.run = (e.run || 0) + step * 5; const w = Math.sin(e.run); m.legL.rotation.x = w * 0.8; m.legR.rotation.x = -w * 0.8; m.armL.rotation.x = -w * 0.7; m.armR.rotation.x = w * 0.7; m.head.rotation.y *= Math.exp(-dt * 5); g.position.y = Math.abs(Math.cos(e.run)) * 0.03;
        if ((e.foot = (e.foot || 0) + step) > 0.62) { e.foot = 0; audio.play('stepGoo', { out: audio.at(e.p.x, e.p.z, 0.1), vol: 1.1, rate: rand(1.3, 1.6) }); } // small bare wet feet
        if (e.t > 6 || e.t > 0.7 && !world.clear(e.p.x, e.p.z, pos.x, pos.z) || l < 0.1) { e.state = 'gone'; g.visible = false; if (d < 25) after(1.2, () => audio.play('childLaugh', { out: audio.at(e.p.x, e.p.z, 1), vol: 0.8, rate: 0.85 })); }
    }
}
