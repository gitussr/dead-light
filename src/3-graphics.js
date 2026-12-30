// ---------- Renderer and the VHS post effect ----------
const BASE_FOV = 72, RUN_FOV = 82;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050807);
scene.fog = new THREE.FogExp2(0x050807, 0.056);

const renderer = new THREE.WebGLRenderer({ canvas: $('game-canvas') });
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.2 : 1.5)); // phones have many small pixels and a small graphics chip
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;

const Target = renderer.capabilities.isWebGL2 ? THREE.WebGLMultisampleRenderTarget : THREE.WebGLRenderTarget;
const target = new Target(4, 4);
const postMat = new THREE.ShaderMaterial({
    depthTest: false,
    uniforms: {
        tex: { value: target.texture }, time: { value: 0 }, glitch: { value: 0 }, warp: { value: 0 },
        desat: { value: 0 }, fade: { value: 0 }, white: { value: 0 }, red: { value: 0 }
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tex;
        uniform float time, glitch, warp, desat, fade, white, red;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
            vec2 uv = vUv;
            uv += warp * 0.014 * vec2(sin(uv.y * 9.0 + time * 1.7), cos(uv.x * 7.0 + time * 1.3));
            float band = floor(uv.y * 26.0);
            float jump = step(1.0 - glitch * 0.6, hash(vec2(band, floor(time * 14.0))));
            uv.x += jump * (hash(vec2(band, floor(time * 9.0))) - 0.5) * 0.28 * glitch;
            uv = clamp(uv, 0.001, 0.999);
            vec2 away = (uv - 0.5) * (0.004 + 0.012 * warp + 0.045 * glitch);
            vec3 c = vec3(texture2D(tex, uv + away).r, texture2D(tex, uv).g, texture2D(tex, uv - away).b);
            float grey = dot(c, vec3(0.3, 0.59, 0.11));
            c = mix(c, vec3(grey), desat);
            c = mix(c, vec3(grey * 1.4, grey * 0.2, grey * 0.16), red);
            c += (hash(uv * 900.0 + fract(time) * 61.0) - 0.5) * (0.05 + 0.3 * glitch);
            c = mix(c, vec3(0.0), fade);
            c = mix(c, vec3(1.0), white);
            gl_FragColor = vec4(c, 1.0);
        }`
});
const postScene = new THREE.Scene();
const postCam = new THREE.Camera();
const postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
postQuad.frustumCulled = false;
postScene.add(postQuad);

const bufferSize = new THREE.Vector2();
const dustLight = { from: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3(0, 0, -1) }, power: { value: 0 } }; // the torch, as the dust sees it
const NIGHT = new THREE.Color(0x5b86e6), dayColor = new THREE.Color();
let detail = 1; // share of full resolution, lowered by itself on slow computers
function draw(time) {
    const u = postMat.uniforms, w = innerWidth / team.length;
    u.time.value = time % 1000;
    team.forEach((p, i) => {
        usePlayer(p);
        aimLamps();
        if (world?.follows) world.follows.position.set(pos.x, 0, pos.z);
        dustLight.from.value.copy(flashlight.position); dustLight.dir.value.copy(flashlight.target.position).sub(flashlight.position).normalize();
        dustLight.power.value = Math.min(1, flashlight.intensity / 2.6);
        for (const q of team) q.body.visible = q !== p; // you never see your own body
        monsterGlow.intensity = p.glow ? p.glow.power : 0;
        if (p.glow) { monsterGlow.position.set(p.glow.x, p.glow.y, p.glow.z); monsterGlow.color.set(p.glow.color || 0xff2020); monsterGlow.distance = p.glow.range || 7; }
        for (const k in fx) u[k].value = k === 'glitch' && calm ? fx.glitch * 0.35 : fx[k];
        if (p.gloom) for (const l of lamps) l.intensity *= 1 - p.gloom; // one player's lights can fail alone
        // Eyes that are used to the dark see a little, in blue, and it costs nothing but nerve
        const eyes = p.eyes || 0, day = ambientLight.intensity; dayColor.copy(ambientLight.color); ambientLight.color.lerp(NIGHT, eyes * 0.85); ambientLight.intensity = day * (1 - (p.gloom || 0)) + (0.4 - Math.min(0.35, day) * 0.4) * eyes;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        ambientLight.intensity = day; ambientLight.color.copy(dayColor);
        renderer.setViewport(i * w, 0, w, innerHeight);
        renderer.setScissor(i * w, 0, w, innerHeight); // without this, drawing player 2 wipes player 1's half
        renderer.setScissorTest(true);
        renderer.render(postScene, postCam);
    });
}
function resize() {
    renderer.setSize(innerWidth, innerHeight);
    renderer.getDrawingBufferSize(bufferSize);
    target.setSize(Math.floor(bufferSize.x / team.length * detail), Math.floor(bufferSize.y * detail));
    for (const p of team) { p.cam.aspect = innerWidth / team.length / innerHeight; p.cam.updateProjectionMatrix(); }
}

// The number of lights never changes: adding or removing one makes Three.js recompile every material
const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
scene.add(ambientLight);
function makePlayer(id) {
    const cam = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.05, 160);
    cam.rotation.order = 'YXZ'; // turn first, then tilt, so looking around never rolls the view
    const torch = new THREE.SpotLight(0xfff4dc, 3.3, 60, Math.PI / 5.6, 0.5, 1.05);
    torch.position.set(0.25, -0.2, 0);
    torch.castShadow = true;
    torch.shadow.mapSize.set(1024, 1024);
    torch.shadow.bias = -0.002;
    cam.add(torch, torch.target);
    scene.add(cam);
    let view = $('view' + id);
    if (!view) { view = $('view0').cloneNode(true); view.id = 'view' + id; view.style.display = 'none'; $('view0').after(view); }
    const ui = {};
    view.querySelectorAll('[data-ui]').forEach(e => { ui[e.dataset.ui] = e; });
    // What the other player sees: a survivor in a yellow raincoat
    const body = new THREE.Group(), coat = new THREE.MeshStandardMaterial({ color: id ? 0x2f6f9f : 0xc9a227, roughness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: 0x1c2430, roughness: 0.9 }), face = new THREE.MeshStandardMaterial({ color: 0xb58a6c, roughness: 0.8 });
    const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.userData.shared = true; body.add(m); return m; };
    put(new THREE.CylinderGeometry(0.19, 0.33, 0.95, 14), coat, 0, 1.0, 0); put(new THREE.SphereGeometry(0.2, 14, 10), coat, 0, 1.42, 0).scale.y = 0.6;
    put(new THREE.SphereGeometry(0.15, 14, 12), coat, 0, 1.62, 0.02); put(new THREE.SphereGeometry(0.115, 14, 12), face, 0, 1.6, -0.06);
    for (const s of [-1, 1]) { put(new THREE.CylinderGeometry(0.075, 0.065, 0.6, 8), dark, s * 0.11, 0.3, 0); const a = put(new THREE.CylinderGeometry(0.06, 0.05, 0.62, 8), coat, s * 0.27, 1.12, -0.12); a.rotation.set(0.6, 0, s * 0.18); }
    scene.add(body);
    body.visible = false;
    return { id, cam, torch, view, ui, body, fx: { glitch: 0, warp: 0, desat: 0, fade: 0, white: 0, red: 0 } };
}
const everyone = [makePlayer(0), makePlayer(1)];
let team = [everyone[0]];
// The player whose turn it is. Everything below reads these, so call usePlayer() first
let P, pos, fx, camera, flashlight, ui;
function usePlayer(p) { P = p; pos = p.cam.position; fx = p.fx; camera = p.cam; flashlight = p.torch; ui = p.ui; }
usePlayer(everyone[0]);
function setTeam(n) {
    team = everyone.slice(0, n);
    everyone.forEach((p, i) => { p.torch.visible = i < n; p.view.style.display = i < n ? '' : 'none'; p.body.visible = false; });
    document.body.classList.toggle('two', n > 1);
    resize();
}
const lamps = Array.from({ length: 6 }, () => { const l = new THREE.PointLight(0xffffff, 0, 12); scene.add(l); return l; });
const monsterGlow = new THREE.PointLight(0xff2020, 0, 7);
scene.add(monsterGlow);

// ---------- Textures and materials ----------
// share: how much of its full size it is really painted at. A phone gets less of the big ones
function canvasTexture(w, h, paint, share = 1) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = w * share; c.height = h * share;
    if (g) { g.scale(share, share); paint(g, w, h); } // a phone that is out of memory gives no paint. Then it stays blank, and the game goes on
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
}
function grime(g, w, h, n = 5000) {
    for (let i = 0; i < n; i++) {
        g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.05)';
        g.fillRect(Math.random() * w, Math.random() * h, rand(1, 4), rand(1, 4));
    }
}
function stains(g, w, n, color) {
    for (let i = 0; i < n; i++) {
        const x = rand(0, w), y = rand(0, w * 0.6), r = rand(14, 50);
        const s = g.createRadialGradient(x, y, 0, x, y, r);
        s.addColorStop(0, color); s.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = s;
        g.fillRect(x - r, y - r, r * 2, r * 2);
        g.fillRect(x - 3, y, rand(2, 6), rand(20, 90));
    }
}
// tile = how many metres one copy of the texture covers
function surface(tile, paint, extra = {}) {
    const m = new THREE.MeshStandardMaterial({ map: canvasTexture(256, 256, paint), roughness: 0.95, ...extra });
    m.userData.tile = tile;
    return m;
}
const plain = base => (g, w) => { g.fillStyle = base; g.fillRect(0, 0, w, w); grime(g, w, w); g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 3; g.strokeRect(0, 0, w, w); };
const tiled = (base, line, n) => (g, w) => {
    g.fillStyle = base; g.fillRect(0, 0, w, w); grime(g, w, w, 1200);
    g.strokeStyle = line; g.lineWidth = 2;
    for (let i = 0; i <= n; i++) { const p = i * w / n; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, w); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
};
const MAT = {
    concrete: surface(3.5, plain('#7d8a83')),
    crate: surface(2.4, plain('#8a6a45')),
    ground: surface(4, plain('#5b645f')),
    wallpaper: surface(3, (g, w) => {
        g.fillStyle = '#b9a550'; g.fillRect(0, 0, w, w);
        g.fillStyle = 'rgba(120,98,30,0.28)';
        for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 14, w);
        g.strokeStyle = 'rgba(95,76,22,0.4)'; g.lineWidth = 2;
        for (let x = 16; x < w; x += 32) for (let y = 0; y < w; y += 24) { g.beginPath(); g.moveTo(x - 6, y + 8); g.lineTo(x, y); g.lineTo(x + 6, y + 8); g.stroke(); }
        grime(g, w, w, 2500); stains(g, w, 5, 'rgba(70,48,10,0.3)');
        g.fillStyle = '#6d5d2a'; g.fillRect(0, w - 14, w, 14);
    }),
    carpet: surface(3, (g, w) => { g.fillStyle = '#85743c'; g.fillRect(0, 0, w, w); grime(g, w, w, 14000); stains(g, w, 4, 'rgba(40,30,8,0.35)'); }),
    ceiling: surface(2.5, tiled('#b7b08c', 'rgba(60,54,30,0.7)', 2)),
    rust: surface(2.6, (g, w) => { plain('#54483f')(g, w); stains(g, w, 9, 'rgba(120,52,16,0.4)'); }),
    pipe: new THREE.MeshStandardMaterial({ color: 0x5f4a3a, roughness: 0.6, metalness: 0.35 }),
    grate: surface(1.6, tiled('#3a3a38', 'rgba(0,0,0,0.75)', 8)),
    pool: surface(2, tiled('#cfe6e2', 'rgba(70,120,120,0.55)', 8), { roughness: 0.35 }),
    ward: surface(3.2, (g, w) => {
        g.fillStyle = '#a7a08c'; g.fillRect(0, 0, w, w); g.fillStyle = '#4e6257'; g.fillRect(0, w * 0.55, w, w * 0.45);
        grime(g, w, w); stains(g, w, 5, 'rgba(110,8,8,0.55)');
    }),
    wardFloor: surface(2, (g, w) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#7a7a70' : '#3d423d'; g.fillRect(i * w / 4, j * w / 4, w / 4, w / 4); } grime(g, w, w); }),
    locker: new THREE.MeshStandardMaterial({ color: 0x4b5f5a, roughness: 0.6, metalness: 0.3 }),
    web: new THREE.MeshStandardMaterial({ map: canvasTexture(512, 512, (g, w) => { // the hub is the bottom left corner, threads fan out from it
        const spokes = Array.from({ length: 9 }, (_, i) => ({ a: i / 8 * Math.PI / 2, r: w * (i % 8 ? rand(0.68, 0.96) : 0.99) }));
        const at = (s, r) => [Math.cos(s.a) * r, w - Math.sin(s.a) * r];
        const haze = g.createRadialGradient(0, w, 0, 0, w, w * 0.75); haze.addColorStop(0, 'rgba(225,225,215,0.42)'); haze.addColorStop(1, 'rgba(225,225,215,0)');
        g.fillStyle = haze; g.fillRect(0, 0, w, w); g.lineCap = 'round';
        for (const s of spokes) { g.strokeStyle = 'rgba(238,238,230,0.9)'; g.lineWidth = rand(2, 3.6); g.beginPath(); g.moveTo(0, w); g.lineTo(...at(s, s.r)); g.stroke(); }
        for (let r = 34; r < w * 0.92; r += rand(20, 36)) for (let i = 0; i < 8; i++) {
            const a = spokes[i], b = spokes[i + 1];
            if (r > Math.min(a.r, b.r) || Math.random() < 0.13) continue; // torn here and there
            g.strokeStyle = `rgba(238,238,230,${rand(0.45, 0.85)})`; g.lineWidth = rand(1.4, 2.6);
            g.beginPath(); g.moveTo(...at(a, r)); g.quadraticCurveTo(...at({ a: (a.a + b.a) / 2 }, r * 0.88), ...at(b, r + rand(-5, 5))); g.stroke();
        }
        for (let i = 0; i < 40; i++) { const s = pick(spokes); g.fillStyle = 'rgba(210,205,190,0.7)'; g.beginPath(); g.arc(...at(s, rand(20, s.r)), rand(1.5, 4.5), 0, 7); g.fill(); } // caught dust
    }), color: 0xd8d8cc, emissive: 0x1c1c18, roughness: 1, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0b0d0c, roughness: 1 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8b9391, roughness: 0.45, metalness: 0.4 }),
    rustMetal: surface(0.4, (g, w) => { plain('#6b5a4c')(g, w); stains(g, w, 14, 'rgba(150,62,14,0.75)'); stains(g, w, 6, 'rgba(40,20,8,0.7)'); }, { metalness: 0.45, roughness: 0.75 }),
    redPaint: new THREE.MeshStandardMaterial({ color: 0xa3201a, roughness: 0.5 })
};
MAT.web.onBeforeCompile = s => { // threads catch the light from any side, so they never turn black seen edge on
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vViewPosition); vec3 geometryNormal = normal;');
};

