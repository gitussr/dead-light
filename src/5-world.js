// ---------- World ----------
let world = null; // everything that belongs to the current level

class World {
    constructor(def) {
        this.def = def;
        this.group = new THREE.Group();
        scene.add(this.group);
        this.batches = new Map();
        this.colliders = []; // solid boxes, seen from above: { minX, maxX, minZ, maxZ, tall }
        this.fixtures = []; this.pipes = [];
        this.faces = [];     // free stretches of wall: { x, z, nx, nz }
        this.spots = [];     // open floor
        this.usables = [];
        this.pickups = [];
        this.mirrors = [];
        this.leaks = []; this.puddles = []; this.rats = []; this.moles = [];
        this.rot = []; this.swings = []; this.bodies = [];
        this.owned = []; // pictures made for this floor only, thrown away with it
    }

    // Static geometry is merged into one mesh per material. A crowded floor sets "chunk", in metres: then it is one mesh per material
    // and square of floor, so that what is behind you need not be drawn
    merge(geo, mat) {
        let key = mat;
        if (this.chunk) { const p = geo.attributes.position.array, q = p.length - 3; key = `${mat.uuid} ${Math.floor((p[0] + p[q]) / 2 / this.chunk)} ${Math.floor((p[2] + p[q + 2]) / 2 / this.chunk)}`; }
        if (!this.batches.has(key)) this.batches.set(key, { mat, p: [], n: [], u: [], i: [] });
        const b = this.batches.get(key), base = b.p.length / 3, a = geo.attributes;
        for (const v of a.position.array) b.p.push(v);
        for (const v of a.normal.array) b.n.push(v);
        for (const v of a.uv.array) b.u.push(v);
        for (const v of geo.index.array) b.i.push(base + v);
        geo.dispose();
    }
    box(x, y, z, w, h, d, mat, { solid = true, tall = true, low = false, turn = 0 } = {}) {
        const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, tile = mat.userData.tile || 1;
        const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
        for (let i = 0; i < uv.count; i++) { const [u, v] = faces[Math.floor(i / 4)]; uv.setXY(i, uv.getX(i) * u / tile, uv.getY(i) * v / tile); }
        if (turn) geo.rotateY(turn);
        geo.translate(x, y, z);
        this.merge(geo, mat);
        if (solid) this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, tall: tall && !low, low, top: y + h / 2 });
    }
    pipe(ax, ay, az, bx, by, bz, r, mat = this.pipeMat || MAT.pipe) {
        if (r >= 0.04) this.pipes.push([new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz), r]); // they ring when they are shot
        const a = new THREE.Vector3(ax, ay, az), dir = new THREE.Vector3(bx, by, bz).sub(a), len = dir.length();
        const geo = new THREE.CylinderGeometry(r, r, len, r < 0.025 ? 5 : 8);
        if (mat === this.pipeMat) {
            const uv = geo.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len / mat.userData.tile);
        }
        geo.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())));
        geo.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
        this.merge(geo, mat);
    }
    // mode: 'steady' | 'flicker' | 'dead'
    lamp(x, y, z, color, power, range, mode = 'steady', size = [1.2, 0.05, 0.6]) {
        this.fixtures.push({ x, y, z, color: new THREE.Color(color), power, range, mode, size, seed: Math.random() * 100, level: 0, out: 0 });
    }
    add(mesh) { this.group.add(mesh); return mesh; }
    own(tex) { this.owned.push(tex); return tex; }
    web(hub, a, b) { // one triangle of cobweb, spun from the hub out to a and b
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([...hub, ...a, ...b], 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
        g.setIndex([0, 1, 2]);
        this.merge(g, MAT.web);
    }
    webOnWall(f, size) { // hangs between a wall and the ceiling, across your way but above your head
        const y = this.ceiling - 0.01, x = f.x + f.nx * 0.02, z = f.z + f.nz * 0.02, lean = rand(-0.6, 0.6) * size;
        this.web([x, y, z], [x + f.nx * size + f.nz * lean, y, z + f.nz * size + f.nx * lean], [x, y - size * 0.85, z]);
    }
    cobwebs() {
        // Corners: where the side of one wall meets the side of another
        const walls = this.colliders.filter(c => c.tall && c.top > 2.4), E = 0.12;
        for (const a of walls) for (const b of walls) {
            if (a === b || a.minX > b.maxX + E || b.minX > a.maxX + E || a.minZ > b.maxZ + E || b.minZ > a.maxZ + E) continue;
            for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
                const x = sx > 0 ? a.maxX : a.minX, z = sz > 0 ? b.maxZ : b.minZ, s = rand(0.7, 1.25);
                const reachZ = z + sz * s, reachX = x + sx * s;
                if (reachZ < a.minZ || reachZ > a.maxZ || reachX < b.minX || reachX > b.maxX) continue; // each wall must run on past the web
                if (this.blocked(x + sx * 0.3, z + sz * 0.3, 0.2) || Math.random() < 0.3) continue;
                const y = (this.ceiling || Math.min(a.top, b.top, 3.3)) - 0.01, X = x + sx * 0.03, Z = z + sz * 0.03;
                this.web([X, y - s * rand(0.8, 1.2), Z], [reachX, y, Z], [X, y, reachZ]);
            }
        }
        if (!this.ceiling) return;
        for (const f of this.faces) {
            const t = rand(-1, 1), p = { ...f, x: f.x + f.nz * t, z: f.z + f.nx * t };
            if (Math.random() < 0.4 && !(this.door && dist2(f, this.door) < 2)) this.webOnWall(p, rand(0.5, 1));
        }
        for (const c of walls) { // pillars
            if (c.maxX - c.minX > 1 || c.maxZ - c.minZ > 1 || Math.random() < 0.45) continue;
            const [nx, nz] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]), x = (c.minX + c.maxX) / 2 + nx * (c.maxX - c.minX) / 2, z = (c.minZ + c.maxZ) / 2 + nz * (c.maxZ - c.minZ) / 2;
            if (!this.blocked(x + nx * 0.5, z + nz * 0.5, 0.4)) this.webOnWall({ x, z, nx, nz }, rand(0.6, 1.1));
        }
    }

    finish(w, d) { // w, d = size of the walking grid in metres, centred on (cx, cz)
        for (const b of this.batches.values()) {
            const mat = b.mat;
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
            g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
            g.setIndex(b.i);
            const m = new THREE.Mesh(g, mat);
            m.castShadow = m.receiveShadow = !mat.transparent;
            this.add(m);
        }
        this.batches.clear();
        if (this.fixtures.length) {
            const mesh = this.panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), this.fixtures.length);
            const m = new THREE.Matrix4();
            this.fixtures.forEach((f, i) => { m.makeScale(...f.size).setPosition(f.x, f.y, f.z); mesh.setMatrixAt(i, m); mesh.setColorAt(i, f.color); });
            mesh.frustumCulled = false;
            this.add(mesh);
        }
        // Walking grid: 1 m cells. Creatures follow distances through it, so walls cannot trap them
        const [cx, cz] = this.def.centre || [0, 0];
        this.gw = Math.ceil(w); this.gd = Math.ceil(d);
        this.ox = cx - this.gw / 2; this.oz = cz - this.gd / 2;
        this.walk = new Uint8Array(this.gw * this.gd);
        for (let z = 0; z < this.gd; z++) for (let x = 0; x < this.gw; x++)
            this.walk[z * this.gw + x] = x && z && x < this.gw - 1 && z < this.gd - 1 && !this.blocked(this.ox + x + 0.5, this.oz + z + 0.5, 0.5) ? 1 : 0;
    }
    dispose() {
        drops.forEach(m => { m.visible = false; });
        scene.remove(this.group);
        this.group.traverse(o => { if (o.geometry && !o.isSkinnedMesh && o.type !== 'Bone') o.geometry.dispose(); if (o.isSkinnedMesh) o.skeleton.dispose?.(); if (o.isInstancedMesh) o.dispose?.(); });
        // Nothing lets go of a picture by itself. A phone ran out of memory after a few floors
        for (const t of this.owned) { t.dispose(); t.image.width = t.image.height = 0; }
        this.owned = [];
    }

    blocked(x, z, r) {
        return this.colliders.some(c => {
            const dx = x - clamp(x, c.minX, c.maxX), dz = z - clamp(z, c.minZ, c.maxZ);
            return dx * dx + dz * dz < r * r;
        });
    }
    // Slide a circle out of any solid box it overlaps
    push(pos, r, air = 0) { // low things can be jumped over
        for (const c of this.colliders) {
            if (c.low && air > 0.5) continue;
            const nx = clamp(pos.x, c.minX, c.maxX), nz = clamp(pos.z, c.minZ, c.maxZ);
            const dx = pos.x - nx, dz = pos.z - nz, d = Math.hypot(dx, dz);
            if (d >= r) continue;
            if (d > 0) { pos.x = nx + dx / d * r; pos.z = nz + dz / d * r; continue; }
            const exits = [[pos.x - c.minX, 'x', c.minX - r], [c.maxX - pos.x, 'x', c.maxX + r], [pos.z - c.minZ, 'z', c.minZ - r], [c.maxZ - pos.z, 'z', c.maxZ + r]];
            const [, axis, to] = exits.sort((a, b) => a[0] - b[0])[0];
            pos[axis] = to;
        }
    }
    // Is the straight line free? grow > 0 tests for a body, grow = 0 for a line of sight
    clear(ax, az, bx, bz, grow = 0) {
        const dx = bx - ax, dz = bz - az;
        for (const c of this.colliders) {
            if (!grow && !c.tall) continue;
            let t0 = 0, t1 = 1, hit = true;
            for (const [p, d, lo, hi] of [[ax, dx, c.minX - grow, c.maxX + grow], [az, dz, c.minZ - grow, c.maxZ + grow]]) {
                if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { hit = false; break; } continue; }
                const a = (lo - p) / d, b = (hi - p) / d;
                t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
                if (t0 > t1) { hit = false; break; }
            }
            if (hit) return false;
        }
        return true;
    }
    nearestCell(x, z) {
        const cx = Math.floor(x - this.ox), cz = Math.floor(z - this.oz);
        let best = -1, bestD = Infinity;
        for (let gz = Math.max(0, cz - 3); gz <= Math.min(this.gd - 1, cz + 3); gz++) for (let gx = Math.max(0, cx - 3); gx <= Math.min(this.gw - 1, cx + 3); gx++) {
            if (!this.walk[gz * this.gw + gx]) continue;
            const d = Math.hypot(this.ox + gx + 0.5 - x, this.oz + gz + 0.5 - z);
            if (d < bestD) { bestD = d; best = gz * this.gw + gx; }
        }
        return best;
    }
    cellPos(c) { return { x: this.ox + c % this.gw + 0.5, z: this.oz + Math.floor(c / this.gw) + 0.5 }; }
    field(x, z, out = new Int32Array(this.gw * this.gd)) { // walking distance from every cell to (x, z)
        out.fill(-1);
        const start = this.nearestCell(x, z);
        if (start < 0) return out;
        out[start] = 0;
        const queue = [start], w = this.gw;
        for (let i = 0; i < queue.length; i++) for (const n of [queue[i] - 1, queue[i] + 1, queue[i] - w, queue[i] + w])
            if (this.walk[n] && out[n] < 0) { out[n] = out[queue[i]] + 1; queue.push(n); }
        return out;
    }
    // Follow a field downhill and return the farthest point that can be walked to in a straight line
    follow(field, x, z, reach = 9) {
        let cell = this.nearestCell(x, z);
        if (cell < 0 || field[cell] < 0) return null;
        let goal = this.cellPos(cell);
        for (let i = 0; i < reach; i++) {
            let next = cell;
            for (const n of [cell - 1, cell + 1, cell - this.gw, cell + this.gw]) if (field[n] >= 0 && field[n] < field[next]) next = n;
            if (next === cell) break;
            cell = next;
            const p = this.cellPos(cell);
            if (i < 1 || this.clear(x, z, p.x, p.z, 0.42)) goal = p; else break;
        }
        return goal;
    }
    takeFace(test = () => true) {
        const f = shuffle(this.faces.filter(f => !f.used && test(f)))[0];
        if (f) f.used = true;
        return f;
    }
    randomSpot(from, near, far) {
        const ok = this.spots.filter(s => { const d = dist2(s, from); return d >= near && d <= far; });
        return pick(ok.length ? ok : this.spots);
    }

    // ----- Furniture that sits on a wall face -----
    onFace(f, off = 0) {
        const g = new THREE.Group();
        g.position.set(f.x + f.nx * off, 0, f.z + f.nz * off);
        g.rotation.y = Math.atan2(f.nx, f.nz);
        return this.add(g);
    }
    piece(g, geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; }

    locker(f) {
        const g = this.onFace(f, 0.4), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(0.95, 2.1, 0.76), MAT.locker, 0, 1.05, 0);
        for (const x of [-0.235, 0.235]) {
            this.piece(g, B(0.44, 1.96, 0.03), MAT.locker, x, 1.06, 0.39);
            for (let i = 0; i < 4; i++) this.piece(g, B(0.28, 0.018, 0.01), MAT.dark, x, 1.72 + i * 0.05, 0.41);
        }
        this.piece(g, B(0.03, 0.16, 0.03), MAT.steel, 0.05, 1.1, 0.42);
        const c = g.position, w = f.nx ? 0.76 : 0.95, d = f.nx ? 0.95 : 0.76;
        this.colliders.push({ minX: c.x - w / 2, maxX: c.x + w / 2, minZ: c.z - d / 2, maxZ: c.z + d / 2, tall: false });
        const spot = { x: f.x + f.nx * 0.95, z: f.z + f.nz * 0.95, yaw: Math.atan2(-f.nx, -f.nz) };
        this.usables.push({ x: c.x + f.nx * 0.4, z: c.z + f.nz * 0.4, hold: 0, text: () => escape || this.colliders.length === 0 ? null : 'HIDE', use: () => hideIn(spot) });
    }
    breaker(f) {
        const g = this.onFace(f, 0.08), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(0.7, 1, 0.16), MAT.steel, 0, 1.45, 0);
        this.piece(g, B(0.5, 0.78, 0.02), MAT.dark, 0, 1.45, 0.09);
        const lever = this.piece(g, B(0.08, 0.34, 0.08), MAT.redPaint, 0, 1.6, 0.16);
        const bulb = this.piece(g, new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 }), 0.2, 1.83, 0.1);
        this.objective(f, 'PULL BREAKER', 2.2, 10, () => { lever.position.y = 1.3; bulb.material.color.set(0x30ff70); audio.play('powerDown', { vol: 0.7 }); audio.bang(f.x, f.z, 0.5); });
    }
    valve(f) {
        const g = this.onFace(f, 0.3);
        this.piece(g, new THREE.CylinderGeometry(0.12, 0.12, 2.6, 10), this.pipeMat || MAT.pipe, 0, 1.3, -0.12);
        const wheel = this.piece(g, new THREE.TorusGeometry(0.26, 0.035, 8, 20), MAT.redPaint, 0, 1.3, 0.12);
        for (const r of [0, Math.PI / 2]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.04), MAT.redPaint); s.rotation.z = r; wheel.add(s); }
        this.objective(f, 'TURN VALVE (LOUD)', 3, 21, () => audio.play('steam', { vol: 0.6 }), dt => { wheel.rotation.z -= dt * 3; });
    }
    objective(f, label, hold, noise, done, turning) {
        const u = { x: f.x + f.nx * 0.3, z: f.z + f.nz * 0.3, hold, noise, goal: true, text: () => u.done ? null : label, turning, use: () => { u.done = true; done(); gainObjective(u); } };
        this.usables.push(u);
    }
    // ----- Things worth searching -----
    drawers(f, loot) { // a filing cabinet. One drawer in it still has something inside
        const g = this.onFace(f, 0.3), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(0.62, 1.18, 0.56), MAT.locker, 0, 0.59, 0);
        const fronts = [0.22, 0.59, 0.96].map(y => {
            const d = this.piece(g, B(0.54, 0.32, 0.04), MAT.steel, 0, y, 0.29);
            const h = new THREE.Mesh(B(0.18, 0.03, 0.04), MAT.dark); h.position.z = 0.035; d.add(h);
            const tray = new THREE.Mesh(B(0.5, 0.26, 0.4), MAT.dark); tray.position.z = -0.215; d.add(tray);
            return d;
        });
        this.solidOnFace(f, 0.3, 0.62, 0.56);
        const u = { x: f.x + f.nx * 0.7, z: f.z + f.nz * 0.7, hold: 0.9, noise: 5, loot, front: fronts[2], drawer: true, text: () => u.open ? null : 'SEARCH DRAWER', use: () => { u.open = true; u.front.position.z = 0.6; searchDrawer(u); } };
        this.usables.push(u);
    }
    lockedBox(f) {
        const g = this.onFace(f, 0.32), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(0.8, 0.42, 0.5), MAT.crate, 0, 0.21, 0);
        const lid = new THREE.Group(); lid.position.set(0, 0.42, -0.25); g.add(lid);
        const top = new THREE.Mesh(B(0.84, 0.1, 0.54), MAT.rustMetal); top.position.set(0, 0.05, 0.25); lid.add(top);
        this.piece(g, B(0.12, 0.15, 0.05), new THREE.MeshStandardMaterial({ color: 0xffc94a, emissive: 0x6a4708, roughness: 0.4 }), 0, 0.33, 0.27);
        this.solidOnFace(f, 0.32, 0.8, 0.5);
        const u = { x: f.x + f.nx * 0.7, z: f.z + f.nz * 0.7, hold: 0, box: true, at: { x: f.x + f.nx * 0.32, z: f.z + f.nz * 0.32 }, lid, text: () => u.open ? null : bag.key ? 'UNLOCK THE BOX' : 'LOCKED BOX — FIND THE SMALL KEY', use: () => openBox(u) };
        this.usables.push(u);
    }
    vending(f) {
        const g = this.onFace(f, 0.42), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(1.1, 2.05, 0.78), MAT.redPaint, 0, 1.025, 0);
        this.piece(g, new THREE.PlaneGeometry(1.02, 1.95), new THREE.MeshBasicMaterial({ map: VEND_TEX, color: 0xb8b8b8 }), 0, 1.03, 0.395);
        this.solidOnFace(f, 0.42, 1.1, 0.78);
        this.lamp(f.x + f.nx * 1, 1.5, f.z + f.nz * 1, 0x9fe8ff, 0.75, 6, 'steady', [0.001, 0.001, 0.001]);
        this.fixtures[this.fixtures.length - 1].always = true; // it never goes out. Do not ask who pays for the power
        this.usables.push({ x: f.x + f.nx * 1.05, z: f.z + f.nz * 1.05, hold: 0, shop: true, text: () => { const k = P.id ? [8, 9] : [1, 2]; return touchMode ? `YOU HAVE ${bag.coins} COINS` : `[${k[0]}] COLD DRINK ${PRICE.drink}   [${k[1]}] PROTEIN BAR ${PRICE.bar}   (YOU HAVE ${bag.coins})`; }, use: () => showToast(touchMode ? 'CHOOSE A DRINK OR A BAR' : `PRESS ${P.id ? '8 OR 9' : '1 OR 2'} TO BUY`) });
    }
    solidOnFace(f, off, w, d) {
        const x = f.x + f.nx * off, z = f.z + f.nz * off, a = f.nx ? d : w, b = f.nx ? w : d;
        this.colliders.push({ minX: x - a / 2, maxX: x + a / 2, minZ: z - b / 2, maxZ: z + b / 2, tall: false });
    }
    mirror(f) { // Bloody Mary travels between these
        const g = this.onFace(f, 0.03);
        this.piece(g, new THREE.BoxGeometry(1.15, 1.95, 0.06), MAT.rustMetal, 0, 1.25, 0);
        this.piece(g, new THREE.PlaneGeometry(0.98, 1.78), MIRROR, 0, 1.25, 0.035);
        this.mirrors.push({ x: f.x + f.nx * 0.8, z: f.z + f.nz * 0.8 });
    }
    // Something behind the walls: sky, moon and skyline
    sky(red) {
        const dome = this.add(new THREE.Mesh(new THREE.SphereGeometry(118, 32, 20), new THREE.MeshBasicMaterial({ map: this.own(skyTexture()), side: THREE.BackSide, fog: false, depthWrite: false })));
        dome.renderOrder = -2;
        const moon = this.moon = this.add(new THREE.Mesh(new THREE.CircleGeometry(13, 48), new THREE.MeshBasicMaterial({ map: MOON_TEX, fog: false, transparent: true, depthWrite: false })));
        moon.position.set(-34, 46, -88); moon.lookAt(0, 0, 0); moon.renderOrder = -1;
        const halo = this.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: HALO_TEX, color: 0xff2a1a, fog: false, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })));
        halo.position.copy(moon.position).multiplyScalar(0.98); halo.scale.set(75, 75, 1); halo.renderOrder = -1;
    }
    note(f, text) {
        const g = this.onFace(f, 0.02);
        const m = this.piece(g, new THREE.PlaneGeometry(0.34, 0.46), new THREE.MeshStandardMaterial({ map: NOTE_TEX, emissive: 0x4a4430, emissiveIntensity: 0.5 }), 0, 1.5, 0);
        m.rotation.z = rand(-0.12, 0.12);
        this.usables.push({ x: f.x, z: f.z, hold: 0, text: () => 'READ', use: () => readNote(text) });
    }
    // Written in a hurry, by people who had stopped being good at it: letters the wrong way round, wrong sizes, wrong heights
    scrawl(f, text, inks = ['96,6,6', '70,4,4', '112,12,8'], nails = false) {
        const words = text.split(' '), lines = ['']; // two lines if it is long
        for (const word of words) { if (lines[lines.length - 1] && (lines[lines.length - 1] + ' ' + word).length > 15) lines.push(word); else lines[lines.length - 1] += (lines[lines.length - 1] ? ' ' : '') + word; }
        const H = 70 + lines.length * 180, turns = 'SNREZKJLCPBDFG23457?', tex = this.own(canvasTexture(1024, H, g => {
            g.textAlign = 'center'; g.textBaseline = 'middle';
            lines.forEach((line, r) => {
                const gap = Math.min(78, 930 / line.length); let due = 2; // the third letter that can be turned is, if none was before it
                [...line].forEach((ch, i) => {
                    if (ch === ' ') return;
                    const x = 512 + (i - (line.length - 1) / 2) * gap + rand(-5, 5), y = 95 + r * 172 + rand(-13, 13) + (i - line.length / 2) * 1.6, can = turns.includes(ch), flip = can && (due <= 0 || Math.random() < 0.34); if (can) due = flip ? 3 : due - 1;
                    g.save(); g.translate(x, y); g.rotate(rand(-0.16, 0.16)); g.scale((flip ? -1 : 1) * rand(0.88, 1.12), (ch === 'A' || ch === 'V' ? Math.random() < 0.12 ? -1 : 1 : 1) * rand(0.9, 1.25));
                    g.font = `bold ${Math.min(136, gap * 1.8)}px "Courier New", monospace`;
                    for (let k = 0; k < 4; k++) { g.fillStyle = `rgba(${pick(inks)},${k ? 0.5 : 0.95})`; g.fillText(ch, k ? rand(-5, 5) : 0, k ? rand(-5, 5) : 0); } // gone over with a finger
                    g.restore();
                    if (Math.random() < 0.6) { const l = rand(25, 100), w = rand(2, 7), dx = x + rand(-16, 16), s = g.createLinearGradient(0, y, 0, y + l); s.addColorStop(0, `rgba(${inks[0]},0.95)`); s.addColorStop(1, `rgba(${inks[1]},0.35)`); g.fillStyle = s; g.fillRect(dx, y, w, l); g.beginPath(); g.arc(dx + w / 2, y + l, w * 0.75, 0, 7); g.fill(); }
                });
            });
            if (nails) for (let r = 0; r < 2; r++) { const x = r ? rand(760, 880) : rand(60, 170), y = rand(20, 60); for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x + k * 26, y + rand(0, 26)); g.quadraticCurveTo(x + k * 26 - 26, y + 90, x + k * 26 - rand(30, 60), H - rand(20, 70)); g.strokeStyle = 'rgba(8,2,2,0.9)'; g.lineWidth = rand(3, 7); g.lineCap = 'round'; g.stroke(); } } // that was not a finger
        }, SMALL ? 0.5 : 1));
        const g = this.onFace(f, 0.015), m = this.piece(g, new THREE.PlaneGeometry(2.9, 2.9 * H / 1024), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, depthWrite: false, emissive: 0x160101 }), 0, 1.7, 0);
        m.castShadow = false;
    }
    exit(f) {
        const g = this.onFace(f, 0.06), B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
        this.piece(g, B(1.7, 2.5, 0.12), MAT.dark, 0, 1.25, 0);
        const door = this.piece(g, B(1.3, 2.2, 0.08), MAT.steel, 0, 1.1, 0.06);
        const light = this.piece(g, new THREE.PlaneGeometry(1.3, 2.2), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 0, 1.1, 0.065);
        light.visible = false;
        this.piece(g, new THREE.PlaneGeometry(0.9, 0.34), new THREE.MeshBasicMaterial({ map: EXIT_TEX }), 0, this.def.roof ? this.def.roof - 0.2 : 2.72, 0.115);
        const lamp = { x: f.x + f.nx * 0.7, y: Math.min(2.7, (this.def.roof || 9) - 0.1), z: f.z + f.nz * 0.7, color: new THREE.Color(0xff3018), power: 0.7, range: 8, mode: 'steady', size: [0.01, 0.01, 0.01], seed: 1, level: 0, out: 0, always: true };
        this.fixtures.push(lamp);
        this.doorFace = f;
        this.door = { x: f.x + f.nx * 0.5, z: f.z + f.nz * 0.5, open: false, unlock: () => {
            this.door.open = true; door.visible = false; light.visible = true;
            lamp.color.set(0xd8ffe8); lamp.power = 2.2; lamp.range = 16; audio.bang(f.x, f.z, 1);
        } };
        this.usables.push({ x: f.x, z: f.z, hold: 0, text: () => this.door.open ? null : `LOCKED — ${this.def.needText}`, use: () => { audio.bang(f.x, f.z, 0.4); makeNoise(f.x, f.z, 14); } });
    }
    shopSign(x, y, z, text, size = 2.6, turn = 0) {
        const tex = this.own(canvasTexture(512, 112, g => { g.fillStyle = '#5c0d0d'; g.fillRect(0, 0, 512, 112); g.font = 'bold 72px Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#f0e6d0'; g.fillText(text, 256, 82, 480); grime(g, 512, 112, 2500); }));
        const m = this.add(new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.22), new THREE.MeshBasicMaterial({ map: tex, color: 0x9a9a9a, side: THREE.DoubleSide })));
        m.position.set(x, y, z); m.rotation.y = turn;
    }
    cart(x, z) {
        const a = rand(0, 3), c = Math.cos(a), s = Math.sin(a), bar = (px, py, pz, w, h, d) => this.box(x + px * c + pz * s, py, z - px * s + pz * c, w, h, d, MAT.steel, { solid: false, turn: a });
        for (const k of [-0.3, 0.3]) for (let i = 0; i < 5; i++) bar(k, 0.5 + i * 0.11, 0, 0.015, 0.015, 0.95);
        for (const k of [-0.46, 0.46]) for (let i = 0; i < 5; i++) bar(0, 0.5 + i * 0.11, k, 0.6, 0.015, 0.015);
        for (let i = 0; i < 7; i++) for (const k of [-0.3, 0.3]) bar(k, 0.72, -0.45 + i * 0.15, 0.012, 0.46, 0.012);
        bar(0, 0.48, 0, 0.6, 0.02, 0.95); bar(0, 1.05, 0.56, 0.62, 0.035, 0.035); bar(0, 0.16, 0, 0.5, 0.03, 0.85);
        this.colliders.push({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.42, maxZ: z + 0.42, tall: false, low: true });
    }
    pickup(type, x, z) {
        const g = new THREE.Group(), glow = (c, e) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, roughness: 0.3 });
        const put = (geo, mat, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
        const color = { fuse: 0x22d3ee, battery: 0xfacc15, water: 0xf5e6c4, key: 0xffd070, tag: 0xff8a6a, order: 0xffdf9a }[type];
        if (type === 'fuse') { // a rusty cylinder with sharp ends, and something still burning inside
            put(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 16), glow(color, 1.1));
            for (const s of [-1, 1]) {
                put(new THREE.CylinderGeometry(0.115, 0.115, 0.14, 18), MAT.rustMetal, s * 0.17);
                put(new THREE.CylinderGeometry(0.135, 0.135, 0.03, 18), MAT.rustMetal, s * 0.11);
                const tip = put(new THREE.ConeGeometry(0.035, 0.22, 6), MAT.rustMetal, s * 0.34); if (s < 0) tip.rotation.x = Math.PI;
                for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, c = put(new THREE.ConeGeometry(0.016, 0.13, 5), MAT.rustMetal, s * 0.27); c.position.x = Math.cos(a) * 0.085; c.position.z = Math.sin(a) * 0.085; c.rotation.set(s < 0 ? Math.PI : 0, 0, -Math.cos(a) * 0.3 * s); }
            }
            for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2, bar = put(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 5), MAT.rustMetal); bar.position.x = Math.cos(a) * 0.1; bar.position.z = Math.sin(a) * 0.1; }
            g.rotation.z = 0.35;
        }
        if (type === 'battery') { put(new THREE.CylinderGeometry(0.1, 0.1, 0.34, 12), glow(color, 0.7)); put(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8), MAT.steel, 0.2); }
        if (type === 'water') { put(new THREE.CylinderGeometry(0.09, 0.1, 0.3, 12), glow(color, 0.45)); put(new THREE.CylinderGeometry(0.035, 0.05, 0.12, 8), glow(0xffffff, 0.4), 0.2); }
        if (type === 'key') { put(new THREE.TorusGeometry(0.1, 0.025, 8, 16), glow(color, 1), 0.12); put(new THREE.BoxGeometry(0.04, 0.3, 0.03), glow(color, 1), -0.12); put(new THREE.BoxGeometry(0.12, 0.04, 0.03), glow(color, 1), -0.24); }
        if (type === 'tag') { // off somebody's toe
            const paper = new THREE.MeshStandardMaterial({ map: TAG_TEX, emissive: 0xffffff, emissiveMap: TAG_TEX, emissiveIntensity: 0.55, side: THREE.DoubleSide });
            const card = put(new THREE.PlaneGeometry(0.2, 0.34), paper, -0.03); card.rotation.z = 0.18; const loop = put(new THREE.TorusGeometry(0.055, 0.005, 6, 18), MAT.dark, 0.2); loop.position.x = -0.04;
        }
        if (type === 'order') { // a ticket off the rail
            const card = put(new THREE.PlaneGeometry(0.2, 0.35), new THREE.MeshStandardMaterial({ map: ORDER_TEX, emissive: 0xffffff, emissiveMap: ORDER_TEX, emissiveIntensity: 0.55, side: THREE.DoubleSide })); card.rotation.z = -0.14;
        }
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: HALO_TEX, color, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
        halo.scale.set(1.5, 1.5, 1);
        g.add(halo);
        g.position.set(x, 1, z);
        this.add(g);
        const item = { type, mesh: g, x, z, goal: ['fuse', 'key', 'tag', 'order'].includes(type) };
        this.pickups.push(item);
        return item;
    }
}
const VEND_TEX = canvasTexture(512, 1024, (g, w, h) => {
    g.fillStyle = '#7d0f12'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8f6ff'; g.font = 'bold 92px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('THIRSTY?', w / 2, 112);
    g.fillStyle = '#0c1a20'; g.fillRect(34, 150, 340, 640);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
        const x = 54 + c * 80, y = 172 + r * 124;
        if (Math.random() < 0.18) continue; // sold out
        g.fillStyle = r < 3 ? pick(['#4fc3f7', '#e53935', '#66bb6a']) : pick(['#c78a3b', '#8d5a2b']);
        g.fillRect(x, y + (r < 3 ? 0 : 34), 50, r < 3 ? 88 : 54); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(x + 6, y + (r < 3 ? 30 : 50), 38, 14);
        g.fillStyle = '#8fa3aa'; g.fillRect(44 + c * 80, y + 92, 70, 6);
    }
    g.fillStyle = '#1a1a1a'; g.fillRect(400, 220, 84, 330); g.fillStyle = '#7dffb0'; g.fillRect(410, 236, 64, 40); g.fillStyle = '#d8d8d8';
    for (let i = 0; i < 9; i++) g.fillRect(412 + (i % 3) * 21, 300 + Math.floor(i / 3) * 30, 16, 20);
    g.fillStyle = '#050505'; g.fillRect(438, 420, 8, 60); g.fillRect(60, 840, 290, 110);
    stains(g, w, 4, 'rgba(30,4,4,0.6)');
});
const HALO_TEX = canvasTexture(128, 128, g => { const s = g.createRadialGradient(64, 64, 0, 64, 64, 64); s.addColorStop(0, 'rgba(255,255,255,0.8)'); s.addColorStop(0.3, 'rgba(255,255,255,0.2)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 128, 128); });
const EXIT_TEX = canvasTexture(256, 96, g => { g.fillStyle = '#2a0303'; g.fillRect(0, 0, 256, 96); g.font = 'bold 74px Arial, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ff4030'; g.fillText('EXIT', 128, 74); });
const NOTE_TEX = canvasTexture(128, 170, g => { g.fillStyle = '#cfc6a4'; g.fillRect(0, 0, 128, 170); g.fillStyle = '#3a3220'; for (let y = 18; y < 155; y += 12) g.fillRect(12, y, rand(50, 104), 3); });

const TAG_TEX = canvasTexture(128, 218, (g, w, h) => {
    g.fillStyle = '#c9b88c'; g.fillRect(0, 0, w, h); grime(g, w, h, 900); g.fillStyle = '#120d08'; g.beginPath(); g.arc(w / 2, 18, 8, 0, 7); g.fill();
    g.fillStyle = '#3a2a18'; g.font = 'bold 21px "Courier New", monospace'; g.fillText('NAME', 12, 56); g.fillText('CAUSE', 12, 116); g.fillRect(12, 84, 100, 2); g.fillRect(12, 146, 100, 2); g.fillStyle = '#6a0c08'; g.font = 'bold 30px "Courier New", monospace'; g.fillText('YOU', 24, 81); g.beginPath(); g.ellipse(88, 178, 20, 25, 0.4, 0, 7); g.fill();
});
const MIRROR = new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0.55, map: canvasTexture(128, 256, g => {
    const s = g.createLinearGradient(0, 0, 128, 256); s.addColorStop(0, '#5f7078'); s.addColorStop(0.5, '#1b2226'); s.addColorStop(1, '#3d4a50'); g.fillStyle = s; g.fillRect(0, 0, 128, 256);
    g.fillStyle = 'rgba(120,8,8,0.8)'; g.beginPath(); g.ellipse(70, 110, 13, 15, 0, 0, 7); g.fill(); // a hand print from the other side
    for (let i = 0; i < 5; i++) { g.save(); g.translate(70, 108); g.rotate(-0.8 + i * 0.36); g.fillRect(-3, -38, 6, 26); g.restore(); g.fillRect(58 + i * 6, 120, 2, rand(20, 110)); }
}) });
const MOON_TEX = canvasTexture(256, 256, g => {
    g.beginPath(); g.arc(128, 128, 122, 0, 7); g.clip(); g.fillStyle = '#c03222'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${pick(['60,8,6', '225,90,60'])},${rand(0.05, 0.22)})`; g.beginPath(); g.arc(rand(0, 256), rand(0, 256), rand(4, 40), 0, 7); g.fill(); }
});
function skyTexture() {
    return canvasTexture(2048, 1024, (g, w, h) => {
        const s = g.createLinearGradient(0, 0, 0, h * 0.55); s.addColorStop(0, '#07060a'); s.addColorStop(0.7, '#1c0a0c'); s.addColorStop(1, '#3a100e'); g.fillStyle = s; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,230,220,${rand(0.1, 0.6)})`; g.fillRect(rand(0, w), rand(0, h * 0.4), 1.5, 1.5); }
        for (let i = 0; i < 130; i++) { const x = rand(0, w), y = rand(h * 0.1, h * 0.46), r = rand(50, 190), c = g.createRadialGradient(x, y, 0, x, y, r); c.addColorStop(0, 'rgba(48,14,16,0.28)'); c.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = c; g.fillRect(x - r, y - r, r * 2, r * 2); }
        g.fillStyle = '#040303'; // dead towers and pylons
        for (let x = 0; x < w;) { const bw = rand(14, 60), bh = rand(20, 150); g.fillRect(x, h * 0.5 - bh, bw, h); if (Math.random() < 0.3) g.fillRect(x + bw / 2, h * 0.5 - bh - rand(15, 50), 2, 60); x += bw * rand(0.8, 1.4); }
        g.fillRect(0, h * 0.49, w, h);
    }, SMALL ? 0.5 : 1);
}

// ---------- Level builders ----------
// A maze where every cell can be reached. "keep" is how many of the spare walls stay up.
function buildMaze(w, { cols, rows, cell, keep, height, thick, wall }) {
    const east = Array.from({ length: rows }, () => Array(cols).fill(true)), south = Array.from({ length: rows }, () => Array(cols).fill(true));
    const seen = new Set([0]), stack = [[0, 0]];
    while (stack.length) {
        const [c, r] = stack[stack.length - 1];
        const next = shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]).find(([dc, dr]) => c + dc >= 0 && c + dc < cols && r + dr >= 0 && r + dr < rows && !seen.has((r + dr) * cols + c + dc));
        if (!next) { stack.pop(); continue; }
        const [dc, dr] = next;
        if (dc) east[r][Math.min(c, c + dc)] = false; else south[Math.min(r, r + dr)][c] = false;
        seen.add((r + dr) * cols + c + dc);
        stack.push([c + dc, r + dr]);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (c < cols - 1 && Math.random() > keep) east[r][c] = false;
        if (r < rows - 1 && Math.random() > keep) south[r][c] = false;
    }
    const X = c => (c - cols / 2) * cell, Z = r => (r - rows / 2) * cell, posts = new Set();
    const wallAt = (x, z, along, sides, outer) => {
        const len = cell - thick, off = thick / 2;
        along ? w.box(x, height / 2, z, len, height, thick, wall) : w.box(x, height / 2, z, thick, height, len, wall);
        for (const s of sides) w.faces.push(along ? { x, z: z + s * off, nx: 0, nz: s, outer } : { x: x + s * off, z, nx: s, nz: 0, outer });
        for (const s of [-1, 1]) posts.add((along ? x + s * cell / 2 : x) + ',' + (along ? z : z + s * cell / 2));
    };
    for (let c = 0; c < cols; c++) { wallAt(X(c + 0.5), Z(0), true, [1], true); wallAt(X(c + 0.5), Z(rows), true, [-1], true); }
    for (let r = 0; r < rows; r++) { wallAt(X(0), Z(r + 0.5), false, [1], true); wallAt(X(cols), Z(r + 0.5), false, [-1], true); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (c < cols - 1 && east[r][c]) wallAt(X(c + 1), Z(r + 0.5), false, [-1, 1]);
        if (r < rows - 1 && south[r][c]) wallAt(X(c + 0.5), Z(r + 1), true, [-1, 1]);
        w.spots.push({ x: X(c + 0.5), z: Z(r + 0.5) });
    }
    for (const p of posts) { const [x, z] = p.split(',').map(Number); w.box(x, height / 2, z, thick + 0.05, height, thick + 0.05, wall); }
    return { width: cols * cell, depth: rows * cell };
}
function slab(w, width, depth, floor, ceiling, height, cx = 0, cz = 0) {
    w.box(cx, -0.1, cz, width, 0.2, depth, floor, { solid: false });
    if (ceiling) w.ceiling = height;
    if (ceiling) w.box(cx, height + 0.1, cz, width, 0.2, depth, ceiling, { solid: false });
}
function waterPlane(w, width, depth, color, opacity, y) {
    const m = w.add(new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.08, metalness: 0.4 })));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    return w.water = m;
}
const farFrom = (p, d) => f => dist2(f, p) > d;

// The walls, the fuses and the door you came in by are somewhere else every time, so there is nothing to learn by heart
function buildCompound(w) {
    const half = 44, h = w.def.roof, W = MAT.concrete;
    slab(w, 88, 88, MAT.ground, MAT.concrete, h);
    [[0, -half, 88, 2], [0, half, 88, 2], [-half, 0, 2, 88], [half, 0, 2, 88]].forEach(([x, z, a, b]) => w.box(x, h / 2, z, a, h, b, W));
    const edge = pick([-36, 36]), along = rand(-28, 28), begin = w.begin = Math.random() < 0.5 ? { x: edge, z: along } : { x: along, z: edge };
    const walls = [{ x: begin.x, z: begin.z, a: 4, b: 4 }]; // the first is not a wall, but nothing may stand there
    for (let i = 0; i < 900 && walls.length < 20; i++) { // no wall touches another, so you can always walk round it
        const L = rand(8, 19), flat = Math.random() < 0.5, a = flat ? L : 1.2, b = flat ? 1.2 : L, x = rand(-39 + a / 2, 39 - a / 2), z = rand(-39 + b / 2, 39 - b / 2);
        if (walls.some(q => Math.abs(q.x - x) < (q.a + a) / 2 + 3.6 && Math.abs(q.z - z) < (q.b + b) / 2 + 3.6)) continue;
        walls.push({ x, z, a, b }); w.box(x, h / 2, z, a, h, b, W);
        for (const s of [-1, 1]) for (const q of L > 13 ? [-L / 4, L / 4] : [0]) w.faces.push(flat ? { x: x + q, z: z + s * b / 2, nx: 0, nz: s } : { x: x + s * a / 2, z: z + q, nx: s, nz: 0 });
    }
    for (const p of [-34, -20, -6, 8, 20, 34]) { const q = () => p + rand(-2.5, 2.5); w.faces.push(
        { x: q(), z: -43, nx: 0, nz: 1, outer: true }, { x: q(), z: 43, nx: 0, nz: -1, outer: true },
        { x: -43, z: q(), nx: 1, nz: 0, outer: true }, { x: 43, z: q(), nx: -1, nz: 0, outer: true }); }
    const free = (x, z, room, from) => !w.blocked(x, z, room) && dist2(begin, { x, z }) > from && w.faces.every(f => dist2(f, { x, z }) > 2.6);
    for (let i = 0, n = 0; i < 200 && n < 9; i++) { const x = rand(-38, 38), z = rand(-38, 38); if (free(x, z, 3.2, 5)) { w.box(x, 1.1, z, 2.4, 2.2, 2.4, MAT.crate); n++; } }
    for (const gap of [11, 8]) for (let i = 0; i < 500 && w.spots.length < 24; i++) { const s = { x: rand(-38, 38), z: rand(-38, 38) }; if (free(s.x, s.z, 1.7, 5) && w.spots.every(q => dist2(q, s) > gap)) w.spots.push(s); }
    shuffle([...w.faces]).slice(0, 13).forEach((f, i) => { // beside the place where something may hang, not over it
        const q = pick([-2.1, 2.1]); w.lamp(f.x + f.nx * 0.13 + f.nz * q, 2.1, f.z + f.nz * 0.13 + f.nx * q, 0xffc98a, 0.8, 9, i % 3 === 0 ? 'flicker' : i % 4 === 1 ? 'dead' : 'steady', [0.26, 0.16, 0.26]);
    });
    // A forest of pillars holds the roof up, so you can never see far
    for (let x = -38.5; x < 40; x += 7) for (let z = -38.5; z < 40; z += 7) {
        const p = { x, z }, near = (list, d) => list.some(q => dist2(q, p) < d);
        if (w.blocked(x, z, 1.7) || near(w.spots, 2) || near(w.faces, 2.6) || near([begin], 3)) continue;
        w.box(x, h / 2, z, 0.9, h, 0.9, W);
    }
    for (let p = -42; p < 43; p += 7) w.box(0, h - 0.11, p, 86, 0.22, 0.5, W, { solid: false }); // beams you feel you should duck under
    for (const p of [-40, -26.5, -12.5, 1.6, 15.5, 29.5]) { w.pipe(p, h - 0.33, -43, p, h - 0.33, 43, 0.09); w.pipe(p + 0.28, h - 0.3, -43, p + 0.28, h - 0.3, 43, 0.05); }
    w.spots.forEach((s, i) => w.lamp(s.x, h - 0.05, s.z, 0xffb870, 0.55, 7, ['flicker', 'steady', 'dead'][i % 3], [0.7, 0.08, 0.16]));
    return [88, 88];
}
// The endless game, out in the open: the walls go on and on, and they are different every time
function buildEndlessMaze(w) {
    const h = 5.5, m = buildMaze(w, { cols: 16, rows: 16, cell: 6, keep: 0.6, height: h, thick: 0.7, wall: MAT.concrete });
    slab(w, m.width, m.depth, MAT.ground);
    w.sky();
    shuffle([...w.spots]).slice(0, 14).forEach(s => w.box(s.x + pick([-1.7, 1.7]), 0.6, s.z + pick([-1.7, 1.7]), 1.2, 1.2, 1.2, MAT.crate, { low: true }));
    shuffle([...w.faces]).slice(0, 60).forEach((f, i) => w.lamp(f.x + f.nx * 0.2, 3.3, f.z + f.nz * 0.2, 0xffc98a, 0.9, 11, i % 3 === 0 ? 'flicker' : i % 5 === 1 ? 'dead' : 'steady', [0.3, 0.3, 0.3]));
    return [m.width + 2, m.depth + 2];
}
function buildLobby(w) {
    const cell = 5, n = 12, h = 3;
    const m = buildMaze(w, { cols: n, rows: n, cell, keep: 0.42, height: h, thick: 0.3, wall: MAT.wallpaper });
    slab(w, m.width, m.depth, MAT.carpet, MAT.ceiling, h);
    w.spots.forEach(s => { if (Math.random() < 0.8) w.lamp(s.x, h - 0.02, s.z, 0xffedb0, 0.85, 9, pick(['steady', 'steady', 'steady', 'flicker', 'dead']), [1.3, 0.05, 1.3]); });
    return [m.width + 2, m.depth + 2];
}
function buildPipes(w) {
    const cell = 4, n = 14, h = 2.75;
    const skin = floorPack?.materials;
    w.pipeMat = skin?.pipe;
    const m = buildMaze(w, { cols: n, rows: n, cell, keep: 0.72, height: h, thick: 0.4, wall: skin?.wall || MAT.rust });
    slab(w, m.width, m.depth, skin?.grate || MAT.grate, skin?.ceiling || MAT.rust, h);
    const half = m.width / 2;
    for (let i = 0; i < n; i++) {
        const p = (i - n / 2) * cell + 0.55;
        w.pipe(-half, h - 0.28, p, half, h - 0.28, p, 0.16);
        w.pipe(-half, h - 0.16, p + 0.32, half, h - 0.16, p + 0.32, 0.07);
        if (i % 2) w.pipe(p, h - 0.55, -half, p, h - 0.55, half, 0.1);
    }
    w.spots.forEach(s => { if (Math.random() < 0.34) w.lamp(s.x, h - 0.12, s.z, 0xff7a3a, 0.8, 7.5, pick(['steady', 'flicker', 'flicker']), [0.25, 0.12, 0.25]); });
    waterPlane(w, m.width, m.depth, 0x1d2a22, 0.88, -0.3).visible = false;
    return [m.width + 2, m.depth + 2];
}
function buildPools(w) {
    const cell = 7, n = 9, h = 4.4;
    const m = buildMaze(w, { cols: n, rows: n, cell, keep: 0.4, height: h, thick: 0.6, wall: MAT.pool });
    slab(w, m.width, m.depth, MAT.pool, MAT.pool, h);
    w.spots.forEach(s => {
        if (Math.random() < 0.3) for (const [a, b] of [[-1.9, -1.9], [1.9, 1.9], [-1.9, 1.9], [1.9, -1.9]]) w.box(s.x + a, h / 2, s.z + b, 0.5, h, 0.5, MAT.pool);
        if (Math.random() < 0.72) w.lamp(s.x, h - 0.03, s.z, 0xa8f0ff, 0.75, 12, pick(['steady', 'steady', 'flicker', 'dead']), [2.2, 0.05, 0.5]);
    });
    waterPlane(w, m.width, m.depth, 0x1e6f78, 0.62, 0.34);
    return [m.width + 2, m.depth + 2];
}
// Tall shelves make the aisles. The freezers and checkouts are low enough to jump over
const PRODUCTS = ['#8c2f2a', '#b08a2e', '#2f5d7c', '#4f7a3a', '#a9a294', '#6d3f73'].map((c, i) => surface(0.5, (g, w) => {
    g.fillStyle = c; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(240,235,215,0.8)'; g.fillRect(24, 60 + i * 9, w - 48, 74); g.fillStyle = c; g.fillRect(40, 80 + i * 9, w - 90, 12); g.fillRect(40, 104 + i * 9, w - 130, 8); grime(g, w, w, 2500); stains(g, w, 3, 'rgba(20,10,4,0.5)');
}));
const SHOP_FLOOR = surface(4, (g, w) => { tiled('#8f948c', 'rgba(20,22,20,0.6)', 4)(g, w); stains(g, w, 3, 'rgba(70,6,6,0.5)'); }, { roughness: 0.45 });
function buildMarket(w) {
    const W2 = 66, D = 60, h = 6.5, hw = W2 / 2, hd = D / 2;
    w.begin = { x: rand(-23, 23), z: 26.5 };
    slab(w, W2, D, SHOP_FLOOR);
    w.sky();
    [[0, -hd, W2, 1], [0, hd, W2, 1], [-hw, 0, 1, D], [hw, 0, 1, D]].forEach(([x, z, a, b]) => w.box(x, h / 2, z, a, h, b, MAT.concrete));
    for (let x = -hw + 6; x < hw; x += 9) w.box(x, h - 0.1, 0, 0.25, 0.45, D, MAT.rustMetal, { solid: false }); // the roof is gone, the beams are not
    for (let i = 0; i < 3; i++) w.box(0, h + 0.1, -18 + i * 18, W2, 0.2, 0.25, MAT.rustMetal, { solid: false });
    for (let c = 0; c < 8; c++) for (let r = 0; r < 3; r++) {
        const x = -24.5 + c * 7, z = -18 + r * 14.5 + rand(-0.8, 0.8), L = 10;
        if (Math.random() < 0.13) continue;
        w.box(x, 1.35, z, 0.08, 2.7, L, MAT.steel, { solid: false });
        for (const y of [0.12, 0.8, 1.45, 2.1]) {
            w.box(x, y, z, 1.1, 0.05, L, MAT.steel, { solid: false });
            for (const s of [-1, 1]) for (let q = -L / 2 + 0.3; q < L / 2 - 0.2;) {
                const run = rand(0.5, 1.7), ph = rand(0.22, 0.5);
                if (Math.random() < 0.66) w.box(x + s * rand(0.25, 0.31), y + 0.025 + ph / 2, z + q + run / 2, 0.4, ph, Math.min(run, L / 2 - q), pick(PRODUCTS), { solid: false });
                q += run + rand(0.04, 0.4);
            }
        }
        w.colliders.push({ minX: x - 0.56, maxX: x + 0.56, minZ: z - L / 2, maxZ: z + L / 2, tall: true });
        for (const s of [-1, 1]) w.box(x, 1.4, z + s * (L / 2 + 0.03), 1.14, 2.8, 0.06, MAT.locker, { solid: false });
        if (r === 1 && c < 7) w.shopSign(x + 3.5, 3.6, z, `AISLE ${c + 1}`);
    }
    for (let i = 0; i < 6; i++) { // checkouts
        const x = -20 + i * 8;
        w.box(x, 0.45, 23.4, 1, 0.9, 3.4, MAT.locker, { low: true }); w.box(x, 0.93, 23.4, 0.8, 0.05, 2.6, MAT.dark, { solid: false }); w.box(x + 0.2, 1.2, 24.6, 0.4, 0.5, 0.35, MAT.steel, { solid: false });
    }
    for (const z of [-26.6]) for (let i = 0; i < 5; i++) { const x = -22 + i * 11; w.box(x, 0.42, z, 6, 0.84, 1.6, MAT.pool, { low: true }); w.box(x, 0.86, z, 5.6, 0.04, 1.25, MIRROR, { solid: false }); }
    for (let i = 0; i < 9; i++) w.cart(rand(-hw + 3, hw - 3), pick([-10.7, 3.8, 18.7]) + rand(-0.6, 0.6));
    for (let x = -28; x <= 28; x += 8) { w.faces.push({ x, z: hd - 0.5, nx: 0, nz: -1, outer: true }); if (x % 16) w.faces.push({ x: x * 0.98 + 0.5, z: -hd + 0.5, nx: 0, nz: 1, outer: true }); }
    for (let z = -24; z <= 24; z += 6) for (const s of [-1, 1]) w.faces.push({ x: s * (hw - 0.5), z, nx: -s, nz: 0, outer: true });
    for (let c = 0; c < 9; c++) for (const z of [-24, -18, -10.7, -3.5, 3.8, 11, 18.7]) w.spots.push({ x: -28 + c * 7, z: z + ([-18, -3.5, 11].includes(z) ? rand(-3, 3) : 0) });
    for (let c = 0; c < 9; c++) for (const z of [-18, -4, 10, 21]) w.lamp(-28 + c * 7, 4.6, z, 0xdff2ff, 0.95, 11, pick(['steady', 'flicker', 'dead', 'steady']), [0.25, 0.08, 3]);
    w.shopSign(0, 5, 28.9, 'SUPER MARKET', 9, Math.PI);
    return [W2 + 2, D + 2];
}
const RUN_LENGTH = 230;

// "pace" gives the first levels room to breathe. wake: seconds until each creature starts hunting. scare, again: seconds to the first
// big scare and between the next ones. found: the chance of one after a pickup. girl: seconds to her first visit. chase: how many may chase at once
// gore: how many bodies lie on the floor, and how many hang
// Who walks where. Now and then one of the four on a floor is a guest from another, and a line on the wall says how to live through it.
// The Whistler is never a guest: he keeps to his own floors, or the whistling gets tiresome
const GUESTS = { stalker: 'LITE OFF ITS HARDR TO SEE YOU', smiling: 'DONT STAIR AT HER SMILE', listener: 'CROWCH IT HAS NO EYES', kuchisake: 'IF SHE ASKS SAY SO-SO', mary: 'SHE COMES OUT OF MIRORS' };
function castOf(d) {
    if (d.final) return d.kinds;
    const own = shuffle([...d.kinds]), other = Object.keys(GUESTS).filter(k => !d.kinds.includes(k) && (k !== 'mary' || d.mirrors));
    if (Math.random() < 0.6 && other.length) { const twice = own.findIndex((k, i) => own.indexOf(k) !== i); own.splice(twice < 0 ? 3 : twice, 1); own.push(pick(other)); } // the guest wakes last
    return own;
}
// "ease" is how gentle the creatures are. speed and sight: how fast they chase and how far they see, against full strength. lose: seconds until
// one that cannot see you gives up the chase. start: seconds before they come once the door is open. hearing: how far your noise carries
const EASE = { speed: 0.88, sight: 0.75, lose: 1.8, start: 6 }, FULL = { speed: 1, sight: 1, lose: 2.5, start: 3 };
const LEVELS = [
    {
        pace: { wake: [70, 130, 195, 260], scare: [70, 100], again: [50, 80], found: 0.2, girl: [130, 180], chase: 1, trap: 0 }, ease: { speed: 0.82, sight: 0.6, lose: 1.5, start: 10 },
        name: 'THE COMPOUND', gore: [1, 2], floor: 'UNDERGROUND', sign: 'B', build: buildCompound, roof: 2.55, kinds: ['stalker', 'silbon', 'smiling', 'stalker'], start: [0, 36], goal: ['fuse', 5], goalName: 'FUSES', needText: 'NEEDS 5 FUSES',
        card: 'Find 5 fuses\nMore signal bars: a fuse is closer\nHunted? Get out of its sight, then hide in a locker\nFaint whistle: he is close. Move away\nRising note: look away from her',
        fog: 0x040504, density: 0.075, ambient: [0x9fb0a0, 0.2], step: 'concrete', bed: { notes: [41, 43.5, 61], cut: 130, room: 'bunker', vol: 0.26, air: 0.75, airFreq: 105, far: [['drip', 1.3], ['drip', 1.3], ['overhead', 1], ['knocks', 0.8], ['rubble', 0.8], ['slamDoor', 0.7], ['groan', 0.9], ['drag', 0.7]] },
        escape: { time: 60, text: 'THE DOOR IS OPEN. IT KNOWS WHERE YOU ARE.' }, scrawls: ['DONT RUN IT HEERS YOU', 'FAINT WISTLE HE IS NEER', 'HIDE IN THE LOKKERS', 'LITE OFF ITS HARDR TO SEE YOU', '5 FUZES THEN THE DOR', 'DONT STAIR AT HER SMILE'],
        notes: ['Day 3. The door wants five fuses and there are always five fuses. Nobody put them there.\n\nWhen the siren starts it stops looking for you. It just comes.', 'It lost me when I got into the locker. It stood outside for a long time. I could hear it smelling the door.']
    },
    {
        pace: { wake: [50, 90, 135, 180], scare: [45, 65], again: [38, 60], found: 0.4, girl: [90, 130], chase: 1, trap: 0.3 }, ease: { speed: 0.84, sight: 0.7, lose: 1.7, start: 7 },
        name: 'THE LOBBY', gore: [1, 0], floor: 'GROUND FLOOR', sign: 'G', build: buildLobby, kinds: ['still', 'mary', 'still', 'kuchisake'], mirrors: 7, goal: ['breaker', 4], goalName: 'BREAKERS', needText: 'PULL 4 BREAKERS',
        card: 'Pull 4 breakers\nHold E on a breaker until it drops\nWatch the Still One and it cannot move\nStay away from mirrors\nIf she asks, answer so-so',
        fog: 0x2a2410, density: 0.045, ambient: [0xffe9a8, 0.34], step: 'carpet', bed: { notes: [120, 240.6, 361], cut: 520, room: 'carpet', vol: 0.1, air: 0.7, airFreq: 180, far: [['phone', 0.35], ['lampPop', 0.6], ['creakDoor', 0.6], ['stepCarpet', 1], ['sob', 0.5], ['childLaugh', 0.35]] },
        escape: { time: 55, text: 'THE LIGHTS ARE GOING OUT. THERE IS MORE THAN ONE.', dark: true, extra: 2 }, scrawls: ['DONT BLINK ITS A STATCHOO', 'KEEP LOOKING AT IT', 'SHE COMES OUT OF MIRORS', 'SAY SO-SO THEN RUN', '4 BRAKERS'],
        notes: ['Six hundred million square miles of wet carpet, and I keep finding my own footprints.', 'I counted the statue in this room. One. I turned around to write that down.\n\nIt has moved its arms.']
    },
    {
        pace: { wake: [85, 135, 185, 235], scare: [42, 62], again: [36, 56], found: 0.45, girl: [80, 120], chase: 1, trap: 0.35 }, ease: { speed: 0.78, sight: 0.55, lose: 1.2, start: 9, hearing: 0.55 },
        pack: 'pipes', name: 'THE PIPES', gore: [1, 4], floor: 'FIRST FLOOR', sign: '1', build: buildPipes, roof: 2.75, kinds: ['listener', 'stalker', 'listener', 'mary'], mirrors: 5, goal: ['valve', 4], goalName: 'VALVES', needText: 'TURN 4 VALVES',
        card: 'Turn 4 valves\nHold E on a valve to turn it. It is loud, so move away after\nThe Listener is blind, but hears every step\nHold C to crouch in silence',
        fog: 0x0c0603, density: 0.075, ambient: [0xc08060, 0.2], step: 'metal', bed: { notes: [36, 54.5, 73], cut: 210, room: 'metal', vol: 0.2, air: 1.1, airFreq: 420, far: [['groan', 1], ['stepMetal', 1], ['steam', 0.4], ['drip', 1], ['slamDoor', 0.7], ['drag', 0.8]] },
        escape: { time: 60, text: 'THE PIPES HAVE BURST. GET OUT BEFORE IT FILLS.', flood: true }, scrawls: ['SHHHH', 'CROWCH OR IT HEERS', 'IT HAS NO EYES', 'TURN THE VALV THEN MOVE', 'WATER COMES UP GET OUT'],
        notes: ['It has no eyes. It grew over them. I walked right past it on my hands and knees and it turned its head to follow my breathing.', 'Turn the valve, then MOVE. It comes to where the noise was, not to where you are.']
    },
    {
        pace: { wake: [62, 102, 146, 190], scare: [40, 60], again: [35, 55], found: 0.45, girl: [80, 120], chase: 1, trap: 0.35 }, ease: { speed: 0.8, sight: 0.58, lose: 1.3, start: 8 },
        name: 'THE POOLROOMS', gore: [2, 0], floor: 'SECOND FLOOR', sign: '2', build: buildPools, kinds: ['drowned', 'smiling', 'mary', 'drowned'], mirrors: 6, goal: ['key', 5], goalName: 'KEYS', needText: 'NEEDS 5 KEYS',
        card: 'Find 5 keys\nWatch the water\nStand still. Any ripples are not yours\nHunted? Get out of its sight, then hide in a locker',
        fog: 0x0a2226, density: 0.04, ambient: [0x9fe8f0, 0.32], step: 'water', bed: { notes: [65, 98.2, 130.4], wave: 'sine', cut: 600, room: 'water', vol: 0.12, air: 0.35, airFreq: 700, far: [['drip', 1.2], ['drip', 1.2], ['stepWater', 0.9], ['childLaugh', 0.45], ['sob', 0.6], ['groan', 0.5]] },
        escape: { time: 60, text: 'THE WATER HAS TURNED. RUN.', blood: true }, scrawls: ['WACH THE WATTER', 'STAND STIL NOT YOUR RIPLES', 'SHE IS UNDER IT', '5 KEES THEN RUN', 'THE SMILE GETS FASTR IF YOU LOOK'],
        notes: ['The water is warm. That is the worst part. It is exactly as warm as a person.', 'There are five keys on the hooks by the shower. There are six wet footprints. She only has the one good leg.']
    },
    {
        pace: { wake: [44, 76, 112, 150], scare: [38, 56], again: [34, 52], found: 0.45, girl: [80, 120], chase: 1, trap: 0.35 },
        name: 'THE SUPERMARKET', gore: [1, 5], floor: 'THIRD FLOOR', sign: '3', build: buildMarket, kinds: ['silbon', 'kuchisake', 'mary', 'smiling'], mirrors: 7, start: [0, 26.5], goal: ['fuse', 6], goalName: 'FUSES', needText: 'NEEDS 6 FUSES',
        card: 'Find 6 fuses\nLights falter where they walk\nJump over freezers and carts. They cannot\nIf she asks, answer so-so',
        fog: 0x120708, density: 0.036, ambient: [0xd09a90, 0.3], step: 'concrete', bed: { notes: [60, 120.4, 180.8], cut: 300, room: 'shop', vol: 0.13, air: 0.7, airFreq: 260, far: [['chime', 0.6], ['glass', 0.4], ['creakDoor', 0.6], ['groan', 0.6], ['drag', 0.8], ['snip', 0.6]] },
        escape: { time: 60, text: 'THE SHOP IS NOW CLOSING.' }, scrawls: ['AM I PRITTY', 'SAY SO-SO', 'JUMP THE FREEZRS THEY CANT', 'LOWD WISTLE IS GOOD', 'THE MASHINE MAKES NOYS'],
        notes: ['She asked if she was pretty. My sister said yes. My brother said no.\n\nI said "so-so" and she just stood there, thinking.', 'You know the whistle: do re mi fa so la si. If it hurts your ears, relax, he is far off.\n\nIt was very, very quiet tonight.']
    },
    {
        pace: { wake: [36, 60, 90, 124], scare: [38, 56], again: [34, 52], found: 0.45, girl: [80, 120], chase: 2, trap: 0.35 }, ease: { speed: 0.9, sight: 0.8, lose: 1.9, start: 6 },
        name: 'THE KITCHEN', gore: [1, 0], floor: 'FOURTH FLOOR', sign: '4', build: buildKitchen, kinds: ['listener', 'stalker', 'kuchisake', 'smiling'], start: [0, 16.4], goal: ['order', 6], goalName: 'ORDERS', needText: 'NEEDS 6 ORDERS',
        card: 'Find 6 orders\nWalk under the pans. If you run, they ring\nPans that swing by themselves mean it is near\nJump over counters and tables. They cannot',
        menu: ['TABLE 2 WANTS A TONGUE', 'TABLE 5 WANTS TWO HANDS', 'TABLE 1 WANTS IT STILL WARM', 'TABLE 3 SENT IT BACK', 'TABLE 6 ASKED FOR YOU'],
        fog: 0x0d0705, density: 0.046, ambient: [0xd9b08c, 0.27], step: 'concrete', bed: { notes: [46.2, 49, 92.5], cut: 260, room: 'ward', vol: 0.18, air: 0.9, airFreq: 330, far: [['can', 1], ['steam', 0.35], ['trolley', 0.6], ['snip', 0.6], ['chime', 0.35], ['drip', 1.1], ['slamDoor', 0.7], ['groan', 0.6]] },
        escape: { time: 60, text: 'THE LAST ORDER IS YOU.' }, scrawls: ['WALK UNDER THE PANS', 'PANS MOVE IT IS NEER', 'JUMP THE COWNTER THEY CANT', 'CROWCH IT HAS NO EYES', 'DONT LIFT THE LIDS', 'THE COLD ROOM IS FULL OF US'],
        notes: ['They ring the bell and I cook. Nobody has come to eat for a very long time, but the plates come back empty.', 'New delivery for the cold room. No label. The driver said it walked in by itself.', 'Six orders tonight. I know five of the names.\n\nThe last one is not a dish.']
    },
    {
        pace: { wake: [42, 72, 108, 145], scare: [36, 54], again: [32, 50], found: 0.45, girl: [80, 120], chase: 2, trap: 0.35 }, ease: { speed: 0.9, sight: 0.8, lose: 1.9, start: 5 },
        name: 'THE HOSPITAL', floor: 'FIFTH FLOOR', sign: '5', build: buildHospital, hospital: true, kinds: ['listener', 'kuchisake', 'mary', 'stalker'], mirrors: 5, start: [0, 19], goal: ['tag', 6], goalName: 'TOE TAGS', needText: 'NEEDS 6 TOE TAGS',
        card: 'Find 6 toe tags\nThe flies know where the dead are\nJump over the beds. They cannot\nHear clicking? Crouch and keep quiet',
        fog: 0x0b0f0a, density: 0.052, ambient: [0xaec4a2, 0.24], step: 'concrete', bed: { notes: [48.9, 51.9, 97.6], cut: 240, room: 'ward', vol: 0.2, air: 0.7, airFreq: 210, far: [['trolley', 0.7], ['trolley', 0.7], ['monitor', 0.16], ['drip', 1.2], ['sob', 0.6], ['slamDoor', 0.7], ['snip', 0.6], ['groan', 0.7]] },
        escape: { time: 65, text: 'THE DRAWERS ARE OPENING. ALL OF THEM.' }, scrawls: ['FOLOW THE FLYS TO A TAG', 'CROWCH IT HAS NO EYES', 'JUMP THE BEDS THEY CANT', 'THE RATS ATE HIM FIRST', 'THE DOKTER SOWED THEM TOGETHR', 'DRINK THE WATTER STAY SAYN'],
        notes: ['Bed nine. Admitted Monday. Passed Tuesday. The rats came Wednesday.\n\nOn Thursday he asked the nurse to make them stop.', 'We ran out of drawers in the spring. Then we ran out of bags.\n\nPlease check for a tag before you check for a pulse. It saves time.', 'Theatre log. Two patients, one circulation. Everyone said the bodies would refuse each other.\n\nThey did not refuse. On the ninth day the one underneath began to answer when I spoke to the other.']
    },
    {
        name: 'RUN', floor: 'ROOF TOP', sign: 'R', build: buildRooftop, kinds: ['stalker', 'drowned', 'listener', 'still', 'silbon', 'mary', 'smiling', 'kuchisake'], start: [0, 6], centre: [0, -RUN_LENGTH / 2 + 6], goalName: 'RUN', needText: '',
        card: 'Run to the far end\nHold SHIFT to run\nPress SPACE to jump the vents\nDo not look back', final: true,
        fog: 0x1b0a0c, density: 0.017, ambient: [0xa292b0, 0.36], step: 'concrete', bed: { notes: [55, 58.3, 82.4], cut: 420, room: 'open', vol: 0.24, air: 1.5, airFreq: 380, rain: 0.5, far: [['halyard', 0.7], ['gust', 1], ['howl', 0.6], ['scream_mary', 0.5], ['scream_stalker', 0.5], ['slamDoor', 0.7]] },
        escape: { time: 60, text: 'RUN' }, scrawls: [], notes: []
    }
];
// The place behind the title screen
function buildTitleHall(w) {
    const h = 3.2, half = 2.7, L = 40, cz = -12;
    slab(w, half * 2, L, MAT.wardFloor, MAT.ceiling, h, 0, cz);
    for (const s of [-1, 1]) w.box(s * (half + 0.25), h / 2, cz, 0.5, h, L, MAT.ward);
    w.box(0, h / 2, 8, half * 2, h, 0.5, MAT.ward); w.box(0, h / 2, -30, half * 2, h, 0.5, MAT.ward);
    for (const z of [-7, -15, -23]) for (const s of [-1, 1]) { w.box(s * (half - 0.03), 1.1, z, 0.1, 2.2, 1.1, MAT.dark, { solid: false }); w.box(s * (half - 0.05), 1.1, z, 0.12, 2, 0.9, MAT.steel, { solid: false }); }
    const left = z => ({ x: -half, z, nx: 1, nz: 0 }), right = z => ({ x: half, z, nx: -1, nz: 0 });
    w.vending(right(-10)); w.drawers(right(-4.6), 'empty'); w.locker(left(-3.4)); w.locker(left(-4.5)); w.mirror(left(-10.5));
    w.scrawl(right(-2.4), 'IT SEES YOUR LIGHT');
    for (const [f, s] of [[right(-1.2), 1.15], [right(-3.6), 0.9], [left(-2.7), 1.2], [left(-6.2), 1], [right(-7.4), 1.1], [left(-12), 1.2], [right(-13), 1]]) w.webOnWall(f, s);
    w.box(-1.5, 0.62, -13, 1, 0.18, 2.1, MAT.steel); w.box(-1.5, 0.8, -13, 0.9, 0.18, 1.95, MAT.ward, { solid: false });
    for (let z = -1; z > -29; z -= 5.5) w.lamp(0, h - 0.03, z, z === -1 ? 0xffc15a : 0xff3018, z === -1 ? 0.8 : 1.15, 9, z < -10 && z > -16 ? 'flicker' : 'steady', [1.4, 0.05, 0.35]);
    w.spots = [{ x: 0, z: 0 }];
    w.faces = [{ x: 0, z: -29.75, nx: 0, nz: 1, outer: true }];
    return [half * 2 + 3, L + 2];
}
const TITLE = { ...LEVELS[LEVELS.length - 1], name: '', build: buildTitleHall, start: [-0.5, 4], centre: [0, -12], kinds: [], fog: 0x140304, density: 0.045, ambient: [0x5fa9b4, 0.24],
    bed: { notes: [41, 43.5, 61], cut: 170, room: 'ward', vol: 0.2, air: 0.8, airFreq: 260, far: [['slamDoor', 0.5], ['groan', 0.7], ['creakDoor', 0.6], ['sob', 0.5], ['drip', 1], ['childLaugh', 0.3]] } };
const SECTORS = {
    ...LEVELS[0], pace: null, wake: [26, 46, 68, 92], gore: [2, 5], name: 'THE MAZE', build: buildEndlessMaze, roof: null, density: 0.056, ambient: [0x8fb3a4, 0.3],
    bed: { notes: [41, 43.5, 61], cut: 160, room: 'concrete', vol: 0.2, air: 0.9, airFreq: 240, far: [['gust', 0.9], ['howl', 0.5], ['slamDoor', 0.6], ['groan', 0.8], ['creakDoor', 0.5]] }, start: null, kinds: LEVELS[4].kinds, mirrors: 8, goal: ['fuse', 9], endless: true, needText: '', escape: null, notes: [],
    scrawls: ['SAY SO-SO', 'LITES FLIKKER THEY ARE NEER', 'LOWD WISTLE IS GOOD', 'YOU WAS HERE BEFOR', 'BUY A BAR IT BRINGS YOU BAK', 'HIDE FROM THE WITE FACE'],
    card: 'Find 5 fuses per sector\nThere is no way out. See how far you get\nEach sector, they are bigger and faster\nEvery third is a blood moon'
};
