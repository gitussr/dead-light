// ---------- A little give in the fittings ----------
(() => {
    const title = $('title-screen'), gate = $('gate'), card = $('card');
    const screens = [...document.querySelectorAll('.overlay')], pages = screens.filter(s => s.classList.contains('page'));
    const reduce = matchMedia('(prefers-reduced-motion: reduce)'), coarse = matchMedia('(pointer: coarse)');
    const passive = { passive: true };
    let front, still, timer, frame, zero, pointer, x, y, layers = [], drift = [];

    function visible() {
        if (document.hidden) return null;
        if (!gate.classList.contains('gone')) return gate;
        const shown = s => !s.classList.contains('hidden');
        return pages.find(shown) || screens.find(s => s !== title && shown(s)) ||
            (shown(title) ? title : card.style.display === 'flex' && !card.classList.contains('leaving') ? card : null);
    }
    function pose(side, up, height) {
        return `perspective(1600px) translate(${side * height}px, ${up * height}px) rotateX(${-up * 2}deg) rotateY(${side * 2}deg)`;
    }
    function turn() {
        frame = 0;
        if (pointer) {
            x = pointer.clientX / innerWidth * 2 - 1;
            y = pointer.clientY / innerHeight * 2 - 1;
            if (front === title) { watchDoor(pointer); watchInstall(pointer); }
            pointer = null;
        }
        for (const movement of drift) movement.cancel();
        drift = [];
        for (const [el, height] of layers) el.style.transform = pose(x, y, height);
    }
    function point(e) {
        if (e.pointerType === 'touch') return;
        pointer = e;
        if (!frame) frame = requestAnimationFrame(turn);
    }
    function tilt(e) {
        if (e.beta == null || e.gamma == null) return;
        const angle = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
        if (!zero || zero.angle !== angle) { zero = { angle, beta: e.beta, gamma: e.gamma }; return; }
        const dx = (e.gamma - zero.gamma) / 25, dy = (e.beta - zero.beta) / 25;
        if (Math.abs(dx) + Math.abs(dy) < .08 && drift.length) return;
        x = clamp(dx * Math.cos(angle) + dy * Math.sin(angle), -1, 1);
        y = clamp(dy * Math.cos(angle) - dx * Math.sin(angle), -1, 1);
        if (!frame) frame = requestAnimationFrame(turn);
    }
    function hang(screen) {
        // The sign stands further out from the wall than the buttons
        for (const el of screen.querySelectorAll('.logo, .btn-row, .fusebox, .tag')) {
            const height = el.matches('.logo, .tag') ? 4 : 2;
            el.classList.add('depth');
            layers.push([el, height]);
            if (coarse.matches) {
                const keys = [[0, 0], [.55, -.35], [-.45, .45], [0, 0]].map(([u, v]) => ({ transform: pose(u, v, height), easing: 'ease-in-out' }));
                drift.push(el.animate(keys, { duration: 22000, delay: 400, iterations: Infinity }));
            }
        }
        if (!layers.length) return;
        addEventListener('pointermove', point, passive);
        // Never ask to use a sensor. If no readings arrive, the slow swing carries on
        if (coarse.matches && window.DeviceOrientationEvent && !DeviceOrientationEvent.requestPermission) {
            addEventListener('deviceorientation', tilt, passive);
        }
    }
    function change() {
        const screen = visible(), stopped = quiet();
        if (front === screen && still === stopped) return;
        clearInterval(timer);
        cancelAnimationFrame(frame);
        frame = 0; pointer = zero = null;
        removeEventListener('pointermove', point);
        removeEventListener('deviceorientation', tilt);
        for (const movement of drift) movement.cancel();
        for (const [el] of layers) { el.classList.remove('depth'); el.style.removeProperty('transform'); }
        layers = []; drift = [];
        front = screen; still = stopped;
        for (const s of [gate, card, ...screens]) {
            s.classList.toggle('asleep', document.hidden || s === title && screen !== title || s === card && screen !== card);
        }
        if (!front) return;
        if (!still) hang(front);
        if (front === title || front === $('pause-screen')) {
            if (still) requestAnimationFrame(() => { if (front === screen && still) moveThings(screen); });
            else timer = setInterval(() => moveThings(screen), 50);
        }
    }
    const watch = new MutationObserver(change);
    for (const el of [document.body, gate, ...screens]) watch.observe(el, { attributeFilter: ['class'] });
    watch.observe(card, { attributeFilter: ['class', 'style'] });
    document.addEventListener('visibilitychange', change, passive);
    reduce.addEventListener('change', change, passive);
    change();
})();
