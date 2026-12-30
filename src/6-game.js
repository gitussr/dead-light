// ---------- Game state ----------
let gameState = 'title'; // 'title' | 'playing' | 'paused' | 'over'
let phase = 'card';      // while playing: 'card' | 'play' | 'dying' | 'leaving'
let levelId = 0;         // index into LEVELS, or 'endless'
let pending = null;      // level to start once the mouse is captured
let clock = 0, levelTime = 0, runTime = 0, runFromStart = false;
let count = 0, sector = 1, escape = null, blackout = 0, nextBlackout = 30, flood = 0;
let savedPets = 0; // strays saved in this game
let hunters = [], phantom = null, queue = [], bloodMoon = 0;
let cast = []; // the creatures on this floor, this time
let nextBig = 30, nextSmall = 10, lockerTrap = true, guide = null;
if (store.get('floors', '7') !== '8') { // the kitchen came in under the hospital: move what was already won one floor up
    const open = parseInt(store.get('unlocked', '0'), 10) || 0, had = parseInt(store.get('relics', '0'), 10) || 0;
    if (open >= 5) store.set('unlocked', open + 1);
    if (had & 32) store.set('relics', had & 31 | 64);
    store.set('floors', '8');
}
let unlocked = clamp(parseInt(store.get('unlocked', '0'), 10) || 0, 0, LEVELS.length - 1);
let bestFuses = parseInt(store.get('best_fuses', '0'), 10) || 0;
let bestTime = parseInt(store.get('best_time', '0'), 10) || 0;
let bestSector = parseInt(store.get('best_sector', '1'), 10) || 1;
let bestRun = parseInt(store.get('best_run', '0'), 10) || 0;
const freshPlayer = () => ({ state: 'up', yaw: 0, pitch: 0, stamina: 100, tired: false, sanity: 100, battery: 100, light: true, bob: 0, crouch: 0, hidden: null, noise: 0, moving: false, running: false,
    air: 0, fall: 0, exposure: 0.5, flashFail: 0, cold: 0, shake: 0, lookX: 0, lookY: 0, noteOpen: false, holdTime: 0, holdTarget: null, heart: 0, bpm: 68, beat: 9, trace: new Float32Array(64), shouted: -99, eyes: 0, gloom: 0, glow: null, death: null, question: null });
everyone.forEach(p => Object.assign(p, freshPlayer()));
// ---------- Coins, secrets and the vending machine ----------
const PRICE = { drink: 3, bar: 8 }, MAX_BARS = 2;
const whole = (key, most) => clamp(parseInt(store.get(key, '0'), 10) || 0, 0, most);
const bag = { coins: whole('coins', 999), bars: whole('bars', MAX_BARS), key: false }; // shared by both players
let score = 0, levelScore = 0, bestScore = whole('best_score', 1e9), relics = whole('relics', 127);
const RELICS = ['A WIND-UP BIRD, STILL WARM', 'A LIFT BUTTON MARKED 7', "A MINER'S GOLD TOOTH", 'A RUBBER DUCK', 'A COUPON THAT NEVER EXPIRES', 'A SERVICE BELL THAT RINGS BY ITSELF', 'A WRISTBAND WITH YOUR NAME ON IT']; // one in the locked box of each level
const relicCount = () => RELICS.filter((_, i) => relics >> i & 1).length;
function saveBag() { store.set('coins', bag.coins); store.set('bars', bag.bars); }
function addScore(n) { score += n; if (score > bestScore) { bestScore = score; store.set('best_score', score); } }
function addCoins(n) { bag.coins = Math.min(999, bag.coins + n); addScore(n * 10); saveBag(); audio.play('coin', { vol: 0.5 }); }
const LOOT = ['key', 3, 2, 2, 1, 'battery', 'scare', 'empty'];
function searchDrawer(u) {
    audio.play('drawer', { out: audio.at(u.x, u.z, 0.9), vol: 1 });
    if (u.loot === 'gun') { findGun(); return; }
    if (u.loot === 'key') { bag.key = true; audio.pickup(false); showToast('A SMALL KEY. SOMETHING HERE IS LOCKED.', 2600); }
    else if (u.loot === 'battery') { if (!P.battery) P.light = true; P.battery = Math.min(100, P.battery + 33.4); audio.pickup(false); showToast('BATTERY +1 CELL'); }
    else if (u.loot === 'empty') showToast('EMPTY. SOMEONE WAS HERE FIRST.');
    else if (u.loot === 'scare') { addCoins(1); showToast('+1 COIN'); if (phantom && !phantom.mode && !escape) after(0.5, () => { if (phantom && !phantom.mode && phase === 'play' && standing().length && levelTime > (def().pace?.scare[0] || 0)) { usePlayer(standing()[0]); slam(); } }); }
    else { addCoins(u.loot); showToast(`+${u.loot} COIN${u.loot > 1 ? 'S' : ''}`); }
}
function openBox(u) {
    if (!bag.key) { audio.play('locker', { vol: 0.3, rate: 1.5 }); showToast('LOCKED. THE KEY IS IN A DRAWER SOMEWHERE.', 2200); return; }
    bag.key = false; u.open = true; u.lid.rotation.x = -1.9;
    audio.play('creakDoor', { vol: 0.5 });
    const fresh = RELICS[levelId] && !(relics >> levelId & 1);
    addCoins(fresh ? 5 : 10);
    if (!fresh) { showToast('+10 COINS', 2400); return; }
    relics |= 1 << levelId; store.set('relics', relics); addScore(500); audio.pickup(true);
    const n = relicCount();
    showToast(n === RELICS.length ? 'ALL SEVEN SECRETS. YOUR LIGHT TURNS TO GOLD.' : `SECRET ${n} / ${RELICS.length}: ${RELICS[levelId]}   +5 COINS`, 4500);
    if (n === RELICS.length) goldenLight();
}
function goldenLight() { const me = P; everyone.forEach(p => { usePlayer(p); if (relicCount() === RELICS.length) flashlight.color.set(0xffc45a); }); usePlayer(me); }
function buy(choice) {
    const what = ['drink', 'bar'][choice];
    if (!what) return;
    if (what === 'bar' && bag.bars >= MAX_BARS) { showToast(`YOU CAN ONLY CARRY ${MAX_BARS}`); return; }
    if (bag.coins < PRICE[what]) { audio.play('locker', { vol: 0.25, rate: 1.6 }); showToast(`NOT ENOUGH COINS. IT COSTS ${PRICE[what]}.`); return; }
    bag.coins -= PRICE[what];
    audio.play('coin', { vol: 0.4 }); audio.play('vend', { vol: 0.9, delay: 0.2 });
    makeNoise(pos.x, pos.z, 15); // everything near hears it drop
    if (what === 'drink') { P.cold = 20; P.stamina = 100; P.tired = false; P.sanity = Math.min(100, P.sanity + 25); audio.play('swallow', { vol: 0.6, delay: 1.7 }); showToast('COLD DRINK — RUN FOR 20 SECONDS WITHOUT TIRING', 2800); }
    else { bag.bars++; showToast('PROTEIN BAR — IT WILL BRING YOU BACK ONCE', 2800); }
    saveBag();
}
function secondChance(p) { // eaten in the dark, after you have already been caught
    usePlayer(p);
    if (phantom) phantom.body.group.visible = false;
    hideGrudge();
    hunters.forEach(h => {
        if (h.role === 'runner') { h.p.set(rand(-2, 2), 0, Math.min(pos.z + 15, 14)); h.busy = false; h.steer = null; h.grace = 2; }
        else if (h.busy || dist2(h.p, pos) < 14) h.retreat();
        h.grace = Math.max(h.grace, h.role === 'runner' ? 2 : 5);
    });
    P.yaw = P.death.look; // still facing the way you were going
    revive(p);
    P.hidden = null; P.stamina = 100; P.tired = false;
    if (escape) { escape.left = Math.max(escape.left, 15); ui.escape.style.display = 'block'; audio.fade(audio.sirenGain, 0.1); }
    audio.play('gasp', { vol: 0.8 }); audio.play('swallow', { vol: 0.5 });
    showToast(`THE PROTEIN BAR BROUGHT YOU BACK — ${bag.bars} LEFT`, 3200);
}

const standing = () => team.filter(p => p.state === 'up');
const keys = {};
let touchMode = matchMedia('(pointer: coarse)').matches; // follows the last tap or click
const stick = { id: null, x: 0, y: 0 };
function setKeys(el, text) { // [E] in a text becomes a drawn key
    if (el.dataset.text === text) return;
    el.dataset.text = text;
    el.replaceChildren(...text.split(/(\[[^\]]+\])/).filter(Boolean).map(t => { if (t[0] !== '[') return t; const k = document.createElement('kbd'); k.textContent = t.slice(1, -1); return k; }));
}
const useKey = (hold = '') => `[${hold}${touchMode ? 'USE' : P.id ? 'ENTER' : 'E'}]`;
const def = () => world.def;
const EYE = 1.7, WALK = 4.8, RUN = 7.8, CREEP = 2.3, RADIUS = 0.45;

// Runs fn after some seconds of play, so pausing also pauses it
const after = (secs, fn) => queue.push({ at: clock + secs, fn });
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const forward = () => ({ x: -Math.sin(P.yaw), z: -Math.cos(P.yaw) });
function facing(p) { // 1 = straight ahead, -1 = directly behind
    const f = forward(), d = dist2(p, pos) || 1;
    return ((p.x - pos.x) * f.x + (p.z - pos.z) * f.z) / d;
}
function onScreen(p, margin = 0.4) {
    const d = dist2(p, pos), half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect);
    return Math.abs(P.pitch) < 0.95 && Math.acos(clamp(facing(p), -1, 1)) < half + Math.atan(margin / Math.max(d, 0.3));
}
const sees = (a, b) => world.clear(a.x, a.z, b.x, b.z);
function makeNoise(x, z, r) { if (!hushed) hunters.forEach(h => h.hear(x, z, r)); }

let toastTimer = 0;
function showToast(text, ms = 1900, evil = false) {
    const t = $('toast');
    if (evil) haunt(t, text, 0.025); else setKeys(t, text);
    t.className = 'show' + (evil ? ' evil' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- Hunters ----------
// Every time you die on a floor it gets a little easier, up to a point. Nobody is told
const falls = {};
function ease() {
    const d = def(), first = d.endless ? clamp((sector - 1) / 3, 0, 1) : 1, soft = LEVELS[0].ease; // the maze starts gently, and is at full strength from sector 4
    if (first < 1) return { speed: lerp(soft.speed, 1, first), sight: lerp(soft.sight, 1, first), lose: lerp(soft.lose, FULL.lose, first), start: FULL.start, hearing: 1 };
    const e = d.endless || d.final ? FULL : d.ease || EASE, m = d.endless || d.final ? 0 : Math.min(4, falls[levelId] || 0);
    return { speed: e.speed * (1 - m * 0.035), sight: e.sight * (1 - m * 0.07), lose: e.lose * (1 - m * 0.06), start: e.start + m, hearing: e.hearing || 1 };
}
class Hunter {
    constructor(kind, x, z, role = kind) {
        this.kind = kind; this.role = role;
        this.body = new Creature(kind);
        this.p = this.body.group.position;
        this.p.set(x, 0, z);
        world.add(this.body.group);
        this.state = 'patrol'; this.goal = null; this.known = null; this.timer = 0; this.grace = 7; this.awake = false;
        this.field = new Int32Array(world.gw * world.gd);
        this.pathTimer = 0; this.steer = null; this.sound = 0; this.wasSeen = false; this.sawHide = false; this.stepped = 0;
        this.special = rand(3, 9); this.thinking = 0; this.busy = false;
        if (def().endless) this.body.setSize(1 + 0.85 * (1 - Math.exp(-(sector - 1) / 16)));
    }
    hear(x, z, r) {
        if (this.grace > 0 || this.role === 'still' || this.role === 'runner') return;
        if (dist2(this.p, { x, z }) > r) return;
        this.known = { x, z };
        if (this.state !== 'chase') this.state = 'investigate';
        this.timer = this.kind === 'listener' ? 5 : 7;
    }
    walkTo(t, speed, dt) {
        this.pathTimer -= dt;
        const d = dist2(this.p, t);
        if (this.pathTimer <= 0 || !this.steer || dist2(this.p, this.steer) < 0.3) {
            this.pathTimer = 0.25;
            if (d < 1.8 && sees(this.p, t) || world.clear(this.p.x, this.p.z, t.x, t.z, 0.42)) this.steer = { x: t.x, z: t.z };
            else this.steer = world.follow(world.field(t.x, t.z, this.field), this.p.x, this.p.z) || { x: t.x, z: t.z };
        }
        const dx = this.steer.x - this.p.x, dz = this.steer.z - this.p.z, l = Math.hypot(dx, dz);
        if (l < 0.02) return 0;
        const step = Math.min(speed * dt, l);
        this.p.x += dx / l * step; this.p.z += dz / l * step;
        world.push(this.p, 0.5);
        const g = this.body.group, turn = Math.atan2(dx, dz) - g.rotation.y;
        g.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 9);
        this.stepped += step;
        return step;
    }
    update(dt) {
        this.grace -= dt;
        if (this.busy) return;
        if (this.lost > 0) { this.lost -= dt; this.threat = 'SEARCHING'; this.body.group.visible = false; return; } // somebody shot the lights out
        if (this.shot > 0) { // and somebody shot this
            this.shot -= dt; this.threat = 'IT IS LOOKING AT YOU'; this.body.group.visible = false; this.body.group.rotation.y = Math.atan2(pos.x - this.p.x, pos.z - this.p.z);
            if (this.shot <= 0 && this.role !== 'still') { this.known = { x: pos.x, z: pos.z }; this.enter('chase'); this.timer = 4; this.fury = 5; audio.scream(this.p.x, this.p.z, 1.1, this.kind); }
            return;
        }
        this.fury = Math.max(0, (this.fury || 0) - dt);
        const soft = ease();
        if (!this.awake && this.grace <= 0) { // it never starts hunting right on top of you
            if (def().pace && !escape && (this.late = (this.late || 0) + dt) < 30 && dist2(this.p, pos) < 18) this.grace = 0.01; else this.awake = true;
        }
        const d = dist2(this.p, pos), los = sees(this.p, pos), bonus = (def().endless ? 2.3 * (1 - Math.exp(-(sector - 1) / 14)) : levelId * 0.08) + (bloodMoon > 0 ? 0.6 : 0);
        this.body.group.visible = false; // never seen, only felt: the only time you see one is when it gets you
        if (this.grace <= 0) this.disturb(d, dt);
        const rage = Boolean(escape) || P.sanity <= 0;
        let moved = 0;

        if (this.role === 'still') {
            const seen = this.watched();
            if (seen) {
                if (!this.wasSeen) {
                    this.body.strike(d < 3.5);
                    if (d < 16) audio.play('bones', { out: audio.at(this.p.x, this.p.z, 1.5), vol: 1.1, rate: rand(0.7, 1) });
                    this.body.group.rotation.y = Math.atan2(pos.x - this.p.x, pos.z - this.p.z);
                    if (d < 6 && this.sound <= 0) { audio.sting(); P.shake = 0.25; this.sound = 6; }
                }
            } else if (this.grace <= 0) {
                moved = this.walkTo(pos, ((escape ? 4.5 : 3.5 + count * 0.3) + bonus * 0.5) * soft.speed, dt);
                if (this.stepped > 0.9) { this.stepped = 0; audio.scrape(this.p.x, this.p.z); this.mark(d); }
            }
            this.wasSeen = seen;
            this.sound -= dt;
            this.threat = d < 14 ? (seen ? 'KEEP LOOKING' : 'IT IS MOVING') : 'UNSEEN';
            this.body.group.updateMatrixWorld(true);
            if (!seen && d < 1.15 && los && this.grace <= 0) die(this.body, 'You looked away from the Still One.');
            return;
        }

        let speed = 3.1 + bonus, target;
        if (this.role === 'runner') {
            this.state = 'chase';
            target = pos;
            speed = this.grace > 0 ? 0 : d > 13 ? 8.7 : 6.9;
            for (const o of hunters) if (o !== this) { const q = dist2(o.p, this.p); if (q < 1 && q > 0) { this.p.x += (this.p.x - o.p.x) / q * dt * 2; this.p.z += (this.p.z - o.p.z) / q * dt * 2; } }
        } else {
            const blind = this.kind === 'listener';
            const front = d < 4 || ((pos.x - this.p.x) * Math.sin(this.body.group.rotation.y) + (pos.z - this.p.z) * Math.cos(this.body.group.rotation.y)) / d > -0.1;
            const range = (P.light ? 23 : 12) * (P.crouch > 0.5 ? 0.6 : 1) * soft.sight + bonus * 4;
            const visible = !blind && los && front && d < range && (!P.hidden || this.sawHide);
            const heard = !P.hidden && P.noise * soft.hearing > d * (los ? 1 : 1.3);
            if (this.grace <= 0) {
                if (rage && !P.hidden) { this.known = { x: pos.x, z: pos.z }; this.enter('chase'); this.timer = 3; }
                else if (visible || (blind && heard && d < 13)) { this.known = { x: pos.x, z: pos.z }; this.enter('chase'); this.timer = soft.lose; }
                else if (heard) this.hear(pos.x, pos.z, 99);
            }
            if (this.state === 'chase') {
                target = this.known;
                speed = (blind ? 6.1 : 5.5) + bonus + (rage ? 0.3 : 0) + count * 0.06;
                this.timer -= dt;
                if (this.timer <= 0) { this.state = 'investigate'; this.timer = 7; }
            } else if (this.state === 'investigate') {
                target = this.known;
                speed = blind ? 5.2 * soft.speed : 4.2;
                if (dist2(this.p, target) < 1.6) {
                    this.timer -= dt; speed = 0;
                    if (this.timer <= 0) this.state = 'patrol';
                    else if (Math.random() < dt * 0.6) { const s = world.randomSpot(this.p, 2, 10); this.known = { x: s.x, z: s.z }; }
                }
            } else {
                this.sawHide = false;
                if (!this.goal || dist2(this.p, this.goal) < 2) this.goal = def().pace && !this.awake ? world.randomSpot(pos, 30, 99) : world.randomSpot(pos, 6, 32); // it always drifts your way, once it is awake
                target = this.goal;
            }
        }
        const own = this.role === 'runner' ? null : this.ability(d, los, dt);
        if (own !== null) speed = own + (own ? bonus : 0);
        if (this.state === 'chase') speed *= soft.speed * (this.fury > 0 ? 1.18 : 1);
        if (target && speed) moved = this.walkTo(target, speed, dt);
        const chasing = this.state === 'chase';
        this.threat = chasing ? 'HUNTED' : this.state === 'investigate' ? 'SEARCHING' : 'UNSEEN';

        // Sounds it makes
        if (this.stepped > (chasing ? 1.35 : 0.95)) {
            this.stepped = 0;
            if (audio.ctx && d < 30) audio.step(def().step, (chasing ? 3 : 1.7), audio.at(this.p.x, this.p.z, 0.2), 0, true);
            this.mark(d);
        }
        this.sound -= dt;
        if (this.sound <= 0 && this.kind === 'listener' && d < 22) { audio.clicks(this.p.x, this.p.z); this.sound = rand(1.6, 4); }
        const reach = P.hidden ? 1.7 : 1.15;
        if (d < reach && this.grace <= 0 && los && P.air < 0.75 && !(this.thinking > 0) && !P.question && (!P.hidden || this.sawHide)) die(this.body, {
            stalker: P.hidden ? 'It saw you get in.' : 'The Stalker does not get tired.', listener: 'The Listener found the sound.', drowned: 'The Drowned took you under.',
            silbon: 'The whistle was so quiet.', kuchisake: 'Wrong answer.', mary: 'Bloody Mary, Bloody Mary, Bloody Mary.', smiling: 'You stared at the Smiling Lady.'
        }[this.role] || 'You looked back.');
    }
    mark(d) { // footprints that nobody is making
        if (d > 18) return;
        if (world.water && world.water.visible) { ripple(this.p.x, this.p.z, 1.5); return; }
        this.foot = -(this.foot || 1);
        footprint(this.p.x, this.p.z, this.body.group.rotation.y, this.foot, this.body.group.scale.x);
    }
    disturb(d, dt) { // now and then it knocks something over
        this.knock = (this.knock ?? rand(4, 12)) - dt;
        if (this.knock > 0 || d > 16 || d < 3) return;
        this.knock = rand(9, 20);
        dropCan(this.p.x, this.p.z);
    }
    watched() { // is any player looking at it, with enough light to see by?
        const me = P;
        const seen = standing().some(p => {
            usePlayer(p);
            const d = dist2(this.p, pos) || 1, sx = (this.p.z - pos.z) / d * 0.35, sz = -(this.p.x - pos.x) / d * 0.35;
            const open = [-1, 0, 1].some(s => sees({ x: this.p.x + sx * s, z: this.p.z + sz * s }, pos));
            const beam = P.light && P.flashFail <= 0 && facing(this.p) > 0.8 && d < 24;
            return open && onScreen(this.p) && (beam || (blackout <= 0 && !(escape && def().escape.dark) && d < 32) || d < 1.6);
        });
        usePlayer(me);
        return seen;
    }
    // What makes each legend different. Returns a speed, or null to behave normally
    ability(d, los, dt) {
        this.special -= dt;
        if (this.kind === 'silbon') {
            if (this.special <= 0 && this.grace <= 0) { audio.whistle(d); const rest = rand(25, 40); hunters.forEach(h => { if (h.kind === 'silbon') h.special = rest; }); } // seldom, never before he is awake, and never two at once
        } else if (this.kind === 'smiling') {
            const stared = los && d < 24 && onScreen(this.p, 0) && facing(this.p) > 0.9;
            this.stare = clamp((this.stare || 0) + (stared ? dt : -dt * 0.5), 0, 3);
            if (stared && !this.warned) { this.warned = true; audio.play('riser', { vol: 0.45, rate: 1.7 }); }
            if (!this.stare) this.warned = false;
            if (this.stare > 1.1) { if (!this.mad) { this.mad = true; audio.laugh(this.p.x, this.p.z); } }
            else if (this.stare <= 0) this.mad = false;
            if (this.state === 'chase') return this.mad ? 6.7 : 2.1;
        } else if (this.kind === 'mary') {
            if (this.special <= 0 && this.grace <= 0 && d > 9 && this.state !== 'chase' && !P.hidden) { // out of the mirror closest to you
                const wild = def().endless && sector > 2, m = [...world.mirrors].sort((a, b) => dist2(a, pos) - dist2(b, pos))[0];
                this.special = 3;
                if (m && dist2(m, pos) < 13 && dist2(m, pos) > (wild ? 3.5 : 6)) {
                    this.p.x = m.x; this.p.z = m.z; this.steer = null; this.special = wild ? rand(16, 26) : rand(26, 42); this.grace = wild ? 0 : 1.6; // glass breaks first, so you can move
                    audio.play('glass', { out: audio.at(m.x, m.z), vol: 1.6 }); audio.say('bloodyMary', m.x, m.z, 1.2);
                    this.known = { x: pos.x, z: pos.z }; this.state = 'investigate'; this.timer = 5;
                }
            }
        } else if (this.kind === 'kuchisake') {
            if (this.thinking > 0) { this.thinking -= dt; this.state = 'patrol'; return 0; }
            if (P.question && P.question.who === this) {
                P.question.left -= dt;
                if (P.question.left <= 0) answer(1);
                return 0;
            }
            if (this.state === 'chase' && !this.asked && los && d < 7.5 && !P.question && !P.hidden && !escape) {
                this.asked = true;
                P.question = { who: this, left: 5 };
                audio.hush(4);
                audio.play('amIPretty', { out: audio.at(this.p.x, this.p.z, 1.7), vol: 2.4 });
                const k = P.id ? ['8', '9', '0'] : ['1', '2', '3'];
                haunt(ui['question-text'], '"AM I PRETTY?"', 0.05);
                setKeys(ui['question-keys'], touchMode ? '' : `[${k[0]}] YES     [${k[1]}] NO     [${k[2]}] SO-SO`);
                ui.question.style.display = 'block';
                return 0;
            }
            if (this.state !== 'chase' && d > 15) this.asked = false;
            if (this.state === 'chase' && this.special <= 0) { audio.snip(this.p.x, this.p.z); this.special = rand(0.9, 1.6); }
        }
        return null;
    }
    retreat() { // after a catch it goes back into the dark
        const s = pick([...world.spots].sort((a, b) => dist2(b, pos) - dist2(a, pos)).slice(0, 8));
        this.p.set(s.x, 0, s.z);
        this.busy = false; this.state = 'patrol'; this.goal = null; this.steer = null; this.grace = 5; this.sawHide = false;
        this.body.group.rotation.set(0, 0, 0);
    }
    enter(state) {
        if (this.state === state) return;
        // Only so many may chase at once, or a full sector would be impossible
        const cap = def().endless ? Math.min(6, 2 + Math.floor(sector / 3)) + (bloodMoon > 0 ? 2 : 0) : escape && !def().pace ? 3 : def().pace?.chase || 2;
        if (hunters.filter(h => h.state === 'chase').length >= cap) return;
        this.state = state;
        if (this.sound <= 0 || this.kind !== 'listener') audio.scream(this.p.x, this.p.z, 0.8, this.kind);
        P.shake = Math.max(P.shake, 0.2);
    }
}

// ---------- Jumpscares that are only in your head ----------
// A ghost shows itself: the heart jumps. If it is pounding already, the player says so out loud, but seldom enough to stay funny
function fright(jump, wait) {
    const p = P;
    p.bpm = Math.min(188, p.bpm + jump);
    if (p.bpm < 118 || clock - p.shouted < 75) return;
    p.shouted = clock;
    after(wait, () => { if (p.state === 'up' && phase === 'play') audio.shout(); });
}
function vanish(hit) {
    if (!phantom) return;
    phantom.body.group.visible = false;
    phantom.mode = null;
    if (phantom.owner) phantom.owner.glow = null;
    P.glow = null;
    if (hit) { fx.glitch = 0.9; P.sanity = Math.max(1, P.sanity - 9); blackout = Math.max(blackout, 0.35); }
}
// Put a creature's face at a point in front of the camera
const tmp = new THREE.Vector3();
function faceCamera(body, distance, drop = 0.03) {
    const f = forward(), g = body.group, cp = Math.cos(P.pitch);
    g.visible = true;
    g.rotation.y = Math.atan2(-f.x, -f.z);
    g.updateMatrixWorld(true);
    body.bones.head.getWorldPosition(tmp);
    g.position.x += pos.x + f.x * distance * cp - tmp.x;
    g.position.z += pos.z + f.z * distance * cp - tmp.z;
    g.position.y += pos.y - 0.06 - drop + Math.sin(P.pitch) * distance - tmp.y;
    g.updateMatrixWorld(true);
    P.glow = { x: pos.x + f.x * 0.08, y: pos.y - 0.32, z: pos.z + f.z * 0.08, power: 1.6 };
}
function bigScare(kind) {
    if (!phantom || phantom.mode || grudge?.mode || P.hidden || escape || phase !== 'play' || P.state !== 'up' || P.question) return false;
    if (hunters.some(h => (dist2(h.p, pos) < 8) || h.state === 'chase')) return false;
    const body = phantom.body, g = body.group, f = forward();
    phantom.t = 0; phantom.owner = P;
    body.jaw = 0.1; body.reach = 0; body.twitch = [0, 0, 0];
    if (kind === 'face') {
        P.flashFail = 1.5; blackout = Math.max(blackout, 1.4);
        audio.click();
        audio.hush(1.6); // the silence is the warning
        audio.ear('earBreath', pick([-1, 1]), 0.5, 0.45);
        phantom.mode = 'face';
        return true;
    }
    if (kind === 'behind') {
        const x = pos.x - f.x * 1.7, z = pos.z - f.z * 1.7;
        if (!world.clear(pos.x, pos.z, x, z, 0.3)) return false;
        g.position.set(x, 0, z);
        g.rotation.y = Math.atan2(f.x, f.z);
        g.visible = true;
        const side = pick([-1, 1]);
        audio.hush(3);
        audio.ear('earBreath', side, 0.75, 0.3);
        audio.ear(pick(['behindYou', 'turnAround', 'iSeeYou']), side, 0.7, 1.8);
        phantom.mode = 'behind';
        return true;
    }
    // 'stand' and 'rush' need open floor in front of the player
    for (let i = 0; i < 24; i++) {
        const a = P.yaw + rand(-0.55, 0.55), d = kind === 'rush' ? rand(8, 17) : rand(9, 20), x = pos.x - Math.sin(a) * d, z = pos.z - Math.cos(a) * d;
        if (world.blocked(x, z, 0.5) || !world.clear(pos.x, pos.z, x, z, 0.35)) continue;
        g.position.set(x, 0, z);
        g.rotation.y = Math.atan2(pos.x - x, pos.z - z);
        g.visible = true;
        body.pose(0, 0);
        phantom.mode = kind;
        if (kind === 'rush') { audio.scream(x, z, 1.1, body.kind); P.bpm = Math.min(188, P.bpm + 25); }
        else { audio.hush(2.6); audio.play('violins', { vol: 0.42 }); }
        return true;
    }
    return false;
}
function updatePhantom(dt) {
    if (!phantom || !phantom.mode) return;
    const { body, mode } = phantom, g = body.group, p = g.position, d = dist2(p, pos);
    phantom.t += dt;
    if (mode === 'stand') {
        body.animate(dt, 0, { jaw: 0.3 });
        if (d < 7 || phantom.t > 0.9) { // a glimpse, then darkness
            blackout = Math.max(blackout, 0.5); audio.sting(); vanish(false); fright(42, 0.3); }
    } else if (mode === 'rush') {
        const step = 13 * dt;
        p.x += (pos.x - p.x) / d * step; p.z += (pos.z - p.z) / d * step;
        g.rotation.y = Math.atan2(pos.x - p.x, pos.z - p.z);
        body.animate(dt, step, { reach: 1, jaw: 1 });
        P.shake = Math.max(P.shake, 0.35);
        if (d < 1.7 || phantom.t > 2.5) { if (d < 3) slam(); else vanish(false); }
    } else if (mode === 'behind') {
        body.animate(dt, 0, { jaw: 0.2 });
        if (facing(p) > 0.55) slam();
        else if (phantom.t > 11 || d > 9) vanish(false);
    } else if (mode === 'face') {
        if (phantom.t > 1.5) slam();
    } else if (mode === 'slam') {
        body.animate(dt, 0, { reach: 1, jaw: 1.1 });
        faceCamera(body, 0.5 - Math.min(0.24, phantom.t * 0.7));
        P.shake = 1;
        if (phantom.t > 0.42) vanish(true);
    }
}
function slam() {
    phantom.owner = P;
    if (phantom.body.mask) phantom.body.mask.visible = false;
    phantom.mode = 'slam'; phantom.t = 0;
    phantom.body.jaw = 0.6; phantom.body.reach = 1;
    phantom.body.group.position.y = 0;
    phantom.body.pose(0, 0);
    audio.jumpscare(phantom.body.kind, false);
    fright(65, 0.6); // once it has gone again
}

function smallScare() {
    const f = forward(), behind = { x: pos.x - f.x * 5, z: pos.z - f.z * 5 }, side = pick([-1, 1]);
    const r = Math.random();
    if (r < 0.24) for (let i = 0; i < 5; i++) after(i * 0.33, () => audio.ctx && audio.step(def().step, 1.5 + i * 0.3, audio.at(pos.x - f.x * (6 - i), pos.z - f.z * (6 - i), 0.2)));
    else if (r < 0.34) { audio.hush(1.8); audio.ear('earBreath', side, 0.6, 0.2); }
    else if (r < 0.45) audio.whisper(pos.x - f.z * side * 1.2 - f.x, pos.z + f.x * side * 1.2 - f.z);
    else if (r < 0.6) audio.bang(behind.x + rand(-9, 9), behind.z + rand(-9, 9));
    else if (r < 0.8) world.fixtures.map(x => [dist2(x, pos), x]).filter(([d, x]) => d < 26 && !x.always).sort((a, b) => b[0] - a[0]) // lights die one by one, towards you
        .forEach(([, x], i) => after(i * 0.16, () => { x.out = 5; audio.play('lampPop', { out: audio.at(x.x, x.z, 3), vol: 1.1, rate: rand(0.9, 1.15) }); }));
    else if (r < 0.9 || P.sanity > 65) { const s = world.randomSpot(pos, 14, 40); audio.scream(s.x, s.z, 0.9, pick(cast)); }
    else showToast(pick(['BEHIND YOU', 'IT IS IN HERE', 'STOP WALKING', 'YOU NEVER LEFT']), 900, true);
}

// ---------- Ripples and dust ----------
const ringGeo = new THREE.RingGeometry(0.9, 1, 28);
const rings = Array.from({ length: 24 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xd8ffff, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.userData.t = 9;
    scene.add(m);
    return m;
});
function ripple(x, z, size, y) { // y: the surface of a puddle, when it is not the water of the level
    if (y === undefined && (!world.water || !world.water.visible)) return;
    const m = rings.reduce((a, b) => a.userData.t > b.userData.t ? a : b);
    m.userData.t = 0; m.userData.size = size; m.userData.dim = y === undefined ? 1 : 0.45;
    m.position.set(x, y ?? world.water.position.y + 0.015, z);
    m.visible = true;
}
const FOOT_TEX = canvasTexture(64, 128, g => {
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(33, 46, 21, 22, 0.1, 0, 7); g.fill(); g.beginPath(); g.ellipse(27, 80, 14, 32, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(28, 108, 16, 16, 0, 0, 7); g.fill();
    [[49, 13, 9], [35, 9, 6], [25, 11, 5.5], [16, 16, 5], [8, 24, 4.5]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) g.fillRect(rand(0, 64), rand(0, 128), rand(1, 3), rand(1, 3));
});
const prints = Array.from({ length: 48 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: FOOT_TEX, color: 0x3d0505, roughness: 0.25, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.visible = false; m.userData.t = 99; m.receiveShadow = true; scene.add(m);
    return m;
});
function footprint(x, z, turn, side, size) {
    const m = prints.reduce((a, b) => a.userData.t > b.userData.t ? a : b);
    m.userData.t = 0; m.visible = true;
    m.position.set(x + Math.cos(turn) * 0.13 * side, 0.012, z - Math.sin(turn) * 0.13 * side);
    m.rotation.y = turn + Math.PI; m.scale.set(side * size, 1, size); // the toes point the way it is going
}
const cans = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 14), MAT.rustMetal);
    m.rotation.z = Math.PI / 2; m.castShadow = true; m.visible = false; m.userData = { t: 99, v: new THREE.Vector3() }; scene.add(m);
    return m;
});
function dropCan(x, z) { // it falls beside whatever pushed it, and rolls
    const m = cans.reduce((a, b) => a.userData.t > b.userData.t ? a : b), a = rand(0, 7), s = rand(0.8, 1.9);
    m.visible = true; m.userData.t = 0; m.userData.v.set(Math.cos(a) * s, 0.6, Math.sin(a) * s);
    m.position.set(x, 1.5, z); m.rotation.set(0, -a, Math.PI / 2);
    m.rotation.order = 'YXZ'; m.rotation.y = -a + Math.PI / 2;
}
function updateSigns(dt) {
    for (const m of prints) {
        if (!m.visible) continue;
        const t = m.userData.t += dt;
        m.material.opacity = clamp((11 - t) / 4, 0, 1) * 0.9;
        if (t > 11) m.visible = false;
    }
    for (const m of cans) {
        const u = m.userData, v = u.v;
        if (!m.visible || (u.t += dt) > 7) continue;
        v.y -= 9.8 * dt;
        m.position.addScaledVector(v, dt);
        world.push(m.position, 0.07);
        if (m.position.y < 0.045) {
            m.position.y = 0.045;
            if (v.y < -0.7) { audio.play('can', { out: audio.at(m.position.x, m.position.z, 0.1), vol: clamp(-v.y * 0.35, 0.15, 1.5), rate: rand(0.9, 1.1) }); v.y *= -0.38; } else v.y = 0;
            v.x *= Math.exp(-dt * 0.55); v.z *= Math.exp(-dt * 0.55);
        }
        m.rotation.x += Math.hypot(v.x, v.z) * dt / 0.045;
    }
}
// Specks a pixel or two wide. The torch beam shows them, and outside it they are all but gone
const MOTES = 800, dustMat = new THREE.PointsMaterial({ color: 0xffefcf, size: 0.012, map: HALO_TEX, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
dustMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { torchFrom: dustLight.from, torchDir: dustLight.dir, torchPower: dustLight.power });
    s.vertexShader = 'attribute float mote; uniform vec3 torchFrom, torchDir; uniform float torchPower; varying float vLit;\n' + s.vertexShader.replace('gl_PointSize = size;', `gl_PointSize = size * mote;
        vec3 ray = mvPosition.xyz - torchFrom;
        float beam = smoothstep(0.84, 0.95, dot(normalize(ray), torchDir)) / (1.0 + 0.03 * dot(ray, ray));
        vLit = (0.12 + 4.0 * torchPower * beam) * smoothstep(0.3, 1.0, -mvPosition.z);`) // none right against the eye
        .replace('#include <logdepthbuf_vertex>', 'gl_PointSize = clamp(gl_PointSize, 2.0, max(2.0, scale * 0.0065));\n#include <logdepthbuf_vertex>'); // near ones stay specks too, or they look like snow
    s.fragmentShader = 'varying float vLit;\n' + s.fragmentShader.replace('#include <map_particle_fragment>', '#include <map_particle_fragment>\n diffuseColor.a = min(1.0, diffuseColor.a * vLit * 1.6);');
};
const dust = new THREE.Points(new THREE.BufferGeometry(), dustMat);
dust.geometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: MOTES * 3 }, (_, i) => i % 3 === 1 ? rand(0, 3) : rand(-6, 6)), 3));
dust.geometry.setAttribute('mote', new THREE.Float32BufferAttribute(Array.from({ length: MOTES }, () => 0.6 + 0.9 * Math.random() ** 2), 1));
dust.frustumCulled = false;
scene.add(dust);
function updateAir(dt) {
    if (!hushed) { updateSigns(dt); updateVermin(dt); updateSwarms(dt); updateRoof(dt); updateKitchen(dt); }
    for (const m of rings) {
        if (!m.visible) continue;
        const t = m.userData.t += dt, s = 0.2 + t * m.userData.size;
        m.scale.set(s, s, 1);
        m.material.opacity = Math.max(0, 0.5 - t * 0.4) * m.userData.dim;
        if (t > 1.25) m.visible = false;
    }
    const a = dust.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
        a.array[i * 3 + 1] += dt * (Math.sin(clock * 0.5 + i * 1.7) * 0.03 - 0.003); // hanging in the air, not falling
        a.array[i * 3] += dt * Math.sin(clock * 0.31 + i) * 0.09; a.array[i * 3 + 2] += dt * Math.cos(clock * 0.27 + i * 2.3) * 0.09;
        if (a.array[i * 3 + 1] < 0) a.array[i * 3 + 1] = 3;
        a.array[i * 3] = pos.x + (((a.array[i * 3] - pos.x + 6) % 12) + 12) % 12 - 6; // keep the cloud around the player
        a.array[i * 3 + 2] = pos.z + (((a.array[i * 3 + 2] - pos.z + 6) % 12) + 12) % 12 - 6;
    }
    a.needsUpdate = true;
}

// ---------- Levels: loading, objectives, escape ----------
function buildLevel(id, tries = 0) {
    dropQuiet();
    if (world) world.dispose();
    rings.forEach(r => { r.visible = false; r.userData.t = 9; });
    [...prints, ...cans].forEach(m => { m.visible = false; m.userData.t = 99; });
    levelId = id;
    const d = id === 'endless' ? SECTORS : id === 'title' ? TITLE : LEVELS[id];
    world = new World(d);
    const [w, h] = d.build(world);
    const start = world.begin ? { ...world.begin } : d.start ? { x: d.start[0], z: d.start[1] } : world.spots[world.spots.length - 1 - Math.floor(Math.sqrt(world.spots.length) / 2)];
    const outer = f => f.outer && farFrom(start, w * 0.45)(f);
    if (!d.endless) world.exit(d.final ? world.faces[0] : world.takeFace(outer));
    if (!d.final) {
        if (typeof id === 'number' && d.step !== 'water') layStrays(world, start, id === 0 ? 4 : 2);
        if (d.step !== 'water' && Math.random() < 0.5) layBoy(world, start);
        if (typeof id === 'number' && !quietDone && d.step !== 'water' && Math.random() < 0.45) layQuiet(world, start);
        for (let i = 0; i < 9; i++) { const f = world.takeFace(farFrom(start, 4)); if (f) world.locker(f); }
        const spots = shuffle(world.spots.filter(s => dist2(s, start) > 9)).sort((a, b) => Boolean(a.always) - Boolean(b.always)); // these are taken from the end
        if (d.goal) {
            const [type, n] = d.goal;
            for (let i = 0; i < n; i++) {
                if (world[type]) {
                    // Spread the wall switches out
                    const done = world.usables.filter(u => u.goal);
                    const f = [22, 14, 8, 0].reduce((got, gap) => got || world.takeFace(f => dist2(f, start) > 10 && done.every(u => dist2(u, f) > gap)), null);
                    world[type](f);
                } else { const s = spots.pop(); world.pickup(type, s.x, s.z); }
            }
        }
        for (let i = 0; i < 4; i++) { const s = spots.pop(); if (s) world.pickup('battery', s.x, s.z); }
        for (let i = 0; i < 3; i++) { const s = spots.pop(); if (s) world.pickup('water', s.x, s.z); }
        bag.key = false;
        for (let i = 0; i < (d.endless ? 3 : 1); i++) { const f = world.takeFace(farFrom(start, i ? 20 : 6)); if (f) world.vending(f); }
        const chest = world.takeFace(farFrom(start, 12));
        if (chest) world.lockedBox(chest);
        for (const loot of LOOT.map(l => l === 'empty' && gunHere(id) && !gunFound && (id !== 1 || Math.random() < 0.7) ? 'gun' : l)) { const f = world.takeFace(farFrom(start, 5)); if (f) world.drawers(f, loot); } // the key goes first, so it always has a drawer
        for (let i = 0; i < (d.mirrors || 0); i++) { const f = world.takeFace(farFrom(start, 5)); if (f) world.mirror(f); }
        [...d.scrawls, ...cast.filter(k => !d.kinds.includes(k)).map(k => GUESTS[k])].forEach((t, i) => { const f = world.takeFace(f => i ? true : dist2(f, start) < 14) || world.takeFace(); if (f) world.scrawl(f, t); });
        for (const lie of liesFor(cast.length ? cast : d.kinds)) { const f = world.takeFace(farFrom(start, 9)); if (f) world.scrawl(f, lie, ['12,6,8', '4,2,3', '24,10,12'], true); }
        if (gunHere(id)) for (const [t, evil] of [['GUNS ONLEY MAKE THEM ANGRY'], ['SHOOT IT IN THE HED', true]]) { const f = world.takeFace(farFrom(start, 6)); if (f) evil ? world.scrawl(f, t, ['12,6,8', '4,2,3'], true) : world.scrawl(f, t); }
        if (!d.endless) d.notes.forEach((t, i) => { const f = world.takeFace(f => i ? true : dist2(f, start) < 16) || world.takeFace(); if (f) world.note(f, t); });
    }
    if (id !== 'title' && !d.final) world.cobwebs();
    addFilth(world, w, h, start);
    if (d.step !== 'water') for (let i = 0; i < (id === 'title' ? 3 : 7); i++) makeRat(world);
    world.finish(w, h);
    world.start = start;
    if (!d.final && tries < 5) { // furniture is placed at random: if it has walled something in, shuffle again
        const f = world.field(start.x, start.z), stuck = u => { const c = world.nearestCell(u.x, u.z); return c < 0 || f[c] < 0; };
        if (world.usables.some(stuck) || world.pickups.some(stuck)) { buildLevel(id, tries + 1); return; }
    }
    goldenLight();
    const eye = pos.clone(); pos.set(start.x, EYE, start.z);
    world.rats.filter(r => !r.home).forEach(r => placeRat(r, id === 'title' ? 7 : 5, id === 'title' ? 14 : 18));
    pos.copy(eye);

    scene.background.set(d.fog); scene.fog.color.set(d.fog); scene.fog.density = d.density;
    ambientLight.color.set(d.ambient[0]); ambientLight.intensity = d.ambient[1];
    let yaw = 0;
    if (!d.start || world.begin) { // start by looking down the longest open line
        yaw = [0, 1, 2, 3].map(i => i * Math.PI / 2).map(a => { let n = 0; while (n < 30 && world.clear(start.x, start.z, start.x - Math.sin(a) * (n + 1), start.z - Math.cos(a) * (n + 1))) n++; return [n, a]; }).sort((a, b) => b[0] - a[0])[0][1];
    }
    count = 0; sector = 1; escape = null; blackout = 0; flood = 0; levelTime = 0; bloodMoon = 0;
    nextBlackout = rand(25, 35); nextBig = rand(...(d.pace?.scare || [20, 32])); nextSmall = rand(7, 12); lockerTrap = Math.random() < (d.pace?.trap ?? 0.6);
    hunters = []; phantom = null; grudge = null; guide = null;
    everyone.forEach((p, i) => {
        usePlayer(p);
        Object.assign(P, freshPlayer(), { yaw });
        pos.set(start.x + (team.length > 1 ? (i - 0.5) * 1.4 : 0), EYE, start.z);
        world.push(pos, RADIUS);
        Object.assign(fx, { glitch: 0, warp: 0, desat: 0, white: 0, red: 0 });
        camera.fov = BASE_FOV; camera.updateProjectionMatrix(); camera.rotation.set(0, yaw, 0);
        closeNote();
        for (const k of ['slats', 'escape', 'prompt', 'question']) ui[k].style.display = 'none';
        ui['danger-vignette'].style.opacity = 0; wipeClaws(); P.hint = null; ui['hud-hint'].classList.remove('on');
        updateHud();
    });
    usePlayer(team[0]);
}
function spawnHunter(kind, role) {
    const far = [...world.spots].sort((a, b) => dist2(b, pos) - dist2(a, pos)).slice(0, def().pace ? 6 : Math.max(6, world.spots.length * 0.35)), s = pick(far), h = new Hunter(kind, s.x, s.z, role);
    hunters.push(h);
    return h;
}

// The note before a floor: what to do there, on the tag they have ready for you. The first time it waits until you have read it
let noteRead = null; // while it waits: opens the floor
function levelNote(d) {
    const lines = d.card.split('\n');
    if (d.escape && !d.endless) lines.push(d.final ? `You have ${d.escape.time} seconds` : `Then run to the exit. You have ${d.escape.time} seconds`);
    const touch = t => t.replace('Hold C to crouch', 'Tap CROUCH to move').replace('Hold SHIFT', 'Tap RUN').replace('Press SPACE', 'Tap JUMP').replace('Hold E', 'Hold USE');
    $('card-text').replaceChildren(...lines.map((line, i) => { const e = document.createElement('div'); e.textContent = touchMode ? touch(line) : line; e.style.animationDelay = `${0.9 + i * 0.3}s`; return e; }));
    $('card-no').textContent = `Kept for body no. ${(parseInt(store.get('bodies', '0')) || 0) + 1}`;
    $('card-go').className = ''; noteRead = null;
}
function readOn() { if (noteRead && gameState === 'playing' && phase === 'card') { const go = noteRead; noteRead = null; go(); } }
addEventListener('pointerdown', e => { if (!e.button) readOn(); });

function beginLevel(id, between = false) {
    const name = packName(id);
    if (floorPack && floorPack.name !== name) leavePack();
    const load = name && !floorPack && id !== attemptedFloor;
    attemptedFloor = id;
    if (!between && !load) { floorCard(id); return; }
    audio.stopBed(); audio.hushCaught();
    queue = []; noteRead = null;
    rideLift(id);
    if (load) loadFloorPack(name);
}
function floorCard(id) {
    gunSafe = gun && { ...gun, told: { ...gun.told }, triple: null };
    audio.hushCaught();
    shade.visible = false;
    const d = id === 'endless' ? SECTORS : LEVELS[id];
    queue = [];
    levelScore = score;
    phase = 'card';
    everyone.forEach(p => { p.fx.fade = 1; p.fx.white = 0; });
    $('card').classList.remove('leaving');
    $('card').style.display = 'flex';
    $('card-level').textContent = id === 'endless' ? 'NO WAY OUT' : d.floor;
    haunt($('card-name'), d.name);
    $('card-big').textContent = id === 'endless' ? '∞' : d.sign;
    levelNote(d);
    hud(false);
    // Sculpting a creature takes about a second, so do it one at a time behind the card
    cast = castOf(d);
    const kinds = [...new Set(cast)], guest = d.final ? [] : ['grudge'];
    [...kinds, ...guest, ...(d.final ? [] : ['corpse', ...(d.step === 'water' ? [] : ['headless', ...(kinds.includes('stalker') ? [] : ['stalker'])])])].forEach((k, i) => after(0.1 + i * 0.05, () => creatureParts(k)));
    // Sounds are made beside the game, in this order: what this level cannot do without, then the music, then the rest
    const voices = [...kinds, ...guest].flatMap(k => ['scream_' + k, 'idle_' + k]);
    const must = [...(audio.pack ? ['bed'] : ['room_' + d.bed.room, 'wind']), 'step' + d.step[0].toUpperCase() + d.step.slice(1), 'heart', 'slamHit', 'stab', 'ringing', 'claw', 'crunch', ...voices];
    audio.prepare(must, 1);
    audio.prepare(['gunshot', 'gunLoad', 'casing', 'clang', 'childLaugh', 'childBang', 'youDropped', ...GUN_SAY.slice(1), ...(d.step === 'water' || d.final ? [] : ['pour', 'boyScream', 'whimper', 'meow', 'purr', 'snarl', 'bark', 'yowl']), 'blood', 'scream_grudge', 'flies', 'stepGoo', 'gnaw', ...(d.final ? ['thunder'] : []), 'locker', 'pickup', 'charge', 'riser', 'pant', 'gasp', 'earBreath', 'slamDoor', 'can', 'drum', 'tick', 'spiccato', 'brass', 'rising', 'cello', 'box', 'piano', 'pianoBack', 'choir', ...d.bed.far.map(q => q[0])], 2);
    audio.prepare(['scream_stalker', 'scream_mary', ...SOUND_NAMES.filter(n => !/^(scream|idle)_/.test(n))], 4);
    after(0.8, () => {
        buildLevel(id);
        if (d.final) kinds.forEach((k, i) => { const h = new Hunter(k, (i % 4 - 1.5) * 1.5, i < 4 ? 13 : 14.6, 'runner'); h.grace = 1.4 + i * 0.2; hunters.push(h); });
        else cast.forEach((k, i) => { spawnHunter(k).grace = ((d.pace || d).wake?.[i] ?? 7 + i * 4) * rand(0.95, 1.4); });
        const ghost = d.final ? 'stalker' : pick(kinds);
        phantom = { body: new Creature(ghost), mode: null, t: 0, owner: null };
        phantom.body.group.visible = false;
        world.add(phantom.body.group);
        if (guest.length) grudge = makeGrudge();
        audio.setBed(d.bed);
        for (const d of world.strays || []) if (d.bad) { d.g.visible = d.bad.g.visible = true; draw(clock); d.bad.g.visible = false; }
        draw(clock); // compile every shader now, while the screen is black
    });
    const latest = performance.now() + 15000; // a slow phone gets a longer look at the card, but not for ever
    const open = () => {
        if (audio.ctx && !audio.ready(must) && performance.now() < latest) { after(0.1, open); return; }
        const go = () => { $('card').classList.add('leaving'); audio.play('paper', { vol: 0.35 }); after(0.5, enter); };
        if (falls[id]) { go(); return; } // you have read it before you died
        setKeys($('card-go'), touchMode ? 'TAP TO GO IN' : '[E] or click to go in'); $('card-go').className = 'on'; noteRead = go;
    };
    after(falls[id] ? 4.4 : 3, open);
    const enter = () => {
        $('card').style.display = 'none';
        phase = 'play';
        if (id !== 'endless') fetchAhead(id + 1);
        hud(true);
        audio.surge();
        if (d.final) startEscape();
    };
}

function gainObjective() {
    count++;
    addScore(50);
    audio.pickup(true);
    const d = def();
    if (d.endless) {
        if (count > bestFuses) { bestFuses = count; store.set('best_fuses', count); }
        if (count >= sector * 5) nextSector();
        else showToast(`${sector * 5 - count} FUSES LEFT IN SECTOR ${sector}`);
        return;
    }
    const left = d.goal[1] - count;
    if (left > 0) {
        showToast(d.menu ? `${left} LEFT. ${d.menu[count - 1]}` : `${left} LEFT`, d.menu ? 2600 : 1900);
        if (Math.random() < (d.pace?.found ?? 0.65) && levelTime > (d.pace?.scare[0] || 0)) after(rand(0.9, 2.6), () => { if (bigScare(pick(['behind', 'face', 'rush']))) nextBig = rand(...(d.pace?.again || [26, 40])); });
    } else {
        showToast('...');
        after(1.3, startEscape);
    }
}

const MAX_MONSTERS = 14; // more than this and most computers cannot keep up
function nextSector() {
    if (sector >= 999) { finishSectors(); return; }
    sector++;
    if (sector > bestSector) { bestSector = sector; store.set('best_sector', sector); }
    audio.surge();
    team.forEach(p => { p.fx.glitch = 0.7; if (p.state === 'down') revive(p); });
    blackout = 1.6;
    addScore(200);
    bag.key = false; // everything is locked and filled again
    const loot = shuffle([...LOOT]);
    for (const u of world.usables) { if (u.drawer) { u.open = false; u.front.position.z = 0.29; u.loot = loot.pop(); } if (u.box) { u.open = false; u.lid.rotation.x = 0; } }
    for (let i = 0; i < 5 && hunters.length < MAX_MONSTERS; i++) spawnHunter(cast[hunters.length % 4]).grace = 5 + i * 2;
    hunters.forEach(h => h.body.setSize(1 + 0.85 * (1 - Math.exp(-(sector - 1) / 16))));
    if (sector % 3 === 0) after(2.5, () => { bloodMoon = 40; showToast('BLOOD MOON — THEY ARE ALL AWAKE', 4000, true); hunters.slice(0, 4).forEach((h, i) => after(i * 0.35, () => audio.scream(h.p.x, h.p.z, 1.4, h.kind))); });
    showToast(`SECTOR ${sector} — ${hunters.length} MONSTERS, BIGGER AND FASTER`, 3600);
}
function finishSectors() {
    endScreen('SECTOR 999', 'There is no sector 1000. The moon goes out.', [['Fuses', count], ['Time', fmt(levelTime)]], '#e2fbe9', 'GO AGAIN', 'endless');
}

// Kuchisake-onna's question: 0 = yes, 1 = no, 2 = so-so
function answer(choice) {
    const who = P.question.who;
    P.question = null;
    ui.question.style.display = 'none';
    if (choice === 2) { who.thinking = 12; showToast('"...SO-SO?" SHE HAS TO THINK ABOUT THAT. GO.', 2600); return; }
    if (who.body.mask) who.body.mask.visible = false; // off comes the mask
    P.shake = 0.7;
    if (choice === 0) audio.play('evenLikeThis', { out: audio.at(who.p.x, who.p.z, 1.7), vol: 2.4 }); else audio.scream(who.p.x, who.p.z, 1.2, 'kuchisake');
    if (choice === 0) { who.thinking = 2.2; showToast('"EVEN LIKE THIS?"', 2200, true); } else showToast('WRONG ANSWER', 1500, true);
}

// ---------- Helping a fallen partner ----------
function goDown(p) {
    if (grudge?.mode === 'kill') hideGrudge();
    p.state = 'down';
    p.glow = null;
    p.fx.fade = 0.72; p.fx.red = 0.6; p.fx.glitch = 0;
    p.cam.position.y = 0.45;
    p.cam.rotation.set(0.1, p.yaw, 1.2);
    haunt(p.ui['question-text'], 'YOU ARE DOWN');
    setKeys(p.ui['question-keys'], 'Your partner can help you up');
    p.ui.question.style.display = 'block';
    p.help = { x: p.cam.position.x, z: p.cam.position.z, hold: 3, noise: 6, text: () => p.state === 'down' ? 'HELP THEM UP' : null, use: () => revive(p) };
    world.usables.push(p.help);
}
function revive(p) {
    world.usables = world.usables.filter(u => u !== p.help);
    p.state = 'up'; p.death = null; p.stamina = 60; p.sanity = Math.max(p.sanity, 40); p.pitch = 0;
    p.fx.fade = 0; p.fx.red = 0;
    p.cam.fov = BASE_FOV;
    p.ui.question.style.display = 'none';
    p.ui.hud.style.display = 'flex';
    hunters.forEach(h => { if (dist2(h.p, p.cam.position) < 12) h.retreat(); });
}

function startEscape() {
    if (phase !== 'play') return;
    const d = def(), e = d.escape;
    vanish(false);
    team.forEach(p => { usePlayer(p); leaveLocker(); closeNote(); if (P.question) { P.question = null; ui.question.style.display = 'none'; } });
    escape = { left: e.time, total: e.time };
    const head = ease().start; hunters.forEach(h => { h.grace = clamp(h.grace, head - 2, head); }); // whatever was still asleep is awake now
    world.door.unlock();
    guide = world.field(world.door.x, world.door.z);
    if (audio.ctx) audio.fade(audio.sirenGain, e.dark ? 0.06 : 0.14);
    audio.surge(); audio.sting();
    if (e.dark) audio.play('powerDown', { vol: 0.9 });
    team.forEach(p => { p.shake = 0.7; p.fx.glitch = 0.7; p.ui.escape.style.display = 'block'; });
    showToast(e.text, 4000);
    for (let i = 0; i < (e.extra || 0); i++) { const h = spawnHunter(d.kinds[0]); h.grace = 2; }
    if (e.flood) world.water.visible = true;
    if (e.blood) { world.water.material.color.set(0x4a0505); world.water.material.opacity = 0.85; }
}

function leaveLevel() {
    phase = 'leaving';
    audio.quiet();
    audio.play('riser', { vol: 0.6 }); audio.play('slamHit', { vol: 0.8, delay: 1.5, rate: 0.7 });
    hud(false);
    team.forEach(p => { p.ui.escape.style.display = 'none'; p.ui.question.style.display = 'none'; if (p.state === 'down') p.state = 'up'; });
    const next = levelId + 1, final = def().final;
    falls[levelId] = 0;
    if (!final && next > unlocked) { unlocked = next; store.set('unlocked', next); }
    after(1.6, () => final ? finishGame() : beginLevel(next, true));
}
function finishGame() {
    if (runFromStart && (!bestRun || runTime < bestRun)) { bestRun = Math.floor(runTime); store.set('best_run', bestRun); }
    endScreen('YOU GOT OUT', 'The door opens. Stale air. Concrete. A roof too low to stand easily under, and a locked door at the far end.\nThere are five fuses in the dark.\n\nYou have been here before.',
        [['Run time', runFromStart ? fmt(runTime) : '—'], ['Best full run', bestRun ? fmt(bestRun) : '—'], ['Strays saved', savedPets]], '#e2fbe9', 'GO AGAIN', 0);
}

// ---------- Death ----------
function die(body, reason) {
    if (phase !== 'play' || P.state !== 'up') return;
    P.state = 'dying';
    fx.fade = 0;
    if (phantom && phantom.owner === P) vanish(false);
    closeNote();
    P.hidden = null; P.question = null;
    ui.question.style.display = 'none';
    if (body.mask) body.mask.visible = false;
    hunters.forEach(h => { if (h.body === body) h.busy = true; else if (!standing().length) h.body.group.visible = false; });
    ui['slats'].style.display = 'none'; ui['escape'].style.display = 'none'; ui['prompt'].style.display = 'none'; ui.hud.style.display = 'none';
    const g = body.group.position, from = clamp(dist2(g, pos), 0.6, 2);
    P.death = { body, reason, t: 0, from, look: P.yaw, yaw: Math.atan2(-(g.x - pos.x), -(g.z - pos.z)), hits: 0 };
    body.jaw = 0.3; body.reach = 1; body.twitch = [0, 0, 0];
    audio.quiet();
    audio.jumpscare(body.kind);
    P.death.last = !bag.bars && !standing().length; // nobody and nothing left to bring you back
    if (P.death.last) audio.caught();
    if (def().endless) {
        const t = Math.floor(levelTime);
        if (t > bestTime) { bestTime = t; store.set('best_time', t); }
    }
}
// What the last screen says. Some are only for the one that got you
const EPITAPHS = ['GRAVE MISTAKE', 'YOU GOT GHOSTED', 'WATT A WAY TO GO', 'REST IN PIECES', 'LIGHTS OUT', 'DEAD BATTERY', 'TOMB IT MAY CONCERN', 'OVER YOUR DEAD BODY', 'SCREAM ON, SCREAM OFF', 'BOO HOO', 'YOU DIED. RE-VOLT?', 'DYING TO MEET YOU'];
const OWN_EPITAPHS = {
    grudge: ['SHE HELD A GRUDGE', 'PEEK-A-BOO, YOU LOSE', 'BENT OUT OF SHAPE'], silbon: ['HE BLEW IT. YOU TOO', 'BAGGED AND TAGGED'], kuchisake: ['PRETTY DEAD', 'CUT SHORT'],
    mary: ['BLOODY HELL, MARY', 'BAD REFLECTION ON YOU'], smiling: ['DIED LAUGHING', 'GRIN AND BURY IT'], drowned: ['IN TOO DEEP', 'DEAD IN THE WATER'],
    still: ['STILL DEAD', 'DEAD STILL'], listener: ['DEAD QUIET', 'NOW HEAR DIES'], stalker: ['DEAD END', 'STALK ABOUT BAD LUCK']
};
let lastEpitaph = '';
function epitaph(kind) {
    const own = OWN_EPITAPHS[kind];
    return lastEpitaph = pick((own && Math.random() < 0.6 ? own : EPITAPHS).filter(t => t !== lastEpitaph));
}
// It grabs you, screams in your face, then bites
function updateDeath(dt) {
    const s = P.death, b = s.body;
    s.t += dt;
    const turn = s.yaw - P.yaw;
    P.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 22);
    P.pitch += (0.02 - P.pitch) * Math.min(1, dt * 18);
    b.animate(dt, 0, { reach: 1, jaw: s.t > 0.95 ? 1.5 : 1.05 });
    const near = s.t < 0.95 ? 0.44 + (s.from - 0.44) * Math.pow(1 - Math.min(1, s.t / 0.2), 2) : 0.44 - Math.min(1, (s.t - 0.95) / 0.16) * 0.27;
    faceCamera(b, near);
    P.glow.power = calm ? 1.5 : 1 + Math.random() * 1.3;
    flashlight.intensity = 0.25;
    P.shake = 1.2;
    fx.red = s.t > 0.95 ? 0.7 : 0.15;
    fx.glitch = 0.16;
    camera.fov += ((s.t > 0.95 ? 50 : 62) - camera.fov) * Math.min(1, dt * 14);
    if (!s.hits && s.t > 0.95) { s.hits = 1; const vol = s.last && audio.voice ? 0.4 : 1; audio.play('scream_' + b.kind, { vol: 1.3 * vol, rate: 0.8, wet: 0.2 }); audio.play('slamHit', { vol: 0.9 * vol }); }
    if (s.t > 1.22 && s.hits === 1) {
        s.hits = 2;
        fx.fade = 1; P.glow = null;
        const me = P;
        if (bag.bars) { // one more chance
            bag.bars--; saveBag();
            audio.play('crunch', { vol: 1.2, wet: 0.15 });
            after(1.6, () => secondChance(me));
            return;
        }
        if (standing().length) after(1.1, () => { hunters.forEach(h => { if (h.body === b) h.retreat(); }); goDown(me); });
        else audio.stopBed();
        audio.play('crunch', { vol: 1.2, wet: 0.15 });
        if (standing().length) return;
        const rows = def().endless ? [['Sector', `${sector} / 999`], ['Best sector', bestSector], ['Fuses', count], ['Best fuses', bestFuses], ['Time', fmt(levelTime)], ['Best time', fmt(bestTime)]]
            : [['Floor', def().floor], [def().final ? 'Distance' : def().goalName, def().final ? `${Math.round(clamp(-pos.z, 0, RUN_LENGTH))} m` : `${count} / ${def().goal[1]}`]];
        falls[levelId] = (falls[levelId] || 0) + 1;
        after(1.3, () => endScreen(epitaph(b.kind), s.reason, rows, '#ef4444', 'TRY AGAIN', levelId));
    }
}
let retryLevel = 0;
function endScreen(title, text, rows, color, button, next) {
    gameState = 'over';
    phase = 'card';
    team.forEach(p => { p.fx.fade = 1; p.ui.question.style.display = 'none'; });
    audio.quiet(); audio.stopBed();
    releaseKeys();
    document.exitPointerLock?.();
    hud(false);
    retryLevel = next;
    if (button === 'TRY AGAIN') audio.ending();
    haunt($('go-title'), title, 0.09); $('go-title').style.color = color;
    $('go-text').textContent = text;
    rows = [...rows, ['Score', score], ['Best score', bestScore]];
    // The numbers are typed on the tag that hangs from your toe. If you got out, it is your release paper
    const dead = button === 'TRY AGAIN', bodies = (parseInt(store.get('bodies', '0')) || 0) + (dead ? 1 : 0), now = new Date(), part = (cls, text = '') => { const e = document.createElement('div'); e.className = cls; e.textContent = text; return e; };
    if (dead) store.set('bodies', bodies);
    const head = part('tag-head'), fields = part('tag-fields'), field = (label, value, cls = '') => { const f = part('tag-field ' + cls); f.append(part('label', label), part('val', value)); fields.append(f); };
    head.append(part('tag-name', dead ? 'County morgue' : 'Release form'), part('tag-no', dead ? `Body no. ${bodies}` : 'Subject: alive'));
    if (dead) field('Cause of death', text, 'wide');
    if (dead) field('Time of death', now.toTimeString().slice(0, 5));
    rows.forEach(([l, v]) => field(l, v, l === 'Best score' && score > 0 && score >= bestScore ? 'record' : ''));
    fields.classList.toggle('many', rows.length > 5);
    $('go-text').hidden = dead;
    $('go-tag').replaceChildren(head, fields, part('tag-stamp', dead ? 'Deceased' : 'Released'));
    setTimeout(() => { if (gameState === 'over') audio.play('drum', { vol: 0.8, rate: 1.5 }); }, 1500); // the stamp comes down
    $('retry-btn').lastChild.data = button; // the last thing in it is its word
    $('gameover-screen').classList.remove('hidden');
}

// ---------- Lockers and notes ----------
function hideIn(spot) {
    if (escape) return;
    if (lockerTrap && phantom && !phantom.mode && !hunters.some(h => h.state === 'chase')) { // already occupied
        lockerTrap = false;
        audio.bang(spot.x, spot.z);
        slam();
        makeNoise(pos.x, pos.z, 16);
        return;
    }
    hunters.forEach(h => { h.sawHide = h.state === 'chase' && dist2(h.p, pos) < 11 && sees(h.p, pos); });
    P.hidden = spot;
    P.yaw = spot.yaw; P.pitch = 0;
    pos.x = spot.x; pos.z = spot.z;
    audio.play('locker', { vol: 0.6 });
    ui['slats'].style.display = 'block';
    showToast(`HIDDEN — ${useKey()} TO LEAVE`, 1500);
}
function leaveLocker() {
    if (!P.hidden) return;
    P.hidden = null;
    hunters.forEach(h => { h.sawHide = false; });
    world.push(pos, RADIUS);
    audio.play('locker', { vol: 0.5, rate: 1.1 });
    ui['slats'].style.display = 'none';
}
function readNote(text) {
    P.noteOpen = true;
    ui['note-text'].textContent = text;
    setKeys(ui.note.querySelector('small'), `${useKey()} put it down`);
    ui['note'].style.display = 'block';
    audio.play('paper', { vol: 0.35 });
}
function closeNote() { P.noteOpen = false; ui['note'].style.display = 'none'; }

// ---------- HUD ----------
function hud(on) { document.body.classList.toggle('playing', on); if (!on) resetTouch(); everyone.forEach(p => { p.ui.hud.style.display = on && p.state !== 'down' ? 'flex' : 'none'; p.ui.crosshair.style.display = on ? 'block' : 'none'; }); }
function nearestGoal() {
    let best = null, bestD = Infinity;
    const list = [...world.pickups.filter(p => p.goal), ...world.usables.filter(u => u.goal && !u.done)];
    for (const p of list) { const d = dist2(p, pos); if (d < bestD) { bestD = d; best = p; } }
    return best ? bestD : world.door ? dist2(world.door, pos) : Infinity;
}
function updateHud() {
    const d = def();
    const got = d.endless ? count - (sector - 1) * 5 : count, goal = d.endless ? 5 : d.final ? 0 : d.goal[1];
    ui['hud-level'].textContent = d.endless ? `SECTOR ${sector} / 999` : `${d.floor} · ${d.name}`;
    ui['hud-obj'].textContent = d.final ? 'RUN' : escape && !d.endless ? 'REACH THE EXIT' : `${d.endless ? 'FUSES' : d.goalName} ${got} / ${goal}`;
    const pips = ui['hud-pips'];
    if (pips.childElementCount !== goal) pips.replaceChildren(...Array.from({ length: goal }, () => document.createElement('i')));
    [...pips.children].forEach((p, i) => p.classList.toggle('on', i < got));
    ui['bag-coins'].textContent = bag.coins; ui['bag-bars'].textContent = bag.bars;
    ui['bag-bars-box'].hidden = !bag.bars; ui['bag-key'].hidden = !bag.key;
    ui['hud-score'].textContent = score ? `${score} PTS` : '';
    ui['hud-extra'].textContent = d.endless ? bloodMoon > 0 ? `BLOOD MOON ${Math.ceil(bloodMoon)}s` : `${hunters.length} MONSTERS` : world.toSave ? `STRAYS ${world.saved}/${world.toSave}` : '';
    if (gun && gun.who === P.id) ui['hud-extra'].textContent += `${ui['hud-extra'].textContent ? ' · ' : ''}${gun.left ? `${gun.left} BULLET${gun.left > 1 ? 'S' : ''}` : 'EMPTY GUN'}`;
    ui['timer-hud'].textContent = fmt(d.endless ? levelTime : runTime);
    const order = ['UNSEEN', 'SEARCHING', 'KEEP LOOKING', 'IT IS MOVING', 'IT IS LOOKING AT YOU', 'HUNTED'];
    const threat = P.hidden && !hunters.some(h => h.sawHide) ? 'HIDDEN' : order[Math.max(0, ...hunters.map(h => order.indexOf(h.threat)))];
    const level = Math.max(0, order.indexOf(threat));
    ui['hud-threat-text'].textContent = threat;
    ui['hud-threat'].style.setProperty('--open', [0.06, 0.4, 0.6, 0.85, 1.1, 1.1][level]);
    ui['hud-threat'].className = 'hud-threat' + (level > 2 ? ' seen' : level ? ' near' : '');
    const bars = clamp(Math.ceil(5 - nearestGoal() / 9), 0, 5);
    ui['hud-signal'].querySelectorAll('i').forEach((b, i) => b.classList.toggle('on', i < bars));
    const meter = (name, full, low) => { ui[name + '-box'].classList.toggle('full', full); ui[name + '-box'].classList.toggle('low', low); };
    meter('stamina', P.stamina > 99 && !P.cold && !d.final, P.tired);
    ui['stamina-fill'].style.width = `${P.stamina}%`;
    ui['stamina-state'].textContent = d.final ? 'ADRENALINE' : P.cold > 0 ? `COLD DRINK ${Math.ceil(P.cold)}s` : P.tired ? 'EXHAUSTED' : '';
    meter('sanity', P.sanity > 99, P.sanity < 30);
    ui['sanity-fill'].style.width = `${P.sanity}%`;
    ui['sanity-state'].textContent = P.sanity <= 0 ? 'IT HEARS YOU' : `${Math.ceil(P.sanity)}%`;
    meter('battery', false, P.battery < 20);
    for (let i = 0; i < 3; i++) ui['cell' + i].style.width = `${clamp(P.battery * 3 - i * 100, 0, 100)}%`; // three cells, emptied one after another
    ui['battery-pct'].textContent = P.battery <= 0 ? 'EMPTY' : P.light ? '' : 'OFF';
    if (!escape) return;
    ui['escape-label'].textContent = d.final ? 'DO NOT LOOK BACK' : 'ESCAPE';
    ui['escape-time'].textContent = Math.max(0, escape.left).toFixed(1);
    const cell = world.nearestCell(pos.x, pos.z), to = world.follow(guide, pos.x, pos.z, 7);
    ui['escape-dist'].textContent = `EXIT ${Math.max(0, guide[cell] ?? 0)} m`;
    if (to) {
        const f = forward(), dx = to.x - pos.x, dz = to.z - pos.z;
        ui['escape-arrow'].style.transform = `rotate(${Math.atan2(-dx * f.z + dz * f.x, dx * f.x + dz * f.z)}rad)`;
    }
}

// ---------- Lights ----------
const lampColor = new THREE.Color(), RED = new THREE.Color(0xff2010);
function updateLamps(dt) {
    const e = escape && def().escape;
    world.fixtures.forEach((f, i) => {
        f.out -= dt;
        let v = f.mode === 'dead' ? 0 : 1;
        if (f.mode === 'flicker') v = calm ? 0.7 + 0.3 * Math.sin(clock * 1.5 + f.seed) : noise3(clock * 7, f.seed, 0) > 0.42 ? 1 : 0.12;
        // lamps falter as something walks underneath. Watch the lights and you can follow it
        if (v && hunters.some(h => h.grace <= 0 && !h.busy && Math.hypot(h.p.x - f.x, h.p.z - f.z) < 6)) v = calm ? 0.35 : noise3(clock * 13, f.seed, 3) > 0.52 ? 0.9 : 0.06;
        if (f.out > 0 || (blackout > 0 && !f.always)) v = 0;
        lampColor.copy(f.color);
        if (e && !f.always) {
            if (e.dark) v = 0;
            else { v = Math.max(v, 0.3) * (calm ? 0.8 : 0.55 + 0.45 * Math.sin(clock * 5 + f.x * 0.2)); lampColor.lerp(RED, 0.85); }
        }
        if (bloodMoon > 0) lampColor.lerp(RED, 0.85);
        f.level += (v - f.level) * Math.min(1, dt * 25);
        lampColor.multiplyScalar(0.05 + f.level * 0.95);
        world.panels.setColorAt(i, lampColor);
    });
    world.panels.instanceColor.needsUpdate = true;
}
// Give the few real lights to the lamps nearest this player
function aimLamps() {
    const e = escape && def().escape;
    const litLamps = world.fixtures.map(f => [Math.hypot(f.x - pos.x, f.z - pos.z), f]).filter(q => q[1].mode !== 'dead').sort((a, b) => a[0] - b[0]);
    const cut = litLamps[lamps.length] ? litLamps[lamps.length][0] : Infinity;
    lamps.forEach((l, i) => {
        const q = litLamps[i];
        if (!q) { l.intensity = 0; return; }
        const f = q[1];
        l.position.set(f.x, f.y - 0.25, f.z);
        l.color.copy(f.color);
        if ((e || bloodMoon > 0) && !f.always) l.color.lerp(RED, 0.85);
        l.distance = f.range;
        l.intensity = f.power * f.level * clamp((cut - q[0]) / 3, 0, 1); // fade before handing over to the next lamp
    });
}

// ---------- One step of the game ----------
function updatePlayer(dt) {
    const d = def();
    const two = team.length > 1, on = (...codes) => codes.some(c => keys[c]) ? 1 : 0;
    let fwd, str, run, crouching;
    if (P.id) { // player 2 steers with the arrow keys
        fwd = on('ArrowUp') - on('ArrowDown'); str = 0;
        run = on('ShiftRight'); crouching = on('Slash') > 0;
        const turn = on('ArrowLeft') - on('ArrowRight');
        P.turn = (P.turn || 0) + (turn * 2.5 - (P.turn || 0)) * Math.min(1, dt * 12);
        P.yaw += P.turn * dt;
        if (P.hidden) keepInLocker();
    } else {
        fwd = on('KeyW', ...(two ? [] : ['ArrowUp'])) - on('KeyS', ...(two ? [] : ['ArrowDown']));
        str = on('KeyD', ...(two ? [] : ['ArrowRight'])) - on('KeyA', ...(two ? [] : ['ArrowLeft']));
        if (stick.x || stick.y) { fwd = -stick.y; str = stick.x; }
        run = on('ShiftLeft', ...(two ? [] : ['ShiftRight'])); crouching = on('KeyC') > 0;
    }
    if (d.final) crouching = false;
    if (P.air > 0 || P.fall > 0) { // jumping
        P.air += P.fall * dt; P.fall -= 13.5 * dt;
        const top = (d.roof || 9) - EYE - 0.3; // mind your head
        if (P.air > top) { P.air = top; P.fall = Math.min(P.fall, 0); }
        if (P.air <= 0) { P.air = 0; P.fall = 0; audio.step(d.step, 0.9); makeNoise(pos.x, pos.z, 13); ripple(pos.x, pos.z, 1.8); }
    }
    P.crouch += ((crouching && !P.hidden ? 1 : 0) - P.crouch) * Math.min(1, dt * 9);
    P.moving = !P.hidden && (fwd !== 0 || str !== 0);
    P.running = P.moving && !crouching && !P.tired && Boolean(run);
    P.noise = !P.moving ? 0 : crouching ? 0 : P.running ? 25 : d.step === 'metal' ? 10 : 8;
    if (P.moving) {
        const wade = (d.step === 'water' ? 0.92 : 1) * (1 - 0.32 * clamp(flood, 0, 1));
        const step = (P.running ? RUN : crouching ? CREEP : WALK) * wade * dt / Math.hypot(fwd, str);
        pos.x += (str * Math.cos(P.yaw) - fwd * Math.sin(P.yaw)) * step;
        pos.z += (-str * Math.sin(P.yaw) - fwd * Math.cos(P.yaw)) * step;
        world.push(pos, RADIUS, P.air);
        const last = Math.floor(P.bob / Math.PI);
        P.bob += dt * (P.running ? 12 : crouching ? 5 : 8);
        if (Math.floor(P.bob / Math.PI) !== last && !P.air) {
            const wet = inPuddle();
            audio.step(flood > 0.1 ? 'water' : wet || d.step, P.running ? 0.85 : crouching ? 0.12 : 0.38);
            ripple(pos.x, pos.z, wet ? 0.6 : 1, wet ? 0.02 : undefined);
        }
    }
    P.cold = Math.max(0, P.cold - dt);
    if (d.final || P.cold > 0) P.stamina = 100;
    else if (P.running) { P.stamina = Math.max(0, P.stamina - 14 * dt); if (!P.stamina) { P.tired = true; audio.play('gasp', { vol: 0.4 }); } }
    else { P.stamina = Math.min(100, P.stamina + (P.moving ? 9 : 16) * dt); if (P.stamina >= 35) P.tired = false; }

    if (P.light && !d.final) {
        P.battery = Math.max(0, P.battery - 0.6 * dt);
        if (!P.battery) { P.light = false; audio.click(); showToast('FLASHLIGHT DEAD — FIND A BATTERY', 2600); }
    }
    if (P.air === 0) world.push(pos, RADIUS);
    aimLamps();
    // Sanity: the dark and the things in it wear you down, light brings you back
    const lit = lamps.reduce((s, l) => s + (Math.hypot(l.position.x - pos.x, l.position.z - pos.z) < l.distance * 0.6 ? l.intensity : 0), 0);
    let drain = lit > 0.4 ? -0.5 : P.light ? 0.28 : 1.1;
    for (const h of hunters) if (h.grace <= 0 && dist2(h.p, pos) < 8 && sees(h.p, pos)) drain += 1.6; // you cannot see it, but some part of you knows
    if (!d.final) P.sanity = clamp(P.sanity - drain * dt, 0, 100);
}

function updateUse(dt) {
    let best = null, bestD = 1.75;
    if (!P.hidden && !P.noteOpen) for (const u of world.usables) {
        const d = dist2(u, pos);
        if (d < bestD && (d < 0.5 || facing(u) > 0.5) && u.text()) { best = u; bestD = d; }
    }
    if (best !== P.holdTarget) { P.holdTarget = best; P.holdTime = 0; }
    ui['prompt'].style.display = best ? 'block' : 'none';
    if (!best) return;
    setKeys(ui['prompt-text'], best.shop ? best.text() : `${useKey(best.hold ? 'HOLD ' : '')} ` + best.text());
    ui['hold-track'].style.display = best.hold ? 'block' : 'none';
    if (!best.hold) return;
    if (keys[P.id ? 'Enter' : 'KeyE']) {
        if (Math.floor(P.holdTime * 3) !== Math.floor((P.holdTime + dt) * 3)) { makeNoise(best.x, best.z, best.noise); if (best.turning) { if (P.holdTime < 0.05) P.holdSound = audio.play('valve', { vol: 0.6 }); } else if (!best.soft) audio.play('bones', { vol: 0.3, rate: 0.6 }); }
        P.holdTime += dt;
        if (best.turning) best.turning(dt);
        if (P.holdTime >= best.hold) { P.holdTime = 0; best.use(); }
    } else P.holdTime = Math.max(0, P.holdTime - dt * 2);
    if (P.holdSound && !keys[P.id ? 'Enter' : 'KeyE']) { audio.fade(P.holdSound.g, 0, 0.05); P.holdSound = null; }
    ui['hold-fill'].style.width = `${clamp(P.holdTime / best.hold, 0, 1) * 100}%`;
}
function pressUse() {
    if (P.noteOpen) { closeNote(); return; }
    if (P.hidden) { leaveLocker(); return; }
    if (P.holdTarget && !P.holdTarget.hold && P.holdTarget.text()) P.holdTarget.use();
}

function updatePickups(dt) {
    for (const item of [...world.pickups]) {
        const m = item.mesh;
        m.rotation.y += dt * 1.6 / team.length;
        m.position.y = 1 + Math.sin(clock * 2.4 + item.x) * 0.08;
        if (dist2(item, pos) > 1.3) continue;
        if (item.type === 'battery') { if (P.battery > 97) continue; if (!P.battery) P.light = true; P.battery = Math.min(100, P.battery + 33.4); audio.pickup(false); showToast('BATTERY +1 CELL'); }
        if (item.type === 'water') { if (P.sanity > 97) continue; P.sanity = Math.min(100, P.sanity + 40); audio.play('swallow', { vol: 0.6 }); showToast('ALMOND WATER — SANITY +40%'); }
        if (def().endless) { // endless items come back somewhere else
            const free = world.spots.filter(s => dist2(s, pos) > 12 && !world.pickups.some(p => dist2(p, s) < 1)), s = pick(free.length ? free : world.spots);
            Object.assign(item, s);
            m.position.set(s.x, 1, s.z);
        } else { world.group.remove(m); world.pickups.splice(world.pickups.indexOf(item), 1); }
        if (item.goal) gainObjective();
    }
}

function updateDirector(dt) {
    const d = def();
    if (escape) {
        escape.left -= dt;
        const gone = 1 - escape.left / escape.total;
        if (d.escape.flood) {
            flood = clamp(gone * 1.35, 0, 1);
            world.water.position.y = -0.1 + gone * 1.72;
        }
        if (Math.random() < dt * 0.5) { P.shake = Math.max(P.shake, 0.4); audio.bang(pos.x + rand(-12, 12), pos.z + rand(-12, 12), 0.7); }
        escape.at = escape.at || -rand(55, 185); // never twice at the same place
        if (d.final && !escape.ghost && pos.z < escape.at) { // something steps out ahead
            escape.ghost = true;
            const g = phantom.body.group;
            phantom.owner = P;
            g.position.set(0, 0, pos.z - 17); g.rotation.y = 0; g.visible = true;
            phantom.mode = 'rush'; phantom.t = 0;
            audio.scream(0, pos.z - 17, 1.4, phantom.body.kind);
        }
        if (escape.left <= 0) { standing().forEach((p, i) => { usePlayer(p); die((hunters.filter(h => !h.busy)[0] || phantom).body, d.escape.flood ? 'The water reached the ceiling.' : 'Too slow.'); }); return; }
        if (standing().some(p => dist2(world.door, p.cam.position) < 1.35)) leaveLevel();
        return;
    }
    if (bloodMoon > 0) {
        bloodMoon -= dt;
        if (Math.random() < dt * 0.4) { const h = pick(hunters); h.hear(pos.x, pos.z, 45); }
    }
    if (d.kinds[0] === 'still') {
        nextBlackout -= dt;
        if (nextBlackout <= 0) { blackout = rand(2.2, 3.6); nextBlackout = rand(20, 34); audio.play('powerDown', { vol: 0.8 }); audio.hush(blackout); if (Math.random() < 0.4) P.flashFail = 1.1; }
    }
    const nerves = 0.55 + P.sanity / 220;
    nextSmall -= dt;
    if (nextSmall <= 0) { nextSmall = rand(9, 18) * nerves; smallScare(); }
    nextBig -= dt;
    if (nextBig <= 0) nextBig = bigScare(pick(['stand', 'stand', 'rush', 'behind', 'face'])) ? rand(...(d.pace?.again || [28, 48])) * (d.pace ? 1 : nerves) : 3;
}

function updateSound(dt) { // both players share the speakers, so it follows the first one still standing
    const near = hunters.filter(h => !h.busy).sort((a, b) => dist2(a.p, pos) - dist2(b.p, pos))[0], hunted = hunters.some(h => h.state === 'chase');
    if (!audio.ctx) return;
    audio.listen(pos.x, pos.y, pos.z, P.yaw);
    audio.follow(hunters);
    audio.ambient(dt);
    const close = near ? clamp(1 - (dist2(near.p, pos) - 2) / 18, 0, 1) : 0;
    audio.music(dt, 43.65 * Math.pow(2, (def().bed.notes[0] % 7) / 12), Math.max(close, bloodMoon > 0 ? 0.6 : 0, phantom?.mode ? 0.45 : 0), hunted || Boolean(escape)); // every level in its own key
    audio.body(dt, { tired: P.tired, scared: close, hidden: P.hidden, sanity: P.sanity });
    audio.glide(audio.chaseGain, 'gain', hunted ? 0.04 + close * 0.1 : 0, 0.4);
}
function drawHeart() {
    const can = ui['heart-line'], box = ui['heart-box'], c = can.getContext('2d'), n = P.trace.length, w = can.width, h = can.height, hump = (at, wide, tall) => tall * Math.exp(-(((P.beat - at) / wide) ** 2)), fast = P.bpm > 118;
    P.trace.copyWithin(0, 1);
    P.trace[n - 1] = P.state !== 'up' ? 0 : hump(0.02, 0.014, -0.22) + hump(0.06, 0.018, 1) + hump(0.105, 0.018, -0.42) + hump(0.24, 0.04, 0.24);
    c.clearRect(0, 0, w, h);
    c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = fast ? '#ff3b26' : P.bpm > 92 ? '#ffb52e' : '#e8d5b5';
    c.beginPath();
    for (let i = 0; i < n; i++) c.lineTo(i / (n - 1) * (w - 8) + 2, h * (0.62 - P.trace[i] * 0.52));
    c.stroke();
    c.fillStyle = c.strokeStyle; c.beginPath(); c.arc(w - 6, h * (0.62 - P.trace[n - 1] * 0.52), 4.5, 0, Math.PI * 2); c.fill();
    box.style.setProperty('--thump', Math.exp(-P.beat * 9).toFixed(2));
    box.classList.toggle('near', P.bpm > 92 && !fast); box.classList.toggle('seen', fast);
    ui['heart-bpm'].textContent = Math.round(P.bpm);
}
function updateAtmosphere(dt) {
    const nearD = Math.min(Infinity, ...hunters.filter(h => !h.busy).map(h => dist2(h.p, pos)));
    const danger = clamp(1 - (nearD - 2) / 20, 0, 1);
    ui['danger-vignette'].style.opacity = (danger * 0.5).toFixed(2);
    updateHints(dt);
    updateClaws(dt, Math.min(Infinity, ...hunters.filter(h => !h.busy && h.grace <= 0).map(h => dist2(h.p, pos))));
    // The heart: calm at 65, near 180 with something at your heels. It races at once and settles slowly
    const up = P.state === 'up', want = !up ? 0 : Math.min(182, 64 + danger * 46 + (hunters.some(h => h.state === 'chase' && !h.busy) ? 44 : 0) + (escape ? 40 : 0) + (P.running ? 18 : 0) + (1 - P.sanity / 100) * 20 + (phantom?.mode || grudge?.mode === 'rush' ? 26 : 0));
    P.bpm += (want - P.bpm) * Math.min(1, dt * (want > P.bpm ? 0.9 : up ? 0.16 : 3));
    P.heart -= dt; P.beat += dt;
    if (up && P.heart <= 0) {
        P.heart = 60 / Math.max(50, P.bpm); P.beat = 0;
        const loud = Math.max(danger, (P.bpm - 88) / 90);
        if (loud > 0.05) audio.heartbeat(0.12 + Math.min(1, loud) * 0.35);
    }
    drawHeart();
    const mad = 1 - P.sanity / 100;
    fx.warp = mad * mad * 0.9;
    fx.desat = mad * 0.55;
    fx.glitch = Math.max(danger > 0.75 ? 0.07 : 0, fx.glitch - dt * 1.6);
    fx.fade = Math.max(0, fx.fade - dt * 1.2);
    fx.red = Math.max(0, fx.red - dt); if (!def().final) fx.white = Math.max(0, fx.white - dt * 3);
}

function updateCamera(dt) {
    P.shake = Math.max(0, P.shake - dt * 1.7);
    const s = P.shake * P.shake * 0.05;
    camera.rotation.set(P.pitch + rand(-s, s), P.yaw + rand(-s, s), rand(-s, s));
    if (P.state === 'down') return;
    if (P.state === 'up') pos.y = EYE + P.air - P.crouch * 0.75 + Math.sin(P.bob * 2) * 0.045 * (1 - P.crouch * 0.6);
    if (phase === 'play' && P.state === 'up') {
        const want = (P.running ? RUN_FOV : BASE_FOV) + (camera.aspect < 0.8 ? 14 : 0); // an upright phone sees too little to the sides
        camera.fov += (want - camera.fov) * Math.min(1, dt * 8);
        // The hand holding the light lags behind the eyes
        P.lookX *= Math.exp(-dt * 9); P.lookY *= Math.exp(-dt * 9);
        flashlight.target.position.set(clamp(P.lookX, -3, 3) + Math.sin(P.bob) * 0.12, clamp(P.lookY, -2, 2) + Math.sin(P.bob * 2) * 0.1, -10);
        P.flashFail -= dt;
        // The eye adapts: turn the beam down on near things so they do not wash out to white
        const f = forward();
        let ahead = 11;
        for (let i = 1; i < 11; i++) if (!world.clear(pos.x, pos.z, pos.x + f.x * i, pos.z + f.z * i)) { ahead = i; break; }
        P.exposure += (clamp(ahead / 11, 0.3, 1) - P.exposure) * Math.min(1, dt * 6);
        const weak = (P.battery < 15 || blackout > 0 || (!calm && hunters.some(h => h.grace <= 0 && dist2(h.p, pos) < 6))) && Math.random() < 0.14;
        const dark = !P.light && P.state === 'up';
        P.eyes = clamp((P.eyes || 0) + (dark ? dt / 1.5 : -dt / 0.25), 0, 1);
        flashlight.angle = dark ? 1.05 : Math.PI / 5.6; flashlight.penumbra = dark ? 1 : 0.5; flashlight.distance = dark ? 17 : 60; // off, it stands in for the little light there is, wide and blue
        flashlight.color.set(dark ? 0x6f98ff : relicCount() === RELICS.length ? 0xffc45a : 0xfff4dc);
        flashlight.intensity = dark ? 0.42 * P.eyes : P.flashFail > 0 ? 0 : weak ? 0.9 : 3.3 * P.exposure;
    }
    camera.updateProjectionMatrix();
}

function tick(dt) {
    clock += dt;
    const due = queue.filter(q => q.at <= clock);
    if (due.length) { queue = queue.filter(q => q.at > clock); for (const q of due) q.fn(); }
    if (gameState !== 'playing') return;
    if (phase === 'play' && hushed) { // in there, nothing else exists
        for (const p of standing()) { usePlayer(p); updatePlayer(dt); if (hushed) updateUse(dt); }
        if (hushed) updateQuiet(dt);
    } else if (phase === 'play') {
        levelTime += dt; runTime += dt;
        blackout -= dt;
        for (const p of standing()) { usePlayer(p); updatePlayer(dt); updateUse(dt); updatePickups(dt); }
        if (phantom && phantom.mode && phantom.owner.state === 'up') { usePlayer(phantom.owner); updatePhantom(dt); }
        if (grudge && grudge.mode && grudge.mode !== 'kill' && grudge.owner.state === 'up') { usePlayer(grudge.owner); updateGrudge(dt); }
        else if (grudge?.mode && grudge.mode !== 'kill') hideGrudge();
        for (const h of hunters) { // each one goes for whoever is closest
            const up = standing();
            if (phase !== 'play' || !up.length) break;
            usePlayer(up.reduce((a, b) => dist2(h.p, b.cam.position) < dist2(h.p, a.cam.position) ? b : a));
            h.update(dt);
        }
        updateGun(dt);
        if (standing().length && phase === 'play') {
            usePlayer(pick(standing()));
            updateDirector(dt);
            if (grudge && !grudge.mode && phase === 'play') waitForGrudge(dt);
        }
        for (const p of standing()) { usePlayer(p); updateAtmosphere(dt); updateHud(); }
        if (standing().length) { usePlayer(standing()[0]); updateSound(dt); }
        for (const p of team) if (p.state === 'dying') { usePlayer(p); updateDeath(dt); if (gameState !== 'playing') return; }
    }
    if (phase === 'card') return;
    updateLamps(dt);
    for (const p of team) {
        usePlayer(p);
        if (phase === 'leaving') {
            if (def().final) fx.white = Math.min(1, fx.white + dt * 0.9);
            else { fx.glitch = Math.min(1, fx.glitch + dt * 1.5); fx.fade = Math.min(1, fx.fade + dt * 0.7); }
        }
        updateCamera(dt);
        p.body.position.set(pos.x, p.state === 'down' ? 0.2 : P.air - P.crouch * 0.5, pos.z);
        p.body.rotation.set(p.state === 'down' ? -1.45 : 0, P.yaw, 0);
    }
    usePlayer(team[0]);
    updateAir(dt);
}

// ---------- Input ----------
function releaseKeys() { for (const code in keys) keys[code] = false; }
const upright = matchMedia('(orientation: portrait)');
let turning = false, uprightOk = false; // waiting for the phone to be turned, and: the player would rather not
function startTouch() {
    if (!turning) return;
    turning = false;
    $('rotate-screen').classList.add('hidden');
    onLocked();
}
upright.addEventListener('change', () => { if (!upright.matches) startTouch(); });
$('upright-btn').onclick = () => { uprightOk = true; startTouch(); };
function lockPointer() {
    audio.init();
    if (touchMode) { // a finger has no pointer to capture, so play starts at once, full screen where the phone allows it
        if (turning) return;
        turning = true;
        const el = document.documentElement;
        const full = el.requestFullscreen && !document.fullscreenElement ? el.requestFullscreen({ navigationUI: 'hide' }) : Promise.resolve();
        // Android can turn the picture by itself. An iPhone cannot, so there the player is shown how to turn the phone
        const turned = full.then(() => screen.orientation?.lock?.('landscape')).then(() => new Promise(r => setTimeout(r, 300))).catch(() => {});
        if (!upright.matches || uprightOk) { startTouch(); return; }
        Promise.race([turned, new Promise(r => setTimeout(r, 1500))]).then(() => {
            if (!turning) return; // it has turned by now, and play has begun
            if (!upright.matches) { startTouch(); return; }
            haunt($('rotate-title'), 'TURN YOUR PHONE', 0.05);
            $('rotate-screen').classList.remove('hidden');
        });
        return;
    }
    const request = document.body.requestPointerLock(); // newer browsers return a promise
    if (request && request.catch) request.catch(() => {});
}
document.addEventListener('pointerlockerror', () => showToast('MOUSE NOT CAPTURED — WAIT A SECOND, THEN CLICK AGAIN', 2500)); // Chrome refuses for about a second after ESC
function onLocked() {
    gameState = 'playing';
    audio.setMuted(false);
    ['title-screen', 'pause-screen', 'gameover-screen'].forEach(id => $(id).classList.add('hidden'));
    if (pending !== null) { const id = pending; pending = null; audio.quiet(); beginLevel(id); } else hud(phase === 'play');
}
document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === document.body) onLocked();
    else pauseGame();
});
function pauseGame() {
    if (gameState !== 'playing') return;
    gameState = 'paused';
    audio.setMuted(true);
    releaseKeys();
    hud(false);
    $('pause-screen').classList.remove('hidden');
}
document.addEventListener('visibilitychange', () => { if (document.hidden && touchMode) pauseGame(); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && touchMode) pauseGame(); }); // the phone's back gesture
function keepInLocker() { const off = P.yaw - P.hidden.yaw; P.yaw = P.hidden.yaw + clamp(Math.atan2(Math.sin(off), Math.cos(off)), -0.7, 0.7); }
function look(dx, dy) { // in mouse pixels
    if (gameState !== 'playing' || phase !== 'play') return;
    usePlayer(everyone[0]);
    if (P.state !== 'up') return;
    P.yaw -= dx * 0.0022;
    P.pitch = clamp(P.pitch - dy * 0.0022, -1.45, 1.45);
    if (P.hidden) keepInLocker();
    P.lookX = clamp(P.lookX + dx * 0.012, -3, 3); P.lookY = clamp(P.lookY - dy * 0.012, -2, 2);
}
document.addEventListener('mousemove', e => { if (!touchMode) look(e.movementX, e.movementY); });
addEventListener('keydown', e => { if (!e.repeat) press(e); });
function press(e) { // a real key, or a touch button standing in for one
    keys[e.code] = true;
    if (e.code === 'KeyM') { setMusic(!audio.musicOn); showToast(audio.musicOn ? 'MUSIC ON' : 'MUSIC OFF'); }
    if (e.code === 'KeyV') setLines($('scanlines').classList.contains('off'));
    if (noteRead && ['KeyE', 'Enter', 'Space'].includes(e.code)) { e.preventDefault?.(); readOn(); return; }
    if (gameState !== 'playing' || phase !== 'play') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'Slash', 'Enter'].includes(e.code)) e.preventDefault?.();
    const second = team.length > 1 && ['Enter', 'Period', 'Comma', 'Digit8', 'Digit9', 'Digit0'].includes(e.code);
    usePlayer(everyone[second ? 1 : 0]);
    if (P.state !== 'up') return;
    if (P.question) { const a = (second ? ['Digit8', 'Digit9', 'Digit0'] : ['Digit1', 'Digit2', 'Digit3']).indexOf(e.code); if (a >= 0) answer(a); }
    else if (P.holdTarget && P.holdTarget.shop) { const a = (second ? ['Digit8', 'Digit9'] : ['Digit1', 'Digit2']).indexOf(e.code); if (a >= 0) buy(a); }
    if (e.code === (team.length > 1 && gun?.who === 1 ? 'KeyL' : 'Fire')) { const me = P; if (gun) usePlayer(everyone[gun.who]); if (P.state === 'up') shoot(); usePlayer(me); }
    if (e.code === (second ? 'Comma' : 'KeyF') && P.battery > 0) { P.light = !P.light; audio.click(); boyLight(); }
    if (e.code === (second ? 'Enter' : 'KeyE')) pressUse();
    if (e.code === (second ? 'Period' : 'Space') && !P.air && !P.hidden && P.stamina > 6) { P.air = 0.01; P.fall = 5.2; if (!def().final) P.stamina -= 6; }
}
addEventListener('mousedown', e => { if (e.button === 0 && !touchMode && document.pointerLockElement && gun?.who === 0) press({ code: 'Fire' }); });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', releaseKeys);
addEventListener('resize', resize);

// ---------- Touch: left half of the screen walks, right half looks, buttons stand in for keys ----------
function setTouch(on) { touchMode = on; document.body.classList.toggle('touch', on); }
setTouch(touchMode);
document.addEventListener('pointerdown', e => { if (gameState !== 'playing') setTouch(e.pointerType !== 'mouse'); }, true);
const lookFinger = { id: null, x: 0, y: 0 }, STICK = 48; // how far the knob travels, in pixels
function moveStick(e) {
    const dx = e.clientX - stick.cx, dy = e.clientY - stick.cy, d = Math.hypot(dx, dy), k = d > STICK ? STICK / d : 1;
    [stick.x, stick.y] = d < 9 ? [0, 0] : [dx / d, dy / d]; // a small dead zone, so a resting thumb makes no footsteps
    $('stick-knob').style.transform = `translate(${dx * k}px, ${dy * k}px)`;
}
function dropStick() {
    stick.id = null; stick.x = stick.y = 0;
    $('stick').classList.remove('on'); $('stick').style.cssText = ''; $('stick-knob').style.transform = '';
}
function resetTouch() {
    dropStick(); lookFinger.id = null;
    document.querySelectorAll('#touch [data-toggle]').forEach(b => toggleKey(b, false));
    document.querySelectorAll('#touch [data-key]').forEach(b => { b.classList.remove('down'); keys[b.dataset.key] = false; });
}
function toggleKey(b, on) { b.setAttribute('aria-pressed', on); keys[b.dataset.toggle] = on; }
$('touch-pad').addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.clientX < innerWidth * 0.45) {
        if (stick.id !== null) return;
        const s = $('stick'), r = s.offsetWidth / 2; // the stick comes to wherever the thumb lands
        stick.id = e.pointerId; stick.cx = e.clientX; stick.cy = e.clientY;
        s.classList.add('on'); s.style.cssText = `left:${e.clientX - r}px;top:${e.clientY - r}px;bottom:auto`;
    } else if (lookFinger.id === null) Object.assign(lookFinger, { id: e.pointerId, x: e.clientX, y: e.clientY, from: e.clientX, at: e.timeStamp });
    else return;
    e.target.setPointerCapture(e.pointerId);
});
$('touch-pad').addEventListener('pointermove', e => {
    if (e.pointerId === stick.id) moveStick(e);
    else if (e.pointerId === lookFinger.id) {
        const dx = e.clientX - lookFinger.x, fast = clamp(Math.abs(dx) / Math.max(4, e.timeStamp - lookFinger.at) - 0.35, 0, 1); // a slow finger aims, a quick swipe turns you right round
        look(dx * (2.6 + fast * 2.6), (e.clientY - lookFinger.y) * 2.2); lookFinger.x = e.clientX; lookFinger.y = e.clientY; lookFinger.at = e.timeStamp;
    }
});
for (const type of ['pointerup', 'pointercancel']) $('touch-pad').addEventListener(type, e => {
    if (e.pointerId === stick.id) dropStick();
    if (e.pointerId === lookFinger.id) lookFinger.id = null;
});
$('touch').addEventListener('contextmenu', e => e.preventDefault()); // a long press is a hold, not a menu
$('touch').addEventListener('pointerdown', e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    if (b.id === 'touch-pause') return; // on click, so the same finger does not land on the menu behind it
    if (b.dataset.toggle) {
        const on = b.getAttribute('aria-pressed') !== 'true';
        document.querySelectorAll('#touch [data-toggle]').forEach(o => toggleKey(o, o === b && on)); // run or crouch, never both
        return;
    }
    b.setPointerCapture(e.pointerId);
    b.classList.add('down');
    press({ code: b.dataset.key });
});
for (const type of ['pointerup', 'pointercancel']) $('touch').addEventListener(type, e => {
    const b = e.target.closest('button[data-key]');
    if (b) { b.classList.remove('down'); keys[b.dataset.key] = false; }
});
$('touch-pause').onclick = pauseGame;
function turnOn(dt) { // the finger has run out of screen: as long as it stays there you keep turning
    if (lookFinger.id === null) return;
    const x = lookFinger.x / innerWidth, gone = lookFinger.x - lookFinger.from;
    const push = gone > 30 ? smooth(0.86, 0.96, x) : gone < -30 ? -smooth(0.54, 0.44, x) : 0;
    if (push) look(push * 2.8 * dt / 0.0022, 0);
}
let choices = '';
function updateTouch() { // the USE button lights up when there is something to use, and questions get their own buttons
    if (!touchMode) return;
    usePlayer(everyone[0]);
    const shop = P.holdTarget?.shop && !P.hidden;
    $('touch-use').classList.toggle('ready', Boolean(P.noteOpen || P.hidden || P.holdTarget && !shop));
    const list = P.question ? ['YES', 'NO', 'SO-SO'] : shop ? [`DRINK ${PRICE.drink}`, `BAR ${PRICE.bar}`] : [];
    if (choices === list.join()) return;
    choices = list.join();
    $('touch-choices').replaceChildren(...list.map((text, i) => {
        const b = document.createElement('button');
        b.className = 'touch-btn'; b.textContent = text; b.dataset.key = 'Digit' + (i + 1);
        return b;
    }));
}

// ---------- Menus ----------
function start(id, fresh = false) {
    if (fresh) { gunFound = false; gunSafe = null; } gunFrom(gunSafe); if (!gunSafe) gunFound = false;
    score = fresh ? 0 : levelScore;
    if (fresh) { quietDone = false; savedPets = 0; runTime = 0; runFromStart = id === 0; }
    pending = id;
    setTeam($('two-box').checked && !touchMode ? 2 : 1); // two players need a keyboard
    lockPointer();
}
function showTitle() {
    closeLift(); leavePack(); attemptedFloor = null;
    gameState = 'title'; phase = 'card'; queue = []; pending = null;
    audio.hushCaught();
    audio.quiet(); audio.stopBed(); audio.setMuted(false);
    hud(false);
    ['pause-screen', 'gameover-screen'].forEach(id => $(id).classList.add('hidden'));
    $('card').style.display = 'none';
    setTeam(1);
    $('title-screen').classList.remove('hidden');
    $('continue-btn').style.display = unlocked ? '' : 'none';
    $('continue-level').textContent = `${LEVELS[unlocked].floor}: ${LEVELS[unlocked].name}`;
    $('play-btn').classList.toggle('main', !unlocked); // the big choice is whatever comes next for you
    document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
    $('title-stats').replaceChildren(...[bestFuses && ['Best sector', `${bestSector} · ${bestFuses} fuses`], bestRun && ['Best full run', fmt(bestRun)], ['Best score', bestScore], ['Coins', bag.coins], ['Secrets', `${relicCount()} / ${RELICS.length}`]].filter(Boolean).map(([label, value]) => { const s = document.createElement('div'), n = document.createElement('small'), v = document.createElement('b'); n.textContent = label; v.textContent = value; s.append(n, v); return s; }));
    buildLevel('title');
    everyone.forEach(p => { p.fx.fade = 0; });
    Object.assign(hall, { next: 8, stage: 0, walk: null, wait: 3, part: 0, rest: 1.2, hit: 0 });
    if (audio.ctx) audio.setBed(TITLE.bed);
}
$('play-btn').onclick = () => start(0, true);
$('continue-btn').onclick = () => start(unlocked, true);
$('endless-btn').onclick = () => start('endless', true);
haunt($('pause-title'), 'PAUSED');
$('resume-btn').onclick = lockPointer;
$('retry-btn').onclick = () => start(retryLevel, $('retry-btn').textContent === 'GO AGAIN');
$('quit-btn').onclick = showTitle;
$('menu-btn').onclick = showTitle;
$('two-box').onchange = e => { $('p2-keys').style.display = e.target.checked ? '' : 'none'; };
document.querySelectorAll('.volume input').forEach((v, i, all) => {
    v.value = audio.volume * 100;
    v.oninput = () => { audio.setVolume(v.value / 100); all.forEach(o => { o.value = v.value; }); showVolume(); };
});
document.addEventListener('pointerover', e => { const b = e.target.closest?.('.btn, #level-select button:enabled'); if (b && !b.contains(e.relatedTarget)) audio.play('bones', { vol: 0.22, rate: 0.7, out: audio.dry }); });
$('calm-box').checked = calm; document.body.classList.toggle('calm', calm);
$('calm-box').onchange = e => { calm = e.target.checked; store.set('calm', calm ? '1' : '0'); document.body.classList.toggle('calm', calm); if (calm) { shade.visible = false; hall.show = 0; } };

// ---------- The title screen: your mouse holds the torch, and you are not alone in the corridor ----------
const SHADE_TEX = canvasTexture(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineCap = 'round'; g.lineJoin = 'round'; g.filter = 'blur(2px)';
    g.beginPath(); g.ellipse(134, 52, 22, 33, 0.22, 0, 7); g.fill(); // the head hangs to one side
    g.lineWidth = 15; g.beginPath(); g.moveTo(130, 78); g.lineTo(126, 110); g.stroke();
    g.beginPath(); g.moveTo(82, 118); g.quadraticCurveTo(126, 92, 172, 118); g.lineTo(156, 260); g.lineTo(98, 260); g.fill();
    g.lineWidth = 15; g.beginPath(); g.moveTo(88, 124); g.lineTo(66, 240); g.lineTo(74, 356); g.moveTo(166, 124); g.lineTo(190, 236); g.lineTo(180, 362); g.stroke(); // the arms are far too long
    g.lineWidth = 4; for (const x of [74, 180]) for (let i = -2; i < 3; i++) { g.beginPath(); g.moveTo(x, 356); g.lineTo(x + i * 6, 404); g.stroke(); }
    g.lineWidth = 21; g.beginPath(); g.moveTo(112, 256); g.lineTo(106, 380); g.lineTo(110, 504); g.moveTo(143, 256); g.lineTo(150, 380); g.lineTo(144, 504); g.stroke();
});
const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 2.7), new THREE.MeshBasicMaterial({ map: SHADE_TEX, transparent: true, fog: false, alphaTest: 0.05 }));
shade.visible = false;
scene.add(shade);
const hall = { on: false, mx: 0.35, my: 0, x: 0.35, y: 0, next: 8, stage: 0, walk: null, wait: 3, part: 0, rest: 1.2, hit: 0, show: 0, line: 0, lineAt: 7 };
const LINES = ['The only way out is on the roof.', 'You will not see them. They see your light.', 'Somebody has left you some coins.', 'If you hear whistling, hope it is loud.', 'Do not answer her too quickly.', 'The maze is different every time. You are not.'];
document.addEventListener('pointermove', e => { hall.mx = e.clientX / innerWidth * 2 - 1; hall.my = 1 - e.clientY / innerHeight * 2; });
function updateTitle(dt) {
    clock += dt; blackout -= dt;
    usePlayer(team[0]);
    hall.x += (hall.mx - hall.x) * Math.min(1, dt * 7); hall.y += (hall.my - hall.y) * Math.min(1, dt * 7); // a heavy torch, a slow hand
    P.yaw = 0.3 - hall.x * 0.07;
    camera.rotation.set(-0.03 + hall.y * 0.04 + Math.sin(clock * 0.9) * 0.004, P.yaw, 0);
    pos.y = EYE + Math.sin(clock * 0.9) * 0.02;
    const ty = Math.tan(camera.fov * Math.PI / 360) * 10;
    flashlight.target.position.set(hall.x * ty * camera.aspect, hall.y * ty, -10);
    flashlight.intensity = !hall.on || blackout > 0 ? 0 : !calm && noise3(clock * 9, 3, 1) > 0.74 ? 0.8 : 2.6;
    $('title-screen').classList.toggle('dark', blackout > 0);
    if (hall.on) {
        audio.listen(pos.x, pos.y, pos.z, P.yaw); audio.ambient(dt); audio.music(dt, 38.89); // D sharp, the key of the title track
        const now = audio.ctx ? audio.ctx.currentTime : 0;
        if (audio.themeBuf && !audio.theme && (hall.rest -= dt) < 0) { hall.hit = audio.startTheme(hall.part); hall.part = 1 - hall.part; hall.rest = 20; }
        if (hall.hit) { // the lights go out just before the track hits, and come back on the beat
            if (!hall.show) hall.next = 9;
            if (now > hall.hit - 0.4) { hall.hit = 0; if (!hall.show) hall.next = 0; }
        }
        // Bare feet, walking towards you
        if (!hall.walk && (hall.wait -= dt) < 0) hall.walk = { z: -25, t: 0, side: 1 };
        const s = hall.walk;
        if (s && (s.t -= dt) < 0) {
            s.t = 0.62; s.z += 0.8; s.side = -s.side;
            footprint(0.5, s.z, 0, s.side, 1);
            audio.step('concrete', 0.9, audio.at(0.5, s.z, 0.1), 0, true);
            for (const f of world.fixtures) if (!calm && !f.always && Math.abs(f.z - s.z) < 2) f.out = rand(0.1, 0.4);
            if (s.z > 1.5) { hall.walk = null; hall.wait = rand(7, 12); audio.ear('earBreath', 1, 0.6, 0.7); }
        }
        // The lights fail, and when they come back it is standing there. Each time it is nearer
        if (!calm && (hall.next -= dt) < 0) {
            if (hall.show) { hall.show = 0; shade.visible = false; blackout = 0.35; hall.next = rand(9, 15); if (++hall.stage > 3) { hall.stage = 0; hall.next = 20; audio.ear(pick(['behindYou', 'iSeeYou', 'letMeIn']), -1, 0.8, 0.6); } }
            else { hall.show = 1; blackout = 0.4; hall.next = 0.95; shade.position.set(0.35, 1.35, [-19, -12, -6.5, -2][hall.stage]); shade.visible = true; audio.play('lampPop', { vol: 0.5 }); if (hall.stage > 1) audio.play('violins', { vol: 0.22, delay: 0.3 }); }
        }
        if ((hall.lineAt -= dt) < 0) { hall.lineAt = 7; hall.line = (hall.line + 1) % LINES.length; const t = $('title-text'); t.textContent = LINES[hall.line]; t.style.animation = 'none'; t.offsetWidth; t.style.animation = ''; }
    }
    updateLamps(dt); updateAir(dt);
}
// Browsers allow no sound before the first click, so the first click is the torch switch
$('gate-btn').onclick = () => {
    if (hall.on) return;
    audio.init(); audio.setBed(TITLE.bed); audio.loadTheme();
    if (unlocked) audio.themeWait?.then(() => fetchAhead(0)); // after the music, so they do not fight over a slow line
    audio.play('charge', { vol: 0.7 }); audio.play('powerDown', { vol: 0.35, rate: 1.4, delay: 0.25 });
    hall.on = true; blackout = 0.25;
    $('gate').classList.add('gone'); $('title-screen').classList.add('lit');
    setTimeout(() => { $('gate').style.display = 'none'; }, 900);
    ($('continue-btn').style.display === 'none' ? $('play-btn') : $('continue-btn')).focus({ preventScroll: true, focusVisible: false });
};

let lastFrame = performance.now(), slowFrames = 0, gateFrames = 0;
function frame(now) {
    requestAnimationFrame(frame);
    const ms = now - lastFrame;
    if (phase === 'play' && gameState === 'playing' && ms < 200) { // under about 42 frames a second for a while: draw fewer pixels
        slowFrames = Math.max(0, slowFrames + (ms > 24 ? 1 : -1));
        if (slowFrames > 45 && detail > 0.5) { detail -= 0.15; slowFrames = 0; resize(); }
    }
    const dt = clamp((now - lastFrame) / 1000, 0, 0.05); // a slow frame must not push anyone through a wall
    lastFrame = now;
    if (lift) {
        if (gameState === 'playing') moveLift(dt);
        return;
    }
    if (gameState === 'playing') { tick(dt); if (touchMode) turnOn(dt); updateTouch(); }
    else if (gameState === 'title') updateTitle(dt);
    else if (gameState === 'over') audio.music(dt, 38.89);
    if (!hall.on && ++gateFrames > 20) return; // behind the first page there is nothing to see yet
    draw(now / 1000);
}
showTitle();
requestAnimationFrame(frame);
