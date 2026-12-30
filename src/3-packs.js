// ---------- One floor at a time ----------
const packBuild = '@PACK_BUILD@'; // only replaced in the web build
let attemptedFloor = null;
const packName = id => packBuild[0] === '@' ? null : LEVELS[id]?.pack;
let delivery = null, unpacking = null, floorPack = null;

async function downloadPack(file, signal) {
    let pieces = [], have = 0, tag = null;
    for (let attempt = 1; ; attempt++) {
        const stop = new AbortController(), cancel = () => stop.abort();
        signal.addEventListener('abort', cancel);
        const before = have;
        let timer;
        const beat = () => { clearTimeout(timer); timer = setTimeout(cancel, Math.min(30000, 6000 + attempt * 4000)); };
        try {
            if (signal.aborted) throw Error('Left the lift');
            beat();
            const headers = tag && have ? { Range: 'bytes=' + have + '-', 'If-Range': tag } : {};
            const r = await fetch(file, { headers, signal: stop.signal, cache: 'no-cache' });
            if (!r.ok) throw Error(file + ' ' + r.status);
            if (r.status === 206) {
                if (!tag || !r.headers.get('Content-Range')?.startsWith('bytes ' + have + '-')) { tag = null; throw Error('Wrong part'); }
            } else { pieces = []; have = 0; }
            tag = r.headers.get('Content-Encoding') ? null : r.headers.get('ETag');
            if (tag?.startsWith('W/')) tag = null;
            const reader = r.body.getReader();
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                beat(); pieces.push(value); have += value.length;
            }
            return new Blob(pieces);
        } catch (e) {
            if (signal.aborted) throw e;
            if (tag && have > before) attempt = 1; // it comes in pieces, but it comes
            else if (attempt >= 4) throw e; // about four seconds, then the floor opens without it
        } finally {
            clearTimeout(timer); signal.removeEventListener('abort', cancel);
        }
        await new Promise(done => setTimeout(done, Math.min(8000, 300 * attempt * attempt)));
    }
}

// The same cache as sw.js, even on the first visit, before it takes control.
async function storePack(name, signal, ahead) {
    const file = 'packs/' + name + '.pack?v=' + packBuild;
    let cache;
    try {
        cache = await caches.open('dead-light-' + packBuild);
        const hit = await cache.match(file);
        if (hit) return hit.blob();
    } catch { if (ahead) return null; }
    const blob = await downloadPack(file, signal);
    if (signal.aborted) return null;
    try { await cache?.put(file, new Response(blob)); } catch { /* full: still playable */ }
    return blob;
}
function fetchPack(name, ahead = false) {
    if (delivery?.name === name) return delivery.job;
    delivery?.stop.abort();
    const stop = new AbortController(), job = storePack(name, stop.signal, ahead);
    delivery = { name, stop, job };
    job.finally(() => { if (delivery?.job === job) delivery = null; }).catch(() => {});
    return job;
}

// Read PCM directly. Browser decoders resample everything to the speakers, even at 96 kHz.
function unpackWave(bytes) {
    const view = new DataView(bytes), channels = view.getUint16(22, true), rate = view.getUint32(24, true);
    const frames = (bytes.byteLength - 44) / (channels * 2);
    if (view.getUint32(0) !== 0x52494646 || view.getUint16(20, true) !== 1 || view.getUint16(34, true) !== 16 ||
        view.getUint32(40, true) !== bytes.byteLength - 44 || !Number.isInteger(frames)) throw Error('Bad WAV');
    const buffer = audio.ctx.createBuffer(channels, frames, rate);
    for (let c = 0; c < channels; c++) {
        const data = buffer.getChannelData(c);
        for (let i = 0, j = 44 + 2 * c; i < frames; i++, j += 2 * channels) data[i] = view.getInt16(j, true) / 32768;
    }
    return buffer;
}
function freePack(pack) {
    for (const m of Object.values(pack.materials)) {
        m.dispose();
        m.map = m.normalMap = m.roughnessMap = null;
    }
    for (const t of pack.textures) { t.dispose(); t.image.close(); t.image = null; }
    pack.textures.length = 0;
    pack.sounds = {};
}
async function unpackFloor(pack, blob) {
    const check = () => { if (unpacking !== pack) throw Error('Left the lift'); };
    check();
    const start = 4 + new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0, true);
    const { version, decoded, surfaces, files } = JSON.parse(await blob.slice(4, start).text());
    if (version !== 1 || decoded >= 64000000) throw Error('Wrong pack');
    const part = name => {
        const [offset, length] = files[name];
        if (start + offset + length > blob.size) throw Error('Short pack');
        return blob.slice(start + offset, start + offset + length);
    };
    for (const [name, [tile, metalness]] of Object.entries(surfaces)) {
        const m = pack.materials[name] = new THREE.MeshStandardMaterial({ roughness: 1, metalness });
        m.userData.tile = tile;
        for (const [slot, kind] of [['map', 'colour'], ['normalMap', 'normal'], ['roughnessMap', 'rough']]) {
            check();
            const size = SMALL ? 512 : 1024;
            const image = await createImageBitmap(part(name + '-' + kind + '.png'), {
                imageOrientation: 'flipY', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high'
            });
            if (unpacking !== pack || image.width !== size || image.height !== size) { image.close(); throw Error('Picture unavailable'); }
            const t = m[slot] = new THREE.Texture(image);
            pack.textures.push(t);
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.anisotropy = SMALL ? 2 : 4; t.needsUpdate = true;
            renderer.initTexture(t);
            await new Promise(requestAnimationFrame); // one upload at a time
        }
    }
    let bytes = 0;
    for (const file of Object.keys(files)) {
        if (!file.endsWith('.wav')) continue;
        const raw = await part(file).arrayBuffer();
        check();
        const [, name, index] = /^(.+)-(\d+)\.wav$/.exec(file);
        const b = unpackWave(raw);
        bytes += b.length * b.numberOfChannels * 4;
        (pack.sounds[name] ||= [])[Number(index)] = b;
    }
    if (bytes !== decoded || !pack.sounds.bed) throw Error('Missing sounds');
    check();
}
// The next floor that has to be fetched, however far up it is: the earlier it starts, the shorter the ride
function fetchAhead(id) {
    const next = LEVELS.slice(id).find(l => l.pack);
    if (next && packBuild[0] !== '@' && next.pack !== floorPack?.name) fetchPack(next.pack, true).catch(() => {});
}
function loadFloorPack(name) {
    const pack = unpacking = { name, materials: {}, textures: [], sounds: {} };
    const timer = setTimeout(() => cancelPack(pack), 180000); // a slow line gets a long ride. A dead one gives up by itself, much sooner
    fetchPack(name).then(blob => unpackFloor(pack, blob)).then(() => {
        if (unpacking !== pack) return;
        unpacking = null;
        floorPack = pack;
        audio.usePack(pack.sounds);
    }).catch(() => cancelPack(pack)).finally(() => clearTimeout(timer));
}
function cancelPack(pack) {
    if (!pack || unpacking !== pack) return;
    unpacking = null;
    delivery?.stop.abort();
    freePack(pack);
}
function leavePack() {
    cancelPack(unpacking);
    if (!floorPack) return;
    audio.usePack(null);
    freePack(floorPack);
    floorPack = null;
}
