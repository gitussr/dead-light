// The web version comes in parts, so the player sees the loader at once and how far along it is.
// A download that goes quiet for a while is dropped and asked for again
const SIZES = {/*SIZES*/};
let themeFile = null, caughtFile = null; // the title music and the voice clip, which nobody has to wait for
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
    const wait = ms => new Promise(r => setTimeout(r, ms));
    async function get(file, tries = 6) {
        for (let n = 1; ; n++) {
            const stop = new AbortController(), parts = [];
            let quiet = 0;
            const beat = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(), 5000); };
            try {
                beat();
                const answer = await fetch(file, { signal: stop.signal });
                if (!answer.ok) throw new Error(file + ' ' + answer.status);
                had[file] = 0;
                for (const reader = answer.body.getReader(); ;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    beat(); parts.push(value);
                    if (file in SIZES) { had[file] += value.length; show(); }
                }
                clearTimeout(quiet);
                return new Blob(parts);
            } catch (e) {
                clearTimeout(quiet);
                if (n >= tries) throw e;
                await wait(300 * n);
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
        caughtFile = get('caught.mp3').then(b => b.arrayBuffer());
        caughtFile.catch(() => {});
        themeFile = get('theme.mp3').then(b => b.arrayBuffer());
        themeFile.catch(() => {});
        await run(three); await run(game);
        if ('serviceWorker' in navigator) themeFile.catch(() => {}).then(() => navigator.serviceWorker.register('sw.js')).catch(() => {}); // last, so it does not compete with the game
    } catch (e) {
        console.error(e);
        box.classList.add('type', 'broken');
        document.getElementById('loader-line').textContent = 'Something cut the line';
        const again = document.getElementById('loader-again');
        again.hidden = false; again.onclick = () => location.reload();
    }
})();
