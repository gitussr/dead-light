// ---------- The girl who looks round corners ----------
// Seldom: a white face leans out from behind a wall and looks. Then she drops over backwards and is gone on hands and feet,
// belly up, head hanging. Now and then she does not go away, she comes. A locker saves you, if you reach one
class Grudge extends Creature {
    constructor() { super('grudge'); this.arch = 0; this.peek = 0; }
    animate(dt, moved, o = {}) {
        this.phase += moved * 5.6;
        this.gait = moved > 0 ? 1 : 0;
        super.animate(dt, 0, { ...o, frozen: true });
        this.nextTwitch -= dt;
        if (this.nextTwitch < 0) { this.nextTwitch = rand(0.08, 0.9); this.twitch = [rand(-0.1, 0.1), rand(-0.3, 0.3), rand(-0.3, 0.3)]; }
        const frame = Math.floor(this.clock * 24);
        if (frame === this.frame) return;
        this.frame = frame;
        this.pose(this.phase, this.gait);
    }
    pose(ph, going) {
        const k = this.arch || 0, b = this.bones;
        super.pose(ph, k ? 0 : going);
        b.hips.rotation.order = 'YXZ';
        if (this.peek) { // leaning out sideways, one hand round the corner. + is her own left, where x grows
            const s = Math.sign(this.peek), n = Math.abs(this.peek), side = s > 0 ? 'R' : 'L';
            b.hips.rotation.z -= s * n * 0.1;
            b.spine.rotation.z -= s * n * 0.3;
            b.head.rotation.z = -s * n * 0.12 + this.twitch[2] * 0.4;
            b['arm' + side].rotation.set(-0.95 * n, 0, -s * 0.3 * n);
            b['fore' + side].rotation.x = -1.15 * n;
            b['hand' + side].rotation.x = 1.2 * n;
        }
        if (this.hair) { this.hair.visible = k < 0.5; this.hairDown.visible = k >= 0.5; }
        if (!k) return;
        // The bridge. Worked out from the side with her head towards -z, then turned round so she runs head first
        const mix = (bone, x, y, z) => { const r = b[bone].rotation; r.set(r.x + (x - r.x) * k, r.y + (y - r.y) * k, r.z + (z - r.z) * k); };
        const turn = (y, z, a) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
        const reach = (dy, dz, l1, l2, bend) => { // two bones from a joint to a point on the floor
            const d = Math.min(Math.hypot(dy, dz), l1 + l2 - 0.01), a = Math.atan2(-dz, -dy) + bend * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
            return [a, Math.atan2(-(dz + l1 * Math.sin(a)), -(dy + l1 * Math.cos(a)))];
        };
        const H = 0.72 + going * Math.sin(ph * 2) * 0.035, A = -1.3, B = A - 0.55, waist = turn(0.13, -0.01, A), neck = turn(0.61, 0.01, B);
        b.hips.position.y += (H - b.hips.position.y) * k;
        mix('hips', A, Math.PI, going * Math.sin(ph) * 0.1);
        mix('spine', B - A, going * Math.sin(ph) * 0.14, 0);
        mix('head', -2.6 - B + this.twitch[0], this.twitch[1] * 0.6, this.twitch[2]);
        ['L', 'R'].forEach((s, i) => {
            const m = i ? 1 : -1, step = off => { const t = ph + off + i * Math.PI; return [-0.27 * Math.cos(t) * going, Math.max(0, -Math.sin(t)) * 0.17 * going]; };
            const [hz, hy] = step(0), [fz, fy] = step(Math.PI * 0.85), sy = H + waist[0] + neck[0], sz = waist[1] + neck[1];
            const [a1, a2] = reach(0.07 + hy - sy, -0.16 + hz, 0.5, 0.49, 1), [l1, l2] = reach(0.09 + fy - H, 0.46 + fz, 0.49, 0.54, -1);
            mix('arm' + s, a1 - B - Math.PI * 2, 0, m * 0.38);
            mix('fore' + s, a2 - a1, 0, -m * 0.1);
            mix('hand' + s, 1.5 - a2, 0, 0);
            mix('leg' + s, l1 - A, 0, m * 0.3);
            mix('shin' + s, l2 - l1, 0, -m * 0.1);
        });
    }
}

let grudge = null;
function makeGrudge() {
    const body = new Grudge();
    body.group.visible = false;
    world.add(body.group);
    return { body, p: body.group.position, mode: null, t: 0, owner: null, wait: rand(...(def().pace?.girl || [45, 80])), peeps: 0, field: new Int32Array(world.gw * world.gd), pathTimer: 0, steer: null, stepped: 0 };
}
function hideGrudge(wait = rand(60, 110)) {
    if (!grudge) return;
    if (grudge.mode && grudge.owner) grudge.owner.glow = null;
    grudge.mode = null; grudge.wait = wait;
    grudge.body.group.visible = false;
    grudge.body.arch = grudge.body.peek = 0;
    grudge.p.y = 0;
}
// A place the player cannot see, half a step from one he can
function findCorner(near) {
    for (let i = 0; i < 90; i++) {
        const a = P.yaw + rand(-0.6, 0.6), d = rand(near, near + 4), x = pos.x - Math.sin(a) * d, z = pos.z - Math.cos(a) * d;
        if (world.blocked(x, z, 0.36) || world.clear(pos.x, pos.z, x, z)) continue;
        for (const s of shuffle([-1, 1])) {
            const nx = Math.cos(a) * s, nz = -Math.sin(a) * s;
            let e = 0.1;
            while (e < 1 && !world.clear(pos.x, pos.z, x + nx * e, z + nz * e)) e += 0.05;
            if (e >= 1 || !world.clear(pos.x, pos.z, x + nx * (e + 0.35), z + nz * (e + 0.35))) continue;
            const out = e - 0.1, home = { x: x + nx * (out - 0.65), z: z + nz * (out - 0.65) }, edge = { x: x + nx * out, z: z + nz * out };
            if (world.blocked(home.x, home.z, 0.2) || world.blocked(edge.x, edge.z, 0.2)) continue;
            return { home, edge, nx, nz };
        }
    }
    return null;
}
function startPeep() {
    const G = grudge, hunt = G.peeps > 0 && Math.random() < 0.3, spot = findCorner(hunt ? 7 : 3.8); // she never comes the first time
    if (!spot) return false;
    Object.assign(G, { mode: 'peep', t: 0, seen: 0, stay: rand(1, 2), spot, owner: P, steer: null, pathTimer: 0, stepped: 0 });
    G.hunt = hunt;
    G.p.set(spot.home.x, 0, spot.home.z);
    G.body.arch = G.body.peek = 0; G.body.jaw = 0; G.body.reach = 0;
    G.body.group.rotation.set(0, Math.atan2(pos.x - G.p.x, pos.z - G.p.z), 0);
    G.body.group.visible = true;
    return true;
}
function updateGrudge(dt) {
    const G = grudge, body = G.body, d = dist2(G.p, pos), walk = (to, speed) => Hunter.prototype.walkTo.call(G, to, speed, dt);
    G.t += dt;
    const lit = 0.8 / Math.max(d, 0.8); // a pale light that stays just in front of her, or the wall she hides behind keeps her black
    P.glow = { x: G.p.x + (pos.x - G.p.x) * lit, y: body.arch > 0.5 ? 0.9 : 1.9, z: G.p.z + (pos.z - G.p.z) * lit, color: 0xcfdcff, range: 2.6, power: G.mode === 'peep' ? 1.5 * smooth(0, 0.5, G.t) : 1.2 };
    const next = mode => { G.mode = mode; G.t = 0; };
    const scuttle = () => { if (G.stepped > 0.5) { G.stepped = 0; const o = audio.ctx && audio.at(G.p.x, G.p.z, 0.2); audio.play('claw', { out: o, vol: 1.2, rate: rand(0.9, 1.5) }); audio.step(def().step, 1.6, o); } };
    if (G.mode === 'peep') {
        const out = smooth(0, 0.45, G.t), { home, edge, nx, nz } = G.spot, yaw = Math.atan2(pos.x - G.p.x, pos.z - G.p.z);
        G.p.x = home.x + (edge.x - home.x) * out; G.p.z = home.z + (edge.z - home.z) * out;
        body.group.rotation.y = yaw;
        body.peek = out * Math.sign(nx * Math.cos(yaw) - nz * Math.sin(yaw));
        body.animate(dt, 0, { jaw: G.seen > 0.6 ? 0.5 : 0.05 });
        if (G.t > 0.3 && onScreen(G.p, 0.1)) {
            if (!G.seen) { fright(48, 1.1); audio.hush(1.6); audio.play('violins', { vol: 0.4 }); audio.play('idle_grudge', { out: audio.ctx && audio.at(G.p.x, G.p.z, 1.7), vol: 1.6 }).s.stop(audio.ctx.currentTime + 2.2); }
            G.seen += dt;
        }
        if (!G.seen && G.t > 6) { hideGrudge(rand(6, 14)); return; } // nobody looked. She tries again
        if (G.seen > G.stay || d < 3 || escape || P.hidden) {
            G.peeps++;
            if (escape || P.hidden) G.hunt = false;
            next('drop');
            audio.play('bones', { out: audio.ctx && audio.at(G.p.x, G.p.z, 1), vol: 1.4 });
            if (G.hunt) audio.scream(G.p.x, G.p.z, 1.2, 'grudge');
        }
    } else if (G.mode === 'drop') {
        body.arch = Math.min(1, G.t / 0.28); body.peek *= 1 - body.arch;
        body.animate(dt, 0, { jaw: 0.8 });
        if (body.arch === 1) {
            next(G.hunt ? 'rush' : 'flee');
            const away = world.spots.filter(s => dist2(s, pos) > d + 3 && dist2(s, G.p) > 6).sort((a, b) => (sees(a, pos) - sees(b, pos)) || dist2(a, G.p) - dist2(b, G.p));
            G.away = away[0] || world.randomSpot(pos, 14, 40);
        }
    } else if (G.mode === 'flee') {
        body.animate(dt, walk(G.away, 10), { jaw: 0.3 });
        scuttle();
        if (G.t > 3 || dist2(G.p, G.away) < 0.6 || (G.t > 0.5 && !sees(G.p, pos))) hideGrudge();
    } else if (G.mode === 'rush') {
        body.animate(dt, walk(pos, 9), { jaw: 1.1 });
        scuttle();
        P.shake = Math.max(P.shake, clamp(1 - d / 12, 0, 1) * 0.5);
        if (P.hidden || escape || G.t > 6) { next('flee'); G.away = world.randomSpot(pos, 14, 40); audio.play('idle_grudge', { out: audio.ctx && audio.at(G.p.x, G.p.z, 0.8), vol: 1.4 })?.s.stop(audio.ctx.currentTime + 2.5); }
        else if (d < 3 && sees(G.p, pos)) { next('leap'); G.from = { x: G.p.x, z: G.p.z }; body.reach = 1; }
    } else if (G.mode === 'leap') { // off the floor and at your face
        const t = Math.min(1, G.t / 0.3), l = dist2(G.from, pos) || 1, near = 0.7 / l;
        const tx = pos.x + (G.from.x - pos.x) * near, tz = pos.z + (G.from.z - pos.z) * near;
        G.p.set(G.from.x + (tx - G.from.x) * t, Math.sin(t * Math.PI) * 0.55, G.from.z + (tz - G.from.z) * t);
        body.group.rotation.y = Math.atan2(pos.x - G.p.x, pos.z - G.p.z);
        body.arch = 1 - smooth(0.1, 0.75, t);
        body.animate(dt, 0, { reach: 1, jaw: 1.3 });
        P.shake = 0.8;
        if (t === 1) { G.p.y = 0; body.arch = 0; G.mode = 'kill'; body.pose(0, 0); die(body, 'She was only looking. Then she was not.'); }
    }
}
// Counts down to the next visit, and holds it back while something else is going on
function waitForGrudge(dt) {
    if (escape || def().final || blackout > 0 || P.hidden || P.question || phantom?.mode || hunters.some(h => h.state === 'chase')) return;
    if ((grudge.wait -= dt) < 0 && !startPeep()) grudge.wait = 1.5;
}
