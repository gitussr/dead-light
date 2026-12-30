// ---------- Nails across the glass ----------
// As one of them gets closer its nails rake the screen: a short one at the edge first, longer and nearer the middle later. Every mark is
// drawn once, never the same twice, and it dries and fades when they lose you. So it is something that happens to you, not a frame round the picture
const NEAR = [10, 7, 4.8, 3];
function rake(can, deep) {
    const W = 300, H = 440, sharp = 2, g = can.getContext('2d'), nails = [], n = deep > 1 ? 5 : 4, bend = rand(-20, 20), sd = rand(0, 90);
    for (let i = 0; i < n; i++) {
        const mid = 1 - Math.abs(i - (n - 1) / 2) / n, x = 46 + i * (W - 92) / (n - 1) + rand(-7, 7), top = rand(8, 46) + (1 - mid) * 44, end = H * (0.5 + mid * 0.46) - rand(0, 50);
        nails.push({ x, top, end, w: rand(1.7, 3) * (0.7 + mid * 0.5), lean: rand(-9, 9), at: top, sd: sd + i * 7 });
    }
    can.width = W * sharp; can.height = H * sharp; g.scale(sharp, sharp);
    const X = (q, y) => { const t = (y - q.top) / (q.end - q.top); return q.x + Math.sin(t * 1.7) * bend + q.lean * t + (noise3(y * 0.03, q.sd, 0) - 0.5) * 5 + (noise3(y * 0.4, q.sd, 9) - 0.5) * 1.6; };
    const drops = [];
    return upTo => { // draws what is new since the last call. upTo runs from 0 to 1
        for (const q of nails) {
            const to = q.top + (q.end - q.top) * Math.min(1, upTo * rand(0.94, 1.06));
            for (let y = q.at; y < to; y += 1) {
                const t = (y - q.top) / (q.end - q.top), press = Math.min(1, t * 5) * Math.pow(1 - t, 0.6), skip = noise3(y * 0.05, q.sd, 5), rag = noise3(y * 0.5, q.sd, 3), w = q.w * press * (0.35 + skip * 0.75 + rag * 0.65), x = X(q, y);
                for (let k = 0; k < 6; k++) { // hair-fine scratches either side, each coming and going
                    const on = noise3(y * 0.035, q.sd + k * 11, 7); if (on < 0.5) continue;
                    g.fillStyle = `rgba(${k % 2 ? '122,14,10' : '70,4,4'},${(on - 0.35) * press})`; g.fillRect(x + (k - 2.5) * q.w * 0.95, y, 0.8, 1.2);
                }
                if (skip < 0.2 || press < 0.04) continue; // the nail jumped
                g.fillStyle = `rgba(${pick(['88,5,4', '70,4,3', '104,8,6'])},0.92)`; g.fillRect(x - w + rand(-0.7, 0.2), y, w * 2 + rand(-0.2, 0.8), 1.4);
                g.fillStyle = 'rgba(14,0,0,0.9)'; g.fillRect(x - w * 0.55, y, w * 0.95, 1.4); // the groove
                if (rag > 0.55) { g.fillStyle = 'rgba(230,150,130,0.28)'; g.fillRect(x + w * 0.7, y, 0.7, 1); } // light on the edge of it
                if (Math.random() < 0.02) { g.fillStyle = 'rgba(82,5,4,0.9)'; g.beginPath(); g.arc(x + rand(-10, 10), y + rand(-4, 16), rand(0.3, 1.3), 0, 7); g.fill(); }
                if (Math.random() < 0.007) drops.push([x, y, rand(20, 70), rand(0.7, 1.3)]);
            }
            q.at = Math.max(q.at, to);
        }
        if (upTo > 1) for (const [x, y, long, w] of drops) { const l = Math.min(1, (upTo - 1) / 2.2) * long; g.fillStyle = 'rgba(76,4,3,0.85)'; g.fillRect(x - w / 2, y, w, l); g.beginPath(); g.arc(x, y + l, w * 1.05, 0, 7); g.fill(); } // and then it runs
    };
}
function updateClaws(dt, near) {
    const box = ui.claws; P.claws = P.claws || { marks: [], wait: 0, side: pick([-1, 1]) };
    const c = P.claws, steps = def().final ? [NEAR[3]] : NEAR, want = P.state === 'up' ? steps.filter(d => near < d).length : 0, held = c.marks.filter(m => !m.going).length;
    c.wait -= dt;
    if (want > held && c.wait <= 0 && c.marks.length < 5) {
        const deep = def().final ? 1 : held, can = document.createElement('canvas'), s = c.side = -c.side, size = 34 + deep * 9; // in hundredths of the short side
        Object.assign(can.style, { height: size * 1.46 + 'vmin', width: size + 'vmin', left: `calc(${s < 0 ? rand(-2, 5) + deep * 1.6 : 102 - rand(0, 7) - deep * 1.6}% - ${s < 0 ? 0 : size}vmin)`, top: rand(2, 24) + '%', rotate: rand(8, 34) * -s + 'deg', scale: `${Math.random() < 0.5 ? -1 : 1} 1` });
        box.append(can); c.marks.push({ can, draw: rake(can, deep), t: 0, long: calm ? 0.6 : rand(0.16, 0.26), at: steps[held], show: 1 });
        c.wait = 0.9; audio.play('claw', { vol: 0.5 + deep * 0.12, rate: rand(0.55, 0.8) }); if (!calm) P.shake = Math.max(P.shake, 0.16 + deep * 0.06);
    }
    for (const m of [...c.marks]) {
        m.t += dt;
        if (m.t < m.long + 2.4) m.draw(m.t < m.long ? m.t / m.long : 1.001 + m.t - m.long);
        if (!m.going && m.t > 2 && (near > m.at + 2.5 || P.state !== 'up')) m.going = true;
        if (m.going) m.show -= dt / 3.5;
        m.can.style.opacity = Math.max(0, m.show * (calm ? 0.55 : 0.92)).toFixed(2);
        if (m.show <= 0) { m.can.remove(); m.can.width = m.can.height = 0; c.marks.splice(c.marks.indexOf(m), 1); }
    }
}
function wipeClaws() { ui.claws.replaceChildren(); P.claws = null; }
