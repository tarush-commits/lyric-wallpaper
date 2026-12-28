'use strict';
const $ = id => document.getElementById(id), all = (what, of = document) => [...of.querySelectorAll(what)];
const host = window.chrome && window.chrome.webview;
const ask = (what, value) => host && host.postMessage({ do: what, value });
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const load = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };
const read = async file => { const r = await fetch(file); if (!r.ok) throw new Error(file + ' ' + r.status); return r.json(); };
const url = file => `url("${encodeURI(file)}")`;
let state = { on: false, side: 'right', offset: 0 };

/* ---------- the room takes its colours from the cover ---------- */

/** How colourful a colour is, and how light, on the scale the eye uses. */
function seen([r, g, b]) {
  const f = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, [R, G, B] = [f(r), f(g), f(b)];
  const l = Math.cbrt(.4122 * R + .5363 * G + .0515 * B), m = Math.cbrt(.2119 * R + .6807 * G + .1074 * B), s = Math.cbrt(.0883 * R + .2817 * G + .6300 * B);
  return { light: .2105 * l + .7936 * m - .0041 * s, much: Math.hypot(1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s) };
}

function colour(p) {
  const rgb = c => `rgb(${c.map(Number).join(' ')})`, score = c => { const q = seen(c); return q.much * (.35 + q.light); };
  const pop = [p.base, p.accent, p.light, p.ink].reduce((a, b) => score(b) > score(a) + .004 ? b : a);
  document.documentElement.style.setProperty('--base', rgb(p.deep));
  document.documentElement.style.setProperty('--pop', rgb(pop));
}

/* ---------- the stage ---------- */

let world = '', meta = null, plate = '', titled = '', front = 0;

/** Puts a picture behind everything; the one before fades out under it. */
function hang(picture) {
  if (picture === plate) return;
  plate = picture;
  const plates = all('.plate'), next = plates[front = 1 - front];
  next.style.backgroundImage = picture; next.classList.toggle('photo', !picture.includes('/backdrop.jpg')); next.classList.add('up'); plates[1 - front].classList.remove('up');
}

async function enter(name) {
  if (name === world) return;
  world = name;
  try {
    const m = await read(name + 'meta.json');
    await Promise.all(['backdrop.jpg', 'subject.webp'].map(f => load(name + f)));
    if (world !== name) return;   // a newer song arrived while the pictures loaded
    meta = m;
    colour(m.palette);
    $('figure').style.backgroundImage = url(name + 'subject.webp');
    show(state);
  } catch (e) { if (world === name) world = ''; ask('error', 'panel: ' + e.message); }
}

/** Sets a title as one block: every line as wide as the block, short lines larger, the way posters do it. */
function set(text) {
  const h = $('title'), wide = 440, tall = Math.min(230, $('stage').clientHeight - 150), words = text.split(/\s+/).filter(Boolean);
  const measure = line => { const s = document.createElement('span'); s.textContent = line; s.style.cssText = 'font-size:100px;letter-spacing:-.02em;position:absolute;visibility:hidden'; h.append(s); const w = s.getBoundingClientRect().width; s.remove(); return w; };
  let best = null;
  for (let n = 1; n <= Math.min(4, words.length); n++) {
    // the split whose longest line is shortest
    const total = words.join(' ').length, lines = [[]];
    words.forEach(w => { const l = lines.at(-1), now = l.join(' ').length; if (l.length && lines.length < n && now + w.length / 2 > total / n) lines.push([w]); else l.push(w); });
    const rows = lines.map(l => { const line = l.join(' '), w = measure(line); return { line, w, size: Math.min(118, wide / w * 100) }; });
    const high = rows.reduce((a, r) => a + r.size * .93, 0), k = Math.min(1, tall / high);
    const good = rows.reduce((a, r) => a + r.size * k * r.w * r.size * k, 0) * (Math.min(...rows.map(r => r.size)) * k < 26 ? .5 : 1);
    if (!best || good > best.good) best = { rows, k, good };
  }
  h.replaceChildren(...(best ? best.rows : []).map(({ line, w, size }) => {
    const s = document.createElement('span'); s.style.fontSize = size * best.k + 'px';
    // a line that ran into the size limit gets wider letters instead
    const spare = wide * best.k / (w * size * best.k / 100); s.style.fontStretch = clamp(100 * spare, 100, 125) + '%'; s.style.letterSpacing = '-.02em';
    s.append(...[...line].map(c => { const i = document.createElement('i'); i.textContent = c; return i; }));
    return s;
  }));
  return Math.max(0, ...all('span', h).map(s => s.offsetWidth));
}

let block = 0;
function arrange(s) {
  const W = $('stage').clientWidth, H = $('stage').clientHeight, w = H * 1.03 * 16 / 9, right = s.side !== 'left', alone = s.withArtist === false;
  const box = meta ? meta.box || [.35, .65] : [.35, .65], mid = (box[0] + box[1]) / 2;
  $('stage').classList.toggle('alone', alone); $('stage').classList.toggle('left', !right);
  // the artist stands opposite the words
  const at = right ? .3 : .7, x = W * at - w * mid;
  $('figure').style.setProperty('--stand', x + 'px');
  // the soft shape in the backdrop is the artist's own, so it stays behind them: the picture is 8 by 3, and 1.52 stages high
  $('stage').style.setProperty('--spot', Math.round(clamp(W * (alone ? .5 : at) - H * 1.52 * 8 / 6, W - H * 1.52 * 8 / 3, 0)) + 'px');
  const edge = x + w * (right ? box[1] : box[0]), room = right ? [Math.max(W * .47, edge + 26), W - 40] : [40, Math.min(W * .53, edge - 26)];
  const lead = alone ? (W - block) / 2 : right ? Math.min(room[0] + Math.max(0, (room[1] - room[0] - block) / 2), W - block - 30) : Math.max(30, (room[0] + room[1] - block) / 2);
  $('words').style.setProperty('--lead', Math.round(lead) + 'px');
  $('stage').style.setProperty('--mid', (alone ? 50 : right ? 70 : 30) + '%');
}

/* ---------- drawn worlds ---------- */

const scores = new Map();
const score = file => { if (!scores.has(file)) scores.set(file, read(file)); return scores.get(file); };

/** A drawn world as its own poster has it: the pictures the score lays at the back. */
async function draw(file, c) {
  const s = await score(file), g = c.getContext('2d'), back = s.poster && s.poster.back || [], w = c.width, h = c.height, k = w / 1500;
  const pictures = await Promise.all(back.map(b => s.art[b.art] ? load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.art[b.art])) : null));
  if (!pictures.some(Boolean)) throw new Error('nothing drawn at the back');
  g.fillStyle = '#131e04'; g.fillRect(0, 0, w, h);
  back.forEach((b, i) => { const im = pictures[i]; if (!im) return; const z = (b.size || 1) * k, iw = im.naturalWidth * z, ih = im.naturalHeight * z; g.globalAlpha = +b.show || 1; g.drawImage(im, w * (b.x ?? 50) / 100 - iw / 2, h * (b.y ?? 50) / 100 - ih / 2, iw, ih); });
  g.globalAlpha = 1;
  return c;
}

let drawn = { file: '', picture: '' }, thumb = '';
async function drawWorld(file) {
  if (drawn.file === file) return;
  drawn = { file, picture: '' };
  try {
    const c = document.createElement('canvas'); c.width = 1500; c.height = 560;
    await draw(file, c);
    const picture = `url(${URL.createObjectURL(await new Promise(done => c.toBlob(done, 'image/jpeg', .9)))})`;
    if (drawn.file !== file) return;
    drawn.picture = picture; show(state);
  } catch { /* without a poster the cover's own backdrop stays */ }
}
async function artThumb(file) {
  if (thumb === file) return;
  thumb = file;
  try { await draw(file, $('art-shot')); } catch { if (file !== 'theme/divine-art.json') artThumb('theme/divine-art.json'); }
}

/* ---------- the reel ---------- */

let laid = '', scenes = [], length = 0, held = null, sought = 0;
const place = s => held ?? clamp((s.clock ? s.clock.pos + (s.clock.playing ? Date.now() - s.clock.at : 0) : 0), 0, length || 1);
const clockText = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const film = s => s.on && s.divinity && s.reel && s.reel.title === s.title && s.reel.film === ((s.divineStyle || 'real') === 'real') ? s.reel : null;

/** The library's photos are far larger than the reel needs, so it keeps small copies. */
const copies = new Map();
async function small(name, into) {
  if (!copies.has(name)) copies.set(name, load(`library/${name}.webp`).then(im => createImageBitmap(im, { resizeWidth: 360, resizeHeight: Math.round(360 * im.naturalHeight / im.naturalWidth), resizeQuality: 'high' })));
  try { const b = await copies.get(name), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); into.replaceChildren(c); }
  catch { copies.delete(name); }
}

function lay(s) {
  const reel = film(s), now = JSON.stringify([s.title, s.duration, s.marks && s.marks.length, reel]);
  if (now === laid) return;
  laid = now; length = (s.duration || 0) * 1000;
  document.body.classList.toggle('empty', !length);
  const part = (kind, from, to) => { const e = document.createElement('div'); e.className = kind; e.style.left = from / length * 100 + '%'; e.style.width = Math.max(0, to - from) / length * 100 + '%'; return e; };
  const shots = reel && length ? reel.shots.filter(q => q[1] < length) : [];
  if (shots.length) scenes = shots.map(([name, at], i) => { const from = i ? Math.max(0, at) : 0, to = shots[i + 1] ? shots[i + 1][1] : length + 1, e = part('shot', from, Math.min(to, length)); small(name, e); return { e, from, to, name }; });
  else if (length && s.marks && s.marks.length) scenes = s.marks.map(([from, to], i) => { const next = s.marks[i + 1] ? s.marks[i + 1][0] : length, end = Math.min(to || next, next, length); return { e: part('line', from, Math.max(from, end - length / 400)), from, to: end }; });
  else { const e = document.createElement('div'); e.className = 'bare'; scenes = [{ e, from: 0, to: 0 }]; }
  const rail = document.createElement('div'); rail.className = 'bare';
  $('scenes').replaceChildren(rail, ...scenes.map(q => q.e));
  $('drops').replaceChildren(...(reel && length ? reel.drops : []).map(([from, to]) => { const e = document.createElement('i'); e.style.left = from / length * 100 + '%'; e.style.width = (Math.min(to, length) - from) / length * 100 + '%'; return e; }));
  $('length').textContent = clockText(length);
  $('strip').setAttribute('aria-valuemax', Math.round(length / 1000));
}

function follow() {
  if (document.hidden) return;
  const ms = length ? place(state) : 0;
  $('head').style.transform = `translateX(${length ? ms / length * $('strip').clientWidth : 0}px)`;
  const text = clockText(ms);
  if ($('now').textContent !== text) { $('now').textContent = text; $('strip').setAttribute('aria-valuenow', Math.round(ms / 1000)); $('strip').setAttribute('aria-valuetext', text); }
  for (const q of scenes) { const how = ms >= q.to ? 'past' : ms >= q.from ? 'now' : ''; if (q.how !== how) { q.how = how; q.e.classList.toggle('past', how === 'past'); q.e.classList.toggle('now', how === 'now'); } }
  back(state);
}

/** What hangs at the back: the film's scene of this moment, the drawn world, or the cover's own backdrop. */
function back(s) {
  const now = scenes.find(q => q.name && q.how === 'now'), art = s.on && s.divinity && s.divineStyle === 'art' && s.score && drawn.picture;
  $('stage').classList.toggle('film', !!now);
  $('stage').style.setProperty('--on', now || art || !meta || meta.palette.dark ? '#fff' : `rgb(${meta.palette.ink.map(Number).join(' ')})`);
  if (now) hang(url(`library/${now.name}.webp`)); else if (art) hang(art); else if (meta) hang(url(world + 'backdrop.jpg'));
}

/* ---------- everything the app says ---------- */

const flip = (what, on) => all(`[data-ask=${what}]`).forEach(b => b.setAttribute('aria-checked', !!on));
let shown = null;

function show(s) {
  state = s;
  const body = document.body.classList;
  body.toggle('on', !!s.on); body.toggle('playing', !!(s.clock ? s.clock.playing : s.playing));
  $('power').setAttribute('aria-checked', !!s.on);
  $('power').classList.toggle('bad', !!s.problem);
  const lyrics = s.lines == null ? 'Looking for lyrics' : s.lines ? 'Lyrics found' : 'No timed lyrics for this song';
  $('where').textContent = s.problem || (!s.on ? 'Off' : s.title ? (s.doing || lyrics).replace(/\.$/, '') : 'On your desktop now');
  enter(s.art || 'theme/');
  const title = s.title ? s.title.replace(/\s*[([](feat|ft|with)\b.*$/i, '').replace(/\s+-\s+.*$/, '') || s.title : 'Play something on Spotify';
  if (title !== titled) { titled = title; block = set(title); }
  $('artist-name').textContent = s.title ? s.artist || '' : '';
  arrange(s);
  if (s.score && s.divineStyle === 'art') { drawWorld(s.score); artThumb(s.score); } else artThumb('theme/divine-art.json');
  lay(s); follow();
  const reel = film(s), best = reel && reel.shots.length && (reel.shots.find(q => reel.drops.length && Math.abs(q[1] - reel.drops[0][0]) < 1500) || reel.shots[0]);
  const real = best ? best[0] : 'tealstorm', tile = $('real-shot');
  if (tile.dataset.of !== real) { tile.dataset.of = real; small(real, tile); }

  $('sonoverse').setAttribute('aria-pressed', !!s.sonoOpen);
  $('planets').textContent = s.sonoOpen ? 'Open on your desktop' : s.planets ? `${s.planets} ${s.planets === 1 ? 'planet' : 'planets'}` : 'Your music as a galaxy';

  const clear = s.icons === false;
  $('icons').classList.toggle('clear', clear);
  $('icons').querySelector('b').textContent = clear ? 'Show icons' : 'Hide icons';
  $('icons').querySelector('small').textContent = clear ? 'Desktop is clear' : 'Clear the desktop';

  for (const b of all('#transport button')) b.disabled = !s.title;
  flip('divinity', s.divinity); flip('artist', s.withArtist ?? true); flip('duet', s.duet); flip('hover', s.hover); flip('startup', s.startup); flip('sonoDrift', s.sonoDrift ?? true); flip('rain', s.rain ?? true); Ribbon.show(!!s.on);
  for (const b of all('#look button')) b.setAttribute('aria-checked', b.dataset.look === (s.divineStyle || 'real'));
  for (const b of all('#side button')) b.setAttribute('aria-checked', b.dataset.side === s.side);
  for (const b of all('#styles button')) b.setAttribute('aria-pressed', !!s.hover && (s.hoverStyles || '').split(' ').includes(b.dataset.style));
  for (const b of all('#detail button')) b.setAttribute('aria-checked', b.dataset.detail === (s.detail || 'sharp'));
  $('detail').hidden = s.divineStyle === 'art';
  $('looks').classList.toggle('idle', !s.divinity);
  $('styles').classList.toggle('idle', !s.hover);
  $('divine').textContent = s.divinity && s.divine || 'Opus 5.6 paints each song its own world.';
  $('divine').title = $('divine').textContent;
  $('divine').classList.toggle('press', !!s.signin);
  $('remix').disabled = !s.signin && (!s.on || !s.divinity || !!s.writing || !s.lines);
  $('remix').textContent = s.signin ? 'Sign in to Claude' : 'Remix this world';
  $('poster').disabled = !s.on || !s.divinity || !s.world;

  const offset = (s.offset > 0 ? '+' : s.offset < 0 ? '−' : '') + Math.abs(s.offset / 1000).toFixed(1) + ' s', was = shown;
  if ($('offset').textContent !== offset) {
    $('offset').textContent = offset;
    if (was !== null && was !== s.offset) $('offset').animate([{ transform: `translateY(${s.offset > was ? 60 : -60}%)`, opacity: 0 }, {}], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  shown = s.offset;
  $('hint').textContent = s.offset ? (s.offset > 0 ? 'Shown sooner' : 'Shown later') : 'Matches the song';
}

/* ---------- what the user does ---------- */

$('power').onclick = () => ask('power', !state.on);
$('lights').onclick = () => ask('power', true);
$('sonoverse').onclick = () => ask('sonoverse', true);
$('icons').onclick = () => ask('icons', state.icons === false);
$('minimise').onclick = () => ask('minimise', true);
$('close').onclick = () => ask('close', true);
for (const b of all('.switch')) b.parentElement.addEventListener('click', () => b.parentElement.classList.add('moved'));
for (const b of all('[data-ask]')) b.onclick = () => ask(b.dataset.ask, b.getAttribute('aria-checked') !== 'true');
for (const b of all('[data-press]')) b.onclick = () => ask('press', b.dataset.press);
$('sooner').onclick = () => ask('offset', state.offset + 100);
$('later').onclick = () => ask('offset', state.offset - 100);
for (const b of all('#side button')) b.onclick = () => b.dataset.side !== state.side && ask('side', b.dataset.side);
for (const b of all('#look button')) b.onclick = () => {
  if (b.dataset.look !== (state.divineStyle || 'real')) ask('divineStyle', b.dataset.look);
};
for (const b of all('#detail button')) b.onclick = () => b.getAttribute('aria-checked') !== 'true' && ask('detail', b.dataset.detail);
$('remix').onclick = () => ask(state.signin ? 'signin' : 'remix', true);
$('divine').onclick = () => state.signin && ask('signin', true);
$('poster').onclick = () => ask('poster', true);
// each style can be used alone or together; picking one also switches the effects on
for (const b of all('#styles button')) b.onclick = () => {
  const style = b.dataset.style, now = new Set((state.hoverStyles || '').split(' ').filter(Boolean));
  if (!state.hover) { now.add(style); ask('hover', true); }
  else if (!now.delete(style)) now.add(style);
  ask('hoverStyles', [...now].join(' '));
};

const strip = $('strip'), along = e => { const r = strip.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width) * length; };
const seek = ms => { ask('seek', Math.round(ms)); held = ms; clearTimeout(sought); sought = setTimeout(() => { held = null; }, 1500); follow(); };   // Windows reports the old place for a moment
strip.onpointerdown = e => { if (!length) return; strip.setPointerCapture(e.pointerId); clearTimeout(sought); held = along(e); follow(); };
strip.onpointermove = e => { if (strip.hasPointerCapture(e.pointerId)) { held = along(e); follow(); } };
strip.onpointerup = e => { if (strip.hasPointerCapture(e.pointerId)) seek(along(e)); };
strip.onpointercancel = () => { held = null; };
strip.onkeydown = e => { const by = { ArrowLeft: -5000, ArrowRight: 5000 }[e.key]; if (by && length) { e.preventDefault(); seek(clamp(place(state) + by, 0, length)); } };

/* ---------- the pointer effects, tried out on the stage ---------- */

const pad = $('touch'), pen = pad.getContext('2d');
let at = null, tail = [], running = false;
const has = style => state.on && state.hover && (state.hoverStyles || '').split(' ').includes(style);
$('dotted').innerHTML = Array.from({ length: 28 }, (_, i) => { const x = 10 + i % 7 * 10.7, y = 10 + Math.floor(i / 7) * 10.7, dx = x - 42, dy = y - 26, d = Math.hypot(dx, dy) || 1; return `<circle cx="${x}" cy="${y}" r="2.200" style="--dx:${(dx / d * 90 / (d + 6)).toFixed(1)}px;--dy:${(dy / d * 90 / (d + 6)).toFixed(1)}px"/>`; }).join('');

function play() {
  const r = Math.min(2, devicePixelRatio), w = pad.clientWidth, h = pad.clientHeight, now = performance.now();
  if (pad.width !== Math.round(w * r)) { pad.width = Math.round(w * r); pad.height = Math.round(h * r); }
  pen.setTransform(r, 0, 0, r, 0, 0); pen.clearRect(0, 0, w, h);
  tail = tail.filter(p => now - p.t < 520);
  const glow = getComputedStyle($('words')).color;
  if (has('dots') && at) {
    pen.fillStyle = glow;
    for (let x = at.x - at.x % 22 - 154; x < at.x + 176; x += 22) for (let y = at.y - at.y % 22 - 154; y < at.y + 176; y += 22) {
      const dx = x - at.x, dy = y - at.y, d = Math.hypot(dx, dy); if (d > 150 || d < 1) continue;
      const push = 900 / (d + 26); pen.globalAlpha = (1 - d / 150) * .9; pen.beginPath(); pen.arc(x + dx / d * push, y + dy / d * push, 2.1, 0, 7); pen.fill();
    }
  }
  if (has('trail') && tail.length > 1) {
    pen.strokeStyle = glow; pen.lineCap = 'round';
    for (let i = 1; i < tail.length; i++) { const a = 1 - (now - tail[i].t) / 520; pen.globalAlpha = a; pen.lineWidth = 9 * a; pen.beginPath(); pen.moveTo(tail[i - 1].x, tail[i - 1].y); pen.lineTo(tail[i].x, tail[i].y); pen.stroke(); }
  }
  pen.globalAlpha = 1;
  const drawing = has('lyrics') && at, o = $('stage').getBoundingClientRect(); let restless = false;
  for (const i of letters) {
    const dx = at ? at.x + o.left - i.x : 0, dy = at ? at.y + o.top - i.y : 0, d = Math.hypot(dx, dy), pull = drawing ? Math.max(0, 1 - d / 130) ** 2 * .34 : 0;
    i.dx += (dx * pull - i.dx) * .2; i.dy += (dy * pull - i.dy) * .2;
    if (Math.abs(i.dx) + Math.abs(i.dy) > .05) restless = true;
    i.e.style.transform = restless || i.dx ? `translate(${i.dx.toFixed(2)}px,${i.dy.toFixed(2)}px)` : '';
  }
  // rests as soon as nothing moves any more
  if (at || tail.length || restless) requestAnimationFrame(play); else { running = false; letters.forEach(i => { i.e.style.transform = ''; }); letters = []; }
}
let letters = [];
$('stage').addEventListener('pointermove', e => {
  const r = $('stage').getBoundingClientRect(); at = { x: e.clientX - r.left, y: e.clientY - r.top }; tail.push({ ...at, t: performance.now() });
  if (!running && ['lyrics', 'trail', 'dots'].some(has)) { running = true; letters = all('#title i').map(e => { const b = e.getBoundingClientRect(); return { e, x: b.x + b.width / 2, y: b.y + b.height / 2, dx: 0, dy: 0 }; }); requestAnimationFrame(play); }
});
$('stage').addEventListener('pointerleave', () => { at = null; });

/* ---------- start ---------- */

document.fonts.load('800 60px Archivo').then(() => { titled = ''; show(state); });
addEventListener('resize', () => { titled = ''; show(state); });
setInterval(follow, 200);
show(state);
if (host) {
  host.addEventListener('message', e => e.data.name === 'state' && show(e.data.data));
  addEventListener('error', e => ask('error', 'panel: ' + e.message));
  ask('ready');
}
