'use strict';
/* Sonoverse: every song the user has heard is a planet, every artist a sun, and all of them one galaxy.
   The app counts the plays; this page turns them into places, flies the camera and answers the pointer.
   sono-gl.js draws it. Nothing here runs or takes up any graphics memory until Sonoverse is opened. */

const Sono = (() => {
  const REACH = 6000, VIEW = Math.tan(19 * Math.PI / 180), DAY = 864e5;   // the galaxy's radius; half the camera's view
  const GROWS = [0, 5, 15, 40, 100], NAMES = ['Rock', 'Air', 'Life', 'Rings', 'Gold'], GAINS = ['', 'air and clouds', 'life and a moon', 'rings and city lights', 'gold'];
  const RADII = [.34, .44, .56, .68, .80], KINDS = ['rock', 'ocean', 'lava', 'ice', 'desert', 'storm', 'forest', 'neon', 'cosmic'];
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], size = a => Math.hypot(...a), unit = a => { const l = size(a) || 1; return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], blend = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const smooth = (v, a, b) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); }, ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  /** Numbers that are always the same for the same name. */
  const dice = (name, k = 0) => { let h = 2166136261 ^ k * 7919; for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };

  let data = { songs: [], links: [], now: null }, stars = [], planets = new Map(), links = [];
  /** What everything turns around. It behaves like a sun without planets, but no song belongs to it. */
  const heart = { key: 'heart', name: 'Black hole', planets: [], plays: 0, hue: [1, .70, .42], pos: [0, 0, 0], edge: 14, lean: 0, turn: 0, heart: true };
  let failed = false, cosmos = null, canvas = null, hud = null, coming = null, field = {}, state = 'shut', auto = false, visit = null, real = {}, freed = 0;
  let level = 'galaxy', focus = null, cam = { at: [0, 0, 0], yaw: .5, pitch: .62, dist: 11500 }, flight = null, spin = [0, 0], shift = [0, 0], want = [0, 0];
  let clockOf = 0, last = 0, moved = 0, held = null, hovered = null, peek = null, comet = null, bursts = [], fog = { is: 0, run: 0, air: [.5, .6, .8] }, scale = 1, pace = 16, tour = null, wave = 0, still = false, jump = null, mouse = null, pull = 0;

  /* ---------- the songs, as places ---------- */

  const firstArtist = a => { const p = a.split(/,\s*/); return p.length > 1 && /^the\b/i.test(p[1]) ? p[0] + ', ' + p[1] : p[0]; };
  const stageOf = plays => GROWS.findLastIndex(g => Math.max(plays, 1) >= g || !g);
  /** How forgotten a song is: dust after a month without a play, all of it after three. A play takes a part away at once. */
  const neglect = s => { const days = (Date.now() - s.last) / DAY; return Math.max(s.scar || 0, clamp((days - 30) / 60)); };
  const WORDS = { ocean: /sea|wave|ocean|reef|fish|kelp|water|coast|beach|lake|river|ship|harbour|lighthouse|island|tide|drown/g, lava: /lava|fire|flame|volcan|erupt|ember|bonfire|burn|smoke|ash|crater/g, ice: /snow|\bice|frost|frozen|winter|glacier|berg|icicle|crevasse/g, storm: /storm|lightning|bolt|rain|mammatus|thunder|supercell|cloud/g, desert: /desert|dune|sand|canyon|prairie|dust|salt|gorge|ridge/g, forest: /forest|tree|pine|moss|blossom|wood|leaves|fern|palm|poppy|flower|field|garden/g, neon: /neon|street|city|motorway|tunnel|metro|skyline|concert|funfair|carousel|lantern|crane|bottle|room/g, cosmic: /star|galax|nebula|aurora|moon|eclipse|orbit|space|sky/g };
  let library = null;

  /** The colours come from the cover and the ground from the song's Divinity world, when it has one. */
  async function dress(p) {
    const s = p.song, seed = [0, 1, 2].map(k => dice(s.id, k + 1)); let q = null, kind = 0, own = false;
    try { if (s.world) q = (await (await fetch(s.world + 'meta.json')).json()).palette; } catch { /* the cover's folder is gone: the colours come from the name */ }
    if (q && q.deep.join() === '0,0,0' && q.accent.join() === '254,83,2') q = null;   // the browser's own logo, not a cover
    if (s.score) try {
      const d = await (await fetch(s.score)).json(); library ||= await (await fetch('library/list.json')).json();
      const text = [d.note, ...(d.film ? d.film.shots : []).map(x => x.plate + ' ' + ((library[x.plate] || {}).what || ''))].join(' ').toLowerCase(), much = Object.entries(WORDS).map(([k, r]) => [k, (text.match(r) || []).length * ({ storm: .8, cosmic: .7, neon: 1 }[k] || 1)]);
      kind = KINDS.indexOf(much.reduce((a, b) => b[1] > a[1] ? b : a)[0]); own = true;
    } catch { /* no world after all */ }
    const linear = c => c.map(v => (v / 255) ** 2.2), light = c => .21 * c[0] + .72 * c[1] + .07 * c[2]; let tones;
    if (q) tones = [q.deep, q.accent, q.base, q.light].map(linear); else { const h = dice(s.artist, 5) * 6.28, c = k => [0, 1, 2].map(i => .5 + .5 * Math.cos(h + i * 2.1 + k * .5)); tones = [c(0).map(v => v * .05), c(0).map(v => v * .3), c(1).map(v => .15 + v * .4), c(2).map(v => .5 + v * .4)]; }
    tones.sort((a, b) => light(a) - light(b));
    const vivid = c => Math.max(...c) - Math.min(...c), pop = tones.reduce((a, b) => vivid(b) * (.3 + light(b)) > vivid(a) * (.3 + light(a)) ? b : a), top = Math.max(...pop, .02);
    let hue = pop.map(v => v / top); if (Math.max(...hue) - Math.min(...hue) < .16) { const w = dice(s.artist, 9); hue = blend([1, .74, .5], [.55, .74, 1], w); }
    Object.assign(p, { seed, kind, own, tones, hue, dressed: true });
    const natural = [[.55, .7, 1], [.24, .5, 1], [1, .42, .2], [.42, .74, 1], [1, .62, .38], [.6, .68, 1], [.38, .68, 1], [.62, .42, 1], [.75, .6, 1]][kind]; p.air = blend(natural, hue, kind === 5 || kind === 8 ? .55 : .28);
    const sun = p.star; sun.hue = unit(sun.planets.filter(x => x.dressed).reduce((a, x) => add(a, x.hue, 1 + x.song.plays), [0, 0, 0])); const m = Math.max(...sun.hue); sun.hue = sun.hue.map(v => v / m);
    field.stale = true;
  }

  function take(d) {
    const before = planets, was = data; data = d; planets = new Map(); const by = new Map();
    for (const s of d.songs) { const a = firstArtist(s.artist), k = a.toLowerCase(); if (!by.has(k)) by.set(k, { key: 'sun ' + k, name: a, planets: [], plays: 0, first: Infinity, hue: [1, .85, .65] }); const sun = by.get(k), old = before.get(s.id), p = old && old.song.score === s.score && old.song.world === s.world ? old : { ...(old || {}), dressed: false }; p.song = s; p.star = sun; p.stage = stageOf(s.plays); p.key = s.id; planets.set(s.id, p); sun.planets.push(p); sun.plays += s.plays; sun.first = Math.min(sun.first, s.first); }
    stars = [...by.values()].sort((a, b) => b.plays - a.plays || a.first - b.first);
    stars.forEach((sun, i) => {   // the most played near the bright middle, the rest further out along the arms
      const r = .17 + .66 * Math.sqrt((i + .35) / Math.max(stars.length, 13)), a = Math.log(r + .035) * 3.05 + (i % 2) * Math.PI + (dice(sun.key, 1) - .5) * .7;
      sun.pos = [Math.cos(a) * r * REACH, (dice(sun.key, 2) - .5) * 60, Math.sin(a) * r * REACH]; sun.lean = (dice(sun.key, 3) - .5) * .16; sun.turn = dice(sun.key, 4) * 6.28;
      sun.planets.sort((a, b) => a.song.first - b.song.first); let o = 1.75;
      sun.planets.forEach((p, k) => { p.r = RADII[p.stage]; o += p.r * (p.stage > 2 ? 1.6 : 1.1) + .1; p.orbit = o; o += p.r * (p.stage > 2 ? 1.6 : 1.1); p.angle = dice(p.key, 6) * .9 + k * 2.4; p.speed = .045 / p.orbit ** 1.1; p.tilt = (dice(p.key, 7) - .5) * .9; p.roll = dice(p.key, 8) * 6.28; });
      sun.edge = o; const old = [...before.values()].find(p => p.star && p.star.key === sun.key); if (old) sun.hue = old.star.hue;
    });
    links = d.links.map(([a, b, n]) => ({ a: planets.get(a), b: planets.get(b), n })).filter(l => l.a && l.b && l.n > 1);
    if (focus) focus = focus.song ? planets.get(focus.key) || null : focus.heart ? heart : stars.find(s => s.key === focus.key) || null;
    if (!focus && level !== 'galaxy') { level = 'galaxy'; flight = null; }
    if (state !== 'shut') { for (const p of planets.values()) if (!p.dressed && !p.asked) { p.asked = true; dress(p).finally(() => { p.asked = false; }); }
      for (const p of planets.values()) { const b = before.get(p.key); if (before.size && !b) burst(p, 'born'); else if (b && was.songs.find(s => s.id === p.key).plays < p.song.plays && stageOf(was.songs.find(s => s.id === p.key).plays) < p.stage) burst(p, 'grown'); }
      if (was.now && d.now && was.now !== d.now && planets.has(was.now) && planets.has(d.now) && state === 'open') comet = { from: planets.get(was.now), to: planets.get(d.now), t: 0, trail: [] }; }
    field.stale = true; if (hud) { labels(true); card(); }
  }

  /** Something that only happens when it was earned: a birth, a new stage, a supernova at a hundred plays. */
  function burst(p, what) {
    bursts.push({ p, t: 0, born: what === 'born', nova: p.stage === 4 && what === 'grown' }); if (!auto) p.fresh = true;
    say(what === 'born' ? `${p.song.title} is a new planet` : p.stage === 4 ? `${p.song.title} turned to gold` : `${p.song.title} grew ${GAINS[p.stage]}`, p); if (!auto) tell('seen', [p.key, p.stage]);
  }

  /* ---------- where things are ---------- */

  /** Seen from afar the planets are drawn larger than they are, or a system would be all emptiness. Up close they shrink to what they should be, which nobody sees while flying in. */
  const swell = () => .38 + .62 * smooth(Math.log(cam.dist), Math.log(2.6), Math.log(9)), big = p => p.r * swell();

  const planetAt = p => { const s = p.star, a = p.angle + clockOf * p.speed, x = Math.cos(a) * p.orbit, z = Math.sin(a) * p.orbit; return add(s.pos, [x, Math.sin(a - s.turn) * p.orbit * s.lean, z]); };
  const placeOf = f => !f ? [0, 0, 0] : f.song ? planetAt(f) : f.pos;
  /** Moves the picture so that its middle is the middle of what the icons leave free. */
  const middle = () => [1 - (S.l + S.r) / W, (S.t + S.b) / H - 1];
  /** Where the camera wants to be for each level. */
  function seat(l, f) {
    const [mx, my] = middle(), wide = (S.r - S.l) / W;
    if (l === 'galaxy') return { at: [0, 0, 0], dist: REACH * 1.6 / Math.max(.72, Math.min(1, wide * 1.1)), pitch: .60, shift: [mx * .8, my * .5 + .05] };
    if (l === 'system' && f.heart) return { dist: 22 / Math.max(.5, wide), pitch: .13, shift: [mx, my] };
    if (l === 'system') return { dist: Math.max(9, f.edge * 2.05 / Math.max(.6, wide)), pitch: .40, shift: [mx, my] };
    // a planet stands beside its card, with the sun to one side of the camera
    const to = unit(sub(f.star.pos, planetAt(f))), out = Math.atan2(to[0], to[2]); return { dist: f.r * .38 * (f.stage > 2 ? 6 : 4.7), yaw: out + (dice(f.key, 9) > .5 ? 1 : -1) * 1.02, pitch: f.stage > 2 ? .24 : .12, shift: [mx + wide * .40, my] };
  }
  function basis(c = cam) { const cp = Math.cos(c.pitch), back = [cp * Math.sin(c.yaw), Math.sin(c.pitch), cp * Math.cos(c.yaw)], F = back.map(v => -v), R = unit(cross(F, [0, 1, 0])), U = cross(R, F); return { F, R, U, eye: add(c.at, back, c.dist) }; }

  /** Flies the way a camera on a map does: out far enough to see where it goes, along, and in again (van Wijk and Nuij). */
  function fly(l, f = null, how = {}) {
    const to = { ...seat(l, f), ...how }, from = { ...cam, shift: [...shift] }, end = () => to.at || placeOf(f), D = size(sub(end(), from.at)), w0 = from.dist, w1 = to.dist, rho = 1.25; let path;
    if (D < 1e-5 * Math.max(w0, w1) || D < 1e-6) { const S_ = Math.abs(Math.log(w1 / w0)) / rho; path = { S: Math.max(S_, .2), f: s => [s, w0 * (w1 / w0) ** s] }; }
    else { const b0 = (w1 * w1 - w0 * w0 + rho ** 4 * D * D) / (2 * w0 * rho * rho * D), b1 = (w1 * w1 - w0 * w0 - rho ** 4 * D * D) / (2 * w1 * rho * rho * D), r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), S_ = (r1 - r0) / rho; path = { S: S_, f: k => { const s = k * S_, u = w0 / (rho * rho) * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0)); return [clamp(u / D), w0 * Math.cosh(r0) / Math.cosh(rho * s + r0)]; } }; }
    let yaw = to.yaw ?? from.yaw + (l === 'galaxy' ? .35 : .5); while (yaw - from.yaw > Math.PI) yaw -= 2 * Math.PI; while (yaw - from.yaw < -Math.PI) yaw += 2 * Math.PI;
    flight = { path, from, end, to, yaw, t: 0, time: how.time || clamp(path.S * 500, 1200, 4300), then: how.then, curve: how.curve || ease }; level = l; focus = f; spin = [0, 0]; hovered = null; peek = null; want = to.shift; if (hud) { labels(true); card(); bar(); }
    if (l === 'planet' && !auto) { const seen = f.song.seen || 0; if (!f.fresh && seen < f.stage + 1 && f.stage > 0) setTimeout(() => { if (focus === f && state === 'open') { bursts.push({ p: f, t: 0, nova: f.stage === 4 }); f.fresh = true; } }, flight.time - 200); tell('seen', [f.key, f.stage]); }
  }

  /* ---------- drawing ---------- */

  function build() {   // stars that never change: those of the sky, and those that make up the galaxy
    let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.2, heat = t => t < .35 ? [1, .72 + t * .4, .48 + t * .8] : t < .75 ? [1, .95, .88] : [.66, .79, 1];
    const sky = new Float32Array(9000 * 8); for (let i = 0; i < 9000; i++) { const z = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - z * z), m = rnd() ** 9; sky.set([q * Math.cos(a), z, q * Math.sin(a), .8 + m * 2.5, ...heat(rnd()).map(v => v * (.10 + rnd() * .22 + m * 2.6)), rnd()], i * 8); }
    const n = 90000, all = new Float32Array(n * 8); for (let i = 0; i < n; i++) { const core = rnd() < .2, r = core ? Math.abs(bell()) * .10 : (-Math.log(1 - rnd() * .955) * .33 + .02), arm = rnd() < .72, a = core || !arm ? rnd() * 6.283 : Math.log(r + .035) * 3.05 + (rnd() < .5 ? 0 : Math.PI) + bell() * (.32 + .1 / (r + .1)), y = bell() * (core ? .06 : .010), young = arm && !core && rnd() < .55, m = rnd() ** 7; all.set([Math.cos(a) * r, y, Math.sin(a) * r, (.5 + m * 1.5), ...(young ? [.55, .72, 1] : heat(rnd() * .6)).map(v => v * (.12 + rnd() * .30 + m * .9) * (core ? .5 : 1)), rnd()], i * 8); }
    field = { sky: cosmos.points(sky), all: cosmos.points(all), stale: true, skies: new Map(), flow: cosmos.points(Fx.stream(40000)), ball: cosmos.points(Fx.ball(9000)), none: cosmos.cube(1, 1) };
  }
  /** The galaxy's own picture, with every artist's colours where they live: all of it, or one of so many bands. */
  function chart(band = 0, bands = 1) {
    field.stale = false; const wide = still ? 1024 : 2048, gl = cosmos.gl, some = stars.slice(0, 32), S4 = new Float32Array(128), H4 = new Float32Array(128);
    some.forEach((s, i) => { S4.set([s.pos[0] / REACH, s.pos[2] / REACH, .045 + .02 * Math.min(4, Math.log2(1 + s.plays)), .55 + .1 * Math.min(4, Math.log2(1 + s.plays))], i * 4); H4.set([...s.hue.map(v => v * v), 1], i * 4); });
    const same = S4.join() + H4.join(); if (band === 0 && field.drawn === same) return false; if (band === 0) field.drawn = null;
    const t = cosmos.target('disc', wide, wide, 'eight', 2, true); gl.disable(gl.BLEND); cosmos.onto(t); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, Math.floor(wide * band / bands), wide, Math.ceil(wide / bands)); cosmos.use('disc', { suns: S4, hues: H4, count: some.length }); cosmos.screen(); gl.disable(gl.SCISSOR_TEST);
    if (band === bands - 1) { for (const x of t.t) { gl.bindTexture(gl.TEXTURE_2D, x); gl.generateMipmap(gl.TEXTURE_2D); } field.drawn = same; } return true;
  }
  const frame = () => new Promise(r => { requestAnimationFrame(r); setTimeout(r, 120); });

  /** The Realistic worlds' own programs, built while someone looks around in Sonoverse. They used to be built when the first song began, one after the other, with hyperspace standing still. They are the same programs as always; only the moment is another. */
  let brewing = null;
  const films = () => brewing ||= (async () => {
    if (Film.programs) return; const c = $('film'), gl = Film.gl ||= c.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: false }); if (!gl || gl.isContextLost()) return;
    const par = gl.getExtension('KHR_parallel_shader_compile'), plain = '#version 300 es\nout vec2 uv; uniform float aside; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; uv = vec2(p.x, aside > 0. ? p.y : 1. - p.y); gl_Position = vec4(p * 2. - 1., 0, 1); }', made = {}, began = performance.now();
    Film.linear ??= !!gl.getExtension('EXT_color_buffer_float');
    const all = Object.entries(PASS).map(([k, src]) => { const p = gl.createProgram(); for (const [type, text] of [[gl.VERTEX_SHADER, k === 'prop' ? NETTED : k === 'shards' ? FLYING : plain], [gl.FRAGMENT_SHADER, src]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); } gl.linkProgram(p); return [k, p]; });
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, Film.linear ? gl.RGBA16F : gl.RGBA8, 4, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindTexture(gl.TEXTURE_2D, null);
    for (const [k, p] of all) {
      while (par && !gl.isContextLost() && !gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) { if (performance.now() - began > 60000) return; await new Promise(r => setTimeout(r, 12)); }
      if (Film.programs || gl.isContextLost() || !gl.getProgramParameter(p, gl.LINK_STATUS)) return;   // a song was quicker, or it goes wrong: then the film finds out for itself, as it always did
      const at = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); at[n] = gl.getUniformLocation(p, n); } made[k] = { p, at };
      gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, 4, 4); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.flush(); await frame();   // used once, or the chip would only finish it in the film
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteTexture(t); Film.programs ||= made; if (performance.now() - began > 1000) tell('error', `sonoverse: film programs ready in ${((performance.now() - began) / 1000).toFixed(1)} s`);
  })().catch(() => {});

  function heavens(star) {   // one sky an artist, made while the camera is on its way
    const key = star ? star.key : 'none'; let c = field.skies.get(key); if (!c) { const h = star ? star.hue : [1, .8, .6], other = star && star.planets.length > 1 ? star.planets.at(-1).hue || h : [h[2], h[0], h[1]]; c = cosmos.cube(still ? 512 : 1024, 1); c.values = { seed: [1, 2, 3].map(k => dice(key, k)), c1: h.map(v => v ** 1.6), c2: other.map(v => v ** 1.6), c3: blend(h, [1, .55, .6], .4) }; field.skies.set(key, c); if (field.skies.size > 7) { const [k, o] = field.skies.entries().next().value; cosmos.drop(o); field.skies.delete(k); } }
    field.skies.delete(key); field.skies.set(key, c); return c;   // the one that was needed last stays longest
  }

  /** While someone looks at the galaxy, the skies and grounds they may fly to next are made bit by bit, those of the star under the pointer first. True while there is something left to do. */
  function ahead(room) {
    const mine = hovered && hovered.planets && !hovered.heart ? [hovered] : []; let few = 20;
    for (const s of new Set([...mine, ...stars.slice(0, 5), heart])) {
      if (!(field.skies.get(s.key) || {}).ready) { const c = heavens(s); cosmos.fill(c, 'sky', c.values, room / 2); return true; }
      for (const p of s.planets) if (p.dressed && few-- > 0) { const k = cosmos.skins.get(p.key); if (k && k.now && !k.next) k.used = cosmos.frame; else { cosmos.skin(p.key, 256, null_(p)); return true; } }
    }
    return false;
  }

  const matrix = (R_, U_, F_, lens, sh) => { const m = new Float32Array(16); for (let i = 0; i < 3; i++) { m[i * 4] = R_[i] / lens[0] - sh[0] * F_[i]; m[i * 4 + 1] = U_[i] / lens[1] - sh[1] * F_[i]; m[i * 4 + 2] = 0; m[i * 4 + 3] = F_[i]; } return m; };
  /** Turns a planet about its own leaning axis: world to ground, column by column. */
  const attitude = (tilt, roll, turn) => { const ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll), Y = [st * cr, ct, st * sr], X0 = unit(cross(Y, [0, 0, 1])), Z0 = cross(X0, Y), c = Math.cos(turn), s = Math.sin(turn), X = add(X0.map(v => v * c), Z0, s), Z = add(Z0.map(v => v * c), X0, -s); return new Float32Array([X[0], Y[0], Z[0], X[1], Y[1], Z[1], X[2], Y[2], Z[2]]); };

  function draw(dt) {
    const gl = cosmos.gl, aspect = W / H, lens = [VIEW * aspect, VIEW], { F, R, U, eye } = basis(), V = matrix(R, U, F, lens, shift), view = { F, R, U, lens, shift }, density = Math.min(devicePixelRatio || 1, 1.25);
    const scene = cosmos.begin(Math.round(W * density), Math.round(H * density), scale), pix = 2 * VIEW / scene.h, now = clockOf; if (jump) return rush(scene, aspect);
    /** On the screen: clip x and y, and how deep. */
    const spot = p => { const d = sub(p, eye), z = dot(d, F); return [dot(d, R) / lens[0] / z - shift[0], dot(d, U) / lens[1] / z - shift[1], z]; };
    if (field.stale) chart();
    const inside = 1 - smooth(Math.log(cam.dist), Math.log(650), Math.log(2600)), near = level === 'galaxy' && !flight ? null : focus && focus.song ? focus.star : focus || leaving, sun = near && (inside > 0 || flight) ? near : null;
    let room = still ? 1e12 : cosmos.share(dt), sky = inside > .001 || flight ? heavens(sun) : null; if (sky && !sky.ready) { room = cosmos.fill(sky, 'sky', sky.values, room); if (!sky.ready) sky = [...field.skies.values()].findLast(x => x.ready); } const warm = sun ? blend([1, .95, .88], sun.hue, .22) : [1, 1, 1];
    const beat = typeof sound === 'object' ? Math.min(1, sound.bass * .7 + sound.kick * .8) : 0;

    // the galaxy as a whole, at half size: it is all soft
    let g = null; if (inside < .999) { g = cosmos.target('gas', scene.w / 2, scene.h / 2); cosmos.onto(g); gl.disable(gl.BLEND); const d = cosmos.targets.disc; cosmos.use('galaxy', { ...view, disc: d.t[0], glow: d.t[1], eye: eye.map(v => v / REACH), jitter: 0, now }); cosmos.screen(); }
    // grounds that are needed: size by how large they stand on the screen
    const bodies = []; if (sun) for (const p of sun.planets) if (p.dressed) { const at = planetAt(p), d = sub(at, eye), far = size(d), r = big(p) / far / pix, stage = p === focus && peek !== null ? peek : p.stage; bodies.push({ p, at, d, far, r, stage }); }
    for (const b of bodies) { const { p, stage } = b, n = neglect(p.song), own = p === focus && level === 'planet', dust = Math.round(clamp(n * 1.6) * 6) / 6, cold = Math.round(clamp((n - .8) * 5) * 4) / 4;
      b.neglect = n; if (b.r < 1) continue;
      const look = { seed: p.seed, deep: p.tones[0], mid: p.tones[1], base: p.tones[2], high: p.tones[3], kind: p.kind, sea: stage > 1 ? 1 : 0, air: stage > 0 ? 1 : 0, green: stage > 1 ? 1 : 0, cities: stage > 2 ? 1 : 0, gold: stage > 3 ? 1 : 0, dust, cold };
      b.skin = cosmos.skin(p.key, still ? still : own ? 1024 : b.r > 110 || p === hovered && !flight ? 512 : b.r > 30 ? 256 : 128, look); }
    const moon = bodies.some(b => b.stage > 1 && b.r > 6) ? cosmos.skin('moon', still ? 256 : 256, { seed: [.31, .62, .17], deep: [.03, .03, .03], mid: [.12, .12, .12], base: [.3, .3, .3], high: [.7, .7, .7], kind: 0, sea: 0, air: 0, green: 0, cities: 0, gold: 0, dust: 0, cold: 0 }) : null;
    const more = !still && !flight && state === 'open' && level === 'galaxy' && ahead(room); busy = (room > 0 && cosmos.work(room)) || more;

    cosmos.onto(scene); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (sky && inside > .001) { cosmos.use('skyDraw', { ...view, sky: sky.t[0], gain: inside * .9 }); cosmos.screen(); }
    cosmos.add();
    if (g) { cosmos.use('copy', { a: g.t[0], gain: (1 - inside) * (1 - .35 * smooth(cam.dist, REACH, 300)) }); cosmos.screen(); }
    const small = scene.h / 1080; cosmos.dots(field.sky, 'stars', { V, eye: [0, 0, 0], scale: 2.1 * small, gain: .16 + .84 * inside, now, big: 1 });
    if (inside < .999) cosmos.dots(field.all, 'stars', { V: matrix(R, U, F, lens, shift), eye: eye.map(v => v / REACH), scale: 1.75 * small * Math.min(2.2, (REACH * 1.9 / cam.dist) ** .4), gain: (1 - inside) * 1.0, now, big: 0 });
    if (inside < .999) {   // matter streaming in along the arms; under the pointer it swells and brightens
      let at = [0, 0]; if (mouse) { const sx = (mouse.x / W * 2 - 1 + shift[0]) * lens[0], sy = (1 - mouse.y / H * 2 + shift[1]) * lens[1], d = add(add(F, R, sx), U, sy), t = -eye[1] / d[1]; if (t > 0) at = [eye[0] + d[0] * t, eye[2] + d[2] * t].map(v => v / REACH); }
      pull += ((mouse && level === 'galaxy' && !held && !hovered ? 1 : 0) - pull) * (1 - Math.exp(-dt / 260)); cosmos.dots(field.flow, 'stream', { V, eye: eye.map(v => v / REACH), hand: [...at, pull], scale: 1.9 * small * Math.min(2.2, (REACH * 1.9 / cam.dist) ** .4), gain: (1 - inside) * 1.7, now });
    }
    const hole = () => { const far = size(eye), own = near && near.heart, gain = own ? 1 : 1 - inside; if (gain < .01 || state === 'diving') return; const k = Math.max(1, far * .0021), box_ = box(eye.map(v => -v), 15 * k); if (!box_) return; const near_ = own ? inside : 0; cosmos.over(); cosmos.use('hole', { ...view, box: box_, C: eye.map(v => -v / k), sky: (near_ > .001 && sky ? sky : field.none).t[0], bend: near_, hot: [1, .80, .55], cool: [1, .36, .10], M: attitude(0, 0, 0), now, gain, beat: beat * (data.playing ? 1 : 0), steps: still || own ? 64 : 40 }); cosmos.patch(); cosmos.add(); };
    const glare = (p, r, hue, power, spikes = 0, ringy = 0) => { const [x, y, z] = p; if (z <= 0 || Math.abs(x) > 1.6 || Math.abs(y) > 1.8 || power <= 0) return; cosmos.use('glare', { box: [x, y, r / aspect, r], hue, power, spikes, ringy, now }); cosmos.patch(); };
    // the other suns
    for (const s of stars) { const p = spot(s.pos), here = s === sun ? smooth(cam.dist, 120, 700) : 1, hot = s === hovered || s === focus && level === 'galaxy'; s.spot = p; if (here > 0) glare(p, (.085 + .022 * Math.min(6, Math.log2(1 + s.plays + s.planets.length))) * (hot ? 1.35 : 1), blend([1, .95, .9], s.hue, .8), here * (inside > .5 ? .22 : .8) * (1 + (s.planets.some(q => q.key === data.now) ? beat * .8 : 0)), 1);
      // gold can be seen from across the galaxy
      if (inside < 1) for (const q of s.planets) if (q.stage === 4) { const o = spot(add(s.pos, [Math.cos(q.angle) * 150, 20, Math.sin(q.angle) * 150])); glare(o, .05, [1, .74, .3], (1 - inside) * .7, 1); } }

    const curve = (points, values, V_ = V) => { const list = new Float32Array(points.length * 4); points.forEach((p, i) => { const d = sub(p, eye), z = dot(d, F); list.set([dot(d, R) / lens[0] - shift[0] * z, dot(d, U) / lens[1] - shift[1] * z, i / (points.length - 1), z], i * 4); }); cosmos.lines(list, points.length, values); };
    // habits: songs often played one after another
    for (const l of links) { const same = l.a.star === l.b.star, vis = same ? (l.a.star === sun && level === 'system' ? inside : 0) : (level === 'galaxy' ? 1 : .25) * (1 - inside); if (vis < .02) continue;
      const a = same ? planetAt(l.a) : l.a.star.pos, b = same ? planetAt(l.b) : l.b.star.pos, d = size(sub(b, a)), top = add(blend(a, b, .5), [0, 1, 0], d * (same ? .10 : .09)), pts = Array.from({ length: 33 }, (_, i) => { const t = i / 32; return blend(blend(a, top, t), blend(top, b, t), t); });
      curve(pts, { hue: [...blend(l.a.star.hue, l.b.star.hue, .5).map(v => .25 + v * .75), vis * .2 * Math.min(1.8, .6 + l.n * .12)], wide: .6 * small, run: (now * .09 + dice(l.a.key)) % 1, pulse: 1 }); }
    // orbits
    if (sun && inside > .3 && !(fog.is > .3)) for (const b of bodies) { const p = b.p, on = p === hovered || p === focus, k = level === 'planet' ? .10 : on ? .62 : .24; const t0 = p.angle + now * p.speed; curve(Array.from({ length: 129 }, (_, i) => { const a = t0 - (1 - i / 128) * 6.2832; return add(sun.pos, [Math.cos(a) * p.orbit, Math.sin(a - sun.turn) * p.orbit * sun.lean, Math.sin(a) * p.orbit]); }), { hue: [...blend([.55, .62, .75], p.hue, .4), k * inside], wide: (on ? .9 : .45) * small, run: 0, pulse: 0 }); }

    /** The square on the screen that just holds a ball. Null when it is behind the camera. */
    const box = (d, r) => { const far = size(d); if (far < r * 1.02) return [0, 0, 1, 1]; const z = dot(d, F); if (z < -r) return null; const off = [R, U].map((A, i) => { const e = dot(d, A), a = Math.asin(Math.min(1, r / Math.hypot(e, z))), t = Math.atan2(e, z), l = t - a, h = t + a; if (h > 1.45 || l < -1.45) return h < -1.45 || l > 1.45 ? null : [Math.max(-2, l < -1.45 ? -2 : Math.tan(l) / lens[i] - shift[i]), Math.min(2, h > 1.45 ? 2 : Math.tan(h) / lens[i] - shift[i])]; return [Math.tan(l) / lens[i] - shift[i], Math.tan(h) / lens[i] - shift[i]]; }); if (!off[0] || !off[1]) return null; const [x, y] = off.map(([l, h]) => [Math.max(-1, l), Math.min(1, h)]); return x[0] >= x[1] || y[0] >= y[1] ? null : [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (x[1] - x[0]) / 2 + .002, (y[1] - y[0]) / 2 + .002]; };
    hole(); const list = []; if (sun && !sun.heart && cam.dist < 900) { const d = sub(sun.pos, eye); list.push({ far: size(d), go: () => { const b = box(d, 7); if (!b) return; cosmos.over(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); cosmos.use('sun', { ...view, box: b, C: d, hue: sun.hue, now, pix, beat: beat * (sun.planets.some(p => p.key === data.now) ? 1 : 0), M: attitude(.1, 1, now * .01), veins: cosmos.maps.veins }); cosmos.patch(); } }); }
    for (const b of bodies) { const { p, stage, at, d, far } = b; if (b.r < 1.1 || !b.skin) { if (cam.dist < 900) list.push({ far, go: () => { cosmos.add(); glare(spot(at), Math.max(.006, big(p) * 5 / far), blend([1, 1, 1], p.hue, .5), .16 * inside, 0); } }); continue; }
      const L = unit(sub(sun.pos, at)), aired = stage > 0 ? (p.kind === 0 ? .55 : 1) * (1 - .55 * b.neglect) : 0, gold = stage > 3, air = gold ? blend(p.air, [1, .74, .36], .55) : p.air, playing = p.key === data.now && data.playing, born = bursts.find(q => q.p === p && !(q.born && q.t < 1.5)), forming = bursts.find(q => q.p === p && q.born), M = attitude(p.tilt, p.roll, now * .035 * (1 + dice(p.key, 11)));
      if (forming && forming.t < 3.2) { const o = spot(at), h = big(p) / o[2] / VIEW; list.push({ far: far - big(p) * 1.1, go: () => { cosmos.add(); cosmos.dots(field.ball, 'shell', { middle: [o[0], o[1]], size: [h / aspect, h], now, form: clamp(forming.t / 1.9), turn: now * .5, gain: 2.2 * (1 - smooth(forming.t, 1.7, 3.2)), small: clamp(h * 2.6, .5, 1.4) * scene.h / 1080, hue: p.hue, other: sun.hue }); } }); if (forming.t < 1.5) continue; }
      list.push({ far, go: () => { const q = box(d, stage > 2 ? 2.2 * big(p) : playing || born ? big(p) * 2.6 : big(p) * 1.07); if (!q) return; cosmos.over(); cosmos.use('planet', { ...view, box: q, C: d.map(v => v / big(p)), L, sun: warm.map(v => v * 3.3), tint: air, haze: air.map(v => v ** 1.5), M, now, pix, air: aired, clouds: stage > 0 ? 1 : 0, turn: now * .008 + 1, rings: stage > 2 ? .92 * (1 - .4 * b.neglect) : 0, ringA: gold ? [.34, .19, .06] : blend([.20, .165, .13], p.tones[1], .18), ringB: gold ? [.92, .68, .34] : blend([.62, .55, .46], p.hue, .16), fire: p.kind === 2 ? 1 : 0, lava: blend([1, .20, .03], p.hue, .12), town: stage > 2 ? 1 : 0, halo: playing ? 1 : gold ? .3 : 0, beat: playing ? beat : 0, still: p.kind === 5 && stage > 0 ? -1 : 0, birth: born ? Math.exp(-(born.t - (born.born ? 1.5 : 0)) * 1.6) * smooth(born.t - (born.born ? 1.5 : 0), -.01, .12) : 0, seed: p.seed, steps: b.r > 60 ? 10 : 5, skin: b.skin.t[0], relief: b.skin.t[1], sky_: b.skin.t[2] }); cosmos.patch(); } });
      if (stage > 1 && moon && b.r > 6) for (let k = 0; k < (gold ? 2 : 1); k++) { const a = now * (.10 - k * .04) + dice(p.key, 12 + k) * 6.28, m = big(p) * (stage > 2 ? 3.1 + k * .9 : 2.5), r = big(p) * (.17 - k * .06), pos = add(at, [Math.cos(a) * m, Math.sin(a) * m * .22 * (k ? -1 : 1), Math.sin(a) * m]), e = sub(pos, eye); list.push({ far: size(e), go: () => { const q = box(e, r * 1.03); if (!q) return; cosmos.over(); cosmos.use('planet', { ...view, box: q, C: e.map(v => v / r), L, sun: warm.map(v => v * 3.3), tint: [1, 1, 1], haze: [0, 0, 0], M: attitude(.2, a, -a), now, pix, air: 0, clouds: 0, turn: 0, rings: 0, ringA: [0, 0, 0], ringB: [0, 0, 0], fire: 0, lava: [0, 0, 0], town: 0, halo: 0, beat: 0, still: 0, birth: 0, seed: [.3, .6, .1], steps: 1, skin: moon.t[0], relief: moon.t[1], sky_: moon.t[2] }); cosmos.patch(); } }); } }
    list.sort((a, b) => b.far - a.far).forEach(q => q.go()); cosmos.add();
    // the sun's glare, unless something stands in front of it
    if (sun && !sun.heart && cam.dist < 900) { const p = spot(sun.pos), d = sub(sun.pos, eye), far = size(d); let clear = 1; for (const b of bodies) if (b.far < far) { const off = size(cross(unit(d), unit(b.d))) * b.far / big(b.p); clear = Math.min(clear, smooth(off, .97, 1.06)); } glare(p, .95, blend([1, .9, .8], sun.hue, .4), clear * .08 * inside, .6); }
    for (const q of bursts) if (q.nova) { const p = spot(planetAt(q.p)), e = q.t / 7; glare(p, .5 + 1.1 * e, blend([1, .8, .5], q.p.hue, .3), 1.6 * (1 - smooth(e, .45, 1)), 1, .08 + .8 * Math.sqrt(e)); }
    if (flight && flight.to.dist < flight.from.dist * .2 && flight.from.dist > 60 && state !== 'closing') { const k = Math.sin(Math.PI * clamp(flight.t * 1.15)) ** 2, p = spot(flight.end()); flight.run = (flight.run || 0) + dt / 1000 * (.25 + k * .9); if (k > .01 && p[2] > 0) { cosmos.add(); cosmos.use('warp', { middle: [(p[0] + 1) / 2, (p[1] + 1) / 2], aspect, run: flight.run, much: k * .32, stretch: .25 + .75 * k, high: scene.h, clear: .10, hue: near ? near.hue : [1, .9, .8], other: [.5, .68, 1], rings: 4 }); cosmos.screen(); } }
    if (comet) sail(dt, eye, V, spot, glare, scene);
    const light = 1; cosmos.end({ now: wave, fog: fog.is, dive: fog.run, light, air: fog.air, sunlit: blend(fog.air, [1, .97, .93], .62), middle: [(1 - shift[0]) / 2, (1 - shift[1]) / 2] });
    view.spot = spot; seenAs = { spot, pix, eye, scene }; return bodies;
  }
  let busy = false, leaving = null, seenAs = null;

  /** A comet carries the music from one planet to the next. */
  function sail(dt, eye, V, spot, glare, scene) {
    const c = comet; c.t += dt / 1000 / 5.5; const home = level === 'galaxy' ? null : focus && focus.star || focus; if (home && c.from.star !== home && c.to.star !== home) { comet = null; return; }   // it passes far from here
    // from inside a system, a song of another artist comes in from the edge, or leaves over it
    const near = p => !home ? p.star.pos : p.star === home ? planetAt(p) : add(home.pos, unit(sub(p.star.pos, home.pos)), home.edge * 1.5), a = near(c.from), b = near(c.to), t = Math.min(1, ease(clamp(c.t))), d = size(sub(b, a)) || 1, top = add(blend(a, b, .5), unit([.3, 1, .2]), d * .28), at = blend(blend(a, top, t), blend(top, b, t), t), hue = blend(c.to.hue || [1, 1, 1], [1, .55, .2], .6), u = Math.min(d, cam.dist * .5);   // seen from inside one system the way from another is endless, the fireball is not
    if (c.t < 1) for (let i = 0; i < 7; i++) c.trail.push({ p: add(at, [Math.random() - .5, Math.random() - .5, Math.random() - .5], u * .006), v: [Math.random() - .5, Math.random() - .5, Math.random() - .5], t: 0 });
    c.trail = c.trail.filter(q => (q.t += dt / 1000) < 2.6); const list = new Float32Array(c.trail.length * 8); c.trail.forEach((q, i) => { const k = 1 - q.t / 2.6; list.set([...sub(add(q.p, q.v, q.t * u * .02), eye), u * .0022 * (.4 + k), ...hue, .5 * k * k], i * 8); }); if (c.trail.length) cosmos.sparks(list, V, scene.h / 2 / VIEW);
    if (c.t < 1) { const p = spot(at), e = Math.min(1, t + .02), a2 = blend(blend(a, top, e), blend(top, b, e), e), n = spot(a2), aspect = W / H, r = .30, way = [(n[0] - p[0]) * aspect, n[1] - p[1]], l = Math.hypot(...way); if (l > 1e-5) c.way = way.map(v => v / l); if (p[2] > 0 && Math.abs(p[0]) < 1.5 && Math.abs(p[1]) < 1.5) { cosmos.over(); cosmos.use('fire', { box: [p[0], p[1], r / aspect, r], way: c.way || [1, 0], hue: c.to.hue || [1, 1, 1], now: clockOf, gain: smooth(c.t, 0, .08) * (1 - smooth(c.t, .94, 1)) }); cosmos.patch(); cosmos.add(); } } else if (!c.landed) { c.landed = true; bursts.push({ p: c.to, t: .25 }); } if (c.t > 1 && !c.trail.length) comet = null;
  }

  /** Between the clouds and the song: stars drawn out by speed, and the song's dust gathering into a ball, for as long as Spotify needs. */
  function rush(scene, aspect) {
    const j = jump, gl = cosmos.gl, [mx, my] = middle(), at = [-mx, -my + .16], k = 1 + 9 * j.out ** 2.4, dim = 1 - smooth(j.out, .75, 1); cosmos.onto(scene); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); cosmos.add();
    const { hue, tones } = j.p, top = Math.max(...tones[3], .02), other = blend(tones[3].map(v => v / top), [.45, .65, 1], .5);
    cosmos.use('warp', { middle: at.map(v => (v + 1) / 2), aspect, run: j.run, much: .9 + .8 * j.out, stretch: j.stretch, high: scene.h, clear: .19 * smooth(j.t, 0, 900) * (1 - smooth(j.out, .1, .6)), hue, other, rings: 4 }); cosmos.screen();
    cosmos.dots(field.ball, 'shell', { middle: at, size: [.36 * k / aspect, .36 * k], now: clockOf, form: j.form, turn: clockOf * .22 + j.out * 1.5, gain: 2.4 * dim, small: (1.35 + j.out * 2) * scene.h / 1080, hue, other });
    cosmos.end({ now: wave, fog: fog.is, dive: fog.run, light: 1, air: fog.air, sunlit: blend(fog.air, [1, .97, .93], .62), middle: at.map(v => (v + 1) / 2) }); return [];
  }

  /* ---------- every frame ---------- */

  function step(dt) {
    clockOf += dt / 1000; wave += dt / 1000;
    if (flight) { const q = flight; q.t = Math.min(1, q.t + dt / q.time); const k = q.curve(q.t), [u, w] = q.path.f(k); cam.at = add(q.from.at, sub(q.end(), q.from.at), u); cam.dist = w; const e = smooth(k, 0, 1); cam.yaw = q.from.yaw + (q.yaw - q.from.yaw) * e; cam.pitch = q.from.pitch + (q.to.pitch - q.from.pitch) * e; shift = blend(q.from.shift, q.to.shift || shift, smooth(k, .35, 1)); if (q.t === 1) { flight = null; leaving = null; if (q.then) q.then(); } }
    else { cam.at = placeOf(focus); cam.yaw += spin[0] * dt; cam.pitch = clamp(cam.pitch + spin[1] * dt, level === 'galaxy' ? .10 : -1.1, 1.45); const slow = Math.exp(-dt / (held ? 40 : 420)); spin = spin.map(v => v * slow); if (!held) cam.yaw += dt * (level === 'galaxy' ? .000010 : level === 'system' ? .000022 : .000016); shift = blend(shift, want, 1 - Math.exp(-dt / 400)); if (cam.to) { cam.dist *= (cam.to / cam.dist) ** (1 - Math.exp(-dt / 130)); if (Math.abs(cam.to / cam.dist - 1) < .002) cam.to = 0; } }
    if (flight) cam.to = 0;
    for (const b of bursts) b.t += dt / 1000; bursts = bursts.filter(b => b.t < (b.nova ? 7 : b.born ? 5.5 : 4)); fog.run += dt / 1000 * .62;
  }

  /** Off and on with the page's own drawing: at full rate only while something moves under the user's hand. */
  function loop(now) {
    if (state === 'shut') return; requestAnimationFrame(loop); if (covered || still || !cosmos || !cosmos.live) return;
    const idle = now - moved > 4000, calm = !flight && !held && !cam.to && Math.abs(spin[0]) + Math.abs(spin[1]) < 1e-5 && !comet && !bursts.length && state === 'open' && !busy && idle;
    if (auto && now - auto > 600000 && now - moved > 600000 && calm) return;   // ten minutes of drifting with nobody there: the picture rests
    if (calm && now - last < 32) return; const dt = Math.min(now - last, 100); last = now;
    if (state !== 'open' || move) loop.since = now;   // a world that is loading says nothing about how fast this draws
    if (!calm && !busy && !document.hidden && now - (loop.since || now) > 2500) { if (dt < 70) pace += (dt - pace) * .03; if (pace > 25 && scale > .56) { scale = Math.max(.55, scale - .14); pace = 16; tell('error', `sonoverse: drawn at ${scale.toFixed(2)}`); } } loop.since ||= now;
    timing.n++; timing.t += dt;
    if (state === 'visit') { hudding(now); return; }
    if (typeof settle === 'function') settle(dt); step(dt); if (tour) guide(now); if (move) move(dt); draw(dt); labels(); hudding(now); if (now - zoned > 110) { zoned = now; send(); }
  }
  let move = null; const timing = { n: 0, t: 0 };

  /* ---------- coming and going ---------- */

  async function wake() {
    clearTimeout(freed); if (cosmos && cosmos.live) return cosmos; if (coming) return coming;
    return coming = (async () => { try { canvas = document.createElement('canvas'); canvas.className = 'layer'; canvas.id = 'sono'; $('stage').before(canvas); const c = cosmos = new Cosmos(canvas); canvas.addEventListener('webglcontextlost', () => { if (cosmos !== c || !c.live) return; tell('error', 'sonoverse: graphics lost'); failed = true; c.live = false; shut(true); }); await c.ready(); build(); c.live = true; return c; } catch (e) { if (cosmos) { try { cosmos.close(); } catch { /* gone already */ } } if (canvas) canvas.remove(); cosmos = null; throw e; } finally { coming = null; } })();
  }
  /** A minute after it was closed, everything Sonoverse holds on the graphics chip is given back. */
  function rest() { clearTimeout(freed); freed = setTimeout(() => { if (state !== 'shut' || !cosmos) return; cosmos.live = false; cosmos.close(); canvas.remove(); cosmos = null; }, 60000); }

  const nowPlanet = () => { const p = data.now && planets.get(data.now); return p && p.dressed ? p : null; };
  const stageBox = (r, x, y, show, big) => { const s = $('stage').style; s.clipPath = `circle(${r}px at ${x}px ${y}px)`; s.transformOrigin = `${x}px ${y}px`; s.scale = big; s.opacity = show; };
  const stageBack = () => { const s = $('stage').style; s.clipPath = s.scale = s.opacity = s.transformOrigin = ''; s.visibility = ''; };
  /** Unseen but still laid out. Parts of it say for themselves that they are visible, so it takes both. */
  const stageAway = () => { const s = $('stage').style; s.visibility = 'hidden'; s.opacity = 0; };

  async function open(byItself = false) {
    if (state !== 'shut') { if (!byItself && auto) handsOn(); return; } if (byItself && (failed || !data.songs.length)) return;
    state = 'opening'; auto = byItself ? performance.now() : false; tell('sono', { open: true });
    try { make(); const slow = setTimeout(() => { if (state !== 'opening') return; hud.className = 'layer'; at('news').textContent = 'Opening Sonoverse'; at('news').to = null; place(); show('news'); }, 500), began = performance.now(); try { await wake(); } finally { clearTimeout(slow); hide('news'); } if (performance.now() - began > 300) tell('error', `sonoverse: ready in ${((performance.now() - began) / 1000).toFixed(1)} s`); take(data); await Promise.all([...planets.values()].map(p => p.dressed ? 0 : dress(p))); await cosmos.prime([0, ...[...planets.values()].map(p => p.kind || 0)].map(k => Cosmos.FORM[k])); for (let i = 0; i < 16 && chart(i, 16); i++) await frame(); } catch (e) { failed = true; tell('error', String(e.message || e)); if (hud) hud.className = 'layer off'; state = 'shut'; tell('sono', { open: false }); return; }
    if (state !== 'opening') return;
    // out of the song's world: it shrinks into its planet, then its sun comes into view, then the galaxy
    const p = nowPlanet(); level = 'galaxy'; focus = null; moved = performance.now(); loop.since = 0; pace = 16; scale = 1; canvas.style.opacity = 1; fog.is = 0; hud.className = 'layer'; const diag = Math.hypot(W, H);
    if (p) { const s = seat('planet', p); cam = { at: planetAt(p), yaw: s.yaw, pitch: s.pitch, dist: p.r * .38 * 1.12 }; shift = [...middle()]; want = shift; leaving = p.star; cosmos.frame = cosmos.frame || 0; still || warm(p);
      fly('galaxy', null, { time: 8400, curve: t => 1 - (1 - t ** 1.6) ** 2, then: () => { greet(); } }); }
    else { const s = seat('galaxy'); cam = { at: [0, 0, 0], yaw: .5, pitch: .8, dist: s.dist * .5 }; shift = [...s.shift]; fly('galaxy', null, { time: 3600, then: greet }); }
    let t = 0; move = dt => { t += dt; let r, x = W / 2, y = H / 2; if (p) { const at = seenAs ? seenAs.spot(planetAt(p)) : [0, 0, 1], b = basis(), far = size(sub(planetAt(p), b.eye)); x = (at[0] + 1) / 2 * W; y = (1 - at[1]) / 2 * H; r = far <= big(p) * 1.02 ? diag : Math.tan(Math.asin(Math.min(.9999, big(p) / far))) / VIEW * H / 2; } else r = diag * (1 - ease(clamp(t / 1300)));
      const show = p ? smooth(r, H * .24, H * .60) : 1 - smooth(t, 500, 1300); if (show <= 0 || t > 6000) { move = null; stageBack(); stageAway(); state = 'open'; bar(); setTimeout(films, 400); return; } const big_ = clamp(r / Math.max(40, Math.min(x, W - x, y, H - y)), .05, 1); stageBox(Math.min(r, diag) * .985 / big_, x, y, show, big_); };
    last = performance.now(); requestAnimationFrame(loop); if (typeof zones === 'string') send();
  }
  function warm(p) { cosmos.frame++; cosmos.skin(p.key, 256, null_(p)); cosmos.work(1e12); }
  const null_ = p => { const n = neglect(p.song), g = p.stage; return { seed: p.seed, deep: p.tones[0], mid: p.tones[1], base: p.tones[2], high: p.tones[3], kind: p.kind, sea: g > 1 ? 1 : 0, air: g > 0 ? 1 : 0, green: g > 1 ? 1 : 0, cities: g > 2 ? 1 : 0, gold: g > 3 ? 1 : 0, dust: Math.round(clamp(n * 1.6) * 6) / 6, cold: Math.round(clamp((n - .8) * 5) * 4) / 4 }; };

  function greet() {
    if (auto) { tour = { next: performance.now() + 24000, seen: [] }; return; } const n = data.songs.length, a = stars.length; if (!at('news').classList.contains('up')) show('title', n ? `${n} ${n === 1 ? 'song' : 'songs'} by ${a} ${a === 1 ? 'artist' : 'artists'}` : 'Play a song and its planet is born here.'); setTimeout(() => hide('title'), 4200);
    const grown = [...planets.values()].filter(p => (p.song.seen ?? 0) < p.stage + 1 && p.stage > 0 && !p.fresh); if (grown.length) setTimeout(() => say(`${grown[0].song.title} has grown since you were last here`, grown[0]), 4600);
  }
  /** Takes over from the drift: the user has the camera now. */
  function handsOn() { if (!auto) return; auto = false; tour = null; moved = performance.now(); bar(); tell('sono', { open: true, hands: true }); }

  /** Without a hand on it the camera goes from place to place by itself. */
  function guide(now) {
    if (now < tour.next || flight || !stars.length) return; const pick = (list, of) => { const w = list.map(x => (1 + of(x)) * (tour.seen.includes(x.key) ? .12 : 1)); let r = Math.random() * w.reduce((a, b) => a + b, 0); return list.find((_, i) => (r -= w[i]) <= 0) || list[0]; };
    if (level === 'galaxy') { const s = pick([...stars, heart], x => x.plays); fly('system', s, { time: 7500 }); tour.next = now + 24000; tour.seen.push(s.key); } else if (level === 'system' && !focus.heart) { const p = pick(focus.planets, x => x.song.plays); fly('planet', p, { time: 6500 }); tour.next = now + 24000; tour.seen.push(p.key); } else { leaving = focus.star || focus; fly('galaxy', null, { time: 9000 }); tour.next = now + 30000; } if (tour.seen.length > 14) tour.seen.shift();
  }

  /** Back to the wallpaper as it always was. */
  function shut(now = false) {
    if (call) { if (call.held) news.song(call.held); call = null; } if (hud) hide('wait');
    if (state === 'shut') return; const done = () => { state = 'shut'; auto = false; tour = null; move = null; flight = null; comet = null; bursts = []; jump = null; fog.is = 0; visit = null; hovered = null; focus = null; level = 'galaxy'; leaving = null; if (canvas) canvas.style.opacity = 0; if (hud) { hud.className = 'layer off'; } stageBack(); zones = ''; stir(); tell('sono', { open: false }); tell('find', null); if (timing.n > 60) tell('error', `sonoverse: ${(timing.t / timing.n).toFixed(1)} ms a frame, drawn at ${scale.toFixed(2)}`); timing.n = timing.t = 0; rest(); };
    if (visit) { back(real.song, real.clock); visit = null; }
    if (now || state === 'opening' || !cosmos || !cosmos.live) return done(); if (state === 'closing') return; state = 'closing'; hud.className = 'layer off'; $('stage').style.visibility = ''; $('stage').style.opacity = 0; $('stage').style.transformOrigin = '50% 50%'; zones = ''; let t = 0; move = dt => { t += dt; const k = smooth(t, 0, 900); $('stage').style.opacity = k; $('stage').style.scale = 1.06 - .06 * k; if (k >= 1) done(); };
  }
  function leave() { const p = nowPlanet(); if (p && data.playing && !auto) dive(p); else shut(); }

  /** Down through the clouds into a song's world. The one that is playing is simply there; any other is started in Spotify first. */
  function dive(p) {
    if (state !== 'open' || !p) return; handsOn(); if (cam.dist > p.r * 4 || focus !== p) { if (focus) leaving = focus.star || focus; fly('planet', p, { time: clamp(1500 + Math.log(cam.dist) * 260, 1600, 3800), then: () => dive(p) }); return; } state = 'diving'; tour = null; bar(); card(); fog.air = blend(p.air, [1, 1, 1], .12); let ready = onAir(p), work = null, loading = 0; if (!ready) { call = { p, since: performance.now() }; tell('play', p.key); }
    fly('planet', p, { dist: p.r * .3933, shift: middle(), yaw: cam.yaw + .12, pitch: cam.pitch * .5, time: 3000, curve: t => t ** 1.7 }); let t = 0, out = 0; const start = performance.now(), read = unmade(p) ? 3200 : 0;   // long enough to read why it won't look Realistic yet
    move = dt => { t += dt; const s_ = dt / 1000;
      if (!out && !jump) { fog.is = smooth(t, 1500, 2850); fog.run += s_ * 1.1 * fog.is; if (fog.is >= 1) { jump = { p, t: 0, run: 0, stretch: .12, form: 0, out: 0, go: false }; flight = null; } }
      if (call) answer(w => { ready = true; work = w; });
      if (jump && !out) {   // through the clouds and off at the speed of light, until the song is there
        const j = jump; j.t += dt; if (!j.go && ready && j.t > Math.max(1900, read + 400)) { j.go = true; hide('wait'); }
        j.out = Math.min(1, j.out + (j.go ? dt / 950 : 0)); j.stretch += ((j.go ? 1 : .55) - j.stretch) * (1 - Math.exp(-dt / 700)); j.run += s_ * (.42 * smooth(j.t, 0, 1200) + 2.6 * j.out); j.form = Math.max(j.form, 1 - Math.exp(-j.t / (j.go || !call ? 750 : 4200)));
        fog.is = Math.max(1 - smooth(j.t, 0, 950), smooth(j.out, .62, 1)); fog.run += s_ * (1.1 + j.out); if (j.t > 500 && !j.go) waiting(p);
      }
      if (jump && !ready && performance.now() - start > 110000) { tell('error', 'sonoverse: that world did not come'); shut(true); return; }
      // the world itself is set up inside the last cloud, where there is nothing to be seen that could stand still
      if (jump && jump.out === 1 && work) { const w = work; work = null; loading = performance.now(); Promise.resolve().then(w).catch(e => tell('error', 'sonoverse: ' + e.message)).finally(() => { loading = 0; }); }
      if (loading) { if (performance.now() - loading > 40000) { tell('error', 'sonoverse: that world did not come'); shut(true); } return; }
      if (jump && jump.out === 1 || out) { if (!out) { out = 1; t = 0; $('stage').style.visibility = ''; $('stage').style.opacity = 1; view = null; if (visit) clock = { pos: 0, at: Date.now(), playing: true }; stir(); state = 'landing'; } fog.is = 1; fog.run += s_ * .7; const k = smooth(t, 0, 1500); canvas.style.zIndex = 2; canvas.style.opacity = 1 - k; $('stage').style.transformOrigin = '50% 50%'; $('stage').style.scale = 1.14 - .14 * ease(clamp(t / 2200)); if (t > 2200) { canvas.style.zIndex = ''; $('stage').style.scale = ''; move = null; flight = null; jump = null; if (visit) { state = 'visit'; cam.dist = p.r * .3933; bar(); hud.className = 'layer visit'; } else shut(true); } } };
  }
  let waitFor = null, call = null;   // call: the song that Spotify was asked for
  const onAir = p => p.key === data.now && data.playing;
  const unmade = p => data.realistic && !(p.song.score && !/-art\.json/.test(p.song.score));
  /** Lands when the song is really heard. If Spotify does not play it, its world is shown without sound, and says so. */
  function answer(ready) {
    const now = performance.now(), c = call;
    if (onAir(c.p)) {
      c.heard ||= now; if (!c.held) { call = null; ready(); return; } if (!c.held.lyrics.length && now - c.heard < 7000) return;   // the lyrics follow a moment later
      call = null; films().then(() => ready(() => news.song(c.held)));
    } else if (c.failed || now - c.since > 55000) { call = null; const p = c.p; waitFor = d => { visit = p; films().then(() => ready(() => begin(d))); }; tell('visit', p.key); }
  }
  function waiting(p) {
    const e = at('wait'), name = short(p.song.title), lines = [onAir(p) ? name : visit === p || !call ? `Opening ${name}` : `Starting ${name} in Spotify`]; if (unmade(p)) lines.push('It has no Realistic world yet. Claude makes one while the song plays, in about 3 minutes, with your Claude plan.');
    if (e.said !== lines.join()) { e.said = lines.join(); e.replaceChildren(el('h2', '', lines[0]), ...lines.slice(1).map(l => el('p', '', l))); } show('wait');
  }
  async function begin(d) { if (!d) return; await news.song(d); if (!visit) back(real.song, real.clock); }
  const back = (s, c) => { if (s) news.song(s); if (c) clock = c; };
  /** Up again, out of a world that was only visited. */
  function rise() {
    if (state !== 'visit') return; const p = visit; state = 'rising'; let t = 0, swapped = false; fog.is = 1; canvas.style.zIndex = 2; canvas.style.opacity = 0; hud.className = 'layer'; fly('planet', p, { time: 4200 }); flight.t = 0; const hold = flight; flight = null;
    move = dt => { t += dt; fog.run -= dt / 1000 * 1.6; if (t < 900) { cam.dist = p.r * .3933; canvas.style.opacity = smooth(t, 0, 800); $('stage').style.scale = 1 + .1 * smooth(t, 0, 900); return; }
      if (!swapped) { swapped = true; visit = null; stageAway(); $('stage').style.scale = ''; canvas.style.zIndex = ''; canvas.style.opacity = 1; back(real.song, real.clock); flight = hold; flight.from.dist = p.r * .3933; state = 'open'; }
      fog.is = 1 - smooth(t, 1000, 2500); if (t > 2600) { fog.is = 0; move = null; bar(); card(); } };
  }

  /* ---------- what stands on the glass ---------- */

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 256 256'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s; };
  const BACK = 'M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z', FIND = 'M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z';
  let found = [], pickAt = 0, names = new Map(), sayer = 0;
  function make() {
    if (hud) return; hud = el('div', 'layer off'); hud.id = 'sono-hud'; for (const [k, t] of [['names', 'div'], ['title', 'div'], ['news', 'button'], ['card', 'section'], ['found', 'div'], ['bar', 'nav'], ['wait', 'div'], ['top', 'div'], ['home', 'button'], ['mute', 'p'], ['play', 'button']]) { const e = el(t); e.id = 'so-' + k; (/home|mute|play/.test(k) ? hud.querySelector('#so-top') : hud).append(e); }
    const title = hud.querySelector('#so-title'); title.append(el('h1', '', 'Sonoverse'), el('p')); hud.querySelector('#so-home').append(icon(BACK), el('span', '', 'Back to Sonoverse')); hud.querySelector('#so-mute').textContent = 'Preview, the song isn\u2019t playing'; hud.querySelector('#so-play').textContent = 'Find it in Spotify'; document.body.append(hud);
  }
  const at = id => hud.querySelector('#so-' + id);
  function show(id, text) { if (id === 'title') at('title').lastChild.textContent = text; at(id).classList.add('up'); }
  const hide = id => at(id).classList.remove('up');
  function say(text, p) { if (!hud) return; const e = at('news'); e.textContent = text; e.to = p; hide('title'); show('news'); clearTimeout(sayer); sayer = setTimeout(() => hide('news'), 9000); }
  const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  const ago = t => { const a = new Date(t), n = new Date(), d = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / DAY); return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? d + ' days ago' : day(t); };
  const age = t => { const d = Math.floor((Date.now() - t) / DAY); return d < 1 ? 'Less than a day' : d === 1 ? '1 day' : d < 60 ? d + ' days' : d < 730 ? Math.floor(d / 30.4) + ' months' : Math.floor(d / 365) + ' years'; };
  const times = n => n === 1 ? '1 play' : n + ' plays';
  const short = t => t.replace(/\s*[([](feat|ft|with|from)\b.*$/i, '').trim() || t;

  function bar() {
    if (!hud) return; const b = at('bar'), parts = []; const button = (what, text, d) => { const e = el('button'); e.dataset.so = what; if (d) e.append(icon(d)); if (text) e.append(el('span', '', text)); return e; };
    if (state === 'open' || state === 'opening') { if (level !== 'galaxy') parts.push(button('up', level === 'planet' ? focus.star.name : 'Whole galaxy', BACK)); parts.push(button('find', 'Search', FIND)); const p = data.playing && data.now && planets.get(data.now); parts.push(button('leave', p ? 'Back to ' + short(p.song.title) : 'Close Sonoverse')); }
    b.replaceChildren(...parts); at('home').dataset.so = 'home'; at('play').dataset.so = 'spotify'; at('news').dataset.so = 'news'; place();
  }
  function place() { if (!hud) return; const u = Math.min(W / 100, (S.r - S.l) / 80, (S.b - S.t) / 32); hud.style.setProperty('--u', u + 'px'); hud.style.setProperty('--l', S.l + 'px'); hud.style.setProperty('--r', W - S.r + 'px'); hud.style.setProperty('--t', S.t + 'px'); hud.style.setProperty('--b', H - S.b + 'px'); }
  function card() {
    if (!hud) return; const c = at('card'), p = level === 'planet' && state === 'open' && !auto ? focus : null; c.classList.toggle('up', !!p); if (!p) return; const s = p.song, next = GROWS[p.stage + 1], n = neglect(s);
    const facts = el('dl'); for (const [k, v] of [['Plays', s.plays || 'None yet'], ['First played', s.plays ? day(s.first) : 'Saved ' + day(s.first)], ['Last played', s.plays ? ago(s.last) : '\u2013'], ['Age', age(s.first)], ...(data.realistic ? [['Realistic world', unmade(p) ? 'Not made yet' : 'Ready']] : [])]) facts.append(el('dt', '', k), el('dd', '', v));
    const grow = el('div', 'grow'); NAMES.forEach((name, i) => { const e = el('button', i <= p.stage ? 'had' : ''); e.dataset.so = 'peek'; e.dataset.n = i; const from = GROWS[i], to = GROWS[i + 1] || from, k = i < p.stage ? 1 : i === p.stage && to > from ? clamp((s.plays - from) / (to - from)) : i === p.stage ? 1 : 0; const l = el('i'); l.style.setProperty('--k', k); e.append(l, el('span', '', name)); grow.append(e); });
    const left = next - s.plays, note = el('p', 'note', n > .85 ? 'Forgotten for a while. One play starts healing it.' : n > 0 ? 'Gathering dust. One play starts healing it.' : next ? `${left} more ${left === 1 ? 'play' : 'plays'} until it grows ${GAINS[p.stage + 1]}.` : 'It shines across the whole galaxy.');
    const acts = el('div', 'acts'), go = el('button', 'go', p.key === data.now && data.playing ? 'Dive in, it\u2019s playing' : 'Play and dive in'), spot = el('button', '', 'Open in Spotify'); go.dataset.so = 'dive'; spot.dataset.so = 'spotify'; acts.append(go, spot);
    c.replaceChildren(el('h2', '', short(s.title)), el('h3', '', s.artist), facts, grow, note, acts); const t = c.firstChild; t.style.fontSize = ''; for (let k = 3.4; k > 1.7 && t.offsetHeight > k * 2.3 * parseFloat(getComputedStyle(hud).getPropertyValue('--u')); k -= .25) t.style.fontSize = `calc(var(--u)*${k})`;
  }

  /** Names beside what they belong to. They are kept apart: the more played come first. */
  function labels(fresh) {
    if (!hud || !seenAs) return; const list = [], on = state === 'open' || state === 'opening' && !move, box = at('names'); if (fresh) { box.replaceChildren(); names.clear(); }
    if (on && !(fog.is > .05)) {
      if (level === 'galaxy' && cam.dist > 1500) { for (const s of stars) list.push({ key: s.key, of: s, text: s.name, more: `${s.planets.length} ${s.planets.length === 1 ? 'song' : 'songs'}${s.plays ? ', ' + times(s.plays) : ''}`, at: s.pos, r: 11, weight: s.plays + s.planets.length }); list.push({ key: 'heart', of: heart, text: heart.name, more: 'The centre of your music', at: heart.pos, r: 13, weight: -1 }); }
      else if (level === 'system' && focus.heart) { if (!flight) list.push({ key: 'solo', of: heart, text: heart.name, more: `${data.songs.length} ${data.songs.length === 1 ? 'song turns' : 'songs turn'} around it`, at: [0, -3.4, 0], r: 1, weight: 1, body: true, solo: true }); }
      else if (level === 'system' && cam.dist < 400) for (const p of focus.planets) list.push({ key: p.key, of: p, text: short(p.song.title), more: p.song.plays ? `${times(p.song.plays)}, ${ago(p.song.last).toLowerCase()}` : 'Not played since Sonoverse began', at: planetAt(p), r: big(p), weight: p.song.plays, body: true });
      else if (level === 'planet' && auto && !flight) list.push({ key: 'solo', of: focus, text: short(focus.song.title), more: focus.song.artist, at: planetAt(focus), r: big(focus), weight: 1, body: true, solo: true });
    }
    const used = [], dots = level === 'galaxy' ? list.map(q => { const [x, y] = seenAs.spot(q.at); return { of: q.of, x: (x + 1) / 2 * W, y: (1 - y) / 2 * H }; }) : []; field.spots = [];
    for (const q of list.sort((a, b) => (b.of === hovered) - (a.of === hovered) || b.weight - a.weight)) {
      const [x, y, z] = seenAs.spot(q.at); if (z <= 0 || Math.abs(x) > 1 || Math.abs(y) > 1) { const e = names.get(q.key); if (e) e.className = ''; continue; } const X = (x + 1) / 2 * W, Y = (1 - y) / 2 * H, r = q.body ? q.r / z / VIEW * H / 2 : q.r; field.spots.push({ of: q.of, x: X, y: Y, r: Math.max(r, q.body ? 16 : 24) });
      let e = names.get(q.key); if (!e) { e = el('div'); e.append(el('b', '', q.text), el('small', '', q.more)); box.append(e); names.set(q.key, e); e.wide = e.offsetWidth; e.tall = e.firstChild.offsetHeight; }
      const spare = q.of === hovered ? e.tall : 0, wide = e.wide, tall = e.tall, taken = (lx, ly) => dots.some(d => d.of !== q.of && d.x > lx - 9 && d.x < lx + wide + 9 && d.y > ly - 5 && d.y < ly + tall + 5) || used.some(u => lx - 6 < u[2] && lx + wide + 6 > u[0] && ly - 2 < u[3] && ly + tall + spare + 2 > u[1]);
      // under its star, and where another name is there already, on the first side that is free; it stays there while it can
      const sides = [[X - wide / 2, Y + r + 9], [X + r + 7, Y - tall / 2], [X - r - 7 - wide, Y - tall / 2], [X - wide / 2, Y - r - 9 - tall]]; let k = e.side || 0; if (taken(...sides[k])) k = sides.findIndex(s => !taken(...s)); const clash = k < 0; if (!clash) e.side = k; const [lx, ly] = sides[Math.max(k, 0)], area_ = [lx - 6, ly - 2, lx + wide + 6, ly + tall + spare + 2]; if (!clash || q.of === hovered) used.push(area_);
      e.className = (clash && q.of !== hovered ? '' : 'up') + (q.of === hovered || q.solo ? ' hot' : ''); e.style.transform = `translate(${lx.toFixed(1)}px,${ly.toFixed(1)}px)`;
    }
  }
  function hudding(now) { const awake = now - moved < 4500 || state === 'open' && level === 'planet' && !auto && now - moved < 20000 || found.length; hud.classList.toggle('quiet', !awake || auto !== false && now - moved > 2500); }

  /* ---------- the hand ---------- */

  const buttons = () => [...hud.querySelectorAll('[data-so]')].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && +getComputedStyle(e.closest('nav,section,#so-found') || e).opacity > .3);
  /** With a hand on it the whole desktop belongs to Sonoverse, icons aside. While it only drifts, just what can be pressed does. */
  function zonesNow() { if (state === 'visit') return buttons().map(e => area(e, 4)); if (!['open', 'opening'].includes(state)) return []; return auto ? [...buttons().map(e => area(e, 4)), ...(field.spots || []).map(s => [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r])] : [[0, 0, W, H]]; }
  function send() { const list = zonesNow().map(z => z.map((v, i) => +(v / (i % 2 ? H : W)).toFixed(3))), key = JSON.stringify(list); if (key !== zones && app) { zones = key; tell('zones', list); } if (app && loop.wheel !== (state === 'open')) tell('wheel', loop.wheel = state === 'open'); }

  const under = (x, y) => { let best = null, near = Infinity; for (const s of field.spots || []) { const d = Math.hypot(x - s.x, y - s.y) / s.r; if (d < 1.15 && d < near) { near = d; best = s.of; } } return best; };
  function hand(what, x, y) {
    moved = performance.now(); mouse = what === 'away' ? null : { x, y }; if (what === 'away') { hovered = null; if (!held) return true; }
    const hit = buttons().findLast(e => inside(area(e, 3), x, y)); hud.querySelectorAll('.hot[data-so]').forEach(e => e !== hit && e.classList.remove('hot')); if (hit) hit.classList.add('hot');
    if (state === 'visit') { if (what === 'down' && hit) { press_(hit); return true; } return !!hit; }
    if (state !== 'open') return true;
    const p = hit && hit.dataset.so === 'peek' && !flight ? +hit.dataset.n : null; if (what === 'move' && p !== peek) { peek = p; at('card').querySelectorAll('.grow button').forEach(e => e.classList.toggle('peek', +e.dataset.n === p)); }
    if (what === 'move') { if (held) { const dx = x - held.x, dy = y - held.y, dt = Math.max(8, performance.now() - held.t); held.far += Math.abs(dx) + Math.abs(dy); if (held.far > 6) { const k = level === 'planet' ? .0062 : .0042; cam.yaw -= dx * k; cam.pitch = clamp(cam.pitch + dy * k, level === 'galaxy' ? .10 : -1.1, 1.45); spin = [-dx * k / dt, dy * k / dt]; } held = { ...held, x, y, t: performance.now() }; } else hovered = hit || flight && flight.t < .5 ? null : under(x, y); }
    if (what === 'down') { handsOn(); if (hit) { press_(hit); return true; } if (found.length) { search(null); tell('find', null); } held = { x, y, t: performance.now(), far: 0 }; spin = [0, 0]; }
    if (what === 'up' && held) { const click = held.far < 7, idle = performance.now() - held.t > 90; held = null; if (idle) spin = [0, 0]; if (click && (!flight || flight.t > .5)) { const f = under(x, y); if (level === 'galaxy' && f) fly('system', f); else if (level === 'system' && f && !f.heart) fly('planet', f); else if (level === 'planet') { const s = seenAs.spot(planetAt(focus)), X = (s[0] + 1) / 2 * W, Y = (1 - s[1]) / 2 * H, r = big(focus) / s[2] / VIEW * H / 2; if (Math.hypot(x - X, y - Y) < r * 1.03) dive(focus); } } }
    return true;
  }
  function up() { if (level === 'planet') { fly('system', focus.star); } else if (level === 'system') { leaving = focus; fly('galaxy'); } }
  function press_(e) {
    const what = e.dataset.so; if (what === 'up') up(); else if (what === 'leave') leave(); else if (what === 'home') rise(); else if (what === 'dive') dive(focus); else if (what === 'spotify') tell('spotify', (visit || focus).key); else if (what === 'news' && e.to) { const p = planets.get(e.to.key); hide('news'); if (p) fly('planet', p); } else if (what === 'go') { const p = planets.get(e.dataset.key); search(null); tell('find', null); if (p) fly('planet', p); else { const s = stars.find(s => s.key === e.dataset.key); if (s) fly('system', s); } }
    else if (what === 'find') { const r = e.getBoundingClientRect(); found = [null]; search(''); if (app) tell('find', [r.left / W, r.top / H, r.right / W, r.bottom / H]); }
  }
  /** What the user is typing, in a small field of the app's own: a wallpaper cannot be typed into. */
  function search(text) {
    const box = at('found'); if (text === null) { found = []; pickAt = 0; box.classList.remove('up'); return; } moved = performance.now(); const bare = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, ''), q = bare(text).trim();
    const score = t => { const b = bare(t); return !q ? 1 : b.startsWith(q) ? 4 : b.includes(' ' + q) ? 3 : b.includes(q) ? 2 : 0; }; const all = [...stars.map(s => ({ key: s.key, a: s.name, b: `${s.planets.length} ${s.planets.length === 1 ? 'song' : 'songs'}`, k: score(s.name) * (q ? 1.1 : 0), n: s.plays })), ...[...planets.values()].map(p => ({ key: p.key, a: short(p.song.title), b: p.song.artist, k: Math.max(score(p.song.title), score(p.song.artist) * .5), n: p.song.plays + p.song.last / 1e14 }))].filter(r => r.k > 0).sort((a, b) => b.k - a.k || b.n - a.n).slice(0, 6);
    found = all.length ? all : [null]; pickAt = clamp(pickAt, 0, found.length - 1); box.replaceChildren(...(all.length ? all.map((r, i) => { const e = el('button', i === pickAt ? 'now' : ''); e.dataset.so = 'go'; e.dataset.key = r.key; e.append(el('b', '', r.a), el('small', '', r.b)); return e; }) : [el('p', '', 'No song or artist by that name yet.')])); box.classList.add('up');
  }
  function wheel(d, x, y) {
    moved = performance.now(); if (state !== 'open') return; handsOn(); if (flight && flight.t < .8) return; const k = Math.exp(-d * .0016), now = cam.to || cam.dist, next = now * k, f = under(x, y);
    if (level === 'galaxy') { const low = REACH * .5; if (next < low) { const s = f || (field.spots || []).reduce((a, s) => !a || Math.hypot(s.x - x, s.y - y) < Math.hypot(a.x - x, a.y - y) ? s : a, null); if (s) fly('system', s.of || s); return; } cam.to = Math.min(next, REACH * 2.6); }
    else if (level === 'system') { const s = seat('system', focus); if (focus.heart && next < s.dist) { cam.to = Math.max(next, 15); return; } if (next > s.dist * 1.7) { leaving = focus; fly('galaxy'); return; } if (next < s.dist * .5) { const p = f || (field.spots || []).reduce((a, q) => !a || Math.hypot(q.x - x, q.y - y) < Math.hypot(a.x - x, a.y - y) ? q : a, null); if (p) fly('planet', p.of || p); return; } cam.to = next; }
    else { if (next > focus.r * 6) { up(); return; } if (next < focus.r * .66) { dive(focus); return; } cam.to = next; }
  }

  /* ---------- what the app and the rest of the page ask ---------- */

  return {
    get opaque() { return state === 'open' || state === 'diving' && !(jump && jump.go) || state === 'rising' && fog.is === 1 && !$('stage').style.scale; }, get visiting() { return !!visit; }, get state() { return state; },
    zones: () => state === 'visit' ? zonesNow() : [],
    /** While another song's world is visited, news of the real one waits. */
    song(d) { real.song = d; if (visit && state !== 'shut') return true; if (call) { call.held = d; return true; } return false; },
    clock(d) { real.clock = d; return !!visit; },
    pointer(d) { if (state === 'shut' || state === 'closing' || !hud) return false; const got = hand(d.what, d.x * W, d.y * H); return state === 'visit' ? got && d.what === 'down' : true; },
    /** In a visited world the buttons and the time bar steer the visit, never Spotify. */
    keep(what, value) { if (!visit) return false; if (what === 'press') { if (value === 'toggle') { clock = clock.playing ? { pos: clock.pos + Date.now() - clock.at, at: Date.now(), playing: false } : { ...clock, at: Date.now(), playing: true }; stir(); } else rise(); } return ['press', 'seek', 'score', 'reel', 'poster'].includes(what); },
    layout() { place(); if (state === 'open' && !flight) want = seat(level, focus).shift; },
    news: { play: d => { if (call && call.p.key === d.key && !d.ok) call.failed = true; }, sonoverse: d => { const was = data; take(d); if (visit && d.playing && d.now && d.now !== was.now && d.now === visit.key) { const c = real.clock; visit = null; back(real.song, c); shut(true); } if (hud && state !== 'shut') bar(); }, sono: d => { if (d === 'open') open(false); else if (d === 'drift') open(true); else if (d === 'wake') { if (auto) shut(); } else shut(); }, wheel: d => wheel(d.by, d.x * W, d.y * H), find: d => { if (d === null) search(null); else if (d.go) { const r = found[pickAt]; search(null); if (r) { const p = planets.get(r.key); fly(p ? 'planet' : 'system', p || stars.find(s => s.key === r.key)); } } else if (d.by) { pickAt += d.by; search(d.text); } else { pickAt = 0; search(d.text); } }, visit: d => { if (waitFor) { const f = waitFor; waitFor = null; f(d); } } },
    /** For the tests: any moment, drawn at once. */
    async pose(d, l, key, how = {}) { still = how.fine || 512; Object.assign(window, { covered_: 1 }); make(); state = 'open'; await wake(); take(d); await Promise.all([...planets.values()].map(p => p.dressed ? 0 : dress(p))); clockOf = how.clock || 40; const f = key === "heart" ? heart : l === 'system' ? stars.find(s => s.key === key) || stars[0] : l === 'planet' ? planets.get(key) : null, s = seat(l, f); level = l; focus = f; cam = { at: placeOf(f), yaw: .5, ...s, ...how }; shift = [...(how.shift || s.shift)]; want = shift; clockOf = how.clock || 40; fog.is = how.fog || 0; fog.run = how.run || .3; jump = how.jump ? { p: f, t: 5000, run: 3, stretch: .55, form: .8, out: 0, ...how.jump } : null; if (how.comet) comet = { from: planets.get(how.comet[0]), to: planets.get(how.comet[1]), t: how.comet[2], trail: [] }; peek = how.peek ?? null; if (how.burst) bursts = [{ p: f || planets.get(key), t: how.burst, nova: how.nova, born: how.born }]; hud.className = 'layer'; stageAway(); bar(); card(); draw(16); draw(16); labels(true); labels(); return { stars: stars.map(s => s.key), kinds: [...planets.values()].map(p => [p.song.title, KINDS[p.kind], p.stage]) }; },
    tick(dt) { step(dt); draw(dt); },
    peekAt: () => ({ state, level, cloud: !!(jump && jump.out === 1), auto: !!auto, focus: focus && (focus.name || focus.song.title), dist: cam.dist, scale, pace, visit: visit && visit.song.title, flying: !!flight, spots: (field.spots || []).map(s => [s.of.name || s.of.song.title, s.x, s.y, s.r]) }),
  };
})();
