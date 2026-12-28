// ---------- The page with every floor: an open or a closed padlock on each ----------
function padlock(open) { // the shackle of an open one has swung up and out
    return `<svg viewBox="0 0 40 48" aria-hidden="true"><path d="${open ? 'M11 23V12a8 8 0 0 1 16 0v3' : 'M11 23V14a9 9 0 0 1 18 0v9'}"${open ? ' transform="rotate(-14 11 23)"' : ''} fill="none" stroke="currentColor" stroke-width="4.500" stroke-linecap="round"/><rect x="5" y="22" width="30" height="23" rx="3" fill="currentColor"/><path d="M20 29a3.400 3.400 0 0 1 1.800 6.200L23 40h-6l1.200-4.800A3.400 3.400 0 0 1 20 29z" fill="#120304"/></svg>`;
}
function listFloors() {
    const tile = (l, open, note, go) => {
        const b = document.createElement('button'), text = document.createElement('span'), add = (tag, words) => { const e = document.createElement(tag); e.textContent = words; text.append(e); };
        b.className = open ? 'open' : 'locked'; b.disabled = !open; b.innerHTML = padlock(open);
        add('small', l.floor); add('b', l.name); add('em', note); b.append(text);
        if (open) b.onclick = () => { closeFloors(); go(); };
        return b;
    };
    $('level-select').replaceChildren(
        ...LEVELS.map((l, i) => tile(l, i <= unlocked, i < unlocked ? 'Open. You got out' : i === unlocked ? 'Open. Play it' : `Locked. Get out of ${LEVELS[i - 1].name} first`, () => start(i, true))),
        tile({ floor: 'NO WAY OUT', name: 'ENDLESS MAZE' }, true, 'Always open', () => start('endless', true)));
    $('floors-count').textContent = `${unlocked + 1} open · ${LEVELS.length - unlocked - 1} locked`;
}
function openFloors() { listFloors(); $('floors-screen').classList.remove('hidden'); $('floors-screen').scrollTop = 0; $('level-select').querySelectorAll('.open')[unlocked].focus({ preventScroll: true }); }
function closeFloors() { if ($('floors-screen').classList.contains('hidden')) return; $('floors-screen').classList.add('hidden'); $('floors-btn').focus({ preventScroll: true }); }
$('floors-btn').onclick = openFloors;
$('floors-back').onclick = closeFloors;
addEventListener('keydown', e => { if (e.code === 'Escape') closeFloors(); });
