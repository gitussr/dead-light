
// ---------- Install as an app ----------
// Works when the game is served from a web address (https). Opened as a plain file, it is simply not offered
// (boot.js registers sw.js, which keeps the game on the device)
const installed = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
const appleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
let installPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; $('install-btn').hidden = false; });
addEventListener('appinstalled', () => { installPrompt = null; $('install-btn').hidden = true; });
if (appleTouch && !installed() && location.protocol === 'https:') $('install-btn').hidden = false; // Apple has no install prompt, only the Share menu
$('install-btn').onclick = async () => {
    if (!installPrompt) { showToast('TAP SHARE, THEN "ADD TO HOME SCREEN"', 5000); return; }
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null; $('install-btn').hidden = true; // a prompt works only once
};

// Everything is ready: the loader fades and the dark room behind it is there
$('loader').classList.add('gone');
setTimeout(() => $('loader').remove(), 1300);
