
// ---------- Install as an app ----------
// Works when the game is served from a web address (https). Opened as a plain file, it is simply not offered
// (boot.js registers sw.js, which keeps the game on the device)
const installed = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
const appleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const appleMac = !appleTouch && /Macintosh/.test(navigator.userAgent) && /Version\/(1[7-9]|[2-9]\d)[\d.]* Safari/.test(navigator.userAgent);
const byHand = location.protocol !== 'https:' || installed() ? null // these browsers have no install prompt, only a menu
    : appleTouch ? 'TAP SHARE, THEN "ADD TO HOME SCREEN"' : appleMac ? 'OPEN THE FILE MENU, THEN "ADD TO DOCK"' : /Android.*Firefox/.test(navigator.userAgent) ? 'OPEN THE MENU, THEN "INSTALL" OR "ADD TO HOME SCREEN"' : null;
const LURE = `LET IT INTO YOUR ${matchMedia('(pointer: coarse)').matches ? 'PHONE' : 'COMPUTER'}`, LURE_SUB = 'Install the game. Plays offline, full screen';
let installPrompt = null;
function lure(title = LURE, sub = LURE_SUB, coming = false) { $('install-title').textContent = title; $('install-sub').textContent = sub; $('install-btn').classList.toggle('coming', coming); }
function offerInstall(e) { e.preventDefault(); installPrompt = e; lure(); $('install-btn').hidden = false; }
addEventListener('beforeinstallprompt', offerInstall);
addEventListener('appinstalled', () => { installPrompt = null; $('install-btn').hidden = false; lure('IT LIVES HERE NOW', 'Installed. Open it from your apps'); setTimeout(() => { if (!installPrompt) $('install-btn').hidden = true; }, 6000); });
lure();
if (window.earlyInstall) offerInstall(window.earlyInstall); else if (byHand) $('install-btn').hidden = false;
$('install-btn').onclick = async () => {
    if (!installPrompt) { if (byHand) { lure('IT NEEDS YOUR HELP', byHand, true); setTimeout(lure, 9000); } return; }
    const ask = installPrompt; installPrompt = null; // a prompt works only once
    lure('OPEN THE DOOR', 'Your browser is asking. Say yes', true);
    ask.prompt();
    const { outcome } = await ask.userChoice;
    if (outcome === 'accepted') lure('IT IS COMING IN', 'Installing', true);
    else { lure('IT WILL WAIT', 'Reload the page to install it later'); setTimeout(() => { if (!installPrompt) $('install-btn').hidden = true; }, 5000); }
};
addEventListener('pointermove', e => { // it watches the pointer
    if (calm || gameState !== 'title' || $('install-btn').hidden) return;
    const b = $('install-btn').querySelector('svg').getBoundingClientRect(), dx = e.clientX - b.x - b.width / 2, dy = e.clientY - b.y - b.height * 0.42, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l / 60);
    $('install-btn').querySelector('.pupils').setAttribute('transform', `translate(${(dx / l * 2.6 * k).toFixed(2)} ${(dy / l * 2 * k).toFixed(2)})`);
});

// Everything is ready: the loader fades and the dark room behind it is there
$('loader').classList.add('gone');
setTimeout(() => $('loader').remove(), 1300);
// The last tube on the ceiling tries, burns, and dies. Then a torch rolls in. A tap or a key goes straight to the torch
function gateReady() { if ($('gate').classList.contains('ready')) return; $('gate').classList.add('ready'); $('gate-btn').focus({ preventScroll: true, focusVisible: false }); }
if (quiet()) gateReady(); else setTimeout(() => { $('gate').classList.add('on'); setTimeout(gateReady, 4900); }, 700);
$('gate').addEventListener('click', gateReady); addEventListener('keydown', e => { if (!$('gate').classList.contains('ready')) { e.preventDefault(); gateReady(); } }); // the same key must not press the torch too, or nobody would see the 18+ note
