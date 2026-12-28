// The web version comes in parts, so the player sees the loader at once and how far along it is.
// A download that goes quiet for a while is dropped and asked for again
const SIZES = {/*SIZES*/};
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.earlyInstall = e; }); // the browser may offer this before the game is here to listen
let themeFile = null, caughtFile = null, shoutFile = null; // the title music and the voice clips, which nobody has to wait for
// Blood creeping along as the game loads. It is a map of how thick the blood lies: thick is nearly black, thin is red,
// and the slope of the surface catches the light of the bulb
function bleed(canvas, progress) {
    const W = canvas.width, H = canvas.height, c = canvas.getContext('2d'), img = c.createImageData(W, H), px = img.data, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lay = new Float32Array(W * H), wet = new Float32Array(W * H), soft = new Float32Array(W * H), seed = Math.random() * 99, TOP = 22;
    const grain = new Float32Array(W * H + 1); // the wall under it is not smooth
    for (let i = 0; i < W * H; i++) grain[i] = (Math.random() - 0.5) * 0.12;
    for (let k = 0; k < 2; k++) for (let i = W; i < W * H; i++) grain[i] = grain[i] * 0.5 + (grain[i - 1] + grain[i - W]) * 0.3;
    const wave = x => Math.sin(x * 0.031 + seed) * 0.5 + Math.sin(x * 0.083 + seed * 2.3) * 0.3 + Math.sin(x * 0.27 + seed * 4.1) * 0.2;
    const blob = (to, x, y, rx, ry, thick) => {
        for (let j = Math.max(0, Math.floor(y - ry)); j <= Math.min(H - 1, y + ry); j++) for (let i = Math.max(0, Math.floor(x - rx)); i <= Math.min(W - 1, x + rx); i++) {
            const d = 1 - ((i - x) / rx) ** 2 - ((j - y) / ry) ** 2;
            if (d > 0) to[j * W + i] = Math.max(to[j * W + i], Math.sqrt(d) * thick);
        }
    };
    const runs = [];
    for (let x = 16 + Math.random() * 20; x < W - 12; x += 7 + Math.random() ** 2 * 75) {
        const r = 1.1 + Math.random() ** 2.5 * 3.4, far = (8 + Math.random() ** 1.5 * 70) * (0.6 + r * 0.25);
        runs.push({ x, y: TOP + 3, r, v: 0, hold: Math.random() * 1.2, far, left: far, lean: (Math.random() - 0.5) * 0.12 });
    }
    const spots = Array.from({ length: 26 }, () => ({ x: Math.random() * W, y: TOP + (Math.random() - 0.35) * 48, r: 0.8 + Math.random() ** 3 * 2.4 }));
    let front = 12, last = 0;
    const paint = now => {
        if (!canvas.isConnected || canvas.closest('.gone, .broken')) return;
        requestAnimationFrame(paint);
        if (now - last < 48) return;
        const dt = Math.min(0.1, (now - last) / 1000), goal = 12 + progress() * (W - 26); last = now;
        const to = still ? goal : front + (goal - front) * Math.min(1, dt * 3.5);
        for (let x = Math.floor(front); x < to; x++) {
            const n = wave(x), y = TOP + wave(x * 0.4 + 50) * 4;
            blob(lay, x + 3, y, 4, 6.5 + n * 4.5, 0.5 + n * 0.34);
            if (Math.random() < 0.3) blob(lay, x, y + (Math.random() - 0.5) * 17, 3 + Math.random() * 9, 0.9, 0.2 + Math.random() * 0.25); // where it was dragged
            for (const s of spots) if (s.x >= x && s.x < x + 1) blob(lay, s.x, s.y, s.r, s.r * 1.25, 0.3 + s.r * 0.14);
            for (const r of runs) if (r.x >= x && r.x < x + 1) for (let k = 0; k < 9; k++) blob(lay, r.x, y + 4 + k, (r.r + 3.5) * (1 - k / 11), 2.5, 0.62 - k * 0.03); // it gathers before it runs
        }
        front = to;
        wet.set(lay);
        if (front > 16) blob(wet, front - 4, TOP + wave(front * 0.4 + 50) * 4, 15, 6.5 + wave(front) * 3, 0.85);
        for (const r of runs) {
            if (still || r.x > front - 5) continue;
            if ((r.hold -= dt) < 0 && r.left > 0) { // it swells, lets go, slows down, sticks
                r.v += (6 + r.r * 9 - r.v) * Math.min(1, dt * 2.5);
                for (let go = r.v * dt; go > 0; go -= 0.7) { r.y += 0.7; r.left -= 0.7; r.x += (Math.random() - 0.5) * 0.3 + r.lean; const f = r.left / r.far; blob(lay, r.x, r.y, r.r * (0.45 + f * 0.5) + 0.5, 2, 0.2 + r.r * 0.07 + f * 0.12 + Math.random() * 0.05); }
                if (Math.random() < dt * 0.9) { r.hold = 0.3 + Math.random() * 1.6; r.v = 0; }
            }
            blob(wet, r.x, r.y - r.r, r.r * 0.8 + 0.7, r.r * 2.6 + 1, 0.42 + r.r * 0.2);
        }
        for (let k = 0; k < 2; k++) { // surface tension
            const a = k ? soft : wet, b = k ? wet : soft;
            for (let j = 1; j < H - 1; j++) for (let i = 1, p = j * W + 1; i < W - 1; i++, p++) b[p] = a[p] * 0.36 + (a[p - 1] + a[p + 1] + a[p - W] + a[p + W]) * 0.16;
        }
        for (let j = 1; j < H - 1; j++) for (let i = 1, p = j * W + 1; i < W - 1; i++, p++) {
            const t = wet[p], q = p * 4;
            if (t < 0.05) { px[q + 3] = 0; continue; }
            const nx = (wet[p - 1] - wet[p + 1]) * 3 + grain[p], ny = (wet[p - W] - wet[p + W]) * 3 + grain[p + 1], l = Math.sqrt(nx * nx + ny * ny + 1);
            const deep = Math.min(1, t * 0.95), up = -ny / l, shine = Math.max(0, (-nx * 0.25 - ny * 0.62 + 0.74) / l), gleam = shine ** 26 * 0.8 * Math.min(1, deep * 1.3), body = 0.8 + up * 0.5;
            px[q] = (112 - 62 * deep) * body + gleam * 235; px[q + 1] = (9 - 7 * deep) * body + gleam * 205; px[q + 2] = (10 - 5 * deep) * body + gleam * 190;
            px[q + 3] = Math.min(1, (t - 0.05) * 4.5) * 250;
        }
        c.putImageData(img, 0, 0);
    };
    requestAnimationFrame(paint);
}
(async () => {
    const box = document.getElementById('loader'), total = Object.values(SIZES).reduce((a, b) => a + b, 0), had = {};
    const LINES = ['Something is waking up', 'It heard you', 'It is on the stairs', 'It is behind the door'];
    let shown = 0;
    const show = () => {
        shown = Math.max(shown, Math.min(1, Object.values(had).reduce((a, b) => a + b, 0) / total));
        box.style.setProperty('--p', shown);
        document.getElementById('loader-line').textContent = LINES[Math.min(3, Math.floor(shown * 4))];
        document.getElementById('loader-num').textContent = Math.round(shown * 100) + '%';
        box.setAttribute('aria-valuenow', Math.round(shown * 100));
    };
    bleed(box.querySelector('.loader-track'), () => shown);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    async function get(file, tries = 6) {
        let parts = [], have = 0, tag = null;
        for (let n = 1; ; n++) {
            const stop = new AbortController();
            let quiet = 0;
            const beat = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(), Math.min(30000, 6000 + n * 4000)); }; // a slow line gets more patience every time
            try {
                beat();
                // Sound files go on from where they broke off. The others travel compressed, so they cannot
                const answer = await fetch(file, { signal: stop.signal, headers: have && tag ? { Range: `bytes=${have}-`, 'If-Range': tag } : {} });
                if (!answer.ok) throw new Error(file + ' ' + answer.status);
                const goesOn = answer.status === 206 && (answer.headers.get('Content-Range') || '').startsWith(`bytes ${have}-`);
                if (answer.status === 206 && !goesOn) { tag = null; throw new Error(file + ': wrong part'); }
                if (!goesOn) { parts = []; have = 0; }
                tag = file.endsWith('.mp3') && !answer.headers.get('Content-Encoding') ? answer.headers.get('ETag') : null;
                if (tag?.startsWith('W/')) tag = null;
                if (file in SIZES) had[file] = 0;
                for (const reader = answer.body.getReader(); ;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    beat(); parts.push(value); have += value.length;
                    if (file in SIZES) { had[file] += value.length; show(); }
                }
                clearTimeout(quiet);
                return new Blob(parts);
            } catch (e) {
                clearTimeout(quiet);
                if (n >= tries) throw e;
                await wait(Math.min(8000, 300 * n * n));
            }
        }
    }
    const face = async (name, weight, file) => document.fonts.add(await new FontFace(name, await (await get(file)).arrayBuffer(), { weight }).load());
    const run = blob => new Promise((ok, bad) => {
        const s = document.createElement('script');
        s.src = URL.createObjectURL(new Blob([blob], { type: 'text/javascript' }));
        s.onload = ok; s.onerror = bad; document.body.append(s);
    });
    try {
        const least = wait(1600); // long enough to see it coming, also when everything is on the device already
        const letters = Promise.all([face('Metal Mania', '400', 'fonts/metal-mania.woff2'), face('Barlow', '500', 'fonts/barlow-500.woff2')]).then(() => box.classList.add('type'));
        const [three, game] = await Promise.all([get('three.js'), get('game.js'), letters, face('Barlow', '600', 'fonts/barlow-600.woff2'), face('Special Elite', '400', 'fonts/special-elite.woff2'), least]);
        // The game never waits for these. The short voices come first and the music last, so they do not fight over a slow line.
        // Without them the game plays its own, homemade sounds
        const phone = matchMedia('(pointer: coarse)').matches, bytes = file => get(file, 12).then(b => b.arrayBuffer());
        shoutFile = bytes('shout.mp3');
        caughtFile = shoutFile.catch(() => {}).then(() => bytes('caught.mp3'));
        themeFile = caughtFile.catch(() => {}).then(() => bytes(phone ? 'theme-small.mp3' : 'theme.mp3'));
        for (const file of [shoutFile, caughtFile, themeFile]) file.catch(() => {});
        await run(three); await run(game);
        if ('serviceWorker' in navigator) themeFile.catch(() => {}).then(() => navigator.serviceWorker.register(phone ? 'sw.js?small' : 'sw.js')).catch(() => {}); // last, so it does not compete with the game
    } catch (e) {
        console.error(e);
        box.classList.add('type', 'broken');
        document.getElementById('loader-line').textContent = 'Something cut the line';
        const again = document.getElementById('loader-again');
        again.hidden = false; again.onclick = () => location.reload();
    }
})();
