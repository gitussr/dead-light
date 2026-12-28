// ---------- The pages behind the title. Floors has an open or a closed padlock on each floor ----------
function padlock(open) { // the shackle of an open one has swung up and out
    return `<svg viewBox="0 0 40 48" aria-hidden="true"><path d="${open ? 'M11 23V12a8 8 0 0 1 16 0v3' : 'M11 23V14a9 9 0 0 1 18 0v9'}"${open ? ' transform="rotate(-14 11 23)"' : ''} fill="none" stroke="currentColor" stroke-width="4.500" stroke-linecap="round"/><rect x="5" y="22" width="30" height="23" rx="3" fill="currentColor"/><path d="M20 29a3.400 3.400 0 0 1 1.800 6.200L23 40h-6l1.200-4.800A3.400 3.400 0 0 1 20 29z" fill="#120304"/></svg>`;
}
function listFloors() { // the panel of a lift: a round button for every floor, lit if it will take you there
    const tile = (l, sign, state, note, go) => {
        const b = document.createElement('button'), knob = document.createElement('span'), text = document.createElement('span'), open = state !== 'locked', add = (tag, words) => { const e = document.createElement(tag); e.textContent = words; text.append(e); };
        b.className = `cell ${state}`; b.disabled = !open; knob.className = 'knob'; knob.textContent = sign; knob.ariaHidden = 'true';
        add('small', l.floor); add('b', l.name); add('em', note); text.className = 'where';
        b.innerHTML = padlock(open); b.prepend(knob, text);
        if (open) b.onclick = () => { closePage(); go(); };
        return b;
    };
    $('level-select').replaceChildren(
        ...LEVELS.map((l, i) => tile(l, l.sign, i < unlocked ? 'open' : i === unlocked ? 'open here' : 'locked', i < unlocked ? 'You got out' : i === unlocked ? 'You are here' : `Opens after ${LEVELS[i - 1].name}`, () => start(i, true))),
        tile({ floor: 'NO WAY OUT', name: 'ENDLESS MAZE' }, '∞', 'open', 'Always open', () => start('endless', true)));
}
// Floors, options and how to play each open on top of the title. BACK or Escape goes back
let pageFrom = null;
function closePage() { const page = document.querySelector('.page:not(.hidden)'); if (!page) return; page.classList.add('hidden'); pageFrom?.focus({ preventScroll: true, focusVisible: false }); }
document.querySelectorAll('[data-page]').forEach(b => {
    b.onclick = () => { const page = $(b.dataset.page); if (page.id === 'floors-screen') listFloors(); pageFrom = b; page.classList.remove('hidden'); page.scrollTop = 0; page.querySelector('.page-back').focus({ preventScroll: true, focusVisible: false }); };
});
document.querySelectorAll('.page-back').forEach(b => { b.onclick = closePage; });
addEventListener('keydown', e => { if (e.code === 'Escape') closePage(); });
// ---------- The fuse box: the options ----------
function setMusic(on) { audio.musicOn = on; store.set('music', on ? '1' : '0'); $('music-box').checked = on; }
function setLines(on) { $('scanlines').classList.toggle('off', !on); store.set('lines', on ? '1' : '0'); $('lines-box').checked = on; }
function showVolume() { // a row of lamps, and a face that opens its mouth
    const v = Math.round(audio.volume * 100), box = document.querySelector('.fuse.volume');
    box.style.setProperty('--v', v / 100); $('vol-num').textContent = v;
    $('vol-word').textContent = v === 0 ? 'You will not hear them coming' : v < 35 ? 'A whisper' : v < 75 ? 'They are in the next room' : 'They are right behind you';
    box.querySelectorAll('.lamps i').forEach((lamp, i, all) => lamp.classList.toggle('on', v > i / all.length * 100));
}
$('music-box').onchange = e => setMusic(e.target.checked);
$('lines-box').onchange = e => setLines(e.target.checked);
document.querySelectorAll('.lever').forEach(l => l.addEventListener('change', () => audio.play('locker', { vol: 0.35, rate: 1.6 })));
document.querySelector('.fuse.volume input').addEventListener('change', () => audio.play('bones', { vol: 0.5, rate: 0.7 })); // so you hear how loud it is
setMusic(audio.musicOn); setLines(store.get('lines', '1') !== '0'); showVolume();
