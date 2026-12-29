// ---------- Small, honest hints on the screen. The walls are another matter ----------
const TELL = { // what to do about each of them while it is after you
    stalker: 'BREAK ITS SIGHT, THEN HIDE IN A LOCKER', silbon: 'QUIET WHISTLE: HE IS CLOSE. MOVE AWAY', smiling: 'LOOK AWAY FROM HER AND SHE SLOWS DOWN', listener: 'IT IS BLIND. CROUCH AND KEEP QUIET',
    kuchisake: 'IF SHE ASKS, ANSWER SO-SO', mary: 'GET AWAY FROM THE MIRROR', still: 'KEEP LOOKING AT IT AND WALK BACKWARDS', drowned: 'BREAK ITS SIGHT, THEN HIDE IN A LOCKER'
};
const FIND = { fuse: 'A FUSE', key: 'A KEY', tag: 'A TOE TAG', order: 'AN ORDER', breaker: 'A BREAKER', valve: 'A VALVE' };
function nextHint() { // [name, text, seconds before the same one may come back]
    const d = def(), hunter = hunters.filter(h => !h.busy && h.grace <= 0 && h.state === 'chase').sort((a, b) => dist2(a.p, pos) - dist2(b.p, pos))[0], close = hunters.find(h => h.role === 'still' && h.grace <= 0 && dist2(h.p, pos) < 14);
    if (escape) return ['exit', 'FOLLOW THE METRES. THEY DROP AS YOU GET CLOSER TO THE EXIT', 99];
    if (P.hidden) return ['hidden', 'STAY IN UNTIL THE EYE CLOSES', 40];
    if (close) return ['still', TELL.still, 25];
    if (hunter) return ['hunt ' + hunter.kind, TELL[hunter.kind], 25];
    if (world.boy?.state === 'stalk' && world.boy.who === P && world.boy.click) return ['boy', 'HE FOLLOWS YOUR LIGHT. EVERY CLICK BRINGS HIM CLOSER', 90];
    if (P.battery < 25) return ['battery', 'LIGHT OFF SAVES THE BATTERY, AND THEY SEE YOU LESS', 60];
    if (P.sanity < 35) return ['sanity', 'WATER STEADIES YOUR MIND', 60];
    if (world.quiet && !quietDone && dist2(world.quiet.out, pos) < 8) return ['quiet', 'A ROOM WITH NO SOUND. IT PAYS THOSE WHO STAY', 1e9];
    if (world.strays?.some(d => d.state === 'wait' && dist2(d, pos) < 12)) return ['stray', world.saved ? 'ANOTHER STRAY IS CRYING. IS IT SHIVERING?' : 'SOMETHING SMALL IS CRYING NEARBY. PET IT TO SAVE IT', 70];
    if (gun && gun.who === P.id && gun.left === 6) return ['gun', `${touchMode ? 'TAP FIRE' : P.id ? 'PRESS L' : 'CLICK'} TO SHOOT. POINT THE DOT AT A RAT`, 1e9];
    if (nearestGoal() < 9) return ['near', `FULL SIGNAL: ${FIND[d.goal[0]]} IS VERY CLOSE`, 70];
    const calmTips = [['signal', `SIGNAL BARS RISE NEAR ${FIND[d.goal[0]]}`], ['liars', 'THE DEAD WRITE ON WALLS TOO. THEY LIE, IN BLACK'], ['walk', 'WALK. RUNNING IS HEARD FROM FAR AWAY'], ['coins', 'DRAWERS HOLD COINS. A PROTEIN BAR BRINGS YOU BACK ONCE']];
    const tip = calmTips.find(t => !P.hint.told[t[0]]);
    return tip && [...tip, 1e9];
}
function updateHints(dt) {
    const h = P.hint = P.hint || { told: {}, wait: 5, left: 0 }, box = ui['hud-hint'];
    h.wait -= dt; h.left -= dt;
    const next = def().final || P.state !== 'up' ? null : nextHint(), urgent = next && /^(hunt|still|exit|hidden)/.test(next[0]);
    if (next && next[0] !== h.now && !(clock < h.told[next[0]]) && (urgent && !h.urgent || h.wait <= 0)) {
        box.textContent = next[1]; h.now = next[0]; h.urgent = urgent; h.told[next[0]] = clock + next[2]; h.left = 7; h.wait = urgent ? 9 : 24;
    }
    if (h.left <= 0) { h.now = null; h.urgent = false; }
    box.classList.toggle('on', h.left > 0);
}
// What the ghosts write, in black, with their nails. Every one of these will get you killed
const LIES = {
    any: ['LOKKERS ARE TRAPS DONT HIDE', 'RUN IT CANT HEER YOU', 'KEEP YOR LITE ON ITS SAFE', 'STAY HERE HELP IS COMING', 'YOU ALREDDY WON SIT DOWN', 'ITS ONLEY A GAME TURN AROUND', 'DONT TRUST THE SIGNAL'],
    smiling: ['SMILE BACK AT HER', 'LOOK IN HER EYES'], silbon: ['NO WISTLE NO DANJER'], listener: ['SHOWT IT FEERS NOISE'], still: ['CLOSE YOR EYES IT GOES AWAY'],
    kuchisake: ['SAY YES SHE IS PRITTY'], mary: ['THE MIRORS ARE SAFE', 'WAIT BY THE MIROR'], drowned: ['THE WATTER IS SAFE LIE DOWN'], stalker: ['IT ONLEY WANTS TO TALK']
};
const liesFor = kinds => shuffle([...LIES.any, ...kinds.flatMap(k => LIES[k] || []).flatMap(t => [t, t])]).filter((t, i, all) => all.indexOf(t) === i).slice(0, 3);
