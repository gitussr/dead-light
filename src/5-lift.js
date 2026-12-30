// ---------- Freight lift ----------
// Paint the landings once. Only their position changes on a frame.
let lift = null;
const LIFT_LINES = ['It is a long way up', 'Do not put your fingers through the gate', 'Something got on the roof of the lift', 'It stops where it wants to', 'Do not look at the ones who are waiting'];
function paintLift(canvas, gate) {
    canvas.width = 960; canvas.height = gate ? 600 : 1800;
    const g = canvas.getContext('2d');
    if (!g) return;
    const box = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
    function light(x, y, r, colour) {
        const a = g.createRadialGradient(x, y, 0, x, y, r);
        a.addColorStop(0, colour); a.addColorStop(1, 'transparent');
        box(x - r, y - r, r * 2, r * 2, a);
    }
    function steel(x, y, w, h) {
        const a = g.createLinearGradient(x, y, x + w, y);
        ['#080906', '#604a33', '#392b21', '#171814', '#090909'].forEach((c, i) => a.addColorStop(i / 4, c));
        box(x, y, w, h, a);
    }
    function bolt(x, y) {
        box(x - 3, y - 3, 7, 8, '#080907'); box(x - 3, y - 3, 6, 5, '#53412e'); box(x - 2, y - 3, 4, 1, '#a58a63');
    }
    if (!gate) for (let j = 0; j < 2; j++) {
        g.save(); g.translate(0, j * 600);
        box(0, 0, 960, 600, '#070b0b');
        box(60, 126, 840, 364, '#202a26');
        box(60, 349, 840, 141, '#111c19');
        light(j ? 356 : 584, 233, 235, j ? '#ac6934' : '#7b9380');
        for (let x = 82; x < 900; x += 156) {
            box(x, 126, 3, 370, '#0006');
            for (let i = 0; i < 20; i++) box(x + rand(-9, 12), 137, rand(1, 5), rand(8, 290), '#140a051c');
        }
        for (const x of [218, 569]) {
            box(x - 7, 178, 182, 311, '#101311'); box(x, 185, 168, 304, '#050807');
            box(x, 185, 4, 304, '#76634b'); box(x + 16, 202, 143, 281, '#0e1411');
        }
        for (const x of [303, 653]) box(x - 29, 204, 58, 4, '#e3c793');
        box(40, 483, 880, 10, '#484335'); box(40, 497, 880, 24, '#171410');
        for (const x of [126, 149, 786]) steel(x, 0, 17, 600);
        for (const y of [28, 540]) { box(0, y, 960, 22, '#181814'); box(0, y, 960, 2, '#433828'); }
        if (j) {
            g.fillStyle = '#070807';
            g.beginPath(); g.ellipse(416, 253, 22, 32, -0.25, 0, Math.PI * 2); g.fill();
            g.beginPath(); g.moveTo(413, 266); g.lineTo(383, 287); g.lineTo(375, 416); g.lineTo(391, 326);
            g.lineTo(387, 472); g.lineTo(415, 483); g.lineTo(425, 400); g.lineTo(433, 483);
            g.lineTo(454, 476); g.lineTo(447, 329); g.lineTo(463, 439); g.lineTo(460, 296); g.lineTo(428, 272); g.fill();
        }
        g.restore();
    }
    // Repeat the first landing below the second so the join is out of sight.
    if (!gate) g.drawImage(canvas, 0, 0, 960, 600, 0, 1200, 960, 600);
    if (gate) {
        // Scissor gate. Every joint has a pin.
        for (let x = -60; x < 1060; x += 112) {
            for (let y = 30; y < 600; y += 164) {
                for (const side of [-1, 1]) {
                    g.save(); g.translate(x, y); g.rotate(side * 0.33);
                    steel(-6, -96, 12, 192); g.restore();
                }
                bolt(x, y); bolt(x + 56, y + 82);
            }
        }
        for (const x of [184, 746]) {
            steel(x, 0, 30, 600);
            for (let y = 20; y < 600; y += 64) bolt(x + 12, y);
        }
        for (const y of [0, 523]) {
            box(0, y, 960, y ? 77 : 108, '#241e17');
            box(0, y + 3, 960, 7, '#090907'); box(0, y + 12, 960, 2, '#705137');
        }
        light(480, 14, 356, '#e691354d');
        box(361, 23, 238, 73, '#110d09'); box(367, 26, 226, 65, '#483622'); box(371, 30, 218, 57, '#100e09');
        for (const x of [383, 577]) for (const y of [41, 77]) bolt(x, y);
        box(402, 98, 156, 8, '#ffdea1'); light(480, 108, 194, '#e089404d');
        for (let x = 409; x < 559; x += 16) box(x, 98, 3, 9, '#0b0805');
        const dark = g.createRadialGradient(480, 288, 132, 480, 288, 520);
        dark.addColorStop(0, '#0000'); dark.addColorStop(1, '#010302fa'); box(0, 0, 960, 600, dark);
    }
    for (let i = 0; i < 9500; i++) {
        const x = rand(0, 960), y = rand(0, canvas.height);
        if (!gate && y >= 1200) continue;
        if (gate && y > 108 && y < 523) continue;
        box(x, y, rand(1, 5), rand(1, 3), i % 5 ? '#09070338' : '#c685481c');
    }
}
function rideLift(id) {
    phase = 'lift';
    const shaft = $('lift-shaft'), gate = $('lift-gate');
    paintLift(shaft, false); paintLift(gate, true);
    lift = { id, shaft, gate, t: 0, travel: 0, brake: 0, still: calm || matchMedia('(prefers-reduced-motion: reduce)').matches };
    $('lift').hidden = false;
    $('lift-sign').textContent = LEVELS[id - 1]?.sign || 'B'; $('lift-line').textContent = '';
    audio.play('creakDoor', { vol: 0.25, rate: 0.76, wet: 0 });
    audio.tone('sine', 48, 66, 4.6, 0.11);
    moveLift(0);
}
function closeLift() {
    if (!lift) return;
    $('lift').hidden = true;
    lift.gate.width = lift.shaft.width = 0;
    for (const c of [lift.gate, lift.shaft]) { c.style.opacity = ''; c.style.transform = ''; }
    lift = null;
}
function moveLift(dt) {
    const l = lift;
    l.t += dt;
    if (!l.brake && l.t >= 4.35 && !unpacking) {
        l.brake = l.t;
        audio.play('slamHit', { vol: 0.45, rate: 0.68, delay: 0.42, wet: 0 });
    }
    const n = l.brake ? -1 : Math.floor((l.t - 8) / 8); // a long ride: it gets less comfortable
    if (n >= 0 && n !== l.line) {
        l.line = n; $('lift-line').textContent = LIFT_LINES[n % LIFT_LINES.length];
        audio.play(n % 5 === 2 ? 'slamDoor' : n % 2 ? 'drag' : 'groan', { vol: 0.28, rate: rand(0.7, 0.9), wet: 0 });
    }
    const braking = l.brake ? clamp((l.t - l.brake) / 0.55, 0, 1) : 0;
    const speed = Math.min(1, l.t * 1.4) * (1 - braking);
    l.travel += dt * speed * (l.still ? 0.24 : 0.83);
    const y = ((l.travel + 1) % 2) - 1;
    const shake = l.still ? 0 : speed * (Math.sin(l.t * 29) + Math.sin(l.t * 19)) * 0.16;
    l.shaft.style.transform = 'translate(-50%, ' + (-50 + y * 100 / 3) + '%)';
    l.gate.style.transform = 'translate(-50%, ' + (-50 + shake) + '%)';
    const dim = !l.still && l.t % 4.6 > 2.3 && l.t % 4.6 < 2.43;
    l.gate.style.opacity = dim ? '0.87' : '1';
    l.shaft.style.opacity = dim ? '0.64' : '1';
    const sign = l.brake ? LEVELS[l.id].sign : l.t < 1.2 ? LEVELS[l.id - 1]?.sign || 'B' : '↑';
    if ($('lift-sign').textContent !== sign) $('lift-sign').textContent = sign;
    if (l.brake && l.t - l.brake >= 0.85) {
        closeLift();
        floorCard(l.id);
    }
}
