// ---------- The gun ----------
// You never see it: only a dot to aim with, a flash and a bang. It kills rats. It does not kill what is already dead
let gun = null, gunSafe = null, gunFound = false; // gunSafe: what you had when this floor began, for TRY AGAIN
const GUN_SAY = ['', 'one', 'two', 'three', 'four', 'five'];
const gunHere = id => id === 'endless' || (typeof id === 'number' && id > 0 && !LEVELS[id].final); // never Underground: that floor stays simple
function findGun() {
    gunFound = true;
    gun = { who: P.id, left: 6, wait: 0.6, flash: 0, fake: Math.random() < 0.2, told: {}, back: false }; // one time in five there never was a gun
    audio.play('gunLoad', { vol: 0.8 }); readNote('6 BULLETS.\nMAKE THEM COUNT.\n\nIT WORKS. I TRYED IT ON A RAT.');
    const r = world.rats?.find(r => !r.home); if (r) placeRat(r, 3, 7); // something to practise on
    armed();
}
function armed() { const me = P; everyone.forEach(p => { p.ui.crosshair.classList.toggle('armed', Boolean(gun) && gun.who === p.id); }); document.body.classList.toggle('armed', Boolean(gun)); usePlayer(me); }
function gunFrom(saved) { gun = saved ? { ...saved, wait: 0, flash: 0, told: { ...saved.told } } : null; armed(); }
const gunTell = (key, text, ms = 2600) => { if (gun.told[key]) return; gun.told[key] = true; after(0.9, () => showToast(text, ms)); };
function aimRay(far = 45) { // where the shot goes, and how far until a wall
    const o = pos.clone(), d = camera.getWorldDirection(new THREE.Vector3()); let end = far;
    for (let t = 0.4; t < far; t += 0.2) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < 0 || y > (world.ceiling || 9) || !world.clear(o.x, o.z, x, z)) { end = t; break; } }
    return { o, d, end };
}
function rayNear({ o, d, end }, x, y, z, r) { // how far along the ray it passes this ball, or nothing
    const t = (x - o.x) * d.x + (y - o.y) * d.y + (z - o.z) * d.z; if (t < 0.2 || t > end + 0.5) return Infinity;
    return Math.hypot(o.x + d.x * t - x, o.y + d.y * t - y, o.z + d.z * t - z) < r + t * 0.006 ? t : Infinity;
}
function rayBody(ray, p, tall = 1.95, wide = 0.45) { // something standing up
    const { o, d, end } = ray, flat = Math.hypot(d.x, d.z) || 1e-6, t = ((p.x - o.x) * d.x + (p.z - o.z) * d.z) / (flat * flat), y = o.y + d.y * t;
    return t > 0.2 && t < end + 0.4 && y > -0.1 && y < tall && Math.hypot(o.x + d.x * t - p.x, o.z + d.z * t - p.z) < wide ? t : Infinity;
}
function rayPipe(ray, [a, b, r]) { // the closest the shot comes to a pipe
    const u = new THREE.Vector3().subVectors(b, a), w = new THREE.Vector3().subVectors(ray.o, a), A = u.dot(u), B = u.dot(ray.d), C = u.dot(w), D = ray.d.dot(w), q = A - B * B, s = clamp(q < 1e-5 ? 0 : (C - B * D) / q, 0, 1), on = a.clone().addScaledVector(u, s), t = on.clone().sub(ray.o).dot(ray.d);
    return t > 0.4 && t < ray.end + 0.6 && ray.o.clone().addScaledVector(ray.d, t).distanceTo(on) < r + 0.05 ? [t, on] : [Infinity];
}
function gunTarget() {
    const ray = aimRay(), hits = [], add = (t, what, thing, at) => { if (t < Infinity) hits.push({ t, what, thing, at }); };
    for (const r of world.rats || []) if (r.g.visible) add(rayNear(ray, r.p.x, r.p.y + 0.06, r.p.z, 0.17), 'rat', r);
    for (const d of world.strays || []) if (d.g.visible && ['wait', 'friend', 'afraid'].includes(d.state)) add(rayNear(ray, d.x, 0.24, d.z, 0.27), 'stray', d);
    for (const h of hunters) if (!h.busy && h.grace <= 0) add(rayBody(ray, h.p), 'ghost', h);
    if (grudge?.mode && grudge.mode !== 'kill') add(rayBody(ray, grudge.p), 'her', grudge);
    if (phantom?.mode === 'stand' || phantom?.mode === 'behind') add(rayBody(ray, phantom.body.group.position), 'phantom', phantom);
    if (world.eater?.body.group.visible) add(rayBody(ray, world.eater.p, 1.3, 0.7), 'eater', world.eater);
    for (const u of world.usables) if (u.box && !u.open) add(rayNear(ray, u.at.x, 0.3, u.at.z, 0.34), 'lock', u);
    for (const f of world.fixtures) if (f.mode !== 'dead' && f.level > 0.05) add(rayNear(ray, f.x, f.y, f.z, def().final ? 0.5 : 0.4), 'lamp', f);
    for (const p of world.pipes) { const [t, at] = rayPipe(ray, p); add(t, 'pipe', p, at); }
    return { ray, hit: hits.sort((a, b) => a.t - b.t)[0] };
}
function shoot() {
    if (!gun || gun.who !== P.id || P.hidden || P.noteOpen || P.question || gun.wait > 0) return;
    gun.wait = 0.42;
    if (hushed || strayBusy()) { audio.play('gunLoad', { vol: 0.4, rate: 1.5, wet: 0 }); return; } // it will not fire in there
    if (gun.fake && (P.sanity < 45 || gun.left <= 3)) { // it was never there
        gun = null; armed(); audio.hush(3); audio.play('tick', { vol: 0.9, wet: 0 }); audio.play('childBang', { vol: 1, delay: 0.75, wet: 0.3 }); after(1.5, () => showToast('YOU ARE HOLDING NOTHING', 3200, true)); P.sanity = Math.max(1, P.sanity - 8); return;
    }
    if (!gun.left) { audio.play('tick', { vol: 0.8, wet: 0.2 }); return; }
    const { ray, hit } = gunTarget(), at = hit ? ray.o.clone().addScaledVector(ray.d, hit.t) : null;
    gun.left--; gun.flash = 0.13; gun.triple = null;
    audio.play('gunshot', { vol: 1.2, rate: rand(0.95, 1.05), wet: 0.9 }); audio.deafen(1.4);
    if (!calm) P.shake = Math.max(P.shake, 0.5); P.pitch = Math.min(1.4, P.pitch + 0.035); P.bpm = Math.min(188, P.bpm + 18);
    if (hit?.what === 'pipe') { // the one clever use: the noise is over there
        const p = hit.at; audio.play('clang', { out: audio.at(p.x, p.z, p.y), vol: 1.6, rate: rand(0.85, 1.15) }); makeNoise(p.x, p.z, 60); gunTell('pipe', 'THE PIPE RINGS. THEY GO TO THE SOUND, NOT TO YOU');
    } else { makeNoise(pos.x, pos.z, 60); if (hit?.what !== 'ghost') gunTell('loud', 'EVERYTHING ON THIS FLOOR HEARD THAT'); }
    // The flash shows what is really there: one, with two more beside it
    const near = hit?.what === 'ghost' ? hit.thing : hunters.filter(h => !h.busy && h.grace <= 0 && h.role !== 'runner' && dist2(h.p, pos) < 13 && facing(h.p) > 0.7 && sees(h.p, pos))[0];
    if (near) {
        const s = { x: -(near.p.z - pos.z), z: near.p.x - pos.x }, l = Math.hypot(s.x, s.z) || 1; gun.triple = { h: near, extra: [] }; near.body.group.visible = true;
        for (const [b, k] of [[phantom && !phantom.mode ? phantom.body : null, 1.1], [grudge && !grudge.mode ? grudge.body : null, -1.2]]) if (b) { const x = near.p.x + s.x / l * k, z = near.p.z + s.z / l * k; if (world.blocked(x, z, 0.3)) continue; b.group.position.set(x, 0, z); b.group.rotation.set(0, Math.atan2(pos.x - x, pos.z - z), 0); b.group.visible = true; gun.triple.extra.push(b); }
    }
    if (hit) gunHit(hit, at);
    // Someone is counting
    const left = gun.left, side = pick([-1, 1]); after(hit?.what === 'ghost' ? 2.6 : 1.3, () => left ? audio.ear(GUN_SAY[left], side, 0.8, 0) : audio.ear('childLaugh', side, 0.6, 0));
}
function gunHit({ what, thing }, at) {
    if (what === 'rat') {
        world.rats = world.rats.filter(r => r !== thing); thing.g.rotation.set(0, thing.yaw, 1.5); thing.p.y = thing.home ? thing.p.y : 0.03; thing.g.scale.set(1.15, 0.6, 1.1);
        const m = world.add(new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75).rotateX(-Math.PI / 2), rawMats().blood)); m.position.set(thing.p.x, thing.p.y - 0.015, thing.p.z); m.rotation.y = rand(0, 6);
        audio.play('squeak', { out: audio.at(thing.p.x, thing.p.z, 0.1), vol: 0.9, rate: 0.7 }); audio.play('stepGoo', { out: audio.at(thing.p.x, thing.p.z, 0.1), vol: 1.6 }); addScore(20);
        if (Math.random() < 0.4) after(0.5, () => { addCoins(1); showToast('IT HAD EATEN A COIN. +1', 1800); }); else gunTell('rat', 'ONE SHOT. THIS GUN WORKS');
    } else if (what === 'stray') {
        if (thing.bad) { // it only smiles
            thing.good.g.visible = false; thing.bad.g.visible = true; thing.bad.g.scale.setScalar(1); thing.bad.head.rotation.set(-0.25, 0, 0.5); thing.bad.jaw.rotation.set(0.3, 0, 0); audio.hush(2); audio.play('childLaugh', { out: audio.at(thing.x, thing.z, 0.3), vol: 1.1, rate: 0.7 });
            after(1.1, () => { if (thing.state === 'wait') { thing.good.g.visible = true; thing.bad.g.visible = false; thing.bad.g.scale.setScalar(thing.kind === 'cat' ? 1.75 : 1.45); } }); return;
        }
        // The shot goes wide. It runs, and the others heard
        audio.play(CRY[thing.kind].sad, { out: audio.at(thing.x, thing.z, 0.3), vol: 1.5, rate: 1.4 }); P.sanity = Math.max(1, P.sanity - 50); P.flashFail = Math.max(P.flashFail, 0.7); thing.state = 'gone'; after(0.15, () => { thing.g.visible = false; });
        for (const d of world.strays) if (d.state === 'wait' && !d.bad) d.state = 'afraid'; after(1.2, () => showToast('IT TRUSTED YOU. SANITY -50%', 3200, true));
    } else if (what === 'lock') { const key = bag.key; bag.key = true; audio.play('clang', { out: audio.at(at.x, at.z, 0.4), vol: 1, rate: 1.7 }); openBox(thing); bag.key = key; }
    else if (what === 'lamp') {
        thing.mode = 'dead'; thing.level = 0; audio.play('lampPop', { out: audio.at(thing.x, thing.z, thing.y), vol: 1.5 });
        if (def().final) { blackout = 5; for (const h of hunters) h.lost = 4; after(0.5, () => showToast('THE LIGHTS GO OUT. THEY CANNOT FIND YOU. RUN', 2600)); }
    } else if (what === 'ghost') {
        if (thing.role === 'runner') { audio.play('childLaugh', { vol: 0.5, rate: 0.7 }); return; }
        // It stops. It tilts its head. Then it comes
        thing.shot = 1.5; thing.body.twitch = [0, 0.2, 1.1]; audio.hush(1.7); audio.play('bones', { out: audio.at(thing.p.x, thing.p.z, 1.6), vol: 1.3, rate: 0.7, delay: 0.5 });
        if (!gun.back) { gun.back = true; const f = forward(), x = pos.x - f.x * 1.2, z = pos.z - f.z * 1.2; audio.play('casing', { out: audio.at(x, z, 0.1), vol: 1.5, delay: 0.95 }); after(3.6, () => audio.ear('youDropped', pick([-1, 1]), 0.9, 0)); }
    } else if (what === 'her') { if (thing.mode === 'peep') { thing.hunt = true; thing.mode = 'drop'; thing.t = 0; audio.scream(thing.p.x, thing.p.z, 1.2, 'grudge'); } }
    else if (what === 'phantom' || what === 'eater') audio.play('childLaugh', { out: audio.at(at.x, at.z, 1.5), vol: 1, rate: 0.75 });
}
function updateGun(dt) { // runs after the creatures have moved, for whoever holds it
    if (!gun) return;
    const me = P; usePlayer(everyone[gun.who]); gun.wait -= dt;
    if (gun.flash > 0) {
        gun.flash -= dt; const on = gun.flash > 0, f = forward();
        P.glow = on ? { x: pos.x + f.x * 0.5, y: pos.y - 0.1, z: pos.z + f.z * 0.5, color: 0xffe0b0, range: 26, power: calm ? 1.2 : 2.6 } : null;
        if (gun.triple) { gun.triple.h.body.group.visible = on; if (!on) { gun.triple.extra.forEach(b => { b.group.visible = false; }); gun.triple = null; } }
    }
    // Point it at a frightened animal, and it knows
    if ((gun.look = (gun.look || 0) - dt) < 0 && P.state === 'up' && world.strays?.length) {
        gun.look = 0.15; const ray = aimRay(9);
        for (const d of world.strays) { const was = d.cower; d.cower = !d.bad && d.state !== 'gone' && gun.left > 0 && rayNear(ray, d.x, 0.24, d.z, 0.3) < Infinity; if (d.cower && !was && !(clock < d.cried)) { d.cried = clock + 4; audio.play(CRY[d.kind].sad, { out: audio.at(d.x, d.z, 0.3), vol: 1, rate: 1.35 }); } }
    }
    usePlayer(me);
}
